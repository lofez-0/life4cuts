<script setup lang="ts">
/** 관리자 PIN 숫자판 (입력 상태는 useAdminPin 이 갖고, 여기서는 보여주고 누른 것만 알린다) */
const props = defineProps<{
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
  submit: []
  cancel: []
}>()

/** 자릿수를 드러내지 않게 누른 만큼만 점을 채운다 (최소 4칸) */
const slots = (): number => Math.max(4, props.filled)
</script>

<template>
  <main class="flex h-full w-full flex-col items-center justify-center bg-canvas">
    <h1 class="text-5xl font-extrabold">관리자</h1>
    <div class="mt-10 flex h-8 gap-4" :class="message ? 'animate-[shake_0.3s]' : ''">
      <span
        v-for="i in slots()"
        :key="i"
        class="h-6 w-6 rounded-full"
        :class="i <= filled ? 'bg-ink' : 'bg-hairline-strong'"
      />
    </div>
    <p class="mt-4 h-8 text-xl text-red-600">
      {{ waitSec > 0 ? `여러 번 틀렸습니다. ${waitSec}초 뒤에 다시 입력해 주세요` : message }}
    </p>
    <div class="mt-6 grid grid-cols-3 gap-5" :class="waitSec > 0 ? 'opacity-30' : ''">
      <button
        v-for="d in ['1', '2', '3', '4', '5', '6', '7', '8', '9']"
        :key="d"
        class="h-28 w-28 rounded-full bg-surface-soft text-5xl font-bold active:bg-hairline"
        :disabled="waitSec > 0"
        @click="$emit('digit', d)"
      >
        {{ d }}
      </button>
      <button
        class="h-28 w-28 rounded-full text-2xl font-bold text-body"
        :disabled="waitSec > 0"
        @click="$emit('erase')"
      >
        지우기
      </button>
      <button
        class="h-28 w-28 rounded-full bg-surface-soft text-5xl font-bold active:bg-hairline"
        :disabled="waitSec > 0"
        @click="$emit('digit', '0')"
      >
        0
      </button>
      <button
        class="h-28 w-28 rounded-full bg-primary text-2xl font-extrabold text-white active:bg-ink-deep disabled:opacity-30"
        :disabled="waitSec > 0 || checking || filled === 0"
        @click="$emit('submit')"
      >
        확인
      </button>
    </div>
    <button class="mt-10 text-2xl font-bold text-body" @click="$emit('cancel')">취소</button>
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
