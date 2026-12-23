// 크리스마스 프레임 8개의 그림. 각 함수는 frame.json 을 받아 { base, top } 을 돌려준다.
//  base: 사진 뒤에 깔리는 그림 (사진 칸은 render.cjs 가 뚫는다)
//  top:  사진 위로 살짝 걸치는 장식
//
// 인쇄 여백: 테두리 없는 인쇄는 가장자리가 1~3mm(12~35px) 잘린다. 바탕은 끝까지 채우고,
// 잘리면 안 되는 것(사진, 글자, QR, 판)은 56px 이상 안쪽에 둔다.
// QR 자리 밑에는 작은 장식을 둔다: 업로드를 켜면 QR 이 덮고, 끄면 장식이 보인다.
import {
  at,
  berry,
  bow,
  bulb,
  fir,
  gingerMan,
  holly,
  house,
  icing,
  icingBeads,
  peppermint,
  pine,
  pinecone,
  ribbon,
  rng,
  snowflake,
  snowman,
  wreath
} from './shapes.mjs'

/** 사진 둘레의 흰 종이 */
const mats = (slots, b, fill = '#fff', r = 4) =>
  `<g filter="url(#lift)">${slots.map((s) => `<rect x="${s.x - b}" y="${s.y - b}" width="${s.w + b * 2}" height="${s.h + b * 2}" rx="${r}" fill="${fill}"/>`).join('')}</g>`

const mid = (q) => [q.x + q.size / 2, q.y + q.size / 2]

// ---------- 캔디케인 스트립 ----------
function candyStrip({ qr }) {
  const panels = [0, 600].map((dx) => ({ x: 56 + dx, y: 56, w: 488, h: 1688 }))
  const lace = ({ x, y, w, h }) => {
    const r = 11
    let c = ''
    const nx = Math.round(w / 21)
    const ny = Math.round(h / 21)
    for (let i = 0; i <= nx; i++)
      for (const yy of [y, y + h]) c += `<circle cx="${x + (w * i) / nx}" cy="${yy}" r="${r}"/>`
    for (let i = 1; i < ny; i++)
      for (const xx of [x, x + w]) c += `<circle cx="${xx}" cy="${y + (h * i) / ny}" r="${r}"/>`
    return c
  }
  return {
    base: `<defs><linearGradient id="cr" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="#a80d26"/><stop offset=".3" stop-color="#dc1b36"/><stop offset=".55" stop-color="#d3142e"/><stop offset="1" stop-color="#a80d26"/></linearGradient>
      <linearGradient id="cw" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="#f1dccb"/><stop offset=".3" stop-color="#fffdf8"/><stop offset=".7" stop-color="#fffaf2"/><stop offset="1" stop-color="#f1dccb"/></linearGradient>
      <pattern id="candy" width="132" height="132" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="132" height="132" fill="#fff"/><rect x="58" width="74" height="132" fill="url(#cw)"/><rect width="58" height="132" fill="url(#cr)"/><rect x="9" width="7" height="132" fill="#fff" opacity=".2"/><rect x="76" width="9" height="132" fill="#d3142e"/><rect x="105" width="9" height="132" fill="#d3142e"/></pattern></defs>
      <rect width="1200" height="1800" fill="url(#candy)"/>
      <g filter="url(#lift)" fill="#fff">${panels.map((p) => lace(p) + `<rect x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}"/>`).join('')}</g>
      ${panels.map((p) => `<path d="M${p.x + 22} 1548H${p.x + 466}" stroke="#1e5b3e" stroke-opacity=".45" stroke-width="2.5" stroke-dasharray="1 9" stroke-linecap="round"/>`).join('')}
      ${qr.map((q) => peppermint(q.x + 60, q.y + 84, 46, 12) + peppermint(q.x + 112, q.y + 46, 28, 40)).join('')}`,
    top: panels.map((p) => at(p.x + p.w / 2, 62, 0, 0.42, bow('green'))).join('')
  }
}

// ---------- 크리스마스 카드 ----------
function card({ slots, qr }) {
  const r = rng(5)
  const [qx, qy] = mid(qr[0])
  let green = ''
  // 뒤쪽 전나무: 아래 가장자리를 따라 양쪽에서 가운데로 눕는다
  for (let i = 0; i < 13; i++) {
    const x = -40 + i * 104
    green += at(
      x,
      1812 + r.range(-8, 14),
      (x < 600 ? -52 : -128) + r.range(-16, 16),
      1,
      fir(r.range(140, 195), 100 + i, { tone: i % 2 })
    )
  }
  for (let i = 0; i < 9; i++) {
    const left = i < 5
    green += at(
      left ? -30 + i * 120 : 1230 - (i - 5) * 130,
      1782 + r.range(-8, 16),
      left ? -16 + r.range(-9, 9) : 196 + r.range(-9, 9),
      1,
      fir(r.range(200, 250), 140 + i, { tone: (i + 1) % 2 })
    )
  }
  const sprigs = [
    [118, 1742, 120, -20],
    [392, 1766, 104, 8],
    [640, 1772, 112, -10],
    [878, 1764, 106, 14],
    [1096, 1736, 124, -30]
  ]
  const loose = [
    [318, 1752],
    [196, 1716],
    [520, 1742],
    [706, 1744],
    [826, 1712],
    [986, 1730],
    [60, 1690],
    [1140, 1684]
  ]
  return {
    base: `<defs><pattern id="laid" width="1200" height="7" patternUnits="userSpaceOnUse"><rect width="1200" height="7" fill="#fdf4e3"/><rect width="1200" height="1.4" fill="#f9ecd6"/></pattern></defs>
      <rect width="1200" height="1800" fill="url(#laid)"/>${mats(slots, 12, '#fff', 0)}
      ${snowflake(340, 1532, 20, '#1e5b3e', 3.4, 12)}${snowflake(390, 1536, 13, '#c8102e', 2.6, 0)}
      ${wreath(qx, qy - 6, 42)}
      <g filter="url(#liftS)">${green}</g>
      ${sprigs.map(([x, y, z, a], i) => holly(x, y, z, a, i % 2 ? [-150, -30, 80] : [-140, -48, 20])).join('')}${loose.map(([x, y]) => berry(x, y, 10)).join('')}
      ${at(262, 1722, -28, 1, `<g filter="url(#liftS)">${pinecone(98)}</g>`)}${at(768, 1728, 24, 1, `<g filter="url(#liftS)">${pinecone(88)}</g>`)}`,
    top: `<g filter="url(#liftS)">${at(66, 66, 6, 1, fir(210, 61, { tone: 0 }))}${at(66, 66, 78, 1, fir(170, 62, { tone: 1, bend: -0.12 }))}${at(66, 66, 40, 0.8, fir(150, 63, { tone: 1 }))}</g>${holly(70, 70, 104, 30, [-40, 40, 165])}`
  }
}

// ---------- 니트 두컷 ----------
const CELL = [12, 10.5]
const MOTIF = {
  snow: ['...x...', '.x.x.x.', '..xxx..', 'xxx.xxx', '..xxx..', '.x.x.x.', '...x...'],
  tree: [
    '....x....',
    '...xxx...',
    '..xxxxx..',
    '...xxx...',
    '..xxxxx..',
    '.xxxxxxx.',
    '..xxxxx..',
    '.xxxxxxx.',
    'xxxxxxxxx',
    '....x....'
  ],
  heart: ['.xx.xx.', 'xxxxxxx', 'xxxxxxx', '.xxxxx.', '..xxx..', '...x...'],
  deer: [
    'x..x...x..x',
    '.x.x...x.x.',
    '..xx...xx..',
    '...xx.xx...',
    '....xxx....',
    '.xxxxxxxxx.',
    '...xxxxx...',
    '....xxx....',
    '....xxx....',
    '.....x.....'
  ]
}
function knit({ slots, qr }) {
  const [cw, ch] = CELL
  const cols = 1200 / cw
  const rows = Math.ceil(1800 / ch)
  const grid = Array.from({ length: rows }, () => Array(cols).fill('r'))
  const stamp = (m, c0, r0, ink) =>
    m.forEach((line, r) =>
      [...line].forEach(
        (ch2, c) => ch2 === 'x' && grid[r0 + r]?.[c0 + c] && (grid[r0 + r][c0 + c] = ink)
      )
    )
  const zig = (r0, ink, up = false) => {
    for (let c = 0; c < cols; c++) {
      const k = c % 6
      const v = k < 4 ? k : 6 - k
      grid[r0 + (up ? 3 - v : v)][c] = ink
    }
  }
  const line = (r0, ink, step = 1) => {
    for (let c = 0; c < cols; c += step) grid[r0][c] = ink
  }
  // 위: 눈송이·하트·트리를 한 줄로
  ;['snow', 'heart', 'snow', 'tree', 'snow', 'heart', 'snow'].forEach((n, i) => {
    const m = MOTIF[n]
    stamp(
      m,
      Math.round(14 + i * 12 - m[0].length / 2),
      Math.round(13 - m.length / 2),
      n === 'tree' ? 'g' : 'c'
    )
  })
  line(6, 'g')
  line(7, 'c', 2)
  line(19, 'c', 2)
  line(20, 'g')
  // 양옆: 사슴·눈송이·트리·하트를 엇갈리게
  const L = ['deer', 'snow', 'tree', 'heart', 'deer', 'snow', 'tree']
  L.forEach((n, i) => {
    const put = (name, col, row) =>
      stamp(
        MOTIF[name],
        Math.round(col - MOTIF[name][0].length / 2),
        row,
        name === 'tree' ? 'g' : 'c'
      )
    put(n, 9.5, 26 + i * 16)
    put(L[(i + 2) % 4], 90.5, 26 + i * 16)
  })
  // 아래: 지그재그 두 줄
  zig(138, 'c')
  zig(163, 'c', true)
  const r = rng(11)
  const tone = {
    r: ['#b81a30', '#af152b', '#c02037'],
    c: ['#fbefd8', '#f5e6ca', '#fff5e2'],
    g: ['#2c7a55', '#256d4b', '#33865f']
  }
  const defs = Object.entries(tone)
    .flatMap(([k, xs]) =>
      xs.map(
        (c, i) =>
          `<g id="k${k}${i}"><path d="M.5 -1.2C3.4 -.4 6 5 6 11.4C2.6 10.4 -.2 5.6 .5 -1.2Z" fill="${c}"/><path d="M11.5 -1.2C8.6 -.4 6 5 6 11.4C9.4 10.4 12.2 5.6 11.5 -1.2Z" fill="${c}"/><path d="M1.6 1.2C2.6 3.4 4 6.4 5 8.6M10.4 1.2C9.4 3.4 8 6.4 7 8.6" stroke="#fff" stroke-opacity="${k === 'c' ? 0.5 : 0.17}" stroke-width="1.1" fill="none" stroke-linecap="round"/></g>`
      )
    )
    .join('')
  const st = grid
    .map((row, y) =>
      row
        .map(
          (k, x) => `<use href="#k${k}${Math.floor(r.next() * 3)}" x="${x * cw}" y="${y * ch}"/>`
        )
        .join('')
    )
    .join('')
  const lb = { x: 96, y: 1522, w: 1008, h: 212 }
  const [qx, qy] = mid(qr[0])
  return {
    base: `<defs>${defs}<pattern id="weave" width="6" height="6" patternUnits="userSpaceOnUse"><rect width="6" height="6" fill="#fbf1dc"/><path d="M0 1.5H3M3 4.5H6" stroke="#efdfc0" stroke-width="1.6"/></pattern></defs>
      <rect width="1200" height="1800" fill="#6d0a1a"/>${st}${mats(slots, 14, '#fffdf8', 0)}
      <g filter="url(#lift)"><rect x="${lb.x}" y="${lb.y}" width="${lb.w}" height="${lb.h}" rx="10" fill="url(#weave)"/></g>
      <rect x="${lb.x + 13}" y="${lb.y + 13}" width="${lb.w - 26}" height="${lb.h - 26}" rx="4" fill="none" stroke="#b81a30" stroke-width="4" stroke-dasharray="15 9" stroke-linecap="round"/>
      ${at(qx, qy - 4, 0, 1, `<path d="M0 52C-70 6 -58 -46 -26 -46C-10 -46 0 -34 0 -22C0 -34 10 -46 26 -46C58 -46 70 6 0 52Z" fill="#b81a30" filter="url(#liftS)"/><path d="M0 38C-52 2 -44 -34 -24 -34C-10 -34 0 -22 0 -8C0 -22 10 -34 24 -34C44 -34 52 2 0 38Z" fill="none" stroke="#fbf1dc" stroke-width="3" stroke-dasharray="8 6" stroke-linecap="round"/>`)}`
  }
}

// ---------- 겨울밤 2x2 ----------
function night({ slots, qr }) {
  const r = rng(7)
  let stars = ''
  for (let i = 0; i < 520; i++) {
    const y = r.range(0, 1640)
    stars += `<circle cx="${r.range(0, 1200).toFixed(1)}" cy="${y.toFixed(1)}" r="${r.pick([1.1, 1.5, 2, 2.7]).toFixed(1)}" fill="#fff6e6" opacity="${(r.range(0.35, 0.95) * (1 - y / 2600)).toFixed(2)}"/>`
  }
  const tw = [
    [52, 214, 17],
    [78, 610, 11],
    [40, 1010, 14],
    [66, 1330, 10],
    [1152, 420, 12],
    [1130, 700, 17],
    [1160, 1080, 12],
    [600, 300, 11],
    [598, 980, 14],
    [600, 1296, 9],
    [738, 1432, 11],
    [872, 1444, 8]
  ]
  const twinkle = tw
    .map(
      ([x, y, s]) =>
        `<path d="M${x} ${y - s}Q${x + s * 0.12} ${y - s * 0.12} ${x + s} ${y}Q${x + s * 0.12} ${y + s * 0.12} ${x} ${y + s}Q${x - s * 0.12} ${y + s * 0.12} ${x - s} ${y}Q${x - s * 0.12} ${y - s * 0.12} ${x} ${y - s}Z" fill="#ffd87a"/>`
    )
    .join('')
  const [qx, qy] = mid(qr[0])
  const q = qr[0]
  const far = [
    [30, 1668, 74],
    [100, 1662, 88],
    [232, 1656, 66],
    [420, 1652, 70],
    [560, 1656, 62],
    [676, 1652, 96],
    [840, 1658, 82],
    [1010, 1660, 104],
    [1120, 1664, 128],
    [1186, 1668, 92]
  ]
  return {
    base: `<defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0d1a38"/><stop offset=".55" stop-color="#1b3260"/><stop offset=".86" stop-color="#3b5688"/><stop offset=".95" stop-color="#6d7fa6"/></linearGradient>
      <radialGradient id="moonG"><stop offset="0" stop-color="#ffe9b0" stop-opacity=".55"/><stop offset="1" stop-color="#ffe9b0" stop-opacity="0"/></radialGradient>
      <linearGradient id="hillA" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b9c8e2"/><stop offset="1" stop-color="#8fa4c8"/></linearGradient>
      <linearGradient id="hillB" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fdf8ee"/><stop offset="1" stop-color="#cfdaeb"/></linearGradient></defs>
      <rect width="1200" height="1800" fill="url(#sky)"/>${stars}
      <circle cx="806" cy="1462" r="120" fill="url(#moonG)"/><path d="M822 1418A46 46 0 1 0 846 1486A38 38 0 1 1 822 1418Z" fill="#fff0c4"/>
      ${twinkle}
      <path d="M0 1668Q180 1628 380 1654T760 1648T1200 1664V1800H0Z" fill="url(#hillA)"/>
      ${far.map(([x, y, h]) => pine(x, y, h, { body: '#20426a', shade: '#16335a', snow: '#dfe8f5' })).join('')}
      ${house(150, 1714, 104, 56, '#7a3b32')}${house(286, 1718, 142, 66, '#4a3a55', { door: true })}${house(566, 1716, 112, 58, '#8a4a34')}${house(712, 1720, 150, 64, '#3f4f6e', { door: true })}${house(912, 1716, 106, 60, '#74403c')}
      ${at(476, 1716, 0, 0.74, `<rect y="-70" width="60" height="96" fill="#5b4a63"/><path d="M-4 -68L30 -152L64 -68Z" fill="#fff6e6"/><path d="M30 -152V-178M21 -168H39" stroke="#ffd87a" stroke-width="4" stroke-linecap="round"/><path d="M20 -22V-44Q30 -60 40 -44V-22Z" fill="#ffd877"/><circle cx="30" cy="-34" r="44" fill="url(#glow)"/>`)}
      <path d="M0 1738Q150 1704 330 1730T690 1728T1010 1730T1200 1716V1800H0Z" fill="url(#hillB)"/>
      ${pine(72, 1758, 150, { light: true })}${pine(1122, 1756, 166, { light: true })}${pine(444, 1752, 74)}${pine(886, 1754, 82)}${pine(1052, 1762, 96)}
      ${mats(slots, 8, '#fff6e6', 5)}
      <rect x="${q.x - 9}" y="${q.y - 9}" width="${q.size + 18}" height="${q.size + 18}" rx="12" fill="#fff6e6" filter="url(#liftS)"/>
      ${at(qx, qy, 0, 1, `<circle r="60" fill="#1b3260"/>` + snowflake(0, 0, 44, '#ffe3a0', 5))}`
  }
}

// ---------- 선물상자 2x2 ----------
function gift({ slots, qr }) {
  const t = { x: 104, y: 1474, w: 992, h: 256 }
  const [qx, qy] = mid(qr[0])
  const bands = (v) => {
    const b = (o, w, c, a) =>
      v
        ? `<rect x="${o}" width="${w}" height="216" fill="${c}" opacity="${a}"/>`
        : `<rect y="${o}" width="216" height="${w}" fill="${c}" opacity="${a}"/>`
    return (
      b(10, 74, '#5d0716', 0.62) +
      b(43, 8, '#e8b04a', 0.75) +
      b(118, 26, '#0f4a33', 0.72) +
      b(156, 26, '#0f4a33', 0.72) +
      b(148, 4, '#fff1da', 0.8) +
      b(200, 4, '#fff1da', 0.55)
    )
  }
  return {
    base: `<defs><pattern id="twH" width="8" height="8" patternUnits="userSpaceOnUse"><path d="M-2 10L10 -2M-6 6L6 -6M2 14L14 2" stroke="#fff" stroke-width="2.8"/></pattern><mask id="twM"><rect width="1200" height="1800" fill="#777"/><rect width="1200" height="1800" fill="url(#twH)"/></mask>
      <pattern id="tv" width="216" height="216" patternUnits="userSpaceOnUse" x="24">${bands(true)}</pattern><pattern id="th" width="216" height="216" patternUnits="userSpaceOnUse" y="40">${bands(false)}</pattern></defs>
      <rect width="1200" height="1800" fill="#c3152e"/><rect width="1200" height="1800" fill="url(#tv)"/><rect width="1200" height="1800" fill="url(#th)" mask="url(#twM)"/>
      ${mats(slots, 13, '#fffdf8', 3)}
      ${ribbon(569, -10, 62, 1820, 'green', true)}${ribbon(-10, slots[0].y + slots[0].h + 11, 1220, 62, 'green', false)}`,
    top: `${at(600, slots[0].y + slots[0].h + 42, 0, 0.98, bow('green'))}
      <g filter="url(#lift)"><path fill-rule="evenodd" d="M${t.x + 62} ${t.y}H${t.x + t.w - 16}Q${t.x + t.w} ${t.y} ${t.x + t.w} ${t.y + 16}V${t.y + t.h - 16}Q${t.x + t.w} ${t.y + t.h} ${t.x + t.w - 16} ${t.y + t.h}H${t.x + 62}L${t.x} ${t.y + t.h - 66}V${t.y + 66}ZM${t.x + 66} ${t.y + t.h / 2}a17 17 0 1 0 -34 0a17 17 0 1 0 34 0Z" fill="#fff3dc"/></g>
      <circle cx="${t.x + 49}" cy="${t.y + t.h / 2}" r="22" fill="none" stroke="#d9a441" stroke-width="9"/><circle cx="${t.x + 49}" cy="${t.y + t.h / 2}" r="26" fill="none" stroke="#a87722" stroke-width="1.6"/>
      <path d="M${t.x + 68} ${t.y + 14}H${t.x + t.w - 14}V${t.y + t.h - 14}H${t.x + 68}L${t.x + 14} ${t.y + t.h - 72}V${t.y + 72}Z" fill="none" stroke="#c8102e" stroke-width="2.5"/>
      ${holly(802, 1660, 78, -14, [-150, -36, 60])}${at(qx, qy - 14, 0, 0.44, bow('red'))}`
  }
}

// ---------- 눈 오는 날 2x2 ----------
function snowDay({ slots, qr }) {
  const r = rng(23)
  let flakes = ''
  for (let i = 0; i < 260; i++)
    flakes += `<circle cx="${r.range(0, 1200).toFixed(1)}" cy="${r.range(0, 1480).toFixed(1)}" r="${r.pick([2.5, 3.5, 5, 7]).toFixed(1)}" fill="#fff" opacity="${r.range(0.6, 1).toFixed(2)}"/>`
  const big = [
    [52, 300, 26],
    [60, 700, 34],
    [48, 1120, 24],
    [1148, 250, 30],
    [1144, 640, 22],
    [1150, 1010, 34]
  ]
  // 사진 위에 소복이 쌓인 눈
  const cap = (s, k) => {
    const x0 = s.x - 20
    const x1 = s.x + s.w + 20
    const y = s.y - 10
    const n = 6
    const wv = Array.from({ length: n }, (_, i) => [12, 26, 9, 21, 14, 28][(i + k * 2) % 6])
    let d = `M${x0} ${y + 6}C${x0 - 6} ${y - 22} ${x0 + 40} ${y - 34} ${x0 + 90} ${y - 28}C${x0 + 190} ${y - 44} ${x0 + 280} ${y - 26} ${x0 + 340} ${y - 34}C${x0 + 420} ${y - 42} ${x1 - 30} ${y - 34} ${x1 - 8} ${y - 18}Q${x1 + 6} ${y - 4} ${x1} ${y + 8}`
    const step = (x1 - x0) / n
    wv.forEach((w, i) => {
      d += `q${-step * 0.18} ${w} ${-step * 0.5} ${w}t${-step * 0.5} ${-w + (i % 2 ? 3 : -3)}`
    })
    return `<g filter="url(#liftB)"><path d="${d}Z" fill="#fff"/></g><path d="M${x0 + 30} ${y - 16}C${x0 + 120} ${y - 30} ${x0 + 220} ${y - 26} ${x0 + 300} ${y - 24}" stroke="#d7e8f2" stroke-width="5" stroke-linecap="round" fill="none"/>`
  }
  const [qx, qy] = mid(qr[0])
  return {
    base: `<defs><linearGradient id="day" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8fc3de"/><stop offset=".7" stop-color="#c6e3f0"/><stop offset="1" stop-color="#eaf5fa"/></linearGradient><linearGradient id="sA" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e9f4fa"/><stop offset="1" stop-color="#c3dcea"/></linearGradient><linearGradient id="sB" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#dcebf4"/></linearGradient></defs>
      <rect width="1200" height="1800" fill="url(#day)"/>${flakes}${big.map(([x, y, s], i) => snowflake(x, y, s, '#fff', 3.4, i * 17)).join('')}
      <path d="M0 1450Q230 1392 520 1440T1200 1410V1800H0Z" fill="url(#sA)"/>
      ${pine(56, 1484, 210)}${pine(566, 1476, 120)}${pine(612, 1482, 88)}${pine(1140, 1474, 250)}
      <path d="M0 1500Q240 1452 560 1480T1200 1456V1800H0Z" fill="url(#sB)"/>
      ${mats(slots, 12)}
      <path d="M0 1770Q300 1740 620 1764T1200 1748V1800H0Z" fill="#cfe3ef"/>
      ${snowman(206, 1742, 0.84)}
      ${at(qx, qy, 0, 1, `<circle r="62" fill="#c6e3f0"/>` + snowflake(0, 0, 48, '#fff', 6))}`,
    top: `<defs><filter id="liftB" x="-10%" y="-40%" width="120%" height="220%"><feDropShadow dx="0" dy="5" stdDeviation="4" flood-color="#2d5a75" flood-opacity=".38"/></filter></defs>${slots.map(cap).join('')}`
  }
}

// ---------- 진저브레드 두컷 ----------
function ginger({ slots, qr }) {
  const r = rng(31)
  let crumbs = ''
  for (let i = 0; i < 900; i++) {
    const dark = r.next() < 0.6
    crumbs += `<circle cx="${r.range(0, 1200).toFixed(1)}" cy="${r.range(0, 1800).toFixed(1)}" r="${r.range(0.8, 2.8).toFixed(1)}" fill="${dark ? '#8a4c1f' : '#e0a669'}" opacity="${r.range(0.25, 0.6).toFixed(2)}"/>`
  }
  const drop = (x, y, c) =>
    `<g filter="url(#liftS)"><path d="M${x - 17} ${y + 13}C${x - 17} ${y - 26} ${x + 17} ${y - 26} ${x + 17} ${y + 13}Q${x} ${y + 20} ${x - 17} ${y + 13}Z" fill="${c}"/></g><path d="M${x - 8} ${y + 2}Q${x - 8} ${y - 11} ${x} ${y - 13}" stroke="#fff" stroke-width="3.4" stroke-linecap="round" fill="none" opacity=".75"/>`
  const [qx, qy] = mid(qr[0])
  // 옆면: 아이싱 덩굴이 물결치고 굽이마다 사탕이 박혀 있다
  const cs = ['#d3142e', '#2f8a5b', '#f0b23c']
  const vine = (x, seed) => {
    const v = rng(seed)
    let d = `M${x} 96`
    let candy = ''
    let y = 96
    for (let s = 1; y < 1400; s = -s) {
      const h = v.range(92, 138)
      d += `C${x + s * 34} ${y + h * 0.3} ${x + s * 34} ${y + h * 0.7} ${x} ${y + h}`
      const cx = x - s * 11
      const cy = y + h * 0.5
      const kind = v.next()
      candy +=
        kind < 0.34
          ? peppermint(cx, cy, 17, v.range(0, 60))
          : kind < 0.8
            ? drop(cx, cy, v.pick(cs))
            : icing(
                `M${cx - 12} ${cy}h24M${cx} ${cy - 12}v24M${cx - 8} ${cy - 8}l16 16M${cx + 8} ${cy - 8}l-16 16`,
                6
              )
      y += h
    }
    return icing(d, 8) + candy
  }
  const side = vine(64, 3) + vine(1136, 8)
  const q = qr[0]
  return {
    base: `<defs><radialGradient id="bake" cx=".5" cy=".45" r=".78"><stop offset="0" stop-color="#cf8b4b"/><stop offset=".7" stop-color="#bd7638"/><stop offset="1" stop-color="#97561f"/></radialGradient></defs>
      <rect width="1200" height="1800" fill="url(#bake)"/>${crumbs}
      ${slots.map((s) => icingBeads(s.x - 6, s.y - 6, s.w + 12, s.h + 12, 13)).join('')}${side}
      ${gingerMan(204, 1622, -5, 0.94)}
      ${peppermint(738, 1692, 30, 10)}${drop(796, 1702, cs[1])}${drop(842, 1704, cs[2])}
      <rect x="${q.x - 12}" y="${q.y - 12}" width="${q.size + 24}" height="${q.size + 24}" rx="20" fill="#fffaf1" filter="url(#liftS)"/>${at(qx, qy, 0, 1, `<path d="M0 52C-70 6 -58 -46 -26 -46C-10 -46 0 -34 0 -22C0 -34 10 -46 26 -46C58 -46 70 6 0 52Z" fill="#c98243" stroke="#8a4a1e" stroke-width="4"/>` + icing('M0 34C-46 2 -40 -30 -24 -30C-10 -30 0 -18 0 -6C0 -18 10 -30 24 -30C40 -30 46 2 0 34', 6))}`
  }
}

// ---------- 꼬마전구 스트립 ----------
function lights({ slots, qr }) {
  const r = rng(41)
  // 바탕: 아래로 늘어진 전나무 가지를 위에서부터 겹겹이
  let boughs = ''
  for (let row = 0; row < 24; row++) {
    for (let col = 0; col < 11; col++) {
      const x = col * 120 + (row % 2 ? 60 : 0) + r.range(-26, 26)
      boughs += at(
        x,
        row * 80 - 90 + r.range(-22, 22),
        90 + r.range(-34, 34),
        1,
        fir(r.range(120, 170), row * 20 + col, {
          tone: r.next() < 0.3 ? 1 : 0,
          bend: r.range(-0.1, 0.1)
        })
      )
    }
    boughs += `<rect width="1200" height="1800" fill="#08201a" opacity=".012"/>`
  }
  const colors = ['red', 'gold', 'green', 'blue', 'gold']
  let wires = ''
  let bulbs = ''
  const half = (ox) => {
    // 사진 양옆으로 물결치며 내려오는 전선
    for (const [cx, flip] of [
      [52, 1],
      [548, -1]
    ]) {
      let d = `M${ox + cx} -20`
      for (let i = 0; i < 9; i++) d += `q${flip * (i % 2 ? -16 : 16)} 82 0 164`
      wires += `<path d="${d}"/>`
      for (let i = 0; i < 9; i++) {
        const y = 66 + i * 164 + r.range(-22, 22)
        if (y > 1400) break
        const out = flip * (i % 2 ? -7 : 10)
        bulbs += bulb(
          ox + cx + out,
          y,
          flip * (i % 2 ? 24 : -24),
          0.94,
          colors[(i + (flip > 0 ? 0 : 2)) % 5]
        )
      }
    }
    // 마지막 사진 아래로 늘어진 전선
    wires += `<path d="M${ox + 52} 1396Q${ox + 300} 1474 ${ox + 548} 1396"/>`
    ;[0.14, 0.32, 0.5, 0.68, 0.86].forEach((t, i) => {
      const x = ox + 52 + 496 * t
      const y = 1396 + 156 * t * (1 - t)
      bulbs += bulb(x, y, (0.5 - t) * 34, 0.86, colors[(i + 2) % 5])
    })
  }
  half(0)
  half(600)
  const panel = [0, 600]
    .map(
      (ox) =>
        `<rect x="${ox + 58}" y="1490" width="484" height="254" rx="14" fill="#fff6e6" filter="url(#lift)"/><rect x="${ox + 67}" y="1499" width="466" height="236" rx="8" fill="none" stroke="#c8102e" stroke-width="2.5"/>`
    )
    .join('')
  return {
    base: `<rect width="1200" height="1800" fill="#0c2b1f"/>${boughs}<rect width="1200" height="1800" fill="#08201a" opacity=".2"/>
      ${mats(slots, 9, '#fff6e6', 3)}<g fill="none" stroke="#07170f" stroke-width="4.5">${wires}</g>${panel}
      ${qr
        .map((q) => {
          const [x, y] = mid(q)
          return (
            at(x - 26, y - 22, 14, 1, bulb(0, 0, 0, 1, 'red')) +
            at(x + 26, y - 26, -14, 1, bulb(0, 0, 0, 1, 'gold'))
          )
        })
        .join('')}`,
    top: bulbs
  }
}

export const DESIGNS = {
  'xmas-candy-strip': candyStrip,
  'xmas-card-3cut': card,
  'xmas-knit-2cut': knit,
  'xmas-night-4cut': night,
  'xmas-classic-2cut': ginger,
  'xmas-strip-4cut': lights,
  'xmas-plaid-4cut': gift,
  'xmas-grid-4cut': snowDay
}
