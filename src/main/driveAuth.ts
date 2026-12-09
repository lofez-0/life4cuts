import { app, safeStorage } from 'electron'
import { readFile, rename, rm } from 'fs/promises'
import { join } from 'path'
import { kstDate, kstTime } from '../shared/time'
import { getConfig } from './config'
import { writeFileAtomic } from './fsutil'
import { log } from './logger'
import { fetchWithTimeout } from './net'
import { classifyDriveError, driveErrorMessage } from './driveOAuth'

// Google Drive 연결 정보와 access token.
// - refresh token 은 Windows 암호화(safeStorage)로 google-drive.json 에 저장한다.
// - access token 은 한 번에 하나만 새로 받는다 (동시에 여러 요청이 와도 갱신 요청은 한 번).
// - 연결이 끊긴 것(invalid_grant 등)이 확인되면 authProblem 에 남겨 직원에게 알린다.

export interface SavedAuth {
  /** safeStorage 로 암호화한 refresh token (base64). 암호화를 못 쓰는 PC 면 평문 */
  refreshToken: string
  encrypted: boolean
  email: string | null
  rootFolderId: string | null
  idPool: string[]
}

const authPath = (): string => join(app.getPath('userData'), 'google-drive.json')

let saved: SavedAuth | null = null
let loaded = false
let loading: Promise<SavedAuth | null> | null = null
/** access token 과 만료 시각 (시계가 바뀌어도 틀리지 않게 performance.now 기준) */
let access: { token: string; expiresAt: number } | null = null
let refreshing: Promise<string> | null = null
let lastError: string | null = null
/** 관리자가 다시 연결해야 하는 문제 (없으면 null) */
let authProblem: string | null = null

/** 연결 정보 파일을 읽는다. 없으면 null, 깨졌으면 옆에 남겨 두고 null (문제로 표시) */
export function loadAuth(): Promise<SavedAuth | null> {
  if (loaded) return Promise.resolve(saved)
  loading ??= (async () => {
    try {
      const raw = await readFile(authPath(), 'utf8')
      try {
        const s = JSON.parse(raw) as SavedAuth
        s.idPool ??= []
        saved = s
      } catch (err) {
        const broken = join(
          app.getPath('userData'),
          `google-drive.broken-${kstDate()}_${kstTime()}.json`
        )
        await rename(authPath(), broken).catch(() => {})
        log.error(`Google Drive 연결 파일이 깨져 옆에 남겼습니다: ${broken}`, err)
        authProblem = 'Google Drive 연결 정보가 깨졌습니다. 관리자 화면에서 다시 연결해 주세요.'
        saved = null
      }
      loaded = true
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        saved = null
        loaded = true
      } else {
        // 잠깐 읽지 못한 경우(다른 프로그램이 잡고 있음 등)는 다음에 다시 읽는다
        log.warn('Google Drive 연결 파일을 읽지 못했습니다 (다음에 다시)', err)
        return null
      }
    }
    return saved
  })().finally(() => (loading = null))
  return loading
}

export async function persistAuth(): Promise<void> {
  if (saved) await writeFileAtomic(authPath(), JSON.stringify(saved, null, 2))
}

export function currentAuth(): SavedAuth | null {
  return saved
}

/** 새 계정으로 연결했을 때 */
export function setAuth(
  refreshToken: string,
  token: { access: string; expiresInSec: number }
): SavedAuth {
  saved = { ...encode(refreshToken), email: null, rootFolderId: null, idPool: [] }
  loaded = true
  access = { token: token.access, expiresAt: performance.now() + token.expiresInSec * 1000 }
  lastError = null
  authProblem = null
  return saved
}

export async function clearAuth(): Promise<void> {
  saved = null
  loaded = true
  access = null
  lastError = null
  authProblem = null
  await rm(authPath(), { force: true })
}

function encode(token: string): { refreshToken: string; encrypted: boolean } {
  if (safeStorage.isEncryptionAvailable()) {
    return { refreshToken: safeStorage.encryptString(token).toString('base64'), encrypted: true }
  }
  return { refreshToken: token, encrypted: false }
}

export function decodeRefreshToken(s: SavedAuth): string {
  return s.encrypted
    ? safeStorage.decryptString(Buffer.from(s.refreshToken, 'base64'))
    : s.refreshToken
}

export async function postForm(url: string, form: Record<string, string>): Promise<unknown> {
  const res = await fetchWithTimeout(
    url,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(form).toString()
    },
    30_000,
    '구글 로그인 요청'
  )
  const text = await res.text()
  if (!res.ok) {
    const e = new Error(driveErrorMessage(res.status, text)) as Error & {
      status: number
      kind: string
    }
    e.status = res.status
    e.kind = classifyDriveError(res.status, text)
    throw e
  }
  return JSON.parse(text)
}

/** 유효한 access token. 만료됐으면 새로 받는다 (동시에 불려도 갱신은 한 번) */
export async function accessToken(): Promise<string> {
  if (access && access.expiresAt - 60_000 > performance.now()) return access.token
  refreshing ??= refreshAccess().finally(() => (refreshing = null))
  return refreshing
}

async function refreshAccess(): Promise<string> {
  const s = await loadAuth()
  if (!s) throw new Error('Google Drive 가 연결되어 있지 않습니다')
  const { clientId, clientSecret } = getConfig().upload.drive
  let refreshToken: string
  try {
    refreshToken = decodeRefreshToken(s)
  } catch (err) {
    // 다른 PC·다른 Windows 사용자에서 복사한 연결 정보는 풀 수 없다
    authProblem =
      '이 PC 에서는 저장된 구글 연결을 쓸 수 없습니다. 관리자 화면에서 다시 연결해 주세요.'
    const e = new Error(authProblem) as Error & { kind: string }
    e.kind = 'auth'
    log.error('Google Drive 연결 정보 복호화 실패', err)
    throw e
  }
  try {
    const r = (await postForm('https://oauth2.googleapis.com/token', {
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
      client_id: clientId,
      client_secret: clientSecret
    })) as { access_token: string; expires_in: number }
    access = { token: r.access_token, expiresAt: performance.now() + r.expires_in * 1000 }
    lastError = null
    authProblem = null
    return access.token
  } catch (err) {
    lastError = err instanceof Error ? err.message : String(err)
    if ((err as { kind?: string }).kind === 'auth') authProblem = lastError
    throw err
  }
}

/** 401 을 받았을 때: 갖고 있던 access token 을 버린다 (다음 요청에서 새로 받는다) */
export function dropAccessToken(): void {
  access = null
}

export function markAuthProblem(message: string): void {
  authProblem = message
}

export function authState(): { lastError: string | null; problem: string | null } {
  return { lastError, problem: authProblem }
}

export async function driveConnected(): Promise<boolean> {
  return !!(await loadAuth())
}
