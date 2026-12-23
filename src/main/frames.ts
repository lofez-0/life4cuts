import { app } from 'electron'
import { mkdir, readdir, readFile } from 'fs/promises'
import { join } from 'path'
import { parseFrame } from '../shared/frame'
import type { FrameDesign, FramePayload } from '../shared/types'
import { getConfig } from './config'
import { log } from './logger'

// 프레임은 "폴더 하나 = 프레임 하나" 구조다.
//   <frames>/<id>/frame.json  (+ overlay.png 등)
// 기본 프레임은 resources/frames (예전 디자인은 resources/frames-old, 관리자 화면에서 고른다), 직접 만든 프레임은 userData/frames 에 둔다.
// 같은 id 면 userData 쪽이 기본 프레임을 덮어쓴다.

export const builtinFramesDir = (design: FrameDesign): string =>
  join(
    app.isPackaged ? join(process.resourcesPath, 'app.asar.unpacked') : app.getAppPath(),
    'resources',
    design === 'old' ? 'frames-old' : 'frames'
  )

export const userFramesDir = (): string => join(app.getPath('userData'), 'frames')

async function loadDir(dir: string): Promise<FramePayload[]> {
  let entries: string[]
  try {
    entries = (await readdir(dir, { withFileTypes: true }))
      .filter((e) => e.isDirectory())
      .map((e) => e.name)
  } catch {
    return []
  }

  const frames: FramePayload[] = []
  for (const id of entries) {
    const folder = join(dir, id)
    try {
      const def = parseFrame(JSON.parse(await readFile(join(folder, 'frame.json'), 'utf8')), id)
      let overlayDataUrl: string | null = null
      if (def.overlay) {
        const buf = await readFile(join(folder, def.overlay))
        overlayDataUrl = `data:image/png;base64,${buf.toString('base64')}`
      }
      frames.push({ ...def, overlayDataUrl })
    } catch (err) {
      // 프레임 하나가 잘못돼도 나머지는 쓸 수 있게 건너뛴다
      log.warn(`프레임 "${id}" 를 건너뜀:`, err)
    }
  }
  return frames
}

export async function loadFrames(): Promise<FramePayload[]> {
  await mkdir(userFramesDir(), { recursive: true }).catch(() => {})
  const map = new Map<string, FramePayload>()
  for (const f of await loadDir(builtinFramesDir(getConfig().frameDesign))) map.set(f.id, f)
  for (const f of await loadDir(userFramesDir())) map.set(f.id, f)
  return [...map.values()].sort((a, b) => a.order - b.order || a.name.localeCompare(b.name))
}
