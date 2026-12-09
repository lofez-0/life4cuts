import { photoCrop } from '@shared/frame'
import {
  LIVE_CLIP_FRAMES,
  LIVE_FPS,
  alignedIndex,
  clipFrameSize,
  liveSequence,
  liveVideoSize
} from '@shared/liveVideo'
import type { FramePayload } from '@shared/types'
import { renderFrame } from '@renderer/lib/compositor'
import { logError, logInfo } from '@renderer/lib/log'
import { encodeBitmaps, type EncodedVideo } from '@renderer/lib/videoEncode'

// 프레임 영상: 장마다 셔터 직전 몇 초의 모습을 모아 두었다가(startLiveClips),
// 완성 사진과 같은 프레임 안에서 칸마다 움직이다 찍힌 사진으로 멈추는 영상을 만든다(composeLiveVideo).
// 촬영 영상과 마찬가지로 카메라에 녹화기를 붙이지 않고 미리보기 화면을 옮겨 그린다.

export interface LiveClips {
  /** 셔터 직전 장면 모으기를 시작한다 (카운트다운이 clipStartsAt 초 남았을 때) */
  begin(): void
  /** 셔터를 누른 순간: 지금까지 모은 장면을 index 번째 사진의 장면으로 정한다 */
  shutter(index: number): void
  /** 모으기를 멈추고 사진 번호별 장면을 돌려준다 */
  stop(): Promise<Map<number, Blob[]>>
}

/** 시작할 수 없으면 null (사진 촬영에는 영향 없음) */
export function startLiveClips(
  video: HTMLVideoElement | null,
  mirror: boolean,
  aspect: number
): LiveClips | null {
  if (!video || video.videoWidth === 0) return null
  try {
    const size = clipFrameSize(aspect)
    const canvas = document.createElement('canvas')
    canvas.width = size.width
    canvas.height = size.height
    const ctx = canvas.getContext('2d')!
    if (mirror) {
      ctx.translate(size.width, 0)
      ctx.scale(-1, 1)
    }

    const clips = new Map<number, Blob[]>()
    const pending: Promise<void>[] = []
    let current: (Blob | null)[] = []
    let timer: ReturnType<typeof setInterval> | null = null

    const grab = (): void => {
      if (video.readyState < 2 || video.videoWidth === 0) return
      // 찍히는 사진(camera.capture)과 같은 부분을 잘라서, 마지막 장면이 사진과 이어지게 한다
      const c = photoCrop(video.videoWidth, video.videoHeight, aspect)
      ctx.drawImage(video, c.sx, c.sy, c.sw, c.sh, 0, 0, size.width, size.height)
      const into = current
      const index = into.push(null) - 1
      pending.push(
        new Promise((resolve) =>
          canvas.toBlob(
            (blob) => {
              into[index] = blob
              resolve()
            },
            'image/jpeg',
            0.85
          )
        )
      )
    }

    const halt = (): void => {
      if (timer) clearInterval(timer)
      timer = null
    }

    return {
      begin: () => {
        halt()
        current = []
        grab()
        timer = setInterval(grab, 1000 / LIVE_FPS)
      },
      shutter: (index) => {
        halt()
        // toBlob 이 끝나면 채워지는 배열을 그대로 넘긴다 (stop 에서 빈 칸을 걸러낸다)
        clips.set(index, current as Blob[])
        current = []
      },
      stop: async () => {
        halt()
        await Promise.all(pending)
        const out = new Map<number, Blob[]>()
        for (const [i, frames] of clips) {
          const ok = frames.filter((b): b is Blob => !!b)
          if (ok.length) out.set(i, ok.slice(-LIVE_CLIP_FRAMES))
        }
        return out
      }
    }
  } catch (err) {
    logError('프레임 영상 장면 모으기 시작 실패 (사진은 그대로 찍습니다)', err)
    return null
  }
}

export interface LiveVideoInput {
  frame: FramePayload
  /** 고른 순서대로의 찍힌 사진 (마지막에 멈추는 장면) */
  photos: ImageBitmap[]
  /** 고른 순서대로, 그 사진을 찍기 직전 장면들 (없으면 그 칸은 사진만 보인다) */
  clips: (Blob[] | undefined)[]
  filterCss: string
  eventName: string
  date?: Date
}

/** 프레임 영상을 만든다 (보통 1~2초, 빠른 방법을 못 쓰는 PC 는 약 8초). 만들 수 없으면 null */
export async function composeLiveVideo(input: LiveVideoInput): Promise<EncodedVideo | null> {
  const { frame, photos } = input
  if (!input.clips.some((c) => c && c.length > 0)) return null

  const size = liveVideoSize(frame.canvas)
  const steps = LIVE_CLIP_FRAMES
  const clipBitmaps = await Promise.all(
    input.clips.map((c) => Promise.all((c ?? []).map((b) => createImageBitmap(b))))
  )
  const scenes: ImageBitmap[] = []
  try {
    // 장면마다 완성 사진과 똑같이 프레임을 그려 둔다 (0 ~ steps-1: 움직임, steps: 찍힌 사진)
    const canvas = document.createElement('canvas')
    const date = input.date ?? new Date()
    for (let k = 0; k <= steps; k++) {
      const shown = photos.map((photo, i) => {
        if (k === steps) return photo
        const frames = clipBitmaps[i]
        const at = alignedIndex(frames.length, steps, k)
        return at < 0 ? photo : frames[at]
      })
      await renderFrame(canvas, {
        frame,
        photos: shown,
        filterCss: input.filterCss,
        eventName: input.eventName,
        date,
        scale: size.scale,
        qrUrl: null
      })
      // H.264 는 가로·세로가 짝수여야 해서 짝수 크기로 맞춘다
      scenes.push(
        await createImageBitmap(canvas, {
          resizeWidth: size.width,
          resizeHeight: size.height,
          resizeQuality: 'high'
        })
      )
    }
  } finally {
    clipBitmaps.flat().forEach((b) => b.close())
  }

  try {
    const video = await encodeBitmaps(scenes, liveSequence(steps), LIVE_FPS)
    if (video) {
      logInfo(
        `프레임 영상 완성: ${size.width}x${size.height} ${video.ext} ` +
          `${(video.blob.size / 1_000_000).toFixed(1)}MB, 약 ${video.seconds.toFixed(1)}초 ` +
          `(칸별 장면 ${clipBitmaps.map((c) => c.length).join('/')}), ` +
          `${video.encoder} ${(video.tookMs / 1000).toFixed(1)}초 걸림`
      )
    }
    return video
  } finally {
    scenes.forEach((b) => b.close())
  }
}
