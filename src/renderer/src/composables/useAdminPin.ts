import { onBeforeUnmount, onMounted, ref, type Ref } from 'vue'
import { ADMIN_PIN_LENGTH } from '@shared/config'

/** 틀렸을 때 빨간 점 4개를 보여 주는 시간. 그다음 비우고 다시 받는다 */
const WRONG_HOLD_MS = 600

/**
 * 관리자 PIN 입력 상태 (화면 숫자판과 키보드 모두).
 * PIN 은 숫자 4자리이고, 4자리를 다 누르면 바로 메인 프로세스에 확인을 맡긴다.
 * PIN 확인과 틀린 횟수 제한은 메인 프로세스가 한다 (화면은 PIN 을 모른다).
 */
export function useAdminPin(opts: { onUnlock: () => void; onCancel: () => void }): {
  unlocked: Ref<boolean>
  pin: Ref<string>
  message: Ref<string>
  waitSec: Ref<number>
  checking: Ref<boolean>
  pressDigit: (d: string) => void
  erase: () => void
  relock: () => void
} {
  const unlocked = ref(false)
  const pin = ref('')
  /** 틀렸을 때 보여줄 문구 (빈 문자열 = 없음) */
  const message = ref('')
  /** 너무 많이 틀려서 기다려야 하는 남은 초 */
  const waitSec = ref(0)
  const checking = ref(false)
  let waitTimer: ReturnType<typeof setInterval> | undefined
  let clearTimer: ReturnType<typeof setTimeout> | undefined

  function pressDigit(d: string): void {
    if (waitSec.value > 0 || checking.value || pin.value.length >= ADMIN_PIN_LENGTH) return
    pin.value += d
    message.value = ''
    if (pin.value.length === ADMIN_PIN_LENGTH) void submit()
  }
  function erase(): void {
    if (checking.value) return
    pin.value = pin.value.slice(0, -1)
  }
  function startWait(sec: number): void {
    clearInterval(waitTimer)
    waitSec.value = sec
    waitTimer = setInterval(() => {
      waitSec.value = Math.max(0, waitSec.value - 1)
      if (waitSec.value === 0) clearInterval(waitTimer)
    }, 1000)
  }
  async function submit(): Promise<void> {
    if (checking.value || waitSec.value > 0 || pin.value.length !== ADMIN_PIN_LENGTH) return
    checking.value = true
    try {
      const r = await window.kiosk.unlockAdmin(pin.value)
      if (r.ok) {
        unlocked.value = true
        opts.onUnlock()
      } else if (r.retryAfterSec > 0) {
        message.value = ''
        startWait(r.retryAfterSec)
      } else {
        message.value = 'PIN이 틀렸습니다'
      }
    } catch {
      message.value = 'PIN을 확인하지 못했습니다. 다시 눌러 주세요.'
    }
    if (unlocked.value) {
      pin.value = ''
      checking.value = false
      return
    }
    // 틀리면 잠깐 빨간 점으로 보여 준 뒤 비운다 (그동안은 숫자를 받지 않는다)
    clearTimer = setTimeout(() => {
      pin.value = ''
      checking.value = false
    }, WRONG_HOLD_MS)
  }
  /** 잠금이 풀린 화면을 다시 PIN 입력으로 돌린다 (메인이 이미 잠갔거나 오래 쓰지 않았을 때) */
  function relock(): void {
    clearTimeout(clearTimer)
    checking.value = false
    unlocked.value = false
    pin.value = ''
    message.value = ''
  }
  function onKey(e: KeyboardEvent): void {
    if (unlocked.value) return
    if (/^\d$/.test(e.key)) pressDigit(e.key)
    else if (e.key === 'Backspace') erase()
    else if (e.key === 'Escape') opts.onCancel()
  }

  onMounted(() => window.addEventListener('keydown', onKey))
  onBeforeUnmount(() => {
    window.removeEventListener('keydown', onKey)
    clearInterval(waitTimer)
    clearTimeout(clearTimer)
  })

  return { unlocked, pin, message, waitSec, checking, pressDigit, erase, relock }
}
