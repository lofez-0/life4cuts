<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import PageShell from '@renderer/components/PageShell.vue'
import FramePreview from '@renderer/components/FramePreview.vue'
import { FILTERS, findFilter } from '@renderer/lib/filters'
import { useSessionStore } from '@renderer/stores/session'

const session = useSessionStore()
const router = useRouter()

const frame = computed(() => session.frame!)
const photos = computed(() => session.selectedShots.map((s) => s.bitmap))
const sample = computed(() => session.selectedShots[0]?.url)
const filterCss = computed(() => findFilter(session.filterId).css)
</script>

<template>
  <PageShell title="필터를 골라주세요" sub="사진 색감을 바꿀 수 있어요" :step="4" :total-steps="5">
    <div class="flex w-full items-center justify-center gap-24">
      <div class="grid grid-cols-3 gap-8">
        <button
          v-for="f in FILTERS"
          :key="f.id"
          class="flex flex-col items-center gap-4 rounded-3xl border-2 p-4 transition-all duration-150 active:scale-95"
          :class="
            session.filterId === f.id ? 'border-accent bg-surface-soft' : 'border-transparent'
          "
          @click="session.filterId = f.id"
        >
          <div class="h-48 w-48 overflow-hidden rounded-2xl bg-surface-soft">
            <img
              v-if="sample"
              :src="sample"
              class="h-full w-full object-cover"
              :style="{ filter: f.css }"
            />
          </div>
          <span class="text-2xl font-bold">{{ f.name }}</span>
        </button>
      </div>

      <FramePreview :frame="frame" :photos="photos" :filter-css="filterCss" :height="740" />
    </div>

    <template #footer>
      <button class="btn-ghost" @click="router.back()">이전</button>
      <button class="btn" @click="router.replace('/done')">완성하기</button>
    </template>
  </PageShell>
</template>
