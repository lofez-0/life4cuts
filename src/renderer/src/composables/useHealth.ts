import { onBeforeUnmount, onMounted, ref } from 'vue'
import type { HealthItem } from '@shared/types'

/** 직원용 상태 경고를 주기적으로 받아 온다 (화면이 떠 있는 동안만) */
export function useHealth(intervalMs = 15_000): { items: ReturnType<typeof ref<HealthItem[]>> } {
  const items = ref<HealthItem[]>([])
  let timer: ReturnType<typeof setInterval> | null = null

  async function refresh(): Promise<void> {
    try {
      items.value = await window.kiosk.health()
    } catch {
      // 상태 조회 실패는 무시 (다음 주기에 다시)
    }
  }

  onMounted(() => {
    void refresh()
    timer = setInterval(() => void refresh(), intervalMs)
  })
  onBeforeUnmount(() => {
    if (timer) clearInterval(timer)
  })
  return { items }
}
