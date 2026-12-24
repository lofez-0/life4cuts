import { BrowserWindow, webContents } from 'electron'
import { execFile } from 'child_process'
import { randomUUID } from 'crypto'
import { writeFile, rm } from 'fs/promises'
import { join } from 'path'
import { pathToFileURL } from 'url'
import type { CheckResult, PrintStatus, PrinterHealth, PrinterInfo } from '../shared/types'
import { getConfig } from './config'
import { log } from './logger'
import { findSavedPhoto } from './printAdopt'
import { findDocName, makeDocName, newSheet, summarizeSheets, type Sheet } from './printOrder'
import { assignSheets, countByPrinter, planRebalance, type PrinterSlot } from './printPlan'
import {
  BUSY_JOB,
  JOB,
  forgetJobs,
  initialWatch,
  isWaitingJob,
  judgeLane,
  parseHealth,
  shouldMoveJobs,
  shouldTakePrinting,
  statusReason,
  type HealthSnapshot,
  type LaneProblem,
  type LaneWatch,
  type QueueJob
} from './printWatch'

// EPSON L6490 + 4x6 광택 포토 용지 기준.
// - 용지 크기는 4x6 인치(101.6 x 152.4mm), 여백 없이 출력한다.
// - "테두리 없음"은 Electron 에서 켤 수 없으므로 Windows 프린터 기본 설정에서 켜 둬야 한다 (README 참고).
// - copies 옵션은 일부 드라이버에서 무시되므로 1장씩 따로 보낸다.
//
// 프린터 여러 대 (최대 MAX_PRINTERS 대, 모두 같은 기종 기준):
// - 인쇄할 장마다 가장 먼저 비는 프린터로 나눠 보낸다 (printPlan.ts). 2장이면 2대가 1장씩 동시에 뽑는다.
// - 프린터마다 작업 줄이 따로 있어서 서로 기다리지 않는다.
// - 한 장을 프린터로 넘기는 데 PRINT_TIMEOUT_MS 넘게 걸리면(드라이버·스풀러 멈춤) 창을 닫고 실패로 친다.
// - 보내다 실패하면 그 프린터를 잠시 빼고 남은 장을 다른 프린터로 다시 보낸다.
//
// 프린터 상태는 뒤에서 10초마다 PowerShell 로 읽는다 (인쇄를 보낼 때는 기다리지 않고 읽어 둔 값만 쓴다).
// - Get-Printer 의 상태 + Get-PrintJob 의 대기열을 보고 못 쓰는 프린터를 정한다 (printWatch.ts)
//   · 용지 없음은 실제로 뽑으려 할 때 알게 되므로 대기열 작업 상태(PaperOut, Error ...)를 본다
//   · Wi-Fi 프린터는 꺼져도 Normal 이라고 할 수 있어서 대기열이 한참 안 줄면 멈춘 것으로 본다
// - 못 쓰는 프린터는 나아질 때까지 새 장을 주지 않는다
// - 그 대기열에 걸린 우리 장은 (다른 프린터가 있으면) Remove-PrintJob 으로 꺼내 다른 프린터로 다시 보낸다.
//   장마다 인쇄 페이지 <title> 을 따로 붙여서 Windows 대기열 문서 이름으로 알아본다 (printOrder.ts)
//   · 기다리는 장은 바로 옮기고, 뽑는 중인 장은 문제가 오래 이어질 때만 꺼낸다 (두 번 나오거나 막히지 않게)
// - 쓸 수 있는 프린터끼리 밀린 장수가 2장 이상 차이 나면 기다리는 장을 옮겨 고르게 맞춘다
// - 앱을 다시 켰을 때 대기열에 남아 있던 우리 장은 저장 폴더에서 사진을 찾아 이어받는다 (printAdopt.ts)
// - 프린터가 한 대뿐이면 지우지 않고 "확인 필요"로만 알린다 (직원이 용지를 넣으면 그대로 나온다)

const PAGE_4X6_MICRONS = { width: 101_600, height: 152_400 }
/** 보내다 실패한 프린터를 빼 두는 시간 */
const DOWN_MS = 60_000
/** 한 장을 프린터로 넘기는 데(창 열기·이미지 읽기·인쇄) 이보다 오래 걸리면 멈춘 것으로 본다 */
const PRINT_TIMEOUT_MS = 60_000
/** Windows 프린터 상태를 뒤에서 다시 읽는 간격 */
const HEALTH_INTERVAL_MS = 10_000
/** 상태를 이만큼 못 읽었으면 예전 결과는 믿지 않는다 (모르면 보낼 수 있다고 본다) */
const HEALTH_STALE_MS = 60_000
/** PowerShell 이 이보다 오래 걸리면 포기한다 */
const POWERSHELL_TIMEOUT_MS = 15_000
/** 뽑는 중인 장을 꺼내 옮기는 최대 횟수 (고장 난 프린터들 사이를 계속 오가지 않게) */
const MAX_MOVES = 2
/** 끝난 손님 기록을 지우는 시간 */
const ORDER_KEEP_MS = 6 * 60 * 60_000

interface PrintJob {
  sessionId: string
  imagePath: string
  copies: number
}

/** 프린터 한 대의 실행 상태 (이름으로 구분해서 설정이 바뀌어도 이어 쓴다) */
interface Lane {
  busyUntil: number
  /** 보내다 실패해서 빼 둔 시각까지 */
  downUntil: number
  chain: Promise<void>
  /** 대기열이 줄어드는지 지켜본 기록 */
  watch: LaneWatch
  /** 마지막 점검에서 본 문제 (없으면 null) */
  problem: LaneProblem | null
  /** 설정한 프린터가 Windows 에 없음 */
  missing: boolean
  /** 마지막 점검에서 본 Windows 대기열 */
  queue: QueueJob[]
  /** 로그에 마지막으로 남긴 이유 (바뀔 때만 남긴다) */
  loggedReason: string | null
}

/** 손님 한 명의 인쇄 */
interface Order {
  sessionId: string
  imagePath: string
  sheets: Sheet[]
  status: PrintStatus
  createdAt: number
}

const lanes = new Map<string, Lane>()
const orders = new Map<string, Order>()
/** 문서 이름 → 그 장 (지금 이름과 앞서 버린 이름 모두) */
const docs = new Map<string, { order: Order; sheet: Sheet }>()
/** 사진을 못 찾아서 이어받지 않기로 한 문서 이름 (점검 때마다 폴더를 뒤지지 않게) */
const strangers = new Set<string>()

/** 설정된 프린터 이름들. 비어 있으면 '' 하나 = Windows 기본 프린터 */
function printerNames(): string[] {
  const names = getConfig().print.printers
  return names.length > 0 ? names : ['']
}

function laneFor(name: string): Lane {
  let l = lanes.get(name)
  if (!l) {
    l = {
      busyUntil: 0,
      downUntil: 0,
      chain: Promise.resolve(),
      watch: initialWatch(),
      problem: null,
      missing: false,
      queue: [],
      loggedReason: null
    }
    lanes.set(name, l)
  }
  return l
}

const label = (name: string): string => name || 'Windows 기본 프린터'
/** 손님에게 보여주는 번호 (1부터, 설정에 없으면 0) */
const printerNo = (name: string): number => printerNames().indexOf(name) + 1
const errorText = (err: unknown): string =>
  err instanceof Error ? err.message : String(err ?? '인쇄 실패')

export async function listPrinters(): Promise<PrinterInfo[]> {
  const wc = webContents.getAllWebContents()[0]
  if (!wc) return []
  const list = await wc.getPrintersAsync()
  return list.map((p) => ({ name: p.name, displayName: p.displayName || p.name }))
}

// --- Windows 프린터 상태 (뒤에서 주기적으로 읽는다) ---

type Snapshot = HealthSnapshot & { /** 읽기 시작한 시각 */ at: number }

let snap: Snapshot | null = null
let healthLoading: Promise<void> | null = null
let healthFailing = false
let monitor: ReturnType<typeof setInterval> | null = null

/**
 * 프린터마다 상태와 (작업이 있으면) 대기열을 JSON 으로 낸다. 모양은 printWatch.parseHealth 참고.
 * 기본 프린터 이름은 레지스트리에서 읽는다 (Win32_Printer 조회는 네트워크 프린터 때문에 느릴 수 있다).
 */
const HEALTH_SCRIPT = [
  '[Console]::OutputEncoding=[Text.Encoding]::UTF8',
  "$d=''",
  "try { $d=((Get-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows NT\\CurrentVersion\\Windows' -ErrorAction Stop).Device -split ',')[0] } catch {}",
  '$p=@(Get-Printer -ErrorAction Stop | ForEach-Object { $q=@(); if ($_.JobCount -gt 0) { $q=@(Get-PrintJob -PrinterName $_.Name -ErrorAction SilentlyContinue | ForEach-Object { [pscustomobject]@{ i=[int64]$_.Id; d=[string]$_.DocumentName; s=[int64]$_.JobStatus } }) }; [pscustomobject]@{ n=$_.Name; s=[string]$_.PrinterStatus; c=$_.JobCount; j=$q } })',
  '[pscustomobject]@{ d=$d; p=$p } | ConvertTo-Json -Compress -Depth 4'
].join('; ')

/**
 * 프린터 이름·작업 ID 는 따옴표 문제가 없도록 환경 변수로 넘긴다. 지운 작업 ID 를 JSON 배열로 낸다.
 * 상태를 읽은 뒤에 막 뽑기 시작했을 수 있어서 지우기 직전에 한 번 더 보고, L4C_FORCED 가 아니면 건너뛴다.
 */
const REMOVE_SCRIPT = [
  '[Console]::OutputEncoding=[Text.Encoding]::UTF8',
  '$ok=@()',
  "$forced=@($env:L4C_FORCED -split ',')",
  "foreach ($i in ($env:L4C_JOBS -split ',')) { try { $j=Get-PrintJob -PrinterName $env:L4C_PRINTER -ID ([uint32]$i) -ErrorAction Stop; if (($forced -contains $i) -or (([int64]$j.JobStatus -band " +
    String(BUSY_JOB) +
    ') -eq 0)) { Remove-PrintJob -PrinterName $env:L4C_PRINTER -ID ([uint32]$i) -ErrorAction Stop; $ok += [int64]$i } } catch {} }',
  'ConvertTo-Json -InputObject $ok -Compress'
].join('; ')

/**
 * PowerShell 은 전체 경로로 실행한다. 이름만 쓰면 Windows 는 지금 폴더를 먼저 찾아서,
 * 앱을 내려받은 폴더에 같은 이름의 다른 프로그램이 있으면 그것이 실행될 수 있다.
 */
const POWERSHELL = join(
  process.env['SystemRoot'] ?? 'C:/Windows',
  'System32',
  'WindowsPowerShell',
  'v1.0',
  'powershell.exe'
)

function runPowerShell(script: string, env?: Record<string, string>): Promise<string | null> {
  return new Promise((resolve) => {
    if (process.platform !== 'win32') return resolve(null)
    execFile(
      POWERSHELL,
      ['-NoProfile', '-NonInteractive', '-Command', script],
      {
        timeout: POWERSHELL_TIMEOUT_MS,
        windowsHide: true,
        encoding: 'utf8',
        env: env ? { ...process.env, ...env } : process.env
      },
      (err, stdout) => resolve(err ? null : stdout)
    )
  })
}

async function queryWindowsPrinters(): Promise<HealthSnapshot | null> {
  const out = await runPowerShell(HEALTH_SCRIPT)
  let parsed: HealthSnapshot | null = null
  try {
    parsed = out === null ? null : parseHealth(out)
  } catch (e) {
    log.warn('프린터 상태 해석 실패', e)
  }
  // 계속 실패해도 10초마다 로그가 쌓이지 않게 바뀔 때만 남긴다
  if (!parsed && !healthFailing && process.platform === 'win32') {
    log.warn('프린터 상태를 읽지 못했습니다 (읽을 때까지 상태를 모르는 것으로 봅니다)')
  }
  if (parsed && healthFailing) log.info('프린터 상태를 다시 읽었습니다')
  healthFailing = !parsed
  return parsed
}

/** 우리 장을 Windows 대기열에서 지운다 (forced 는 뽑는 중이어도). 지운 작업 ID 를 돌려준다 */
async function removeJobs(
  winPrinter: string,
  ids: number[],
  forced: number[] = []
): Promise<number[]> {
  if (ids.length === 0) return []
  const out = await runPowerShell(REMOVE_SCRIPT, {
    L4C_PRINTER: winPrinter,
    L4C_JOBS: ids.join(','),
    L4C_FORCED: forced.join(',')
  })
  try {
    const v: unknown = JSON.parse(out?.trim() || '[]')
    const list = Array.isArray(v) ? v : [v]
    return list.filter((x): x is number => typeof x === 'number')
  } catch {
    return []
  }
}

/** 대기열에서 꺼내고, 읽어 둔 상태에서도 뺀다 (다음 점검 전에 나눌 때 옮긴 장을 또 세지 않게) */
async function takeJobs(
  name: string,
  s: Snapshot,
  ids: number[],
  forced: number[] = []
): Promise<number[]> {
  const removed = await removeJobs(winName(name, s), ids, forced)
  const lane = laneFor(name)
  const left = (q: QueueJob[]): QueueJob[] => q.filter((j) => !removed.includes(j.id))
  lane.watch = forgetJobs(lane.watch, removed)
  lane.queue = left(lane.queue)
  const h = s.printers.get(winName(name, s))
  if (h) {
    h.queue = left(h.queue)
    if (h.jobs !== null) h.jobs = Math.max(0, h.jobs - removed.length)
  }
  return removed
}

/** 설정 이름 → Windows 프린터 이름 ('' 는 기본 프린터) */
function winName(name: string, s: HealthSnapshot | null = snap): string {
  return name || s?.defaultName || ''
}

function freshHealth(now: number): Snapshot | null {
  return snap && now - snap.at < HEALTH_STALE_MS ? snap : null
}

/** 지금 이 프린터로 보내면 안 되는 이유 (괜찮으면 null) */
function laneReason(name: string, now: number): string | null {
  const lane = laneFor(name)
  if (freshHealth(now)) {
    if (lane.missing) return '프린터를 찾을 수 없음'
    if (lane.problem) return lane.problem.reason
  }
  if (lane.downUntil > now) return '응답 없음'
  return null
}

/** name 말고 지금 보낼 수 있는 프린터가 있는지 */
function otherUsable(name: string, now = Date.now()): boolean {
  return printerNames().some((n) => n !== name && laneReason(n, now) === null)
}

/** 상태를 새로 읽고 판단·정리까지 한다. 이미 읽는 중이면 그걸 기다린다 */
function refreshHealth(): Promise<void> {
  if (!healthLoading) {
    const at = Date.now()
    healthLoading = queryWindowsPrinters()
      .then(async (s) => {
        if (!s) return
        snap = { ...s, at }
        await applySnapshot(snap)
      })
      .catch((err) => log.warn('프린터 상태 처리 실패', err))
      .finally(() => {
        healthLoading = null
      })
  }
  return healthLoading
}

/**
 * 뒤에서 프린터 상태를 주기적으로 읽기 시작한다 (인쇄를 켰을 때만 PowerShell 을 띄운다).
 * 인쇄·상태 함수를 처음 부를 때 알아서 시작하지만, 앱 시작 때 불러 두면 첫 손님 전에 상태를 알 수 있다.
 */
export function startPrinterMonitor(): void {
  if (monitor) return
  monitor = setInterval(() => {
    if (getConfig().print.enabled) void refreshHealth()
  }, HEALTH_INTERVAL_MS)
  monitor.unref?.()
  if (getConfig().print.enabled) void refreshHealth()
}

/** 읽어 온 상태로 프린터마다 문제를 정하고, 걸린 장을 정리한다 */
async function applySnapshot(s: Snapshot): Promise<void> {
  const now = Date.now()
  const names = printerNames()
  const sec = getConfig().print.secPerSheet
  /** 작업이 있다는데 대기열을 못 읽은 프린터 (이번에는 멈춤·뽑힘을 판단하지 않는다) */
  const unknownQueue = new Set<string>()
  for (const name of names) {
    const lane = laneFor(name)
    const h = s.printers.get(winName(name, s))
    lane.missing = name !== '' && s.printers.size > 0 && !h
    if (h && h.jobs && h.queue.length === 0) {
      unknownQueue.add(name)
      // 프린터 상태만 새로 반영하고 대기열 기록은 그대로 둔다
      const byStatus = statusReason(h.status)
      if (byStatus) lane.problem = { kind: 'status', reason: byStatus }
      else if (lane.problem?.kind === 'status') lane.problem = null
      continue
    }
    lane.queue = h?.queue ?? []
    const r = judgeLane(lane.watch, {
      now,
      secPerSheet: sec,
      printerStatus: h?.status ?? '',
      jobs: lane.queue
    })
    lane.watch = r.watch
    lane.problem = r.problem
  }
  logReasonChanges(names, now)
  await adoptJobs(names, unknownQueue)
  await reconcileSheets(s, names, now, unknownQueue)
}

/** 앱을 다시 켜기 전에 넣은 장을 이어받는다. 그래야 멈춘 프린터에서 꺼내 다시 나눌 수 있다 */
async function adoptJobs(names: string[], unknownQueue: Set<string>): Promise<void> {
  for (const name of names) {
    if (unknownQueue.has(name)) continue
    let count = 0
    for (const job of laneFor(name).queue) {
      const doc = findDocName(job.doc)
      // 지우는 중인 작업은 이미 다른 프린터로 다시 보낸 장이다
      if (!doc || docs.has(doc) || strangers.has(doc) || job.status & JOB.Deleting) continue
      const photo = await findSavedPhoto(getConfig().saveDir, doc)
      if (!photo) {
        strangers.add(doc)
        continue
      }
      let order = orders.get(photo.sessionId)
      if (!order) {
        order = {
          sessionId: photo.sessionId,
          imagePath: photo.imagePath,
          sheets: [],
          status: { state: 'queued', printed: 0, total: 0, printers: [] },
          createdAt: photo.savedAt
        }
        orders.set(photo.sessionId, order)
      }
      const sheet: Sheet = { ...newSheet(), doc, printer: name, state: 'sent' }
      order.sheets.push(sheet)
      docs.set(doc, { order, sheet })
      refreshOrder(order)
      count++
    }
    if (count > 0) {
      log.info(
        `${printerNo(name)}번 프린터(${label(name)}) 대기열에 남아 있던 ${count}장을 이어받았습니다`
      )
    }
  }
}

function logReasonChanges(names: string[], now: number): void {
  names.forEach((name, i) => {
    const lane = laneFor(name)
    const reason = laneReason(name, now)
    if (reason === lane.loggedReason) return
    if (reason) log.warn(`${i + 1}번 프린터(${label(name)}) 못 씀: ${reason}`)
    else log.info(`${i + 1}번 프린터(${label(name)}) 다시 씀`)
    lane.loggedReason = reason
  })
}

/**
 * 보낸 장들을 Windows 대기열과 맞춰 본다.
 * - 대기열에서 빠진 장 → 뽑힘
 * - 못 쓰는 프린터에 걸린 장 → 다른 프린터가 있으면 꺼내서 다시 보내고, 없으면 "확인 필요"
 * - 시간 초과로 버렸는데 늦게 대기열에 들어간 장 → 다시 보낸 장이 있으면 지우고, 없으면 그 장으로 친다
 */
async function reconcileSheets(
  s: Snapshot,
  names: string[],
  now: number,
  unknownQueue: Set<string>
): Promise<void> {
  const touched = new Set<Order>()
  const found = new Map<Sheet, { name: string; job: QueueJob; order: Order }>()
  const orphans = new Map<string, number[]>()

  for (const name of names) {
    // 이번에 대기열을 못 읽은 프린터는 예전 대기열로 판단하지 않는다
    if (unknownQueue.has(name)) continue
    for (const job of laneFor(name).queue) {
      const doc = findDocName(job.doc)
      const ref = doc ? docs.get(doc) : undefined
      if (!doc || !ref) continue
      const { order, sheet } = ref
      if (sheet.doc === doc) {
        found.set(sheet, { name, job, order })
      } else if (sheet.state === 'failed') {
        // 어디로도 못 보냈다고 했는데 사실은 대기열에 들어가 있었다 → 이 장으로 친다
        sheet.oldDocs.push(sheet.doc)
        sheet.doc = doc
        sheet.printer = name
        sheet.state = 'sent'
        sheet.sentAt = now
        delete sheet.error
        found.set(sheet, { name, job, order })
        touched.add(order)
      } else if (sheet.state !== 'sending' && isWaitingJob(job.status)) {
        // 이미 다른 데로 다시 보낸 장 → 두 번 나오지 않게 지운다.
        // 벌써 뽑고 있거나 지우는 중이면 건드리지 않는다 (지우다 만 작업이 프린터를 막는다)
        orphans.set(name, [...(orphans.get(name) ?? []), job.id])
      }
    }
  }

  // 대기열에서 빠진 장 = 뽑힘 (직원이 직접 지운 것도 여기 들어간다)
  for (const order of orders.values()) {
    for (const sheet of order.sheets) {
      if (
        (sheet.state === 'sent' || sheet.state === 'stuck') &&
        !found.has(sheet) &&
        !(sheet.printer !== null && unknownQueue.has(sheet.printer)) &&
        s.at > sheet.sentAt + 1000
      ) {
        sheet.state = 'gone'
        touched.add(order)
      }
    }
  }

  const resend = new Map<Order, Sheet[]>()
  for (const name of names) {
    const lane = laneFor(name)
    const ours = [...found]
      .filter(
        ([sheet, f]) => f.name === name && (sheet.state === 'sent' || sheet.state === 'stuck')
      )
      .map(([sheet, f]) => ({ sheet, ...f }))
    if (ours.length === 0) continue
    const no = names.indexOf(name) + 1

    if (!lane.problem || !shouldMoveJobs(lane.watch, lane.problem, now)) {
      if (!lane.problem) {
        // 프린터가 나아졌다 → 걸려 있던 장도 곧 나온다
        for (const { sheet, order } of ours) {
          if (sheet.state !== 'stuck') continue
          sheet.state = 'sent'
          delete sheet.error
          touched.add(order)
        }
      }
      continue
    }

    const reason = lane.problem.reason
    const markStuck = (sheet: Sheet, order: Order): void => {
      if (sheet.state !== 'stuck') {
        log.warn(`${no}번 프린터(${label(name)}) ${reason}: ${sheet.doc} 가 대기열에 걸려 있습니다`)
      }
      sheet.state = 'stuck'
      sheet.error = `${no}번 프린터 확인 필요 (${reason})`
      touched.add(order)
    }
    const canMove = otherUsable(name, now)
    const takePrinting = shouldTakePrinting(lane.watch, now)
    const movable = ours.filter(
      (x) => canMove && (isWaitingJob(x.job.status) || (takePrinting && x.sheet.moves < MAX_MOVES))
    )
    for (const x of ours) if (!movable.includes(x)) markStuck(x.sheet, x.order)
    if (movable.length === 0) continue

    // 걸린 장을 꺼낸다. 꺼내는 동안 손님 화면은 다시 "인쇄 중"
    for (const { sheet, order } of movable) {
      sheet.state = 'sending'
      refreshOrder(order)
    }
    const removed = await takeJobs(
      name,
      s,
      movable.map((x) => x.job.id),
      movable.filter((x) => !isWaitingJob(x.job.status)).map((x) => x.job.id)
    )
    for (const { sheet, order, job } of movable) {
      if (removed.includes(job.id)) {
        if (!isWaitingJob(job.status)) sheet.moves++
        sheet.printer = null
        resend.set(order, [...(resend.get(order) ?? []), sheet])
      } else {
        // 못 지웠다 (막 뽑기 시작했거나 스풀러 문제) → 다음 점검 때 다시 본다
        markStuck(sheet, order)
      }
    }
    if (removed.length > 0) {
      log.warn(
        `${no}번 프린터(${label(name)}) ${reason}: 걸린 ${removed.length}장을 다른 프린터로 다시 보냅니다`
      )
    }
  }

  // 문제로 옮기는 장이 있으면 그 장들이 자리 잡은 뒤(다음 점검)에 맞춘다
  if (resend.size === 0) {
    const usable = names.filter((n) => !unknownQueue.has(n) && laneReason(n, now) === null)
    const waiting = new Map(
      usable.map((n) => [
        n,
        [...found]
          .filter(([x, f]) => f.name === n && x.state === 'sent' && isWaitingJob(f.job.status))
          .map(([sheet, f]) => ({ sheet, ...f }))
          // 가장 늦게 온 장부터 옮긴다 (앞사람 차례는 그대로)
          .sort((a, b) => b.job.id - a.job.id)
      ])
    )
    const take = planRebalance(
      usable.map((n) => ({
        index: names.indexOf(n),
        load: laneLoad(n, s) ?? 0,
        movable: waiting.get(n)?.length ?? 0
      }))
    )
    for (const [index, count] of take) {
      const name = names[index]
      const picked = (waiting.get(name) ?? []).slice(0, count)
      for (const { sheet, order } of picked) {
        sheet.state = 'sending'
        refreshOrder(order)
      }
      const removed = await takeJobs(
        name,
        s,
        picked.map((x) => x.job.id)
      )
      for (const { sheet, order, job } of picked) {
        if (removed.includes(job.id)) {
          sheet.printer = null
          resend.set(order, [...(resend.get(order) ?? []), sheet])
        } else {
          // 그 사이 뽑기 시작했다 → 그대로 둔다
          sheet.state = 'sent'
          touched.add(order)
        }
      }
      if (removed.length > 0) {
        log.info(
          `${index + 1}번 프린터(${label(name)})에 밀린 ${removed.length}장을 덜 바쁜 프린터로 옮깁니다`
        )
      }
    }
  }

  for (const [name, ids] of orphans) {
    const removed = await takeJobs(name, s, ids)
    if (removed.length > 0) {
      log.info(
        `${label(name)}: 다른 프린터로 다시 보낸 장 ${removed.length}개를 대기열에서 지웠습니다`
      )
    }
  }

  for (const order of touched) refreshOrder(order)
  // 먼저 온 손님부터 다시 줄을 세운다
  for (const [order, sheets] of [...resend].sort((a, b) => a[0].createdAt - b[0].createdAt)) {
    sendSheets(order, sheets).catch((err) => failSending(order, err))
  }
}

/**
 * 이 프린터에 지금 밀려 있는 장수 = Windows 대기열 + 아직 대기열에서 못 본 우리 장.
 * 상태를 못 읽었으면 null.
 */
function laneLoad(name: string, s: Snapshot | null): number | null {
  const h = s?.printers.get(winName(name, s))
  if (!s || !h || h.jobs === null) return null
  const seen = new Set(h.queue.map((j) => findDocName(j.doc)))
  let extra = 0
  for (const order of orders.values()) {
    for (const x of order.sheets) {
      if (x.printer !== name || seen.has(x.doc)) continue
      if (x.state === 'sending' || (x.state === 'sent' && x.sentAt + 1000 >= s.at)) extra++
    }
  }
  return h.jobs + extra
}

/** 지금 각 프린터에 인쇄를 보낼 수 있는지 읽어 둔 상태로 계산해서 배분용 슬롯을 만든다 (기다리지 않음) */
function buildSlots(names: string[]): PrinterSlot[] {
  const now = Date.now()
  const sec = getConfig().print.secPerSheet
  const fresh = freshHealth(now)
  return names.map((name, index) => {
    const lane = laneFor(name)
    // 실제로 밀린 장수로 다시 계산한다. 어림한 시간을 이어 쓰면 장을 옮긴 뒤에도 바쁜 것으로 남는다.
    // 상태를 못 읽을 때만 앞서 어림한 시간을 그대로 쓴다
    const load = laneLoad(name, fresh)
    if (load !== null) lane.busyUntil = now + load * sec * 1000
    return { index, busyUntil: lane.busyUntil, down: laneReason(name, now) !== null }
  })
}

/** 관리자 화면용: 설정된 프린터들의 상태 */
export async function printersHealth(): Promise<PrinterHealth[]> {
  startPrinterMonitor()
  await refreshHealth()
  const now = Date.now()
  const fresh = freshHealth(now)
  return printerNames().map((name, i) => {
    const h = fresh?.printers.get(winName(name, fresh))
    return {
      no: i + 1,
      name: label(name),
      status: h?.status ?? '',
      ok: laneReason(name, now) === null,
      jobs: h?.jobs ?? null
    }
  })
}

/**
 * 직원 알림용: 지금 문제가 있는 프린터들. 모두 괜찮으면 빈 배열.
 * index 는 손님에게 보여주는 번호 (1부터), reason 은 '용지 없음' 같은 짧은 말.
 */
export function printerAlerts(): { index: number; name: string; reason: string }[] {
  startPrinterMonitor()
  if (!getConfig().print.enabled) return []
  const now = Date.now()
  return printerNames().flatMap((name, i) => {
    const reason = laneReason(name, now)
    return reason ? [{ index: i + 1, name: label(name), reason }] : []
  })
}

// --- 실제 인쇄 ---

function printPageHtml(imageUrl: string, title: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title><style>
@page { size: 4in 6in; margin: 0; }
html, body { margin: 0; padding: 0; width: 4in; height: 6in; overflow: hidden; background: #fff; }
img { display: block; width: 4in; height: 6in; object-fit: cover; }
</style></head><body><img src="${imageUrl}"></body></html>`
}

/**
 * 사진 한 장을 숨겨진 창에 띄워 한 프린터로 보낸다.
 * doc 는 페이지 <title> = Windows 대기열의 문서 이름 (나중에 그 장을 찾을 때 쓴다).
 * 전체가 PRINT_TIMEOUT_MS 를 넘으면 창을 닫고 실패로 던진다 (드라이버·스풀러가 멈춰도 줄이 막히지 않게).
 */
async function printSheet(imagePath: string, printerName: string, doc: string): Promise<void> {
  // 여러 프린터가 동시에 쓰므로 파일 이름이 겹치지 않게 한다
  const htmlPath = join(imagePath, '..', `print-${randomUUID()}.html`)
  const ref: { win?: BrowserWindow; abandoned: boolean } = { abandoned: false }
  let timer: ReturnType<typeof setTimeout> | undefined

  const work = (async (): Promise<void> => {
    await writeFile(htmlPath, printPageHtml(pathToFileURL(imagePath).href, doc), 'utf8')
    if (ref.abandoned) throw new Error('시간 초과')
    const win = new BrowserWindow({
      show: false,
      webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false }
    })
    ref.win = win
    await win.loadFile(htmlPath)
    // 이미지가 완전히 디코딩될 때까지 기다린다 (빈 종이가 나오는 것 방지)
    const ok = await win.webContents.executeJavaScript(
      `(async () => { const img = document.images[0]; await img.decode(); return img.naturalWidth > 0 })()`
    )
    if (!ok) throw new Error('인쇄할 이미지를 불러오지 못했습니다')
    await new Promise<void>((resolve, reject) => {
      win.webContents.print(
        {
          silent: true,
          printBackground: true,
          deviceName: printerName || undefined,
          color: true,
          landscape: false,
          copies: 1,
          margins: { marginType: 'none' },
          pageSize: PAGE_4X6_MICRONS
        },
        (success, reason) => (success ? resolve() : reject(new Error(reason || '인쇄 실패')))
      )
    })
  })()
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`프린터가 ${PRINT_TIMEOUT_MS / 1000}초 동안 응답하지 않습니다`)),
      PRINT_TIMEOUT_MS
    )
  })

  try {
    await Promise.race([work, timeout])
  } finally {
    clearTimeout(timer)
    ref.abandoned = true
    // 시간 초과 뒤에 늦게 나는 오류는 버린다
    work.catch(() => {})
    if (ref.win && !ref.win.isDestroyed()) ref.win.destroy()
    void rm(htmlPath, { force: true }).catch(() => {})
  }
}

/** 앞 장이 실패해서 빼 둔 프린터라 다른 프린터로 넘김 (프린터 탓이 아님) */
class SkipLane extends Error {}

/** 프린터 한 대의 작업 줄 끝에 붙여서 실행한다 (앞 작업이 실패해도 줄은 이어진다) */
function runOnLane<T>(name: string, fn: () => Promise<T>): Promise<T> {
  const lane = laneFor(name)
  const task = lane.chain.then(fn)
  lane.chain = task.then(
    () => undefined,
    () => undefined
  )
  return task
}

function markLaneFailed(name: string, err: unknown): void {
  const lane = laneFor(name)
  lane.downUntil = Date.now() + DOWN_MS
  lane.busyUntil = 0
  log.error(`${printerNo(name)}번 프린터(${label(name)}) 인쇄 실패, 잠시 빼 둡니다`, err)
}

function refreshOrder(order: Order): void {
  order.status = summarizeSheets(order.sheets, printerNames())
}

function failSending(order: Order, err: unknown): void {
  for (const sheet of order.sheets) {
    if (sheet.state === 'sending') {
      sheet.state = 'failed'
      sheet.error = errorText(err)
    }
  }
  refreshOrder(order)
  log.error(`인쇄 실패: ${order.sessionId}`, err)
}

/** 장들을 프린터들에 나눠 보낸다. 실패한 장은 다른 프린터로 다시 보낸다 (처음 보낼 때와 옮길 때 모두) */
async function sendSheets(order: Order, sheets: Sheet[]): Promise<void> {
  const names = printerNames()
  let pending = sheets
  let lastError: unknown = null

  // 프린터 수만큼 다시 시도 (모두 한 번씩 실패하면 포기)
  for (let attempt = 0; attempt < names.length && pending.length > 0; attempt++) {
    // 지금 나눌 장은 앞서 맡았던 프린터의 밀린 장수에서 뺀다
    for (const sheet of pending) sheet.printer = null
    const slots = buildSlots(names)
    const plan = assignSheets(slots, pending.length, Date.now(), getConfig().print.secPerSheet)
    // 계산된 바쁜 시간을 프린터별 상태에 저장 (다음 손님 배분에 이어서 쓴다)
    for (const slot of slots) laneFor(names[slot.index]).busyUntil = slot.busyUntil

    pending.forEach((sheet, i) => {
      // 앞서 보낸 이름은 버린 이름으로 남겨 둔다 (시간 초과였으면 늦게 대기열에 나타날 수 있다)
      if (sheet.doc) sheet.oldDocs.push(sheet.doc)
      sheet.doc = makeDocName(order.sessionId, randomUUID())
      docs.set(sheet.doc, { order, sheet })
      sheet.printer = names[plan[i]]
      sheet.state = 'sending'
    })
    refreshOrder(order)
    log.info(
      `인쇄 배분: ${order.sessionId} → ` +
        [...countByPrinter(plan)]
          .map(([i, n]) => `${i + 1}번(${label(names[i])}) ${n}장`)
          .join(', ')
    )

    const results = await Promise.all(
      pending.map(async (sheet) => {
        const name = sheet.printer as string
        try {
          await runOnLane(name, async () => {
            if (laneReason(name, Date.now()) !== null && otherUsable(name)) throw new SkipLane()
            await printSheet(order.imagePath, name, sheet.doc)
          })
          sheet.state = 'sent'
          sheet.sentAt = Date.now()
          delete sheet.error
          refreshOrder(order)
          return null
        } catch (err) {
          if (!(err instanceof SkipLane)) {
            lastError = err
            markLaneFailed(name, err)
          }
          return sheet
        }
      })
    )
    pending = results.filter((x): x is Sheet => x !== null)
  }

  for (const sheet of pending) {
    sheet.state = 'failed'
    sheet.error = errorText(lastError)
  }
  refreshOrder(order)
  if (pending.length > 0) {
    log.error(`인쇄 실패: ${order.sessionId} (${pending.length}장 못 보냄)`)
  } else {
    log.info(`인쇄 전송 완료: ${order.sessionId} (${sheets.length}장)`)
  }
  // 넣은 장이 대기열에서 잘 빠지는지 바로 한 번 본다
  void refreshHealth()
}

/** 오래된 손님 기록을 지운다 (아직 대기열에 있을 수 있는 장이 있으면 남긴다) */
function pruneOrders(now: number): void {
  for (const [id, order] of orders) {
    if (now - order.createdAt < ORDER_KEEP_MS) continue
    if (
      order.sheets.some((x) => x.state === 'sending' || x.state === 'sent' || x.state === 'stuck')
    ) {
      continue
    }
    for (const sheet of order.sheets) {
      for (const doc of [sheet.doc, ...sheet.oldDocs]) docs.delete(doc)
    }
    orders.delete(id)
  }
}

export function enqueuePrint(job: PrintJob): void {
  startPrinterMonitor()
  if (!getConfig().print.enabled || job.copies <= 0) {
    orders.delete(job.sessionId)
    return
  }
  const now = Date.now()
  pruneOrders(now)
  const order: Order = {
    sessionId: job.sessionId,
    imagePath: job.imagePath,
    sheets: Array.from({ length: job.copies }, newSheet),
    status: { state: 'queued', printed: 0, total: job.copies, printers: [] },
    createdAt: now
  }
  orders.set(job.sessionId, order)
  sendSheets(order, order.sheets).catch((err) => failSending(order, err))
}

export function printStatus(sessionId: string): PrintStatus {
  return orders.get(sessionId)?.status ?? { state: 'disabled', printed: 0, total: 0, printers: [] }
}

/** 관리자 화면의 "테스트 인쇄": 설정된 프린터마다 1장씩 동시에 보낸다 */
export async function testPrint(imagePath: string): Promise<CheckResult> {
  startPrinterMonitor()
  const names = printerNames()
  const results = await Promise.all(
    names.map(async (name, i) => {
      try {
        await runOnLane(name, () => printSheet(imagePath, name, makeDocName('test', randomUUID())))
      } catch (err) {
        return { ok: false, line: `${i + 1}번 ${label(name)}: 실패 (${errorText(err)})` }
      }
      // 직원이 고친 뒤 테스트 인쇄를 했으면 다시 써 본다 (아직 나쁘면 다음 점검에서 다시 빠진다)
      const lane = laneFor(name)
      lane.downUntil = 0
      lane.watch = { ...lane.watch, stalledAt: null }
      if (lane.problem?.kind === 'stalled') lane.problem = null
      return { ok: true, line: `${i + 1}번 ${label(name)}: 전송함` }
    })
  )
  void refreshHealth()
  const ok = results.every((r) => r.ok)
  return {
    ok,
    message:
      (ok
        ? '프린터로 전송했습니다. 출력물을 확인해 주세요.\n'
        : '전송하지 못한 프린터가 있습니다.\n') + results.map((r) => r.line).join('\n')
  }
}
