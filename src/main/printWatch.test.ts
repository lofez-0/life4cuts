import { describe, expect, it } from 'vitest'
import {
  HOLD_PRINTING_MS,
  JOB,
  MOVE_AFTER_MS,
  OFFLINE_AFTER_MS,
  STALL_RECHECK_MS,
  forgetJobs,
  initialWatch,
  isLaneBlocked,
  isWaitingJob,
  jobReason,
  judgeLane,
  parseHealth,
  shouldTakePrinting,
  stallLimitMs,
  statusReason,
  type LaneWatch,
  type QueueJob
} from './printWatch'

const SEC = 60
const LIMIT = stallLimitMs(SEC) // 360초

const job = (id: number, status: number = JOB.Printing): QueueJob => ({
  id,
  doc: `L4C-x-${id}`,
  status
})

/** 점검을 여러 번 이어서 돌린다 */
function run(
  steps: { now: number; jobs: QueueJob[]; status?: string }[],
  start: LaneWatch = initialWatch()
): ReturnType<typeof judgeLane> {
  let watch = start
  let last!: ReturnType<typeof judgeLane>
  for (const s of steps) {
    last = judgeLane(watch, {
      now: s.now,
      secPerSheet: SEC,
      printerStatus: s.status ?? 'Normal',
      jobs: s.jobs
    })
    watch = last.watch
  }
  return last
}

describe('stallLimitMs', () => {
  it('2장 뽑을 시간 + 4분', () => {
    expect(stallLimitMs(60)).toBe(360_000)
  })
})

describe('judgeLane', () => {
  it('대기열이 비어 있으면 문제 없음', () => {
    const r = run([{ now: 0, jobs: [] }])
    expect(r.problem).toBeNull()
  })

  it('작업이 차례로 빠지면 오래 걸려도 멈춤이 아니다', () => {
    const r = run([
      { now: 0, jobs: [job(1), job(2), job(3)] },
      { now: 100_000, jobs: [job(2), job(3)] },
      { now: 200_000, jobs: [job(3), job(4)] },
      { now: 300_000, jobs: [job(4)] }
    ])
    expect(r.problem).toBeNull()
  })

  it('작업이 한참 줄지 않으면 멈춤 (새 장이 더 쌓여도)', () => {
    const r = run([
      { now: 0, jobs: [job(1)] },
      { now: 60_000, jobs: [job(1), job(2)] },
      { now: LIMIT + 1, jobs: [job(1), job(2)] }
    ])
    expect(r.problem).toEqual({ kind: 'stalled', reason: '인쇄가 멈춤' })
  })

  it('한계 시간 전에는 멈춤으로 보지 않는다', () => {
    const r = run([
      { now: 0, jobs: [job(1)] },
      { now: LIMIT - 1, jobs: [job(1)] }
    ])
    expect(r.problem).toBeNull()
  })

  it('전원이 꺼져도 Normal 이라고 하는 프린터도 대기열로 잡아낸다', () => {
    const r = run([
      { now: 0, jobs: [job(1)], status: 'Normal' },
      { now: LIMIT + 1, jobs: [job(1)], status: 'Normal' }
    ])
    expect(r.problem?.kind).toBe('stalled')
  })

  it('멈춘 뒤 작업이 하나라도 빠지면 다시 정상', () => {
    const stalled = run([
      { now: 0, jobs: [job(1), job(2)] },
      { now: LIMIT + 1, jobs: [job(1), job(2)] }
    ])
    expect(stalled.problem?.kind).toBe('stalled')
    const r = run([{ now: LIMIT + 10_000, jobs: [job(2)] }], stalled.watch)
    expect(r.problem).toBeNull()
  })

  it('멈춘 프린터에서 우리가 지운 작업은 다시 뽑기 시작한 것으로 치지 않는다', () => {
    const stalled = run([
      { now: 0, jobs: [job(1), job(2)] },
      { now: LIMIT + 1, jobs: [job(1), job(2)] }
    ])
    const watch = forgetJobs(stalled.watch, [1, 2])
    // 지운 직후: 대기열이 비었지만 아직 다시 쓰지 않는다
    const r = run([{ now: LIMIT + 10_000, jobs: [] }], watch)
    expect(r.problem?.kind).toBe('stalled')
    // 한참 지나면 다시 써 본다
    const later = run([{ now: LIMIT + 1 + STALL_RECHECK_MS, jobs: [] }], r.watch)
    expect(later.problem).toBeNull()
  })

  it('멈춘 프린터에 작업이 남아 있으면 오래 지나도 계속 멈춤 (프린터 한 대일 때)', () => {
    const r = run([
      { now: 0, jobs: [job(1)] },
      { now: LIMIT + 1, jobs: [job(1)] },
      { now: LIMIT + 1 + STALL_RECHECK_MS * 3, jobs: [job(1)] }
    ])
    expect(r.problem?.kind).toBe('stalled')
  })

  it('작업 오류(용지 없음)는 바로 문제', () => {
    const r = run([{ now: 0, jobs: [job(1, JOB.Printing | JOB.Error | JOB.PaperOut)] }])
    expect(r.problem).toEqual({ kind: 'job', reason: '용지 없음' })
  })

  it('프린터 상태가 나쁘면 그 이유가 먼저', () => {
    const r = run([{ now: 0, jobs: [job(1, JOB.Error)], status: 'Offline' }])
    expect(r.problem).toEqual({ kind: 'status', reason: '꺼짐/연결 안 됨' })
  })

  it('문제가 처음 보인 시각을 이어서 기억한다', () => {
    const a = run([{ now: 1000, jobs: [], status: 'PaperOut' }])
    expect(a.watch.problemSince).toBe(1000)
    const b = run([{ now: 11_000, jobs: [], status: 'PaperOut' }], a.watch)
    expect(b.watch.problemSince).toBe(1000)
    const c = run([{ now: 21_000, jobs: [], status: 'Normal' }], b.watch)
    expect(c.watch.problemSince).toBeNull()
  })
})

describe('isLaneBlocked', () => {
  it('멈춤이면 바로 옮긴다', () => {
    const r = run([
      { now: 0, jobs: [job(1)] },
      { now: LIMIT + 1, jobs: [job(1)] }
    ])
    expect(isLaneBlocked(r.watch, r.problem, LIMIT + 1)).toBe(true)
  })

  it('상태·작업 오류는 잠깐 이어진 뒤에 옮긴다', () => {
    const r = run([{ now: 0, jobs: [job(1, JOB.PaperOut)] }])
    expect(isLaneBlocked(r.watch, r.problem, 5_000)).toBe(false)
    expect(isLaneBlocked(r.watch, r.problem, MOVE_AFTER_MS)).toBe(true)
  })

  it('연결이 끊긴 것은 더 기다린다', () => {
    const r = run([{ now: 0, jobs: [job(1)], status: 'Offline' }])
    expect(isLaneBlocked(r.watch, r.problem, OFFLINE_AFTER_MS - 1)).toBe(false)
    expect(isLaneBlocked(r.watch, r.problem, OFFLINE_AFTER_MS)).toBe(true)
  })

  it('문제가 없으면 옮기지 않는다', () => {
    expect(isLaneBlocked(initialWatch(), null, 1e9)).toBe(false)
  })
})

describe('statusReason / jobReason', () => {
  it('프린터 상태를 짧은 말로', () => {
    expect(statusReason('Normal')).toBeNull()
    expect(statusReason('')).toBeNull()
    expect(statusReason('PaperOut')).toBe('용지 없음')
    expect(statusReason('PaperJam')).toBe('용지 걸림')
    expect(statusReason('Offline')).toBe('꺼짐/연결 안 됨')
    expect(statusReason('Paused')).toBe('일시 중지됨')
    expect(statusReason('Error')).toBe('프린터 오류')
  })

  it('작업 상태를 짧은 말로 (지우는 중인 작업은 무시)', () => {
    expect(jobReason(JOB.Printing)).toBeNull()
    expect(jobReason(JOB.Spooling)).toBeNull()
    expect(jobReason(JOB.Offline)).toBe('꺼짐/연결 안 됨')
    expect(jobReason(JOB.UserIntervention)).toBe('프린터 오류')
    expect(jobReason(JOB.Blocked)).toBe('프린터 오류')
    expect(jobReason(JOB.Error | JOB.Deleting)).toBeNull()
  })
})

describe('parseHealth', () => {
  it('프린터 목록과 대기열을 읽는다', () => {
    const s = parseHealth(
      JSON.stringify({
        d: 'EPSON A',
        p: [
          { n: 'EPSON A', s: 'Normal', c: 1, j: [{ i: 7, d: 'L4C-abc-1', s: 82 }] },
          { n: 'EPSON B', s: 'Offline', c: 0, j: [] }
        ]
      })
    )
    expect(s.defaultName).toBe('EPSON A')
    expect(s.printers.get('EPSON A')).toEqual({
      status: 'Normal',
      jobs: 1,
      queue: [{ id: 7, doc: 'L4C-abc-1', status: 82 }]
    })
    expect(s.printers.get('EPSON B')?.status).toBe('Offline')
  })

  it('원소가 하나라 배열이 벗겨지거나 {value:[...]} 로 감싸져도 읽는다', () => {
    const s = parseHealth(
      JSON.stringify({
        d: '',
        p: { n: 'P', s: 'Normal', c: 2, j: { value: [{ i: 1, d: 'a', s: 0 }, { i: 2 }] } }
      })
    )
    expect(s.printers.get('P')?.queue).toEqual([
      { id: 1, doc: 'a', status: 0 },
      { id: 2, doc: '', status: 0 }
    ])
  })

  it('빈 출력이면 빈 결과', () => {
    expect(parseHealth('').printers.size).toBe(0)
  })
})

describe('뽑는 중인 장', () => {
  it('프린터가 손댄 작업은 기다리는 장이 아니다', () => {
    expect(isWaitingJob(0)).toBe(true)
    expect(isWaitingJob(JOB.PaperOut)).toBe(true)
    expect(isWaitingJob(JOB.Printing | JOB.Retained)).toBe(false)
    expect(isWaitingJob(JOB.Spooling)).toBe(false)
    expect(isWaitingJob(JOB.Deleting)).toBe(false)
  })

  it('문제가 오래 이어질 때만 꺼낸다', () => {
    const w = { ...initialWatch(), problemSince: 1000 }
    expect(shouldTakePrinting(initialWatch(), 10 * HOLD_PRINTING_MS)).toBe(false)
    expect(shouldTakePrinting(w, 1000 + HOLD_PRINTING_MS - 1)).toBe(false)
    expect(shouldTakePrinting(w, 1000 + HOLD_PRINTING_MS)).toBe(true)
  })
})
