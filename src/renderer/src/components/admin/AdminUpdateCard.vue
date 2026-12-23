<script setup lang="ts">
import { computed } from 'vue'
import { updateStateText, type UpdateStatus } from '@shared/update'

/** 관리자 화면 아래쪽: 지금 버전과 자동 업데이트 상태 */
const props = defineProps<{
  update: UpdateStatus | null
  /** "새 버전 확인"을 누른 직후 (버튼을 잠깐 비활성화한다) */
  checking: boolean
}>()
defineEmits<{ check: [] }>()

const text = computed(() =>
  props.update ? updateStateText(props.update.state) : '버전 정보를 불러오는 중...'
)
const phase = computed(() => props.update?.state.phase)
/** 새 버전을 내려받아 둔 상태 (앱을 끄거나 다시 시작하면 설치된다) */
const ready = computed(() => phase.value === 'ready')
/** 이미 확인·내려받기 중이거나, 자동 업데이트를 쓸 수 없는 실행 방식 */
const checkDisabled = computed(
  () =>
    props.checking ||
    phase.value === 'checking' ||
    phase.value === 'downloading' ||
    phase.value === 'disabled'
)

// 받아 둔 버전이 있으면 "앱 다시 시작"이 설치까지 한다 (main 의 restartApp)
async function installNow(): Promise<void> {
  if (confirm('앱을 끄고 새 버전을 설치할까요? 설치가 끝나면 앱이 다시 켜집니다.'))
    await window.kiosk.relaunch()
}
</script>

<template>
  <section
    class="mt-6 flex flex-wrap items-center gap-3 rounded-3xl border border-hairline bg-canvas p-7"
  >
    <div class="min-w-0">
      <p class="text-base">
        <b>프로그램 버전 {{ update?.appVersion ?? '...' }}</b>
      </p>
      <p class="text-sm" :class="ready ? 'font-bold text-green-700' : 'text-charcoal'">
        {{ text }}
      </p>
    </div>
    <button v-if="ready" class="btn-sm ml-auto" @click="installNow">지금 설치</button>
    <button v-else class="btn-sm-ghost ml-auto" :disabled="checkDisabled" @click="$emit('check')">
      새 버전 확인
    </button>
  </section>
</template>
