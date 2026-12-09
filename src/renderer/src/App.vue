<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watchEffect } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAppStore } from './stores/app'
import { useSessionStore } from './stores/session'
import { logError } from './lib/log'
import { endSession } from './lib/endSession'

// 화면은 1920x1080 기준으로 만들고, 실제 모니터 크기에 맞게 통째로 확대/축소한다.
// 어떤 해상도의 모니터를 받아도 배치가 깨지지 않는다.
const STAGE_W = 1920
const STAGE_H = 1080

const app = useAppStore()
const session = useSessionStore()
const route = useRoute()
const router = useRouter()

// 테마는 <html data-theme="..."> 로 걸어서 CSS 색 토큰을 바꾼다 (main.css)
watchEffect(() => {
  document.documentElement.dataset.theme = app.theme
})

const scale = ref(1)
const loadError = ref('')

function fit(): void {
  scale.value = Math.min(window.innerWidth / STAGE_W, window.innerHeight / STAGE_H)
}

// --- 가만히 있으면 처음 화면으로 ---
const WARN_SEC = 10
const lastActivity = ref(Date.now())
const now = ref(Date.now())
const idleLeft = computed(() => {
  const limit = app.config?.idleTimeoutSec ?? 90
  return Math.ceil(limit - (now.value - lastActivity.value) / 1000)
})
const idleActive = computed(() => !!route.meta.idle && !session.busy)
const showIdleWarning = computed(() => idleActive.value && idleLeft.value <= WARN_SEC)

function touch(): void {
  lastActivity.value = Date.now()
}

let tick: ReturnType<typeof setInterval> | null = null

function goHome(): void {
  void endSession(router)
}

// --- 화면이 바뀐 직후 잠깐 터치를 막는다 ---
// 화면마다 같은 자리에 버튼이 있어서, 두 번 빠르게 누르면 두 번째 탭이 다음 화면의 버튼을 누른다
// (예: 사진 고르기 '다음' 을 두 번 → 필터를 못 고르고 바로 인쇄). 전환 직후 0.4초 동안 탭을 받지 않는다.
const INPUT_COOLDOWN_MS = 400
const inputLocked = ref(false)
let unlockTimer: ReturnType<typeof setTimeout> | null = null
router.afterEach((to, from) => {
  if (to.path === from.path) return
  inputLocked.value = true
  if (unlockTimer) clearTimeout(unlockTimer)
  unlockTimer = setTimeout(() => (inputLocked.value = false), INPUT_COOLDOWN_MS)
})

// --- 관리자 화면 열기: Ctrl+Alt+Shift+A 또는 왼쪽 위 모서리 5번 빠르게 누르기 ---
let cornerTaps: number[] = []
function onCornerTap(): void {
  const t = Date.now()
  cornerTaps = [...cornerTaps.filter((x) => t - x < 3000), t]
  if (cornerTaps.length >= 5) {
    cornerTaps = []
    openAdmin()
  }
}
function onKey(e: KeyboardEvent): void {
  // e.key 는 한글 입력 상태에서 'ㅁ' 이 되므로 물리 키(e.code)로 확인한다
  if (e.ctrlKey && e.altKey && e.shiftKey && e.code === 'KeyA') openAdmin()
}
function openAdmin(): void {
  if (route.name === 'admin') return
  // 화면을 먼저 옮긴 뒤 세션을 비운다 (남아 있는 화면이 빈 세션으로 다시 그려지며 오류가 나지 않게)
  void router.push('/admin').finally(() => session.reset())
}

onMounted(async () => {
  fit()
  window.addEventListener('resize', fit)
  window.addEventListener('keydown', onKey)
  for (const ev of ['pointerdown', 'keydown', 'touchstart'] as const) {
    window.addEventListener(ev, touch, { capture: true, passive: true })
  }
  tick = setInterval(() => {
    now.value = Date.now()
    if (!idleActive.value) lastActivity.value = now.value
    else if (idleLeft.value <= 0) goHome()
  }, 500)

  try {
    await app.load()
    session.reset()
  } catch (err) {
    logError('초기화 실패', err)
    loadError.value = '앱을 시작하지 못했어요. 직원에게 알려주세요.'
    setTimeout(() => location.reload(), 10_000)
  }
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', fit)
  window.removeEventListener('keydown', onKey)
  if (tick) clearInterval(tick)
  if (unlockTimer) clearTimeout(unlockTimer)
})
</script>

<template>
  <div class="fixed inset-0 overflow-hidden bg-canvas">
    <div
      class="absolute top-1/2 left-1/2 origin-center"
      :style="{
        width: `${STAGE_W}px`,
        height: `${STAGE_H}px`,
        transform: `translate(-50%, -50%) scale(${scale})`
      }"
    >
      <div v-if="loadError" class="flex h-full items-center justify-center text-4xl font-bold">
        {{ loadError }}
      </div>
      <!--
        화면 전환은 <transition> 대신 CSS 애니메이션으로만 한다.
        <transition mode="out-in"> 은 이전 화면의 사라지는 효과가 끝나야 다음 화면을 그리는데,
        효과가 한 번이라도 멈추면 화면이 통째로 비어 버린다. 키오스크에서는 치명적이라 쓰지 않는다.
        CSS 애니메이션은 실행되지 않더라도 화면은 항상 보인다.
      -->
      <router-view v-else-if="app.ready" v-slot="{ Component, route: current }">
        <component :is="Component" :key="current.path" class="route-fade-in" />
      </router-view>

      <!-- 화면 전환 직후 잠깐 탭을 받지 않는 투명한 막 (두 번 누르기 방지) -->
      <div v-if="inputLocked" class="absolute inset-0 z-[250]" aria-hidden="true" />

      <!-- 가만히 있을 때 경고 (투명한 채로 남아 터치를 막는 일이 없게 <transition> 을 쓰지 않는다) -->
      <div
        v-if="showIdleWarning"
        class="route-fade-in absolute inset-0 z-[300] flex items-center justify-center bg-black/50 backdrop-blur-sm"
        @pointerdown="touch"
      >
        <div class="rounded-3xl bg-canvas px-24 py-16 text-center shadow-2xl">
          <p class="text-5xl font-extrabold">아직 계신가요?</p>
          <p class="mt-6 text-3xl text-body">
            <b class="text-ink">{{ Math.max(idleLeft, 0) }}초</b> 뒤에 처음 화면으로 돌아가요
          </p>
          <button class="btn mt-12">계속하기</button>
        </div>
      </div>
    </div>

    <!-- 관리자용 숨은 버튼: 모니터 비율과 상관없이 실제 화면 왼쪽 위 모서리에 둔다 -->
    <div class="absolute top-0 left-0 z-[400] h-24 w-24" @pointerdown="onCornerTap"></div>
  </div>
</template>
