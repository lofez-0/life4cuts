<script setup lang="ts">
import { useHealth } from '@renderer/composables/useHealth'

// 대기 화면 구석의 직원용 경고. 손님 눈에 크게 띄지 않게 작게, 문제가 있을 때만 보인다.
const { items } = useHealth()
</script>

<template>
  <div
    v-if="items && items.length"
    class="pointer-events-none absolute right-6 bottom-6 z-10 max-w-[560px] rounded-2xl bg-black/70 px-5 py-3 text-left text-lg leading-snug text-white"
    role="status"
  >
    <p class="font-bold">직원 확인 필요</p>
    <p v-for="(it, i) in items" :key="i" :class="it.level === 'error' ? 'text-red-300' : ''">
      · {{ it.text }}
    </p>
  </div>
</template>
