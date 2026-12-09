import { resolve } from 'path'
import { pathToFileURL } from 'url'
import { describe, expect, it } from 'vitest'
import { assertOriginalIndex, clampCopies, isAppUrl } from './ipcValidate'

describe('assertOriginalIndex', () => {
  it('0..19 정수만 통과한다', () => {
    expect(assertOriginalIndex(0)).toBe(0)
    expect(assertOriginalIndex(19)).toBe(19)
  })

  it.each([-1, 20, 1.5, NaN, Infinity, '3', null, undefined])('%s 는 거부한다', (v) => {
    expect(() => assertOriginalIndex(v)).toThrow()
  })
})

describe('clampCopies', () => {
  it('0..maxCopies 로 맞춘다', () => {
    expect(clampCopies(2, 6)).toBe(2)
    expect(clampCopies(0, 6)).toBe(0)
    expect(clampCopies(99, 6)).toBe(6)
    expect(clampCopies(-3, 6)).toBe(0)
    expect(clampCopies(2.9, 6)).toBe(2)
  })

  it('숫자가 아니면 0장', () => {
    expect(clampCopies('5', 6)).toBe(0)
    expect(clampCopies(NaN, 6)).toBe(0)
    expect(clampCopies(undefined, 6)).toBe(0)
  })
})

describe('isAppUrl', () => {
  const index = resolve('/apps/Life4Cuts/resources/app.asar/out/renderer/index.html')
  const indexUrl = pathToFileURL(index).href

  it('배포판에서는 앱의 index.html 만 허용한다', () => {
    expect(isAppUrl(`${indexUrl}#/capture`, undefined, index)).toBe(true)
    expect(isAppUrl(indexUrl, undefined, index)).toBe(true)
  })

  it('PC 의 다른 file:// 페이지는 거부한다', () => {
    const other = pathToFileURL(resolve('/Users/someone/Downloads/evil.html')).href
    expect(isAppUrl(other, undefined, index)).toBe(false)
    const sibling = pathToFileURL(
      resolve('/apps/Life4Cuts/resources/app.asar/out/renderer/x.html')
    ).href
    expect(isAppUrl(sibling, undefined, index)).toBe(false)
  })

  it('개발 서버 주소는 ELECTRON_RENDERER_URL 이 있을 때만 허용한다', () => {
    expect(isAppUrl('http://localhost:5173/#/admin', 'http://localhost:5173', index)).toBe(true)
    expect(isAppUrl('http://localhost:5173/#/admin', undefined, index)).toBe(false)
    expect(isAppUrl('http://localhost:5174/', 'http://localhost:5173', index)).toBe(false)
  })

  it('그 밖의 주소와 잘못된 값은 거부한다', () => {
    expect(isAppUrl('https://example.com/', 'http://localhost:5173', index)).toBe(false)
    expect(isAppUrl('', undefined, index)).toBe(false)
    expect(isAppUrl(undefined, undefined, index)).toBe(false)
    expect(isAppUrl('not a url', undefined, index)).toBe(false)
  })
})
