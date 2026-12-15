<script setup lang="ts">
import { ADMIN_PIN_LENGTH } from '@shared/config'

/**
 * 관리자 PIN 숫자판 (입력 상태는 useAdminPin 이 갖고, 여기서는 보여주고 누른 것만 알린다).
 * 4자리를 다 누르면 useAdminPin 이 바로 확인하므로 확인 버튼은 없다.
 */
defineProps<{
  /** 지금까지 누른 자릿수 */
  filled: number
  /** 틀렸을 때 문구 (빈 문자열 = 없음) */
  message: string
  /** 너무 많이 틀려서 기다려야 하는 남은 초 (0 = 바로 입력 가능) */
  waitSec: number
  checking: boolean
}>()

defineEmits<{
  digit: [d: string]
  erase: []
  cancel: []
}>()
</script>

<template>
  <main class="flex h-full w-full flex-col items-center justify-center bg-canvas">
    <h1 class="text-5xl font-extrabold">관리자</h1>
    <p class="mt-4 text-xl text-body">PIN 숫자 {{ ADMIN_PIN_LENGTH }}자리를 눌러 주세요</p>
    <div class="mt-10 flex h-8 gap-5" :class="message ? 'animate-[shake_0.3s]' : ''">
      <span
        v-for="i in ADMIN_PIN_LENGTH"
        :key="i"
        class="h-6 w-6 rounded-full transition-colors duration-100"
        :class="i <= filled ? (message ? 'bg-red-600' : 'bg-ink') : 'bg-hairline-strong'"
      />
    </div>
    <p class="mt-4 h-8 text-xl font-bold text-red-600">
      {{ waitSec > 0 ? `여러 번 틀렸습니다. ${waitSec}초 뒤에 다시 입력해 주세요` : message }}
    </p>
    <div class="mt-6 grid grid-cols-3 gap-5" :class="waitSec > 0 ? 'opacity-30' : ''">
      <button
        v-for="d in ['1', '2', '3', '4', '5', '6', '7', '8', '9']"
        :key="d"
        class="h-28 w-28 rounded-full bg-surface-soft text-5xl font-bold active:bg-hairline"
        :disabled="waitSec > 0 || checking"
        @click="$emit('digit', d)"
      >
        {{ d }}
      </button>
      <button class="h-28 w-28 rounded-full text-2xl font-bold text-body" @click="$emit('cancel')">
        취소
      </button>
      <button
        class="h-28 w-28 rounded-full bg-surface-soft text-5xl font-bold active:bg-hairline"
        :disabled="waitSec > 0 || checking"
        @click="$emit('digit', '0')"
      >
        0
      </button>
      <button
        class="h-28 w-28 rounded-full text-2xl font-bold text-body disabled:opacity-30"
        :disabled="waitSec > 0 || checking || filled === 0"
        @click="$emit('erase')"
      >
        지우기
      </button>
    </div>
  </main>
</template>

<style scoped>
@keyframes shake {
  0%,
  100% {
    transform: translateX(0);
  }
  25% {
    transform: translateX(-12px);
  }
  75% {
    transform: translateX(12px);
  }
}
</style>
