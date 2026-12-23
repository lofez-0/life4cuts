// 크리스마스 프레임의 overlay.png 를 다시 그린다.  npm run frames        (전부)
//                                              npm run frames -- xmas-knit-2cut   (하나만)
// 사진 칸 좌표는 각 프레임의 frame.json 에서 읽으므로 두 곳을 맞출 필요가 없다.
// 순서: 바탕 그림 → 사진 칸을 투명하게 뚫기 → 사진 위에 살짝 걸치는 장식.
const { app, BrowserWindow } = require('electron')
const fs = require('fs')
const path = require('path')
const { pathToFileURL } = require('url')

const ROOT = path.resolve(__dirname, '../..')
const FRAMES = path.join(ROOT, 'resources/frames')
const only = process.argv.slice(2).filter((a) => a.startsWith('xmas-'))

async function main() {
  const { DESIGNS } = await import(pathToFileURL(path.join(__dirname, 'designs.mjs')).href)
  const { DEFS } = await import(pathToFileURL(path.join(__dirname, 'shapes.mjs')).href)
  const svg = (body) =>
    `<svg xmlns="http://www.w3.org/2000/svg" width="2400" height="3600" viewBox="0 0 1200 1800"><defs>${DEFS}</defs>${body}</svg>`

  const win = new BrowserWindow({ show: false, webPreferences: { offscreen: true } })
  await win.loadURL('about:blank')
  for (const [id, design] of Object.entries(DESIGNS)) {
    if (only.length && !only.includes(id)) continue
    const dir = path.join(FRAMES, id)
    const frame = JSON.parse(fs.readFileSync(path.join(dir, 'frame.json'), 'utf8'))
    const { base, top = '' } = design(frame)
    const url = await win.webContents.executeJavaScript(`(async () => {
      const load = async (text) => {
        const img = new Image()
        img.src = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml' }))
        await img.decode()
        return img
      }
      const big = document.createElement('canvas')
      big.width = 2400; big.height = 3600
      const g = big.getContext('2d')
      g.drawImage(await load(${JSON.stringify(svg(base))}), 0, 0)
      for (const s of ${JSON.stringify(frame.slots)}) g.clearRect(s.x * 2, s.y * 2, s.w * 2, s.h * 2)
      g.drawImage(await load(${JSON.stringify(svg(top))}), 0, 0)
      const out = document.createElement('canvas')
      out.width = 1200; out.height = 1800
      const o = out.getContext('2d')
      o.imageSmoothingQuality = 'high'
      o.drawImage(big, 0, 0, 1200, 1800)
      return out.toDataURL('image/png')
    })()`)
    const png = Buffer.from(url.split(',')[1], 'base64')
    fs.writeFileSync(path.join(dir, 'overlay.png'), png)
    console.log(`${id}  ${(png.length / 1024).toFixed(0)}KB`)
  }
}

app
  .whenReady()
  .then(main)
  .then(
    () => app.exit(0),
    (err) => {
      console.error(err)
      app.exit(1)
    }
  )
