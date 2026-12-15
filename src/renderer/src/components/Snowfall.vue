<script setup lang="ts">
// 화면 뒤쪽에서 천천히 내리는 눈. 터치를 막지 않게 pointer-events 를 끈다.
// 쓰는 쪽에서 이 컴포넌트를 내용보다 먼저 두고, 내용은 relative 로 띄워 눈이 내용 뒤로 지나가게 한다.
//
// 깊이감을 주려고 세 가지를 섞는다.
// - 먼 눈: 작고 흐리고 느리다
// - 가까운 눈: 크고 또렷하다
// - 눈 결정: 여섯 갈래 결정이 천천히 돌며 내린다
// 모두 좌우로 흔들리며 떨어진다. 위치·속도는 매번 같게(결정적으로) 만들어서 화면이 바뀔 때 눈이 튀어 보이지 않게 한다.
const props = withDefaults(defineProps<{ count?: number; color?: string; size?: number }>(), {
  count: 36,
  color: '#c9d6e2',
  size: 9
})

/** 0~1 사이의 고정된 난수 (같은 i, k 면 늘 같은 값) */
function rand(i: number, k: number): number {
  const x = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453
  return x - Math.floor(x)
}

type Kind = 'far' | 'near' | 'crystal'

const scale = props.size / 9

const flakes = Array.from({ length: props.count }, (_, i) => {
  const kind: Kind = i % 4 === 3 ? 'crystal' : i % 2 === 0 ? 'far' : 'near'
  const r = (k: number): number => rand(i, k)
  const duration = kind === 'far' ? 17 + r(1) * 7 : kind === 'near' ? 9 + r(1) * 4 : 12 + r(1) * 6
  const size =
    (kind === 'far' ? 3 + r(2) * 2.5 : kind === 'near' ? 6 + r(2) * 4 : 18 + r(2) * 12) * scale
  return {
    kind,
    // 화면 폭 전체에 고르게 퍼지게 황금각 간격을 쓰고, 조금씩 흔든다
    left: ((i * 137.5 + r(3) * 60) % 1960) - 20,
    size,
    opacity: kind === 'far' ? 0.35 + r(4) * 0.2 : 0.7 + r(4) * 0.25,
    blur: kind === 'far' ? 1.5 : 0,
    duration,
    delay: -(r(5) * duration),
    sway: 14 + r(6) * 36,
    swayDuration: 2.8 + r(7) * 3.4,
    spin: (8 + r(8) * 8) * (r(9) > 0.5 ? 1 : -1)
  }
})

/** 여섯 갈래 눈 결정 (가운데가 0,0 인 24x24 상자). 갈래마다 잔가지 두 쌍 */
const crystalPath = Array.from({ length: 6 }, (_, k) => {
  const a = (k * Math.PI) / 3
  const p = (len: number, off = 0): string => {
    const x = Math.cos(a + off) * len
    const y = Math.sin(a + off) * len
    return `${x.toFixed(2)} ${y.toFixed(2)}`
  }
  // 갈래 위 한 점(len)에서 양옆으로 뻗는 잔가지
  const twig = (len: number, twigLen: number): string => {
    const bx = Math.cos(a) * len
    const by = Math.sin(a) * len
    const side = (s: number): string =>
      `M${bx.toFixed(2)} ${by.toFixed(2)} L${(bx + Math.cos(a + s) * twigLen).toFixed(2)} ${(by + Math.sin(a + s) * twigLen).toFixed(2)}`
    return `${side(Math.PI / 4)} ${side(-Math.PI / 4)}`
  }
  return `M0 0 L${p(10.5)} ${twig(4.5, 3.6)} ${twig(7.5, 2.6)}`
}).join(' ')
</script>

<template>
  <div class="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
    <div
      v-for="(f, i) in flakes"
      :key="i"
      class="snow-fall absolute top-0"
      :style="{
        left: `${f.left}px`,
        opacity: f.opacity,
        animationDuration: `${f.duration}s`,
        animationDelay: `${f.delay}s`
      }"
    >
      <div
        class="snow-sway"
        :style="{
          '--sway': `${f.sway}px`,
          animationDuration: `${f.swayDuration}s`,
          animationDelay: `${f.delay}s`
        }"
      >
        <svg
          v-if="f.kind === 'crystal'"
          class="snow-spin block"
          :width="f.size"
          :height="f.size"
          viewBox="-12 -12 24 24"
          :style="{
            animationDuration: `${Math.abs(f.spin)}s`,
            animationDirection: f.spin < 0 ? 'reverse' : 'normal'
          }"
        >
          <path
            :d="crystalPath"
            fill="none"
            :stroke="color"
            stroke-width="1.6"
            stroke-linecap="round"
          />
          <circle r="1.6" :fill="color" />
        </svg>
        <i
          v-else
          class="block rounded-full"
          :style="{
            width: `${f.size}px`,
            height: `${f.size}px`,
            background: color,
            filter: f.blur ? `blur(${f.blur}px)` : undefined
          }"
        />
      </div>
    </div>
  </div>
</template>
