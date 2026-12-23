import QRCode from 'qrcode'
import { coverCrop, fillTemplate, qrEdges, textMaxWidth } from '@shared/frame'
import type { FrameFont, FramePayload, FrameQr } from '@shared/types'

// 프레임 정의 + 고른 사진 → 한 장의 결과 이미지.
// 1) 배경색 2) 사진(필터 적용, cover 로 잘라 넣기) 3) overlay PNG 4) 글자 5) 사진 받기 QR 순서로 그린다.

export type PhotoSource = ImageBitmap | HTMLImageElement | HTMLCanvasElement

export interface ComposeOptions {
  frame: FramePayload
  /** 고른 순서대로. 없는 칸은 회색으로 비워 둔다 (미리보기용) */
  photos: (PhotoSource | null | undefined)[]
  filterCss: string
  eventName: string
  date?: Date
  /** 1 = 실제 인쇄 크기 */
  scale?: number
  /**
   * 사진 받기 QR 주소.
   * - 문자열: 프레임의 qr 자리에 QR 을 인쇄한다
   * - null: QR 없음 (업로드를 안 쓰거나 주소를 못 만든 경우) → "QR로 사진 받기" 같은 글자도 뺀다
   * - 생략: 미리보기 → 회색 자리표시
   */
  qrUrl?: string | null
}

/**
 * QR 을 그린다. 인쇄물에서 작아도 잘 찍히도록 오류 복원 L단계(칸 수 최소)로 만들고,
 * 칸 경계를 정수 px 에 맞춰 흐려지지 않게 한다. 검은 부분은 주소 길이와 상관없이
 * 늘 같은 자리를 채워서 프레임 글자와의 정렬이 유지된다 (qrEdges).
 */
function drawQr(ctx: CanvasRenderingContext2D, url: string, spot: FrameQr): void {
  const qr = QRCode.create(url, { errorCorrectionLevel: 'L' })
  const n = qr.modules.size
  const { edges } = qrEdges(n, spot.size)
  ctx.save()
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(spot.x, spot.y, spot.size, spot.size)
  ctx.fillStyle = '#111111'
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (qr.modules.get(r, c)) {
        ctx.fillRect(
          spot.x + edges[c],
          spot.y + edges[r],
          edges[c + 1] - edges[c],
          edges[r + 1] - edges[r]
        )
      }
    }
  }
  ctx.restore()
}

/** 미리보기용 QR 자리표시 */
function drawQrPlaceholder(ctx: CanvasRenderingContext2D, spot: FrameQr): void {
  const { pad } = qrEdges(33, spot.size) // 실제 QR 의 검은 부분과 같은 자리
  const s = spot.size - pad * 2
  ctx.save()
  ctx.fillStyle = '#e5e5e5'
  ctx.fillRect(spot.x + pad, spot.y + pad, s, s)
  ctx.fillStyle = '#a3a3a3'
  ctx.font = `800 ${Math.round(s * 0.3)}px NanumSquareRound`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('QR', spot.x + spot.size / 2, spot.y + spot.size / 2)
  ctx.restore()
}

const overlayCache = new Map<string, Promise<HTMLImageElement>>()

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('이미지를 불러오지 못했습니다'))
    img.src = src
  })
}

function overlayFor(frame: FramePayload): Promise<HTMLImageElement> | null {
  if (!frame.overlayDataUrl) return null
  const key = `${frame.id}:${frame.overlayDataUrl.length}`
  let p = overlayCache.get(key)
  if (!p) {
    p = loadImage(frame.overlayDataUrl)
    overlayCache.set(key, p)
    p.catch(() => overlayCache.delete(key))
  }
  return p
}

/** 행사 이름에 글꼴에 없는 글자가 있으면 그 글자만 나눔스퀘어라운드로 그린다 */
const fontCss: Record<FrameFont, (size: number) => string> = {
  title: (s) => `800 ${s}px NanumSquareRound`,
  hand: (s) => `${s}px Memoment, NanumSquareRound`,
  round: (s) => `${s}px BagelFatOne, NanumSquareRound`,
  serif: (s) => `${s}px SongMyung, NanumSquareRound`,
  brush: (s) => `${s}px YeonSung, NanumSquareRound`
}

export async function ensureFonts(): Promise<void> {
  await Promise.allSettled([
    document.fonts.load('800 40px NanumSquareRound'),
    document.fonts.load('700 40px NanumSquareRound'),
    document.fonts.load('400 40px NanumSquareRound'),
    document.fonts.load('40px Memoment'),
    document.fonts.load('40px BagelFatOne'),
    document.fonts.load('40px SongMyung'),
    document.fonts.load('40px YeonSung')
  ])
}

const sizeOf = (p: PhotoSource): { w: number; h: number } =>
  p instanceof HTMLImageElement
    ? { w: p.naturalWidth, h: p.naturalHeight }
    : { w: p.width, h: p.height }

/** target 캔버스에 그린다. 크기는 frame.canvas * scale 로 맞춰진다 */
export async function renderFrame(target: HTMLCanvasElement, opts: ComposeOptions): Promise<void> {
  const { frame, photos, filterCss, eventName } = opts
  const scale = opts.scale ?? 1
  const overlay = await overlayFor(frame)?.catch(() => null)

  // 그리는 도중 화면에 반쯤 그려진 모습이 보이지 않게 따로 그린 뒤 한 번에 옮긴다
  const work = document.createElement('canvas')
  work.width = Math.round(frame.canvas.width * scale)
  work.height = Math.round(frame.canvas.height * scale)
  const ctx = work.getContext('2d')!
  ctx.scale(scale, scale)
  ctx.imageSmoothingQuality = 'high'

  ctx.fillStyle = frame.background
  ctx.fillRect(0, 0, frame.canvas.width, frame.canvas.height)

  for (const slot of frame.slots) {
    const photo = photos[slot.photo]
    if (!photo) {
      ctx.fillStyle = '#d4d4d4'
      ctx.fillRect(slot.x, slot.y, slot.w, slot.h)
      ctx.fillStyle = '#a3a3a3'
      ctx.font = `800 ${Math.round(slot.h * 0.25)}px NanumSquareRound`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(String(slot.photo + 1), slot.x + slot.w / 2, slot.y + slot.h / 2)
      continue
    }
    const { w, h } = sizeOf(photo)
    const c = coverCrop(w, h, slot.w, slot.h)
    ctx.save()
    ctx.filter = filterCss || 'none'
    ctx.drawImage(photo, c.sx, c.sy, c.sw, c.sh, slot.x, slot.y, slot.w, slot.h)
    ctx.restore()
  }

  if (overlay) ctx.drawImage(overlay, 0, 0, frame.canvas.width, frame.canvas.height)

  const date = opts.date ?? new Date()
  const hasQr = frame.qr.length > 0 && opts.qrUrl !== null
  for (const t of frame.texts) {
    if (t.when === 'qr' && !hasQr) continue
    ctx.textAlign = t.align
    ctx.textBaseline = 'middle'
    const font = fontCss[t.font]
    const text = fillTemplate(t.text, { eventName, date })
    // 행사 이름이 길면 종이 밖이나 QR 위로 넘치지 않게 글자를 줄인다 (최대 45%까지, 그래도 길면 좁힌다)
    const maxWidth = textMaxWidth(t, frame.canvas.width, hasQr ? frame.qr : [])
    let size = t.size
    ctx.font = font(size)
    while (size > t.size * 0.45 && ctx.measureText(text).width > maxWidth) {
      size -= 1
      ctx.font = font(size)
    }
    // 줄어든 글자에는 테두리와 두께도 같은 비율로
    const k = size / t.size
    const dy = t.shadow ? t.shadow.dy * k : 0
    if (t.outline) {
      ctx.strokeStyle = t.outline.color
      ctx.lineWidth = t.outline.width * k * 2
      ctx.lineJoin = 'round'
      ctx.strokeText(text, t.x, t.y, maxWidth)
      if (dy) ctx.strokeText(text, t.x, t.y + dy, maxWidth)
    }
    if (t.shadow) {
      ctx.fillStyle = t.shadow.color
      ctx.fillText(text, t.x, t.y + dy, maxWidth)
    }
    ctx.fillStyle = t.color
    ctx.fillText(text, t.x, t.y, maxWidth)
  }

  if (hasQr) {
    ctx.imageSmoothingEnabled = false
    for (const spot of frame.qr) {
      if (opts.qrUrl) drawQr(ctx, opts.qrUrl, spot)
      else drawQrPlaceholder(ctx, spot)
    }
  }

  target.width = work.width
  target.height = work.height
  target.getContext('2d')!.drawImage(work, 0, 0)
}

export function canvasToBlob(canvas: HTMLCanvasElement, quality = 0.95): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('이미지 변환 실패'))),
      'image/jpeg',
      quality
    )
  )
}
