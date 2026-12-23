// 프레임 그림에 쓰는 모양들. 모두 SVG 조각(문자열)을 돌려준다. 좌표는 1200x1800 기준 px.

/** 씨앗이 같으면 늘 같은 순서로 나오는 난수 (다시 만들어도 그림이 바뀌지 않게) */
export function rng(seed) {
  let a = seed >>> 0
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  return {
    next,
    range: (lo, hi) => lo + (hi - lo) * next(),
    pick: (xs) => xs[Math.floor(next() * xs.length)]
  }
}

const f = (n) => Number(n.toFixed(2))
const rad = (deg) => (deg * Math.PI) / 180
export const at = (x, y, rot, scale, body) =>
  `<g transform="translate(${f(x)} ${f(y)}) rotate(${f(rot)}) scale(${scale})">${body}</g>`

/** 여러 그림이 함께 쓰는 색 번짐과 그림자 */
export const DEFS = `
<radialGradient id="berry" cx=".36" cy=".3" r=".8"><stop offset="0" stop-color="#ff7a6b"/><stop offset=".35" stop-color="#d9182f"/><stop offset="1" stop-color="#7d0a1c"/></radialGradient>
<linearGradient id="hollyA" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#174a33"/><stop offset="1" stop-color="#2f7d55"/></linearGradient>
<linearGradient id="hollyB" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#0f3726"/><stop offset="1" stop-color="#226344"/></linearGradient>
<filter id="lift" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="7" stdDeviation="9" flood-color="#1d0609" flood-opacity=".34"/></filter>
<filter id="liftS" x="-30%" y="-30%" width="160%" height="170%"><feDropShadow dx="0" dy="3" stdDeviation="3" flood-color="#1d0609" flood-opacity=".36"/></filter>
<radialGradient id="glow"><stop offset="0" stop-color="#ffc85a" stop-opacity=".5"/><stop offset="1" stop-color="#ffc85a" stop-opacity="0"/></radialGradient>`

// ---------- 식물 ----------

/** 가시가 있는 호랑가시 잎. 왼쪽 끝(0,0)에서 오른쪽으로 길이 L */
export function hollyLeaf(L, W, flip = false) {
  const tips = [0.2, 0.46, 0.73]
  const prof = [0.82, 1, 0.74]
  const side = (sgn) => {
    let d = ''
    let px = 0
    tips.forEach((t, i) => {
      const x = L * t
      const y = sgn * W * 0.5 * prof[i]
      d += `Q${f((px + x) / 2 + L * 0.03)} ${f(sgn * W * 0.2)} ${f(x + L * 0.03)} ${f(y)} `
      px = x
    })
    return d + `Q${f(L * 0.84)} ${f(sgn * W * 0.14)} ${f(L)} 0 `
  }
  const a = flip ? 'hollyB' : 'hollyA'
  const b = flip ? 'hollyA' : 'hollyB'
  const veins = tips
    .map(
      (t) =>
        `M${f(L * (t - 0.1))} 0 L${f(L * (t + 0.01))} ${f(-W * 0.3)} M${f(L * (t - 0.1))} 0 L${f(L * (t + 0.01))} ${f(W * 0.3)}`
    )
    .join(' ')
  return (
    `<path d="M0 0 ${side(-1)}Z" fill="url(#${a})"/><path d="M0 0 ${side(1)}Z" fill="url(#${b})"/>` +
    `<path d="M0 0 L${f(L * 0.95)} 0" stroke="#a9d3b0" stroke-opacity=".75" stroke-width="${f(W * 0.035)}" stroke-linecap="round"/>` +
    `<path d="${veins}" stroke="#a9d3b0" stroke-opacity=".35" stroke-width="${f(W * 0.022)}" fill="none"/>`
  )
}

export const berry = (x, y, r) =>
  `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="url(#berry)"/>` +
  `<ellipse cx="${f(x - r * 0.32)}" cy="${f(y - r * 0.38)}" rx="${f(r * 0.24)}" ry="${f(r * 0.16)}" fill="#fff" opacity=".8" transform="rotate(-35 ${f(x - r * 0.32)} ${f(y - r * 0.38)})"/>`

/** 호랑가시 한 묶음: 잎 여러 장과 열매 셋 */
export function holly(x, y, size, rot, angles = [-38, 24, 150]) {
  const leaves = angles
    .map((a, i) => at(0, 0, a, 1, hollyLeaf(size * (0.92 - i * 0.07), size * 0.5, i % 2 === 1)))
    .join('')
  const r = size * 0.115
  return at(
    x,
    y,
    rot,
    1,
    `<g filter="url(#liftS)">${leaves}${berry(-r * 0.9, r * 0.3, r)}${berry(r * 0.95, -r * 0.25, r)}${berry(r * 0.15, r * 1.45, r * 0.92)}</g>`
  )
}

/** 전나무 가지. (0,0)에서 오른쪽으로 길이 L, 살짝 휜다 */
export function fir(L, seed, { spread = 1, bend = 0.12, tone = 0 } = {}) {
  const r = rng(seed)
  const pal = [
    ['#0f3324', '#1c4f38', '#2e7350'],
    ['#17402d', '#2a6648', '#4d9068']
  ][tone]
  const strokes = [[], [], []]
  const n = Math.round(L / 4.2)
  for (let i = 0; i < n; i++) {
    const t = i / n
    const x = L * t
    const y = -L * bend * Math.sin(t * Math.PI * 0.6)
    const len = (L * 0.1 + 20) * (1 - t * 0.62) * spread
    for (const sgn of [-1, 1]) {
      const a = rad(sgn * r.range(34, 58) * (1 - t * 0.45) - bend * 60 * (1 - t))
      const l = len * r.range(0.78, 1.12)
      const c = Math.min(2, Math.floor(r.next() * 3))
      strokes[c].push(
        `M${f(x)} ${f(y)}q${f(Math.cos(a) * l * 0.55)} ${f(Math.sin(a) * l * 0.42)} ${f(Math.cos(a) * l)} ${f(Math.sin(a) * l)}`
      )
    }
  }
  const end = -L * bend * Math.sin(Math.PI * 0.6)
  return (
    `<path d="M0 0 Q${f(L * 0.5)} ${f(-L * bend * 1.1)} ${f(L)} ${f(end)}" stroke="#5b3a22" stroke-width="5" fill="none" stroke-linecap="round"/>` +
    strokes
      .map(
        (s, i) =>
          `<path d="${s.join('')}" stroke="${pal[i]}" stroke-width="${3.6 - i * 0.4}" fill="none" stroke-linecap="round"/>`
      )
      .join('')
  )
}

/** 솔방울. 가운데 (0,0), 위쪽이 꼭지 */
export function pinecone(h) {
  const w = h * 0.68
  let out = `<ellipse rx="${f(w * 0.46)}" ry="${f(h * 0.48)}" fill="#3d2414"/>`
  const rows = 7
  for (let i = 0; i < rows; i++) {
    const t = i / (rows - 1)
    const y = -h * 0.42 + t * h * 0.8
    const half = w * 0.5 * Math.sin(Math.PI * (0.18 + t * 0.7))
    const n = i % 2 ? 4 : 3
    for (let k = 0; k < n; k++) {
      const x = n === 1 ? 0 : -half + (2 * half * k) / (n - 1)
      const sw = w * 0.17
      out += `<path d="M${f(x - sw)} ${f(y)}Q${f(x)} ${f(y - h * 0.1)} ${f(x + sw)} ${f(y)}Q${f(x + sw * 0.5)} ${f(y + h * 0.13)} ${f(x)} ${f(y + h * 0.14)}Q${f(x - sw * 0.5)} ${f(y + h * 0.13)} ${f(x - sw)} ${f(y)}Z" fill="${(i + k) % 2 ? '#7a4d2c' : '#8f5e38'}" stroke="#3d2414" stroke-width="1.6"/>`
      out += `<path d="M${f(x - sw * 0.6)} ${f(y + h * 0.075)}Q${f(x)} ${f(y + h * 0.14)} ${f(x + sw * 0.6)} ${f(y + h * 0.075)}" stroke="#d3a878" stroke-width="2" fill="none"/>`
    }
  }
  return out
}

/** 리스: 전나무 가지를 둥글게 두르고 열매와 리본을 단다 */
export function wreath(x, y, r, bowColor = 'red') {
  const rd = rng(Math.round(x + y))
  let g = ''
  for (let i = 0; i < 16; i++) {
    const a = (360 * i) / 16
    g += at(
      Math.cos(rad(a)) * r,
      Math.sin(rad(a)) * r,
      a + 100 + rd.range(-8, 8),
      f((r / 58) * 0.62),
      fir(72, 40 + i, { bend: -0.16, tone: i % 2 })
    )
  }
  for (let i = 0; i < 8; i++) {
    const a = rad(i * 45 + rd.range(-9, 9) - 20)
    g += berry(Math.cos(a) * r * 1.02, Math.sin(a) * r * 1.02, r * 0.09)
  }
  return at(
    x,
    y,
    0,
    1,
    `<g filter="url(#liftS)">${g}</g>` + at(0, r * 0.98, 0, f(r / 150), bow(bowColor))
  )
}

// ---------- 리본 ----------

const SATIN = {
  red: ['#f0485a', '#c2122c', '#7c0a1b'],
  green: ['#3f9468', '#1b5e40', '#0b3322'],
  cream: ['#ffffff', '#f3e2c4', '#c9ab7e']
}

/** 새틴 나비 리본. 가운데 매듭이 (0,0), 폭 약 270 */
export function bow(color, tails = true) {
  const [hi, mid, lo] = SATIN[color]
  const id = `bow-${color}`
  const loop = `<path d="M0 -4C26 -62 98 -92 128 -58C150 -30 138 34 106 46C70 56 24 26 0 6Z" fill="url(#${id})"/>
    <path d="M16 -2C46 -34 92 -50 108 -32C118 -12 100 20 84 24C58 24 34 10 16 4Z" fill="${lo}"/>
    <path d="M16 -2C46 -34 92 -50 108 -32C80 -30 46 -14 16 0Z" fill="${mid}" opacity=".55"/>
    <path d="M10 -14C36 -56 90 -78 118 -56" stroke="${hi}" stroke-width="5" fill="none" stroke-linecap="round" opacity=".75"/>
    <path d="M8 6C34 26 70 44 100 38" stroke="${lo}" stroke-width="3" fill="none" stroke-linecap="round" opacity=".6"/>`
  const tail = `<path d="M-4 8C14 50 34 84 52 138L84 112L104 122C84 74 48 36 14 4Z" fill="url(#${id}t)"/><path d="M8 14C30 48 52 80 68 116" stroke="${hi}" stroke-width="4" fill="none" opacity=".45" stroke-linecap="round"/>`
  return `<defs><linearGradient id="${id}" x1="0" y1="0" x2=".5" y2="1"><stop offset="0" stop-color="${hi}"/><stop offset=".45" stop-color="${mid}"/><stop offset="1" stop-color="${lo}"/></linearGradient>
    <linearGradient id="${id}t" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${lo}"/><stop offset=".35" stop-color="${mid}"/><stop offset="1" stop-color="${mid}"/></linearGradient></defs>
    <g filter="url(#lift)">${tails ? tail + `<g transform="scale(-1 1) rotate(6)">${tail}</g>` : ''}${loop}<g transform="scale(-1 1) rotate(-3)">${loop}</g>
    <path d="M-22 -24C-8 -32 10 -32 23 -23C30 -8 29 12 22 25C8 32 -10 32 -23 24C-30 8 -29 -10 -22 -24Z" fill="url(#${id})"/>
    <path d="M-9 -24C-13 -6 -12 10 -8 25M8 -25C5 -8 6 8 10 24" stroke="${lo}" stroke-width="3" fill="none" opacity=".55"/></g>`
}

/** 길게 뻗은 새틴 띠 */
export function ribbon(x, y, w, h, color, vertical) {
  const [hi, mid, lo] = SATIN[color]
  const id = `rb-${color}-${vertical ? 'v' : 'h'}`
  const dir = vertical ? 'x1="0" y1="0" x2="1" y2="0"' : 'x1="0" y1="0" x2="0" y2="1"'
  const edge = vertical
    ? `<path d="M${x + 6} ${y}V${y + h}M${x + w - 6} ${y}V${y + h}" stroke="${hi}" stroke-opacity=".5" stroke-width="2" stroke-dasharray="7 5"/>`
    : `<path d="M${x} ${y + 6}H${x + w}M${x} ${y + h - 6}H${x + w}" stroke="${hi}" stroke-opacity=".5" stroke-width="2" stroke-dasharray="7 5"/>`
  return `<defs><linearGradient id="${id}" ${dir}><stop offset="0" stop-color="${lo}"/><stop offset=".22" stop-color="${mid}"/><stop offset=".46" stop-color="${hi}"/><stop offset=".62" stop-color="${mid}"/><stop offset="1" stop-color="${lo}"/></linearGradient></defs>
    <rect x="${x}" y="${y}" width="${w}" height="${h}" fill="url(#${id})" filter="url(#lift)"/>${edge}`
}

// ---------- 소품 ----------

export function snowflake(x, y, r, color, w = 2, rot = 0) {
  let d = ''
  for (let i = 0; i < 6; i++) {
    const a = rad(i * 60)
    const p = (t, da = 0, l = 0) =>
      `${f(Math.cos(a) * r * t + Math.cos(a + da) * l)} ${f(Math.sin(a) * r * t + Math.sin(a + da) * l)}`
    d += `M0 0L${p(1)}M${p(0.45)}L${p(0.45, 0.9, r * 0.3)}M${p(0.45)}L${p(0.45, -0.9, r * 0.3)}M${p(0.72)}L${p(0.72, 0.9, r * 0.2)}M${p(0.72)}L${p(0.72, -0.9, r * 0.2)}`
  }
  return at(
    x,
    y,
    rot,
    1,
    `<path d="${d}" stroke="${color}" stroke-width="${w}" stroke-linecap="round" fill="none"/>`
  )
}

/** 박하사탕 */
export function peppermint(x, y, r, rot = 0) {
  let g = ''
  for (let i = 0; i < 6; i++) {
    const a = rad(i * 60)
    const b = rad(i * 60 + 30)
    const c = (t, da) => `${f(Math.cos(t + da) * r * 0.55)} ${f(Math.sin(t + da) * r * 0.55)}`
    g += `<path d="M0 0Q${c(a, -0.5)} ${f(Math.cos(a) * r)} ${f(Math.sin(a) * r)}A${r} ${r} 0 0 1 ${f(Math.cos(b) * r)} ${f(Math.sin(b) * r)}Q${c(b, -0.5)} 0 0Z" fill="#d3142e"/>`
  }
  return at(
    x,
    y,
    rot,
    1,
    `<g filter="url(#liftS)"><circle r="${r}" fill="#fff"/>${g}<circle r="${r - 1.5}" fill="none" stroke="#7d0a1c" stroke-opacity=".25" stroke-width="3"/><path d="M${f(-r * 0.62)} ${f(-r * 0.42)}A${f(r * 0.76)} ${f(r * 0.76)} 0 0 1 ${f(r * 0.1)} ${f(-r * 0.76)}" stroke="#fff" stroke-width="${f(r * 0.12)}" stroke-linecap="round" fill="none" opacity=".85"/></g>`
  )
}

const BULBS = {
  red: ['#ff9a86', '#e0223a'],
  gold: ['#fff0b8', '#f5b32e'],
  green: ['#b6f0bd', '#2f9e5b'],
  blue: ['#c9e6ff', '#3d86d6']
}
/** 꼬마전구: 소켓이 (0,0), 전구는 아래로 */
export function bulb(x, y, rot, scale, color) {
  const [hi, c] = BULBS[color]
  const id = `bulb-${color}`
  return at(
    x,
    y,
    rot,
    scale,
    `<defs><radialGradient id="${id}" cx=".4" cy=".38" r=".75"><stop offset="0" stop-color="${hi}"/><stop offset=".55" stop-color="${c}"/><stop offset="1" stop-color="${c}"/></radialGradient><radialGradient id="${id}g"><stop offset="0" stop-color="${c}" stop-opacity=".62"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient></defs>
    <circle cy="22" r="42" fill="url(#${id}g)"/><path d="M-7 6C-17 16 -14 34 0 44C14 34 17 16 7 6Z" fill="url(#${id})"/><path d="M-6 17C-9 23 -7 29 -4 32" stroke="#fff" stroke-width="3" stroke-linecap="round" fill="none" opacity=".85"/><rect x="-7" y="-5" width="14" height="12" rx="2.5" fill="#0c2419"/><path d="M-7 -1H7M-7 3H7" stroke="#3f6b55" stroke-width="1.2"/>`
  )
}

/** 굵은 선(두께가 조금씩 흔들리는 짤주머니 아이싱). d 는 path 모양 */
export const icing = (d, w = 12) =>
  `<g fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="${d}" stroke="#7a431c" stroke-opacity=".45" stroke-width="${w}" transform="translate(0 4)"/><path d="${d}" stroke="#eadcc8" stroke-width="${w}"/><path d="${d}" stroke="#fffaf1" stroke-width="${w * 0.72}" transform="translate(-.6 -1.4)"/></g>`

/** 사각형 둘레를 따라 방울 모양으로 짠 아이싱 테두리 */
export function icingBeads(x, y, w, h, r) {
  const pts = []
  const side = (x1, y1, x2, y2) => {
    const len = Math.hypot(x2 - x1, y2 - y1)
    const n = Math.round(len / (r * 1.55))
    for (let i = 0; i < n; i++) pts.push([x1 + ((x2 - x1) * i) / n, y1 + ((y2 - y1) * i) / n])
  }
  side(x, y, x + w, y)
  side(x + w, y, x + w, y + h)
  side(x + w, y + h, x, y + h)
  side(x, y + h, x, y)
  return (
    `<g filter="url(#liftS)">${pts.map(([a, b]) => `<circle cx="${f(a)}" cy="${f(b)}" r="${r}" fill="#f1e4d1"/>`).join('')}</g>` +
    pts
      .map(
        ([a, b]) =>
          `<circle cx="${f(a - r * 0.12)}" cy="${f(b - r * 0.16)}" r="${f(r * 0.76)}" fill="#fffaf2"/>`
      )
      .join('')
  )
}

/** 진저브레드 사람. 머리 위가 y≈-130, 발이 y≈130 */
export function gingerMan(x, y, rot, scale, scarf = '#c8102e') {
  const body = (extra) =>
    `<g stroke-linecap="round" fill="none"><path d="M0 -22V34" stroke-width="${82 + extra}"/><path d="M-12 -18L-78 -40M12 -18L78 -40" stroke-width="${46 + extra}"/><path d="M-14 44L-40 104M14 44L40 104" stroke-width="${50 + extra}"/></g><circle cy="-84" r="${47 + extra / 2}"/>`
  return at(
    x,
    y,
    rot,
    scale,
    `<g filter="url(#lift)"><g fill="#8a4a1e" stroke="#8a4a1e">${body(10)}</g></g><g fill="#c98243" stroke="#c98243">${body(0)}</g><g fill="#d9975a" stroke="#d9975a" opacity=".55" transform="translate(-3 -4) scale(.9)">${body(-14)}</g>
    ${icing('M-90 -60q8 6 4 13q-5 8 3 14q5 5 1 12M90 -60q-8 6 -4 13q5 8 -3 14q-5 5 -1 12', 7)}
    ${icing('M-64 92q8 -6 14 1q7 7 14 1q8 -5 14 2M64 92q-8 -6 -14 1q-7 7 -14 1q-8 -5 -14 2', 7)}
    ${icing('M-20 -70q20 20 40 0', 6)}<circle cx="-16" cy="-92" r="6" fill="#4a2410"/><circle cx="16" cy="-92" r="6" fill="#4a2410"/><circle cx="-27" cy="-78" r="7" fill="#e8705f" opacity=".55"/><circle cx="27" cy="-78" r="7" fill="#e8705f" opacity=".55"/>
    <path d="M-36 -46Q0 -28 36 -46L38 -32Q0 -12 -38 -32Z" fill="${scarf}"/><path d="M12 -30L30 -26L26 16L8 12Z" fill="${scarf}"/><path d="M10 4L27 7" stroke="#fff" stroke-width="4"/>
    ${berry(-6, 14, 7)}${berry(-6, 38, 7)}`
  )
}

/** 눈사람. 바닥이 y=0 */
export function snowman(x, y, scale) {
  return at(
    x,
    y,
    0,
    scale,
    `<defs><radialGradient id="sn" cx=".36" cy=".3" r=".85"><stop offset="0" stop-color="#fff"/><stop offset=".6" stop-color="#f3f9fc"/><stop offset="1" stop-color="#b9d3e2"/></radialGradient></defs>
    <ellipse cy="2" rx="104" ry="15" fill="#8fb3c8" opacity=".5"/>
    <path d="M-66 -112L-128 -158M-108 -143L-112 -168M-108 -143L-134 -140" stroke="#6b4226" stroke-width="7" stroke-linecap="round" fill="none"/>
    <path d="M66 -112L124 -172M106 -153L104 -178M106 -153L132 -156" stroke="#6b4226" stroke-width="7" stroke-linecap="round" fill="none"/>
    <circle cy="-76" r="82" fill="url(#sn)"/><circle cy="-190" r="58" fill="url(#sn)"/>
    <circle cx="-19" cy="-202" r="6.5" fill="#26323a"/><circle cx="21" cy="-202" r="6.5" fill="#26323a"/><path d="M2 -190L50 -180L4 -174Z" fill="#f08a34"/><path d="M4 -176L48 -180L26 -178Z" fill="#c9661b"/>
    <circle cx="-34" cy="-184" r="9" fill="#ff9d94" opacity=".55"/><path d="M-18 -168Q2 -154 20 -164" stroke="#26323a" stroke-width="4.5" stroke-linecap="round" fill="none"/>
    <path d="M-52 -148Q0 -120 52 -148L56 -126Q0 -96 -56 -126Z" fill="#cf1830"/><path d="M20 -126L50 -132L60 -62L28 -58Z" fill="#b51229"/><path d="M24 -96L55 -101M26 -80L57 -85" stroke="#fff" stroke-width="6"/><path d="M-44 -140Q0 -116 44 -140" stroke="#f05a68" stroke-width="4" fill="none"/>
    <circle cy="-78" r="7" fill="#26323a"/><circle cy="-48" r="7" fill="#26323a"/>
    <g transform="rotate(-9 0 -240)"><path d="M-54 -226C-54 -286 54 -286 54 -226Z" fill="#1f6a49"/><path d="M-26 -266C-34 -250 -36 -238 -36 -226M0 -271V-226M26 -266C34 -250 36 -238 36 -226" stroke="#124630" stroke-width="4" fill="none"/><rect x="-62" y="-238" width="124" height="25" rx="12" fill="#fff6e6"/><circle cy="-280" r="17" fill="#fff6e6"/></g>`
  )
}

/** 눈 쌓인 전나무. 밑동이 (0,0) */
export function pine(
  x,
  y,
  h,
  { body = '#1f5c42', shade = '#143f2d', snow = '#fff', light = false } = {}
) {
  let g = `<rect x="${f(-h * 0.035)}" y="${f(-h * 0.12)}" width="${f(h * 0.07)}" height="${f(h * 0.12)}" fill="#54361f"/>`
  for (let k = 3; k >= 0; k--) {
    const top = -h + k * h * 0.19
    const bot = top + h * 0.33
    const w = h * (0.13 + k * 0.065)
    const wave = (yy, amp, n, hw) => {
      let d = ''
      for (let i = 0; i < n; i++) d += `q${f(-hw / n)} ${f(amp)} ${f((-2 * hw) / n)} 0`
      return d
    }
    g += `<path d="M0 ${f(top)}Q${f(w * 0.35)} ${f(top + h * 0.18)} ${f(w)} ${f(bot)}${wave(bot, h * 0.035, 5, w)}Q${f(-w * 0.35)} ${f(top + h * 0.18)} 0 ${f(top)}Z" fill="${body}"/>`
    g += `<path d="M0 ${f(top)}Q${f(w * 0.35)} ${f(top + h * 0.18)} ${f(w)} ${f(bot)}q${f(-w * 0.2)} ${f(h * 0.03)} ${f(-w * 0.4)} 0Q${f(w * 0.2)} ${f(top + h * 0.2)} 0 ${f(top)}Z" fill="${shade}" opacity=".75"/>`
    const sy = top + h * 0.15
    const sw = w * 0.44
    g += `<path d="M0 ${f(top - 1)}Q${f(sw * 0.4)} ${f(top + h * 0.08)} ${f(sw)} ${f(sy)}q${f(-sw * 0.25)} ${f(h * 0.04)} ${f(-sw * 0.6)} ${f(h * 0.005)}q${f(-sw * 0.3)} ${f(h * 0.055)} ${f(-sw * 0.7)} ${f(-h * 0.004)}q${f(-sw * 0.4)} ${f(h * 0.035)} ${f(-sw * 0.7)} ${f(-h * 0.001)}Q${f(-sw * 0.4)} ${f(top + h * 0.08)} 0 ${f(top - 1)}Z" fill="${snow}"/>`
  }
  if (light) {
    const cs = ['#ffd36b', '#ff8a7a', '#ffe9b0']
    ;[
      [-0.09, -0.58],
      [0.1, -0.44],
      [-0.14, -0.3],
      [0.05, -0.68],
      [0.17, -0.22],
      [0, -0.35]
    ].forEach(([a, b], i) => {
      g += `<circle cx="${f(a * h)}" cy="${f(b * h)}" r="${f(h * 0.05)}" fill="${cs[i % 3]}" opacity=".3"/><circle cx="${f(a * h)}" cy="${f(b * h)}" r="${f(h * 0.018)}" fill="${cs[i % 3]}"/>`
    })
  }
  return at(x, y, 0, 1, g)
}

/** 불 켜진 집. 왼쪽 아래가 (x, y) */
export function house(x, y, w, h, wall, { chimney = true, door = false } = {}) {
  const roofH = w * 0.42
  const o = 14
  const win = (wx, wy) =>
    `<circle cx="${f(wx + 11)}" cy="${f(wy + 14)}" r="42" fill="url(#glow)"/><rect x="${f(wx)}" y="${f(wy)}" width="22" height="28" rx="2" fill="#ffd877"/><path d="M${f(wx + 11)} ${f(wy)}v28M${f(wx)} ${f(wy + 14)}h22" stroke="#7b4b1c" stroke-width="2.6"/><path d="M${f(wx - 3)} ${f(wy + 29)}h28" stroke="#fff6e6" stroke-width="5" stroke-linecap="round"/>`
  const n = Math.max(1, Math.floor((w - 26) / 44))
  const gap = (w - n * 22) / (n + 1)
  let wins = ''
  for (let i = 0; i < n; i++) {
    if (door && i === n - 1) continue
    wins += win(gap + i * (22 + gap), -h + 16)
  }
  const dx = gap + (n - 1) * (22 + gap) - 2
  const doorArt = door
    ? `<path d="M${f(dx)} 0V-38Q${f(dx + 13)} -54 ${f(dx + 26)} -38V0Z" fill="#a81c30"/><circle cx="${f(dx + 20)}" cy="-18" r="2.4" fill="#ffd36b"/>`
    : ''
  return at(
    x,
    y,
    0,
    1,
    `${chimney ? `<rect x="${f(w * 0.68)}" y="${f(-h - roofH * 0.92)}" width="22" height="${f(roofH * 0.7)}" fill="${wall}"/><rect x="${f(w * 0.68 - 4)}" y="${f(-h - roofH * 0.92 - 9)}" width="30" height="13" rx="6" fill="#fff6e6"/>` : ''}
    <rect y="${f(-h)}" width="${w}" height="${h + 30}" fill="${wall}"/><path d="M${-o + 6} ${f(-h + 5)}L${f(w / 2)} ${f(-h - roofH + 8)}L${w + o - 6} ${f(-h + 5)}Z" fill="${wall}"/>
    <path d="M${-o} ${f(-h + 6)}Q${-o - 5} ${f(-h - 6)} ${-o + 6} ${f(-h - 10)}L${f(w / 2 - 6)} ${f(-h - roofH - 8)}Q${f(w / 2)} ${f(-h - roofH - 14)} ${f(w / 2 + 6)} ${f(-h - roofH - 8)}L${w + o - 6} ${f(-h - 10)}Q${w + o + 5} ${f(-h - 6)} ${w + o} ${f(-h + 6)}Q${f(w + o - 12)} ${f(-h + 10)} ${f(w + o - 20)} ${f(-h - 3)}L${f(w / 2)} ${f(-h - roofH + 14)}L${-o + 20} ${f(-h - 3)}Q${-o + 12} ${f(-h + 10)} ${-o} ${f(-h + 6)}Z" fill="#fff6e6"/>${wins}${doorArt}`
  )
}
