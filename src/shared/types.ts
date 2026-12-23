// main / preload / renderer 가 함께 쓰는 타입

export type UploadProvider = 'gcs' | 'drive'

/** 화면 테마. default = 기본(흰 바탕), christmas = 크리스마스 */
export type ThemeId = 'default' | 'christmas'

/** 기본 프레임의 디자인. new = 새 디자인, old = 바꾸기 전(1.1.0까지) 디자인 */
export type FrameDesign = 'new' | 'old'

export interface AppConfig {
  /** 화면과 프레임에 들어가는 행사 이름 */
  eventName: string
  /** 화면 테마 (관리자 화면에서 켜고 끈다) */
  theme: ThemeId
  /** 기본 프레임을 새 디자인으로 쓸지, 바꾸기 전 디자인으로 쓸지 */
  frameDesign: FrameDesign
  /** 사진을 저장할 폴더 */
  saveDir: string
  /** 전체 화면 키오스크 모드 (개발 모드에서는 무시) */
  kiosk: boolean
  /** 관리자 화면 PIN */
  adminPin: string
  /** 손님이 아무것도 하지 않을 때 처음 화면으로 돌아가는 시간(초) */
  idleTimeoutSec: number
  /** 완료 화면에서 처음으로 돌아가는 시간(초) */
  doneTimeoutSec: number
  camera: {
    /** 비어 있으면 첫 번째 카메라 */
    label: string
    mirror: boolean
  }
  capture: {
    shots: number
    countdownSec: number
    /** 촬영하는 동안의 카메라 화면을 빨리 감은 짧은 "촬영 영상"(타임랩스)을 만든다 */
    timelapse: boolean
    /** 완성 사진 프레임 안에서 칸마다 찍기 직전 모습이 움직이는 "프레임 영상"을 만든다 */
    liveVideo: boolean
  }
  print: {
    enabled: boolean
    /**
     * 함께 쓸 프린터 이름 (최대 MAX_PRINTERS 대, 순서 = 1번·2번·3번 … 프린터).
     * 비어 있으면 Windows 기본 프린터 한 대만 쓴다.
     * 여러 대면 인쇄할 장마다 가장 먼저 비는 프린터로 나눠 보낸다.
     */
    printers: string[]
    /** 프린터 한 대가 4x6 사진 1장을 뽑는 데 걸리는 시간(초). 나눠 보낼 때 기준이 된다 */
    secPerSheet: number
    maxCopies: number
    defaultCopies: number
  }
  upload: {
    enabled: boolean
    /** 사진을 올릴 곳: gcs = Google Cloud Storage 버킷, drive = 내 Google Drive */
    provider: UploadProvider
    /** Google Drive 로그인에 쓰는 OAuth 클라이언트 (Google Cloud Console 의 "데스크톱 앱") */
    drive: { clientId: string; clientSecret: string }
    bucket: string
    /** GCS 서비스 계정 키(JSON) 파일 경로 */
    keyFile: string
    /** 버킷 안의 경로 접두사 */
    prefix: string
    /** 비어 있으면 https://storage.googleapis.com/<bucket> */
    publicBaseUrl: string
  }
}

export interface FrameSlot {
  x: number
  y: number
  w: number
  h: number
  /** 몇 번째로 고른 사진을 넣을지 (0부터) */
  photo: number
}

/** 프레임 글자 글꼴: 기본(나눔스퀘어라운드), 손글씨(꾹꾹체), 통통(베이글팻원), 세리프(송명), 붓글씨(연성) */
export type FrameFont = 'title' | 'hand' | 'round' | 'serif' | 'brush'

export interface FrameText {
  /** {eventName}, {date} 치환 가능 */
  text: string
  x: number
  y: number
  size: number
  color: string
  align: 'left' | 'center' | 'right'
  font: FrameFont
  /** 'qr' 이면 QR 이 인쇄될 때만 그린다 (예: "QR로 사진 받기 →") */
  when?: 'qr'
  /** 글자가 쓸 수 있는 최대 폭(px). 넘으면 글자를 줄인다 (없으면 종이 끝·QR 까지) */
  maxWidth?: number
  /** 글자 둘레 테두리 (스티커처럼 보이게) */
  outline?: { color: string; width: number }
  /** 글자 아래로 dy 만큼 내려 겹친 두께 (도톰하게 보이게) */
  shadow?: { color: string; dy: number }
}

/** QR 을 인쇄할 자리 (정사각형). size 안에 흰 여백 2칸이 포함된다 */
export interface FrameQr {
  x: number
  y: number
  size: number
}

export interface FrameDef {
  id: string
  name: string
  /** 출력 캔버스 크기. 4x6 인치 300dpi 기준 1200x1800 */
  canvas: { width: number; height: number }
  background: string
  /** 손님이 골라야 하는 사진 수 */
  photoCount: number
  /** 사진 칸의 가로/세로 비율. 모든 칸이 같아야 한다 */
  photoAspect: number
  slots: FrameSlot[]
  texts: FrameText[]
  /** 사진 위에 덮는 투명 PNG 파일 이름 (프레임 폴더 기준) */
  overlay?: string
  order: number
  /** 이 테마일 때만 보이는 프레임. 없으면 기본 테마 프레임 */
  theme?: string
  /** 사진 받기 QR 을 인쇄할 자리 (스트립처럼 잘라 나누면 여러 개) */
  qr: FrameQr[]
}

/** renderer 로 넘길 때는 overlay 를 data URL 로 바꿔서 보낸다 */
export interface FramePayload extends FrameDef {
  overlayDataUrl: string | null
}

export type PrintState = 'disabled' | 'queued' | 'printing' | 'done' | 'failed'
/** 완성 화면에서 만드는 영상. live = 프레임 영상, timelapse = 촬영 영상 */
export type VideoKind = 'live' | 'timelapse'

export type UploadState = 'disabled' | 'queued' | 'uploading' | 'done' | 'retrying'

export interface PrintStatus {
  state: PrintState
  /** 프린터로 보낸 장수 */
  printed: number
  total: number
  /** 이 손님의 사진이 나오는 프린터 번호 (1부터, 프린터가 여러 대일 때만) */
  printers: number[]
  error?: string
}

/** 관리자 화면에 보여줄 프린터 한 대의 상태 */
export interface PrinterHealth {
  /** 1부터 */
  no: number
  name: string
  /** Windows 가 알려준 상태 (Normal, Offline, PaperOut ...). 모르면 빈 문자열 */
  status: string
  /** 인쇄를 보낼 수 있는지 */
  ok: boolean
  /** Windows 인쇄 대기열에 남은 작업 수 (모르면 null) */
  jobs: number | null
}

export interface SessionStatus {
  print: PrintStatus
  upload: { state: UploadState; error?: string }
}

export interface StartSessionResult {
  id: string
}

export interface FinalizeRequest {
  id: string
  frameId: string
  filterId: string
  copies: number
  selected: number[]
  finalJpeg: ArrayBuffer
}

export interface FinalizeResult {
  downloadUrl: string | null
}

export interface PrinterInfo {
  name: string
  displayName: string
}

export interface AdminStatus {
  saveDir: string
  freeDiskGb: number | null
  uploadQueue: number
  lastUploadError: string | null
  sessionsToday: number
  logDir: string
  framesDir: string
}

/** 직원용 상태 경고 한 줄 (대기 화면 구석·관리자 화면에 보인다) */
export interface HealthItem {
  level: 'warn' | 'error'
  text: string
}

/** 관리자 화면에 보여줄 Google Drive 연결 상태 */
export interface DriveStatus {
  connected: boolean
  /** 연결한 구글 계정 */
  email: string | null
  /** 미리 받아 둔 폴더 ID 수 (0 이면 인터넷이 될 때까지 QR 을 만들 수 없다) */
  idPool: number
  /** 마지막 오류 (연결이 끊겼을 때 등) */
  error: string | null
}

/** 관리자 PIN 확인 결과. retryAfterSec > 0 이면 너무 많이 틀려서 그만큼 기다려야 한다 */
export type UnlockResult = { ok: true } | { ok: false; retryAfterSec: number }

export interface CheckResult {
  ok: boolean
  message: string
}
