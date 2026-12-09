import { describe, expect, it } from 'vitest'
import { isVirtualCamera, orderCameras } from './camera'

// 실제 노트북에서 잡힌 목록
const devices = [
  { deviceId: 'phone', label: 'Galaxy S23 (Windows 가상 카메라)' },
  { deviceId: 'builtin', label: '1080p FHD Camera (2b7e:c556)' },
  { deviceId: 'obs', label: 'OBS Virtual Camera' }
]

describe('isVirtualCamera', () => {
  it('휴대폰과 OBS 는 가상 카메라로 본다', () => {
    expect(isVirtualCamera('Galaxy S23 (Windows 가상 카메라)')).toBe(true)
    expect(isVirtualCamera('OBS Virtual Camera')).toBe(true)
    expect(isVirtualCamera('DroidCam Source 3')).toBe(true)
  })

  it('내장/USB 카메라는 실제 카메라로 본다', () => {
    expect(isVirtualCamera('1080p FHD Camera (2b7e:c556)')).toBe(false)
    expect(isVirtualCamera('Logitech C920 HD Pro Webcam')).toBe(false)
    expect(isVirtualCamera('Integrated Camera')).toBe(false)
  })
})

describe('orderCameras', () => {
  it('자동 모드에서는 실제 카메라를 먼저 시도한다', () => {
    expect(orderCameras(devices, '').map((d) => d.deviceId)).toEqual(['builtin', 'phone', 'obs'])
  })

  it('관리자가 고른 카메라가 있으면 그것만 쓴다', () => {
    expect(orderCameras(devices, 'OBS Virtual Camera').map((d) => d.deviceId)).toEqual(['obs'])
  })

  it('고른 카메라가 빠져 있으면 자동 순서로 돌아간다', () => {
    expect(orderCameras(devices, 'Logitech C920').map((d) => d.deviceId)).toEqual([
      'builtin',
      'phone',
      'obs'
    ])
  })
})
