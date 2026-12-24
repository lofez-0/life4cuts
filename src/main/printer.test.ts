// 가짜 Windows 대기열로 프린터 여러 대를 흉내 내서 나누기·옮기기를 확인한다.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { JOB } from './printWatch'

interface FakeJob {
  id: number
  doc: string
  status: number
  startedAt: number
}
interface FakePrinter {
  status: string
  /** 한 장 뽑는 시간(초) */
  sec: number
  jobs: FakeJob[]
}

const h = vi.hoisted(() => ({
  printers: new Map<string, unknown>(),
  html: new Map<string, string>(),
  nextId: 1,
  /** 대기열에서 지우기 직전에 부른다 */
  beforeRemove: null as null | (() => void)
}))
const printers = h.printers as Map<string, FakePrinter>

/** 종이로 나온 문서 이름 */
let printed: { printer: string; doc: string }[] = []
/** 대기열에서 지운 작업의 그때 상태 */
let removed: number[] = []

vi.mock('fs/promises', () => ({
  writeFile: async (path: string, html: string) => void h.html.set(path, html),
  rm: async () => {}
}))
vi.mock('./printAdopt', () => ({
  // guest 로 시작하는 문서만 저장된 사진이 있다
  findSavedPhoto: async (_dir: string, doc: string) => {
    const sessionId = /^L4C-(guest\d+)-/.exec(doc)?.[1]
    return sessionId ? { sessionId, imagePath: 'C:/x/final.jpg', savedAt: 0 } : null
  }
}))
vi.mock('./logger', () => ({ log: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('./config', () => ({
  getConfig: () => ({ print: { enabled: true, printers: [...h.printers.keys()], secPerSheet: 60 } })
}))
vi.mock('electron', () => ({
  webContents: { getAllWebContents: () => [] },
  BrowserWindow: class {
    title = ''
    async loadFile(path: string): Promise<void> {
      this.title = /<title>(.*?)<\/title>/.exec(h.html.get(path) ?? '')?.[1] ?? ''
    }
    webContents = {
      executeJavaScript: async () => true,
      print: (o: { deviceName: string }, cb: (ok: boolean, why: string) => void) => {
        const p = h.printers.get(o.deviceName) as FakePrinter
        p.jobs.push({ id: h.nextId++, doc: this.title, status: 0, startedAt: 0 })
        cb(true, '')
      }
    }
    isDestroyed = (): boolean => false
    destroy = vi.fn()
  }
}))
vi.mock('child_process', () => ({
  execFile: (
    _path: string,
    _args: string[],
    opts: { env: Record<string, string> },
    cb: (err: Error | null, out: string) => void
  ) => {
    const { L4C_JOBS, L4C_PRINTER, L4C_FORCED } = opts.env
    if (!L4C_JOBS) {
      const p = [...printers].map(([n, x]) => ({
        n,
        s: x.status,
        c: x.jobs.length,
        j: x.jobs.map((j) => ({ i: j.id, d: j.doc, s: j.status }))
      }))
      return cb(null, JSON.stringify({ d: '', p }))
    }
    h.beforeRemove?.()
    const q = printers.get(L4C_PRINTER) as FakePrinter
    const forced = (L4C_FORCED ?? '').split(',')
    const ok: number[] = []
    for (const id of L4C_JOBS.split(',')) {
      const job = q.jobs.find((j) => String(j.id) === id)
      if (!job) continue
      // 예전 코드에는 L4C_FORCED 가 없다 = 모두 지운다
      if (L4C_FORCED !== undefined && job.status !== 0 && !forced.includes(id)) continue
      removed.push(job.status)
      ok.push(job.id)
      // 실제 Windows 처럼, 뽑는 중에 지운 작업은 "지우는 중"으로 맨 앞에 남는다
      if (job.status & JOB.Printing) job.status |= JOB.Deleting
      else q.jobs = q.jobs.filter((j) => j !== job)
    }
    cb(null, JSON.stringify(ok))
  }
}))

/** 1초씩 흘려보내며 맨 앞 장을 뽑는다 */
async function pass(seconds: number, each?: () => void): Promise<void> {
  for (let i = 0; i < seconds; i++) {
    const now = Date.now()
    for (const [name, p] of printers) {
      const head = p.jobs[0]
      if (!head || p.status !== 'Normal' || head.status & JOB.Deleting) continue
      if (!(head.status & JOB.Printing)) {
        head.status = JOB.Printing
        head.startedAt = now
      } else if (now - head.startedAt >= p.sec * 1000) {
        printed.push({ printer: name, doc: head.doc })
        p.jobs.shift()
      }
    }
    await vi.advanceTimersByTimeAsync(1000)
    each?.()
  }
}

const load = (): number[] => [...printers.values()].map((p) => p.jobs.length)
const setup = (...secs: number[]): FakePrinter[] => {
  secs.forEach((sec, i) => printers.set(`P${i + 1}`, { status: 'Normal', sec, jobs: [] }))
  return [...printers.values()]
}
const platform = Object.getOwnPropertyDescriptor(process, 'platform') as PropertyDescriptor
let guest = 0
const send = (m: typeof import('./printer'), copies: number): string => {
  const sessionId = `guest${++guest}`
  m.enqueuePrint({ sessionId, imagePath: 'C:/x/final.jpg', copies })
  return sessionId
}

describe('프린터 여러 대', () => {
  let m: typeof import('./printer')

  beforeEach(async () => {
    // PowerShell 은 Windows 에서만 부르므로 다른 OS 에서 테스트해도 Windows 인 척한다
    Object.defineProperty(process, 'platform', { ...platform, value: 'win32' })
    vi.useFakeTimers({ now: 1_800_000_000_000 })
    vi.resetModules()
    printers.clear()
    h.html.clear()
    h.beforeRemove = null
    printed = []
    removed = []
    m = await import('./printer')
  })
  afterEach(() => {
    vi.clearAllTimers()
    vi.useRealTimers()
    Object.defineProperty(process, 'platform', platform)
  })

  it('한 장에 200초씩 걸려도 장을 옮기지 않고 모두 한 번씩 뽑는다', async () => {
    setup(200, 200, 200)
    for (const n of [5, 5, 3, 6]) {
      send(m, n)
      await pass(60)
    }
    await pass(1600)
    expect(removed).toEqual([])
    expect(printed).toHaveLength(19)
    expect(new Set(printed.map((x) => x.doc)).size).toBe(19)
  })

  it('한 대가 멈추면 기다리던 장만 고르게 옮기고, 뽑는 중인 장은 지우지 않는다', async () => {
    const [p1] = setup(100_000, 90, 90)
    send(m, 9)
    await pass(600)
    expect(removed.every((s) => s === 0)).toBe(true)
    expect(p1.jobs).toHaveLength(1)
    expect(printed).toHaveLength(8)
  })

  it('꺼졌던 프린터가 돌아오면 밀린 장을 다시 나눈다', async () => {
    const [p1] = setup(90, 90, 90)
    p1.status = 'Offline'
    m.startPrinterMonitor()
    await pass(75)
    send(m, 6)
    send(m, 6)
    await pass(5)
    expect(load()).toEqual([0, 6, 6])
    p1.status = 'Normal'
    await pass(15)
    expect(load()).toEqual([4, 4, 4])
    await pass(400)
    expect(printed).toHaveLength(12)
    expect(new Set(printed.map((x) => x.doc)).size).toBe(12)
  })

  it('연결이 번갈아 끊겨도 한 대에 몰리지 않는다', async () => {
    const all = setup(180, 180, 180)
    for (const n of [4, 4, 6, 4]) {
      send(m, n)
      await pass(5)
    }
    let worst = 0
    // 90초마다 두 대씩 끊긴다 (끊긴 프린터는 뽑던 장도 멈춘다)
    for (let round = 0; round < 12; round++) {
      all.forEach((p, i) => (p.status = i === round % 3 ? 'Normal' : 'Offline'))
      await pass(90, () => {
        const v = load()
        worst = Math.max(worst, Math.max(...v) - Math.min(...v))
      })
    }
    expect(worst).toBeLessThanOrEqual(5)
    expect(removed.every((s) => s === 0)).toBe(true)
    all.forEach((p) => (p.status = 'Normal'))
    await pass(1300)
    expect(printed).toHaveLength(18)
    expect(new Set(printed.map((x) => x.doc)).size).toBe(18)
  })

  it('세 대가 모두 멈추면 한 대에 몰린 장을 고르게 나눠 둔다', async () => {
    const all = setup(100_000, 100_000, 100_000)
    all.forEach((p, i) => {
      for (let k = 0; k < (i === 1 ? 19 : 1); k++) {
        const status = k === 0 ? JOB.Printing : 0
        p.jobs.push({ id: h.nextId++, doc: `L4C-guest30${i}-${k}`, status, startedAt: Date.now() })
      }
    })
    m.startPrinterMonitor()
    await pass(30)
    expect(load()).toEqual([7, 7, 7])
    await pass(600)
    expect(load()).toEqual([7, 7, 7])
  })

  it('지우기 직전에 뽑기 시작한 장은 그대로 둔다', async () => {
    const [p1, p2] = setup(90, 90)
    p1.status = 'Offline'
    m.startPrinterMonitor()
    await pass(75)
    send(m, 4)
    await pass(5)
    h.beforeRemove = () => {
      for (const j of p2.jobs) j.status = JOB.Printing
    }
    p1.status = 'Normal'
    await pass(12)
    expect(removed).toEqual([])
    expect(load()).toEqual([0, 4])
  })

  it('지우다 만 작업에 막힌 프린터에는 장을 남겨 두지 않는다', async () => {
    const [p1] = setup(90, 90, 90)
    p1.jobs.push({ id: 9000, doc: 'old', status: JOB.Printing | JOB.Deleting, startedAt: 0 })
    send(m, 6)
    await pass(700)
    expect(p1.jobs.map((j) => j.id)).toEqual([9000])
    expect(printed).toHaveLength(6)
  })

  it('앱을 다시 켜도 막힌 프린터에 남은 장을 이어받아 다시 나누고 모두 한 번씩 뽑는다', async () => {
    const [p1, p2] = setup(90, 90, 90)
    // 지금까지 쓰던 앱이 남긴 대기열: 1번은 지우다 만 작업에 막혔고 2번에 몰려 있다
    const job = (doc: string, status = 0): void => {
      const p = doc.startsWith('L4C-guest1') ? p1 : p2
      p.jobs.push({ id: h.nextId++, doc, status, startedAt: Date.now() })
    }
    job('L4C-guest100-dead', JOB.Printing | JOB.Deleting)
    for (const x of ['a', 'b', 'c']) job(`L4C-guest101-${x}`)
    for (const x of ['a', 'b', 'c', 'd', 'e', 'f', 'g']) job(`L4C-guest201-${x}`)
    job('L4C-test-x')
    m.startPrinterMonitor()
    await pass(1200)
    expect(p1.jobs).toHaveLength(1)
    const by = (sid: string): number => printed.filter((x) => x.doc.includes(sid)).length
    expect([by('guest100'), by('guest101'), by('guest201'), by('test')]).toEqual([0, 3, 7, 1])
    expect(removed.every((s) => s === 0)).toBe(true)
  })

  it('뽑는 중인 장도 문제가 10분 넘게 이어지면 한 번은 다른 프린터로 옮긴다', async () => {
    setup(100_000, 90)
    const id = send(m, 2)
    await pass(900)
    expect(printed).toHaveLength(1)
    expect(m.printStatus(id).state).toBe('failed')
    await pass(200)
    expect(printed).toHaveLength(2)
    expect(m.printStatus(id).state).toBe('done')
  })

  it('쓸 수 있는 프린터가 하나뿐이면 옮기지 않고 확인 필요로 알린다', async () => {
    setup(100_000)
    const id = send(m, 3)
    await pass(700)
    expect(removed).toEqual([])
    expect(m.printStatus(id)).toMatchObject({ state: 'failed' })
  })
})
