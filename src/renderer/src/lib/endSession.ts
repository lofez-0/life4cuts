import type { Router } from 'vue-router'
import { useSessionStore } from '@renderer/stores/session'

/**
 * 손님 세션을 끝내고 처음 화면으로 간다.
 * 화면을 먼저 옮긴 뒤에 세션을 비운다. 순서가 반대면 아직 남아 있는 화면(사진 고르기 등)이
 * 빈 세션으로 다시 그려지면서 오류가 난다.
 */
export async function endSession(router: Router): Promise<void> {
  const session = useSessionStore()
  try {
    await router.replace('/')
  } finally {
    session.reset()
  }
}
