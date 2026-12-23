<script setup lang="ts">
import { computed } from 'vue'
import { MAX_PRINTERS } from '@shared/config'
import type { AppConfig, CheckResult, PrinterHealth, PrinterInfo } from '@shared/types'
import AdminCheckResult from '@renderer/components/admin/AdminCheckResult.vue'

/** 관리자 설정: 인쇄 (프린터 고르기, 장수, 테스트 인쇄) */
const form = defineModel<AppConfig>('form', { required: true })
defineProps<{
  printers: PrinterInfo[]
  printerHealth: PrinterHealth[]
  /** 다른 테스트가 진행 중인지 (진행 중인 테스트 이름, 없으면 빈 문자열) */
  busy: string
  /** 테스트 인쇄 결과 */
  result: CheckResult | null
}>()
defineEmits<{ testPrint: [] }>()

/** 프린터 칸 i 에 고른 이름 (빈 문자열 = 1번은 Windows 기본 프린터, 나머지는 사용 안 함) */
function printerAt(i: number): string {
  return form.value.print.printers[i] ?? ''
}
/** 보여줄 칸 수: 고른 프린터 + 다음 빈 칸 하나 (빈 칸이 상한만큼 늘어서지 않게) */
const slotCount = computed(() => Math.min(form.value.print.printers.length + 1, MAX_PRINTERS))
function setPrinterAt(i: number, name: string): void {
  const list = Array.from({ length: MAX_PRINTERS }, (_, k) => printerAt(k))
  list[i] = name
  // 빈 칸은 빼고 앞으로 당긴다 (저장할 때 설정에서도 같은 정리를 한다)
  form.value.print.printers = list.filter(Boolean)
}
</script>

<template>
  <section class="space-y-4 rounded-3xl border border-hairline bg-canvas p-7">
    <h2 class="text-xl font-extrabold">인쇄</h2>
    <label class="flex items-center gap-3">
      <input v-model="form.print.enabled" type="checkbox" class="h-5 w-5" />
      <span>인쇄 사용</span>
    </label>
    <div class="space-y-2">
      <span class="block text-sm font-bold text-charcoal">
        프린터 (최대 {{ MAX_PRINTERS }}대. 고르면 다음 칸이 나타나요. 장마다 가장 먼저 비는 프린터로
        나눠 보내니 실제 프린터에 번호 스티커를 붙여 주세요)
      </span>
      <label v-for="i in slotCount" :key="i" class="flex items-center gap-3">
        <span class="w-16 shrink-0 font-bold">{{ i }}번</span>
        <select
          class="field"
          :value="printerAt(i - 1)"
          @change="setPrinterAt(i - 1, ($event.target as HTMLSelectElement).value)"
        >
          <option value="">{{ i === 1 ? 'Windows 기본 프린터' : '사용 안 함' }}</option>
          <option v-for="p in printers" :key="p.name" :value="p.name">
            {{ p.displayName }}
          </option>
        </select>
      </label>
      <ul v-if="printerHealth.length" class="space-y-1 rounded-xl bg-surface-soft p-3 text-sm">
        <li v-for="h in printerHealth" :key="h.no" class="flex justify-between gap-3">
          <span class="truncate">{{ h.no }}번 {{ h.name }}</span>
          <span class="shrink-0 font-bold" :class="h.ok ? 'text-green-700' : 'text-red-600'">
            {{ h.ok ? '사용 가능' : '확인 필요' }}{{ h.status ? ` (${h.status})` : ''
            }}{{ h.jobs !== null ? ` · 대기 ${h.jobs}건` : '' }}
          </span>
        </li>
      </ul>
    </div>
    <label class="block">
      <span class="mb-1 block text-sm font-bold text-charcoal"
        >1장 인쇄 시간(초) — 테스트 인쇄로 재서 넣으면 더 고르게 나눠요</span
      >
      <input v-model.number="form.print.secPerSheet" type="number" class="field" />
    </label>
    <div class="grid grid-cols-2 gap-3">
      <label class="block">
        <span class="mb-1 block text-sm font-bold text-charcoal">최대 인쇄 장수</span>
        <input v-model.number="form.print.maxCopies" type="number" class="field" />
      </label>
      <label class="block">
        <span class="mb-1 block text-sm font-bold text-charcoal">기본 인쇄 장수</span>
        <input v-model.number="form.print.defaultCopies" type="number" class="field" />
      </label>
    </div>
    <div class="flex items-center gap-3">
      <!-- 누르면 지금 화면의 설정을 먼저 저장한 뒤 인쇄한다 -->
      <button class="btn-sm" :disabled="!!busy" @click="$emit('testPrint')">
        {{ busy === 'print' ? '인쇄 중...' : '저장 후 테스트 인쇄 (프린터마다 1장)' }}
      </button>
      <span class="text-sm text-body">4x6 용지가 프린터마다 1장씩 나옵니다</span>
    </div>
    <AdminCheckResult v-if="result" :result="result" class="whitespace-pre-line" />
  </section>
</template>
