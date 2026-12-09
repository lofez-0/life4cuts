import { describe, expect, it } from 'vitest'
import { CrashBackoff } from './crashBackoff'

const sec = 1000
const min = 60 * sec

describe('CrashBackoff', () => {
  it('가끔 죽으면 1초 뒤 다시 불러온다', () => {
    const b = new CrashBackoff()
    expect(b.record(0)).toEqual({ action: 'reload', delayMs: 1000 })
    expect(b.record(10 * min)).toEqual({ action: 'reload', delayMs: 1000 })
    expect(b.record(20 * min)).toEqual({ action: 'reload', delayMs: 1000 })
  })

  it('2분 안에 3번째부터 점점 오래 기다린다 (최대 30초)', () => {
    const b = new CrashBackoff()
    expect(b.record(0)).toMatchObject({ delayMs: 1000 })
    expect(b.record(10 * sec)).toMatchObject({ delayMs: 1000 })
    expect(b.record(20 * sec)).toMatchObject({ delayMs: 2000 })
    expect(b.record(30 * sec)).toMatchObject({ delayMs: 5000 })
    expect(b.record(40 * sec)).toMatchObject({ delayMs: 15_000 })
  })

  it('5분 안에 6번 죽으면 앱을 다시 켠다', () => {
    const b = new CrashBackoff()
    // 50초 간격이라 2분 창에는 최대 3번만 들어간다
    for (let i = 0; i < 5; i++) expect(b.record(i * 50 * sec).action).toBe('reload')
    expect(b.record(5 * 50 * sec)).toEqual({ action: 'relaunch' })
  })

  it('대기 시간은 30초를 넘지 않는다', () => {
    const b = new CrashBackoff({
      shortWindowMs: 2 * min,
      shortLimit: 3,
      longWindowMs: 5 * min,
      longLimit: 100,
      baseDelayMs: 1000,
      backoffMs: [2000, 5000, 15_000, 30_000]
    })
    let last = b.record(0)
    for (let i = 1; i < 10; i++) last = b.record(i * sec)
    expect(last).toEqual({ action: 'reload', delayMs: 30_000 })
  })

  it('오래된 기록은 잊는다', () => {
    const b = new CrashBackoff()
    b.record(0)
    b.record(1 * sec)
    b.record(2 * sec)
    expect(b.recentCount(2 * sec)).toBe(3)
    expect(b.record(10 * min)).toEqual({ action: 'reload', delayMs: 1000 })
    expect(b.recentCount(10 * min)).toBe(1)
  })
})
