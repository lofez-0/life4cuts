import { statfs } from 'fs/promises'
import type { HealthItem } from '../shared/types'
import { configLoadWarning, getConfig } from './config'
import { driveProblems } from './drive'
import { printerAlerts } from './printer'
import { uploadProblems } from './uploader'

// 직원용 상태 경고: 관리자 화면에서 문제를 한눈에 볼 수 있게 모은다 (손님 화면에는 보이지 않는다).
// (디스크 부족, 구글 연결 끊김·저장 공간, QR 폴더 번호 부족, 프린터 문제, 업로드 실패, 설정 파일 문제)

/** 남은 디스크가 이보다 적으면 경고 (한 팀에 원본·완성·영상 약 10MB) */
const LOW_DISK_BYTES = 2 * 1024 ** 3

export async function getHealth(): Promise<HealthItem[]> {
  const items: HealthItem[] = []
  const warn = configLoadWarning()
  if (warn) items.push({ level: 'error', text: warn })

  try {
    const s = await statfs(getConfig().saveDir)
    const free = s.bavail * s.bsize
    if (free < LOW_DISK_BYTES) {
      items.push({
        level: free < LOW_DISK_BYTES / 4 ? 'error' : 'warn',
        text: `저장 공간이 ${(free / 1024 ** 3).toFixed(1)}GB 남았어요`
      })
    }
  } catch {
    items.push({ level: 'error', text: '사진 저장 폴더를 찾을 수 없어요' })
  }

  if (getConfig().print.enabled) {
    for (const a of printerAlerts()) {
      items.push({ level: 'error', text: `${a.index}번 프린터: ${a.reason}` })
    }
  }
  for (const text of await driveProblems()) items.push({ level: 'error', text })
  for (const text of await uploadProblems()) items.push({ level: 'warn', text })
  return items
}
