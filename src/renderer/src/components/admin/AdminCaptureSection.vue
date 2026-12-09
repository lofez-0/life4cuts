<script setup lang="ts">
import { computed } from 'vue'
import { isVirtualCamera, orderCameras, type CameraDevice } from '@shared/camera'
import type { AppConfig } from '@shared/types'

/** 관리자 설정: 카메라 / 촬영 */
const form = defineModel<AppConfig>('form', { required: true })
const props = defineProps<{ cameras: CameraDevice[] }>()

/** "자동" 으로 두면 지금 쓰일 카메라 */
const autoCamera = computed(() => orderCameras(props.cameras, '')[0]?.label)
</script>

<template>
  <section class="space-y-4 rounded-3xl border border-hairline bg-canvas p-7">
    <h2 class="text-xl font-extrabold">카메라 / 촬영</h2>
    <label class="block">
      <span class="mb-1 block text-sm font-bold text-charcoal">카메라</span>
      <select v-model="form.camera.label" class="field">
        <option value="">자동 (내장/USB 카메라 우선)</option>
        <option v-for="c in cameras" :key="c.deviceId" :value="c.label">
          {{ c.label }}{{ isVirtualCamera(c.label) ? ' · 가상' : '' }}
        </option>
        <option
          v-if="form.camera.label && !cameras.some((c) => c.label === form.camera.label)"
          :value="form.camera.label"
        >
          {{ form.camera.label }} (연결 안 됨)
        </option>
      </select>
      <span v-if="!form.camera.label" class="mt-1 block text-sm text-body">
        지금 쓰일 카메라: <b class="text-ink">{{ autoCamera ?? '없음' }}</b>
      </span>
    </label>
    <div class="grid grid-cols-2 gap-3">
      <label class="block">
        <span class="mb-1 block text-sm font-bold text-charcoal">촬영 장수 (4~10)</span>
        <input v-model.number="form.capture.shots" type="number" class="field" />
      </label>
      <label class="block">
        <span class="mb-1 block text-sm font-bold text-charcoal">카운트다운(초)</span>
        <input v-model.number="form.capture.countdownSec" type="number" class="field" />
      </label>
    </div>
    <label class="flex items-center gap-3">
      <input v-model="form.camera.mirror" type="checkbox" class="h-5 w-5" />
      <span>좌우 반전 (거울처럼 보이기)</span>
    </label>
    <label class="flex items-center gap-3">
      <input v-model="form.capture.liveVideo" type="checkbox" class="h-5 w-5" />
      <span>
        프레임 영상 만들기
        <span class="text-sm text-body">
          — 완성 사진 프레임 안에서 칸마다 찍기 직전 2초가 움직이다 사진으로 멈추는 영상</span
        >
      </span>
    </label>
    <label class="flex items-center gap-3">
      <input v-model="form.capture.timelapse" type="checkbox" class="h-5 w-5" />
      <span>
        촬영 영상 만들기
        <span class="text-sm text-body">
          — 촬영하는 동안의 모습을 약 6초로 빨리 감은 영상을 QR 로 함께 줍니다</span
        >
      </span>
    </label>
  </section>
</template>
