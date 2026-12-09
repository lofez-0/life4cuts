<script setup lang="ts">
import type { CheckResult } from '@shared/types'

/** 테스트 결과 한 줄 (성공은 초록, 실패는 빨강) */
defineProps<{ result: CheckResult }>()
</script>

<template>
  <p class="text-sm font-bold" :class="result.ok ? 'text-green-700' : 'text-red-600'">
    {{ result.message }}
  </p>
</template>
