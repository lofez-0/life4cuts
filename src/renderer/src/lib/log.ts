// 화면에서 생긴 문제를 메인 프로세스 로그 파일에 남긴다

const fmt = (msg: string, err?: unknown): string =>
  err === undefined
    ? msg
    : `${msg}: ${err instanceof Error ? `${err.message}\n${err.stack ?? ''}` : String(err)}`

export function logInfo(msg: string): void {
  window.kiosk?.log('info', msg)
}

export function logWarn(msg: string, err?: unknown): void {
  window.kiosk?.log('warn', fmt(msg, err))
}

export function logError(msg: string, err?: unknown): void {
  console.error(msg, err)
  window.kiosk?.log('error', fmt(msg, err))
}
