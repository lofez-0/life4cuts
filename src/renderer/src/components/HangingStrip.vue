<script setup lang="ts">
// 크리스마스 시작 화면의 전구 줄에 집게로 매달린 네컷 사진 스트립 장식.
// 실제 사진 대신 칸마다 작은 그림을 넣고, 매달린 점을 축으로 천천히 흔들린다.
type Doodle = 'star' | 'tree' | 'heart' | 'snowman' | 'gift'

const props = withDefaults(
  defineProps<{
    /** 매달린 점(줄 위)의 x, y (1920x1080 화면 기준) */
    x: number
    y: number
    /** 기본으로 기울어진 각도 (도) */
    tilt?: number
    /** 흔들림을 엇갈리게 하는 지연 (초) */
    delay?: number
    doodles: Doodle[]
  }>(),
  { tilt: 0, delay: 0 }
)

const W = 150
const STRING = 64

const BACKS = [
  'linear-gradient(160deg, #2f4d40, #18271f)',
  'linear-gradient(160deg, #3d2c4c, #1d1626)',
  'linear-gradient(160deg, #4d2c2c, #261414)',
  'linear-gradient(160deg, #2c3d4d, #151d26)'
]

/** 별 꼭짓점 (가운데 65,48) */
const starPoints = Array.from({ length: 10 }, (_, i) => {
  const a = -Math.PI / 2 + (i * Math.PI) / 5
  const r = i % 2 === 0 ? 24 : 10
  return `${(65 + Math.cos(a) * r).toFixed(1)},${(48 + Math.sin(a) * r).toFixed(1)}`
}).join(' ')

const slots = props.doodles.map((d, i) => ({ d, back: BACKS[i % BACKS.length] }))
</script>

<template>
  <div
    class="strip-swing pointer-events-none absolute"
    :style="{
      left: `${x - W / 2}px`,
      top: `${y}px`,
      width: `${W}px`,
      transformOrigin: `${W / 2}px 0`,
      '--tilt': `${tilt}deg`,
      animationDelay: `${delay}s`
    }"
    aria-hidden="true"
  >
    <!-- 끈과 나무 집게 -->
    <div class="mx-auto w-[2px] bg-[#f3e2c4]/80" :style="{ height: `${STRING}px` }" />
    <div class="relative z-10 mx-auto -mt-1 h-7 w-[18px] rounded-[3px] bg-[#c9965f]">
      <div class="absolute inset-x-[7px] top-1 bottom-1 bg-[#9c6d3f]" />
    </div>
    <div
      class="-mt-3 rounded-[3px] bg-xmas-cream px-[10px] pt-[12px] shadow-[0_14px_28px_rgba(40,0,8,0.38)]"
    >
      <div
        v-for="(s, i) in slots"
        :key="i"
        class="mb-[8px] overflow-hidden rounded-[2px]"
        :style="{ background: s.back }"
      >
        <svg width="130" height="97" viewBox="0 0 130 97" class="block">
          <polygon v-if="s.d === 'star'" :points="starPoints" fill="#ffd36b" />
          <g v-else-if="s.d === 'tree'">
            <polygon points="65,20 42,72 88,72" fill="#7fd18b" />
            <rect x="60" y="72" width="10" height="10" fill="#c9965f" />
            <circle cx="58" cy="56" r="3.5" fill="#ff8a7a" />
            <circle cx="72" cy="46" r="3.5" fill="#ffd36b" />
          </g>
          <path
            v-else-if="s.d === 'heart'"
            d="M65 74 C38 56 40 30 56 30 C61 30 64 33 65 37 C66 33 69 30 74 30 C90 30 92 56 65 74 Z"
            fill="#ff8a7a"
          />
          <g v-else-if="s.d === 'snowman'">
            <circle cx="65" cy="62" r="17" fill="#fff6e6" />
            <circle cx="65" cy="35" r="12" fill="#fff6e6" />
            <circle cx="61" cy="33" r="1.8" fill="#2a1a1a" />
            <circle cx="69" cy="33" r="1.8" fill="#2a1a1a" />
            <path d="M65 37 l7 2 -7 1 z" fill="#ff9a4a" />
            <rect x="53" y="44" width="24" height="5" rx="2" fill="#c8102e" />
          </g>
          <g v-else-if="s.d === 'gift'">
            <rect x="45" y="40" width="40" height="34" rx="2" fill="#ff8a7a" />
            <rect x="62" y="40" width="6" height="34" fill="#fff6e6" />
            <rect x="45" y="52" width="40" height="6" fill="#fff6e6" />
            <path d="M65 40 C55 26 46 34 58 40 Z M65 40 C75 26 84 34 72 40 Z" fill="#fff6e6" />
          </g>
        </svg>
      </div>
      <p class="font-hand text-center text-[22px] leading-[38px] text-xmas-red-deep">Merry X-mas</p>
    </div>
  </div>
</template>
