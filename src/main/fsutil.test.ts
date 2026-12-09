import { mkdtemp, readdir, readFile, rm } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterAll, describe, expect, it } from 'vitest'
import { writeFileAtomic } from './fsutil'

describe('writeFileAtomic', () => {
  let dir = ''
  afterAll(async () => {
    if (dir) await rm(dir, { recursive: true, force: true })
  })

  it('같은 파일을 동시에 여러 번 써도 깨지지 않고 마지막 내용이 남는다', async () => {
    dir = await mkdtemp(join(tmpdir(), 'life4cuts-fsutil-'))
    const path = join(dir, 'job.json')
    await Promise.all(
      Array.from({ length: 30 }, (_, i) => writeFileAtomic(path, JSON.stringify({ n: i })))
    )
    expect(JSON.parse(await readFile(path, 'utf8'))).toEqual({ n: 29 })
    // 임시 파일이 남지 않는다
    expect((await readdir(dir)).filter((f) => f.endsWith('.tmp'))).toEqual([])
  })
})
