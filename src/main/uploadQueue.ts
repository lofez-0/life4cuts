// 업로드 큐에서 "다음에 무엇을 올릴지" 정하는 순수 계산 (Electron 과 상관없어서 테스트할 수 있다).
//
// - 지금 완성 화면 앞에 서 있는 손님이 가장 급하다 → 가장 최근에 시작한 세션부터 올린다.
//   (인터넷이 끊겼다 돌아와 밀린 세션이 많아도 새 손님이 그 뒤에서 기다리지 않는다)
// - 같은 세션 안에서는 먼저 만든 작업부터 (사진 → 영상).
// - 실패한 작업은 작업마다 따로 점점 길게 쉬었다가 다시 시도한다 (한 작업이 막혀도 다른 작업은 계속).

import type { UploadState } from '../shared/types'

export interface QueuedJob {
  sessionId: string
  /** ISO 시각 */
  createdAt: string
  /** 올릴 곳. 예전 작업 파일에는 없다 → gcs */
  provider?: string
}

/**
 * 지금 올리고 있는 작업들(running) 옆에서 job 도 같이 올려도 되는지.
 * 같은 세션의 Drive 작업끼리만 같이 올린다 (완성 사진과 영상 두 개를 기다리지 않고 한꺼번에).
 * - 다른 세션과는 같이 올리지 않는다: 새 손님 것이 대역폭을 다 써서 먼저 끝나야 한다 (pickNext 순서)
 * - GCS 는 다운로드 페이지가 사진·영상보다 나중에 올라가야 해서 한 번에 한 작업씩
 */
export function canRunAlongside<T extends QueuedJob>(job: T, running: T[]): boolean {
  if (running.length === 0) return true
  return (
    job.provider === 'drive' &&
    running.every((r) => r.provider === 'drive' && r.sessionId === job.sessionId)
  )
}

/** 실패 n번째 뒤 다시 시도할 때까지 쉬는 시간: 6초, 12초, 24초, 48초, 이후 60초 */
export function backoffMs(failures: number): number {
  return Math.min(60_000, 3_000 * 2 ** Math.min(Math.max(failures, 1), 5))
}

/**
 * 지금 올릴 작업. nextTryAt(작업) 이 now 보다 늦은 작업(쉬는 중)은 건너뛴다. 없으면 null.
 * 세션의 시작 시각 = 그 세션 작업 중 가장 먼저 만든 작업의 시각.
 */
export function pickNext<T extends QueuedJob>(
  jobs: T[],
  now: number,
  nextTryAt: (job: T) => number
): T | null {
  const sessionStart = new Map<string, string>()
  for (const j of jobs) {
    const s = sessionStart.get(j.sessionId)
    if (!s || j.createdAt < s) sessionStart.set(j.sessionId, j.createdAt)
  }
  let best: T | null = null
  for (const j of jobs) {
    if (nextTryAt(j) > now) continue
    if (!best) {
      best = j
      continue
    }
    const a = sessionStart.get(j.sessionId)!
    const b = sessionStart.get(best.sessionId)!
    if (a > b || (a === b && j.createdAt < best.createdAt)) best = j
  }
  return best
}

/** 모든 작업이 쉬는 중이면 가장 먼저 다시 시도할 수 있을 때까지 남은 ms (최소 0) */
export function msUntilNext<T>(jobs: T[], now: number, nextTryAt: (job: T) => number): number {
  if (jobs.length === 0) return 0
  return Math.max(0, Math.min(...jobs.map(nextTryAt)) - now)
}

/**
 * 한 세션의 여러 작업 상태를 하나로 합친다 (완성 화면에 보여줄 상태).
 * 하나라도 다시 시도 중이면 retrying, 올리는 중이면 uploading, 기다리면 queued, 모두 끝났으면 done.
 */
export function combineStates(list: { state: UploadState; error?: string }[]): {
  state: UploadState
  error?: string
} {
  for (const state of ['retrying', 'uploading', 'queued'] as const) {
    const hit = list.find((s) => s.state === state)
    if (hit) return hit
  }
  return list.some((s) => s.state === 'done') ? { state: 'done' } : { state: 'disabled' }
}
