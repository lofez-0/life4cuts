import { mkdir, mkdtemp, rm, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { findSavedPhoto } from './printAdopt'
import { makeDocName } from './printOrder'

let dir = ''
const save = async (day: string, leaf: string, body = 'jpg'): Promise<string> => {
  await mkdir(join(dir, day, leaf), { recursive: true })
  const path = join(dir, day, leaf, 'final.jpg')
  await writeFile(path, body)
  return path
}

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'l4c-adopt-'))
})
afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

describe('findSavedPhoto', () => {
  it('문서 이름으로 그 손님의 완성 사진을 찾는다', async () => {
    await save('2026-12-24', '11-17-07_avtdk2errdzy53pv')
    const path = await save('2026-12-24', '11-24-17_ip3xm3ak9ckgu5z4')
    const doc = makeDocName('ip3xm3ak9ckgu5z4', '461f8ee869aa')
    expect(await findSavedPhoto(dir, doc)).toMatchObject({
      sessionId: 'ip3xm3ak9ckgu5z4',
      imagePath: path
    })
  })

  it('없거나, 비었거나, 둘 이상이면 넘겨짚지 않는다', async () => {
    await save('2026-12-24', '11-00-00_aaaaaaaaaaaa1111')
    await save('2026-12-24', '11-00-01_aaaaaaaaaaaa2222')
    await save('2026-12-24', '11-00-02_bbbbbbbbbbbb1111', '')
    expect(await findSavedPhoto(dir, 'L4C-aaaaaaaaaaaa-1')).toBeNull()
    expect(await findSavedPhoto(dir, 'L4C-bbbbbbbbbbbb-1')).toBeNull()
    expect(await findSavedPhoto(dir, 'L4C-cccccccccccc-1')).toBeNull()
    expect(await findSavedPhoto(dir, 'L4C-test-1')).toBeNull()
    expect(await findSavedPhoto(join(dir, 'none'), 'L4C-cccccccccccc-1')).toBeNull()
  })
})
