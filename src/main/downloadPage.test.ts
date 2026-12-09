import { describe, expect, it } from 'vitest'
import { escapeHtml, renderDownloadPage } from './downloadPage'

describe('renderDownloadPage', () => {
  const html = renderDownloadPage({
    eventName: '<가을 축제>',
    // 2026-10-10 08:30 KST (UTC 로는 아직 10월 9일)
    createdAt: new Date('2026-10-09T23:30:00Z'),
    final: 'final.jpg',
    originals: ['original-01.jpg', 'original-02.jpg']
  })

  it('행사 이름을 이스케이프한다', () => {
    expect(html).toContain('&lt;가을 축제&gt;')
    expect(html).not.toContain('<가을 축제>')
  })

  it('완성 사진과 원본을 모두 담는다', () => {
    expect(html).toContain('src="final.jpg"')
    expect(html).toContain('src="original-01.jpg"')
    expect(html).toContain('src="original-02.jpg"')
  })

  it('날짜를 한국 시간 기준으로 보여준다', () => {
    expect(html).toContain('2026.10.10')
    expect(html).not.toContain('2026.10.09')
  })

  it('영상이 없으면 영상 칸을 넣지 않는다', () => {
    expect(html).not.toContain('<video')
  })

  it('영상이 있으면 순서대로 재생과 저장 버튼을 넣는다', () => {
    const withVideo = renderDownloadPage({
      eventName: '봄 축제',
      createdAt: new Date('2026-12-24T03:00:00Z'),
      final: 'final.jpg',
      originals: [],
      videos: [
        { file: 'live.mp4', label: '프레임 영상 저장하기' },
        { file: 'timelapse.mp4', label: '촬영 영상 저장하기' }
      ]
    })
    expect(withVideo).toContain('<video src="live.mp4"')
    expect(withVideo).toContain('data-file="timelapse.mp4"')
    expect(withVideo).toContain('>프레임 영상 저장하기<')
    expect(withVideo).toContain('playsinline')
    expect(withVideo.indexOf('live.mp4')).toBeLessThan(withVideo.indexOf('timelapse.mp4'))
  })

  it('검색엔진에 노출되지 않게 한다', () => {
    expect(html).toContain('noindex')
  })
})

describe('escapeHtml', () => {
  it('특수문자를 바꾼다', () => {
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe(
      '&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;'
    )
  })
})
