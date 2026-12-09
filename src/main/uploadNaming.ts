import { join } from 'path'
import type { VideoKind } from '../shared/types'
import type { NewUploadFile } from './uploader'

// 올리는 곳(Drive / GCS)마다 다른 파일 이름·캐시 설정을 한곳에 모았다.
// - Drive: 손님이 폴더를 열어 보므로 이름 앞에 숫자를 붙여 순서를 맞춘다 (0_완성 → 1_프레임영상 → 2_촬영영상)
// - GCS: 다운로드 페이지(index.html)가 파일을 가리키므로 짧은 영어 이름. 바뀌지 않는 파일은 하루 캐시

export type UploadProviderKind = 'drive' | 'gcs'

/** 영상 종류별 저장 파일 이름·Drive 이름·다운로드 페이지 버튼 (프레임 영상을 먼저 보여준다) */
export const VIDEO_INFO: Record<VideoKind, { file: string; driveName: string; label: string }> = {
  live: { file: 'live', driveName: '1_프레임영상', label: '프레임 영상 저장하기' },
  timelapse: { file: 'timelapse', driveName: '2_촬영영상', label: '촬영 영상 저장하기' }
}
export const VIDEO_ORDER: VideoKind[] = ['live', 'timelapse']

const longCache = (p: UploadProviderKind): string => (p === 'drive' ? '' : 'public, max-age=86400')

export function photoUpload(p: UploadProviderKind, local: string, name: string): NewUploadFile {
  return { local, name, contentType: 'image/jpeg', cacheControl: longCache(p) }
}

/** 완성 사진 (Drive 폴더에서 맨 위에 보이도록 이름 앞에 0_) */
export function finalUpload(p: UploadProviderKind, local: string): NewUploadFile {
  return photoUpload(p, local, p === 'drive' ? '0_완성.jpg' : 'final.jpg')
}

export function videoUpload(
  p: UploadProviderKind,
  kind: VideoKind,
  local: string,
  ext: 'mp4' | 'webm'
): NewUploadFile {
  const info = VIDEO_INFO[kind]
  return {
    local,
    name: p === 'drive' ? `${info.driveName}.${ext}` : `${info.file}.${ext}`,
    contentType: ext === 'mp4' ? 'video/mp4' : 'video/webm',
    cacheControl: longCache(p)
  }
}

/** GCS 다운로드 페이지 */
export function pageUpload(dir: string): NewUploadFile {
  return {
    local: join(dir, 'index.html'),
    name: 'index.html',
    contentType: 'text/html; charset=utf-8',
    cacheControl: 'no-cache'
  }
}
