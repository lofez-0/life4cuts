// Google Drive 로그인(OAuth)과 Drive API 요청에 쓰는 순수 계산 (Electron 과 상관없어서 테스트할 수 있다).
//
// 데스크톱 앱 로그인 방식(loopback + PKCE):
//   1) 앱이 127.0.0.1 의 빈 포트에서 잠깐 기다린다
//   2) 시스템 브라우저로 구글 로그인 화면을 연다 (구글은 앱 안 웹뷰 로그인을 막는다)
//   3) 로그인하면 구글이 http://127.0.0.1:<포트>/?code=... 로 돌려보낸다
//   4) code 를 refresh token 으로 바꿔 저장한다

import { createHash, randomBytes } from 'crypto'

/** 앱이 직접 만든 파일만 볼 수 있는 가장 좁은 권한 (내 Drive 의 다른 파일에는 접근하지 않는다) */
export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file'
export const FOLDER_MIME = 'application/vnd.google-apps.folder'

const b64url = (buf: Buffer): string =>
  buf.toString('base64').replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')

export function makePkce(): { verifier: string; challenge: string; state: string } {
  const verifier = b64url(randomBytes(48))
  const challenge = b64url(createHash('sha256').update(verifier).digest())
  return { verifier, challenge, state: b64url(randomBytes(16)) }
}

export function authUrl(opts: {
  clientId: string
  redirectUri: string
  challenge: string
  state: string
}): string {
  const q = new URLSearchParams({
    client_id: opts.clientId,
    redirect_uri: opts.redirectUri,
    response_type: 'code',
    scope: DRIVE_SCOPE,
    // refresh token 을 받으려면 offline + 매번 동의 화면
    access_type: 'offline',
    prompt: 'consent',
    code_challenge: opts.challenge,
    code_challenge_method: 'S256',
    state: opts.state
  })
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`
}

/**
 * 구글이 돌려보낸 주소(/?code=...&state=...)를 해석한다.
 * 로그인과 상관없는 요청(favicon 등)이면 null.
 */
export function parseCallback(
  path: string,
  expectedState: string
): { code: string } | { error: string } | null {
  const url = new URL(path, 'http://127.0.0.1')
  if (url.pathname !== '/') return null
  const error = url.searchParams.get('error')
  if (error) return { error: error === 'access_denied' ? '로그인을 취소했습니다' : error }
  const code = url.searchParams.get('code')
  if (!code) return null
  if (url.searchParams.get('state') !== expectedState) {
    return { error: '로그인 응답이 올바르지 않습니다 (state 불일치)' }
  }
  return { code }
}

/** Drive API 오류 응답에서 사람이 읽을 문구를 뽑는다 */
export function driveErrorMessage(status: number, body: string): string {
  try {
    const j = JSON.parse(body) as {
      error?: { message?: string } | string
      error_description?: string
    }
    if (typeof j.error === 'string') {
      if (j.error === 'invalid_grant') {
        return '구글 연결이 만료되었습니다. 관리자 화면에서 다시 연결해 주세요.'
      }
      return j.error_description || j.error
    }
    if (j.error?.message) return `${j.error.message} (HTTP ${status})`
  } catch {
    // JSON 이 아니면 아래로
  }
  return `Google Drive 요청 실패 (HTTP ${status})`
}

/**
 * Drive multipart 업로드 본문: 파일 정보(JSON)와 내용을 한 요청에 담는다 (요청 한 번으로 올린다).
 * Content-Type 헤더는 `multipart/related; boundary=<boundary>` 로 보낸다.
 */
export function multipartBody(
  meta: object,
  contentType: string,
  data: Uint8Array
): { body: Buffer; boundary: string } {
  const boundary = `life4cuts_${randomBytes(12).toString('hex')}`
  const head =
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(meta)}\r\n--${boundary}\r\nContent-Type: ${contentType}\r\n\r\n`
  return {
    body: Buffer.concat([Buffer.from(head, 'utf8'), data, Buffer.from(`\r\n--${boundary}--`)]),
    boundary
  }
}

/**
 * Drive 오류의 종류. 다시 시도해서 풀리는 오류인지에 따라 업로드 큐가 다르게 대처한다.
 * - auth: 연결이 끊김(토큰 취소·만료, 클라이언트 정보 틀림) → 관리자가 다시 연결해야 한다
 * - quota: Drive 저장 공간이 꽉 참 → 관리자가 공간을 비워야 한다
 * - gone: 올릴 폴더가 없음(지워짐, 다른 계정) → 그 작업은 몇 번 뒤 포기한다
 * - conflict: 같은 ID 로 이미 만들어짐 → 앞선 시도가 성공했다는 뜻이므로 완료로 본다
 * - retry: 인터넷·서버 문제 → 잠시 뒤 다시
 */
export type DriveErrorKind = 'auth' | 'quota' | 'gone' | 'conflict' | 'retry'

export function classifyDriveError(status: number, body: string): DriveErrorKind {
  let reason = ''
  let oauthError = ''
  try {
    const j = JSON.parse(body) as {
      error?: { errors?: { reason?: string }[]; status?: string } | string
    }
    if (typeof j.error === 'string') oauthError = j.error
    else reason = j.error?.errors?.[0]?.reason ?? ''
  } catch {
    // JSON 이 아니면 상태 코드로만 판단
  }
  if (oauthError === 'invalid_grant' || oauthError === 'invalid_client') return 'auth'
  if (oauthError === 'unauthorized_client') return 'auth'
  if (status === 409) return 'conflict'
  if (reason === 'storageQuotaExceeded' || reason === 'quotaExceeded') return 'quota'
  if (status === 404 || reason === 'notFound') return 'gone'
  if (status === 403 && (reason === 'insufficientFilePermissions' || reason === 'forbidden'))
    return 'gone'
  // 401 은 토큰이 막 만료된 경우가 많아서 토큰을 새로 받아 다시 시도한다 (그래도 안 되면 auth)
  return 'retry'
}
