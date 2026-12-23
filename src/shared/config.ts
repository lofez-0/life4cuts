import type { AppConfig, ThemeId, UploadProvider } from './types'

export const THEMES: readonly ThemeId[] = ['default', 'christmas']

/** 관리자 PIN 자릿수 (숫자판은 이만큼 누르면 바로 확인한다) */
export const ADMIN_PIN_LENGTH = 4

/** 관리자 PIN 으로 저장할 수 있는 값인지 (숫자 4자리) */
export const isAdminPin = (v: unknown): v is string =>
  typeof v === 'string' && new RegExp(`^\\d{${ADMIN_PIN_LENGTH}}$`).test(v)

/** 함께 쓸 수 있는 프린터 수 */
export const MAX_PRINTERS = 10

export function defaultConfig(saveDir: string): AppConfig {
  return {
    eventName: '인생네컷',
    theme: 'default',
    frameDesign: 'new',
    saveDir,
    kiosk: true,
    adminPin: '0000',
    idleTimeoutSec: 90,
    doneTimeoutSec: 60,
    camera: { label: '', mirror: true },
    capture: { shots: 6, countdownSec: 5, timelapse: true, liveVideo: true },
    print: { enabled: true, printers: [], secPerSheet: 60, maxCopies: 6, defaultCopies: 2 },
    upload: {
      enabled: false,
      provider: 'gcs',
      drive: { clientId: '', clientSecret: '' },
      bucket: '',
      keyFile: '',
      prefix: 'sessions',
      publicBaseUrl: ''
    }
  }
}

const clampInt = (v: unknown, min: number, max: number, fallback: number): number => {
  const n = typeof v === 'number' ? v : Number(v)
  if (!Number.isFinite(n)) return fallback
  return Math.min(max, Math.max(min, Math.round(n)))
}
const str = (v: unknown, fallback: string): string => (typeof v === 'string' ? v : fallback)
const bool = (v: unknown, fallback: boolean): boolean => (typeof v === 'boolean' ? v : fallback)
const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' ? (v as Record<string, unknown>) : {}

/** 프린터 목록: 빈 칸·중복을 빼고 최대 MAX_PRINTERS 대. 예전 설정(printerName 한 개)도 읽는다 */
function normalizePrinters(pr: Record<string, unknown>): string[] {
  const raw = Array.isArray(pr.printers)
    ? pr.printers
    : typeof pr.printerName === 'string'
      ? [pr.printerName]
      : []
  const names = raw.filter((v): v is string => typeof v === 'string').map((v) => v.trim())
  return [...new Set(names.filter(Boolean))].slice(0, MAX_PRINTERS)
}

/**
 * 저장된 설정(혹은 화면에서 넘어온 값)을 기본값과 합치고 범위를 맞춘다.
 * 설정 파일이 깨져 있거나 일부만 있어도 항상 쓸 수 있는 설정이 나온다.
 */
export function normalizeConfig(raw: unknown, defaults: AppConfig): AppConfig {
  const r = obj(raw)
  const cam = obj(r.camera)
  const cap = obj(r.capture)
  const pr = obj(r.print)
  const up = obj(r.upload)
  const drv = obj(up.drive)

  const maxCopies = clampInt(pr.maxCopies, 1, 20, defaults.print.maxCopies)
  // PIN 은 숫자 4자리. 예전에 더 길게 정해 둔 PIN 은 앞 4자리만 쓴다
  // (공개된 기본값 0000 으로 돌아가면 아무나 들어올 수 있으니 버리지 않는다)
  const pin = str(r.adminPin, defaults.adminPin).replace(/\D/g, '')

  return {
    eventName: str(r.eventName, defaults.eventName).trim() || defaults.eventName,
    theme: THEMES.includes(r.theme as ThemeId) ? (r.theme as ThemeId) : defaults.theme,
    frameDesign:
      r.frameDesign === 'old' || r.frameDesign === 'new' ? r.frameDesign : defaults.frameDesign,
    saveDir: str(r.saveDir, defaults.saveDir).trim() || defaults.saveDir,
    kiosk: bool(r.kiosk, defaults.kiosk),
    adminPin: pin.length >= ADMIN_PIN_LENGTH ? pin.slice(0, ADMIN_PIN_LENGTH) : defaults.adminPin,
    idleTimeoutSec: clampInt(r.idleTimeoutSec, 30, 600, defaults.idleTimeoutSec),
    doneTimeoutSec: clampInt(r.doneTimeoutSec, 15, 600, defaults.doneTimeoutSec),
    camera: {
      label: str(cam.label, defaults.camera.label),
      mirror: bool(cam.mirror, defaults.camera.mirror)
    },
    capture: {
      shots: clampInt(cap.shots, 4, 10, defaults.capture.shots),
      countdownSec: clampInt(cap.countdownSec, 2, 15, defaults.capture.countdownSec),
      timelapse: bool(cap.timelapse, defaults.capture.timelapse),
      liveVideo: bool(cap.liveVideo, defaults.capture.liveVideo)
    },
    print: {
      enabled: bool(pr.enabled, defaults.print.enabled),
      printers: normalizePrinters(pr),
      secPerSheet: clampInt(pr.secPerSheet, 10, 300, defaults.print.secPerSheet),
      maxCopies,
      defaultCopies: clampInt(
        pr.defaultCopies,
        1,
        maxCopies,
        Math.min(defaults.print.defaultCopies, maxCopies)
      )
    },
    upload: {
      enabled: bool(up.enabled, defaults.upload.enabled),
      provider: (['gcs', 'drive'] as UploadProvider[]).includes(up.provider as UploadProvider)
        ? (up.provider as UploadProvider)
        : defaults.upload.provider,
      drive: {
        clientId: str(drv.clientId, defaults.upload.drive.clientId).trim(),
        clientSecret: str(drv.clientSecret, defaults.upload.drive.clientSecret).trim()
      },
      bucket: str(up.bucket, defaults.upload.bucket).trim(),
      keyFile: str(up.keyFile, defaults.upload.keyFile).trim(),
      prefix: str(up.prefix, defaults.upload.prefix)
        .trim()
        .replace(/^\/+|\/+$/g, ''),
      publicBaseUrl: str(up.publicBaseUrl, defaults.upload.publicBaseUrl).trim().replace(/\/+$/, '')
    }
  }
}

/**
 * 지금 설정으로 실제로 올릴 수 있는지. 못 올리면 인쇄물에 QR 을 넣지 않는다
 * (QR 을 찍어도 아무것도 안 열리는 것보다 QR 이 없는 편이 낫다).
 * Drive 는 클라이언트 ID 와 로그인(driveConnected)이 모두 있어야 한다.
 */
export function uploadReady(config: AppConfig, driveConnected: boolean): boolean {
  const u = config.upload
  if (!u.enabled) return false
  if (u.provider === 'drive') return !!u.drive.clientId && driveConnected
  return !!u.bucket && !!u.keyFile
}

/** QR 로 보여줄 다운로드 페이지 주소. 업로드가 꺼져 있거나 설정이 모자라면 null */
export function downloadPageUrl(config: AppConfig, sessionId: string): string | null {
  const u = config.upload
  if (u.provider !== 'gcs' || !uploadReady(config, false)) return null
  const base = u.publicBaseUrl || `https://storage.googleapis.com/${u.bucket}`
  return `${base}/${remoteDir(config, sessionId)}/index.html`
}

/** Google Drive 세션 폴더 주소 (QR 로 연다) */
export function driveFolderUrl(folderId: string): string {
  return `https://drive.google.com/drive/folders/${encodeURIComponent(folderId)}`
}

/** 버킷 안에서 세션 파일이 올라갈 폴더 */
export function remoteDir(config: AppConfig, sessionId: string): string {
  return [config.upload.prefix, sessionId].filter(Boolean).join('/')
}
