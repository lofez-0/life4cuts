<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import type { FramePayload } from '@shared/types'
import { renderFrame, type PhotoSource } from '@renderer/lib/compositor'
import { useAppStore } from '@renderer/stores/app'
import { logError } from '@renderer/lib/log'

const props = defineProps<{
  frame: FramePayload
  photos?: (PhotoSource | null | undefined)[]
  filterCss?: string
  /** 화면에 보일 높이(px) */
  height: number
}>()

const app = useAppStore()
const canvas = ref<HTMLCanvasElement | null>(null)
let seq = 0

async function draw(): Promise<void> {
  if (!canvas.value) return
  const mine = ++seq
  // 화면 표시 크기의 2배 해상도로 그려서 선명하게 보이게 한다
  const scale = Math.min(1, (props.height * 2) / props.frame.canvas.height)
  const off = document.createElement('canvas')
  try {
    await renderFrame(off, {
      frame: props.frame,
      photos: props.photos ?? [],
      filterCss: props.filterCss ?? 'none',
      eventName: app.config?.eventName ?? '',
      scale,
      // 업로드를 안 쓰면 인쇄물에 QR 과 "QR로 사진 받기" 가 빠지므로 미리보기에서도 뺀다
      qrUrl: app.config?.upload.enabled ? undefined : null
    })
  } catch (err) {
    logError('미리보기 그리기 실패', err)
    return
  }
  // 그리는 사이에 더 최신 요청이 왔으면 버린다
  if (mine !== seq || !canvas.value) return
  canvas.value.width = off.width
  canvas.value.height = off.height
  canvas.value.getContext('2d')!.drawImage(off, 0, 0)
}

onMounted(draw)
watch(() => [props.frame, props.photos, props.filterCss, props.height], draw)
</script>

<template>
  <canvas
    ref="canvas"
    class="block rounded-sm shadow-[0_8px_30px_rgba(0,0,0,0.12)]"
    :style="{
      height: `${height}px`,
      width: `${(height * frame.canvas.width) / frame.canvas.height}px`
    }"
  />
</template>
