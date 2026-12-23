import { readdirSync, readFileSync } from 'fs'
import { join } from 'path'
import { describe, expect, it } from 'vitest'
import {
  coverCrop,
  fillTemplate,
  framesForTheme,
  overlayFileName,
  parseFrame,
  photoCrop,
  qrEdges,
  textMaxWidth
} from './frame'

const resources = join(__dirname, '../../resources')

describe.each(['frames', 'frames-old'])('기본 프레임 (%s)', (dir) => {
  const framesDir = join(resources, dir)
  const ids = readdirSync(framesDir)

  it('세 개 이상 있다', () => {
    expect(ids.length).toBeGreaterThanOrEqual(3)
  })

  for (const id of ids) {
    it(`${id} 가 올바르고 4x6(1200x1800) 이다`, () => {
      const f = parseFrame(JSON.parse(readFileSync(join(framesDir, id, 'frame.json'), 'utf8')), id)
      expect(f.canvas).toEqual({ width: 1200, height: 1800 })
      expect(f.photoCount).toBeGreaterThanOrEqual(2)
      // 테두리 없는 인쇄는 가장자리가 조금 잘리므로 사진은 가장자리에서 30px 이상 떨어져야 한다
      for (const s of f.slots) {
        expect(s.x).toBeGreaterThanOrEqual(30)
        expect(s.y).toBeGreaterThanOrEqual(30)
        expect(s.x + s.w).toBeLessThanOrEqual(1200 - 30)
        expect(s.y + s.h).toBeLessThanOrEqual(1800 - 30)
      }
      // QR 은 사진과 겹치지 않아야 한다
      for (const q of f.qr) {
        for (const s of f.slots) {
          const overlap =
            q.x < s.x + s.w && q.x + q.size > s.x && q.y < s.y + s.h && q.y + q.size > s.y
          expect(overlap).toBe(false)
        }
      }
    })
  }
})

it('새 디자인과 예전 디자인의 프레임 id 가 같다', () => {
  const ids = (dir: string): string[] => readdirSync(join(resources, dir)).sort()
  expect(ids('frames-old')).toEqual(ids('frames'))
})

describe('parseFrame', () => {
  const base = {
    canvas: { width: 100, height: 100 },
    slots: [
      { x: 0, y: 0, w: 30, h: 20, photo: 0 },
      { x: 0, y: 50, w: 30, h: 20, photo: 1 }
    ]
  }

  it('사진 수와 비율을 계산한다', () => {
    const f = parseFrame(base, 'x')
    expect(f.photoCount).toBe(2)
    expect(f.photoAspect).toBeCloseTo(1.5)
    expect(f.name).toBe('x')
    expect(f.background).toBe('#ffffff')
  })

  it('같은 사진을 여러 칸에 넣을 수 있다 (스트립 2줄)', () => {
    const f = parseFrame(
      { ...base, slots: [...base.slots, { x: 50, y: 0, w: 30, h: 20, photo: 0 }] },
      'x'
    )
    expect(f.photoCount).toBe(2)
    expect(f.slots).toHaveLength(3)
  })

  it('캔버스 밖으로 나가는 칸은 거부한다', () => {
    expect(() =>
      parseFrame({ ...base, slots: [{ x: 90, y: 0, w: 30, h: 20, photo: 0 }] }, 'x')
    ).toThrow(/캔버스 밖/)
  })

  it('비어 있는 사진 번호는 거부한다', () => {
    expect(() =>
      parseFrame({ ...base, slots: [{ x: 0, y: 0, w: 30, h: 20, photo: 1 }] }, 'x')
    ).toThrow(/0번 사진/)
  })

  it('비율이 다른 칸은 거부한다', () => {
    expect(() =>
      parseFrame(
        {
          ...base,
          slots: [base.slots[0], { x: 0, y: 50, w: 20, h: 30, photo: 1 }]
        },
        'x'
      )
    ).toThrow(/비율/)
  })

  it('canvas 가 없으면 거부한다', () => {
    expect(() => parseFrame({ slots: base.slots }, 'x')).toThrow(/canvas/)
  })
})

describe('fillTemplate', () => {
  it('행사 이름과 날짜를 채운다', () => {
    expect(
      fillTemplate('{eventName} · {date}', { eventName: '축제', date: new Date(2026, 9, 3) })
    ).toBe('축제 · 2026.10.03')
  })
})

describe('coverCrop', () => {
  it('16:9 영상에서 3:2 를 가운데로 자른다', () => {
    const c = coverCrop(1920, 1080, 1620, 1080)
    expect(c.sw).toBeCloseTo(1620)
    expect(c.sh).toBeCloseTo(1080)
    expect(c.sx).toBeCloseTo(150)
    expect(c.sy).toBeCloseTo(0)
  })

  it('16:9 영상에서 2:3 세로를 가운데로 자른다', () => {
    const c = coverCrop(1920, 1080, 520, 780)
    expect(c.sw / c.sh).toBeCloseTo(520 / 780)
    expect(c.sh).toBeCloseTo(1080)
    expect(c.sx).toBeCloseTo((1920 - 720) / 2)
  })
})

describe('framesForTheme', () => {
  const frames = [{ id: 'a' }, { id: 'b', theme: 'default' }, { id: 'x', theme: 'christmas' }]

  it('기본 테마에서는 테마 전용 프레임을 숨긴다', () => {
    expect(framesForTheme(frames, 'default').map((f) => f.id)).toEqual(['a', 'b'])
  })

  it('크리스마스 테마에서는 크리스마스 프레임만 보인다', () => {
    expect(framesForTheme(frames, 'christmas').map((f) => f.id)).toEqual(['x'])
  })

  it('테마 전용 프레임이 없으면 기본 프레임을 보여준다', () => {
    expect(framesForTheme(frames, 'halloween').map((f) => f.id)).toEqual(['a', 'b'])
  })
})

describe('parseFrame qr', () => {
  const base = {
    canvas: { width: 1200, height: 1800 },
    slots: [{ x: 40, y: 40, w: 520, h: 346, photo: 0 }]
  }
  it('qr 자리와 when:qr 글자를 읽는다', () => {
    const f = parseFrame(
      {
        ...base,
        qr: [{ x: 1000, y: 1553, size: 148 }],
        texts: [{ text: 'QR', x: 1, y: 1, size: 10, when: 'qr' }]
      },
      't'
    )
    expect(f.qr).toEqual([{ x: 1000, y: 1553, size: 148 }])
    expect(f.texts[0].when).toBe('qr')
  })
  it('글꼴과 글자 꾸밈을 읽고, 잘못된 값은 기본으로 되돌린다', () => {
    const text = { text: '{eventName}', x: 1, y: 1, size: 10 }
    const f = parseFrame(
      {
        ...base,
        texts: [
          {
            ...text,
            font: 'round',
            outline: { color: '#fff', width: 8 },
            shadow: { color: '#000', dy: 5 }
          },
          { ...text, font: '없는 글꼴', outline: { color: '#fff' }, shadow: 'x' }
        ]
      },
      't'
    )
    expect(f.texts[0]).toMatchObject({
      font: 'round',
      outline: { color: '#fff', width: 8 },
      shadow: { color: '#000', dy: 5 }
    })
    expect(f.texts[1].font).toBe('title')
    expect(f.texts[1].outline).toBeUndefined()
    expect(f.texts[1].shadow).toBeUndefined()
  })
  it('qr 이 없으면 빈 배열', () => {
    expect(parseFrame(base, 't').qr).toEqual([])
  })
  it('캔버스 밖 qr 은 거부', () => {
    expect(() => parseFrame({ ...base, qr: [{ x: 1100, y: 0, size: 148 }] }, 't')).toThrow()
  })
})

describe('qrEdges', () => {
  it('33칸 QR 을 148px 에 넣으면 여백 8px, 한 칸 정확히 4px', () => {
    const { pad, edges } = qrEdges(33, 148)
    expect(pad).toBe(8)
    expect(edges[0]).toBe(8)
    expect(edges[33]).toBe(140)
    expect(new Set(edges.slice(1).map((e, i) => e - edges[i]))).toEqual(new Set([4]))
  })
  it('주소가 길어 칸이 늘어도 검은 부분은 같은 자리(8~140px)를 채운다', () => {
    const { edges } = qrEdges(37, 148)
    expect(edges[0]).toBe(8)
    expect(edges[37]).toBe(140)
    // 칸 폭은 3 또는 4px, 경계는 모두 정수
    const widths = edges.slice(1).map((e, i) => e - edges[i])
    expect(widths.every((w) => w === 3 || w === 4)).toBe(true)
    expect(edges.every(Number.isInteger)).toBe(true)
  })
})

describe('photoCrop', () => {
  it('1920x1080 카메라에서 3:2 사진은 세로를 다 쓰고 좌우를 자른다', () => {
    const c = photoCrop(1920, 1080, 1.5)
    expect(c.outW).toBe(1620)
    expect(c.outH).toBe(1080)
    expect(c.sx).toBeCloseTo(150)
    expect(c.sy).toBeCloseTo(0)
  })

  it('세로 사진(3:4)은 가운데를 세로로 자른다', () => {
    const c = photoCrop(1920, 1080, 0.75)
    expect(c.outW).toBe(810)
    expect(c.outH).toBe(1080)
    expect(c.sw).toBeCloseTo(810)
  })
})

describe('textMaxWidth', () => {
  const base = { text: 'x', y: 1700, size: 40, color: '#000', font: 'title' as const }

  it('정렬 기준점에서 종이 끝까지 (가운데는 가까운 쪽 기준)', () => {
    expect(textMaxWidth({ ...base, x: 40, align: 'left' }, 1200, [])).toBe(1200 - 40 - 24)
    expect(textMaxWidth({ ...base, x: 1160, align: 'right' }, 1200, [])).toBe(1160 - 24)
    // 스트립 반쪽(가운데 300) → 양쪽 276 씩
    expect(textMaxWidth({ ...base, x: 300, align: 'center' }, 1200, [])).toBe(2 * 276)
  })

  it('같은 줄의 QR 앞에서 멈춘다', () => {
    const qr = [{ x: 420, y: 1680, size: 148 }]
    expect(textMaxWidth({ ...base, x: 40, align: 'left' }, 600, qr)).toBe(420 - 40 - 24)
    // 다른 줄이면 상관없다
    expect(textMaxWidth({ ...base, x: 40, y: 1000, align: 'left' }, 600, qr)).toBe(600 - 40 - 24)
  })

  it('frame.json 의 maxWidth 가 더 좁으면 그 값', () => {
    expect(textMaxWidth({ ...base, x: 40, align: 'left', maxWidth: 300 }, 1200, [])).toBe(300)
  })
})

describe('overlayFileName', () => {
  it('프레임 폴더 안의 PNG 파일 이름만 받는다', () => {
    expect(overlayFileName('overlay.png')).toBe('overlay.png')
    expect(overlayFileName('크리스마스 장식.PNG')).toBe('크리스마스 장식.PNG')
  })

  it('경로, 폴더 밖, PNG 가 아닌 파일은 버린다', () => {
    for (const bad of [
      '../../secret.png',
      '..\\x.png',
      'sub/overlay.png',
      'sub\\overlay.png',
      'C:\\Windows\\a.png',
      'C:a.png',
      '.hidden.png',
      'overlay.jpg',
      '',
      42,
      null
    ]) {
      expect(overlayFileName(bad)).toBeUndefined()
    }
  })
})
