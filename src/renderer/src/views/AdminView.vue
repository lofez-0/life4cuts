<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import AdminBasicSection from '@renderer/components/admin/AdminBasicSection.vue'
import AdminCaptureSection from '@renderer/components/admin/AdminCaptureSection.vue'
import AdminPinPad from '@renderer/components/admin/AdminPinPad.vue'
import AdminPrintSection from '@renderer/components/admin/AdminPrintSection.vue'
import AdminStatusCards from '@renderer/components/admin/AdminStatusCards.vue'
import AdminHealthCard from '@renderer/components/admin/AdminHealthCard.vue'
import AdminToolsSection from '@renderer/components/admin/AdminToolsSection.vue'
import AdminUploadSection from '@renderer/components/admin/AdminUploadSection.vue'
import AdminUpdateCard from '@renderer/components/admin/AdminUpdateCard.vue'
import { useAdminForm } from '@renderer/composables/useAdminForm'
import { useAdminPin } from '@renderer/composables/useAdminPin'

const router = useRouter()

const {
  form,
  status,
  printers,
  printerHealth,
  drive,
  cameras,
  saved,
  saving,
  saveError,
  busy,
  result,
  loadAdmin,
  refresh,
  save,
  testPrint,
  connectDrive,
  disconnectDrive,
  testUpload,
  reloadFrames,
  update,
  updateChecking,
  checkUpdate
} = useAdminForm()

const { unlocked, pin, message, waitSec, checking, pressDigit, erase, relock } = useAdminPin({
  onUnlock: () => void loadAdmin(),
  onCancel: leave
})

function leave(): void {
  router.replace('/')
}

// 관리자 화면을 떠나면 (돌아가기, 화면 전환 어떤 경우든) 메인의 잠금을 다시 건다
onBeforeUnmount(() => void window.kiosk.lockAdmin().catch(() => {}))

// 열어 둔 채 자리를 비우면 손님이 쓸 수 있으므로, 입력이 없으면 처음 화면으로 돌아간다.
// 입력이 있으면 가끔 메인에 알려 메인 쪽 자동 잠금(10분)도 미룬다.
const IDLE_LEAVE_MS = 5 * 60_000
const TOUCH_EVERY_MS = 60_000
let lastInput = Date.now()
let lastTouch = 0
function onInput(): void {
  lastInput = Date.now()
  if (!unlocked.value || lastInput - lastTouch < TOUCH_EVERY_MS) return
  lastTouch = lastInput
  // 메인이 이미 잠갔으면 (오래 쓰지 않았거나 다른 이유로) PIN 입력으로 돌아간다
  window.kiosk.touchAdmin().catch(() => relock())
}
const idleTimer = setInterval(() => {
  if (Date.now() - lastInput > IDLE_LEAVE_MS) leave()
}, 5_000)
onMounted(() => {
  for (const ev of ['pointerdown', 'keydown'] as const)
    window.addEventListener(ev, onInput, { capture: true, passive: true })
})
onBeforeUnmount(() => {
  clearInterval(idleTimer)
  for (const ev of ['pointerdown', 'keydown'] as const)
    window.removeEventListener(ev, onInput, { capture: true })
})
</script>

<template>
  <div class="h-full w-full">
    <!-- 루트 요소는 하나로 고정하고 PIN/설정 전환은 안쪽에서만 한다 (루트 바깥에 주석도 두지 않는다) -->
    <!-- PIN 입력 -->
    <AdminPinPad
      v-if="!unlocked"
      :filled="pin.length"
      :message="message"
      :wait-sec="waitSec"
      :checking="checking"
      @digit="pressDigit"
      @erase="erase"
      @cancel="leave"
    />

    <!-- 설정 화면 -->
    <main
      v-else-if="form"
      class="h-full w-full overflow-y-auto bg-surface-soft px-14 py-10 text-base"
    >
      <header class="mb-8 flex items-center justify-between">
        <h1 class="text-4xl font-extrabold">관리자 설정</h1>
        <div class="flex items-center gap-3">
          <span v-if="saved" class="font-bold text-green-700">저장했습니다</span>
          <button class="btn-sm" :disabled="saving" @click="save">
            {{ saving ? '저장 중...' : '설정 저장' }}
          </button>
          <button class="btn-sm-ghost" @click="leave">키오스크로 돌아가기</button>
        </div>
      </header>

      <!-- 저장 실패: 다음 저장에 성공할 때까지 계속 보인다 -->
      <p
        v-if="saveError"
        role="alert"
        class="mb-6 rounded-2xl border border-red-300 bg-red-50 p-5 font-bold whitespace-pre-line text-red-600"
      >
        {{ saveError }}
      </p>

      <AdminStatusCards :status="status" />

      <AdminHealthCard class="mb-6" />

      <div class="grid grid-cols-2 gap-6">
        <AdminBasicSection v-model:form="form" />
        <AdminCaptureSection v-model:form="form" :cameras="cameras" />
        <AdminPrintSection
          v-model:form="form"
          :printers="printers"
          :printer-health="printerHealth"
          :busy="busy"
          :result="result?.key === 'print' ? result.r : null"
          @test-print="testPrint"
        />
        <AdminUploadSection
          v-model:form="form"
          :drive="drive"
          :busy="busy"
          :result="result?.key === 'upload' ? result.r : null"
          @connect-drive="connectDrive"
          @disconnect-drive="disconnectDrive"
          @test-upload="testUpload"
        />
      </div>

      <AdminUpdateCard :update="update" :checking="updateChecking" @check="checkUpdate" />

      <AdminToolsSection
        :frames-message="result?.key === 'frames' ? result.r.message : ''"
        @reload-frames="reloadFrames"
        @refresh="refresh"
      />
    </main>
  </div>
</template>
