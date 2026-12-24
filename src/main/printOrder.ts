// 손님 한 명의 인쇄를 장 단위로 기록하고, 완성 화면에 보여줄 PrintStatus 로 요약한다
// (Electron 과 상관없는 순수 계산).
//
// 장마다 Windows 대기열에서 찾을 수 있게 문서 이름(인쇄 페이지 <title>)을 따로 붙인다.
// 그래서 걸린 장을 꺼내 다른 프린터로 옮기면 "실제로 뽑는 프린터"를 다시 알려 줄 수 있다.

import type { PrintStatus } from '../shared/types'

/**
 * sending = 프린터를 정해 보내는 중, sent = Windows 대기열에 넣음,
 * stuck = 못 쓰는 프린터 대기열에 걸려 있는데 옮길 곳이 없음,
 * gone = 대기열에서 빠짐(뽑힘), failed = 어디로도 못 보냄
 */
export type SheetState = 'sending' | 'sent' | 'stuck' | 'gone' | 'failed'

export interface Sheet {
  /** 지금 Windows 대기열에서 찾을 문서 이름 (보내기 전이면 빈 문자열) */
  doc: string
  /** 앞서 붙였다가 버린 문서 이름 (시간 초과로 대기열에 늦게 나타날 수 있다) */
  oldDocs: string[]
  /** 맡은 프린터의 설정 이름 ('' = Windows 기본 프린터, null = 아직 안 정함) */
  printer: string | null
  state: SheetState
  /** 대기열에 넣은 시각 */
  sentAt: number
  /** 뽑는 중에 꺼내서 다른 프린터로 옮긴 횟수 (기다리다 옮긴 것은 세지 않는다) */
  moves: number
  /** failed·stuck 일 때 이유 */
  error?: string
}

export const newSheet = (): Sheet => ({
  doc: '',
  oldDocs: [],
  printer: null,
  state: 'sending',
  sentAt: 0,
  moves: 0
})

/** 문서 이름 앞에 붙는 표시. 이걸로 우리 장인지 알아본다 */
const DOC_PREFIX = 'L4C'
const DOC_RE = /L4C-[a-z0-9]+-[a-z0-9]+/i

/** 장 하나의 문서 이름. 드라이버가 잘라도 알아볼 수 있게 짧은 영문·숫자로 만든다 */
export function makeDocName(sessionId: string, unique: string): string {
  const sid = sessionId.replace(/[^a-z0-9]/gi, '').slice(0, 12) || 'x'
  const u = unique.replace(/[^a-z0-9]/gi, '').slice(0, 10) || 'x'
  return `${DOC_PREFIX}-${sid}-${u}`
}

/** Windows 대기열의 문서 이름에서 우리 장의 이름을 꺼낸다 (앞뒤에 다른 글자가 붙어도) */
export function findDocName(windowsDoc: string): string | null {
  return DOC_RE.exec(windowsDoc)?.[0] ?? null
}

/**
 * 장들의 상태를 손님 화면용으로 요약한다.
 * names = 설정된 프린터 이름들 (번호 = index + 1). 프린터가 여러 대일 때만 번호를 알려 준다.
 */
export function summarizeSheets(sheets: Sheet[], names: string[]): PrintStatus {
  const total = sheets.length
  const printed = sheets.filter(
    (s) => s.state === 'sent' || s.state === 'stuck' || s.state === 'gone'
  ).length
  const printers =
    names.length > 1
      ? [
          ...new Set(
            sheets
              .filter((s) => s.state !== 'failed' && s.printer !== null)
              .map((s) => names.indexOf(s.printer as string))
              .filter((i) => i >= 0)
          )
        ]
          .sort((a, b) => a - b)
          .map((i) => i + 1)
      : []

  if (total === 0) return { state: 'queued', printed, total, printers }
  if (sheets.some((s) => s.state === 'sending')) {
    return { state: 'printing', printed, total, printers }
  }
  const bad = sheets.find((s) => s.state === 'failed') ?? sheets.find((s) => s.state === 'stuck')
  if (bad) return { state: 'failed', printed, total, printers, error: bad.error ?? '인쇄 실패' }
  return { state: 'done', printed, total, printers }
}
