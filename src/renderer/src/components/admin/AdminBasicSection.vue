<script setup lang="ts">
import { computed } from 'vue'
import { ADMIN_PIN_LENGTH, isAdminPin } from '@shared/config'
import type { AppConfig } from '@shared/types'

/** 관리자 설정: 기본 (행사 이름, 테마, 프레임 디자인, 저장 폴더, 시간, PIN, 키오스크 모드) */
const form = defineModel<AppConfig>('form', { required: true })

const pinOk = computed(() => isAdminPin(form.value.adminPin))

/** 숫자만, 4자리까지만 받는다 */
function onPinInput(e: Event): void {
  const el = e.target as HTMLInputElement
  const digits = el.value.replace(/\D/g, '').slice(0, ADMIN_PIN_LENGTH)
  el.value = digits
  form.value.adminPin = digits
}

async function pickFolder(): Promise<void> {
  const p = await window.kiosk.pickFolder()
  if (p) form.value.saveDir = p
}
</script>

<template>
  <section class="space-y-4 rounded-3xl border border-hairline bg-canvas p-7">
    <h2 class="text-xl font-extrabold">기본</h2>
    <label class="block">
      <span class="mb-1 block text-sm font-bold text-charcoal">행사 이름 (프레임에 인쇄됨)</span>
      <input v-model="form.eventName" class="field" />
    </label>
    <label class="flex items-center gap-3">
      <input
        type="checkbox"
        class="h-5 w-5"
        :checked="form.theme === 'christmas'"
        @change="form.theme = ($event.target as HTMLInputElement).checked ? 'christmas' : 'default'"
      />
      <span>
        <b>크리스마스 테마</b>
        <span class="text-sm text-body">
          — 홈 화면·버튼 색·눈 장식과 크리스마스 프레임으로 바뀝니다 (저장하면 바로 적용)</span
        >
      </span>
    </label>
    <label class="flex items-center gap-3">
      <input
        type="checkbox"
        class="h-5 w-5"
        :checked="form.frameDesign === 'new'"
        @change="form.frameDesign = ($event.target as HTMLInputElement).checked ? 'new' : 'old'"
      />
      <span>
        <b>새 프레임 디자인</b>
        <span class="text-sm text-body">
          — 끄면 바꾸기 전 디자인으로 돌아갑니다. 직접 추가한 프레임은 그대로입니다 (저장하면 바로
          적용)</span
        >
      </span>
    </label>
    <label class="block">
      <span class="mb-1 block text-sm font-bold text-charcoal">사진 저장 폴더</span>
      <div class="flex gap-2">
        <input v-model="form.saveDir" class="field" />
        <button class="btn-sm-ghost shrink-0" @click="pickFolder">찾기</button>
      </div>
    </label>
    <div class="grid grid-cols-3 gap-3">
      <label class="block">
        <span class="mb-1 block text-sm font-bold text-charcoal">무입력 시 처음으로(초)</span>
        <input v-model.number="form.idleTimeoutSec" type="number" class="field" />
      </label>
      <label class="block">
        <span class="mb-1 block text-sm font-bold text-charcoal">완료 화면 유지(초)</span>
        <input v-model.number="form.doneTimeoutSec" type="number" class="field" />
      </label>
      <label class="block">
        <span class="mb-1 block text-sm font-bold text-charcoal">관리자 PIN (숫자 4자리)</span>
        <input
          :value="form.adminPin"
          type="password"
          inputmode="numeric"
          :maxlength="ADMIN_PIN_LENGTH"
          autocomplete="off"
          class="field"
          @input="onPinInput"
        />
      </label>
    </div>
    <label class="flex items-center gap-3">
      <input v-model="form.kiosk" type="checkbox" class="h-5 w-5" />
      <span>전체 화면 키오스크 모드 (바꾸면 앱 다시 시작 필요)</span>
    </label>
    <p v-if="!pinOk" class="text-sm font-bold text-red-600">
      관리자 PIN은 숫자 {{ ADMIN_PIN_LENGTH }}자리로 정해 주세요. 그 전에는 저장되지 않습니다.
    </p>
    <p v-else-if="form.adminPin === '0000'" class="text-sm font-bold text-red-600">
      관리자 PIN이 기본값(0000)입니다. 행사 전에 바꿔 주세요.
    </p>
  </section>
</template>
