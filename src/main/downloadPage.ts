// QR 로 접속하는 다운로드 페이지. 업로드한 사진과 같은 폴더에 index.html 로 올라간다.
// 사진과 같은 주소(origin)에서 열리므로 fetch 로 사진을 받아 공유/저장할 수 있다.

import { kstDisplayDate } from '../shared/time'

export interface DownloadPageInput {
  eventName: string
  createdAt: Date
  final: string
  originals: string[]
  /** 영상 (보여줄 순서대로, 없으면 영상 칸을 넣지 않는다) */
  videos?: { file: string; label: string }[]
}

export function escapeHtml(s: string): string {
  return s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

export function renderDownloadPage(input: DownloadPageInput): string {
  const title = escapeHtml(input.eventName)
  // PC 시간대 설정과 상관없이 한국 날짜로 보여준다
  const date = kstDisplayDate(input.createdAt)
  const card = (file: string, label: string, big = false): string => `
      <figure class="card${big ? ' big' : ''}">
        <img src="${escapeHtml(file)}" alt="${escapeHtml(label)}" loading="${big ? 'eager' : 'lazy'}">
        <button type="button" data-file="${escapeHtml(file)}">${big ? '완성 사진 저장하기' : '저장'}</button>
      </figure>`

  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>${title}</title>
<style>
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  body { margin: 0; background: #fafafa; color: #111; font-family: -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif; }
  main { max-width: 560px; margin: 0 auto; padding: 24px 16px 48px; }
  h1 { font-size: 24px; margin: 8px 0 4px; text-align: center; }
  .date { text-align: center; color: #737373; margin: 0 0 20px; font-size: 14px; }
  .tip { background: #fff; border: 1px solid #e5e5e5; border-radius: 16px; padding: 12px 16px; font-size: 14px; color: #525252; line-height: 1.5; margin-bottom: 20px; }
  .card { margin: 0; background: #fff; border: 1px solid #e5e5e5; border-radius: 16px; padding: 10px; display: flex; flex-direction: column; gap: 10px; }
  .card img, .card video { width: 100%; height: auto; display: block; border-radius: 10px; background: #000; }
  .big { margin-bottom: 24px; }
  button { appearance: none; border: 0; border-radius: 9999px; background: #000; color: #fff; font-size: 16px; font-weight: 700; padding: 14px 16px; cursor: pointer; }
  .card:not(.big) button { font-size: 14px; padding: 10px; background: #f0f0f0; color: #111; }
  h2 { font-size: 16px; margin: 0 0 12px; }
  .grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
  .card { min-width: 0; }
</style>
</head>
<body>
<main>
  <h1>${title}</h1>
  <p class="date">${date}</p>
  <p class="tip">버튼이 안 되면 사진을 <b>길게 눌러</b> 저장해 주세요.</p>
  ${card(input.final, '완성 사진', true)}
  ${(input.videos ?? [])
    .map(
      (v) => `<figure class="card big">
        <video src="${escapeHtml(v.file)}" autoplay loop muted playsinline controls></video>
        <button type="button" data-file="${escapeHtml(v.file)}">${escapeHtml(v.label)}</button>
      </figure>`
    )
    .join('')}
  ${
    input.originals.length
      ? `<h2>촬영한 원본 사진</h2>
  <div class="grid">${input.originals.map((f, i) => card(f, `원본 ${i + 1}`)).join('')}
  </div>`
      : ''
  }
</main>
<script>
document.addEventListener('click', async (e) => {
  const btn = e.target.closest('button[data-file]');
  if (!btn) return;
  const url = btn.dataset.file;
  const name = url.split('/').pop();
  const label = btn.textContent;
  btn.disabled = true;
  btn.textContent = '준비 중...';
  try {
    const blob = await (await fetch(url)).blob();
    const ext = name.split('.').pop().toLowerCase();
    const type = blob.type || (ext === 'mp4' ? 'video/mp4' : ext === 'webm' ? 'video/webm' : 'image/jpeg');
    const file = new File([blob], name, { type });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file] });
    } else {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(file);
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    }
  } catch (err) {
    if (!err || err.name !== 'AbortError') window.open(url, '_blank');
  } finally {
    btn.disabled = false;
    btn.textContent = label;
  }
});
</script>
</body>
</html>
`
}
