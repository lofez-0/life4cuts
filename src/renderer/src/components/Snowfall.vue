<script setup lang="ts">
// 화면 위로 천천히 내리는 눈. 터치를 막지 않게 pointer-events 를 끈다.
// 위치·속도는 매번 같게(결정적으로) 만들어서 화면이 바뀔 때 눈이 튀어 보이지 않게 한다.
const props = withDefaults(defineProps<{ count?: number; color?: string; size?: number }>(), {
  count: 36,
  color: '#c9d6e2',
  size: 9
})

const flakes = Array.from({ length: props.count }, (_, i) => {
  const duration = 8 + (i % 7) * 2.2
  return {
    left: (i * 137.5) % 1920,
    size: 4 + (i % 4) * (props.size / 4),
    opacity: 0.35 + (i % 5) * 0.12,
    duration,
    delay: -((i * 1.7) % duration)
  }
})
</script>

<template>
  <div class="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
    <i
      v-for="(f, i) in flakes"
      :key="i"
      class="absolute -top-5 rounded-full"
      :style="{
        left: `${f.left}px`,
        width: `${f.size}px`,
        height: `${f.size}px`,
        background: color,
        opacity: f.opacity,
        animation: `snow-fall ${f.duration}s linear ${f.delay}s infinite`
      }"
    />
  </div>
</template>
