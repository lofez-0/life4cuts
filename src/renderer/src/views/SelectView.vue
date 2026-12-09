<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import PageShell from '@renderer/components/PageShell.vue'
import FramePreview from '@renderer/components/FramePreview.vue'
import { useSessionStore } from '@renderer/stores/session'

const session = useSessionStore()
const router = useRouter()

const frame = computed(() => session.frame!)
const need = computed(() => frame.value.photoCount)
const aspect = computed(() => frame.value.photoAspect)
const photos = computed(() => session.selectedShots.map((s) => s.bitmap))

// 사진 수와 비율에 맞춰 왼쪽 사진 목록 크기를 정한다
const cols = computed(() => (session.shots.length > 6 ? 4 : 3))
const thumbW = computed(() => {
  const rows = Math.ceil(session.shots.length / cols.value)
  const byWidth = (1000 - (cols.value - 1) * 24) / cols.value
  const byHeight = ((720 - (rows - 1) * 24) / rows) * aspect.value
  return Math.floor(Math.min(byWidth, byHeight))
})

function toggle(i: number): void {
  const at = session.selected.indexOf(i)
  if (at >= 0) session.selected.splice(at, 1)
  else if (session.selected.length < need.value) session.selected.push(i)
}
</script>

<template>
  <PageShell
    title="마음에 드는 사진을 골라주세요"
    :sub="`고른 순서대로 프레임에 들어가요 (${session.selected.length} / ${need})`"
    :step="3"
    :total-steps="5"
  >
    <div class="flex w-full items-center justify-center gap-20">
      <div class="grid gap-6" :style="{ gridTemplateColumns: `repeat(${cols}, ${thumbW}px)` }">
        <button
          v-for="(shot, i) in session.shots"
          :key="i"
          class="relative overflow-hidden rounded-2xl transition-transform duration-150 active:scale-95"
          :class="session.selected.includes(i) ? 'ring-[6px] ring-accent ring-offset-4' : ''"
          :style="{ width: `${thumbW}px`, aspectRatio: String(aspect) }"
          @click="toggle(i)"
        >
          <img :src="shot.url" class="h-full w-full object-cover" />
          <span
            v-if="session.selected.includes(i)"
            class="absolute top-3 left-3 flex h-14 w-14 items-center justify-center rounded-full bg-accent text-3xl font-extrabold text-white"
          >
            {{ session.selected.indexOf(i) + 1 }}
          </span>
        </button>
      </div>

      <FramePreview :frame="frame" :photos="photos" :height="720" />
    </div>

    <template #footer>
      <button
        class="btn-ghost"
        :disabled="session.selected.length === 0"
        @click="session.selected = []"
      >
        다시 고르기
      </button>
      <button
        class="btn"
        :disabled="session.selected.length !== need"
        @click="router.push('/filter')"
      >
        다음
      </button>
    </template>
  </PageShell>
</template>
