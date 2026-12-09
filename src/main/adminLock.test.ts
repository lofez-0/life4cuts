import { describe, expect, it } from 'vitest'
import { defaultConfig } from '../shared/config'
import {
  AdminLock,
  BASE_LOCKOUT_MS,
  IDLE_LOCK_MS,
  MAX_LOCKOUT_MS,
  MAX_TRIES,
  pinMatches,
  redactConfig
} from './adminLock'

function clock(): { now: () => number; advance: (ms: number) => void } {
  let t = 1_000_000
  return { now: () => t, advance: (ms) => (t += ms) }
}

describe('pinMatches', () => {
  it('같은 PIN 만 맞다', () => {
    expect(pinMatches('1234', '1234')).toBe(true)
    expect(pinMatches('1235', '1234')).toBe(false)
    expect(pinMatches('12345', '1234')).toBe(false)
    expect(pinMatches('', '1234')).toBe(false)
  })
})

describe('AdminLock', () => {
  it('맞는 PIN 이면 풀리고, lock() 으로 다시 잠근다', () => {
    const lock = new AdminLock(clock().now)
    expect(lock.isUnlocked()).toBe(false)
    expect(lock.tryUnlock('2580', '2580')).toEqual({ ok: true })
    expect(lock.isUnlocked()).toBe(true)
    lock.lock()
    expect(lock.isUnlocked()).toBe(false)
  })

  it('문자열이 아니거나 빈 PIN 은 틀린 것으로 본다', () => {
    const lock = new AdminLock(clock().now)
    expect(lock.tryUnlock(2580, '2580').ok).toBe(false)
    expect(lock.tryUnlock('', '').ok).toBe(false)
    expect(lock.isUnlocked()).toBe(false)
  })

  it(`${MAX_TRIES}번 틀리면 막고, 막힌 동안은 맞는 PIN 도 받지 않는다`, () => {
    const c = clock()
    const lock = new AdminLock(c.now)
    for (let i = 1; i < MAX_TRIES; i++)
      expect(lock.tryUnlock('0000', '2580')).toEqual({ ok: false, retryAfterSec: 0 })
    expect(lock.tryUnlock('0000', '2580')).toEqual({
      ok: false,
      retryAfterSec: BASE_LOCKOUT_MS / 1000
    })
    c.advance(BASE_LOCKOUT_MS - 1000)
    expect(lock.tryUnlock('2580', '2580')).toEqual({ ok: false, retryAfterSec: 1 })
    c.advance(1000)
    expect(lock.tryUnlock('2580', '2580')).toEqual({ ok: true })
  })

  it('다시 막힐 때마다 두 배로 늘리되 최대 시간을 넘지 않는다', () => {
    const c = clock()
    const lock = new AdminLock(c.now)
    const waits: number[] = []
    for (let round = 0; round < 8; round++) {
      let r = lock.tryUnlock('x', '2580')
      while (r.ok === false && r.retryAfterSec === 0) r = lock.tryUnlock('x', '2580')
      if (r.ok) throw new Error('풀리면 안 됨')
      waits.push(r.retryAfterSec * 1000)
      c.advance(r.retryAfterSec * 1000)
    }
    expect(waits.slice(0, 3)).toEqual([BASE_LOCKOUT_MS, BASE_LOCKOUT_MS * 2, BASE_LOCKOUT_MS * 4])
    expect(Math.max(...waits)).toBe(MAX_LOCKOUT_MS)
  })

  it('맞히면 틀린 횟수를 처음부터 다시 센다', () => {
    const lock = new AdminLock(clock().now)
    for (let i = 1; i < MAX_TRIES; i++) lock.tryUnlock('x', '2580')
    expect(lock.tryUnlock('2580', '2580').ok).toBe(true)
    expect(lock.tryUnlock('x', '2580')).toEqual({ ok: false, retryAfterSec: 0 })
  })

  it('관리 작업이 오래 없으면 다시 잠기고, touch() 는 그 시간을 미룬다', () => {
    const c = clock()
    const lock = new AdminLock(c.now)
    lock.tryUnlock('2580', '2580')
    c.advance(IDLE_LOCK_MS - 1)
    lock.touch()
    c.advance(IDLE_LOCK_MS - 1)
    expect(lock.isUnlocked()).toBe(true)
    c.advance(2)
    expect(lock.isUnlocked()).toBe(false)
  })
})

describe('redactConfig', () => {
  it('PIN 과 OAuth 보안 비밀번호만 비우고 나머지는 그대로 둔다', () => {
    const c = defaultConfig('C:/photos')
    c.adminPin = '2580'
    c.upload.drive = { clientId: 'id.apps.googleusercontent.com', clientSecret: 'secret' }
    const r = redactConfig(c)
    expect(r.adminPin).toBe('')
    expect(r.upload.drive).toEqual({ clientId: 'id.apps.googleusercontent.com', clientSecret: '' })
    expect(r.saveDir).toBe('C:/photos')
    // 원래 설정은 바꾸지 않는다
    expect(c.adminPin).toBe('2580')
    expect(c.upload.drive.clientSecret).toBe('secret')
  })
})
