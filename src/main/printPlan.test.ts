import { describe, expect, it } from 'vitest'
import {
  assignSheets,
  countByPrinter,
  isPrinterUsable,
  planMoves,
  type PrinterSlot
} from './printPlan'

const slots = (n: number): PrinterSlot[] =>
  Array.from({ length: n }, (_, index) => ({ index, busyUntil: 0, down: false }))

describe('assignSheets', () => {
  it('프린터가 한 대면 모두 그 프린터로', () => {
    expect(assignSheets(slots(1), 3, 0, 60)).toEqual([0, 0, 0])
  })

  it('2장이면 프린터 2대에 1장씩 동시에', () => {
    expect(assignSheets(slots(2), 2, 0, 60)).toEqual([0, 1])
  })

  it('장수가 프린터보다 많으면 고르게 나눈다', () => {
    expect(countByPrinter(assignSheets(slots(3), 5, 0, 60))).toEqual(
      new Map([
        [0, 2],
        [1, 2],
        [2, 1]
      ])
    )
  })

  it('프린터가 10대여도 한 대에 몰리지 않고 이어서 나눈다', () => {
    const p = slots(10)
    expect(assignSheets(p, 6, 0, 60)).toEqual([0, 1, 2, 3, 4, 5])
    // 다음 손님은 아직 쉬고 있는 7~10번부터
    expect(assignSheets(p, 6, 1_000, 60)).toEqual([6, 7, 8, 9, 0, 1])
  })

  it('앞 손님 사진을 뽑고 있는 프린터는 피해 간다', () => {
    const p = slots(2)
    assignSheets(p, 2, 0, 60) // 앞 손님: 0번 1장, 1번 1장
    // 10초 뒤 다음 손님 1장 → 둘 다 바쁘면 먼저 비는 0번
    expect(assignSheets(p, 1, 10_000, 60)).toEqual([0])
    // 바로 이어서 또 1장 → 0번은 120초까지 바쁘니 1번
    expect(assignSheets(p, 1, 10_000, 60)).toEqual([1])
  })

  it('한참 쉬던 프린터는 지금부터 바로 쓸 수 있다고 본다', () => {
    const p = slots(2)
    p[0].busyUntil = 0
    p[1].busyUntil = 500_000
    expect(assignSheets(p, 1, 1_000_000, 60)).toEqual([0])
  })

  it('꺼진 프린터는 건너뛴다', () => {
    const p = slots(3)
    p[1].down = true
    expect(assignSheets(p, 4, 0, 60)).toEqual([0, 2, 0, 2])
  })

  it('1번이 멈춰 있으면 같은 조건이어도 1번에 주지 않는다', () => {
    const p = slots(2)
    p[0].down = true
    expect(assignSheets(p, 3, 0, 60)).toEqual([1, 1, 1])
  })

  it('모두 꺼져 있으면 그래도 나눠서 대기열에 넣는다', () => {
    const p = slots(2)
    p[0].down = true
    p[1].down = true
    expect(assignSheets(p, 2, 0, 60)).toEqual([0, 1])
  })

  it('0장이거나 프린터가 없으면 빈 배열', () => {
    expect(assignSheets(slots(2), 0, 0, 60)).toEqual([])
    expect(assignSheets([], 2, 0, 60)).toEqual([])
  })
})

describe('isPrinterUsable', () => {
  it('정상·인쇄 중·모름은 보낼 수 있다', () => {
    for (const s of ['Normal', 'Printing', 'Busy', 'WarmingUp', ''])
      expect(isPrinterUsable(s)).toBe(true)
  })
  it('꺼짐·오류·용지 문제는 건너뛴다', () => {
    for (const s of [
      'Offline',
      'Error',
      'PaperOut',
      'PaperJam',
      'PaperProblem',
      'DoorOpen',
      'UserIntervention',
      'Paused'
    ])
      expect(isPrinterUsable(s)).toBe(false)
  })
})

describe('planMoves', () => {
  const lanes = (
    ...v: [load: number, movable: number, blocked?: boolean][]
  ): Parameters<typeof planMoves>[0] =>
    v.map(([load, movable, blocked = false], index) => ({ index, load, movable, blocked }))
  const moves = (...v: Parameters<typeof lanes>): Record<number, number> =>
    Object.fromEntries(planMoves(lanes(...v)))

  it('1장 차이는 그대로 둔다', () => {
    expect(moves([2, 1], [1, 0], [2, 1])).toEqual({})
  })

  it('돌아온 프린터에 고르게 나눠 준다', () => {
    expect(moves([0, 0], [6, 5], [6, 5])).toEqual({ 1: 2, 2: 2 })
  })

  it('못 쓰는 프린터의 장은 받는 쪽이 3장이 될 때까지만 옮긴다', () => {
    expect(moves([19, 18, true], [1, 0], [1, 0, true])).toEqual({ 0: 2 })
    expect(moves([19, 18, true], [3, 2], [1, 0, true])).toEqual({})
  })

  it('모두 못 쓰면 모두에게 고르게 나눈다', () => {
    expect(moves([1, 0, true], [19, 18, true], [1, 0, true])).toEqual({ 1: 12 })
  })

  it('옮길 수 있는 장이 없으면 빼지 않는다', () => {
    expect(moves([5, 0], [0, 0])).toEqual({})
    expect(moves()).toEqual({})
  })
})
