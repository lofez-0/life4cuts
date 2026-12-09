import { log } from './logger'
import { currentAuth, loadAuth, persistAuth } from './driveAuth'
import { API, api } from './driveApi'

// 미리 받아 두는 Drive ID.
// - 폴더 ID: QR 은 완성 화면에서 바로 나와야 하는데 폴더는 업로드할 때 만든다. 그래서 온라인일 때
//   ID 를 넉넉히 받아 디스크에 저장해 두고, 세션마다 하나씩 꺼낸다 (인터넷이 끊겨도 QR 이 나온다).
// - 파일 ID: 파일을 미리 받은 ID 로 만들면 다시 보내도 같은 파일이 두 개 생기지 않는다.
//   올릴 때(온라인)만 필요하므로 메모리에만 받아 둔다.

/** 이보다 적게 남으면 더 받는다 (2분에 한 명이면 100개 = 3시간 넘게 오프라인이어도 QR 이 나온다) */
const POOL_MIN = 100
/** 한 번에 받는 개수 (generateIds 는 최대 1000) */
const POOL_FILL = 300
const FILE_ID_BATCH = 100

let refilling: Promise<void> | null = null
let fileIds: string[] = []
let fileIdsPending: Promise<void> | null = null

async function generateIds(count: number): Promise<string[]> {
  const r = await api<{ ids: string[] }>(
    'GET',
    `${API}/files/generateIds?count=${count}&space=drive&type=files`
  )
  return r.data.ids
}

/** 폴더 ID 를 미리 받아 둔다 (인터넷이 될 때). 실패해도 조용히 다음에 다시 */
export function refillIdPool(): Promise<void> {
  if (refilling) return refilling
  refilling = (async () => {
    const s = await loadAuth()
    if (!s || s.idPool.length >= POOL_MIN) return
    const ids = await generateIds(POOL_FILL)
    s.idPool.push(...ids)
    await persistAuth()
    log.info(
      `Google Drive 폴더 ID ${ids.length}개를 미리 받아 두었습니다 (남은 ${s.idPool.length}개)`
    )
  })()
    .catch((err) => log.warn('Google Drive 폴더 ID 미리 받기 실패 (나중에 다시)', err))
    .finally(() => (refilling = null))
  return refilling
}

/**
 * 세션 폴더로 쓸 ID 를 하나 꺼낸다 (네트워크 없이 바로).
 * - 미리 받아 둔 ID 가 없으면 null → 그 손님은 QR 없이 진행한다.
 * - 꺼낸 것을 디스크에 저장하지 못하면 쓰지 않고 null 을 준다. 저장하지 못한 채 앱을 다시 켜면
 *   같은 ID 가 다른 손님에게 다시 나가서, 앞 손님 QR 로 뒤 손님 사진이 보이게 되기 때문이다.
 */
export async function takeFolderId(): Promise<string | null> {
  const s = await loadAuth()
  if (!s) return null
  const id = s.idPool.shift() ?? null
  if (!id) {
    void refillIdPool()
    return null
  }
  try {
    await persistAuth()
  } catch (err) {
    s.idPool.unshift(id)
    log.error('Google Drive 폴더 ID 를 저장하지 못해 이번 손님은 QR 없이 진행합니다', err)
    return null
  }
  if (s.idPool.length < POOL_MIN) void refillIdPool()
  return id
}

/** 이미 쓴 폴더 ID 를 미리 받아 둔 목록에서 뺀다 (앱을 다시 켰을 때 업로드 큐에 남은 세션 것) */
export async function forgetFolderIds(ids: string[]): Promise<void> {
  const s = await loadAuth()
  if (!s || ids.length === 0) return
  const used = new Set(ids)
  const before = s.idPool.length
  s.idPool = s.idPool.filter((id) => !used.has(id))
  if (s.idPool.length !== before) {
    log.warn(`이미 쓴 Google Drive 폴더 ID ${before - s.idPool.length}개를 목록에서 뺐습니다`)
    await persistAuth().catch((e) => log.warn('Google Drive 상태 저장 실패', e))
  }
}

export function idPoolSize(): number {
  return currentAuth()?.idPool.length ?? 0
}

/** 파일을 만들 때 쓸 ID (올리는 중에만 부르므로 온라인이다) */
export async function takeFileId(): Promise<string> {
  if (fileIds.length === 0) {
    fileIdsPending ??= generateIds(FILE_ID_BATCH)
      .then((ids) => {
        fileIds.push(...ids)
      })
      .finally(() => (fileIdsPending = null))
    await fileIdsPending
  }
  const id = fileIds.shift()
  if (!id) throw new Error('Google Drive 파일 ID 를 받지 못했습니다')
  return id
}

/** 다른 계정으로 바꿔 연결하면 앞 계정의 파일 ID 는 쓸 수 없다 */
export function resetFileIds(): void {
  fileIds = []
}
