// 관리자 잠금: PIN 확인과 잠금 상태를 메인 프로세스가 갖는다.
// 손님이 보는 화면(렌더러)은 PIN 을 모르고, 관리용 IPC 는 잠금이 풀렸을 때만 받는다.
// (electron 을 쓰지 않는 순수 코드라 테스트할 수 있다)
import { createHash, timingSafeEqual } from 'crypto'
import type { AppConfig, UnlockResult } from '../shared/types'

/** 연속으로 이만큼 틀리면 잠시 입력을 막는다 */
export const MAX_TRIES = 5
/** 첫 잠금 시간. 다시 막힐 때마다 두 배로 늘린다 */
export const BASE_LOCKOUT_MS = 30_000
export const MAX_LOCKOUT_MS = 15 * 60_000
/** 관리 작업이 이만큼 없으면 다시 잠근다 */
export const IDLE_LOCK_MS = 10 * 60_000

/** 길이가 달라도 걸리는 시간이 같게 비교한다 */
export function pinMatches(input: string, expected: string): boolean {
  const a = createHash('sha256').update(input).digest()
  const b = createHash('sha256').update(expected).digest()
  return timingSafeEqual(a, b)
}

export class AdminLock {
  private unlocked = false
  private lastActive = 0
  private fails = 0
  private lockouts = 0
  private lockedUntil = 0

  constructor(private readonly now: () => number = Date.now) {}

  tryUnlock(input: unknown, expected: string): UnlockResult {
    const t = this.now()
    if (t < this.lockedUntil) {
      return { ok: false, retryAfterSec: Math.ceil((this.lockedUntil - t) / 1000) }
    }
    if (typeof input === 'string' && input.length > 0 && pinMatches(input, expected)) {
      this.fails = 0
      this.lockouts = 0
      this.unlocked = true
      this.lastActive = t
      return { ok: true }
    }
    this.fails++
    if (this.fails < MAX_TRIES) return { ok: false, retryAfterSec: 0 }
    const wait = Math.min(BASE_LOCKOUT_MS * 2 ** this.lockouts, MAX_LOCKOUT_MS)
    this.fails = 0
    this.lockouts++
    this.lockedUntil = t + wait
    return { ok: false, retryAfterSec: Math.ceil(wait / 1000) }
  }

  /** 잠금이 풀려 있는지. 오래 쓰지 않았으면 여기서 다시 잠근다 */
  isUnlocked(): boolean {
    if (this.unlocked && this.now() - this.lastActive > IDLE_LOCK_MS) this.unlocked = false
    return this.unlocked
  }

  /** 관리 작업을 했다 (다시 잠기는 시간을 미룬다) */
  touch(): void {
    this.lastActive = this.now()
  }

  lock(): void {
    this.unlocked = false
  }
}

/** 손님 화면에 넘길 설정: 관리자 PIN 과 OAuth 보안 비밀번호를 뺀다 */
export function redactConfig(c: AppConfig): AppConfig {
  return {
    ...c,
    adminPin: '',
    upload: { ...c.upload, drive: { ...c.upload.drive, clientSecret: '' } }
  }
}
