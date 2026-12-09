import { describe, expect, it } from 'vitest'
import { kstDate, kstDisplayDate, kstLogStamp, kstTime } from './time'

describe('한국 시간', () => {
  // UTC 2026-11-16 23:30:05.007 = 한국 2026-11-17 08:30:05.007
  const d = new Date(Date.UTC(2026, 10, 16, 23, 30, 5, 7))

  it('UTC 로는 전날이어도 한국 날짜를 쓴다', () => {
    expect(kstDate(d)).toBe('2026-11-17')
    expect(kstDisplayDate(d)).toBe('2026.11.17')
    expect(kstTime(d)).toBe('08-30-05')
  })

  it('로그 시각', () => {
    expect(kstLogStamp(d)).toBe('2026-11-17 08:30:05.007')
  })

  it('자정 근처', () => {
    // 한국 2026-12-25 00:00:00
    const midnight = new Date(Date.UTC(2026, 11, 24, 15, 0, 0))
    expect(kstDate(midnight)).toBe('2026-12-25')
    expect(kstTime(midnight)).toBe('00-00-00')
  })
})
