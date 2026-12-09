import {
  BufferTarget,
  Mp4OutputFormat,
  Output,
  VideoSample,
  VideoSampleSource,
  canEncodeVideo
} from 'mediabunny'
import { OUTPUT_TYPES, avcCodecString, pickType } from '@shared/timelapse'
import { logWarn } from '@renderer/lib/log'

// 미리 그려 둔 장면(ImageBitmap)들을 정해진 순서대로 이어 붙여 영상 파일로 만든다.
// 촬영 영상(타임랩스)과 프레임 영상이 같이 쓴다.
//
// 1) 빠른 방법: WebCodecs 로 장면을 한꺼번에 H.264 로 바꾸고 MP4 로 묶는다 (6초 영상이 1~2초면 끝난다)
// 2) 이 PC 에서 1)을 못 쓰면: 캔버스를 실제 시간만큼 녹화한다 (MediaRecorder, 영상 길이만큼 걸린다)

export interface EncodedVideo {
  blob: Blob
  ext: 'mp4' | 'webm'
  /** 영상 길이(초) */
  seconds: number
  /** 어떤 방법으로 만들었는지 (로그용) */
  encoder: 'webcodecs' | 'mediarecorder'
  /** 만드는 데 걸린 시간(ms) */
  tookMs: number
}

/** 화질 상한 (초당 비트 수) */
const BITRATE = 4_000_000

/**
 * order 의 번호대로 bitmaps 를 초당 fps 장면으로 이어 붙인다. 만들 수 없으면 null.
 * 모든 장면은 같은 크기여야 하고, 가로·세로가 짝수여야 한다 (H.264).
 */
export async function encodeBitmaps(
  bitmaps: ImageBitmap[],
  order: number[],
  fps: number
): Promise<EncodedVideo | null> {
  if (bitmaps.length === 0 || order.length < 2) return null
  const started = performance.now()
  try {
    const fast = await encodeWithWebCodecs(bitmaps, order, fps)
    if (fast) return { ...fast, tookMs: Math.round(performance.now() - started) }
  } catch (err) {
    logWarn('빠른 영상 만들기 실패, 녹화 방식으로 다시 만듭니다', err)
  }
  const slow = await encodeWithRecorder(bitmaps, order, fps)
  return slow ? { ...slow, tookMs: Math.round(performance.now() - started) } : null
}

type Encoded = Omit<EncodedVideo, 'tookMs'>

/** WebCodecs + MP4. 이 PC 가 H.264 를 못 만들면 null */
async function encodeWithWebCodecs(
  bitmaps: ImageBitmap[],
  order: number[],
  fps: number
): Promise<Encoded | null> {
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') return null
  const { width, height } = bitmaps[0]
  // 아이폰에서도 잘 열리게 Baseline 프로필로 고정한다
  const fullCodecString = avcCodecString(width, height)
  const supported = await canEncodeVideo('avc', {
    width,
    height,
    bitrate: BITRATE,
    frameRate: fps,
    fullCodecString
  })
  if (!supported) return null

  const target = new BufferTarget()
  // fastStart: 영상 정보를 파일 앞에 둬서 휴대폰이 다 받기 전에 재생을 시작할 수 있게 한다
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target })
  const source = new VideoSampleSource({
    codec: 'avc',
    bitrate: BITRATE,
    fullCodecString,
    keyFrameInterval: 2,
    latencyMode: 'quality'
  })
  output.addVideoTrack(source, { frameRate: fps })
  await output.start()
  try {
    const step = 1_000_000 / fps // VideoFrame 시각 단위는 마이크로초
    for (let k = 0; k < order.length; k++) {
      // 같은 장면을 여러 번 쓰므로 bitmap 은 닫지 않고, 장면마다 VideoFrame 을 새로 만든다
      const frame = new VideoFrame(bitmaps[order[k]], {
        timestamp: Math.round(k * step),
        duration: Math.round(step)
      })
      const sample = new VideoSample(frame)
      try {
        await source.add(sample)
      } finally {
        sample.close()
      }
    }
    await output.finalize()
  } catch (err) {
    await output.cancel().catch(() => {})
    throw err
  }
  if (!target.buffer) return null
  return {
    blob: new Blob([target.buffer], { type: 'video/mp4' }),
    ext: 'mp4',
    seconds: order.length / fps,
    encoder: 'webcodecs'
  }
}

const isSupported = (m: string): boolean =>
  typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m)

const sleepUntil = (t: number): Promise<void> =>
  new Promise((r) => setTimeout(r, Math.max(0, t - performance.now())))

/** 캔버스를 실제 시간만큼 녹화한다 (영상 길이 + 약 1초 걸린다) */
async function encodeWithRecorder(
  bitmaps: ImageBitmap[],
  order: number[],
  fps: number
): Promise<Encoded | null> {
  const out = pickType(OUTPUT_TYPES, isSupported)
  if (!out) return null

  const { width, height } = bitmaps[0]
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')!

  // 그릴 때마다 장면을 직접 넘긴다. 자동(captureStream(30))으로 두면 화면에 없는 캔버스는
  // 창이 다시 그려질 때만 장면이 넘어가서 영상이 짧아진다.
  const stream = canvas.captureStream(0)
  const track = stream.getVideoTracks()[0] as MediaStreamTrack & { requestFrame?: () => void }
  const rec = new MediaRecorder(stream, { mimeType: out.mime, videoBitsPerSecond: BITRATE })
  const chunks: Blob[] = []
  rec.ondataavailable = (e): void => {
    if (e.data.size > 0) chunks.push(e.data)
  }
  const stopped = new Promise<void>((r) => (rec.onstop = (): void => r()))

  const show = (i: number): void => {
    ctx.drawImage(bitmaps[i], 0, 0, width, height)
    track.requestFrame?.()
  }

  // 장면 사이 간격은 실제 시각으로 맞춘다 (타이머가 늦어져도 영상 속도가 일정하게)
  const step = 1000 / fps
  show(order[0])
  rec.start(250)
  const t0 = performance.now()
  for (let k = 1; k < order.length; k++) {
    await sleepUntil(t0 + k * step)
    show(order[k])
  }
  await sleepUntil(t0 + order.length * step)
  // 영상 변환기가 밀린 장면을 다 처리할 때까지 기다렸다가 멈춘다 (바로 멈추면 뒤쪽이 잘린다)
  await new Promise((r) => setTimeout(r, 1000))
  rec.stop()
  await stopped
  track.stop()

  return {
    blob: new Blob(chunks, { type: out.mime.split(';')[0] }),
    ext: out.ext,
    seconds: order.length / fps,
    encoder: 'mediarecorder'
  }
}
