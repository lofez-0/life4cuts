import { describe, expect, it } from 'vitest'
import {
  OUTPUT_TYPES,
  avcCodecString,
  frameSize,
  pickEvenly,
  pickType,
  timelapsePlan
} from './timelapse'

describe('timelapsePlan', () => {
  it('기본 설정(6장, 5초)이면 약 0.57초마다 장면을 저장해 6초 영상(60장면)', () => {
    expect(timelapsePlan(6, 5)).toEqual({ sampleMs: 570, frames: 60 })
  })
  it('촬영이 짧으면 더 자주, 길면 덜 자주 저장한다', () => {
    expect(timelapsePlan(4, 2).sampleMs).toBeLessThan(timelapsePlan(10, 15).sampleMs)
  })
  it('너무 촘촘하거나 드물지 않게 0.1~2초 사이로', () => {
    expect(timelapsePlan(1, 0).sampleMs).toBe(100)
    expect(timelapsePlan(10, 60).sampleMs).toBe(2000)
  })
})

describe('pickEvenly', () => {
  const items = Array.from({ length: 100 }, (_, i) => ({ i, flash: i % 25 === 24 }))

  it('적으면 그대로', () => {
    expect(pickEvenly(items.slice(0, 10), 60)).toHaveLength(10)
  })
  it('많으면 max 개로 고르게 줄이고 처음과 끝을 남긴다', () => {
    const out = pickEvenly(items, 60)
    expect(out).toHaveLength(60)
    expect(out[0].i).toBe(0)
    expect(out[59].i).toBe(99)
  })
  it('셔터 순간은 반드시 남기고 순서를 지킨다', () => {
    const out = pickEvenly(items, 20, (t) => t.flash)
    expect(out).toHaveLength(20)
    expect(out.filter((t) => t.flash).map((t) => t.i)).toEqual([24, 49, 74, 99])
    expect(out.map((t) => t.i)).toEqual([...out.map((t) => t.i)].sort((a, b) => a - b))
  })
})

describe('frameSize', () => {
  it('1080p 카메라는 960x540', () => {
    expect(frameSize({ width: 1920, height: 1080 })).toEqual({ width: 960, height: 540 })
  })
  it('작은 카메라는 키우지 않고 짝수로 맞춘다', () => {
    expect(frameSize({ width: 641, height: 481 })).toEqual({ width: 642, height: 482 })
  })
})

describe('pickType', () => {
  it('MP4 를 지원하면 MP4', () => {
    expect(pickType(OUTPUT_TYPES, () => true)?.ext).toBe('mp4')
  })
  it('MP4 가 안 되면 WebM, 아무것도 안 되면 null', () => {
    expect(pickType(OUTPUT_TYPES, (m) => m.startsWith('video/webm'))?.ext).toBe('webm')
    expect(pickType(OUTPUT_TYPES, () => false)).toBeNull()
  })
})

describe('avcCodecString', () => {
  it('크기에 맞는 가장 낮은 Baseline 레벨을 고른다', () => {
    expect(avcCodecString(960, 540)).toBe('avc1.42E01F')
    expect(avcCodecString(720, 1080)).toBe('avc1.42E01F')
    expect(avcCodecString(1080, 1620)).toBe('avc1.42E028')
    expect(avcCodecString(1920, 1080)).toBe('avc1.42E028')
    expect(avcCodecString(2160, 3240)).toBe('avc1.42E033')
  })
})
