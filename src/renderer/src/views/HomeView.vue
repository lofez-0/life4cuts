<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import Garland from '@renderer/components/Garland.vue'
import HangingStrip from '@renderer/components/HangingStrip.vue'
import Snowfall from '@renderer/components/Snowfall.vue'
import StaffAlerts from '@renderer/components/StaffAlerts.vue'
import XmasHills from '@renderer/components/XmasHills.vue'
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
    <!-- 눈 → 언덕 → 전구 줄 → 매달린 스트립 → 글자 순서로 겹친다 (눈은 언덕과 글자 뒤로 지나간다) -->
    <template v-if="xmas">
      <Snowfall :count="48" color="#ffffff" :size="10" />
      <XmasHills />
      <Garland />
      <HangingStrip :x="320" :y="66" :tilt="-3" :doodles="['star', 'tree', 'heart', 'snowman']" />
      <HangingStrip
        :x="1600"
        :y="66"
        :tilt="3"
        :delay="-1.8"
        :doodles="['gift', 'snowman', 'star', 'heart']"
      />
    </template>

    <!-- 행사 이름은 장식 없이 제목 위에 글자로만 둔다 -->
    <p
      class="relative mb-5 text-3xl font-bold tracking-wide"
      :class="xmas ? 'text-xmas-cream/80' : 'text-charcoal'"
    >
      {{ app.config?.eventName }}
    </p>
    <h1 class="relative mb-16 text-[13rem] leading-none font-extrabold tracking-tight">
      인생네컷
      <!-- 제목 오른쪽 아래에 손글씨로 덧쓴 인사 (시작 버튼과 겹치지 않는 높이) -->
      <span
        v-if="xmas"
        class="font-hand absolute -right-36 -bottom-10 -rotate-6 text-6xl font-normal tracking-normal text-[#ffd36b] drop-shadow-[0_3px_0_rgba(90,8,20,0.55)]"
      >
        Merry Christmas
      </span>
    </h1>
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
