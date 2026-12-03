import type { ChatMessageItem, ChatSessionItem, WorkItem } from '@guangxia/shared'

const DB_NAME = 'guangxia-local-studio'
const DB_VERSION = 1

const STORE_BLOBS = 'blobs'
const STORE_WORKS = 'works'
const STORE_SESSIONS = 'sessions'

interface StoredBlobRecord {
  key: string // e.g. "idb://blob-<uuid>"
  blob: Blob
  size: number
  createdAt: number
}

interface StoredWorkRecord {
  id: string
  userKey: string
  work: WorkItem
  updatedAt: number
}

interface StoredSessionRecord {
  id: string
  userKey: string
  session: ChatSessionItem
  updatedAt: number
}

const keyToObjectUrl = new Map<string, string>()
const objectUrlToKey = new Map<string, string>()
const objectUrlToBlob = new Map<string, Blob>()

let dbPromise: Promise<IDBDatabase> | null = null

function openLocalDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise
  dbPromise = new Promise((resolve, reject) => {
    const req = window.indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE_BLOBS)) {
        db.createObjectStore(STORE_BLOBS, { keyPath: 'key' })
      }
      if (!db.objectStoreNames.contains(STORE_WORKS)) {
        const ws = db.createObjectStore(STORE_WORKS, { keyPath: 'id' })
        ws.createIndex('byUser', 'userKey', { unique: false })
      }
      if (!db.objectStoreNames.contains(STORE_SESSIONS)) {
        const ss = db.createObjectStore(STORE_SESSIONS, { keyPath: 'id' })
        ss.createIndex('byUser', 'userKey', { unique: false })
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error || new Error('IndexedDB open failed'))
  })
  return dbPromise
}

function registerMemoryUrl(key: string, blob: Blob): string {
  const existing = keyToObjectUrl.get(key)
  if (existing) return existing
  const objUrl = URL.createObjectURL(blob)
  keyToObjectUrl.set(key, objUrl)
  objectUrlToKey.set(objUrl, key)
  objectUrlToBlob.set(objUrl, blob)
  return objUrl
}

export async function saveBlobToIndexedDb(blob: Blob): Promise<{
  key: string
  objectUrl: string
}> {
  const key = `idb://blob-${crypto.randomUUID()}`
  const objectUrl = registerMemoryUrl(key, blob)
  try {
    const db = await openLocalDb()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_BLOBS, 'readwrite')
      const record: StoredBlobRecord = {
        key,
        blob,
        size: blob.size,
        createdAt: Date.now(),
      }
      tx.objectStore(STORE_BLOBS).put(record)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
  } catch {
    // Keep in-memory objectUrl even if private browsing restricts IndexedDB
  }
  return { key, objectUrl }
}

export async function saveDataUrlToIndexedDb(dataUrl: string): Promise<{
  key: string
  objectUrl: string
  blob: Blob
}> {
  const res = await fetch(dataUrl)
  const blob = await res.blob()
  const saved = await saveBlobToIndexedDb(blob)
  return { ...saved, blob }
}

/**
 * Compresses/normalizes a user-selected reference image file on the client
 * (max edge 1536px, WebP/JPEG) and saves it into IndexedDB without uploading to server disk.
 */
export async function compressAndSaveFileToIndexedDb(file: File): Promise<{
  key: string
  objectUrl: string
}> {
  try {
    const bitmap = await createImageBitmap(file)
    const maxEdge = 1536
    const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height))
    const w = Math.max(1, Math.round(bitmap.width * scale))
    const h = Math.max(1, Math.round(bitmap.height * scale))
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      bitmap.close()
      return saveBlobToIndexedDb(file)
    }
    ctx.drawImage(bitmap, 0, 0, w, h)
    bitmap.close()

    const blob = await new Promise<Blob>((resolve) => {
      canvas.toBlob(
        (b) => resolve(b || file),
        'image/jpeg',
        0.88,
      )
    })
    return saveBlobToIndexedDb(blob)
  } catch {
    return saveBlobToIndexedDb(file)
  }
}

async function resolveIdbKeyToObjectUrl(urlOrKey: string | undefined): Promise<string> {
  if (!urlOrKey) return ''
  if (!urlOrKey.startsWith('idb://')) return urlOrKey
  const mem = keyToObjectUrl.get(urlOrKey)
  if (mem) return mem

  try {
    const db = await openLocalDb()
    const record = await new Promise<StoredBlobRecord | undefined>((resolve) => {
      const tx = db.transaction(STORE_BLOBS, 'readonly')
      const req = tx.objectStore(STORE_BLOBS).get(urlOrKey)
      req.onsuccess = () => resolve(req.result as StoredBlobRecord | undefined)
      req.onerror = () => resolve(undefined)
    })
    if (record?.blob) {
      return registerMemoryUrl(record.key, record.blob)
    }
  } catch {
    // Ignore read error
  }
  return ''
}

function dehydrateUrl(url: string | undefined): string {
  if (!url) return ''
  return objectUrlToKey.get(url) || url
}

export async function resolveUrlToBlob(url: string): Promise<Blob> {
  const cached = objectUrlToBlob.get(url)
  if (cached) return cached
  if (url.startsWith('idb://')) {
    const objUrl = await resolveIdbKeyToObjectUrl(url)
    if (objUrl && objectUrlToBlob.has(objUrl)) {
      return objectUrlToBlob.get(objUrl)!
    }
  }
  const resp = await fetch(url, { credentials: 'include' })
  if (!resp.ok) {
    throw new Error(`读取本地图片失败 (${resp.status})`)
  }
  return resp.blob()
}

export async function resolveUrlToDataUrl(url: string): Promise<string> {
  if (!url) return ''
  if (url.startsWith('data:image/')) return url
  if (/^https?:\/\//i.test(url) && !/localhost|127\.0\.0\.1/.test(url)) {
    return url
  }
  const blob = await resolveUrlToBlob(url)
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(reader.error || new Error('编码参考图失败'))
    reader.readAsDataURL(blob)
  })
}

export function isLocalBrowserUrl(url: string | undefined): boolean {
  if (!url) return false
  return (
    url.startsWith('blob:') ||
    url.startsWith('data:') ||
    url.startsWith('idb://')
  )
}

export async function triggerImageDownload(
  imageUrl: string,
  filename: string,
  serverDownloadBuilder: (url: string, filename: string) => string,
): Promise<void> {
  if (isLocalBrowserUrl(imageUrl)) {
    const blob = await resolveUrlToBlob(imageUrl)
    const ext = blob.type === 'image/webp' ? '.webp' : blob.type === 'image/png' ? '.png' : '.jpg'
    const finalName = filename.replace(/\.[a-z0-9]+$/i, '') + ext
    try {
      const canShare =
        typeof navigator.share === 'function' &&
        typeof navigator.canShare === 'function'
      if (canShare) {
        const file = new File([blob], finalName, { type: blob.type || 'image/jpeg' })
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({ files: [file], title: '光匣成片' })
          return
        }
      }
    } catch {
      // Fallback to object URL anchor download
    }
    const tempUrl = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = tempUrl
    link.download = finalName
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(tempUrl), 15_000)
    return
  }

  const downloadUrl = serverDownloadBuilder(imageUrl, filename)
  const link = document.createElement('a')
  link.href = downloadUrl
  link.download = filename
  link.click()
}

// ---------------- Local Works Persistence ----------------

function dehydrateWork(work: WorkItem): WorkItem {
  return {
    ...work,
    imageUrl: dehydrateUrl(work.imageUrl),
    thumbUrl: dehydrateUrl(work.thumbUrl || work.imageUrl),
    originalUrl: work.originalUrl ? dehydrateUrl(work.originalUrl) : undefined,
  }
}

async function hydrateWork(work: WorkItem): Promise<WorkItem | null> {
  const imageUrl = await resolveIdbKeyToObjectUrl(work.imageUrl)
  if (!imageUrl) return null
  const thumbUrl = (await resolveIdbKeyToObjectUrl(work.thumbUrl)) || imageUrl
  const originalUrl = work.originalUrl
    ? (await resolveIdbKeyToObjectUrl(work.originalUrl)) || undefined
    : undefined
  return {
    ...work,
    imageUrl,
    thumbUrl,
    originalUrl,
  }
}

export async function loadLocalWorks(userKey: string): Promise<WorkItem[]> {
  try {
    const db = await openLocalDb()
    const rows = await new Promise<StoredWorkRecord[]>((resolve) => {
      const tx = db.transaction(STORE_WORKS, 'readonly')
      const idx = tx.objectStore(STORE_WORKS).index('byUser')
      const req = idx.getAll(userKey)
      req.onsuccess = () => resolve((req.result as StoredWorkRecord[]) || [])
      req.onerror = () => resolve([])
    })
    rows.sort((a, b) => b.updatedAt - a.updatedAt)
    const hydrated = await Promise.all(rows.map((r) => hydrateWork(r.work)))
    return hydrated.filter((w): w is WorkItem => Boolean(w))
  } catch {
    return []
  }
}

export async function saveLocalWork(userKey: string, work: WorkItem): Promise<void> {
  try {
    const db = await openLocalDb()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_WORKS, 'readwrite')
      const record: StoredWorkRecord = {
        id: work.id,
        userKey,
        work: dehydrateWork(work),
        updatedAt: Date.now(),
      }
      tx.objectStore(STORE_WORKS).put(record)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
  } catch {
    // Ignore IndexedDB write error
  }
}

export async function removeLocalWork(workId: string): Promise<void> {
  try {
    const db = await openLocalDb()
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_WORKS, 'readwrite')
      tx.objectStore(STORE_WORKS).delete(workId)
      tx.oncomplete = () => resolve()
      tx.onerror = () => resolve()
    })
  } catch {
    // Ignore
  }
}

// ---------------- Local Sessions Persistence ----------------

function dehydrateMessage(msg: ChatMessageItem): ChatMessageItem {
  return {
    ...msg,
    refImages: msg.refImages?.map((u) => dehydrateUrl(u)).filter(Boolean),
    outputs: msg.outputs?.map((o) => ({
      ...o,
      imageUrl: o.imageUrl ? dehydrateUrl(o.imageUrl) : undefined,
      originalUrl: o.originalUrl ? dehydrateUrl(o.originalUrl) : undefined,
    })),
  }
}

async function hydrateMessage(msg: ChatMessageItem): Promise<ChatMessageItem> {
  const refImages = msg.refImages
    ? (
        await Promise.all(msg.refImages.map((u) => resolveIdbKeyToObjectUrl(u)))
      ).filter(Boolean)
    : undefined

  const outputs = msg.outputs
    ? await Promise.all(
        msg.outputs.map(async (o) => ({
          ...o,
          imageUrl: o.imageUrl
            ? (await resolveIdbKeyToObjectUrl(o.imageUrl)) || undefined
            : undefined,
          originalUrl: o.originalUrl
            ? (await resolveIdbKeyToObjectUrl(o.originalUrl)) || undefined
            : undefined,
        })),
      )
    : undefined

  return {
    ...msg,
    refImages: refImages && refImages.length > 0 ? refImages : undefined,
    outputs,
  }
}

export async function loadLocalSessions(
  userKey: string,
): Promise<ChatSessionItem[]> {
  try {
    const db = await openLocalDb()
    const rows = await new Promise<StoredSessionRecord[]>((resolve) => {
      const tx = db.transaction(STORE_SESSIONS, 'readonly')
      const idx = tx.objectStore(STORE_SESSIONS).index('byUser')
      const req = idx.getAll(userKey)
      req.onsuccess = () => resolve((req.result as StoredSessionRecord[]) || [])
      req.onerror = () => resolve([])
    })
    rows.sort((a, b) => b.updatedAt - a.updatedAt)

    const hydrated: ChatSessionItem[] = []
    for (const r of rows) {
      if (r.session.messages.length === 0) continue
      const messages = await Promise.all(
        r.session.messages.map((m) => hydrateMessage(m)),
      )
      const coverUrl = r.session.coverUrl
        ? (await resolveIdbKeyToObjectUrl(r.session.coverUrl)) || undefined
        : undefined
      hydrated.push({
        ...r.session,
        coverUrl,
        messageCount: messages.length,
        messages,
      })
    }
    return hydrated
  } catch {
    return []
  }
}

export async function saveLocalSession(
  userKey: string,
  session: ChatSessionItem,
): Promise<void> {
  if (session.messages.length === 0) return
  try {
    const db = await openLocalDb()
    const cleanSession: ChatSessionItem = {
      ...session,
      coverUrl: session.coverUrl ? dehydrateUrl(session.coverUrl) : undefined,
      messageCount: session.messages.length,
      messages: session.messages.map(dehydrateMessage),
    }
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_SESSIONS, 'readwrite')
      const record: StoredSessionRecord = {
        id: session.id,
        userKey,
        session: cleanSession,
        updatedAt: Date.now(),
      }
      tx.objectStore(STORE_SESSIONS).put(record)
      tx.oncomplete = () => resolve()
      tx.onerror = () => resolve()
    })
  } catch {
    // Ignore
  }
}

export async function removeLocalSession(sessionId: string): Promise<void> {
  try {
    const db = await openLocalDb()
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_SESSIONS, 'readwrite')
      tx.objectStore(STORE_SESSIONS).delete(sessionId)
      tx.oncomplete = () => resolve()
      tx.onerror = () => resolve()
    })
  } catch {
    // Ignore
  }
}

// ---------------- Cache Stats & Cleanup ----------------

export async function getLocalCacheStats(): Promise<{
  totalBytes: number
  blobCount: number
  formattedSize: string
}> {
  try {
    const db = await openLocalDb()
    const records = await new Promise<StoredBlobRecord[]>((resolve) => {
      const tx = db.transaction(STORE_BLOBS, 'readonly')
      const req = tx.objectStore(STORE_BLOBS).getAll()
      req.onsuccess = () => resolve((req.result as StoredBlobRecord[]) || [])
      req.onerror = () => resolve([])
    })
    const totalBytes = records.reduce((sum, r) => sum + (r.size || r.blob?.size || 0), 0)
    return {
      totalBytes,
      blobCount: records.length,
      formattedSize: formatBytes(totalBytes),
    }
  } catch {
    return { totalBytes: 0, blobCount: 0, formattedSize: '0 KB' }
  }
}

export async function clearAllLocalCache(userKey: string): Promise<void> {
  try {
    const db = await openLocalDb()
    await new Promise<void>((resolve) => {
      const tx = db.transaction(
        [STORE_BLOBS, STORE_WORKS, STORE_SESSIONS],
        'readwrite',
      )
      tx.objectStore(STORE_BLOBS).clear()
      const ws = tx.objectStore(STORE_WORKS)
      const ss = tx.objectStore(STORE_SESSIONS)

      const wReq = ws.index('byUser').getAllKeys(userKey)
      wReq.onsuccess = () => {
        for (const k of wReq.result || []) ws.delete(k)
      }
      const sReq = ss.index('byUser').getAllKeys(userKey)
      sReq.onsuccess = () => {
        for (const k of sReq.result || []) ss.delete(k)
      }

      tx.oncomplete = () => resolve()
      tx.onerror = () => resolve()
    })
    for (const url of keyToObjectUrl.values()) {
      URL.revokeObjectURL(url)
    }
    keyToObjectUrl.clear()
    objectUrlToKey.clear()
    objectUrlToBlob.clear()
  } catch {
    // Ignore
  }
}

function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0 KB'
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}
