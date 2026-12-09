import { randomUUID } from 'crypto'
import { mkdir, rename, rm, writeFile } from 'fs/promises'
import { dirname, resolve } from 'path'

/** 경로마다 쓰기를 한 줄로 세운다 (같은 파일을 동시에 쓰면 Windows 에서 이름 바꾸기가 실패한다) */
const lanes = new Map<string, Promise<void>>()

/**
 * 쓰는 도중 꺼져도 파일이 반쯤 깨지지 않도록 임시 파일에 쓴 뒤 이름을 바꾼다.
 * 같은 파일을 여러 곳에서 동시에 써도 차례대로 쓰므로 마지막에 부른 내용이 남는다.
 */
export function writeFileAtomic(path: string, data: string | Uint8Array): Promise<void> {
  const key = resolve(path).toLowerCase()
  const prev = lanes.get(key) ?? Promise.resolve()
  const next = prev.catch(() => {}).then(() => writeNow(path, data))
  const tail = next.catch(() => {})
  lanes.set(key, tail)
  // 줄이 비면 기억을 지운다 (오래 켜 둬도 Map 이 커지지 않게)
  void tail.then(() => {
    if (lanes.get(key) === tail) lanes.delete(key)
  })
  return next
}

async function writeNow(path: string, data: string | Uint8Array): Promise<void> {
  await mkdir(dirname(path), { recursive: true })
  // 임시 파일 이름이 겹치지 않게 무작위로 (같은 ms 에 두 번 써도 안전)
  const tmp = `${path}.${randomUUID().slice(0, 8)}.tmp`
  try {
    await writeFile(tmp, data)
    await rename(tmp, path)
  } catch (err) {
    await rm(tmp, { force: true }).catch(() => {})
    throw err
  }
}
