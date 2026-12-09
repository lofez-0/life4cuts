import { app } from 'electron'
import { readFile, rename } from 'fs/promises'
import { basename, dirname, join } from 'path'
import { defaultConfig, normalizeConfig } from '../shared/config'
import { kstDate, kstTime } from '../shared/time'
import type { AppConfig } from '../shared/types'
import { writeFileAtomic } from './fsutil'
import { log } from './logger'

const configPath = (): string => join(app.getPath('userData'), 'config.json')
const defaults = (): AppConfig => defaultConfig(join(app.getPath('pictures'), 'Life4Cuts'))

let current: AppConfig | null = null
let loadWarning: string | null = null

/** 깨진 설정 파일을 옮겨 둘 이름: config.broken-2026-11-17_15-02-33.json */
export function brokenConfigName(d: Date = new Date()): string {
  return `config.broken-${kstDate(d)}_${kstTime(d)}.json`
}

/**
 * 설정을 읽다가 문제가 있었으면 관리자에게 보여줄 한국어 안내, 없으면 null.
 * (기본값으로 시작했다는 사실을 스태프가 알아야 PIN, Drive, 프린터 설정을 다시 확인할 수 있다)
 */
export function configLoadWarning(): string | null {
  return loadWarning
}

export async function loadConfig(): Promise<AppConfig> {
  const path = configPath()
  let keepFile = false
  loadWarning = null
  try {
    // 메모장으로 고치면 맨 앞에 BOM 이 붙을 수 있어 떼고 읽는다
    let text = await readFile(path, 'utf8')
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1)
    current = normalizeConfig(JSON.parse(text), defaults())
  } catch (err) {
    current = defaults()
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
      // 설정 파일이 깨졌으면 지우지 말고 옆에 남겨두고 기본값으로 시작한다
      // (PIN, Drive 클라이언트 ID/비밀번호, 프린터 이름, 저장 폴더를 나중에 되살릴 수 있게)
      log.error('설정 파일을 읽지 못해 기본값으로 시작합니다', err)
      const backup = join(dirname(path), brokenConfigName())
      try {
        await rename(path, backup)
        log.warn(`깨진 설정 파일을 ${backup} 로 옮겨 두었습니다`)
        loadWarning = `설정 파일이 깨져 기본값으로 시작했습니다. 예전 파일은 ${basename(backup)} 로 남겨 두었습니다. PIN, 프린터, 업로드 설정을 확인해 주세요.`
      } catch (e) {
        // 옮기지 못했으면 원래 파일을 덮어쓰지 않는다 (이번 실행은 메모리의 기본값으로만 돈다)
        keepFile = true
        log.error('깨진 설정 파일을 옮기지 못해 그대로 둡니다 (덮어쓰지 않음)', e)
        loadWarning =
          '설정 파일을 읽지 못해 기본값으로 시작했습니다. 원래 파일은 그대로 두었으니 config.json 을 확인해 주세요.'
      }
    }
  }
  if (!keepFile) {
    await writeFileAtomic(path, JSON.stringify(current, null, 2)).catch((e) =>
      log.error('설정 파일 저장 실패', e)
    )
  }
  return current
}

export function getConfig(): AppConfig {
  if (!current) throw new Error('config not loaded')
  return current
}

export async function saveConfig(next: unknown): Promise<AppConfig> {
  const normalized = normalizeConfig(next, defaults())
  // 파일에 먼저 쓰고, 성공했을 때만 지금 설정을 바꾼다.
  // (저장에 실패했는데 앱만 새 설정으로 돌면 관리자 화면의 "저장 실패"와 실제 동작이 어긋난다)
  try {
    await writeFileAtomic(configPath(), JSON.stringify(normalized, null, 2))
  } catch (err) {
    log.error('설정 저장 실패 (이전 설정을 그대로 씁니다)', err)
    throw err
  }
  current = normalized
  // 관리자가 설정을 새로 저장했으면 깨진 파일 경고는 더 이상 필요 없다
  loadWarning = null
  log.info('설정 저장됨')
  return current
}

export { configPath }
