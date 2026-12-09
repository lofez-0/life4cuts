// 날짜·시각은 모두 한국 시간(Asia/Seoul) 기준으로 쓴다.
// PC 의 시간대 설정이 달라도 폴더 이름, 로그, 인쇄물 날짜가 한국 날짜로 맞게 나온다.
// (createdAt 처럼 순서 비교에 쓰는 값은 그대로 ISO(UTC) 문자열을 쓴다)

export const TIME_ZONE = 'Asia/Seoul'

const parts = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23'
})

export interface KstParts {
  year: string
  month: string
  day: string
  hour: string
  minute: string
  second: string
}

/** 한국 시간으로 나눈 날짜·시각 (모두 두 자리, 연도는 네 자리) */
export function kstParts(d: Date = new Date()): KstParts {
  const p = Object.fromEntries(parts.formatToParts(d).map((x) => [x.type, x.value]))
  return {
    year: p.year,
    month: p.month,
    day: p.day,
    hour: p.hour,
    minute: p.minute,
    second: p.second
  }
}

/** 2026-11-17 (폴더·파일 이름용) */
export function kstDate(d: Date = new Date()): string {
  const p = kstParts(d)
  return `${p.year}-${p.month}-${p.day}`
}

/** 15-02-33 (폴더 이름용) */
export function kstTime(d: Date = new Date()): string {
  const p = kstParts(d)
  return `${p.hour}-${p.minute}-${p.second}`
}

/** 2026.11.17 (인쇄물·다운로드 페이지에 보이는 날짜) */
export function kstDisplayDate(d: Date = new Date()): string {
  const p = kstParts(d)
  return `${p.year}.${p.month}.${p.day}`
}

/** 2026-11-17 15:02:33.123 (로그 줄 앞의 시각) */
export function kstLogStamp(d: Date = new Date()): string {
  const p = kstParts(d)
  const ms = String(d.getTime() % 1000).padStart(3, '0')
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}.${ms}`
}
