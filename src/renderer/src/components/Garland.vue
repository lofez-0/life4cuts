<script setup lang="ts">
// 화면 위쪽에 걸리는 크리스마스 전구 줄 (1920px 폭 기준)
// 전선은 480px 간격의 고리 사이에 아래로 늘어지고, 전구는 그 전선 위의 점에 매달린다.
const COLORS = ['#ffd36b', '#7fd18b', '#ff8a7a', '#8fc7ff']
const SPAN = 480 // 고리 사이 간격
const HOOK_Y = 22 // 고리 높이
const CTRL_Y = 122 // 곡선 조절점 높이 (가운데가 (22+2*122+22)/4 = 72px 까지 처진다)

const wire = Array.from(
  { length: 1920 / SPAN },
  (_, k) => `Q ${k * SPAN + SPAN / 2} ${CTRL_Y} ${(k + 1) * SPAN} ${HOOK_Y}`
).join(' ')
const wirePath = `M0 ${HOOK_Y} ${wire}`

/** 전선 위 x 위치의 높이. 조절점이 구간 한가운데라 x 가 t 에 비례한다 */
function wireY(x: number): number {
  const t = (x % SPAN) / SPAN
  return (1 - t) ** 2 * HOOK_Y + 2 * (1 - t) * t * CTRL_Y + t ** 2 * HOOK_Y
}

const bulbs = Array.from({ length: 24 }, (_, i) => {
  const x = 40 + i * 80
  const y = wireY(x)
  return {
    x,
    y,
    color: COLORS[i % COLORS.length],
    duration: 1.6 + (i % 3) * 0.5,
    delay: i * 0.15
  }
})
</script>

<template>
  <svg
    class="pointer-events-none absolute top-0 left-0"
    width="1920"
    height="160"
    viewBox="0 0 1920 160"
    aria-hidden="true"
  >
    <defs>
      <filter id="bulb-glow" x="-100%" y="-100%" width="300%" height="300%">
        <feGaussianBlur stdDeviation="7" />
      </filter>
    </defs>
    <path :d="wirePath" fill="none" stroke="#1e5b3e" stroke-width="4" />
    <g v-for="(b, i) in bulbs" :key="i">
      <!-- 전구 둘레로 번지는 빛 -->
      <ellipse
        :cx="b.x"
        :cy="b.y + 24"
        rx="17"
        ry="21"
        :fill="b.color"
        opacity="0.55"
        filter="url(#bulb-glow)"
        :style="{ animation: `twinkle ${b.duration}s ease-in-out ${b.delay}s infinite` }"
      />
      <!-- 소켓: 전선에 붙어 있는 짧은 원통 -->
      <rect :x="b.x - 6" :y="b.y - 2" width="12" height="11" rx="2" fill="#173f2c" />
      <ellipse
        :cx="b.x"
        :cy="b.y + 24"
        rx="10"
        ry="15"
        :fill="b.color"
        :style="{ animation: `twinkle ${b.duration}s ease-in-out ${b.delay}s infinite` }"
      />
      <!-- 유리 전구의 반짝이는 부분 -->
      <ellipse :cx="b.x - 3.5" :cy="b.y + 17" rx="2.6" ry="5" fill="#ffffff" opacity="0.55" />
    </g>
  </svg>
</template>
