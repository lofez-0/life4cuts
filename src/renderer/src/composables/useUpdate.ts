import { onBeforeUnmount, onMounted, ref, type Ref } from 'vue'
import type { UpdateStatus } from '@shared/update'

/**
 * 관리자 화면의 자동 업데이트 상태. 화면이 뜰 때 한 번 받아 오고,
 * 그 뒤에는 메인 프로세스에서 상태가 바뀔 때마다 바로 받아 온다.
 */
export function useUpdate(): {
  update: Ref<UpdateStatus | null>
  checking: Ref<boolean>
  checkUpdate: () => Promise<void>
} {
  const update = ref<UpdateStatus | null>(null)
  /** "새 버전 확인"을 누른 뒤 메인이 확인을 시작할 때까지의 짧은 시간 (버튼을 비활성화해 두는 용도) */
  const checking = ref(false)

  async function load(): Promise<void> {
    try {
      update.value = await window.kiosk.updateStatus()
    } catch {
      // 받아 오지 못하면 다음에 다시 (화면에는 버전만 비어 있다)
    }
  }

  let stop: (() => void) | null = null
  onMounted(() => {
    void load()
    stop = window.kiosk.onUpdateState((state) => {
      if (update.value) update.value = { ...update.value, state }
      else void load()
    })
  })
  onBeforeUnmount(() => stop?.())

  async function checkUpdate(): Promise<void> {
    checking.value = true
    try {
      await window.kiosk.checkUpdate()
    } catch {
      // 관리자 잠금이 걸린 경우 등. 상태 문구는 그대로 둔다
    } finally {
      checking.value = false
    }
  }

  return { update, checking, checkUpdate }
}
