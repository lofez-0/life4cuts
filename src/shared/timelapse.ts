// 촬영 타임랩스 영상: "촬영 시작"부터 마지막 장까지의 카메라 화면 전체를
// 빨리 감은 짧은 영상 (낮은 프레임으로 끊기는 스톱모션 느낌).
//
// 촬영하는 동안 일정한 간격으로 장면을 JPEG 로 모아 두고(가볍다),
// 완성 화면에서 초당 TIMELAPSE_FPS 장면으로 이어 붙여 영상으로 만든다.
// 셔터 순간에는 장면을 하나 더 저장해 (줄여 고를 때도 남긴다) 찍히는 순간이 영상에 꼭 들어가게 한다.

/** 영상의 초당 장면 수 (낮을수록 끊기는 느낌) */
export const TIMELAPSE_FPS = 10
/** 목표 영상 길이(초). 촬영이 길어도 짧아도 이 정도로 맞춘다 */
export const TIMELAPSE_SECONDS = 6
/** 마지막 장면을 멈춰 보여 주는 시간(초) */
export const TIMELAPSE_HOLD_SECONDS = 0.6

/**
 * 촬영 중 장면을 몇 ms 마다 저장할지.
 * 예상 촬영 시간 = 장수 × (카운트다운 + 셔터 뒤 쉬는 시간 약 0.7초).
 * 6장 × 5초면 약 34초 → 60장면(6초 × 10) → 약 0.57초마다 → 약 5.7배속.
 */
export function timelapsePlan(
  shots: number,
  countdownSec: number
): { sampleMs: number; frames: number } {
  const frames = TIMELAPSE_FPS * TIMELAPSE_SECONDS
  const expectedMs = shots * (countdownSec * 1000 + 700)
  const sampleMs = Math.min(2000, Math.max(100, Math.round(expectedMs / frames)))
  return { sampleMs, frames }
}

/**
 * 장면이 많으면(카메라가 다시 연결되느라 촬영이 길어진 경우 등) max 개로 고르게 줄인다.
 * keep 이 true 인 장면(셔터 순간)은 반드시 남긴다. 원래 순서를 지킨다.
 */
export function pickEvenly<T>(items: T[], max: number, keep: (t: T) => boolean = () => false): T[] {
  if (items.length <= max) return items
  const kept = new Set<number>()
  items.forEach((t, i) => keep(t) && kept.add(i))
  const rest = items.map((_, i) => i).filter((i) => !kept.has(i))
  const need = Math.max(0, max - kept.size)
  for (let k = 0; k < need; k++) {
    kept.add(rest[Math.round((k * (rest.length - 1)) / Math.max(1, need - 1))])
  }
  return [...kept].sort((a, b) => a - b).map((i) => items[i])
}

/** 장면 크기: 원본 비율 그대로 가로 maxWidth 이하, 가로·세로 모두 짝수 (H.264 는 짝수만 받는다) */
export function frameSize(
  src: { width: number; height: number },
  maxWidth = 960
): { width: number; height: number } {
  const scale = Math.min(1, maxWidth / src.width)
  const even = (n: number): number => Math.max(2, Math.round(n / 2) * 2)
  return { width: even(src.width * scale), height: even(src.height * scale) }
}

/** 완성 영상 형식 후보. 휴대폰(특히 아이폰)에서 잘 열리는 MP4 를 먼저 고른다 */
export const OUTPUT_TYPES = [
  { mime: 'video/mp4;codecs=avc1.42E01F', ext: 'mp4' },
  { mime: 'video/mp4;codecs=avc1', ext: 'mp4' },
  { mime: 'video/mp4', ext: 'mp4' },
  { mime: 'video/webm;codecs=vp9', ext: 'webm' },
  { mime: 'video/webm;codecs=vp8', ext: 'webm' },
  { mime: 'video/webm', ext: 'webm' }
] as const

export function pickType<T extends { mime: string }>(
  candidates: readonly T[],
  isSupported: (mime: string) => boolean
): T | null {
  return candidates.find((c) => isSupported(c.mime)) ?? null
}

/**
 * 빠른 영상 만들기(WebCodecs)에 쓸 H.264 코덱 이름.
 * 휴대폰(특히 아이폰)이 가장 잘 여는 Baseline 프로필로, 크기에 맞는 가장 낮은 레벨을 고른다.
 * (레벨마다 한 장면에 담을 수 있는 16x16 블록 수가 정해져 있다: 3.1 = 3600, 4.0 = 8192)
 */
export function avcCodecString(width: number, height: number): string {
  const blocks = Math.ceil(width / 16) * Math.ceil(height / 16)
  if (blocks <= 3600) return 'avc1.42E01F'
  if (blocks <= 8192) return 'avc1.42E028'
  return 'avc1.42E033'
}
