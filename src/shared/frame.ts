import { kstDisplayDate } from './time'
import type { FrameDef, FrameFont, FrameQr, FrameSlot, FrameText } from './types'

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

/**
 * frame.json 의 overlay 값: 프레임 폴더 안의 PNG 파일 이름만 받는다.
 * "../" 나 경로가 들어 있으면 버린다 (남이 만든 프레임 묶음이 PC 의 다른 파일을 읽지 못하게).
 */
export function overlayFileName(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined
  const ok = /\.png$/i.test(v) && !/[\\/:]/.test(v) && !v.startsWith('.')
  return ok ? v : undefined
}

const FONTS: readonly FrameFont[] = ['title', 'hand', 'round', 'serif', 'brush']

/** 글자 꾸밈(outline, shadow): 색과 숫자가 모두 맞을 때만 쓴다. 틀리면 꾸밈만 빼고 글자는 그린다 */
function textStyle(o: Record<string, unknown>): Pick<FrameText, 'outline' | 'shadow'> {
  const outline = o.outline as Record<string, unknown> | undefined
  const shadow = o.shadow as Record<string, unknown> | undefined
  return {
    ...(typeof outline?.color === 'string' && isNum(outline.width) && outline.width > 0
      ? { outline: { color: outline.color, width: outline.width } }
      : {}),
    ...(typeof shadow?.color === 'string' && isNum(shadow.dy)
      ? { shadow: { color: shadow.color, dy: shadow.dy } }
      : {})
  }
}

/**
 * frame.json 을 검사해서 FrameDef 로 만든다.
 * 잘못된 프레임 하나 때문에 앱 전체가 멈추지 않도록, 문제가 있으면 이유를 담아 throw 한다.
 */
export function parseFrame(raw: unknown, id: string): FrameDef {
  if (!raw || typeof raw !== 'object') throw new Error('frame.json 이 객체가 아닙니다')
  const r = raw as Record<string, unknown>

  const name = typeof r.name === 'string' && r.name.trim() ? r.name.trim() : id

  const canvas = r.canvas as Record<string, unknown> | undefined
  if (
    !canvas ||
    !isNum(canvas.width) ||
    !isNum(canvas.height) ||
    canvas.width <= 0 ||
    canvas.height <= 0
  ) {
    throw new Error('canvas.width / canvas.height 가 필요합니다')
  }
  const W = canvas.width
  const H = canvas.height

  if (!Array.isArray(r.slots) || r.slots.length === 0) throw new Error('slots 가 비어 있습니다')
  const slots: FrameSlot[] = r.slots.map((s, i) => {
    const o = s as Record<string, unknown>
    if (!isNum(o.x) || !isNum(o.y) || !isNum(o.w) || !isNum(o.h) || !isNum(o.photo)) {
      throw new Error(`slots[${i}] 에 x, y, w, h, photo 가 모두 숫자여야 합니다`)
    }
    if (o.w <= 0 || o.h <= 0 || o.x < 0 || o.y < 0 || o.x + o.w > W || o.y + o.h > H) {
      throw new Error(`slots[${i}] 가 캔버스 밖으로 나갑니다`)
    }
    if (!Number.isInteger(o.photo) || o.photo < 0)
      throw new Error(`slots[${i}].photo 가 올바르지 않습니다`)
    return { x: o.x, y: o.y, w: o.w, h: o.h, photo: o.photo }
  })

  const photoCount = Math.max(...slots.map((s) => s.photo)) + 1
  for (let p = 0; p < photoCount; p++) {
    if (!slots.some((s) => s.photo === p)) throw new Error(`${p}번 사진이 들어갈 칸이 없습니다`)
  }

  const photoAspect = slots[0].w / slots[0].h
  for (const [i, s] of slots.entries()) {
    if (Math.abs(s.w / s.h - photoAspect) > 0.02) {
      throw new Error(
        `slots[${i}] 의 비율이 다른 칸과 다릅니다 (모든 칸의 가로/세로 비율이 같아야 합니다)`
      )
    }
  }

  const texts: FrameText[] = Array.isArray(r.texts)
    ? r.texts.map((t, i) => {
        const o = t as Record<string, unknown>
        if (typeof o.text !== 'string' || !isNum(o.x) || !isNum(o.y) || !isNum(o.size)) {
          throw new Error(`texts[${i}] 에 text, x, y, size 가 필요합니다`)
        }
        return {
          text: o.text,
          x: o.x,
          y: o.y,
          size: o.size,
          color: typeof o.color === 'string' ? o.color : '#000000',
          align: o.align === 'left' || o.align === 'right' ? o.align : 'center',
          font: FONTS.find((f) => f === o.font) ?? 'title',
          ...(o.when === 'qr' ? { when: 'qr' as const } : {}),
          ...(isNum(o.maxWidth) && o.maxWidth > 0 ? { maxWidth: o.maxWidth } : {}),
          ...textStyle(o)
        }
      })
    : []

  const qr: FrameQr[] = Array.isArray(r.qr)
    ? r.qr.map((q, i) => {
        const o = q as Record<string, unknown>
        if (!isNum(o.x) || !isNum(o.y) || !isNum(o.size) || o.size <= 0) {
          throw new Error(`qr[${i}] 에 x, y, size 가 필요합니다`)
        }
        if (o.x < 0 || o.y < 0 || o.x + o.size > W || o.y + o.size > H) {
          throw new Error(`qr[${i}] 가 캔버스 밖으로 나갑니다`)
        }
        return { x: o.x, y: o.y, size: o.size }
      })
    : []

  return {
    id,
    name,
    canvas: { width: W, height: H },
    background: typeof r.background === 'string' ? r.background : '#ffffff',
    photoCount,
    photoAspect,
    slots,
    texts,
    overlay: overlayFileName(r.overlay),
    order: isNum(r.order) ? r.order : 100,
    theme: typeof r.theme === 'string' && r.theme.trim() ? r.theme.trim() : undefined,
    qr
  }
}

/**
 * 지금 테마에서 손님에게 보여줄 프레임만 고른다.
 * 테마 전용 프레임이 하나도 없으면 기본 프레임을 그대로 보여준다 (프레임이 없어 멈추지 않게).
 */
export function framesForTheme<T extends { theme?: string }>(frames: T[], theme: string): T[] {
  const plain = frames.filter((f) => !f.theme || f.theme === 'default')
  if (theme === 'default') return plain
  const themed = frames.filter((f) => f.theme === theme)
  return themed.length > 0 ? themed : plain
}

/**
 * QR 을 size×size 자리에 그릴 때 칸(모듈) 경계 위치.
 *
 * 프레임 디자인은 "33칸 QR + 둘레 흰 여백 2칸"을 기준으로 글자와 정렬을 맞춘다
 * (148px 이면 여백 8px, 검은 부분 132px). 주소가 길어 칸 수가 늘어도
 * 검은 부분은 늘 같은 자리를 채워야 정렬이 유지되므로, 칸 크기를 줄이는 대신
 * 칸 경계를 정수 px 로 반올림한다 (칸 폭이 3·4px 처럼 섞여도 경계는 선명하다).
 *
 * 돌려주는 edges[i] = i 번째 칸이 시작하는 위치 (자리 왼쪽/위 기준), edges[modules] = 끝.
 */
export function qrEdges(modules: number, size: number): { pad: number; edges: number[] } {
  const pad = Math.round((size * 2) / (33 + 4))
  const visible = size - pad * 2
  const edges = Array.from(
    { length: modules + 1 },
    (_, i) => pad + Math.round((i * visible) / modules)
  )
  return { pad, edges }
}

/** 프레임 글자의 {eventName}, {date} 를 바꾼다 */
export function fillTemplate(text: string, vars: { eventName: string; date: Date }): string {
  // 날짜는 한국 날짜로 (PC 시간대 설정과 상관없이)
  return text
    .replaceAll('{eventName}', vars.eventName)
    .replaceAll('{date}', kstDisplayDate(vars.date))
}

/** 글자와 QR·종이 끝 사이에 남길 여백 */
const TEXT_MARGIN = 24

/**
 * 프레임 글자가 쓸 수 있는 최대 폭.
 * 행사 이름이 길어도 종이 밖이나 QR 위로 넘치지 않게 한다.
 * - frame.json 에 maxWidth 가 있으면 그 값
 * - 없으면 정렬 기준점에서 종이 끝까지 (가운데 정렬은 양쪽 중 가까운 끝 기준)
 * - QR 이 같은 줄에 있으면 QR 앞에서 멈춘다
 */
export function textMaxWidth(t: FrameText, canvasWidth: number, qr: FrameQr[]): number {
  const left = t.x - TEXT_MARGIN
  const right = canvasWidth - t.x - TEXT_MARGIN
  let width = t.align === 'left' ? right : t.align === 'right' ? left : 2 * Math.min(left, right)
  const half = t.size / 2
  for (const q of qr) {
    // 글자 줄(가운데 y ± 글자 크기 절반)과 QR 이 세로로 겹치는지
    if (t.y + half < q.y || t.y - half > q.y + q.size) continue
    if (t.align === 'left' && q.x > t.x) width = Math.min(width, q.x - t.x - TEXT_MARGIN)
    if (t.align === 'right' && q.x + q.size < t.x)
      width = Math.min(width, t.x - (q.x + q.size) - TEXT_MARGIN)
    if (t.align === 'center') {
      if (q.x > t.x) width = Math.min(width, 2 * (q.x - t.x - TEXT_MARGIN))
      else if (q.x + q.size < t.x) width = Math.min(width, 2 * (t.x - (q.x + q.size) - TEXT_MARGIN))
    }
  }
  if (t.maxWidth) width = Math.min(width, t.maxWidth)
  return Math.max(t.size, width)
}

/**
 * object-fit: cover 처럼 원본에서 잘라낼 영역을 구한다 (가운데 기준).
 */
export function coverCrop(
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number
): { sx: number; sy: number; sw: number; sh: number } {
  const scale = Math.max(dstW / srcW, dstH / srcH)
  const sw = dstW / scale
  const sh = dstH / scale
  return { sx: (srcW - sw) / 2, sy: (srcH - sh) / 2, sw, sh }
}

/**
 * 카메라 화면에서 사진 칸 비율(aspect = 가로/세로)로 가운데를 잘라낼 부분.
 * 찍는 사진과 프레임 영상용 장면이 같은 부분을 쓰도록 한곳에서 계산한다.
 * out 은 원본 해상도를 최대한 살린 결과 크기.
 */
export function photoCrop(
  videoW: number,
  videoH: number,
  aspect: number
): { sx: number; sy: number; sw: number; sh: number; outW: number; outH: number } {
  const outH = Math.min(videoH, Math.round(videoW / aspect))
  const outW = Math.round(outH * aspect)
  return { ...coverCrop(videoW, videoH, outW, outH), outW, outH }
}
