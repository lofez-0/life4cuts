import { app } from 'electron'
import { randomBytes } from 'crypto'
import { mkdir, readdir, writeFile } from 'fs/promises'
import { join } from 'path'
import { downloadPageUrl, driveFolderUrl, uploadReady } from '../shared/config'
import type { FinalizeRequest, FinalizeResult, SessionStatus, VideoKind } from '../shared/types'
import { getConfig } from './config'
import { renderDownloadPage } from './downloadPage'
import { driveConnected, prepareSessionFolder, takeFolderId } from './drive'
import { kstDate, kstTime } from '../shared/time'
import { writeFileAtomic } from './fsutil'
import { log } from './logger'
import { enqueuePrint, printStatus } from './printer'
import { addUploadFiles, uploadStatus, type NewUploadFile } from './uploader'
import {
  VIDEO_INFO,
  VIDEO_ORDER,
  finalUpload,
  pageUpload,
  photoUpload,
  videoUpload,
  type UploadProviderKind
} from './uploadNaming'

// 손님 한 명의 촬영 = 세션 하나.
// 저장 위치: <saveDir>/<YYYY-MM-DD>/<HH-mm-ss>_<id>/  (한국 시간)
//   original-01.jpg ... (찍는 즉시 저장 → 중간에 앱이 꺼져도 남는다)
//   final.jpg, session.json, index.html, live.mp4, timelapse.mp4
//
// QR 업로드는 촬영을 시작할 때 주소를 정하고(reserveDownload), 원본은 찍는 즉시 올리기 시작한다.
// 마무리 때는 완성 사진(과 GCS 다운로드 페이지)만 남아서 손님이 QR 을 빨리 열 수 있다.

interface Session {
  id: string
  dir: string
  createdAt: Date
  originals: Map<number, string>
  /** 합성 전에 미리 정한 QR 주소 (사진에 인쇄하므로 마무리보다 먼저 필요하다) */
  download?: { url: string | null; driveFolderId?: string }
  /** 마무리를 시작해 QR 주소가 인쇄물에 정해졌는지 (그 뒤로는 주소를 바꾸지 않는다) */
  downloadLocked?: boolean
  /** 이 세션의 업로드 작업을 만들었는지 (다음 파일부터는 덧붙인다) */
  uploaded?: boolean
  /** 업로드에 넣은 원본 파일 이름 (마무리 때 빠진 것만 더 넣는다) */
  queuedOriginals: Set<string>
  /** 업로드 작업 만들기를 한 번에 하나씩 하기 위한 줄 */
  uploadChain: Promise<unknown>
  /** 마무리 때 정리한 원본 파일 이름 (다운로드 페이지를 다시 만들 때 쓴다) */
  originalNames?: string[]
  /** 저장한 영상 파일 이름 (GCS 다운로드 페이지를 다시 만들 때 쓴다) */
  videos?: Partial<Record<VideoKind, string>>
}

const sessions = new Map<string, Session>()

const pad = (n: number): string => String(n).padStart(2, '0')

/** QR 주소에 들어가는 추측하기 어려운 id (80비트) */
function newId(): string {
  const alphabet = 'abcdefghijkmnpqrstuvwxyz23456789'
  return [...randomBytes(16)].map((b) => alphabet[b % alphabet.length]).join('')
}

const originalName = (index: number): string => `original-${pad(index + 1)}.jpg`

export async function startSession(): Promise<{ id: string }> {
  const now = new Date()
  const id = newId()
  const day = kstDate(now)
  const leaf = `${kstTime(now)}_${id}`
  let dir = join(getConfig().saveDir, day, leaf)
  try {
    await mkdir(dir, { recursive: true })
  } catch (err) {
    // 저장 폴더를 쓸 수 없으면(USB 빠짐, 권한 등) 앱 데이터 폴더에라도 저장해서 촬영을 이어간다
    log.error(`저장 폴더를 쓸 수 없어 예비 폴더에 저장합니다: ${dir}`, err)
    dir = join(app.getPath('userData'), 'photos-fallback', day, leaf)
    await mkdir(dir, { recursive: true })
  }
  sessions.set(id, {
    id,
    dir,
    createdAt: now,
    originals: new Map(),
    queuedOriginals: new Set(),
    uploadChain: Promise.resolve()
  })
  // 오래된 세션 정보는 메모리에서 정리 (파일은 그대로 둔다)
  if (sessions.size > 50) sessions.delete(sessions.keys().next().value!)
  log.info(`세션 시작: ${id} → ${dir}`)
  return { id }
}

function getSession(id: string): Session {
  const s = sessions.get(id)
  if (!s) throw new Error(`알 수 없는 세션: ${id}`)
  return s
}

export async function saveOriginal(id: string, index: number, data: ArrayBuffer): Promise<void> {
  const s = getSession(id)
  const name = originalName(index)
  const local = join(s.dir, name)
  await writeFile(local, Buffer.from(data))
  s.originals.set(index, name)
  // 찍는 즉시 올리기 시작한다 (촬영하는 동안은 인터넷을 쓰는 일이 없다). 실패하면 마무리 때 다시 넣는다
  try {
    if (await queueUpload(s, (x) => [photoUpload(provider(x), local, name)], 'photos'))
      s.queuedOriginals.add(name)
  } catch (err) {
    log.warn(`원본 바로 올리기 예약 실패 (마무리 때 다시): ${id} ${name}`, err)
  }
}

const provider = (s: Session): UploadProviderKind => (s.download?.driveFolderId ? 'drive' : 'gcs')

/**
 * 세션 업로드에 파일을 넣는다. 처음이면 작업을 만들고, 그다음부터는 덧붙인다.
 * 업로드를 안 쓰거나 QR 주소가 없으면 아무것도 하지 않고 false.
 * 영상은 사진 작업이 있을 때만 넣는다. 한 세션의 호출은 차례대로 처리한다 (작업이 둘로 갈라지지 않게).
 */
function queueUpload(
  s: Session,
  files: (s: Session) => NewUploadFile[],
  kind: 'photos' | 'video'
): Promise<boolean> {
  const job = s.uploadChain.then(async () => {
    await reserveDownload(s.id)
    const d = s.download
    if (!d?.url) return false
    if (kind === 'video' && !s.uploaded) return false
    await addUploadFiles(s.id, files(s), { driveFolderId: d.driveFolderId, kind })
    s.uploaded = true
    return true
  })
  s.uploadChain = job.catch(() => {})
  return job
}

/**
 * 이 세션의 QR 주소를 정한다 (네트워크 없이 바로).
 * - GCS: 세션 id 로 주소가 정해진다
 * - Drive: 미리 받아 둔 폴더 ID 를 하나 꺼낸다 (없으면 null)
 * 여러 번 불러도 같은 주소를 준다. 촬영을 시작할 때 한 번, 합성하기 전에 한 번 부른다.
 * Drive 폴더 ID 가 없어 QR 없이 정해졌어도, 마무리 전까지는 부를 때마다 다시 꺼내 본다
 * (인터넷이 돌아와 ID 를 다시 받았으면 그 손님부터 QR 이 나온다).
 */
export async function reserveDownload(id: string): Promise<{ url: string | null }> {
  const s = getSession(id)
  const config = getConfig()
  const retryDrive =
    !s.downloadLocked &&
    s.download?.url === null &&
    config.upload.enabled &&
    config.upload.provider === 'drive'
  if (!s.download || retryDrive) {
    const drive = config.upload.provider === 'drive'
    const ready = uploadReady(config, drive && (await driveConnected().catch(() => false)))
    if (!ready) {
      if (config.upload.enabled && !s.download) log.warn(`업로드 설정이 모자라 QR 없이 진행: ${id}`)
      s.download = { url: null }
    } else if (config.upload.provider === 'drive') {
      const folderId = await takeFolderId().catch(() => null)
      if (!folderId) log.warn(`Google Drive 폴더 ID 가 없어 QR 없이 진행: ${id}`)
      // 촬영하는 동안 세션 폴더를 미리 만들어 두면 마무리 때는 사진만 올리면 된다
      else prepareSessionFolder(folderId, `${kstDate(s.createdAt)} ${id}`)
      s.download = folderId
        ? { url: driveFolderUrl(folderId), driveFolderId: folderId }
        : { url: null }
    } else s.download = { url: downloadPageUrl(config, id) }
  }
  return { url: s.download.url }
}

export async function finalizeSession(req: FinalizeRequest): Promise<FinalizeResult> {
  const s = getSession(req.id)
  const config = getConfig()
  const finalPath = join(s.dir, 'final.jpg')
  await writeFileAtomic(finalPath, Buffer.from(req.finalJpeg))

  // 인쇄가 가장 중요하므로 저장 직후 바로 보낸다
  enqueuePrint({ sessionId: s.id, imagePath: finalPath, copies: req.copies })

  const originals = [...s.originals.entries()].sort((a, b) => a[0] - b[0]).map(([, name]) => name)
  s.originalNames = originals
  await writeFileAtomic(
    join(s.dir, 'session.json'),
    JSON.stringify(
      {
        id: s.id,
        createdAt: s.createdAt.toISOString(),
        frameId: req.frameId,
        filterId: req.filterId,
        copies: req.copies,
        selected: req.selected,
        originals
      },
      null,
      2
    )
  ).catch((e) => log.warn('session.json 저장 실패', e))

  await reserveDownload(s.id)
  // 합성(인쇄물의 QR)은 이미 끝났으므로 이제부터 주소를 바꾸지 않는다
  s.downloadLocked = true
  const url = s.download?.url ?? null
  if (url) {
    try {
      const p = provider(s)
      const files = [
        finalUpload(p, finalPath),
        // 찍을 때 못 넣은 원본이 있으면 (보통은 없다)
        ...originals
          .filter((name) => !s.queuedOriginals.has(name))
          .map((name) => photoUpload(p, join(s.dir, name), name))
      ]
      if (p === 'gcs') {
        // GCS: 다운로드 페이지는 사진을 다 올린 뒤 마지막에 올라간다 (uploader 가 순서를 지킨다)
        await writeFile(
          join(s.dir, 'index.html'),
          renderDownloadPage({
            eventName: config.eventName,
            createdAt: s.createdAt,
            final: 'final.jpg',
            originals
          }),
          'utf8'
        )
        files.push(pageUpload(s.dir))
      }
      if (!(await queueUpload(s, () => files, 'photos'))) return { downloadUrl: null }
      for (const name of originals) s.queuedOriginals.add(name)
    } catch (err) {
      log.error(`업로드 예약 실패: ${s.id}`, err)
      return { downloadUrl: null }
    }
  }

  log.info(
    `세션 완료: ${s.id} (프레임 ${req.frameId}, 필터 ${req.filterId}, ${req.copies}장${provider(s) === 'drive' ? ', Drive' : ''})`
  )
  return { downloadUrl: url }
}

/**
 * 완성 화면에서 만든 영상(프레임 영상 / 촬영 영상)을 저장하고, 사진을 올린 곳에 같이 올린다.
 * 인쇄를 늦추지 않도록 마무리(finalize) 뒤에 따로 받는다. 두 영상은 만들어지는 대로 따로 온다.
 */
export async function saveVideo(
  id: string,
  kind: VideoKind,
  data: ArrayBuffer,
  ext: 'mp4' | 'webm'
): Promise<void> {
  const s = getSession(id)
  const info = VIDEO_INFO[kind]
  const name = `${info.file}.${ext}`
  const local = join(s.dir, name)
  await writeFileAtomic(local, Buffer.from(data))
  s.videos = { ...s.videos, [kind]: name }
  log.info(
    `${kind === 'live' ? '프레임' : '촬영'} 영상 저장: ${id} (${(data.byteLength / 1_000_000).toFixed(1)}MB, ${ext})`
  )
  if (!s.uploaded) return

  if (provider(s) === 'drive') {
    await queueUpload(s, () => [videoUpload('drive', kind, local, ext)], 'video')
    return
  }
  // GCS: 영상을 올린 뒤, 지금까지 만든 영상이 모두 들어간 다운로드 페이지로 바꿔 올린다
  const htmlPath = join(s.dir, 'index.html')
  await writeFile(
    htmlPath,
    renderDownloadPage({
      eventName: getConfig().eventName,
      createdAt: s.createdAt,
      final: 'final.jpg',
      originals: s.originalNames ?? [],
      videos: VIDEO_ORDER.filter((k) => s.videos?.[k]).map((k) => ({
        file: s.videos![k]!,
        label: VIDEO_INFO[k].label
      }))
    }),
    'utf8'
  )
  await queueUpload(s, () => [videoUpload('gcs', kind, local, ext), pageUpload(s.dir)], 'video')
}

export function sessionStatus(id: string): SessionStatus {
  return { print: printStatus(id), upload: uploadStatus(id) }
}

export async function countSessionsToday(): Promise<number> {
  const day = kstDate()
  try {
    const entries = await readdir(join(getConfig().saveDir, day), { withFileTypes: true })
    return entries.filter((e) => e.isDirectory()).length
  } catch {
    return 0
  }
}
