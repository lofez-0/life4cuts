import { describe, expect, it } from 'vitest'
import { findDocName, makeDocName, newSheet, summarizeSheets, type Sheet } from './printOrder'

const sheet = (p: Partial<Sheet>): Sheet => ({ ...newSheet(), ...p })
const NAMES = ['EPSON A', 'EPSON B', 'EPSON C']

describe('makeDocName / findDocName', () => {
  it('짧은 영문·숫자 이름을 만들고 다시 찾는다', () => {
    const doc = makeDocName('ab_cd-ef/ghijklmnopqrstu', '1f2e-3d')
    expect(doc).toBe('L4C-abcdefghijkl-1f2e3d')
    expect(findDocName(doc)).toBe(doc)
    expect(findDocName(`Microsoft Word - ${doc}.html`)).toBe(doc)
    expect(findDocName('다른 문서')).toBeNull()
  })
})

describe('summarizeSheets', () => {
  it('보내는 중이면 printing, 정한 프린터 번호를 보여준다', () => {
    const s = summarizeSheets(
      [sheet({ printer: 'EPSON A', state: 'sent' }), sheet({ printer: 'EPSON B' })],
      NAMES
    )
    expect(s).toEqual({ state: 'printing', printed: 1, total: 2, printers: [1, 2] })
  })

  it('모두 대기열에 넣었으면 done', () => {
    const s = summarizeSheets(
      [sheet({ printer: 'EPSON B', state: 'sent' }), sheet({ printer: 'EPSON B', state: 'gone' })],
      NAMES
    )
    expect(s).toEqual({ state: 'done', printed: 2, total: 2, printers: [2] })
  })

  it('다른 프린터로 옮기면 실제로 뽑는 프린터 번호로 바뀐다', () => {
    const a = sheet({ printer: 'EPSON A', state: 'sent' })
    expect(summarizeSheets([a], NAMES).printers).toEqual([1])
    a.printer = 'EPSON C'
    expect(summarizeSheets([a], NAMES).printers).toEqual([3])
  })

  it('옮길 곳 없이 걸려 있으면 failed (완성 화면이 문제로 보여준다)', () => {
    const s = summarizeSheets(
      [
        sheet({ printer: 'EPSON A', state: 'sent' }),
        sheet({ printer: 'EPSON A', state: 'stuck', error: '1번 프린터 용지 없음' })
      ],
      NAMES
    )
    expect(s.state).toBe('failed')
    expect(s.error).toBe('1번 프린터 용지 없음')
    expect(s.printed).toBe(2)
  })

  it('못 보낸 장은 프린터 번호에서 뺀다', () => {
    const s = summarizeSheets(
      [
        sheet({ printer: 'EPSON A', state: 'sent' }),
        sheet({ printer: 'EPSON B', state: 'failed', error: '인쇄 실패' })
      ],
      NAMES
    )
    expect(s).toEqual({ state: 'failed', printed: 1, total: 2, printers: [1], error: '인쇄 실패' })
  })

  it('프린터가 한 대면 번호를 알려주지 않는다', () => {
    expect(summarizeSheets([sheet({ printer: '', state: 'sent' })], ['']).printers).toEqual([])
  })

  it('장이 없으면 queued', () => {
    expect(summarizeSheets([], NAMES).state).toBe('queued')
  })
})
