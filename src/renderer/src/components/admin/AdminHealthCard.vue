<script setup lang="ts">
import { useHealth } from '@renderer/composables/useHealth'

// 관리자 화면의 상태 경고 카드 (대기 화면 구석에 보이는 것과 같은 내용)
const { items } = useHealth(5_000)
</script>

<template>
  <section
    class="rounded-3xl border p-7"
    :class="items && items.length ? 'border-red-300 bg-red-50' : 'border-hairline bg-canvas'"
  >
    <h2 class="text-xl font-extrabold">상태 경고</h2>
    <p v-if="!items || items.length === 0" class="mt-2 text-body">문제 없음</p>
    <ul v-else class="mt-3 space-y-1">
      <li
        v-for="(it, i) in items"
        :key="i"
        :class="it.level === 'error' ? 'font-bold text-red-700' : 'text-charcoal'"
      >
        · {{ it.text }}
      </li>
    </ul>
  </section>
</template>
