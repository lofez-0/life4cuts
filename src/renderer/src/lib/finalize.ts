import QRCode from 'qrcode'
import type { FramePayload } from '@shared/types'
import { canvasToBlob, renderFrame } from '@renderer/lib/compositor'
import { logError } from '@renderer/lib/log'

// 완성 처리: 완성 사진 합성 → 메인 프로세스에 마무리(저장·인쇄·업로드 예약) → 화면용 QR.
// 화면(DoneView)과 세션 store 에서 떼어 냈다: 시작할 때 필요한 값을 모두 받아 두므로
// 중간에 화면이 닫히거나 세션이 비워져도 손님의 인쇄·업로드는 끝까지 진행된다.
// (결과를 화면에 쓸지는 호출한 쪽이 정한다)

export interface FinalizeInput {
  sessionId: string
  frame: FramePayload
  /** 고른 사진의 원본 JPEG (고른 순서대로). 세션이 비워져도 쓸 수 있게 Blob 으로 받는다 */
  photoBlobs: Blob[]
  filterId: string
  filterCss: string
  eventName: string
  copies: number
  selected: number[]
  /** 원본 저장이 끝나면 풀린다 (업로드 목록에 원본이 빠지지 않게 마무리 전에 기다린다) */
  originalsSaved: Promise<void>
}

export interface FinalizeOutput {
  finalBlob: Blob
  /** 화면에 보여줄 QR 이미지 (업로드를 안 쓰면 null) */
  qrDataUrl: string | null
}

export async function finalizeShots(input: FinalizeInput): Promise<FinalizeOutput> {
  // QR 을 사진에 인쇄하려면 합성 전에 주소가 있어야 한다 (네트워크 없이 바로 나온다)
  let qrUrl: string | null = null
  try {
    qrUrl = (await window.kiosk.reserveDownload(input.sessionId)).url
  } catch (err) {
    logError('QR 주소 준비 실패 (QR 없이 진행)', err)
  }

  const photos = await Promise.all(input.photoBlobs.map((b) => createImageBitmap(b)))
  const canvas = document.createElement('canvas')
  try {
    await renderFrame(canvas, {
      frame: input.frame,
      photos,
      filterCss: input.filterCss,
      eventName: input.eventName,
      qrUrl
    })
  } finally {
    photos.forEach((p) => p.close())
  }
  const finalBlob = await canvasToBlob(canvas, 0.95)

  await input.originalsSaved
  const res = await window.kiosk.finalizeSession({
    id: input.sessionId,
    frameId: input.frame.id,
    filterId: input.filterId,
    copies: input.copies,
    selected: input.selected,
    finalJpeg: await finalBlob.arrayBuffer()
  })

  const qrDataUrl = res.downloadUrl
    ? await QRCode.toDataURL(res.downloadUrl, { margin: 1, width: 480, errorCorrectionLevel: 'M' })
    : null
  return { finalBlob, qrDataUrl }
}
