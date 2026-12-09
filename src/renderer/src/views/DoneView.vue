<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watchEffect } from 'vue'
import { useRouter } from 'vue-router'
import type { SessionStatus } from '@shared/types'
import { findFilter } from '@renderer/lib/filters'
import { finalizeShots } from '@renderer/lib/finalize'
import { queueVideos, type VideoState } from '@renderer/lib/videoJobs'
import { endSession } from '@renderer/lib/endSession'
import { logError } from '@renderer/lib/log'
import { useAppStore } from '@renderer/stores/app'
import { useSessionStore } from '@renderer/stores/session'

const app = useAppStore()
const session = useSessionStore()
const router = useRouter()

/** 사진 만들기가 이보다 오래 걸리면 멈춘 것으로 보고 '처음으로' 를 보여준다 */
const WORKING_LIMIT_SEC = 30

const phase = ref<'working' | 'done' | 'error'>('working')
const finalUrl = ref('')
const qrDataUrl = ref('')
const status = ref<SessionStatus | null>(null)
const secondsLeft = ref(app.config?.doneTimeoutSec ?? 60)
/** 완성 화면이 뜬 뒤 지난 초 */
const elapsed = ref(0)
let workingSec = 0
/** 프레임 영상·촬영 영상 만들기 (인쇄·사진 업로드와 따로 뒤에서 진행) */
const videoState = ref<'none' | VideoState>('none')

let timer: ReturnType<typeof setInterval> | null = null
let disposed = false
let left = false
/** 이 화면이 맡은 세션 (화면을 떠난 뒤 다른 손님 세션을 건드리지 않게) */
const sid = session.id

/** 업로드가 늦어지면 20초 뒤에는 QR 을 그냥 보여준다 (큐가 계속 올리고 있으므로 조금 뒤엔 열린다) */
/** 한 번 보여준 QR 은 다시 가리지 않는다 (사진을 다 올린 뒤에 파일이 더 올라가도) */
const qrReady = ref(false)
watchEffect(() => {
  if (status.value?.upload.state === 'done' || elapsed.value >= 20) qrReady.value = true
})

const printText = computed(() => {
  const p = status.value?.print
  if (!p || p.state === 'disabled') return ''
  if (p.state === 'failed') return '인쇄에 문제가 생겼어요. 직원에게 알려주세요.'
  // 프린터가 여러 대면 어느 프린터에서 나오는지 알려준다 (예: "1번·2번 프린터")
  const where = p.printers.length > 0 ? `${p.printers.join('번·')}번 프린터` : '프린터'
  if (p.state === 'done') return `인쇄를 시작했어요! ${where}에서 사진을 받아 가세요.`
  if (p.printers.length > 0) return `사진을 인쇄하고 있어요 (${p.total}장) · ${where}`
  return `사진을 인쇄하고 있어요 (${p.total}장)`
})

const uploadText = computed(() => {
  const u = status.value?.upload
  if (!u || u.state === 'done') return '휴대폰 카메라로 QR을 찍어 사진을 받으세요'
  if (u.state === 'retrying' || elapsed.value >= 20)
    return '인터넷이 느려요. 잠시 뒤에 QR로 접속하면 받을 수 있어요'
  return '사진을 올리는 중이에요...'
})

function goHome(): void {
  if (left || disposed) return
  left = true
  void endSession(router)
}

async function refreshStatus(): Promise<void> {
  if (!sid) return
  try {
    status.value = await window.kiosk.sessionStatus(sid)
  } catch {
    // 상태 조회 실패는 무시 (다음 주기에 다시)
  }
}

/** 1초마다: 만드는 중이면 시간 제한, 끝났으면 상태 갱신과 자동으로 처음 화면 가기 */
function onTick(): void {
  if (phase.value === 'working') {
    if (++workingSec >= WORKING_LIMIT_SEC) {
      logError(`완성 사진 만들기가 ${WORKING_LIMIT_SEC}초 넘게 끝나지 않았습니다`)
      phase.value = 'error'
      session.busy = false
    }
    return
  }
  elapsed.value++
  void refreshStatus()
  secondsLeft.value--
  if (secondsLeft.value <= 0) goHome()
}

onMounted(async () => {
  // 타이머는 먼저 건다: 만들기가 멈춰도 화면이 그대로 남지 않게
  timer = setInterval(onTick, 1000)
  const frame = session.frame
  const config = app.config
  if (!sid || !frame || !config) {
    phase.value = 'error'
    return
  }
  session.busy = true
  // 세션이 비워져도 끝까지 쓸 수 있게 필요한 값을 지금 받아 둔다
  const filterCss = findFilter(session.filterId).css
  const shots = session.selectedShots
  const videoInput = {
    sessionId: sid,
    config,
    frame,
    photoBlobs: shots.map((s) => s.blob),
    chosen: [...session.selected],
    filterCss,
    liveClips: session.liveClips,
    timelapse: session.timelapse
  }
  try {
    const out = await finalizeShots({
      sessionId: sid,
      frame,
      photoBlobs: videoInput.photoBlobs,
      filterId: session.filterId,
      filterCss,
      eventName: config.eventName,
      copies: config.print.enabled ? session.copies : 0,
      selected: videoInput.chosen,
      originalsSaved: session.flushSaves()
    })
    // 화면을 떠났어도 영상은 만든다 (손님은 QR 로 받는다)
    queueVideos(videoInput, (s) => {
      if (!disposed) videoState.value = s
    })
    if (disposed || phase.value !== 'working') return
    finalUrl.value = URL.createObjectURL(out.finalBlob)
    qrDataUrl.value = out.qrDataUrl ?? ''
    phase.value = 'done'
    void refreshStatus()
  } catch (err) {
    logError('결과 만들기 실패', err)
    if (!disposed) phase.value = 'error'
  } finally {
    if (!disposed && session.id === sid) session.busy = false
  }
})

onBeforeUnmount(() => {
  disposed = true
  if (timer) clearInterval(timer)
  if (finalUrl.value) URL.revokeObjectURL(finalUrl.value)
})
</script>

<template>
  <main class="flex h-full w-full items-center justify-center gap-28 bg-canvas px-24">
    <!-- 만드는 중 -->
    <div v-if="phase === 'working'" class="flex flex-col items-center gap-10">
      <div class="h-24 w-24 animate-spin rounded-full border-8 border-hairline border-t-ink" />
      <p class="text-5xl font-extrabold">사진을 만들고 있어요</p>
    </div>

    <!-- 실패 -->
    <div v-else-if="phase === 'error'" class="flex flex-col items-center gap-8 text-center">
      <p class="text-6xl font-extrabold">앗, 문제가 생겼어요</p>
      <p class="text-3xl text-body">직원에게 알려주세요. 찍은 사진은 저장되어 있어요.</p>
      <button class="btn mt-8" @click="goHome">처음으로 ({{ secondsLeft }})</button>
    </div>

    <!-- 완료 -->
    <template v-else>
      <img
        :src="finalUrl"
        class="h-[900px] rounded-sm shadow-[0_20px_60px_rgba(0,0,0,0.18)]"
        alt="완성 사진"
      />

      <div class="flex w-[640px] flex-col items-center text-center">
        <h1 class="text-6xl font-extrabold tracking-tight">완성!</h1>
        <p
          v-if="printText"
          class="mt-6 text-3xl font-bold"
          :class="status?.print.state === 'failed' ? 'text-red-600' : ''"
        >
          {{ printText }}
        </p>

        <div v-if="qrDataUrl" class="mt-12 flex flex-col items-center">
          <div class="relative rounded-3xl border border-hairline bg-canvas p-6">
            <img
              :src="qrDataUrl"
              class="h-80 w-80 transition-[filter] duration-300"
              :class="qrReady ? '' : 'blur-md'"
            />
            <div v-if="!qrReady" class="absolute inset-0 flex items-center justify-center">
              <div
                class="h-16 w-16 animate-spin rounded-full border-[6px] border-hairline border-t-ink"
              />
            </div>
          </div>
          <p class="mt-6 text-2xl text-charcoal">{{ uploadText }}</p>
          <p v-if="videoState === 'making'" class="mt-3 text-xl text-body">
            움직이는 영상도 만들고 있어요. 잠시 뒤 QR 에서 함께 받을 수 있어요
          </p>
          <p v-else-if="videoState === 'done'" class="mt-3 text-xl text-body">
            움직이는 영상도 QR 에서 함께 받을 수 있어요
          </p>
        </div>

        <button class="btn mt-14" @click="goHome">처음으로 ({{ secondsLeft }})</button>
      </div>
    </template>
  </main>
</template>
