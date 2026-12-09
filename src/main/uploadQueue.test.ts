import { describe, expect, it } from 'vitest'
import { backoffMs, canRunAlongside, combineStates, msUntilNext, pickNext } from './uploadQueue'

interface J {
  sessionId: string
  createdAt: string
  key: string
  wait?: number
}

const at = (min: number): string => new Date(Date.UTC(2026, 11, 24, 10, min)).toISOString()
const next = (j: J): number => j.wait ?? 0

describe('pickNext', () => {
  it('가장 최근에 시작한 세션부터 올린다', () => {
    const jobs: J[] = [
      { sessionId: 'old', createdAt: at(1), key: 'old' },
      { sessionId: 'new', createdAt: at(5), key: 'new' },
      { sessionId: 'mid', createdAt: at(3), key: 'mid' }
    ]
    expect(pickNext(jobs, 0, next)?.key).toBe('new')
  })

  it('같은 세션 안에서는 먼저 만든 작업(사진)부터, 나중에 덧붙인 작업도 세션 시작 시각으로 줄 선다', () => {
    const jobs: J[] = [
      { sessionId: 'a', createdAt: at(1), key: 'a' },
      { sessionId: 'b', createdAt: at(2), key: 'b' },
      { sessionId: 'b', createdAt: at(4), key: 'b-video' },
      // a 의 영상은 늦게 만들어졌지만 a 는 b 보다 먼저 시작한 세션이다
      { sessionId: 'a', createdAt: at(6), key: 'a-video' }
    ]
    const order: string[] = []
    const left = [...jobs]
    while (left.length) {
      const j = pickNext(left, 0, next)!
      order.push(j.key)
      left.splice(left.indexOf(j), 1)
    }
    expect(order).toEqual(['b', 'b-video', 'a', 'a-video'])
  })

  it('쉬는 중인 작업은 건너뛰고, 모두 쉬는 중이면 null', () => {
    const jobs: J[] = [
      { sessionId: 'old', createdAt: at(1), key: 'old' },
      { sessionId: 'new', createdAt: at(5), key: 'new', wait: 10_000 }
    ]
    expect(pickNext(jobs, 5_000, next)?.key).toBe('old')
    expect(pickNext([jobs[1]], 5_000, next)).toBeNull()
    expect(pickNext([jobs[1]], 10_000, next)?.key).toBe('new')
  })

  it('다음 시도까지 남은 시간', () => {
    const jobs: J[] = [
      { sessionId: 'a', createdAt: at(1), key: 'a', wait: 9_000 },
      { sessionId: 'b', createdAt: at(2), key: 'b', wait: 4_000 }
    ]
    expect(msUntilNext(jobs, 1_000, next)).toBe(3_000)
    expect(msUntilNext(jobs, 7_000, next)).toBe(0)
  })
})

describe('canRunAlongside', () => {
  const job = (sessionId: string, provider?: string): J & { provider?: string } => ({
    sessionId,
    createdAt: at(1),
    key: sessionId,
    provider
  })

  it('올리는 작업이 없으면 무엇이든 시작한다', () => {
    expect(canRunAlongside(job('a'), [])).toBe(true)
    expect(canRunAlongside(job('a', 'drive'), [])).toBe(true)
  })

  it('같은 세션의 Drive 작업끼리는 같이 올린다 (완성 사진 + 영상)', () => {
    const running = [job('a', 'drive'), job('a', 'drive')]
    expect(canRunAlongside(job('a', 'drive'), running)).toBe(true)
  })

  it('다른 세션과는 같이 올리지 않는다', () => {
    expect(canRunAlongside(job('b', 'drive'), [job('a', 'drive')])).toBe(false)
  })

  it('GCS 는 같은 세션이어도 한 작업씩 (다운로드 페이지 순서)', () => {
    expect(canRunAlongside(job('a', 'gcs'), [job('a', 'gcs')])).toBe(false)
    expect(canRunAlongside(job('a'), [job('a')])).toBe(false)
    expect(canRunAlongside(job('a', 'drive'), [job('a', 'gcs')])).toBe(false)
  })
})

describe('backoffMs', () => {
  it('실패할수록 길게, 최대 60초', () => {
    expect([1, 2, 3, 4, 5, 9].map(backoffMs)).toEqual([
      6_000, 12_000, 24_000, 48_000, 60_000, 60_000
    ])
  })
})

describe('combineStates', () => {
  it('세션의 작업 상태를 하나로 합친다', () => {
    expect(combineStates([])).toEqual({ state: 'disabled' })
    expect(combineStates([{ state: 'done' }, { state: 'done' }])).toEqual({ state: 'done' })
    expect(combineStates([{ state: 'done' }, { state: 'queued' }]).state).toBe('queued')
    expect(combineStates([{ state: 'queued' }, { state: 'uploading' }]).state).toBe('uploading')
    expect(
      combineStates([{ state: 'uploading' }, { state: 'retrying', error: '시간 초과' }])
    ).toEqual({ state: 'retrying', error: '시간 초과' })
  })
})
