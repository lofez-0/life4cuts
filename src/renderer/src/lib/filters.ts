// 필터는 CSS filter 문자열 하나로 정의한다.
// 화면 미리보기(style.filter)와 최종 합성(canvas ctx.filter)에 같은 값을 쓰므로 보이는 그대로 인쇄된다.

export interface PhotoFilter {
  id: string
  name: string
  css: string
}

export const FILTERS: PhotoFilter[] = [
  { id: 'original', name: '원본', css: 'none' },
  { id: 'bright', name: '뽀샤시', css: 'brightness(1.1) contrast(0.92) saturate(1.08)' },
  { id: 'warm', name: '따뜻하게', css: 'sepia(0.22) saturate(1.2) brightness(1.04)' },
  {
    id: 'cool',
    name: '시원하게',
    css: 'saturate(0.9) hue-rotate(-8deg) brightness(1.06) contrast(1.02)'
  },
  { id: 'film', name: '필름', css: 'sepia(0.35) contrast(0.9) brightness(1.06) saturate(0.85)' },
  { id: 'bw', name: '흑백', css: 'grayscale(1) contrast(1.12) brightness(1.04)' }
]

export function findFilter(id: string): PhotoFilter {
  return FILTERS.find((f) => f.id === id) ?? FILTERS[0]
}
