import { describe, expect, it, vi } from 'vitest'
import { oldLogFiles } from './logger'

// logger 는 electron 의 app 을 불러오지만 이 테스트에서는 쓰지 않는다
vi.mock('electron', () => ({ app: { getPath: () => '' } }))

describe('oldLogFiles', () => {
  // 2026-11-17 09:00 KST
  const now = new Date('2026-11-17T00:00:00Z')

  it('오늘 포함 30일치는 남기고 그보다 오래된 날짜 파일만 고른다', () => {
    const names = ['2026-10-17.log', '2026-10-18.log', '2026-10-19.log', '2026-11-17.log']
    expect(oldLogFiles(names, now, 30)).toEqual(['2026-10-17.log', '2026-10-18.log'])
  })

  it('한국 날짜 기준으로 자른다 (UTC 로는 아직 전날이어도)', () => {
    // 2026-11-17 01:00 KST = 2026-11-16 16:00 UTC
    const early = new Date('2026-11-16T16:00:00Z')
    expect(oldLogFiles(['2026-11-16.log', '2026-11-17.log'], early, 1)).toEqual(['2026-11-16.log'])
  })

  it('날짜 이름이 아닌 파일은 건드리지 않는다', () => {
    expect(oldLogFiles(['notes.txt', 'crash.log', '2020-01-01.log.bak'], now, 30)).toEqual([])
  })
})
