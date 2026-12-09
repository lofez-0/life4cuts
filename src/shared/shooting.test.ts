import { describe, expect, it } from 'vitest'
import { CAMERA_WAIT_MS, MAX_SHOT_FAILURES, runShooting, type ShootingDeps } from './shooting'

/** 가짜 카메라·시계로 촬영 순서를 돌려 본다 */
function setup(over: Partial<ShootingDeps<number>> = {}): {
  deps: ShootingDeps<number>
  shots: number[]
  events: string[]
} {
  const shots: number[] = []
  const events: string[] = []
  let n = 0
  const deps: ShootingDeps<number> = {
    total: 3,
    countdownSec: 3,
    clipFrom: 2,
    taken: () => shots.length,
    cameraReady: () => true,
    waitCamera: async () => 'ready',
    capture: async () => ++n,
    onShutter: (i) => events.push(`shutter ${i}`),
    addShot: async (s) => {
      shots.push(s)
    },
    onCountdown: (c) => events.push(`count ${c}`),
    onClipStart: () => events.push('clip'),
    sleep: async () => {},
    cancelled: () => false,
    ...over
  }
  return { deps, shots, events }
}

describe('runShooting', () => {
  it('정해진 장수만큼 카운트다운 후 찍는다', async () => {
    const { deps, shots, events } = setup()
    expect(await runShooting(deps)).toBe('done')
    expect(shots).toEqual([1, 2, 3])
    expect(events.slice(0, 6)).toEqual([
      'count 3',
      'count 2',
      'clip',
      'count 1',
      'count 0',
      'shutter 0'
    ])
  })

  it('카메라가 시간 안에 안 돌아오면 멈추지 않고 camera-lost', async () => {
    const waits: number[] = []
    const { deps, shots } = setup({
      waitCamera: async (ms) => {
        waits.push(ms)
        return 'timeout'
      }
    })
    expect(await runShooting(deps)).toBe('camera-lost')
    expect(shots).toEqual([])
    expect(waits[0]).toBe(CAMERA_WAIT_MS)
  })

  it('카운트다운 도중 카메라가 끊기면 그 장의 카운트다운을 처음부터 다시 센다', async () => {
    let tick = 0
    const { deps, shots, events } = setup({
      total: 1,
      // 두 번째 숫자에서 끊김
      cameraReady: () => ++tick !== 2
    })
    expect(await runShooting(deps)).toBe('done')
    expect(shots).toHaveLength(1)
    // 3, 2 에서 끊김 → 다시 3, 2, 1 → 셔터
    expect(events.filter((e) => e.startsWith('count') && e !== 'count 0')).toEqual([
      'count 3',
      'count 2',
      'count 3',
      'count 2',
      'count 1'
    ])
  })

  it('셔터 직전에 카메라를 기다렸다면 바로 찍지 않고 다시 센다', async () => {
    let calls = 0
    const { deps, events } = setup({
      total: 1,
      waitCamera: async () => (++calls === 2 ? 'waited' : 'ready')
    })
    expect(await runShooting(deps)).toBe('done')
    expect(events.filter((e) => e === 'count 3')).toHaveLength(2)
  })

  it('한 장 찍기가 실패하면 다시 시도하고, 연달아 실패하면 camera-lost', async () => {
    let tries = 0
    const once = setup({
      total: 1,
      capture: async () => {
        if (++tries === 1) throw new Error('캡처 실패')
        return 7
      }
    })
    expect(await runShooting(once.deps)).toBe('done')
    expect(once.shots).toEqual([7])

    let fails = 0
    const always = setup({
      capture: async () => {
        fails++
        throw new Error('캡처 실패')
      }
    })
    expect(await runShooting(always.deps)).toBe('camera-lost')
    expect(fails).toBe(MAX_SHOT_FAILURES)
  })

  it('취소되면 찍은 사진을 넣지 않고 멈춘다', async () => {
    let cancel = false
    const { deps, shots } = setup({
      capture: async () => {
        cancel = true
        return 1
      },
      cancelled: () => cancel
    })
    expect(await runShooting(deps)).toBe('cancelled')
    expect(shots).toEqual([])
  })
})
