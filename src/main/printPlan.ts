// 인쇄할 장들을 어느 프린터로 보낼지 정한다 (Electron 과 상관없는 순수 계산).
//
// 프린터마다 "언제쯤 손이 비는지"(busyUntil)를 어림해 두고,
// 한 장씩 가장 먼저 비는 프린터에 맡긴다. 그러면
//   - 2장을 뽑는 손님은 프린터 2대에서 1장씩 동시에 받고
//   - 앞 손님 사진을 뽑고 있는 프린터는 피해 가서
// 사진이 가장 빨리 나온다.
//
// Electron 의 print() 는 Windows 대기열에 넘기는 순간 끝나서 실제로 다 뽑혔는지 알 수 없다.
// 그래서 "1장에 secPerSheet 초"로 어림한다. 프린터가 모두 같은 기종이면 이걸로 충분하다.

export interface PrinterSlot {
  /** 0부터. 화면에는 +1 해서 "1번 프린터"로 보여준다 */
  index: number
  /** 이 시각(ms)까지는 앞서 보낸 장을 뽑느라 바쁘다고 어림한 값 */
  busyUntil: number
  /** 꺼졌거나 용지가 없는 등 지금 보낼 수 없는 프린터 */
  down: boolean
}

/**
 * copies 장을 프린터에 나눠 준다.
 * 돌려주는 배열의 i 번째 값 = i 번째 장을 보낼 프린터 index.
 * printers 의 busyUntil 은 맡긴 만큼 늘려 둔다 (다음 손님 계산에 이어서 쓰도록).
 * 쓸 수 있는 프린터가 하나도 없으면 꺼진 프린터까지 포함해서 나눈다 (대기열에 쌓아 두면 켜졌을 때 나온다).
 */
export function assignSheets(
  printers: PrinterSlot[],
  copies: number,
  now: number,
  secPerSheet: number
): number[] {
  if (printers.length === 0 || copies <= 0) return []
  const usable = printers.some((p) => !p.down) ? printers.filter((p) => !p.down) : printers
  const ms = secPerSheet * 1000
  const out: number[] = []
  for (let i = 0; i < copies; i++) {
    let best = usable[0]
    for (const p of usable) {
      // 같으면 번호가 작은 프린터 (손님이 찾기 쉽게)
      if (Math.max(now, p.busyUntil) < Math.max(now, best.busyUntil)) best = p
    }
    best.busyUntil = Math.max(now, best.busyUntil) + ms
    out.push(best.index)
  }
  return out
}

/** 고르게 맞출 때 보는 프린터 한 대 */
export interface LaneLoad {
  index: number
  /** 밀린 장수 (뽑는 중인 장, 보내는 중인 장 포함) */
  load: number
  /** 그중 다른 프린터로 옮길 수 있는 장수 (아직 기다리는 장) */
  movable: number
}

/**
 * 밀린 장수가 프린터끼리 2장 이상 차이 나면 많은 쪽에서 몇 장을 빼야 고르게 되는지 정한다.
 * 1장 차이는 옮겨도 빨라지지 않으므로 그대로 둔다. 돌려주는 값은 프린터 index → 뺄 장수.
 */
export function planRebalance(lanes: LaneLoad[]): Map<number, number> {
  const work = lanes.map((l) => ({ ...l }))
  const take = new Map<number, number>()
  for (;;) {
    const from = work
      .filter((l) => l.movable > 0)
      .reduce<LaneLoad | null>((a, b) => (a && a.load >= b.load ? a : b), null)
    const to = work.reduce<LaneLoad | null>((a, b) => (a && a.load <= b.load ? a : b), null)
    if (!from || !to || from.load - to.load < 2) return take
    from.load--
    from.movable--
    to.load++
    take.set(from.index, (take.get(from.index) ?? 0) + 1)
  }
}

/** [0, 1, 0] → Map { 0 => 2, 1 => 1 } (프린터별 장수, 번호 순) */
export function countByPrinter(assignment: number[]): Map<number, number> {
  const m = new Map<number, number>()
  for (const i of [...assignment].sort((a, b) => a - b)) m.set(i, (m.get(i) ?? 0) + 1)
  return m
}

/**
 * Windows Get-Printer 의 PrinterStatus 로 지금 인쇄를 보낼 수 있는지 판단한다.
 * 상태를 모르면(빈 문자열) 보낼 수 있다고 본다. 일시 중지(Paused)된 프린터는 뽑지 않으므로 못 쓴다고 본다.
 */
export function isPrinterUsable(status: string): boolean {
  return !/offline|error|paper|jam|door|nottoner|notoner|outofmemory|userintervention|notavailable|serverunknown|paused/i.test(
    status
  )
}
