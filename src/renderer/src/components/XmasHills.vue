<script setup lang="ts">
// 크리스마스 시작 화면 아래쪽의 눈 덮인 언덕과 전나무 (1920px 폭 기준, 화면 아래 480px).
// 가운데(제목·시작 버튼 아래)는 낮게 비워 두고, 나무는 양옆에만 세운다.
const H = 480

type Tree = { x: number; base: number; h: number; dark: boolean }
const TREES: Tree[] = [
  { x: 95, base: 255, h: 250, dark: true },
  { x: 225, base: 258, h: 185, dark: false },
  { x: 345, base: 272, h: 130, dark: true },
  { x: 455, base: 288, h: 90, dark: false },
  { x: 1478, base: 284, h: 88, dark: false },
  { x: 1580, base: 266, h: 135, dark: true },
  { x: 1700, base: 252, h: 190, dark: false },
  { x: 1830, base: 248, h: 260, dark: true }
]

const fx = (n: number): string => n.toFixed(1)

/** 나무 한 그루: 세 층의 가지, 층마다 얹힌 눈, 줄기, 작은 전구 */
const trees = TREES.map((t, ti) => {
  const tiers = [0, 1, 2].map((k) => {
    const top = t.base - t.h + k * t.h * 0.24
    const bottom = top + t.h * 0.42
    const hw = t.h * (0.2 + k * 0.085)
    const capY = top + (bottom - top) * 0.42
    const capHw = hw * 0.42
    return {
      body: `M${fx(t.x)} ${fx(top)} L${fx(t.x - hw)} ${fx(bottom)} L${fx(t.x + hw)} ${fx(bottom)} Z`,
      // 층 꼭대기에 얹힌 눈: 아래 끝이 물결 모양
      cap:
        `M${fx(t.x)} ${fx(top)} L${fx(t.x - capHw)} ${fx(capY)} ` +
        `Q${fx(t.x - capHw * 0.5)} ${fx(capY + 7)} ${fx(t.x)} ${fx(capY - 1)} ` +
        `Q${fx(t.x + capHw * 0.5)} ${fx(capY + 7)} ${fx(t.x + capHw)} ${fx(capY)} Z`,
      bottom,
      hw
    }
  })
  const last = tiers[2]
  const trunkW = t.h * 0.08
  // 전구는 아래 두 층에 하나씩, 층 가운데보다 조금 아래에 엇갈려 단다
  const lights = [1, 2].map((k) => {
    const tier = tiers[k]
    const side = (ti + k) % 2 === 0 ? -1 : 1
    return {
      x: t.x + side * tier.hw * 0.38,
      y: tier.bottom - t.h * 0.07,
      color: ['#ffd36b', '#ff8a7a', '#8fc7ff'][(ti + k) % 3],
      delay: (ti * 0.37 + k * 0.6) % 2
    }
  })
  return {
    fill: t.dark ? '#173f2c' : '#1e5b3e',
    tiers,
    trunk: { x: t.x - trunkW / 2, y: last.bottom - 4, w: trunkW, h: t.h * 0.12 },
    lights,
    r: Math.max(3, t.h * 0.022)
  }
})
</script>

<template>
  <svg
    class="pointer-events-none absolute bottom-0 left-0"
    width="1920"
    :height="H"
    :viewBox="`0 0 1920 ${H}`"
    aria-hidden="true"
  >
    <!-- 뒤 언덕 (그늘진 눈) -->
    <path
      d="M0 230 C300 180 600 290 960 300 S1600 190 1920 220 L1920 480 L0 480 Z"
      fill="#f2dcc6"
    />
    <g v-for="(t, i) in trees" :key="i">
      <rect :x="t.trunk.x" :y="t.trunk.y" :width="t.trunk.w" :height="t.trunk.h" fill="#4a2318" />
      <g v-for="(tier, k) in t.tiers" :key="k">
        <path :d="tier.body" :fill="t.fill" />
        <path :d="tier.cap" fill="#fff6e6" />
      </g>
      <circle
        v-for="(l, k) in t.lights"
        :key="`l${k}`"
        :cx="l.x"
        :cy="l.y"
        :r="t.r"
        :fill="l.color"
        :style="{ animation: `twinkle 2.2s ease-in-out ${l.delay}s infinite` }"
      />
    </g>
    <!-- 앞 언덕 (나무 밑동을 덮는 밝은 눈) -->
    <path
      d="M0 330 C400 262 700 372 1000 362 S1600 292 1920 342 L1920 480 L0 480 Z"
      fill="#fff6e6"
    />
    <!-- 앞 언덕 위에 살짝 비치는 그늘 -->
    <path
      d="M0 330 C400 262 700 372 1000 362 S1600 292 1920 342"
      fill="none"
      stroke="#f0d6bd"
      stroke-width="6"
      opacity="0.7"
    />
    <!-- 양쪽 모서리의 가까운 눈 더미 (끝이 눈밭으로 부드럽게 이어진다) -->
    <path d="M0 402 C140 368 330 376 520 444 Q600 472 700 480 L0 480 Z" fill="#fffaf2" />
    <path d="M1920 396 C1760 362 1560 378 1380 446 Q1300 472 1200 480 L1920 480 Z" fill="#fffaf2" />
  </svg>
</template>
