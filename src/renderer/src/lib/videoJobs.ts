import { timelapsePlan } from '@shared/timelapse'
import type { AppConfig, FramePayload } from '@shared/types'
import { composeLiveVideo } from '@renderer/lib/liveVideo'
import { composeTimelapse, type TimelapseFrame } from '@renderer/lib/timelapse'
import type { EncodedVideo } from '@renderer/lib/videoEncode'
import { logError, logWarn } from '@renderer/lib/log'

// 완성 화면 뒤에서 만드는 영상 (프레임 영상, 촬영 영상).
// - 화면(DoneView)의 수명과 상관없이 끝까지 만든다. 손님이 먼저 처음 화면으로 가도 이어서 만든다.
// - 앱 전체에서 한 번에 하나씩만 만든다 (영상마다 장면을 수십~수백 MB 풀어 놓으므로 겹치면 메모리가 튄다).
// - 하나가 멈춰도 다음 손님 영상이 막히지 않게 영상마다 시간 제한을 둔다.

/** 영상 하나를 만드는 최대 시간 (보통 1~2초, 느린 방법도 10초 안쪽) */
const VIDEO_TIMEOUT_MS = 30_000

export type VideoState = 'making' | 'done' | 'failed'

/** 세션이 끝나도 쓸 수 있게 미리 받아 둔 값 (세션 store 는 처음 화면으로 가면 비워진다) */
export interface VideoJobInput {
  sessionId: string
  config: AppConfig
  frame: FramePayload
  /** 고른 사진의 원본 JPEG (고른 순서대로) */
  photoBlobs: Blob[]
  /** 고른 사진 번호 (고른 순서대로) */
  chosen: number[]
  filterCss: string
  liveClips: Map<number, Blob[]> | null
  timelapse: TimelapseFrame[] | null
}

let chain: Promise<unknown> = Promise.resolve()

function withTimeout<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`${what} 시간 초과 (${ms / 1000}초)`)), ms)
    p.then(
      (v) => {
        clearTimeout(t)
        resolve(v)
      },
      (e) => {
        clearTimeout(t)
        reject(e)
      }
    )
  })
}

async function makeOne(
  input: VideoJobInput,
  kind: 'live' | 'timelapse',
  make: () => Promise<EncodedVideo | null>
): Promise<boolean> {
  const label = kind === 'live' ? '프레임 영상' : '촬영 영상'
  try {
    const video = await withTimeout(make(), VIDEO_TIMEOUT_MS, `${label} 만들기`)
    if (!video) return false
    await window.kiosk.saveVideo(input.sessionId, kind, await video.blob.arrayBuffer(), video.ext)
    return true
  } catch (err) {
    logError(`${label} 만들기 실패`, err)
    return false
  }
}

/** 이 세션에서 만들 영상이 있는지 */
export function hasVideos(input: VideoJobInput): boolean {
  const c = input.config.capture
  return (
    (c.liveVideo && !!input.liveClips && input.liveClips.size > 0) ||
    (c.timelapse && !!input.timelapse && input.timelapse.length >= 2)
  )
}

/**
 * 영상 만들기를 줄 세운다. onState 로 진행 상태를 알린다 (화면을 떠났으면 무시해도 된다).
 * 프레임 영상을 먼저 만든다 (손님이 더 많이 받는 쪽).
 */
export function queueVideos(input: VideoJobInput, onState: (s: VideoState) => void): void {
  if (!hasVideos(input)) return
  onState('making')
  const job = chain.then(async () => {
    const c = input.config.capture
    const results: boolean[] = []
    const clips = input.liveClips
    if (c.liveVideo && clips && clips.size > 0) {
      results.push(
        await makeOne(input, 'live', async () => {
          const photos = await Promise.all(input.photoBlobs.map((b) => createImageBitmap(b)))
          try {
            return await composeLiveVideo({
              frame: input.frame,
              photos,
              clips: input.chosen.map((i) => clips.get(i)),
              filterCss: input.filterCss,
              eventName: input.config.eventName
            })
          } finally {
            photos.forEach((p) => p.close())
          }
        })
      )
    }
    const frames = input.timelapse
    if (c.timelapse && frames && frames.length >= 2) {
      const plan = timelapsePlan(c.shots, c.countdownSec)
      results.push(await makeOne(input, 'timelapse', () => composeTimelapse(frames, plan.frames)))
    }
    onState(results.some(Boolean) ? 'done' : 'failed')
  })
  chain = job.catch((err) => logWarn('영상 만들기 줄 오류', err))
}
