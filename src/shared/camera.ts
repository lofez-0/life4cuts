// 카메라 고르기.
// 노트북에 휴대폰(Windows 휴대폰과 연결), OBS 같은 가상 카메라가 같이 잡히면
// Windows 기본 카메라가 가상 카메라가 되는 경우가 있어서, 자동 모드에서는 실제 카메라를 먼저 고른다.

export interface CameraDevice {
  deviceId: string
  label: string
}

const VIRTUAL_HINTS =
  /가상|virtual|obs|droidcam|camo|iriun|epoccam|manycam|snap camera|xsplit|phone|iphone|galaxy|android/i

export function isVirtualCamera(label: string): boolean {
  return VIRTUAL_HINTS.test(label)
}

/**
 * 시도할 카메라 순서를 정한다.
 * - 관리자가 고른 카메라가 연결되어 있으면 그것만 쓴다.
 * - 아니면 실제 카메라 → 가상 카메라 순서 (같은 종류끼리는 원래 순서 유지).
 */
export function orderCameras(devices: CameraDevice[], preferredLabel: string): CameraDevice[] {
  if (preferredLabel) {
    const chosen = devices.find((d) => d.label === preferredLabel)
    if (chosen) return [chosen]
  }
  const real = devices.filter((d) => !isVirtualCamera(d.label))
  const virtual = devices.filter((d) => isVirtualCamera(d.label))
  return [...real, ...virtual]
}
