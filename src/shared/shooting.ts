// 촬영 순서 (카운트다운 → 셔터를 정해진 장수만큼).
// 화면(CaptureView)과 카메라에서 떼어 내서, 카메라가 끊기거나 늦게 돌아오는 경우를 테스트할 수 있게 했다.
//
// - 카메라가 끊기면 다시 연결될 때까지 기다린다. CAMERA_WAIT_MS 가 지나도 안 돌아오면 'camera-lost'
//   (화면이 멈춘 채로 남지 않고, 손님에게 직원을 부르라고 안내할 수 있다).
// - 카운트다운 도중 카메라가 끊겼다가 돌아오면 그 장의 카운트다운을 처음부터 다시 센다
//   (돌아오자마자 셔터가 눌려 손님이 준비할 틈 없이 찍히지 않게).
// - 한 장 찍기가 실패하면 다시 센다. 연달아 MAX_SHOT_FAILURES 번 실패하면 'camera-lost'.
// - 취소(화면을 떠남)되면 바로 멈추고, 취소 뒤에는 사진을 넣지 않는다.

/** 카메라가 돌아오기를 기다리는 최대 시간 */
export const CAMERA_WAIT_MS = 60_000
/** 한 장 찍기가 연달아 몇 번 실패하면 포기할지 */
export const MAX_SHOT_FAILURES = 3
/** 셔터 뒤 다음 카운트다운까지 쉬는 시간 */
export const AFTER_SHOT_MS = 400

export type ShootingResult = 'done' | 'cancelled' | 'camera-lost'

export interface ShootingDeps<T> {
  /** 모두 몇 장 찍을지 */
  total: number
  countdownSec: number
  /** 카운트다운이 몇 초 남았을 때 onClipStart 를 부를지 (프레임 영상 장면 모으기) */
  clipFrom: number
  /** 지금까지 찍은 장수 */
  taken: () => number
  /** 카메라가 지금 쓸 수 있는지 */
  cameraReady: () => boolean
  /** 카메라를 기다린다: 이미 준비됨 / 기다렸다가 준비됨 / 시간 초과 */
  waitCamera: (timeoutMs: number) => Promise<'ready' | 'waited' | 'timeout'>
  capture: () => Promise<T>
  /** 셔터 순간 (플래시, 영상 장면 표시). index = 이번 사진 번호(0부터) */
  onShutter: (index: number) => void
  addShot: (shot: T) => Promise<void>
  /** 카운트다운 숫자 표시 (0 = 숨김) */
  onCountdown: (n: number) => void
  onClipStart: () => void
  sleep: (ms: number) => Promise<void>
  cancelled: () => boolean
  log?: (msg: string, err?: unknown) => void
}

export async function runShooting<T>(d: ShootingDeps<T>): Promise<ShootingResult> {
  let failures = 0
  while (d.taken() < d.total) {
    if ((await d.waitCamera(CAMERA_WAIT_MS)) === 'timeout') return 'camera-lost'
    if (d.cancelled()) return 'cancelled'

    // 카운트다운 (도중에 카메라가 끊기면 이 장을 처음부터 다시)
    let interrupted = false
    for (let s = d.countdownSec; s > 0; s--) {
      d.onCountdown(s)
      if (s === d.clipFrom) d.onClipStart()
      await d.sleep(1000)
      if (d.cancelled()) return 'cancelled'
      if (!d.cameraReady()) {
        interrupted = true
        break
      }
    }
    d.onCountdown(0)
    if (interrupted) continue

    // 셔터 직전에 카메라가 끊겼다가 돌아왔으면 바로 찍지 않고 다시 센다
    const ready = await d.waitCamera(CAMERA_WAIT_MS)
    if (ready === 'timeout') return 'camera-lost'
    if (ready === 'waited') continue
    if (d.cancelled()) return 'cancelled'

    let shot: T
    try {
      shot = await d.capture()
    } catch (err) {
      failures++
      d.log?.(`사진 찍기 실패 (${failures}번째)`, err)
      if (failures >= MAX_SHOT_FAILURES) return 'camera-lost'
      continue
    }
    failures = 0
    if (d.cancelled()) return 'cancelled'
    d.onShutter(d.taken())
    await d.addShot(shot)
    await d.sleep(AFTER_SHOT_MS)
    if (d.cancelled()) return 'cancelled'
  }
  return 'done'
}
