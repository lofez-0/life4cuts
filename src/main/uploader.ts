import { app, net } from 'electron'
import { mkdir, readdir, readFile, rename, rm, stat } from 'fs/promises'
import { join } from 'path'
import type { Storage } from '@google-cloud/storage'
import { remoteDir } from '../shared/config'
import { kstDate } from '../shared/time'
import type { AppConfig, CheckResult, UploadProvider, UploadState } from '../shared/types'
import { getConfig } from './config'
import {
  driveBlocked,
  driveConnected,
  ensureSessionFolder,
  forgetFolderIds,
  refillIdPool,
  takeFileId,
  testDrive,
  uploadFileToDrive
} from './drive'
import { writeFileAtomic } from './fsutil'
import { log } from './logger'
import { fetchWithTimeout, withTimeout } from './net'
import { backoffMs, canRunAlongside, combineStates, msUntilNext, pickNext } from './uploadQueue'

// QR 다운로드용 업로드 큐.
// - 작업은 디스크(userData/upload-queue)에 저장되므로 앱이 꺼졌다 켜져도 이어서 올린다.
// - 가장 최근에 시작한 세션부터 올린다 (uploadQueue.ts). 앞 세션을 올리는 중이어도 파일 하나가
//   끝날 때마다 더 새 세션이 기다리는지 보고 양보한다 (지금 손님의 완성 사진이 먼저 올라가게).
// - 같은 세션의 Drive 작업(완성 사진, 영상 두 개)은 차례를 기다리지 않고 한꺼번에 올린다.
//   동시에 올리는 파일은 모든 작업을 합쳐 FILE_SLOTS 개까지만 (느린 와이파이에서 다 같이 느려지지 않게).
// - 실패하면 작업마다 점점 길게 기다렸다가 다시 시도한다. 여러 작업이 연달아 실패하면 큐 전체를 쉬고,
//   인터넷이 다시 연결되면 기다리지 않고 바로 다시 올린다.
// - 다시 시도해도 안 풀리는 문제는 따로 다룬다:
//   · 구글 연결 끊김·저장 공간 꽉 참 → 큐 전체를 멈추고 직원에게 알린다 (health.ts)
//   · 올릴 폴더가 없어짐 → 그 작업만 몇 번 뒤 upload-failed 폴더로 옮긴다
// - Drive 파일은 미리 받은 ID 로 만든다 → 응답이 끊겨 다시 보내도 같은 파일이 두 개 생기지 않는다.
// - 네트워크가 끊겨도 촬영·인쇄 흐름에는 영향을 주지 않는다.

interface UploadFile {
  local: string
  remote: string
  contentType: string
  cacheControl: string
  done: boolean
  /** drive: 이 파일을 만들 ID (처음 올릴 때 받아서 저장해 둔다) */
  driveFileId?: string
}

/** photos = 원본·완성 사진 (완성 화면의 "사진 올리는 중" 상태), video = 영상 */
export type UploadKind = 'photos' | 'video'

interface UploadJob {
  sessionId: string
  /** 작업 파일 이름·상태 표시에 쓰는 키. 예전 작업 파일에는 없다 → sessionId */
  key?: string
  /** 예전 작업 파일에는 없다 → 키로 짐작 */
  kind?: UploadKind
  files: UploadFile[]
  createdAt: string
  /** 예전 작업 파일에는 없다 → gcs */
  provider?: UploadProvider
  /** drive: QR 에 넣은 세션 폴더 ID (미리 받아 둔 것) */
  driveFolderId?: string
  /** drive: 세션 폴더를 만들고 공개 링크까지 걸었는지 */
  driveFolderReady?: boolean
}

export type NewUploadFile = {
  local: string
  name: string
  contentType: string
  cacheControl: string
}

const queueDir = (): string => join(app.getPath('userData'), 'upload-queue')
const failedDir = (): string => join(app.getPath('userData'), 'upload-failed')
const jobPath = (key: string): string => join(queueDir(), `${key}.json`)

const queue: UploadJob[] = []
interface StateEntry {
  sessionId: string
  kind: UploadKind
  state: UploadState
  error?: string
  at: number
}
const states = new Map<string, StateEntry>()
let lastError: string | null = null
let running = false
let wake: (() => void) | null = null

let storageCache: { key: string; storage: Storage } | null = null

const jobKey = (job: UploadJob): string => job.key ?? job.sessionId
const jobKind = (job: UploadJob): UploadKind =>
  job.kind ?? (job.key && !job.key.includes('-extra-') ? 'video' : 'photos')

function setState(job: UploadJob, state: UploadState, error?: string): void {
  states.set(jobKey(job), {
    sessionId: job.sessionId,
    kind: jobKind(job),
    state,
    error,
    at: Date.now()
  })
  // 오래 켜 둬도 커지지 않게, 끝난 지 1시간 넘은 기록은 지운다
  if (states.size > 300) {
    const old = Date.now() - 3600_000
    for (const [k, v] of states) if (v.state === 'done' && v.at < old) states.delete(k)
  }
}

async function getStorage(config: AppConfig): Promise<Storage> {
  const key = `${config.upload.keyFile}|${config.upload.bucket}`
  if (storageCache?.key === key) return storageCache.storage
  const { Storage } = await import('@google-cloud/storage')
  const storage = new Storage({
    keyFilename: config.upload.keyFile || undefined,
    retryOptions: { autoRetry: true, maxRetries: 2 }
  })
  storageCache = { key, storage }
  return storage
}

/** 이 작업을 지금 올릴 수 없는 이유. 올릴 수 있으면 null. 작업은 만들 때 정한 곳으로만 올린다 */
async function notReadyReason(c: AppConfig, job: UploadJob): Promise<string | null> {
  if (!c.upload.enabled) return 'QR 업로드가 꺼져 있습니다'
  if ((job.provider ?? 'gcs') === 'drive') {
    if (!c.upload.drive.clientId || !(await driveConnected()))
      return 'Google Drive 가 연결되어 있지 않습니다'
    return driveBlocked()
  }
  if (!c.upload.bucket || !c.upload.keyFile) return 'QR 업로드 설정(버킷·키 파일)이 없습니다'
  return null
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    const t = setTimeout(done, ms)
    function done(): void {
      clearTimeout(t)
      wake = null
      resolve()
    }
    wake = done
  })
}

/** 한 작업의 파일을 동시에 몇 개까지 올릴지 (요청을 기다리는 시간을 겹쳐서 줄인다) */
const PARALLEL = 3
/** 동시에 올리는 작업 수 (같은 세션의 사진 작업 + 영상 두 개) */
const MAX_JOBS = 3
/** 모든 작업을 합쳐 동시에 올리는 파일 수 */
const FILE_SLOTS = 3
/** 올릴 폴더가 없다는 오류가 몇 번 나면 그 작업을 포기할지 */
const MAX_GONE = 3

let freeSlots = FILE_SLOTS
const slotWaiters: (() => void)[] = []

/** 파일 올리기 자리를 하나 얻어 fn 을 실행한다 (자리가 없으면 먼저 기다린 순서대로) */
async function withFileSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (freeSlots > 0) freeSlots--
  else await new Promise<void>((r) => slotWaiters.push(r))
  try {
    return await fn()
  } finally {
    const next = slotWaiters.shift()
    if (next) next()
    else freeSlots++
  }
}

/** 로그용: 올린 파일 하나 */
interface SentFile {
  name: string
  bytes: number
  ms: number
}

const sec = (ms: number): string => `${(ms / 1000).toFixed(1)}초`
const mb = (bytes: number): string => `${(bytes / 1_000_000).toFixed(1)}MB`

/** "업로드 완료" 로그 뒤에 붙일 크기·시간 (현장에서 인터넷이 느린지 보려고) */
function describeSent(sent: SentFile[], totalMs: number): string {
  if (sent.length === 0) return ''
  const files =
    sent.length <= 3
      ? sent.map((f) => `${f.name} ${mb(f.bytes)} ${sec(f.ms)}`).join(', ')
      : `파일 ${sent.length}개 ${mb(sent.reduce((n, f) => n + f.bytes, 0))}`
  return ` (${files} · 전체 ${sec(totalMs)})`
}

/** 다운로드 페이지(index.html)는 사진·영상을 다 올린 뒤 마지막에 올린다 (열렸을 때 파일이 다 있게) */
const isPage = (f: UploadFile): boolean => f.contentType.startsWith('text/html')

/** 더 새 세션의 작업이 기다리고 있어 지금 작업을 잠시 멈출 때 */
class YieldToNewer extends Error {}

/**
 * items 를 limit 개씩 동시에 처리한다. stop() 이 true 가 되면 새 항목을 시작하지 않는다.
 * 하나라도 실패하면 나머지가 끝난 뒤 그 오류를 던진다.
 */
async function eachLimit<T>(
  items: T[],
  limit: number,
  fn: (t: T) => Promise<void>,
  stop: () => boolean
): Promise<void> {
  let next = 0
  let failed: unknown = null
  const worker = async (): Promise<void> => {
    while (next < items.length && !failed && !stop()) {
      const item = items[next++]
      try {
        await fn(item)
      } catch (err) {
        failed ??= err
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
  if (failed) throw failed
}

/** 작업별 재시도 정보 (메모리에만 둔다. 앱을 다시 켜면 바로 다시 시도한다) */
const retry = new WeakMap<UploadJob, { failures: number; gone: number; nextTryAt: number }>()
const nextTryAt = (job: UploadJob): number => retry.get(job)?.nextTryAt ?? 0

/** 지금 올리고 있는 작업 (같이 올리는 작업은 모두 같은 세션이다: canRunAlongside) */
const inflight = new Set<UploadJob>()

/** job 보다 더 새로 시작한 세션의 작업이 지금 올릴 수 있는 상태로 기다리는지 */
function newerWaiting(job: UploadJob): boolean {
  const next = pickNext(queue, Date.now(), nextTryAt)
  return !!next && !inflight.has(next) && next.sessionId !== job.sessionId
}

async function uploadJob(job: UploadJob, config: AppConfig): Promise<SentFile[]> {
  const sent: SentFile[] = []
  const drive = job.provider === 'drive'
  // 작업 파일 쓰기는 fsutil 이 경로마다 차례대로 처리한다 (마지막 내용이 남는다)
  const save = (): Promise<void> => writeFileAtomic(jobPath(jobKey(job)), JSON.stringify(job))
  if (drive && !job.driveFolderReady) {
    // 보통은 촬영하는 동안 미리 만들어 두어서 바로 끝난다
    await ensureSessionFolder(
      job.driveFolderId!,
      `${kstDate(new Date(job.createdAt))} ${job.sessionId}`
    )
    job.driveFolderReady = true
    await save()
  }
  const bucket = drive ? null : (await getStorage(config)).bucket(config.upload.bucket)

  const uploadOne = async (f: UploadFile): Promise<void> => {
    let bytes: number
    try {
      bytes = (await stat(f.local)).size
    } catch {
      // 원본 파일이 사라졌으면 그 파일만 건너뛴다 (큐 전체가 막히지 않게)
      log.warn(`업로드할 파일이 없어 건너뜀: ${f.local}`)
      f.done = true
      return
    }
    // 처음 올릴 때 받은 ID 를 먼저 저장해 두고 그 ID 로 만든다 (다시 보내도 중복이 생기지 않게)
    if (drive && !f.driveFileId) {
      f.driveFileId = await takeFileId()
      await save()
    }
    const ms = await withFileSlot(async () => {
      const t = Date.now()
      if (drive) {
        await uploadFileToDrive(f.local, f.remote, f.contentType, job.driveFolderId!, f.driveFileId)
      } else {
        await withTimeout(
          bucket!.upload(f.local, {
            destination: f.remote,
            resumable: false,
            metadata: { contentType: f.contentType, cacheControl: f.cacheControl }
          }),
          120_000,
          '업로드'
        )
      }
      return Date.now() - t
    })
    sent.push({ name: f.remote.split('/').pop() ?? f.remote, bytes, ms })
    f.done = true
    await save()
  }

  let yielded = false
  const stop = (): boolean => (yielded ||= newerWaiting(job))

  // 올리는 동안 파일이 덧붙을 수 있어서(addUploadFiles) 남은 파일이 없을 때까지 되풀이한다
  for (;;) {
    const media = job.files.filter((f) => !f.done && !isPage(f))
    if (media.length) {
      // 목록 순서대로(완성 사진 먼저) 시작한다
      await eachLimit(media, PARALLEL, uploadOne, stop)
      if (yielded) throw new YieldToNewer()
      continue
    }
    const pages = job.files.filter((f) => !f.done && isPage(f))
    if (!pages.length) return sent
    // 같은 페이지를 여러 번 덧붙였으면 마지막 것(가장 최신 내용)만 올린다
    const last = pages[pages.length - 1]
    await uploadOne(last)
    for (const p of pages) if (p.remote === last.remote) p.done = true
    await save()
  }
}

/**
 * 서로 다른 작업이 연달아 실패한 횟수. 두 작업 이상이 연달아 실패하면 인터넷·설정 문제로 보고
 * 큐 전체를 잠깐 쉰다 (밀린 작업이 많을 때 실패를 몰아서 되풀이하지 않게).
 * 한 작업만 계속 실패하면(그 세션만의 문제) 다른 작업은 쉬지 않고 올린다.
 */
let failStreak = 0
let pauseUntil = 0

/** 쉬고 있던 작업을 모두 바로 다시 시도하게 한다 (인터넷이 돌아왔을 때, 설정을 바꿨을 때) */
function retryAllNow(): void {
  failStreak = 0
  pauseUntil = 0
  for (const j of queue) {
    const r = retry.get(j)
    if (r) r.nextTryAt = 0
  }
  wake?.()
}

function removeFromQueue(job: UploadJob): void {
  const i = queue.indexOf(job)
  if (i >= 0) queue.splice(i, 1)
}

/** 다시 시도해도 안 되는 작업은 upload-failed 폴더로 옮겨 둔다 (직원이 나중에 확인) */
async function giveUp(job: UploadJob, reason: string): Promise<void> {
  removeFromQueue(job)
  const key = jobKey(job)
  setState(job, 'retrying', reason)
  log.error(`업로드를 포기하고 upload-failed 로 옮깁니다: ${key} (${reason})`)
  try {
    await mkdir(failedDir(), { recursive: true })
    await rename(jobPath(key), join(failedDir(), `${key}.json`))
  } catch (err) {
    log.warn(`실패한 업로드 작업 파일 옮기기 실패: ${key}`, err)
  }
}

/** 작업 하나를 올리고 결과(완료·양보·실패)를 처리한다 */
async function processJob(job: UploadJob): Promise<void> {
  const key = jobKey(job)
  setState(job, 'uploading')
  const started = Date.now()
  let sent: SentFile[]
  try {
    sent = await uploadJob(job, getConfig())
  } catch (err) {
    if (err instanceof YieldToNewer) {
      // 더 새 세션 먼저. 이 작업은 실패가 아니므로 기다리지 않고 다음에 이어서 올린다
      setState(job, 'queued')
      return
    }
    const r = retry.get(job) ?? { failures: 0, gone: 0, nextTryAt: 0 }
    r.failures++
    lastError = err instanceof Error ? err.message : String(err)
    const kind = (err as { kind?: string }).kind
    setState(job, 'retrying', lastError)
    if (kind === 'gone' && ++r.gone >= MAX_GONE) {
      await giveUp(job, lastError)
      return
    }
    r.nextTryAt = Date.now() + backoffMs(r.failures)
    retry.set(job, r)
    if (kind === 'auth' || kind === 'quota') {
      // 다시 시도해도 풀리지 않는다 → 큐 전체를 멈추고 직원에게 알린다 (다른 작업도 같은 문제)
      pauseUntil = Date.now() + 60_000
      log.error(`업로드를 멈춥니다 (관리자 확인 필요): ${lastError}`)
    } else {
      failStreak++
      if (failStreak >= 2) pauseUntil = Date.now() + backoffMs(failStreak - 1)
    }
    log.warn(`업로드 실패 (${r.failures}번째), 나중에 다시 시도: ${key}`, err)
    return
  }

  // 다 올렸다. 작업 파일을 못 지워도(백신 검사 등) 완료로 본다
  removeFromQueue(job)
  setState(job, 'done')
  lastError = null
  failStreak = 0
  log.info(`업로드 완료: ${key}${describeSent(sent, Date.now() - started)}`)
  await rm(jobPath(key), { force: true }).catch((e) =>
    log.warn(`업로드 작업 파일 지우기 실패: ${key}`, e)
  )
  // 올라갔다는 건 인터넷이 된다는 뜻 → 쉬고 있던 다른 작업도 바로 다시 시도, 폴더 ID 도 채운다
  if (queue.some((j) => nextTryAt(j) > Date.now())) retryAllNow()
  if (job.provider === 'drive') void refillIdPool()
}

async function run(): Promise<void> {
  if (running) return
  running = true
  try {
    while (queue.length > 0) {
      const now = Date.now()
      if (now < pauseUntil) {
        await sleep(pauseUntil - now)
        continue
      }
      // 가장 최근에 시작한 세션부터 (지금 완성 화면 앞의 손님이 가장 급하다)
      const waiting = queue.filter((j) => !inflight.has(j))
      const job = pickNext(waiting, now, nextTryAt)
      if (job && inflight.size < MAX_JOBS && canRunAlongside(job, [...inflight])) {
        const blocked = await notReadyReason(getConfig(), job)
        if (blocked) {
          // 업로드가 꺼져 있거나 연결·저장 공간 문제: 작업은 디스크에 남겨두고 1분 뒤 다시 본다
          setState(job, 'retrying', blocked)
          const r = retry.get(job)
          retry.set(job, {
            failures: r?.failures ?? 0,
            gone: r?.gone ?? 0,
            nextTryAt: now + 60_000
          })
          continue
        }
        inflight.add(job)
        void processJob(job)
          .catch((err) => log.error(`업로드 처리 중 예상 못 한 오류: ${jobKey(job)}`, err))
          .finally(() => {
            inflight.delete(job)
            wake?.()
          })
        continue
      }
      // 지금 시작할 작업이 없다: 올리는 작업이 끝나거나 새 작업이 들어오면 깨어난다.
      // 모두 쉬는 중이면 가장 먼저 다시 시도할 때까지 기다린다.
      await sleep(!job && waiting.length > 0 ? msUntilNext(waiting, now, nextTryAt) : 60_000)
    }
  } finally {
    running = false
  }
}

/** 인터넷이 끊겼다 돌아오면 기다리지 않고 바로 다시 올린다 (폴더 ID 도 채운다) */
let onlineTimer: ReturnType<typeof setInterval> | null = null
function watchOnline(): void {
  let wasOnline = net.isOnline()
  onlineTimer ??= setInterval(() => {
    const online = net.isOnline()
    if (online && !wasOnline) {
      log.info('인터넷이 다시 연결되었습니다')
      if (queue.length > 0) retryAllNow()
      const c = getConfig().upload
      if (c.enabled && c.provider === 'drive') void refillIdPool()
    }
    wasOnline = online
  }, 2_000)
}

export async function startUploader(): Promise<void> {
  await mkdir(queueDir(), { recursive: true })
  for (const name of await readdir(queueDir())) {
    if (!name.endsWith('.json')) continue
    try {
      const job = JSON.parse(await readFile(join(queueDir(), name), 'utf8')) as UploadJob
      queue.push(job)
      setState(job, 'queued')
    } catch (err) {
      log.warn(`깨진 업로드 작업 파일 무시: ${name}`, err)
    }
  }
  if (queue.length) log.info(`남은 업로드 작업 ${queue.length}개를 이어서 올립니다`)
  // 이미 쓴 폴더 ID 가 미리 받아 둔 목록에 남아 있으면 뺀다 (다른 손님에게 다시 나가지 않게)
  const usedFolders = queue.map((j) => j.driveFolderId).filter((id): id is string => !!id)
  await forgetFolderIds(usedFolders).catch((e) => log.warn('폴더 ID 정리 실패', e))
  watchOnline()
  void run()
}

function toUploadFiles(files: NewUploadFile[], sessionId: string, drive: boolean): UploadFile[] {
  const dir = remoteDir(getConfig(), sessionId)
  return files.map((f) => ({
    local: f.local,
    // Drive 는 폴더 안의 파일 이름만 쓴다
    remote: drive ? f.name : `${dir}/${f.name}`,
    contentType: f.contentType,
    cacheControl: f.cacheControl,
    done: false
  }))
}

/**
 * 세션 업로드에 파일을 넣는다 (찍은 원본, 완성 사진, 영상).
 * - photos: 아직 올리는 중인 사진 작업이 있으면 그 끝에 붙이고, 없으면 작업을 새로 만든다
 * - video: Drive 는 늘 따로 작업을 만든다 (사진이 먼저 끝나 QR 이 빨리 열리게).
 *   GCS 는 다운로드 페이지가 영상보다 먼저 올라가지 않게 올리는 중인 사진 작업이 있으면 그 끝에 붙인다.
 */
export async function addUploadFiles(
  sessionId: string,
  files: NewUploadFile[],
  target: { driveFolderId?: string; kind: UploadKind }
): Promise<void> {
  const drive = !!target.driveFolderId
  const canJoin = target.kind === 'photos' || !drive
  const pending = canJoin
    ? queue.find((j) => j.sessionId === sessionId && jobKind(j) === 'photos')
    : undefined
  if (pending) {
    pending.files.push(...toUploadFiles(files, sessionId, pending.provider === 'drive'))
    await writeFileAtomic(jobPath(jobKey(pending)), JSON.stringify(pending)).catch((e) =>
      log.error(`업로드 작업 파일 저장 실패 (앱을 끄기 전까지는 올립니다): ${jobKey(pending)}`, e)
    )
    // 실패해서 쉬던 작업이면 새 파일이 생겼으니 바로 다시 시도한다
    const r = retry.get(pending)
    if (r) r.nextTryAt = 0
    pauseUntil = 0
    wake?.()
    void run()
    return
  }
  const tag = target.kind === 'photos' ? 'extra' : 'video'
  const job: UploadJob = {
    sessionId,
    // 한 세션에 작업이 여러 개 생길 수 있다 → 작업마다 다른 키
    key: `${sessionId}-${tag}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`,
    kind: target.kind,
    createdAt: new Date().toISOString(),
    provider: drive ? 'drive' : 'gcs',
    driveFolderId: target.driveFolderId,
    // 폴더는 보통 이미 있다 (ensureSessionFolder 는 한 번 만든 폴더를 기억해서 바로 끝난다)
    driveFolderReady: false,
    files: toUploadFiles(files, sessionId, drive)
  }
  // 작업 파일을 못 써도(디스크 문제) 메모리 큐에는 넣어서 이번 실행 동안은 올린다
  await writeFileAtomic(jobPath(jobKey(job)), JSON.stringify(job)).catch((e) =>
    log.error(`업로드 작업 파일 저장 실패 (앱을 끄기 전까지는 올립니다): ${jobKey(job)}`, e)
  )
  queue.push(job)
  setState(job, 'queued')
  // 쉬는 중이던 업로드 루프를 깨워 새 작업부터 올리게 한다 (큐 전체가 쉬는 중이어도 새 작업은 한 번 시도)
  pauseUntil = 0
  wake?.()
  void run()
}

/** 설정이 바뀌면 기다리던 재시도를 바로 깨운다 */
export function nudgeUploader(): void {
  storageCache = null
  retryAllNow()
  void run()
}

/** 완성 화면에 보여줄 이 세션의 사진 업로드 상태 (사진 작업 여러 개를 합친다, 영상 작업은 뺀다) */
export function uploadStatus(sessionId: string): { state: UploadState; error?: string } {
  const list: { state: UploadState; error?: string }[] = []
  for (const st of states.values()) {
    if (st.sessionId === sessionId && st.kind === 'photos') list.push(st)
  }
  return combineStates(list)
}

export function uploadQueueInfo(): { pending: number; lastError: string | null } {
  return { pending: queue.length, lastError }
}

/** 직원 경고용: 오래 못 올리고 있는 작업, 포기한 작업 */
export async function uploadProblems(): Promise<string[]> {
  const out: string[] = []
  const stuck = queue.filter((j) => (retry.get(j)?.failures ?? 0) >= 3).length
  if (stuck > 0) out.push(`업로드 ${stuck}건이 계속 실패하고 있어요 (인터넷 확인)`)
  try {
    const failed = (await readdir(failedDir())).filter((n) => n.endsWith('.json')).length
    if (failed > 0) out.push(`올리기를 포기한 업로드 ${failed}건이 있어요 (upload-failed 폴더)`)
  } catch {
    // 폴더가 없으면 포기한 작업도 없다
  }
  return out
}

/** 관리자 화면의 "업로드 테스트": 올리기 → 공개 주소로 받아보기 → 지우기 */
export async function testUpload(): Promise<CheckResult> {
  const config = getConfig()
  if (config.upload.provider === 'drive') {
    const sample = join(app.getPath('temp'), 'life4cuts-drive-test.txt')
    await writeFileAtomic(sample, 'ok')
    return testDrive(sample)
  }
  if (!config.upload.bucket || !config.upload.keyFile) {
    return { ok: false, message: '버킷 이름과 키 파일을 먼저 설정해 주세요.' }
  }
  try {
    const storage = await getStorage(config)
    const name = `${remoteDir(config, '_healthcheck')}/${Date.now()}.txt`
    const file = storage.bucket(config.upload.bucket).file(name)
    await withTimeout(
      file.save('ok', { resumable: false, contentType: 'text/plain' }),
      30_000,
      '업로드'
    )

    const base =
      config.upload.publicBaseUrl || `https://storage.googleapis.com/${config.upload.bucket}`
    const res = await fetchWithTimeout(
      `${base}/${name}`,
      { cache: 'no-store' },
      15_000,
      '공개 주소 확인'
    )
    await file.delete({ ignoreNotFound: true }).catch(() => {})

    if (res.status !== 200) {
      return {
        ok: false,
        message: `업로드는 되지만 공개 주소로 열리지 않습니다 (HTTP ${res.status}). 버킷 공개 읽기 권한(allUsers: roles/storage.legacyObjectReader)을 확인해 주세요.`
      }
    }
    return { ok: true, message: '업로드와 공개 주소 접속이 모두 정상입니다.' }
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : String(err) }
  }
}
