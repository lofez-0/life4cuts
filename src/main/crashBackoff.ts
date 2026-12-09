// 화면(렌더러)이 불러오자마자 계속 죽으면 1초마다 끝없이 다시 불러오게 된다.
// 최근에 몇 번 죽었는지 세어서 점점 더 오래 기다리고, 그래도 안 되면 GPU 를 끄고 앱을 다시 켠다.

export type CrashDecision = { action: 'reload'; delayMs: number } | { action: 'relaunch' }

export interface CrashBackoffOptions {
  /** 이 시간 안에 */
  shortWindowMs: number
  /** 이만큼 죽으면 기다리는 시간을 늘린다 */
  shortLimit: number
  /** 이 시간 안에 */
  longWindowMs: number
  /** 이만큼 죽으면 앱을 다시 켠다 */
  longLimit: number
  /** 평소(자주 죽지 않을 때) 다시 불러오기 전 대기 */
  baseDelayMs: number
  /** 자주 죽을 때 차례로 늘려 가는 대기 (마지막 값이 최대) */
  backoffMs: number[]
}

export const DEFAULT_CRASH_BACKOFF: CrashBackoffOptions = {
  shortWindowMs: 2 * 60_000,
  shortLimit: 3,
  longWindowMs: 5 * 60_000,
  longLimit: 6,
  baseDelayMs: 1000,
  backoffMs: [2000, 5000, 15_000, 30_000]
}

export class CrashBackoff {
  private times: number[] = []

  constructor(private readonly opts: CrashBackoffOptions = DEFAULT_CRASH_BACKOFF) {}

  /** 렌더러가 죽을 때마다 부른다. 다음에 무엇을 할지 돌려준다 */
  record(now: number = Date.now()): CrashDecision {
    const o = this.opts
    this.times = this.times.filter((t) => now - t < o.longWindowMs)
    this.times.push(now)

    if (this.times.length >= o.longLimit) return { action: 'relaunch' }

    const recent = this.times.filter((t) => now - t < o.shortWindowMs).length
    if (recent < o.shortLimit) return { action: 'reload', delayMs: o.baseDelayMs }
    const step = Math.min(recent - o.shortLimit, o.backoffMs.length - 1)
    return { action: 'reload', delayMs: o.backoffMs[step] }
  }

  /** 최근 longWindowMs 안에 죽은 횟수 (로그용) */
  recentCount(now: number = Date.now()): number {
    return this.times.filter((t) => now - t < this.opts.longWindowMs).length
  }
}
