// 프레임 영상 ("움직이는 인생네컷"): 완성 사진과 같은 프레임 안에서, 칸마다 그 사진을 찍기
// 직전 몇 초의 모습이 움직이다가 찍힌 사진으로 멈추는 짧은 영상.
//
// 촬영할 때 셔터 직전 LIVE_CLIP_SECONDS 초 동안 카메라 화면을 초당 LIVE_FPS 장씩 작은 JPEG 로
// 모아 두고, 완성 화면에서 완성 사진과 같은 방식(renderFrame)으로 장면마다 프레임을 그려 영상으로 만든다.

/** 셔터 직전 몇 초를 모을지 */
export const LIVE_CLIP_SECONDS = 2
/** 초당 장면 수 */
export const LIVE_FPS = 10
/** 찍힌 사진으로 멈춰 있는 시간(초) */
export const LIVE_HOLD_SECONDS = 1.2
/** 한 영상 안에서 몇 번 되풀이할지 (Drive 미리보기처럼 반복 재생을 안 하는 곳을 위해) */
export const LIVE_LOOPS = 2
/** 영상의 긴 변 (H.264 기본 프로필이 받는 크기 안에서) */
export const LIVE_MAX_SIDE = 1080
/** 모아 둘 장면 한 장의 긴 변 (프레임 칸보다 조금 크면 충분하다) */
export const LIVE_CLIP_MAX_SIDE = 480

/** 칸마다 모으는 장면 수 */
export const LIVE_CLIP_FRAMES = LIVE_CLIP_SECONDS * LIVE_FPS

/** 카운트다운 몇 초가 남았을 때 모으기 시작할지 (카운트다운이 더 짧으면 처음부터) */
export function clipStartsAt(countdownSec: number): number {
  return Math.max(1, Math.min(countdownSec, LIVE_CLIP_SECONDS))
}

/**
 * k 번째 장면(0 ~ steps-1)에서 길이 len 인 장면 묶음의 몇 번째를 보여줄지.
 * 모든 칸이 같은 순간에 끝나도록(= 동시에 사진으로 멈추도록) 끝을 맞춘다.
 * 모자란 칸은 앞부분을 첫 장면으로 채운다. 장면이 없으면 -1 (사진을 그대로 보여준다).
 */
export function alignedIndex(len: number, steps: number, k: number): number {
  if (len <= 0) return -1
  return Math.max(0, Math.min(len - 1, len - steps + k))
}

/**
 * 영상에서 보여줄 장면 순서. 0 ~ steps-1 은 움직이는 장면, steps 는 찍힌 사진.
 * (움직임 → 사진에서 멈춤) 을 loops 번 되풀이한다.
 */
export function liveSequence(
  steps: number,
  fps = LIVE_FPS,
  holdSeconds = LIVE_HOLD_SECONDS,
  loops = LIVE_LOOPS
): number[] {
  const hold = Math.max(1, Math.round(holdSeconds * fps))
  const one = [...Array.from({ length: steps }, (_, k) => k), ...Array(hold).fill(steps)]
  return Array.from({ length: loops }, () => one).flat()
}

/** 영상 크기: 프레임 비율 그대로 긴 변 maxSide 이하, 가로·세로 모두 짝수 */
export function liveVideoSize(
  canvas: { width: number; height: number },
  maxSide = LIVE_MAX_SIDE
): { width: number; height: number; scale: number } {
  const scale = Math.min(1, maxSide / Math.max(canvas.width, canvas.height))
  const even = (n: number): number => Math.max(2, Math.floor(n / 2) * 2)
  return { width: even(canvas.width * scale), height: even(canvas.height * scale), scale }
}

/** 모아 둘 장면 크기: 사진 비율(aspect = 가로/세로) 그대로 긴 변 maxSide 이하 */
export function clipFrameSize(
  aspect: number,
  maxSide = LIVE_CLIP_MAX_SIDE
): { width: number; height: number } {
  return aspect >= 1
    ? { width: maxSide, height: Math.round(maxSide / aspect) }
    : { width: Math.round(maxSide * aspect), height: maxSide }
}
