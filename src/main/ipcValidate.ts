import { resolve } from 'path'
import { fileURLToPath } from 'url'

// 렌더러는 샌드박스 안에서 돌지만, 혹시 모를 잘못된 값이 파일 경로나 인쇄 장수로 이어지지 않게
// 메인 프로세스에서 한 번 더 확인한다. (electron 을 쓰지 않는 순수 함수라 테스트할 수 있다)

/** 원본 사진 번호 (0..MAX_ORIGINAL_INDEX) */
export const MAX_ORIGINAL_INDEX = 19

/** 원본 사진 번호가 0..19 정수가 아니면 예외 */
export function assertOriginalIndex(index: unknown): number {
  if (
    typeof index !== 'number' ||
    !Number.isInteger(index) ||
    index < 0 ||
    index > MAX_ORIGINAL_INDEX
  ) {
    throw new Error(`잘못된 원본 사진 번호: ${String(index)}`)
  }
  return index
}

/** 인쇄 장수를 0..maxCopies 정수로 맞춘다 (숫자가 아니면 0장) */
export function clampCopies(copies: unknown, maxCopies: number): number {
  const n = typeof copies === 'number' && Number.isFinite(copies) ? Math.trunc(copies) : 0
  return Math.min(Math.max(n, 0), Math.max(0, Math.trunc(maxCopies)))
}

/** 두 파일 경로가 같은지 (Windows 는 대소문자를 가리지 않는다) */
function samePath(a: string, b: string): boolean {
  const x = resolve(a)
  const y = resolve(b)
  return process.platform === 'win32' ? x.toLowerCase() === y.toLowerCase() : x === y
}

/**
 * IPC 를 보낸 화면이 이 앱의 페이지인지 확인한다.
 * 배포판은 file:// 로 앱의 index.html(appIndexPath)을 열고, 개발 모드는 ELECTRON_RENDERER_URL(개발 서버)을 연다.
 * file:// 은 앱의 index.html 만 인정한다 (PC 의 다른 HTML 파일이 열려도 IPC 를 못 쓰게).
 */
export function isAppUrl(
  url: string | undefined | null,
  devUrl: string | undefined,
  appIndexPath: string
): boolean {
  if (!url) return false
  let u: URL
  try {
    u = new URL(url)
  } catch {
    return false
  }
  if (u.protocol === 'file:') {
    try {
      // fileURLToPath 는 #/capture 같은 뒷부분을 보지 않고 경로만 바꾼다
      return samePath(fileURLToPath(u), appIndexPath)
    } catch {
      return false
    }
  }
  if (devUrl) {
    try {
      return u.origin === new URL(devUrl).origin
    } catch {
      return false
    }
  }
  return false
}
