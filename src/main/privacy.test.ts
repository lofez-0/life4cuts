import { describe, expect, it } from 'vitest'
import { maskEmail } from './privacy'

describe('maskEmail', () => {
  it('앞 두 글자와 도메인만 남긴다', () => {
    expect(maskEmail('someone@gmail.com')).toBe('so***@gmail.com')
    expect(maskEmail('a@b.kr')).toBe('a***@b.kr')
  })

  it('비었거나 이메일 모양이 아니면', () => {
    expect(maskEmail(null)).toBe('(이메일 모름)')
    expect(maskEmail('')).toBe('(이메일 모름)')
    expect(maskEmail('no-at-sign')).toBe('no-at-sign')
  })
})
