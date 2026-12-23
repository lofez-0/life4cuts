import { defineStore } from 'pinia'
import { computed, ref, shallowRef } from 'vue'
import type { AppConfig, FramePayload } from '@shared/types'
import { framesForTheme } from '@shared/frame'
import { ensureFonts } from '@renderer/lib/compositor'
import { logError } from '@renderer/lib/log'

/** 설정과 프레임 목록 (앱 전체에서 한 번 불러와 공유) */
export const useAppStore = defineStore('app', () => {
  const config = ref<AppConfig | null>(null)
  /** 불러온 모든 프레임 (모든 테마) */
  const allFrames = shallowRef<FramePayload[]>([])
  const theme = computed(() => config.value?.theme ?? 'default')
  /** 지금 테마에서 손님에게 보여줄 프레임 */
  const frames = computed(() => framesForTheme(allFrames.value, theme.value))
  const ready = ref(false)

  async function load(): Promise<void> {
    const [c, f] = await Promise.all([window.kiosk.getConfig(), window.kiosk.listFrames()])
    config.value = c
    allFrames.value = f
    await ensureFonts()
    ready.value = true
    if (f.length === 0) logError('사용할 수 있는 프레임이 없습니다')
  }

  async function saveConfig(next: AppConfig): Promise<void> {
    const before = config.value?.frameDesign
    const saved = await window.kiosk.saveConfig(JSON.parse(JSON.stringify(next)))
    config.value = saved
    // 프레임 디자인을 바꿨으면 앱을 다시 켜지 않아도 바로 바뀌게 다시 불러온다
    if (saved.frameDesign !== before) await reloadFrames()
  }

  async function reloadFrames(): Promise<void> {
    allFrames.value = await window.kiosk.listFrames()
  }

  function frameById(id: string | null): FramePayload | undefined {
    return allFrames.value.find((f) => f.id === id)
  }

  return { config, theme, allFrames, frames, ready, load, saveConfig, reloadFrames, frameById }
})
