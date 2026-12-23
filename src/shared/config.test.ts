import { describe, expect, it } from 'vitest'
import {
  defaultConfig,
  isAdminPin,
  downloadPageUrl,
  driveFolderUrl,
  normalizeConfig,
  uploadReady
} from './config'

const defaults = defaultConfig('C:/photos')

describe('normalizeConfig', () => {
  it('깨진 설정이면 기본값을 쓴다', () => {
    expect(normalizeConfig(null, defaults)).toEqual(defaults)
    expect(normalizeConfig('garbage', defaults)).toEqual(defaults)
  })

  it('일부만 있으면 나머지는 기본값으로 채운다', () => {
    const c = normalizeConfig({ eventName: '가을 축제', print: { maxCopies: 3 } }, defaults)
    expect(c.eventName).toBe('가을 축제')
    expect(c.print.maxCopies).toBe(3)
    expect(c.print.enabled).toBe(true)
    expect(c.capture).toEqual(defaults.capture)
  })

  it('범위를 벗어난 값을 맞춘다', () => {
    const c = normalizeConfig(
      { capture: { shots: 100, countdownSec: 0 }, print: { maxCopies: 3, defaultCopies: 9 } },
      defaults
    )
    expect(c.capture.shots).toBe(10)
    expect(c.capture.countdownSec).toBe(2)
    expect(c.print.defaultCopies).toBe(3)
  })

  it('짧거나 숫자가 아닌 PIN 은 받지 않는다', () => {
    expect(normalizeConfig({ adminPin: '12' }, defaults).adminPin).toBe('0000')
    expect(normalizeConfig({ adminPin: '12a34' }, defaults).adminPin).toBe('1234')
  })

  it('관리자 PIN 은 숫자 4자리만 받는다', () => {
    expect(isAdminPin('2580')).toBe(true)
    expect(isAdminPin('258')).toBe(false)
    expect(isAdminPin('25801')).toBe(false)
    expect(isAdminPin('25a0')).toBe(false)
    expect(isAdminPin(2580)).toBe(false)
  })

  it('4자리보다 긴 PIN 은 앞 4자리만 쓴다 (기본값 0000 으로 돌아가지 않게)', () => {
    expect(normalizeConfig({ adminPin: '135790' }, defaults).adminPin).toBe('1357')
  })

  it('프린터 목록에서 빈 칸·중복을 빼고 10대까지만 둔다', () => {
    const c = normalizeConfig(
      { print: { printers: ['EPSON A', '', 'EPSON A', ' EPSON B ', 3] } },
      defaults
    )
    expect(c.print.printers).toEqual(['EPSON A', 'EPSON B'])

    const many = Array.from({ length: 12 }, (_, i) => `EPSON ${i + 1}`)
    expect(normalizeConfig({ print: { printers: many } }, defaults).print.printers).toEqual(
      many.slice(0, 10)
    )
  })

  it('예전 설정의 printerName 한 개를 프린터 목록으로 옮긴다', () => {
    expect(
      normalizeConfig({ print: { printerName: 'EPSON L6490' } }, defaults).print.printers
    ).toEqual(['EPSON L6490'])
    expect(normalizeConfig({ print: { printerName: '' } }, defaults).print.printers).toEqual([])
  })

  it('프레임 영상은 기본으로 켜져 있고 끌 수 있다', () => {
    expect(normalizeConfig({}, defaults).capture.liveVideo).toBe(true)
    expect(normalizeConfig({ capture: { liveVideo: false } }, defaults).capture.liveVideo).toBe(
      false
    )
  })

  it('촬영 영상은 기본으로 켜져 있고 끌 수 있다', () => {
    expect(normalizeConfig({}, defaults).capture.timelapse).toBe(true)
    expect(normalizeConfig({ capture: { timelapse: false } }, defaults).capture.timelapse).toBe(
      false
    )
  })

  it('알 수 없는 테마는 기본 테마로 둔다', () => {
    expect(normalizeConfig({ theme: 'christmas' }, defaults).theme).toBe('christmas')
    expect(normalizeConfig({ theme: 'nope' }, defaults).theme).toBe('default')
    expect(normalizeConfig({}, defaults).theme).toBe('default')
  })

  it('프레임 디자인은 새 디자인이 기본이고 예전 디자인으로 바꿀 수 있다', () => {
    expect(normalizeConfig({}, defaults).frameDesign).toBe('new')
    expect(normalizeConfig({ frameDesign: 'old' }, defaults).frameDesign).toBe('old')
    expect(normalizeConfig({ frameDesign: 'nope' }, defaults).frameDesign).toBe('new')
  })

  it('업로드 방식은 gcs / drive 만 받고 Drive 클라이언트 값을 다듬는다', () => {
    const c = normalizeConfig(
      { upload: { provider: 'drive', drive: { clientId: ' id ', clientSecret: 's ' } } },
      defaults
    )
    expect(c.upload.provider).toBe('drive')
    expect(c.upload.drive).toEqual({ clientId: 'id', clientSecret: 's' })
    expect(normalizeConfig({ upload: { provider: 'ftp' } }, defaults).upload.provider).toBe('gcs')
  })

  it('업로드 경로의 앞뒤 / 를 정리한다', () => {
    const c = normalizeConfig(
      { upload: { prefix: '/a/b/', publicBaseUrl: 'https://x.com/' } },
      defaults
    )
    expect(c.upload.prefix).toBe('a/b')
    expect(c.upload.publicBaseUrl).toBe('https://x.com')
  })
})

describe('downloadPageUrl', () => {
  it('업로드가 꺼져 있으면 null', () => {
    expect(downloadPageUrl(defaults, 'abc')).toBeNull()
  })

  it('기본 GCS 공개 주소를 만든다', () => {
    const c = normalizeConfig(
      { upload: { enabled: true, bucket: 'fest', keyFile: 'k.json' } },
      defaults
    )
    expect(downloadPageUrl(c, 'abc')).toBe(
      'https://storage.googleapis.com/fest/sessions/abc/index.html'
    )
  })

  it('공개 주소와 빈 접두사를 지원한다', () => {
    const c = normalizeConfig(
      {
        upload: {
          enabled: true,
          bucket: 'fest',
          keyFile: 'k.json',
          prefix: '',
          publicBaseUrl: 'https://p.example'
        }
      },
      defaults
    )
    expect(downloadPageUrl(c, 'abc')).toBe('https://p.example/abc/index.html')
  })

  it('키 파일이 없으면 올릴 수 없으니 QR 주소를 만들지 않는다', () => {
    const c = normalizeConfig({ upload: { enabled: true, bucket: 'fest' } }, defaults)
    expect(downloadPageUrl(c, 'abc')).toBeNull()
  })
})

describe('uploadReady', () => {
  const up = (upload: object): ReturnType<typeof normalizeConfig> =>
    normalizeConfig({ upload }, defaults)

  it('업로드가 꺼져 있으면 false', () => {
    expect(uploadReady(defaults, true)).toBe(false)
  })

  it('GCS 는 버킷과 키 파일이 모두 있어야 한다', () => {
    expect(uploadReady(up({ enabled: true, provider: 'gcs' }), false)).toBe(false)
    expect(uploadReady(up({ enabled: true, provider: 'gcs', bucket: 'b' }), false)).toBe(false)
    expect(
      uploadReady(up({ enabled: true, provider: 'gcs', bucket: 'b', keyFile: 'k' }), false)
    ).toBe(true)
  })

  it('Drive 는 클라이언트 ID 와 로그인이 모두 있어야 한다', () => {
    const noId = up({ enabled: true, provider: 'drive' })
    const withId = up({ enabled: true, provider: 'drive', drive: { clientId: 'id' } })
    expect(uploadReady(noId, true)).toBe(false)
    expect(uploadReady(withId, false)).toBe(false)
    expect(uploadReady(withId, true)).toBe(true)
  })
})

describe('Drive 업로드일 때', () => {
  it('GCS 다운로드 페이지 주소는 만들지 않는다', () => {
    const c = normalizeConfig(
      { upload: { enabled: true, provider: 'drive', bucket: 'b', keyFile: 'k' } },
      defaults
    )
    expect(downloadPageUrl(c, 'abc')).toBeNull()
  })

  it('세션 폴더 주소', () => {
    expect(driveFolderUrl('1AbC_d-E')).toBe('https://drive.google.com/drive/folders/1AbC_d-E')
  })
})
