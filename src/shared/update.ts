/**
 * 자동 업데이트 상태. 메인 프로세스가 정하고, 관리자 화면은 이 파일의 문구로 보여준다.
 * 설치판(setup.exe)에서만 동작한다. 포터블은 새 파일을 받아 직접 교체해야 한다.
 */
export type UpdateState =
  /** 자동 업데이트를 쓸 수 없는 실행 방식 (개발 모드, 포터블) */
  | { phase: 'disabled'; reason: UpdateDisabledReason }
  | { phase: 'idle' }
  | { phase: 'checking' }
  /** 새 버전이 나왔고 내려받기를 시작했다 (아직 진행률이 없다) */
  | { phase: 'downloading'; version: string; percent: number }
  /** 새 버전을 내려받아 두었다. 앱이 꺼질 때 자동으로 설치된다 */
  | { phase: 'ready'; version: string }
  /** 새 버전이 없다 */
  | { phase: 'current' }
  /** 확인하거나 내려받지 못했다. 다음 주기에 다시 시도한다 */
  | { phase: 'failed'; message: string }

export type UpdateDisabledReason = 'dev' | 'portable'

export interface UpdateStatus {
  /** 지금 실행 중인 앱의 버전 */
  appVersion: string
  state: UpdateState
}

/** 내려받기 진행률을 0~100 사이의 정수로 맞춘다 (총 크기를 모르는 동안 NaN 이 올 수 있다) */
export function downloadPercent(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.min(100, Math.max(0, Math.round(value)))
}

/** 관리자 화면에 보여줄 상태 문구 */
export function updateStateText(state: UpdateState): string {
  switch (state.phase) {
    case 'disabled':
      return state.reason === 'portable'
        ? '설치판만 자동 업데이트가 됩니다. 지금은 포터블 버전이라 릴리스 페이지에서 새 파일을 받아 직접 교체해 주세요.'
        : '개발 모드에서는 자동 업데이트를 쓰지 않습니다.'
    case 'idle':
      return '새 버전을 아직 확인하지 않았습니다.'
    case 'checking':
      return '새 버전을 확인하고 있습니다...'
    case 'downloading':
      return `새 버전 ${state.version} 내려받는 중... ${downloadPercent(state.percent)}%`
    case 'ready':
      return `새 버전 ${state.version} 설치 준비 완료. 앱을 끄거나 다시 시작하면 자동으로 설치됩니다.`
    case 'current':
      return '최신 버전입니다.'
    case 'failed':
      return `새 버전을 확인하지 못했습니다: ${state.message} (시간이 지나면 다시 시도합니다)`
  }
}
