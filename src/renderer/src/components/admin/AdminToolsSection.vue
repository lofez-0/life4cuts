<script setup lang="ts">
/** 관리자 화면 맨 아래 도구 모음 (폴더 열기, 프레임 다시 불러오기, 앱 다시 시작/종료) */
defineProps<{
  /** 프레임 다시 불러오기 결과 문구 (없으면 빈 문자열) */
  framesMessage: string
}>()
defineEmits<{ reloadFrames: []; refresh: [] }>()

const openPath = (which: 'save' | 'logs' | 'frames'): void => void window.kiosk.openPath(which)
const relaunch = (): void => void window.kiosk.relaunch()

async function quitApp(): Promise<void> {
  if (confirm('앱을 종료할까요?')) await window.kiosk.quit()
}
</script>

<template>
  <section
    class="mt-6 flex flex-wrap items-center gap-3 rounded-3xl border border-hairline bg-canvas p-7"
  >
    <button class="btn-sm-ghost" @click="openPath('save')">사진 폴더 열기</button>
    <button class="btn-sm-ghost" @click="openPath('logs')">로그 폴더 열기</button>
    <button class="btn-sm-ghost" @click="openPath('frames')">사용자 프레임 폴더 열기</button>
    <button class="btn-sm-ghost" @click="$emit('reloadFrames')">프레임 다시 불러오기</button>
    <button class="btn-sm-ghost" @click="$emit('refresh')">상태 새로고침</button>
    <span v-if="framesMessage" class="text-sm font-bold text-green-700">{{ framesMessage }}</span>
    <div class="ml-auto flex gap-3">
      <button class="btn-sm-ghost" @click="relaunch">앱 다시 시작</button>
      <button class="btn-sm bg-red-600" @click="quitApp">앱 종료</button>
    </div>
  </section>
</template>
