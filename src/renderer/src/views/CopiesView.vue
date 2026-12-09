<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import PageShell from '@renderer/components/PageShell.vue'
import { useAppStore } from '@renderer/stores/app'
import { useSessionStore } from '@renderer/stores/session'

const app = useAppStore()
const session = useSessionStore()
const router = useRouter()

const max = computed(() => app.config?.print.maxCopies ?? 4)
</script>

<template>
  <PageShell
    title="몇 장 인쇄할까요?"
    sub="함께 찍는 인원 수만큼 골라주세요"
    :step="2"
    :total-steps="5"
  >
    <div class="flex items-center gap-20">
      <button
        class="flex h-36 w-36 items-center justify-center rounded-full border border-hairline-strong text-7xl font-bold active:scale-95 disabled:opacity-20"
        :disabled="session.copies <= 1"
        @click="session.copies--"
      >
        −
      </button>
      <div class="w-80 text-center">
        <span class="text-[14rem] leading-none font-extrabold tracking-tighter">{{
          session.copies
        }}</span>
        <span class="ml-2 text-5xl font-bold text-body">장</span>
      </div>
      <button
        class="flex h-36 w-36 items-center justify-center rounded-full border border-hairline-strong text-7xl font-bold active:scale-95 disabled:opacity-20"
        :disabled="session.copies >= max"
        @click="session.copies++"
      >
        +
      </button>
    </div>

    <template #footer>
      <button class="btn-ghost" @click="router.back()">이전</button>
      <button class="btn" @click="router.push('/capture')">촬영하러 가기</button>
    </template>
  </PageShell>
</template>
