import { app } from 'electron'
import { appendFile, mkdir, readdir, unlink } from 'fs/promises'
import { join } from 'path'
import { kstDate, kstLogStamp } from '../shared/time'

// 행사 중 문제가 생기면 나중에 원인을 볼 수 있도록 날짜별 파일에 남긴다.
// 시각과 파일 날짜는 한국 시간 기준이다 (UTC 로 쓰면 오전 9시 전 로그가 전날 파일에 들어간다).
// 로그 쓰기 실패가 앱을 멈추게 하면 안 되므로 에러는 삼킨다.

export const logDir = (): string => join(app.getPath('userData'), 'logs')

/** 로그 파일을 남겨 두는 기간(일) */
export const LOG_KEEP_DAYS = 30

let chain: Promise<void> = Promise.resolve()

function write(level: string, args: unknown[]): void {
  const now = new Date()
  const text = args
    .map((a) =>
      a instanceof Error
        ? `${a.message}\n${a.stack ?? ''}`
        : typeof a === 'string'
          ? a
          : safeJson(a)
    )
    .join(' ')
  const line = `${kstLogStamp(now)} [${level}] ${text}\n`
  if (level === 'ERROR') console.error(line.trimEnd())
  else console.log(line.trimEnd())

  const day = kstDate(now)
  chain = chain
    .then(async () => {
      await mkdir(logDir(), { recursive: true })
      await appendFile(join(logDir(), `${day}.log`), line, 'utf8')
    })
    .catch(() => {})
}

function safeJson(v: unknown): string {
  try {
    return JSON.stringify(v)
  } catch {
    return String(v)
  }
}

/**
 * 지울 로그 파일 이름들. 이름이 YYYY-MM-DD.log 인 파일 중 keepDays 일보다 오래된 것만 고른다.
 * (오늘 포함 keepDays 일치는 남긴다. 다른 이름의 파일은 건드리지 않는다)
 */
export function oldLogFiles(
  names: string[],
  now: Date = new Date(),
  keepDays = LOG_KEEP_DAYS
): string[] {
  const cutoff = kstDate(new Date(now.getTime() - (keepDays - 1) * 24 * 60 * 60 * 1000))
  return names.filter((n) => /^\d{4}-\d{2}-\d{2}\.log$/.test(n) && n.slice(0, 10) < cutoff)
}

/** 앱 시작 때 오래된 로그 파일을 지운다. 실패해도 앱은 계속 돈다 */
export async function pruneOldLogs(keepDays = LOG_KEEP_DAYS): Promise<void> {
  try {
    const names = await readdir(logDir())
    const old = oldLogFiles(names, new Date(), keepDays)
    for (const name of old) await unlink(join(logDir(), name)).catch(() => {})
    if (old.length) log.info(`${keepDays}일 지난 로그 ${old.length}개를 지웠습니다`)
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') log.warn('오래된 로그 정리 실패', err)
  }
}

export const log = {
  info: (...args: unknown[]): void => write('INFO', args),
  warn: (...args: unknown[]): void => write('WARN', args),
  error: (...args: unknown[]): void => write('ERROR', args)
}
