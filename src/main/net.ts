import { net } from 'electron'

// 네트워크 요청 공용 도구.
// 시간이 지나면 기다리기만 그만두는 게 아니라 요청 자체를 끊는다 (AbortSignal).
// 끊지 않으면 느린 와이파이에서 앞선 요청이 대역폭을 계속 써서 다시 시도한 요청까지 느려진다.

export class TimeoutError extends Error {}

/** fetch 에 시간 제한을 둔다. 시간이 지나면 요청을 끊고 TimeoutError */
export async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  ms: number,
  what: string
): Promise<Response> {
  const ac = new AbortController()
  const timer = setTimeout(() => ac.abort(), ms)
  try {
    const res = await net.fetch(url, { ...init, signal: ac.signal })
    // 본문을 다 받을 때까지 시간 제한을 유지한다
    const body = await res.arrayBuffer()
    // 본문이 없어야 하는 응답(204 등)은 본문 없이 만든다
    const empty = [101, 204, 205, 304].includes(res.status)
    return new Response(empty ? null : body, {
      status: res.status,
      statusText: res.statusText,
      headers: res.headers
    })
  } catch (err) {
    if (ac.signal.aborted) throw new TimeoutError(`${what} 시간 초과 (${ms / 1000}초)`)
    throw err
  } finally {
    clearTimeout(timer)
  }
}

/** 끊을 수 없는 작업에 시간 제한을 둔다 (기다리기만 그만둔다) */
export function withTimeout<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new TimeoutError(`${what} 시간 초과 (${ms / 1000}초)`)), ms)
    p.then(
      (v) => {
        clearTimeout(t)
        resolve(v)
      },
      (e) => {
        clearTimeout(t)
        reject(e)
      }
    )
  })
}
