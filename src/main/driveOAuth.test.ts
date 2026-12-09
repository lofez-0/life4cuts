import { createHash } from 'crypto'
import { describe, expect, it } from 'vitest'
import {
  DRIVE_SCOPE,
  classifyDriveError,
  authUrl,
  driveErrorMessage,
  makePkce,
  multipartBody,
  parseCallback
} from './driveOAuth'

describe('makePkce', () => {
  it('challenge 는 verifier 의 SHA-256 (base64url)', () => {
    const p = makePkce()
    const expected = createHash('sha256')
      .update(p.verifier)
      .digest('base64')
      .replaceAll('+', '-')
      .replaceAll('/', '_')
      .replace(/=+$/, '')
    expect(p.challenge).toBe(expected)
    expect(p.verifier).toMatch(/^[A-Za-z0-9_-]{43,128}$/)
  })
})

describe('authUrl', () => {
  it('drive.file 권한만 요청하고 refresh token 을 받도록 한다', () => {
    const u = new URL(
      authUrl({ clientId: 'cid', redirectUri: 'http://127.0.0.1:5000', challenge: 'c', state: 's' })
    )
    expect(u.searchParams.get('scope')).toBe(DRIVE_SCOPE)
    expect(u.searchParams.get('access_type')).toBe('offline')
    expect(u.searchParams.get('code_challenge_method')).toBe('S256')
    expect(u.searchParams.get('redirect_uri')).toBe('http://127.0.0.1:5000')
  })
})

describe('parseCallback', () => {
  it('code 를 꺼낸다', () => {
    expect(parseCallback('/?code=abc&state=s1', 's1')).toEqual({ code: 'abc' })
  })
  it('state 가 다르면 오류', () => {
    expect(parseCallback('/?code=abc&state=zz', 's1')).toHaveProperty('error')
  })
  it('취소하면 오류', () => {
    expect(parseCallback('/?error=access_denied&state=s1', 's1')).toEqual({
      error: '로그인을 취소했습니다'
    })
  })
  it('상관없는 요청은 무시', () => {
    expect(parseCallback('/favicon.ico', 's1')).toBeNull()
    expect(parseCallback('/', 's1')).toBeNull()
  })
})

describe('driveErrorMessage', () => {
  it('만료된 연결을 알아듣기 쉽게', () => {
    expect(driveErrorMessage(400, '{"error":"invalid_grant"}')).toContain('다시 연결')
  })
  it('Drive API 오류 문구', () => {
    expect(driveErrorMessage(403, '{"error":{"message":"Rate limit"}}')).toBe(
      'Rate limit (HTTP 403)'
    )
  })
  it('JSON 이 아니면 상태 코드', () => {
    expect(driveErrorMessage(500, '<html>')).toBe('Google Drive 요청 실패 (HTTP 500)')
  })
})

describe('multipartBody', () => {
  const CRLF = '\r\n'

  it('파일 정보(JSON)와 내용을 경계 문자열로 나눠 한 본문에 담는다', () => {
    const data = new Uint8Array([0, 255, 13, 10, 1])
    const { body, boundary } = multipartBody(
      { name: '0_완성.jpg', parents: ['f1'] },
      'image/jpeg',
      data
    )
    const text = body.toString('latin1')
    expect(
      text.startsWith(
        `--${boundary}${CRLF}Content-Type: application/json; charset=UTF-8${CRLF}${CRLF}`
      )
    ).toBe(true)
    expect(body.toString('utf8')).toContain('{"name":"0_완성.jpg","parents":["f1"]}')
    const partHead = `${CRLF}--${boundary}${CRLF}Content-Type: image/jpeg${CRLF}${CRLF}`
    expect(text).toContain(partHead)
    expect(text.endsWith(`${CRLF}--${boundary}--`)).toBe(true)
    // 내용은 바이트 그대로 들어간다
    const start = body.indexOf(Buffer.from(partHead, 'latin1')) + partHead.length
    expect([...body.subarray(start, start + data.length)]).toEqual([...data])
  })

  it('요청마다 다른 경계 문자열을 쓴다', () => {
    const a = multipartBody({}, 'text/plain', new Uint8Array())
    const b = multipartBody({}, 'text/plain', new Uint8Array())
    expect(a.boundary).not.toBe(b.boundary)
  })
})

describe('classifyDriveError', () => {
  const api = (status: number, reason: string): [number, string] => [
    status,
    JSON.stringify({ error: { errors: [{ reason }], message: 'x' } })
  ]
  it('다시 시도해도 안 풀리는 오류를 가려낸다', () => {
    expect(classifyDriveError(400, JSON.stringify({ error: 'invalid_grant' }))).toBe('auth')
    expect(classifyDriveError(...api(403, 'storageQuotaExceeded'))).toBe('quota')
    expect(classifyDriveError(...api(404, 'notFound'))).toBe('gone')
    expect(classifyDriveError(...api(409, 'duplicate'))).toBe('conflict')
  })
  it('일시적인 오류는 다시 시도', () => {
    expect(classifyDriveError(...api(403, 'userRateLimitExceeded'))).toBe('retry')
    expect(classifyDriveError(500, 'oops')).toBe('retry')
    expect(classifyDriveError(401, '')).toBe('retry')
  })
})
