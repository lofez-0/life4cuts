<script setup lang="ts">
import type { AppConfig, CheckResult, DriveStatus } from '@shared/types'
import AdminCheckResult from '@renderer/components/admin/AdminCheckResult.vue'

/** 관리자 설정: QR 다운로드 (Google Drive / Google Cloud Storage) */
const form = defineModel<AppConfig>('form', { required: true })
defineProps<{
  drive: DriveStatus | null
  /** 다른 테스트가 진행 중인지 (진행 중인 테스트 이름, 없으면 빈 문자열) */
  busy: string
  /** Drive 연결 / 업로드 테스트 결과 */
  result: CheckResult | null
}>()
defineEmits<{ connectDrive: []; disconnectDrive: []; testUpload: [] }>()

async function pickKey(): Promise<void> {
  const p = await window.kiosk.pickKeyFile()
  if (p) form.value.upload.keyFile = p
}
</script>

<template>
  <section class="space-y-4 rounded-3xl border border-hairline bg-canvas p-7">
    <h2 class="text-xl font-extrabold">QR 다운로드</h2>
    <label class="flex items-center gap-3">
      <input v-model="form.upload.enabled" type="checkbox" class="h-5 w-5" />
      <span>QR 다운로드 사용</span>
    </label>
    <label class="block">
      <span class="mb-1 block text-sm font-bold text-charcoal">사진을 올릴 곳</span>
      <select v-model="form.upload.provider" class="field">
        <option value="gcs">Google Cloud Storage (전용 저장 페이지, 카드 등록 필요)</option>
        <option value="drive">내 Google Drive (무료, Drive 폴더로 열림)</option>
      </select>
    </label>

    <template v-if="form.upload.provider === 'drive'">
      <div class="grid grid-cols-2 gap-3">
        <label class="block">
          <span class="mb-1 block text-sm font-bold text-charcoal">OAuth 클라이언트 ID</span>
          <input
            v-model="form.upload.drive.clientId"
            class="field"
            placeholder="....apps.googleusercontent.com"
          />
        </label>
        <label class="block">
          <span class="mb-1 block text-sm font-bold text-charcoal">클라이언트 보안 비밀번호</span>
          <input v-model="form.upload.drive.clientSecret" type="password" class="field" />
        </label>
      </div>
      <div class="flex items-center justify-between gap-3 rounded-xl bg-surface-soft p-3 text-sm">
        <span v-if="drive?.connected">
          <b class="text-green-700">연결됨</b> {{ drive.email ?? '' }} · QR 미리 준비
          <b :class="drive.idPool === 0 ? 'text-red-600' : ''">{{ drive.idPool }}개</b>
        </span>
        <span v-else class="font-bold text-red-600">연결 안 됨</span>
        <span class="flex shrink-0 gap-2">
          <!-- 누르면 지금 화면의 설정(클라이언트 ID 등)을 먼저 저장한 뒤 연결한다 -->
          <button class="btn-sm-ghost" :disabled="!!busy" @click="$emit('connectDrive')">
            {{
              busy === 'upload'
                ? '브라우저에서 로그인 중...'
                : drive?.connected
                  ? '저장 후 다시 연결'
                  : '저장 후 구글 계정 연결'
            }}
          </button>
          <button v-if="drive?.connected" class="btn-sm-ghost" @click="$emit('disconnectDrive')">
            연결 해제
          </button>
        </span>
      </div>
      <p v-if="drive?.error" class="text-sm font-bold text-red-600">{{ drive.error }}</p>
      <p class="text-sm text-body">
        연결하면 브라우저가 열려요. 손님 QR 은 내 Drive 의 세션 폴더(링크가 있는 사람은 보기)를
        엽니다. 설정 방법은 README 를 보세요.
      </p>
    </template>

    <div v-if="form.upload.provider === 'gcs'" class="grid grid-cols-2 gap-3">
      <label class="block">
        <span class="mb-1 block text-sm font-bold text-charcoal">버킷 이름</span>
        <input v-model="form.upload.bucket" class="field" placeholder="my-festival-photos" />
      </label>
      <label class="block">
        <span class="mb-1 block text-sm font-bold text-charcoal">경로 접두사</span>
        <input v-model="form.upload.prefix" class="field" placeholder="sessions" />
      </label>
    </div>
    <label v-if="form.upload.provider === 'gcs'" class="block">
      <span class="mb-1 block text-sm font-bold text-charcoal">서비스 계정 키 파일 (JSON)</span>
      <div class="flex gap-2">
        <input v-model="form.upload.keyFile" class="field" />
        <button class="btn-sm-ghost shrink-0" @click="pickKey">찾기</button>
      </div>
    </label>
    <label v-if="form.upload.provider === 'gcs'" class="block">
      <span class="mb-1 block text-sm font-bold text-charcoal"
        >공개 주소 (비워두면 storage.googleapis.com)</span
      >
      <input
        v-model="form.upload.publicBaseUrl"
        class="field"
        placeholder="https://storage.googleapis.com/버킷"
      />
    </label>
    <!-- 누르면 지금 화면의 설정을 먼저 저장한 뒤 테스트한다 -->
    <button class="btn-sm" :disabled="!!busy" @click="$emit('testUpload')">
      {{ busy === 'upload' ? '확인 중...' : '저장 후 업로드 테스트' }}
    </button>
    <AdminCheckResult v-if="result" :result="result" />
  </section>
</template>
