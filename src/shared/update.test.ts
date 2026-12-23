import { describe, expect, it } from 'vitest'
import { downloadPercent, updateStateText, type UpdateState } from './update'

describe('downloadPercent', () => {
  it('정수로 반올림한다', () => {
    expect(downloadPercent(12.4)).toBe(12)
    expect(downloadPercent(12.5)).toBe(13)
  })
  it('0~100 범위를 벗어나지 않는다', () => {
    expect(downloadPercent(-1)).toBe(0)
    expect(downloadPercent(140)).toBe(100)
  })
  it('숫자가 아니면 0', () => {
    expect(downloadPercent(Number.NaN)).toBe(0)
    expect(downloadPercent(Number.POSITIVE_INFINITY)).toBe(0)
  })
})

describe('updateStateText', () => {
  it('포터블에서는 설치판만 된다는 것과 직접 교체해야 한다는 것을 알린다', () => {
    const text = updateStateText({ phase: 'disabled', reason: 'portable' })
    expect(text).toContain('설치판')
    expect(text).toContain('직접 교체')
  })
  it('내려받는 중에는 버전과 진행률을 보인다', () => {
    const text = updateStateText({ phase: 'downloading', version: '2.0.0', percent: 41.6 })
    expect(text).toContain('2.0.0')
    expect(text).toContain('42%')
  })
  it('준비 완료에는 앱을 끄거나 다시 시작하면 설치된다고 적는다', () => {
    const text = updateStateText({ phase: 'ready', version: '2.0.0' })
    expect(text).toContain('2.0.0')
    expect(text).toContain('다시 시작')
    expect(text).toContain('설치')
  })
  it('실패에는 이유와 다시 시도한다는 것을 적는다', () => {
    const text = updateStateText({ phase: 'failed', message: 'net::ERR_INTERNET_DISCONNECTED' })
    expect(text).toContain('net::ERR_INTERNET_DISCONNECTED')
    expect(text).toContain('다시 시도')
  })
  it('모든 상태에 문구가 있다', () => {
    const states: UpdateState[] = [
      { phase: 'disabled', reason: 'dev' },
      { phase: 'idle' },
      { phase: 'checking' },
      { phase: 'current' }
    ]
    for (const state of states) expect(updateStateText(state).length).toBeGreaterThan(0)
  })
})
