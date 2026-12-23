import { onBeforeUnmount, ref, type Ref } from 'vue'
import type { CameraDevice } from '@shared/camera'
import { ADMIN_PIN_LENGTH, isAdminPin } from '@shared/config'
import type {
  AdminStatus,
  AppConfig,
  CheckResult,
  DriveStatus,
  PrinterHealth,
  PrinterInfo
} from '@shared/types'
import type { UpdateStatus } from '@shared/update'
import { useUpdate } from './useUpdate'
import { canvasToBlob, renderFrame } from '@renderer/lib/compositor'
import { listCameras } from '@renderer/lib/camera'
import { useAppStore } from '@renderer/stores/app'

/** 어떤 테스트/도구의 결과인지 (결과 문구를 그 칸 아래에만 보여준다) */
export type AdminResultKey = 'print' | 'upload' | 'frames'

export interface AdminResult {
  key: AdminResultKey
  r: CheckResult
}

/** IPC 오류 앞에 붙는 "Error invoking remote method '...': Error:" 를 떼고 사람이 읽을 부분만 남긴다 */
function errorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err)
  return raw.replace(/^Error invoking remote method '[^']*':\s*(?:\w*Error:\s*)?/, '').trim()
}

/** 관리자 설정 화면의 상태와 동작: 설정 불러오기·저장, 장치 상태 새로고침, 테스트 실행 */
export function useAdminForm(): {
  form: Ref<AppConfig | null>
  status: Ref<AdminStatus | null>
  printers: Ref<PrinterInfo[]>
  printerHealth: Ref<PrinterHealth[]>
  drive: Ref<DriveStatus | null>
  cameras: Ref<CameraDevice[]>
  saved: Ref<boolean>
  saving: Ref<boolean>
  saveError: Ref<string>
  busy: Ref<string>
  result: Ref<AdminResult | null>
  loadAdmin: () => Promise<void>
  refresh: () => Promise<void>
  save: () => Promise<boolean>
  testPrint: () => Promise<void>
  connectDrive: () => Promise<void>
  disconnectDrive: () => Promise<void>
  testUpload: () => Promise<void>
  reloadFrames: () => Promise<void>
  update: Ref<UpdateStatus | null>
  updateChecking: Ref<boolean>
  checkUpdate: () => Promise<void>
} {
  const app = useAppStore()

  const form = ref<AppConfig | null>(null)
  const status = ref<AdminStatus | null>(null)
  const printers = ref<PrinterInfo[]>([])
  const printerHealth = ref<PrinterHealth[]>([])
  const drive = ref<DriveStatus | null>(null)
  const cameras = ref<CameraDevice[]>([])
  const { update, checking: updateChecking, checkUpdate } = useUpdate()

  /** 방금 저장에 성공했음 (잠깐 "저장했습니다" 표시) */
  const saved = ref(false)
  const saving = ref(false)
  /** 마지막 저장 실패 문구 (빈 문자열 = 오류 없음). 다음 저장에 성공할 때까지 남겨둔다 */
  const saveError = ref('')
  const busy = ref('')
  const result = ref<AdminResult | null>(null)

  let savedTimer: ReturnType<typeof setTimeout> | undefined
  onBeforeUnmount(() => clearTimeout(savedTimer))

  async function loadAdmin(): Promise<void> {
    // 손님 화면용 설정(app.config)에는 PIN·비밀값이 비어 있으므로 관리자용 설정을 따로 받는다
    form.value = await window.kiosk.getAdminConfig()
    await refresh()
  }

  /** 상태를 다시 읽는다. 프린터 목록처럼 느린 것을 기다리지 않고 먼저 온 값부터 화면에 넣는다 */
  async function refresh(): Promise<void> {
    const fill = <T>(p: Promise<T>, set: (v: T) => void): Promise<void> =>
      p.then(set, () => undefined)
    await Promise.all([
      fill(window.kiosk.adminStatus(), (v) => (status.value = v)),
      fill(window.kiosk.listPrinters(), (v) => (printers.value = v)),
      fill(listCameras(), (v) => (cameras.value = v)),
      fill(window.kiosk.printersHealth(), (v) => (printerHealth.value = v)),
      fill(window.kiosk.driveStatus(), (v) => (drive.value = v))
    ])
  }

  /**
   * 화면의 설정을 저장한다. 성공하면 true.
   * 실패하면 화면에 고친 값은 그대로 두고 saveError 에 이유를 남긴다 (조용히 실패하지 않게).
   */
  async function save(): Promise<boolean> {
    if (!form.value) return false
    // 3자리처럼 잘못된 PIN 을 저장하면 기본값 0000 으로 돌아가 버리므로 저장 전에 막는다
    if (!isAdminPin(form.value.adminPin)) {
      saveError.value = `관리자 PIN은 숫자 ${ADMIN_PIN_LENGTH}자리로 정해 주세요. 저장하지 않았습니다.`
      return false
    }
    saving.value = true
    saved.value = false
    clearTimeout(savedTimer)
    try {
      await app.saveConfig(form.value)
    } catch (err) {
      saveError.value = `설정을 저장하지 못했습니다: ${errorMessage(err)}\n고친 값은 화면에 그대로 있으니 확인한 뒤 다시 저장해 주세요.`
      return false
    } finally {
      saving.value = false
    }
    saveError.value = ''
    form.value = await window.kiosk.getAdminConfig()
    saved.value = true
    savedTimer = setTimeout(() => (saved.value = false), 2000)
    await refresh()
    return true
  }

  /** 테스트 전에 저장한다. 저장에 실패하면 테스트를 하지 않고 그 이유를 결과로 돌려준다 */
  async function saveBeforeTest(): Promise<CheckResult | null> {
    if (await save()) return null
    return {
      ok: false,
      message: '설정을 저장하지 못해 테스트를 하지 않았습니다. 위쪽의 저장 오류를 확인해 주세요.'
    }
  }

  async function run(key: AdminResultKey, fn: () => Promise<CheckResult>): Promise<void> {
    busy.value = key
    result.value = null
    try {
      result.value = { key, r: await fn() }
    } catch (err) {
      result.value = {
        key,
        r: { ok: false, message: err instanceof Error ? err.message : String(err) }
      }
    } finally {
      busy.value = ''
    }
  }

  async function testPrint(): Promise<void> {
    await run('print', async () => {
      const failed = await saveBeforeTest()
      if (failed) return failed
      const frame = app.frames[0]
      if (!frame) return { ok: false, message: '프레임이 없습니다' }
      const canvas = document.createElement('canvas')
      await renderFrame(canvas, {
        frame,
        photos: [],
        filterCss: 'none',
        eventName: app.config?.eventName ?? '',
        // 실제 Drive 주소와 길이가 같은 예시 → 인쇄된 QR 이 휴대폰으로 잘 찍히는지 확인용
        qrUrl: `https://drive.google.com/drive/folders/${'0'.repeat(33)}`
      })
      const blob = await canvasToBlob(canvas)
      return window.kiosk.testPrint(await blob.arrayBuffer())
    })
  }

  async function connectDrive(): Promise<void> {
    await run('upload', async () => {
      const failed = await saveBeforeTest()
      if (failed) return failed
      const r = await window.kiosk.connectDrive()
      await refresh()
      return r
    })
  }

  async function disconnectDrive(): Promise<void> {
    if (
      !confirm('Google Drive 연결을 해제할까요? 올리지 못한 사진은 다시 연결할 때까지 기다립니다.')
    )
      return
    await window.kiosk.disconnectDrive()
    await refresh()
  }

  async function testUpload(): Promise<void> {
    await run('upload', async () => {
      const failed = await saveBeforeTest()
      if (failed) return failed
      return window.kiosk.testUpload()
    })
  }

  async function reloadFrames(): Promise<void> {
    await app.reloadFrames()
    result.value = {
      key: 'frames',
      r: { ok: true, message: `프레임 ${app.frames.length}개를 불러왔습니다.` }
    }
  }

  return {
    form,
    status,
    printers,
    printerHealth,
    drive,
    cameras,
    saved,
    saving,
    saveError,
    busy,
    result,
    loadAdmin,
    refresh,
    save,
    testPrint,
    connectDrive,
    disconnectDrive,
    testUpload,
    reloadFrames,
    update,
    updateChecking,
    checkUpdate
  }
}
