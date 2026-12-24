// 앱을 다시 켠 뒤 Windows 대기열에 남아 있는 우리 장이 누구 사진인지 저장 폴더에서 찾는다.
//
// 인쇄 기록은 메모리에만 있어서 앱을 껐다 켜면 사라진다. 대기열의 작업은 그대로 남지만,
// 어느 사진인지 모르면 멈춘 프린터에서 꺼내 다른 프린터로 다시 보낼 수 없다.
// 문서 이름(L4C-<세션 앞 12자>-…)과 폴더 이름(<HH-mm-ss>_<세션>)을 맞춰 보면 알 수 있다.

import { readdir, stat } from 'fs/promises'
import { join } from 'path'

export interface SavedPhoto {
  sessionId: string
  imagePath: string
  /** 완성 사진을 저장한 시각 (먼저 온 손님부터 다시 줄 세울 때 쓴다) */
  savedAt: number
}

/** 최근 며칠 폴더까지 찾아볼지 (자정을 넘긴 행사, 다음 날 아침까지 남은 대기열) */
const DAYS = 3

/** 문서 이름에 맞는 완성 사진. 없거나 둘 이상이라 확실하지 않으면 null */
export async function findSavedPhoto(saveDir: string, doc: string): Promise<SavedPhoto | null> {
  const sid = /^L4C-([a-z0-9]{12})-/i.exec(doc)?.[1]?.toLowerCase()
  if (!sid) return null
  const days = (await readdir(saveDir).catch(() => [] as string[]))
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
    .sort()
    .slice(-DAYS)
  const hits: { day: string; leaf: string; sessionId: string }[] = []
  for (const day of days) {
    for (const leaf of await readdir(join(saveDir, day)).catch(() => [] as string[])) {
      const sessionId = /^\d{2}-\d{2}-\d{2}_([a-z0-9]+)$/i.exec(leaf)?.[1]
      if (sessionId?.toLowerCase().startsWith(sid)) hits.push({ day, leaf, sessionId })
    }
  }
  if (hits.length !== 1) return null
  const imagePath = join(saveDir, hits[0].day, hits[0].leaf, 'final.jpg')
  const info = await stat(imagePath).catch(() => null)
  if (!info?.isFile() || info.size === 0) return null
  return { sessionId: hits[0].sessionId, imagePath, savedAt: info.mtimeMs }
}
