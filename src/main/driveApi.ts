import { readFile } from 'fs/promises'
import { getConfig } from './config'
import { log } from './logger'
import { fetchWithTimeout } from './net'
import {
  FOLDER_MIME,
  classifyDriveError,
  driveErrorMessage,
  multipartBody,
  type DriveErrorKind
} from './driveOAuth'
import {
  accessToken,
  currentAuth,
  dropAccessToken,
  driveConnected,
  loadAuth,
  markAuthProblem,
  persistAuth
} from './driveAuth'

// Google Drive API 요청: 폴더 만들기, 공유, 파일 올리기.
// - 요청마다 시간 제한을 두고, 시간이 지나면 요청을 끊는다.
// - 파일은 미리 받아 둔 ID 로 만든다. 응답만 끊겨 다시 보내도 같은 ID 라 409(이미 있음)가 오므로
//   같은 사진이 두 번 올라가지 않는다.
// - 오류는 종류(DriveErrorKind)를 붙여 던진다. 업로드 큐가 종류에 따라 다르게 대처한다.

export const API = 'https://www.googleapis.com/drive/v3'
const UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3'
const ROOT_FOLDER_NAME = '인생네컷 사진'
/** 이보다 작은 파일은 요청 한 번(multipart)으로 올린다 (Google 권장 기준 5MB) */
const MULTIPART_MAX = 5 * 1024 * 1024
/** 앱 폴더가 그대로 있는지 다시 확인하는 간격 */
const ROOT_RECHECK_MS = 10 * 60 * 1000
/** 업로드 한 번의 최대 시간 */
const UPLOAD_TIMEOUT_MS = 120_000

export type DriveError = Error & { status?: number; kind: DriveErrorKind }

let rootCheckedAt = 0
let rootPending: Promise<string> | null = null
/** 만들어 둔(또는 만드는 중인) 세션 폴더 */
const folderJobs = new Map<string, Promise<void>>()
/** Drive 저장 공간이 꽉 찼다고 확인한 때 (null 이면 문제 없음) */
let quotaFullAt: number | null = null

function driveError(status: number, text: string): DriveError {
  const e = new Error(driveErrorMessage(status, text)) as DriveError
  e.status = status
  e.kind = classifyDriveError(status, text)
  return e
}

/** Drive API 호출. 실패하면 읽을 수 있는 문구와 종류(kind)를 붙여 throw */
export async function api<T>(
  method: string,
  url: string,
  body?: BodyInit,
  headers: Record<string, string> = {},
  timeoutMs = 30_000
): Promise<{ status: number; data: T; headers: Headers }> {
  for (let attempt = 0; ; attempt++) {
    const token = await accessToken()
    const res = await fetchWithTimeout(
      url,
      { method, body, headers: { Authorization: `Bearer ${token}`, ...headers } },
      timeoutMs,
      'Google Drive 요청'
    )
    const text = await res.text()
    if (res.ok) {
      return {
        status: res.status,
        data: (text ? JSON.parse(text) : null) as T,
        headers: res.headers
      }
    }
    if (res.status === 401) {
      // 토큰이 막 만료됐을 수 있다 → 새로 받아 한 번만 다시
      dropAccessToken()
      if (attempt === 0) continue
      const e = driveError(res.status, text)
      e.kind = 'auth'
      markAuthProblem('구글 연결이 끊겼습니다. 관리자 화면에서 다시 연결해 주세요.')
      throw e
    }
    const e = driveError(res.status, text)
    if (e.kind === 'quota') {
      if (quotaFullAt === null) log.error('Google Drive 저장 공간이 꽉 찼습니다')
      quotaFullAt = Date.now()
    }
    throw e
  }
}

export const json = (o: unknown): { body: string; headers: Record<string, string> } => ({
  body: JSON.stringify(o),
  headers: { 'Content-Type': 'application/json; charset=UTF-8' }
})

export async function createFolder(
  name: string,
  parent: string | null,
  id?: string
): Promise<string> {
  const meta: Record<string, unknown> = { name, mimeType: FOLDER_MIME }
  if (parent) meta.parents = [parent]
  if (id) meta.id = id
  const j = json(meta)
  const r = await api<{ id: string }>('POST', `${API}/files?fields=id`, j.body, j.headers)
  return r.data.id
}

/** "링크가 있는 사람은 누구나 보기" 로 공유한다 (안의 파일도 같이 공유된다) */
export async function shareAnyone(folderId: string): Promise<void> {
  const j = json({ role: 'reader', type: 'anyone' })
  await api(
    'POST',
    `${API}/files/${encodeURIComponent(folderId)}/permissions?fields=id`,
    j.body,
    j.headers
  )
}

/** 앱 전용 최상위 폴더 (지워졌으면 다시 만든다). 확인은 10분에 한 번만 한다 */
export async function ensureRoot(): Promise<string> {
  const s = await loadAuth()
  if (!s) throw new Error('Google Drive 가 연결되어 있지 않습니다')
  if (s.rootFolderId && Date.now() - rootCheckedAt < ROOT_RECHECK_MS) return s.rootFolderId
  rootPending ??= checkRoot().finally(() => (rootPending = null))
  const id = await rootPending
  rootCheckedAt = Date.now()
  return id
}

async function checkRoot(): Promise<string> {
  const s = currentAuth()
  if (!s) throw new Error('Google Drive 가 연결되어 있지 않습니다')
  if (s.rootFolderId) {
    try {
      const r = await api<{ trashed: boolean; name: string }>(
        'GET',
        `${API}/files/${encodeURIComponent(s.rootFolderId)}?fields=trashed,name`
      )
      if (!r.data.trashed) {
        // 예전 버전이 "(7일 뒤 자동 삭제)" 를 붙여 만든 폴더는 이름을 지금 이름으로 바꾼다
        if (r.data.name !== ROOT_FOLDER_NAME) {
          const j = json({ name: ROOT_FOLDER_NAME })
          await api(
            'PATCH',
            `${API}/files/${encodeURIComponent(s.rootFolderId)}?fields=id`,
            j.body,
            j.headers
          ).catch((e) => log.warn('Google Drive 앱 폴더 이름 바꾸기 실패', e))
        }
        return s.rootFolderId
      }
    } catch (err) {
      if ((err as DriveError).status !== 404) throw err
    }
  }
  s.rootFolderId = await createFolder(ROOT_FOLDER_NAME, null)
  await persistAuth()
  log.info('Google Drive 앱 폴더를 만들었습니다')
  return s.rootFolderId
}

/**
 * 세션 폴더를 만들고 "링크가 있는 사람은 보기"로 공유한다.
 * 촬영을 시작할 때 미리 부르고(prepare), 업로드할 때 다시 불러도 한 번만 만든다.
 * 실패하면 기억을 지워서 다음에 다시 시도한다.
 */
export function ensureSessionFolder(folderId: string, name: string): Promise<void> {
  let job = folderJobs.get(folderId)
  if (!job) {
    job = createSessionFolder(folderId, name)
    folderJobs.set(folderId, job)
    job.catch(() => folderJobs.delete(folderId))
    // 오래된 기억은 정리 (만든 폴더는 Drive 에 그대로 있다)
    if (folderJobs.size > 100) folderJobs.delete(folderJobs.keys().next().value!)
  }
  return job
}

/** 촬영을 시작할 때: 업로드할 때 기다리지 않게 세션 폴더를 미리 만든다 (실패해도 업로드 때 다시) */
export function prepareSessionFolder(folderId: string, name: string): void {
  void (async () => {
    const c = getConfig().upload
    if (!c.enabled || c.provider !== 'drive' || !(await driveConnected())) return
    await ensureSessionFolder(folderId, name)
    log.info(`Google Drive 세션 폴더를 미리 만들었습니다: ${name}`)
  })().catch((err) => log.warn('Google Drive 세션 폴더 미리 만들기 실패 (업로드 때 다시)', err))
}

async function createSessionFolder(folderId: string, name: string): Promise<void> {
  const root = await ensureRoot()
  try {
    await createFolder(name, root, folderId)
  } catch (err) {
    // 앞서 만들고 나서 앱이 꺼졌던 경우: 이미 있으면 그대로 쓴다
    if ((err as DriveError).kind !== 'conflict') throw err
  }
  await shareAnyone(folderId)
}

/**
 * 파일 하나를 폴더에 올린다. fileId(미리 받아 둔 ID)로 만들어서, 앞선 시도가 사실은 성공했으면
 * 409 가 오고 그대로 완료로 본다 (같은 파일이 두 개 생기지 않는다).
 * 5MB 이하는 요청 한 번(multipart), 더 크면 resumable 방식으로 올린다.
 */
export async function uploadFileToDrive(
  local: string,
  name: string,
  contentType: string,
  folderId: string,
  fileId?: string
): Promise<void> {
  const data = await readFile(local)
  const meta = { name, parents: [folderId], ...(fileId ? { id: fileId } : {}) }
  try {
    if (data.length <= MULTIPART_MAX) {
      const { body, boundary } = multipartBody(meta, contentType, data)
      await api(
        'POST',
        `${UPLOAD_API}/files?uploadType=multipart&fields=id`,
        new Uint8Array(body),
        { 'Content-Type': `multipart/related; boundary=${boundary}` },
        UPLOAD_TIMEOUT_MS
      )
    } else {
      const j = json(meta)
      const start = await api<null>(
        'POST',
        `${UPLOAD_API}/files?uploadType=resumable&fields=id`,
        j.body,
        {
          ...j.headers,
          'X-Upload-Content-Type': contentType,
          'X-Upload-Content-Length': String(data.length)
        }
      )
      const location = start.headers.get('location')
      if (!location) throw new Error('Google Drive 업로드 주소를 받지 못했습니다')
      await api(
        'PUT',
        location,
        new Uint8Array(data),
        { 'Content-Type': contentType },
        UPLOAD_TIMEOUT_MS
      )
    }
    quotaFullAt = null
  } catch (err) {
    if (fileId && (err as DriveError).kind === 'conflict') {
      log.info(`이미 올라가 있는 파일이라 건너뜀: ${name}`)
      return
    }
    throw err
  }
}

/** 저장 공간이 꽉 찼다고 본 지 얼마 안 됐는지 (10분 지나면 다시 시도해 본다) */
export function driveQuotaFull(): boolean {
  if (quotaFullAt === null) return false
  if (Date.now() - quotaFullAt > 10 * 60_000) return false
  return true
}

export async function storageQuota(): Promise<{ usage: number; limit: number } | null> {
  try {
    const r = await api<{ storageQuota?: { usage?: string; limit?: string } }>(
      'GET',
      `${API}/about?fields=storageQuota(usage,limit)`
    )
    const q = r.data.storageQuota
    if (!q?.limit) return null
    return { usage: Number(q.usage ?? 0), limit: Number(q.limit) }
  } catch {
    return null
  }
}
