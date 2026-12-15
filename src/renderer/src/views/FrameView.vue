<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import PageShell from '@renderer/components/PageShell.vue'
import FramePreview from '@renderer/components/FramePreview.vue'
import { useAppStore } from '@renderer/stores/app'
import { useSessionStore } from '@renderer/stores/session'

const app = useAppStore()
const session = useSessionStore()
const router = useRouter()

// 프레임은 한 화면에 3개씩 크게 보여 주고, 화살표·점·밀기로 페이지를 넘긴다.
const PER_PAGE = 3
const SWIPE_PX = 80

const pageCount = computed(() => Math.max(1, Math.ceil(app.frames.length / PER_PAGE)))
// 이미 고른 프레임이 있으면(뒤로 왔을 때) 그 프레임이 있는 페이지부터 보여 준다
const picked = app.frames.findIndex((f) => f.id === session.frameId)
const page = ref(picked >= 0 ? Math.floor(picked / PER_PAGE) : 0)
const direction = ref<'next' | 'prev'>('next')

watch(pageCount, (n) => {
  if (page.value > n - 1) page.value = n - 1
})

const visible = computed(() =>
  app.frames.slice(page.value * PER_PAGE, page.value * PER_PAGE + PER_PAGE)
)

function go(to: number): void {
  if (to < 0 || to >= pageCount.value || to === page.value) return
  direction.value = to > page.value ? 'next' : 'prev'
  page.value = to
}

// 밀기: 손가락(또는 마우스)을 누른 곳과 뗀 곳의 가로 거리로 판단한다
// 밀어서 넘겼을 때는 뒤따르는 click 으로 프레임이 골라지지 않게 막는다
let startX: number | null = null
let swiped = false
function onDown(e: PointerEvent): void {
  startX = e.clientX
  swiped = false
}
function onUp(e: PointerEvent): void {
  if (startX === null) return
  const dx = e.clientX - startX
  startX = null
  if (Math.abs(dx) < SWIPE_PX) return
  swiped = true
  go(page.value + (dx < 0 ? 1 : -1))
}
function pick(id: string): void {
  if (swiped) return
  session.frameId = id
}

function next(): void {
  if (!session.frame) return
  router.push(app.config?.print.enabled ? '/copies' : '/capture')
}
</script>

<template>
  <PageShell title="프레임을 골라주세요" :step="1" :total-steps="5">
    <div
      class="flex h-full w-full touch-pan-y flex-col items-center justify-center gap-8 select-none"
      @pointerdown="onDown"
      @pointerup="onUp"
      @pointercancel="startX = null"
    >
      <div class="flex w-full items-center justify-center gap-10">
        <button
          v-if="pageCount > 1"
          class="pager-arrow"
          :class="page === 0 && 'invisible'"
          aria-label="이전 프레임"
          @click="go(page - 1)"
        >
          <svg
            viewBox="0 0 24 24"
            class="h-12 w-12"
            fill="none"
            stroke="currentColor"
            stroke-width="2.5"
          >
            <path d="M15 5l-7 7 7 7" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </button>

        <div class="relative flex min-w-0 flex-1 justify-center overflow-hidden py-6">
          <Transition :name="`frame-page-${direction}`" mode="out-in">
            <div :key="page" class="flex items-end justify-center gap-x-16">
              <button
                v-for="f in visible"
                :key="f.id"
                class="flex flex-col items-center gap-6 rounded-3xl border-2 p-8 transition-all duration-200"
                :class="
                  session.frameId === f.id
                    ? 'scale-105 border-accent bg-surface-soft'
                    : 'border-transparent active:scale-95'
                "
                @click="pick(f.id)"
              >
                <FramePreview :frame="f" :height="520" />
                <span class="text-3xl font-bold">{{ f.name }}</span>
                <span class="-mt-4 text-xl text-body">사진 {{ f.photoCount }}장</span>
              </button>
            </div>
          </Transition>
        </div>

        <button
          v-if="pageCount > 1"
          class="pager-arrow"
          :class="page === pageCount - 1 && 'invisible'"
          aria-label="다음 프레임"
          @click="go(page + 1)"
        >
          <svg
            viewBox="0 0 24 24"
            class="h-12 w-12"
            fill="none"
            stroke="currentColor"
            stroke-width="2.5"
          >
            <path d="M9 5l7 7-7 7" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </button>
      </div>

      <div v-if="pageCount > 1" class="flex items-center gap-4">
        <button
          v-for="i in pageCount"
          :key="i"
          class="h-4 rounded-full transition-all duration-300"
          :class="i - 1 === page ? 'w-12 bg-accent' : 'w-4 bg-hairline-strong'"
          :aria-label="`${i}쪽`"
          @click="go(i - 1)"
        />
      </div>
    </div>

    <template #footer>
      <button class="btn-ghost" @click="router.replace('/')">처음으로</button>
      <button class="btn" :disabled="!session.frame" @click="next">다음</button>
    </template>
  </PageShell>
</template>

<style scoped>
.pager-arrow {
  display: flex;
  height: 6rem;
  width: 6rem;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  border-radius: 9999px;
  border: 1px solid var(--color-hairline-strong);
  background: var(--color-canvas);
  color: var(--color-ink);
  transition: transform 150ms;
}
.pager-arrow:active {
  transform: scale(0.94);
}

.frame-page-next-enter-active,
.frame-page-next-leave-active,
.frame-page-prev-enter-active,
.frame-page-prev-leave-active {
  transition:
    transform 220ms ease,
    opacity 220ms ease;
}
.frame-page-next-enter-from,
.frame-page-prev-leave-to {
  transform: translateX(80px);
  opacity: 0;
}
.frame-page-next-leave-to,
.frame-page-prev-enter-from {
  transform: translateX(-80px);
  opacity: 0;
}
</style>
