import { BrowserWindow, shell } from 'electron'
import { createServer } from 'http'
import type { AddressInfo } from 'net'
import { stat } from 'fs/promises'
import type { CheckResult, DriveStatus } from '../shared/types'
import { getConfig } from './config'
import { log } from './logger'
import { authUrl, makePkce, parseCallback } from './driveOAuth'
import {
  authState,
  clearAuth,
  decodeRefreshToken,
  driveConnected,
  loadAuth,
  persistAuth,
  postForm,
  setAuth
} from './driveAuth'
import {
  API,
  api,
  createFolder,
  driveQuotaFull,
  ensureRoot,
  shareAnyone,
  uploadFileToDrive
} from './driveApi'
import { idPoolSize, refillIdPool, resetFileIds } from './drivePool'
import { maskEmail } from './privacy'

// 내 Google Drive 로 QR 사진 올리기 — 관리자 화면용 기능과 바깥에서 쓰는 함수 모음.
//
// - 관리자 화면에서 구글 계정을 한 번 연결하면 refresh token 을 (Windows 암호화로) 저장해 두고 계속 쓴다.
// - 권한은 drive.file: 이 앱이 만든 폴더·파일만 다룬다.
// - 내 Drive 에 "인생네컷 사진" 폴더를 만들고, 손님마다 하위 폴더를 만든다.
//   세션 폴더는 "링크가 있는 사람은 보기"로 공유하고 QR 은 그 폴더 주소다.
// - 올린 사진은 앱이 지우지 않는다 (필요하면 운영자가 Drive 에서 직접 지운다).
//
// 나눠 둔 곳:
// - driveAuth.ts: 연결 정보 저장, access token
// - driveApi.ts: API 요청(시간 제한·오류 종류), 폴더·파일 올리기
// - drivePool.ts: 미리 받아 두는 폴더·파일 ID

export { driveConnected } from './driveAuth'
export { ensureSessionFolder, prepareSessionFolder, uploadFileToDrive } from './driveApi'
export { forgetFolderIds, refillIdPool, takeFileId, takeFolderId } from './drivePool'

/** 직원 경고용: Drive 쪽에서 관리자가 손봐야 하는 문제 */
export async function driveProblems(): Promise<string[]> {
  const c = getConfig().upload
  if (!c.enabled || c.provider !== 'drive') return []
  if (!(await driveConnected())) return ['Google Drive 가 연결되어 있지 않아요']
  const out: string[] = []
  const { problem } = authState()
  if (problem) out.push(problem)
  if (driveQuotaFull()) out.push('Google Drive 저장 공간이 꽉 찼어요')
  if (idPoolSize() === 0) out.push('QR 용 Drive 폴더 번호가 없어요 (인터넷 연결 확인)')
  return out
}

/** 업로드를 지금 할 수 없는 이유 (관리자가 손봐야 하는 문제). 없으면 null */
export function driveBlocked(): string | null {
  const { problem } = authState()
  if (problem) return problem
  if (driveQuotaFull()) return 'Google Drive 저장 공간이 꽉 찼습니다'
  return null
}

let refillTimer: ReturnType<typeof setInterval> | null = null

/** 앱 시작 시: QR 용 폴더 ID 를 미리 받아 둔다 (10분마다 모자라면 채운다. 넉넉하면 요청하지 않는다) */
export function startDriveMaintenance(): void {
  const tick = async (): Promise<void> => {
    const c = getConfig().upload
    if (!c.enabled || c.provider !== 'drive' || !(await driveConnected())) return
    await refillIdPool()
  }
  setTimeout(() => void tick(), 15_000)
  refillTimer ??= setInterval(() => void tick(), 10 * 60 * 1000)
}

// --- 관리자 화면 ---

export async function driveStatus(): Promise<DriveStatus> {
  const s = await loadAuth()
  const { lastError, problem } = authState()
  return {
    connected: !!s,
    email: s?.email ?? null,
    idPool: s?.idPool.length ?? 0,
    error: problem ?? (driveQuotaFull() ? 'Google Drive 저장 공간이 꽉 찼습니다' : lastError)
  }
}

/** 시스템 브라우저로 구글 로그인 → refresh token 저장 */
export async function connectDrive(): Promise<CheckResult> {
  const { clientId, clientSecret } = getConfig().upload.drive
  if (!clientId || !clientSecret) {
    return { ok: false, message: 'OAuth 클라이언트 ID 와 보안 비밀번호를 먼저 넣고 저장해 주세요.' }
  }
  const pkce = makePkce()
  const server = createServer()
  // 키오스크 전체 화면이 브라우저를 가리지 않게 잠시 풀어 둔다
  const win = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed())
  const wasKiosk = win?.isKiosk() ?? false
  if (wasKiosk) win?.setKiosk(false)
  win?.minimize()

  try {
    const code = await new Promise<string>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error('5분 안에 로그인하지 않아 취소했습니다')),
        5 * 60_000
      )
      server.on('request', (req, res) => {
        const r = parseCallback(req.url ?? '/', pkce.state)
        if (!r) {
          res.writeHead(404).end()
          return
        }
        const ok = 'code' in r
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
        res.end(
          `<!doctype html><meta charset="utf-8"><title>인생네컷</title><body style="font-family:sans-serif;text-align:center;padding-top:80px"><h1>${
            ok ? '연결되었습니다' : '연결하지 못했습니다'
          }</h1><p>이 창을 닫고 인생네컷 앱으로 돌아가세요.</p></body>`
        )
        clearTimeout(timer)
        if (ok) resolve(r.code)
        else reject(new Error(r.error))
      })
      server.on('error', reject)
      server.listen(0, '127.0.0.1', () => {
        const { port } = server.address() as AddressInfo
        void shell.openExternal(
          authUrl({
            clientId,
            redirectUri: `http://127.0.0.1:${port}`,
            challenge: pkce.challenge,
            state: pkce.state
          })
        )
      })
    })

    const { port } = server.address() as AddressInfo
    const tok = (await postForm('https://oauth2.googleapis.com/token', {
      grant_type: 'authorization_code',
      code,
      code_verifier: pkce.verifier,
      redirect_uri: `http://127.0.0.1:${port}`,
      client_id: clientId,
      client_secret: clientSecret
    })) as { access_token: string; expires_in: number; refresh_token?: string }
    if (!tok.refresh_token)
      throw new Error('구글이 refresh token 을 주지 않았습니다. 다시 시도해 주세요.')

    // 다른 계정으로 바꿔 연결하면 앞 계정의 폴더·ID 는 쓸 수 없다
    const prev = await loadAuth()
    if (prev?.email) log.info(`Google Drive 연결을 바꿉니다 (이전: ${maskEmail(prev.email)})`)
    const saved = setAuth(tok.refresh_token, {
      access: tok.access_token,
      expiresInSec: tok.expires_in
    })
    resetFileIds()

    const about = await api<{ user?: { emailAddress?: string } }>(
      'GET',
      `${API}/about?fields=user(emailAddress)`
    )
    saved.email = about.data.user?.emailAddress ?? null
    await persistAuth()
    await ensureRoot()
    await refillIdPool()
    log.info(`Google Drive 연결됨: ${maskEmail(saved.email)}`)
    return { ok: true, message: `${saved.email ?? '구글 계정'} 의 Drive 에 연결했습니다.` }
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : String(err) }
  } finally {
    server.close()
    if (win && !win.isDestroyed()) {
      win.restore()
      if (wasKiosk) win.setKiosk(true)
      win.focus()
    }
  }
}

export async function disconnectDrive(): Promise<void> {
  const s = await loadAuth()
  if (s) {
    try {
      await postForm('https://oauth2.googleapis.com/revoke', { token: decodeRefreshToken(s) })
    } catch (err) {
      log.warn('구글 토큰 취소 실패 (연결 정보는 지웁니다)', err)
    }
  }
  resetFileIds()
  await clearAuth()
  log.info('Google Drive 연결을 해제했습니다')
}

/** "업로드 테스트": 폴더 만들기 → 공개 링크 → 작은 파일 올리기 → 지우기 */
export async function testDrive(sampleFile: string): Promise<CheckResult> {
  if (!(await driveConnected())) {
    return { ok: false, message: '먼저 "구글 계정 연결"을 해 주세요.' }
  }
  let folder: string | null = null
  try {
    await stat(sampleFile)
    const root = await ensureRoot()
    folder = await createFolder(`_test-${Date.now()}`, root)
    try {
      await shareAnyone(folder)
    } catch (err) {
      return {
        ok: false,
        message: `폴더는 만들었지만 "링크가 있는 사람은 보기"로 공유하지 못했습니다. 학교·기관 계정은 관리자가 외부 공유를 막았을 수 있어요. 개인 Gmail 계정을 써 주세요. (${
          err instanceof Error ? err.message : String(err)
        })`
      }
    }
    await uploadFileToDrive(sampleFile, 'test.txt', 'text/plain', folder)
    await refillIdPool()
    const st = await driveStatus()
    if (st.idPool === 0) {
      return {
        ok: false,
        message: '업로드는 되지만 폴더 ID 를 미리 받지 못했습니다. 다시 시도해 주세요.'
      }
    }
    return {
      ok: true,
      message: `업로드와 공개 링크가 모두 정상입니다. (QR 미리 준비: ${st.idPool}개)`
    }
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : String(err) }
  } finally {
    if (folder) await api('DELETE', `${API}/files/${encodeURIComponent(folder)}`).catch(() => {})
  }
}
