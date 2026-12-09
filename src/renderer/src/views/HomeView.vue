<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import Garland from '@renderer/components/Garland.vue'
import Snowfall from '@renderer/components/Snowfall.vue'
import StaffAlerts from '@renderer/components/StaffAlerts.vue'
import { useAppStore } from '@renderer/stores/app'
import { useSessionStore } from '@renderer/stores/session'

const app = useAppStore()
const session = useSessionStore()
const router = useRouter()

// 크리스마스 테마에서는 지나가는 사람 눈에 띄도록 홈 화면만 와인 레드로 칠한다
const xmas = computed(() => app.theme === 'christmas')

function start(): void {
  session.reset()
  router.push('/frame')
}
</script>

<template>
  <main
    class="relative flex h-full w-full flex-col items-center justify-center"
    :class="xmas ? 'xmas-home text-xmas-cream' : 'bg-canvas'"
    @click="start"
  >
    <template v-if="xmas">
      <Snowfall :count="40" color="#ffffff" />
      <Garland />
    </template>

    <!-- 행사 이름은 장식 없이 제목 위에 글자로만 둔다 -->
    <p
      class="relative mb-5 text-3xl font-bold tracking-wide"
      :class="xmas ? 'text-xmas-cream/80' : 'text-charcoal'"
    >
      {{ app.config?.eventName }}
    </p>
    <h1 class="relative mb-16 text-[13rem] leading-none font-extrabold tracking-tight">인생네컷</h1>
    <button
      class="btn relative px-24 py-8 text-5xl"
      :class="xmas ? 'bg-xmas-cream text-xmas-red-deep active:bg-xmas-cream' : ''"
    >
      시작하기
    </button>
    <p
      v-if="app.frames.length === 0"
      class="relative mt-10 text-xl font-bold"
      :class="xmas ? 'text-xmas-cream' : 'text-red-600'"
    >
      프레임이 없습니다. 직원에게 알려주세요.
    </p>
    <StaffAlerts />
  </main>
</template>

<style scoped>
.xmas-home {
  background: radial-gradient(circle at 50% 40%, #b52235 0%, #8a1424 70%);
}
</style>
