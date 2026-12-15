<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import PageShell from '@renderer/components/PageShell.vue'
import FramePreview from '@renderer/components/FramePreview.vue'
import { useAppStore } from '@renderer/stores/app'
import { useSessionStore } from '@renderer/stores/session'

const app = useAppStore()
const session = useSessionStore()
const router = useRouter()

// 프레임이 많아지면 작게 보여서 한 화면에 들어가게 한다.
// 5개부터는 두 줄 격자(6개까지 3칸, 8개까지 4칸)로 놓고 카드 여백과 글자를 줄인다.
const many = computed(() => app.frames.length > 4)
const previewHeight = computed(() => {
  const n = app.frames.length
  return n <= 3 ? 520 : n <= 4 ? 440 : 262
})
const gridClass = computed(() =>
  many.value
    ? `grid ${app.frames.length <= 6 ? 'grid-cols-3' : 'grid-cols-4'} gap-x-20 gap-y-4`
    : 'flex flex-wrap items-end justify-center gap-x-16 gap-y-6'
)

function next(): void {
  if (!session.frame) return
  router.push(app.config?.print.enabled ? '/copies' : '/capture')
}
</script>

<template>
  <PageShell title="프레임을 골라주세요" :step="1" :total-steps="5">
    <div :class="gridClass">
      <button
        v-for="f in app.frames"
        :key="f.id"
        class="flex flex-col items-center rounded-3xl border-2 transition-all duration-200"
        :class="[
          many ? 'gap-3 px-6 py-5' : 'gap-6 p-8',
          session.frameId === f.id
            ? 'scale-105 border-accent bg-surface-soft'
            : 'border-transparent active:scale-95'
        ]"
        @click="session.frameId = f.id"
      >
        <FramePreview :frame="f" :height="previewHeight" />
        <span class="font-bold" :class="many ? 'text-2xl' : 'text-3xl'">{{ f.name }}</span>
        <span class="text-body" :class="many ? '-mt-2 text-lg' : '-mt-4 text-xl'">
          사진 {{ f.photoCount }}장
        </span>
      </button>
    </div>

    <template #footer>
      <button class="btn-ghost" @click="router.replace('/')">처음으로</button>
      <button class="btn" :disabled="!session.frame" @click="next">다음</button>
    </template>
  </PageShell>
</template>
