import { defineStore } from 'pinia'
import { computed, markRaw, ref, shallowRef } from 'vue'
import { useAppStore } from './app'
import { logError } from '@renderer/lib/log'
import type { TimelapseFrame } from '@renderer/lib/timelapse'

export interface Shot {
  blob: Blob
  url: string
  bitmap: ImageBitmap
}

/**
 * 손님 한 명의 진행 상태. 사진은 메모리(Blob)에 두고, 디스크 저장은 메인 프로세스가 한다.
 * 처음 화면으로 돌아가면 reset() 으로 깨끗이 비운다.
 */
export const useSessionStore = defineStore('session', () => {
  const app = useAppStore()

  const id = ref<string | null>(null)
  const frameId = ref<string | null>(null)
  const copies = ref(1)
  const shots = shallowRef<Shot[]>([])
  const selected = ref<number[]>([])
  const filterId = ref('original')
  /** 촬영하는 동안 모은 장면 (촬영 영상용, 없으면 null) */
  const timelapse = shallowRef<TimelapseFrame[] | null>(null)
  /** 사진 번호별 셔터 직전 장면 (프레임 영상용, 없으면 null) */
  const liveClips = shallowRef<Map<number, Blob[]> | null>(null)
  /** 촬영·합성처럼 손님이 기다리는 중이면 true (자동으로 처음 화면 가기 멈춤) */
  const busy = ref(false)
  let pendingSaves: Promise<void>[] = []

  const frame = computed(() => app.frameById(frameId.value))
  const selectedShots = computed(() => selected.value.map((i) => shots.value[i]).filter(Boolean))

  function reset(): void {
    for (const s of shots.value) {
      URL.revokeObjectURL(s.url)
      s.bitmap.close()
    }
    id.value = null
    frameId.value = null
    copies.value = app.config?.print.defaultCopies ?? 1
    shots.value = []
    selected.value = []
    filterId.value = 'original'
    timelapse.value = null
    liveClips.value = null
    busy.value = false
    pendingSaves = []
  }

  async function begin(): Promise<void> {
    const r = await window.kiosk.startSession()
    id.value = r.id
  }

  async function addShot(blob: Blob): Promise<void> {
    const bitmap = await createImageBitmap(blob)
    const index = shots.value.length
    shots.value = [...shots.value, markRaw({ blob, url: URL.createObjectURL(blob), bitmap })]

    // 찍자마자 디스크에 저장 (실패해도 촬영은 계속)
    const sid = id.value
    if (sid) {
      pendingSaves.push(
        blob
          .arrayBuffer()
          .then((buf) => window.kiosk.saveOriginal(sid, index, buf))
          .catch((err) => logError(`원본 ${index + 1} 저장 실패`, err))
      )
    }
  }

  async function flushSaves(): Promise<void> {
    await Promise.allSettled(pendingSaves)
  }

  return {
    id,
    frameId,
    copies,
    shots,
    selected,
    filterId,
    timelapse,
    liveClips,
    busy,
    frame,
    selectedShots,
    reset,
    begin,
    addShot,
    flushSaves
  }
})
