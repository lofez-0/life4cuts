<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { timelapsePlan } from '@shared/timelapse'
import { clipStartsAt } from '@shared/liveVideo'
import { useCamera } from '@renderer/lib/camera'
import { startTimelapse, type TimelapseRecording } from '@renderer/lib/timelapse'
import { startLiveClips, type LiveClips } from '@renderer/lib/liveVideo'
import { logError } from '@renderer/lib/log'
import { endSession } from '@renderer/lib/endSession'
import { CAMERA_WAIT_MS, runShooting, type ShootingResult } from '@shared/shooting'
import { useAppStore } from '@renderer/stores/app'
import { useSessionStore } from '@renderer/stores/session'

const app = useAppStore()
const session = useSessionStore()
const router = useRouter()

const video = ref<HTMLVideoElement | null>(null)
const camera = useCamera(video, () => app.config?.camera.label ?? '')

const totalShots = computed(() => app.config?.capture.shots ?? 6)
const countdownSec = computed(() => app.config?.capture.countdownSec ?? 5)
const mirror = computed(() => app.config?.camera.mirror ?? true)
const timelapseOn = computed(() => app.config?.capture.timelapse ?? true)
const liveOn = computed(() => app.config?.capture.liveVideo ?? true)
const aspect = computed(() => session.frame?.photoAspect ?? 1.5)

// 미리보기 크기: 화면(1080) 높이를 최대한 쓴다. 제목·아래 버튼 줄을 뺀 나머지 전부.
// 사진 칸 비율 그대로라 보이는 그대로 찍힌다.
const previewH = 860
/** 카메라와 양옆 사진 사이 간격 */
const COLUMN_GAP = 32
const previewW = computed(() => Math.round(previewH * aspect.value))

// 찍은 사진은 카메라 양옆에 반씩 나눠 세로로 쌓는다 (6장이면 왼쪽 1~3, 오른쪽 4~6)
const THUMB_GAP = 16
const sides = computed(() => {
  const n = totalShots.value
  const leftCount = Math.ceil(n / 2)
  const all = Array.from({ length: n }, (_, i) => i)
  return [all.slice(0, leftCount), all.slice(leftCount)]
})
/** 한 칸 크기: 카메라 높이 안에 한쪽 장수만큼 쌓이게, 가로는 화면 폭을 넘지 않게 */
const thumbSize = computed(() => {
  const rows = Math.max(1, sides.value[0].length)
  let h = (previewH - THUMB_GAP * (rows - 1)) / rows
  // 양쪽 칸 + 카메라 + 간격이 1920 안에 들어가게 (좌우 여백 포함)
  const maxW = (1920 - 80 - previewW.value - 2 * COLUMN_GAP) / 2
  if (h * aspect.value > maxW) h = maxW / aspect.value
  return { w: Math.round(h * aspect.value), h: Math.round(h) }
})

const phase = ref<'ready' | 'shooting' | 'finished' | 'failed'>('ready')
const countdown = ref(0)
const flash = ref(false)
const startError = ref('')
let cancelled = false
/** 촬영 영상용 장면 모으기 (화면을 떠나면 멈춘다) */
let recording: TimelapseRecording | null = null
/** 프레임 영상용 셔터 직전 장면 모으기 */
let clips: LiveClips | null = null

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

async function startShooting(): Promise<void> {
  if (phase.value !== 'ready' || camera.state.value !== 'ready') return
  phase.value = 'shooting'
  session.busy = true
  startError.value = ''

  try {
    await session.begin()
  } catch (err) {
    logError('세션 시작 실패', err)
    startError.value = '저장 공간에 문제가 있어요. 직원에게 알려주세요.'
    phase.value = 'ready'
    session.busy = false
    return
  }
  const sid = session.id
  /** 화면을 떠났거나 다른 세션이 시작됐으면 true (이 세션의 결과를 더 쓰지 않는다) */
  const gone = (): boolean => cancelled || session.id !== sid

  // Drive 업로드: 촬영하는 동안 세션 폴더를 미리 만들어 두게 QR 주소를 지금 정한다
  if (sid) void window.kiosk.reserveDownload(sid).catch(() => {})

  // 촬영 도중 다른 카메라로 바뀌지 않게 지금 카메라로 묶는다
  camera.lock()
  if (timelapseOn.value || liveOn.value) await camera.waitReady(CAMERA_WAIT_MS)
  if (gone()) return
  // 촬영 영상: 촬영이 끝날 때까지 카메라 화면을 일정한 간격으로 모은다
  if (timelapseOn.value) {
    const plan = timelapsePlan(totalShots.value, countdownSec.value)
    recording = startTimelapse(video.value, mirror.value, plan.sampleMs)
  }
  // 프레임 영상: 장마다 셔터 직전 몇 초를 모은다
  if (liveOn.value) clips = startLiveClips(video.value, mirror.value, aspect.value)

  let result: ShootingResult
  try {
    result = await runShooting<Blob>({
      total: totalShots.value,
      countdownSec: countdownSec.value,
      clipFrom: clipStartsAt(countdownSec.value),
      taken: () => session.shots.length,
      cameraReady: () => camera.state.value === 'ready',
      waitCamera: (ms) => camera.waitReady(ms),
      capture: () => camera.capture(aspect.value, mirror.value),
      onShutter: (index) => {
        flash.value = true
        setTimeout(() => (flash.value = false), 180)
        recording?.shutter()
        clips?.shutter(index)
      },
      addShot: (blob) => session.addShot(blob),
      onCountdown: (n) => (countdown.value = n),
      onClipStart: () => clips?.begin(),
      sleep,
      cancelled: gone,
      log: (msg, err) => logError(msg, err)
    })
  } catch (err) {
    logError('촬영 중 오류', err)
    result = 'camera-lost'
  }
  camera.unlock()
  countdown.value = 0

  // 모아 둔 장면을 정리한다 (화면을 떠났으면 버린다)
  const rec = recording
  const clip = clips
  recording = null
  clips = null
  const frames = (await rec?.stop().catch(() => null)) ?? null
  const liveClips = (await clip?.stop().catch(() => null)) ?? null
  if (gone() || result === 'cancelled') return
  session.timelapse = frames
  session.liveClips = liveClips
  session.busy = false

  const enough = !!session.frame && session.shots.length >= session.frame.photoCount
  if (result === 'done' || enough) {
    // 카메라가 끊겼어도 프레임에 넣을 만큼 찍었으면 이어서 고르게 한다
    phase.value = 'finished'
    await sleep(700)
    if (!gone()) router.replace('/select')
    return
  }
  // 카메라가 돌아오지 않거나 계속 실패: 멈춘 채로 두지 않고 안내한다 (자동으로 처음 화면으로도 간다)
  logError(`촬영을 끝내지 못했습니다 (${session.shots.length}/${totalShots.value}장)`)
  phase.value = 'failed'
  startError.value = '카메라에 문제가 생겼어요. 직원에게 알려주세요.'
}

function giveUp(): void {
  void endSession(router)
}

onMounted(() => void camera.start())
onBeforeUnmount(() => {
  cancelled = true
  session.busy = false
  void recording?.stop()
  void clips?.stop()
  recording = null
  clips = null
})
</script>

<template>
  <main class="relative flex h-full w-full flex-col items-center bg-canvas pt-6">
    <!-- 플래시 -->
    <div
      class="pointer-events-none absolute inset-0 z-50 bg-white transition-opacity"
      :class="flash ? 'opacity-100 duration-75' : 'opacity-0 duration-300'"
    />

    <h1 class="page-title">
      {{
        phase === 'ready'
          ? '준비되면 촬영 시작을 눌러주세요'
          : phase === 'shooting'
            ? '카메라를 바라봐 주세요!'
            : phase === 'failed'
              ? '촬영을 끝내지 못했어요'
              : '촬영 끝!'
      }}
    </h1>

    <div class="mt-4 flex items-start" :style="{ gap: `${COLUMN_GAP}px` }">
      <!-- 찍은 사진 (앞쪽 절반) -->
      <div
        class="flex flex-col justify-center"
        :style="{ gap: `${THUMB_GAP}px`, height: `${previewH}px` }"
      >
        <div
          v-for="i in sides[0]"
          :key="i"
          class="overflow-hidden rounded-lg border border-hairline bg-surface-soft"
          :style="{ width: `${thumbSize.w}px`, height: `${thumbSize.h}px` }"
        >
          <img
            v-if="session.shots[i]"
            :src="session.shots[i].url"
            class="h-full w-full object-cover"
          />
          <div
            v-else
            class="flex h-full items-center justify-center text-3xl font-bold text-hairline-strong"
          >
            {{ i + 1 }}
          </div>
        </div>
      </div>

      <!-- 카메라 -->
      <div
        class="relative overflow-hidden rounded-2xl bg-surface-dark"
        :style="{ width: `${previewW}px`, height: `${previewH}px` }"
      >
        <video
          ref="video"
          autoplay
          playsinline
          muted
          class="h-full w-full object-cover"
          :class="mirror ? '-scale-x-100' : ''"
        />

        <div
          v-if="camera.state.value !== 'ready'"
          class="absolute inset-0 flex flex-col items-center justify-center gap-6 bg-surface-dark text-white"
        >
          <div
            class="h-16 w-16 animate-spin rounded-full border-4 border-white/20 border-t-white"
          />
          <p class="px-10 text-center text-3xl leading-snug font-bold">
            {{ camera.message.value }}
          </p>
        </div>

        <div
          v-if="countdown > 0"
          :key="countdown"
          class="absolute inset-0 flex items-center justify-center text-[22rem] font-extrabold text-white drop-shadow-[0_8px_30px_rgba(0,0,0,0.45)] [animation:pop_0.9s_ease-out]"
        >
          {{ countdown }}
        </div>

        <div
          v-if="phase === 'shooting'"
          class="absolute top-6 right-6 rounded-full bg-black/60 px-6 py-2 text-3xl font-extrabold text-white"
        >
          {{ Math.min(session.shots.length + 1, totalShots) }} / {{ totalShots }}
        </div>
      </div>

      <!-- 찍은 사진 (뒤쪽 절반) -->
      <div
        class="flex flex-col justify-center"
        :style="{ gap: `${THUMB_GAP}px`, height: `${previewH}px` }"
      >
        <div
          v-for="i in sides[1]"
          :key="i"
          class="overflow-hidden rounded-lg border border-hairline bg-surface-soft"
          :style="{ width: `${thumbSize.w}px`, height: `${thumbSize.h}px` }"
        >
          <img
            v-if="session.shots[i]"
            :src="session.shots[i].url"
            class="h-full w-full object-cover"
          />
          <div
            v-else
            class="flex h-full items-center justify-center text-3xl font-bold text-hairline-strong"
          >
            {{ i + 1 }}
          </div>
        </div>
      </div>
    </div>

    <div class="mt-auto mb-4 flex h-24 items-center gap-8">
      <template v-if="phase === 'ready'">
        <button class="btn-ghost" @click="router.back()">이전</button>
        <button class="btn px-24" :disabled="camera.state.value !== 'ready'" @click="startShooting">
          촬영 시작
        </button>
      </template>
      <p v-if="startError" class="text-2xl font-bold text-red-600">{{ startError }}</p>
      <button v-if="phase === 'failed'" class="btn" @click="giveUp">처음으로</button>
    </div>
  </main>
</template>

<style scoped>
@keyframes pop {
  0% {
    transform: scale(1.5);
    opacity: 0;
  }
  25% {
    transform: scale(1);
    opacity: 1;
  }
  100% {
    transform: scale(0.9);
    opacity: 0.85;
  }
}
</style>
