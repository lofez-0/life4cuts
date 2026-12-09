import { describe, expect, it } from 'vitest'
import {
  LIVE_CLIP_FRAMES,
  alignedIndex,
  clipFrameSize,
  clipStartsAt,
  liveSequence,
  liveVideoSize
} from './liveVideo'

describe('프레임 영상', () => {
  it('카운트다운 2초 전부터 모으고, 카운트다운이 짧으면 처음부터 모은다', () => {
    expect(clipStartsAt(5)).toBe(2)
    expect(clipStartsAt(2)).toBe(2)
    expect(clipStartsAt(1)).toBe(1)
    expect(clipStartsAt(0)).toBe(1)
  })

  it('모든 칸이 같은 순간에 끝나도록 끝을 맞춘다', () => {
    const steps = LIVE_CLIP_FRAMES
    // 꽉 찬 칸은 그대로
    expect(alignedIndex(steps, steps, 0)).toBe(0)
    expect(alignedIndex(steps, steps, steps - 1)).toBe(steps - 1)
    // 모자란 칸은 앞을 첫 장면으로 채우고 마지막은 같이 끝난다
    expect(alignedIndex(5, steps, 0)).toBe(0)
    expect(alignedIndex(5, steps, steps - 1)).toBe(4)
    expect(alignedIndex(5, steps, steps - 5)).toBe(0)
    expect(alignedIndex(5, steps, steps - 4)).toBe(1)
    // 장면이 남으면 뒤쪽(셔터에 가까운 쪽)을 쓴다
    expect(alignedIndex(25, steps, 0)).toBe(5)
    expect(alignedIndex(25, steps, steps - 1)).toBe(24)
    // 장면이 없으면 사진
    expect(alignedIndex(0, steps, 3)).toBe(-1)
  })

  it('움직임 → 사진에서 멈춤을 되풀이한다', () => {
    const seq = liveSequence(3, 10, 0.3, 2)
    expect(seq).toEqual([0, 1, 2, 3, 3, 3, 0, 1, 2, 3, 3, 3])
  })

  it('영상 크기는 프레임 비율 그대로 짝수로 줄인다', () => {
    expect(liveVideoSize({ width: 1200, height: 1800 })).toEqual({
      width: 720,
      height: 1080,
      scale: 0.6
    })
    const s = liveVideoSize({ width: 1201, height: 1601 })
    expect(s.width % 2).toBe(0)
    expect(s.height % 2).toBe(0)
    expect(Math.max(s.width, s.height)).toBeLessThanOrEqual(1080)
    expect(liveVideoSize({ width: 600, height: 900 }).scale).toBe(1)
  })

  it('모아 둘 장면은 사진 비율 그대로 작게 만든다', () => {
    expect(clipFrameSize(1.5)).toEqual({ width: 480, height: 320 })
    expect(clipFrameSize(0.75)).toEqual({ width: 360, height: 480 })
  })
})
