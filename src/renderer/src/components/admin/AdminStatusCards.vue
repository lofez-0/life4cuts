<script setup lang="ts">
import type { AdminStatus } from '@shared/types'

/** 관리자 화면 맨 위 상태 카드 4개 */
defineProps<{ status: AdminStatus | null }>()
</script>

<template>
  <section class="mb-6 grid grid-cols-4 gap-4">
    <div class="rounded-2xl border border-hairline bg-canvas p-5">
      <p class="text-sm text-body">오늘 촬영</p>
      <p class="text-3xl font-extrabold">{{ status?.sessionsToday ?? '-' }}건</p>
    </div>
    <div class="rounded-2xl border border-hairline bg-canvas p-5">
      <p class="text-sm text-body">남은 디스크</p>
      <p
        class="text-3xl font-extrabold"
        :class="(status?.freeDiskGb ?? 99) < 5 ? 'text-red-600' : ''"
      >
        {{ status?.freeDiskGb ?? '-' }} GB
      </p>
    </div>
    <div class="rounded-2xl border border-hairline bg-canvas p-5">
      <p class="text-sm text-body">업로드 대기</p>
      <p class="text-3xl font-extrabold">{{ status?.uploadQueue ?? '-' }}건</p>
    </div>
    <div class="rounded-2xl border border-hairline bg-canvas p-5">
      <p class="text-sm text-body">마지막 업로드 오류</p>
      <p class="truncate text-sm font-bold" :title="status?.lastUploadError ?? ''">
        {{ status?.lastUploadError ?? '없음' }}
      </p>
    </div>
  </section>
</template>
