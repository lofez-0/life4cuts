import { TIMELAPSE_FPS, TIMELAPSE_HOLD_SECONDS, frameSize, pickEvenly } from '@shared/timelapse'
import { logError, logInfo } from '@renderer/lib/log'
import { encodeBitmaps, type EncodedVideo } from '@renderer/lib/videoEncode'

// 촬영 타임랩스: 촬영하는 동안 카메라 화면 전체를 일정한 간격으로 모아 두었다가(startTimelapse),
// 완성 화면에서 초당 TIMELAPSE_FPS 장면으로 이어 붙여 빨리 감은 짧은 영상을 만든다(composeTimelapse).
//
// 카메라 영상(MediaStream)에 녹화기를 바로 붙이면 Windows 의 카메라 처리 프로세스가 죽는 경우가 있어서,
// 카메라에는 손대지 않고 화면의 카메라 미리보기(video)를 캔버스에 옮겨 그려 JPEG 로 저장한다.

export interface TimelapseFrame {
  blob: Blob
  /** 셔터 순간 장면 (줄여 고를 때 빠지지 않게 남긴다. 화면을 하얗게 덮지는 않는다) */
  flash: boolean
}

export interface TimelapseRecording {
  /** 셔터를 누른 순간에 부른다 */
  shutter(): void
  /** 모으기를 멈추고 모은 장면을 돌려준다 */
  stop(): Promise<TimelapseFrame[]>
}

/** 촬영하는 동안 sampleMs 마다 장면을 모은다. 시작할 수 없으면 null (사진 촬영에는 영향 없음) */
export function startTimelapse(
  video: HTMLVideoElement | null,
  mirror: boolean,
  sampleMs: number
): TimelapseRecording | null {
  if (!video || video.videoWidth === 0) return null
  try {
    const size = frameSize({ width: video.videoWidth, height: video.videoHeight })
    const canvas = document.createElement('canvas')
    canvas.width = size.width
    canvas.height = size.height
    const ctx = canvas.getContext('2d')!
    // 손님이 보는 화면, 찍힌 사진과 같은 방향으로
    if (mirror) {
      ctx.translate(size.width, 0)
      ctx.scale(-1, 1)
    }
    const frames: (TimelapseFrame | null)[] = []
    const pending: Promise<void>[] = []

    const grab = (flash: boolean): void => {
      if (video.readyState < 2) return
      ctx.drawImage(video, 0, 0, size.width, size.height)
      const index = frames.push(null) - 1
      pending.push(
        new Promise((resolve) =>
          canvas.toBlob(
            (blob) => {
              if (blob) frames[index] = { blob, flash }
              resolve()
            },
            'image/jpeg',
            0.82
          )
        )
      )
    }

    grab(false)
    const timer = setInterval(() => grab(false), sampleMs)
    return {
      shutter: () => grab(true),
      stop: async () => {
        clearInterval(timer)
        await Promise.all(pending)
        return frames.filter((f): f is TimelapseFrame => !!f)
      }
    }
  } catch (err) {
    logError('촬영 영상 모으기 시작 실패 (사진은 그대로 찍습니다)', err)
    return null
  }
}

/**
 * 모은 장면으로 빨리 감은 영상을 만든다 (초당 TIMELAPSE_FPS 장면, 약 6초).
 * 보통 1~2초, 빠른 방법을 못 쓰는 PC 는 약 8초 걸린다. 만들 수 없으면 null.
 */
export async function composeTimelapse(
  frames: TimelapseFrame[],
  maxFrames: number
): Promise<EncodedVideo | null> {
  if (frames.length < 2) return null
  const picked = pickEvenly(frames, maxFrames, (f) => f.flash)
  const bitmaps = await Promise.all(picked.map((f) => createImageBitmap(f.blob)))
  try {
    // 마지막 장면을 잠깐 멈춰 보여 준다
    const hold = Math.round(TIMELAPSE_HOLD_SECONDS * TIMELAPSE_FPS)
    const order = [...bitmaps.map((_, i) => i), ...Array<number>(hold).fill(bitmaps.length - 1)]
    const video = await encodeBitmaps(bitmaps, order, TIMELAPSE_FPS)
    if (video) {
      const { width, height } = bitmaps[0]
      logInfo(
        `촬영 영상 완성: ${width}x${height} ${video.ext} ${(video.blob.size / 1_000_000).toFixed(1)}MB, ` +
          `${picked.length}장면 (모은 장면 ${frames.length}) → 약 ${video.seconds.toFixed(1)}초, ` +
          `${video.encoder} ${(video.tookMs / 1000).toFixed(1)}초 걸림`
      )
    }
    return video
  } finally {
    bitmaps.forEach((b) => b.close())
  }
}
