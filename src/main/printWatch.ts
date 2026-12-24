// Windows 인쇄 대기열을 보고 프린터가 멈췄는지 판단한다 (Electron 과 상관없는 순수 계산).
//
// EPSON L6490 은 용지가 없다는 걸 실제로 뽑으려 할 때에야 알아서, 그 장은 Windows 대기열에 걸려 있게 된다.
// 또 Wi-Fi(TCP/WSD) 프린터는 전원이 꺼져도 Get-Printer 가 Normal 이라고 하는 경우가 있다.
// 그래서 프린터 상태뿐 아니라
//   - 대기열 작업의 상태(PaperOut, Offline, Error ...)
//   - 대기열이 한참 동안 줄지 않는지
// 를 함께 보고 "이 프린터는 지금 못 쓴다"를 정한다.

import { isPrinterUsable } from './printPlan'

/** Windows JOB_STATUS 비트 (Get-PrintJob 의 JobStatus 와 같은 값) */
export const JOB = {
  Paused: 0x1,
  Error: 0x2,
  Deleting: 0x4,
  Spooling: 0x8,
  Printing: 0x10,
  Offline: 0x20,
  PaperOut: 0x40,
  Printed: 0x80,
  Deleted: 0x100,
  Blocked: 0x200,
  UserIntervention: 0x400,
  Restarted: 0x800,
  Complete: 0x1000,
  Retained: 0x2000,
  RenderingLocally: 0x4000
} as const

/** Windows 대기열의 작업 하나 */
export interface QueueJob {
  id: number
  /** 문서 이름 (인쇄 페이지의 <title>) */
  doc: string
  /** JOB 비트 */
  status: number
}

/** Get-Printer + Get-PrintJob 결과 */
export interface WinPrinter {
  status: string
  /** 대기열 작업 수 (모르면 null) */
  jobs: number | null
  queue: QueueJob[]
}

export interface HealthSnapshot {
  /** Windows 기본 프린터 이름 (모르면 빈 문자열) */
  defaultName: string
  printers: Map<string, WinPrinter>
}

export type ProblemKind = 'status' | 'job' | 'stalled'

export interface LaneProblem {
  /** status = 프린터 상태가 나쁨, job = 대기열 작업에 오류, stalled = 대기열이 줄지 않음 */
  kind: ProblemKind
  /** 직원에게 보여줄 짧은 말 */
  reason: string
}

/** 프린터 한 대를 지켜본 기록 (점검할 때마다 judgeLane 으로 새로 만든다) */
export interface LaneWatch {
  /** 지난 점검 때 대기열에 있던 작업 ID */
  ids: number[]
  /** 대기열이 마지막으로 앞으로 나간(작업이 빠진) 시각. 비어 있다가 작업이 생긴 시각도 여기 */
  since: number
  /** 멈췄다고 판단한 시각 (null = 아님) */
  stalledAt: number | null
  /** 지금 문제가 처음 보인 시각 (null = 문제 없음) */
  problemSince: number | null
}

export const initialWatch = (): LaneWatch => ({
  ids: [],
  since: 0,
  stalledAt: null,
  problemSince: null
})

/** 멈춤으로 판단한 프린터는 대기열을 비운 뒤에도 이만큼은 빼 둔다 (그 뒤 다시 써 본다) */
export const STALL_RECHECK_MS = 3 * 60_000
/** 상태·작업 오류가 이만큼 이어지면 걸린 장을 다른 프린터로 옮긴다 (잠깐 스치는 오류는 무시) */
export const MOVE_AFTER_MS = 20_000
/** 연결은 Wi-Fi 가 흔들리면 자주 끊겼다 붙으므로 더 기다린다. 그동안은 그 프린터의 장을 그대로 둔다 */
export const OFFLINE_AFTER_MS = 60_000
const OFFLINE = '꺼짐/연결 안 됨'

/**
 * 뽑는 중인 장은 문제가 이만큼 이어져야 꺼낸다. 이미 종이에 나오고 있을 수 있어서 두 번 나오기 쉽고,
 * 지우다 만 작업이 맨 앞에 남아 그 프린터를 막기도 한다. 기다리는 장은 그런 걱정이 없어 바로 옮긴다.
 */
export const HOLD_PRINTING_MS = 10 * 60_000

/** 대기열이 이만큼 줄지 않으면 멈춘 것으로 본다: 2장 뽑을 시간 + 4분 (Wi-Fi 가 느리면 한 장에 3분 넘게 걸린다) */
export function stallLimitMs(secPerSheet: number): number {
  return (secPerSheet * 2 + 240) * 1000
}

/** 이 중 하나라도 켜져 있으면 프린터가 이미 손댄 작업이다 (넣는 중·뽑는 중·뽑음·지우는 중) */
export const BUSY_JOB =
  JOB.Deleting | JOB.Spooling | JOB.Printing | JOB.Printed | JOB.Deleted | JOB.Complete

/** 아직 차례를 기다리는 작업인지 (지워도 그 프린터에서 나오지 않는다) */
export const isWaitingJob = (status: number): boolean => (status & BUSY_JOB) === 0

/** Get-Printer 의 PrinterStatus → 문제를 짧게. 문제 없으면 null */
export function statusReason(status: string): string | null {
  if (isPrinterUsable(status)) return null
  if (/offline|notavailable|serverunknown/i.test(status)) return OFFLINE
  if (/jam/i.test(status)) return '용지 걸림'
  if (/paper/i.test(status)) return '용지 없음'
  if (/door/i.test(status)) return '덮개 열림'
  if (/toner/i.test(status)) return '잉크 확인'
  if (/paused/i.test(status)) return '일시 중지됨'
  return '프린터 오류'
}

/** 대기열 작업의 JobStatus → 문제를 짧게. 문제 없으면 null (지우는 중인 작업은 보지 않는다) */
export function jobReason(status: number): string | null {
  if (status & (JOB.Deleting | JOB.Deleted)) return null
  if (status & JOB.PaperOut) return '용지 없음'
  if (status & JOB.Offline) return OFFLINE
  if (status & (JOB.Error | JOB.Blocked | JOB.UserIntervention)) return '프린터 오류'
  return null
}

export interface WatchInput {
  now: number
  secPerSheet: number
  /** Get-Printer 의 PrinterStatus (모르면 빈 문자열) */
  printerStatus: string
  /** 지금 Windows 대기열 */
  jobs: QueueJob[]
}

/**
 * 점검 결과 하나로 프린터가 지금 못 쓰는 상태인지 정한다.
 * - 프린터 상태가 나쁘거나, 대기열 작업에 오류가 있으면 문제
 * - 작업이 있는데 stallLimitMs 동안 하나도 빠지지 않으면 멈춤.
 *   멈춤은 작업이 하나라도 빠질 때까지(= 다시 뽑기 시작) 이어진다.
 *   대기열이 비었으면 STALL_RECHECK_MS 뒤에 풀어서 다시 써 본다.
 */
export function judgeLane(
  prev: LaneWatch,
  input: WatchInput
): { watch: LaneWatch; problem: LaneProblem | null } {
  const { now, jobs } = input
  const ids = jobs.map((j) => j.id)
  const moved = prev.ids.some((id) => !ids.includes(id))
  let since = prev.since
  let stalledAt = prev.stalledAt

  if (ids.length === 0) {
    since = now
    if (stalledAt !== null && now - stalledAt >= STALL_RECHECK_MS) stalledAt = null
  } else if (moved || prev.ids.length === 0) {
    since = now
    // 작업이 빠졌다 = 다시 뽑고 있다
    if (moved) stalledAt = null
  }
  if (stalledAt === null && ids.length > 0 && now - since > stallLimitMs(input.secPerSheet)) {
    stalledAt = now
  }

  const byStatus = statusReason(input.printerStatus)
  const byJob = jobs.map((j) => jobReason(j.status)).find((r) => r !== null) ?? null
  const problem: LaneProblem | null = byStatus
    ? { kind: 'status', reason: byStatus }
    : byJob
      ? { kind: 'job', reason: byJob }
      : stalledAt !== null
        ? { kind: 'stalled', reason: '인쇄가 멈춤' }
        : null

  return {
    watch: { ids, since, stalledAt, problemSince: problem ? (prev.problemSince ?? now) : null },
    problem
  }
}

/** 우리가 직접 지운 작업은 "대기열이 앞으로 나감"으로 치지 않도록 기록에서 뺀다 */
export function forgetJobs(watch: LaneWatch, removed: number[]): LaneWatch {
  return { ...watch, ids: watch.ids.filter((id) => !removed.includes(id)) }
}

/** 이 프린터를 못 쓰는 것으로 보고, 기다리는 장을 다른 프린터로 보낼 때가 됐는지 */
export function isLaneBlocked(watch: LaneWatch, problem: LaneProblem | null, now: number): boolean {
  if (!problem) return false
  if (problem.kind === 'stalled') return true
  const wait = problem.reason === OFFLINE ? OFFLINE_AFTER_MS : MOVE_AFTER_MS
  return watch.problemSince !== null && now - watch.problemSince >= wait
}

/** 뽑는 중인 장까지 꺼내도 될 만큼 문제가 오래 이어졌는지 */
export function shouldTakePrinting(watch: LaneWatch, now: number): boolean {
  return watch.problemSince !== null && now - watch.problemSince >= HOLD_PRINTING_MS
}

// --- PowerShell 결과 해석 ---

/** ConvertTo-Json 은 원소가 하나면 배열을 벗기고, 가끔 {value:[...]} 로 감싼다 */
function asArray(v: unknown): unknown[] {
  if (Array.isArray(v)) return v
  if (v && typeof v === 'object' && Array.isArray((v as { value?: unknown }).value)) {
    return (v as { value: unknown[] }).value
  }
  return v == null ? [] : [v]
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)

/**
 * 프린터 상태 스크립트의 JSON 출력을 읽는다.
 * 모양: { d: 기본 프린터 이름, p: [{ n: 이름, s: 상태, c: 작업 수, j: [{ i: ID, d: 문서 이름, s: JobStatus }] }] }
 */
export function parseHealth(json: string): HealthSnapshot {
  const root = JSON.parse(json.trim() || '{}') as { d?: unknown; p?: unknown }
  const printers = new Map<string, WinPrinter>()
  for (const raw of asArray(root.p)) {
    const r = raw as { n?: unknown; s?: unknown; c?: unknown; j?: unknown }
    if (typeof r?.n !== 'string') continue
    const queue: QueueJob[] = []
    for (const jr of asArray(r.j)) {
      const j = jr as { i?: unknown; d?: unknown; s?: unknown }
      const id = num(j?.i)
      if (id === null) continue
      queue.push({ id, doc: String(j.d ?? ''), status: num(j.s) ?? 0 })
    }
    printers.set(r.n, { status: String(r.s ?? ''), jobs: num(r.c), queue })
  }
  return { defaultName: typeof root.d === 'string' ? root.d : '', printers }
}
