<script setup lang="ts">
import Snowfall from '@renderer/components/Snowfall.vue'
import { useAppStore } from '@renderer/stores/app'

const app = useAppStore()

defineProps<{
  title: string
  sub?: string
  step?: number
  totalSteps?: number
}>()
</script>

<template>
  <main class="relative flex h-full w-full flex-col bg-canvas px-24 pt-16 pb-14">
    <!-- 눈은 맨 먼저 그리고, 아래 내용은 relative 로 띄워서 눈이 카드·버튼 뒤로 지나가게 한다 -->
    <Snowfall v-if="app.theme === 'christmas'" :count="30" :size="8" />
    <header class="relative flex items-end justify-between">
      <div>
        <h1 class="page-title">{{ title }}</h1>
        <p v-if="sub" class="page-sub">{{ sub }}</p>
      </div>
      <div v-if="step && totalSteps" class="flex gap-3 pb-3">
        <span
          v-for="i in totalSteps"
          :key="i"
          class="h-3 rounded-full transition-all duration-300"
          :class="
            i === step ? 'w-12 bg-accent' : i < step ? 'w-3 bg-accent' : 'w-3 bg-hairline-strong'
          "
        />
      </div>
    </header>

    <section class="relative flex min-h-0 flex-1 items-center justify-center">
      <slot />
    </section>

    <footer v-if="$slots.footer" class="relative flex items-center justify-between">
      <slot name="footer" />
    </footer>
  </main>
</template>
