import { Hono } from 'hono'
import type {
  InspirationItem,
  TemplateCategoryId,
  WorkItem,
} from '@guangxia/shared'
import { CONFIG } from '../config.js'
import { getDb } from '../db/client.js'
import {
  optionalAuth,
  requireAuth,
  type AppVariables,
} from '../middleware/auth.js'
import {
  decodeDataUrl,
  persistImageAsset,
  resolveImageSourceToBuffer,
} from '../storage/provider.js'
import { formatShortTime } from './sessions.js'

export const inspirationRoutes = new Hono<{ Variables: AppVariables }>()

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

interface TemplateRow {
  id: number | string
  title: string
  description: string
  prompt: string
  cover_url: string
  requires_image: boolean
  category: Exclude<TemplateCategoryId, 'all' | 'community'>
  tags_json: string[]
  author_name: string
  author_avatar: string
  aspect_ratio: number
  likes_count: number
  remixes_count: number
  created_at: string | Date
}

interface CommunityPostJoinedRow {
  id: string
  work_id: string
  user_id: string
  title: string
  description: string
  cover_url: string
  thumb_url: string
  aspect_ratio: number
  prompt: string
  model: string
  size: string
  category: Exclude<TemplateCategoryId, 'all' | 'community'>
  tags_json: string[]
  requires_image: boolean
  show_prompt: boolean
  likes_count: number
  remixes_count: number
  created_at: string | Date
  author_nickname: string
  author_avatar: string
}

function mapTemplateRow(
  t: TemplateRow,
  favoritedSet: Set<string>,
  likedSet: Set<string>,
): InspirationItem {
  const itemId = `tpl-${t.id}`
  return {
    id: itemId,
    source: 'template',
    title: t.title,
    description: t.description || '',
    prompt: t.prompt,
    coverUrl: t.cover_url,
    requiresImage: Boolean(t.requires_image),
    showPrompt: true,
    category: t.category,
    tags: Array.isArray(t.tags_json) ? t.tags_json : [],
    authorName: t.author_name || '光匣精选',
    authorAvatar: t.author_avatar || undefined,
    isMine: false,
    aspectRatio: Number(t.aspect_ratio) || 1.2,
    likesCount: Number(t.likes_count) || 0,
    remixesCount: Number(t.remixes_count) || 0,
    liked: likedSet.has(itemId),
    favorited: favoritedSet.has(itemId),
    model: CONFIG.sub2apiDefaultImageModel,
    size: '3:4',
  }
}

function mapCommunityRow(
  p: CommunityPostJoinedRow,
  currentUserId: string | undefined,
  favoritedSet: Set<string>,
  likedSet: Set<string>,
): InspirationItem {
  const isMine = Boolean(currentUserId && p.user_id === currentUserId)
  return {
    id: p.id,
    source: 'community',
    title: p.title,
    description: p.description || '',
    prompt: p.show_prompt || isMine ? p.prompt : '',
    coverUrl: p.cover_url,
    requiresImage: Boolean(p.requires_image),
    showPrompt: Boolean(p.show_prompt),
    category: p.category,
    tags: Array.isArray(p.tags_json) ? p.tags_json : [],
    authorName: p.author_nickname || '光匣创作者',
    authorAvatar: p.author_avatar || undefined,
    isMine,
    aspectRatio: Number(p.aspect_ratio) || 1.2,
    likesCount: Number(p.likes_count) || 0,
    remixesCount: Number(p.remixes_count) || 0,
    liked: likedSet.has(p.id),
    favorited: favoritedSet.has(p.id),
    model: p.model || CONFIG.sub2apiDefaultImageModel,
    size: p.size || '3:4',
    createdAt: formatShortTime(p.created_at),
  }
}

async function loadUserInteractionSets(userId?: string): Promise<{
  favoritedSet: Set<string>
  likedSet: Set<string>
}> {
  const favoritedSet = new Set<string>()
  const likedSet = new Set<string>()
  if (!userId) return { favoritedSet, likedSet }

  const db = await getDb()
  const [favRes, likeRes] = await Promise.all([
    db.query<{ target_type: string; target_id: string }>(
      `SELECT target_type, target_id FROM favorites
       WHERE user_id = $1 AND is_deleted = FALSE`,
      [userId],
    ),
    db.query<{ post_id: string }>(
      `SELECT post_id FROM post_likes
       WHERE user_id = $1 AND is_deleted = FALSE`,
      [userId],
    ),
  ])

  for (const f of favRes.rows) {
    const cid =
      f.target_type === 'template' && !f.target_id.startsWith('tpl-')
        ? `tpl-${f.target_id}`
        : f.target_id
    favoritedSet.add(cid)
    likedSet.add(cid)
  }
  for (const l of likeRes.rows) {
    likedSet.add(l.post_id)
    favoritedSet.add(l.post_id)
  }
  return { favoritedSet, likedSet }
}

// 1. Unified Inspiration Feed (Templates + Community Square)
inspirationRoutes.get('/inspiration', optionalAuth, async (c) => {
  const userRow = c.get('userRow')
  const db = await getDb()

  const category = (c.req.query('category') || 'all').trim() as TemplateCategoryId
  const tag = (c.req.query('tag') || '').trim()
  const q = (c.req.query('q') || '').trim()
  const page = Math.max(1, Number(c.req.query('page') || 1))
  const pageSize = Math.min(80, Math.max(8, Number(c.req.query('pageSize') || 48)))
  const offset = (page - 1) * pageSize

  const { favoritedSet, likedSet } = await loadUserInteractionSets(userRow?.id)

  // Community posts query
  let communityItems: InspirationItem[] = []
  if (category === 'community' || page === 1) {
    const conds: string[] = [`p.is_deleted = FALSE`, `p.status = 'published'`]
    const params: unknown[] = []

    if (category !== 'all' && category !== 'community') {
      params.push(category)
      conds.push(`p.category = $${params.length}`)
    }
    if (tag && tag !== '全部') {
      params.push(tag)
      conds.push(`p.tags_json ? $${params.length}`)
    }
    if (q) {
      params.push(`%${q}%`)
      conds.push(
        `(p.title ILIKE $${params.length} OR p.description ILIKE $${params.length} OR p.tags_json::text ILIKE $${params.length})`,
      )
    }

    const commLimit = category === 'community' ? pageSize : 8
    const commOffset = category === 'community' ? offset : 0
    params.push(commLimit, commOffset)

    const commRes = await db.query<CommunityPostJoinedRow>(
      `SELECT p.*, u.nickname AS author_nickname, u.avatar_url AS author_avatar
       FROM community_posts p
       JOIN users u ON u.id = p.user_id
       WHERE ${conds.join(' AND ')}
       ORDER BY p.created_at DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    )

    communityItems = commRes.rows.map((r) =>
      mapCommunityRow(r, userRow?.id, favoritedSet, likedSet),
    )

    if (category === 'community') {
      return c.json({
        items: communityItems,
        page,
        hasMore: communityItems.length >= pageSize,
      })
    }
  }

  // Official templates query
  const tplConds: string[] = [`is_deleted = FALSE`, `status = 'active'`]
  const tplParams: unknown[] = []

  if (category !== 'all') {
    tplParams.push(category)
    tplConds.push(`category = $${tplParams.length}`)
  }
  if (tag && tag !== '全部') {
    tplParams.push(tag)
    tplConds.push(`tags_json ? $${tplParams.length}`)
  }
  if (q) {
    tplParams.push(`%${q}%`)
    tplConds.push(
      `(title ILIKE $${tplParams.length} OR description ILIKE $${tplParams.length} OR tags_json::text ILIKE $${tplParams.length})`,
    )
  }

  tplParams.push(pageSize, offset)
  const tplRes = await db.query<TemplateRow>(
    `SELECT id, title, description, prompt, cover_url, requires_image, category,
            tags_json, author_name, author_avatar, aspect_ratio, likes_count, remixes_count, created_at
     FROM templates
     WHERE ${tplConds.join(' AND ')}
     ORDER BY quality_score DESC, likes_count DESC, id DESC
     LIMIT $${tplParams.length - 1} OFFSET $${tplParams.length}`,
    tplParams,
  )

  const templateItems = tplRes.rows.map((t) =>
    mapTemplateRow(t, favoritedSet, likedSet),
  )

  return c.json({
    items: page === 1 ? [...communityItems, ...templateItems] : templateItems,
    page,
    hasMore: templateItems.length >= pageSize,
  })
})

// 2. Single Inspiration Item Detail
inspirationRoutes.get('/inspiration/:id', optionalAuth, async (c) => {
  const userRow = c.get('userRow')
  const rawId = c.req.param('id') || ''
  const db = await getDb()
  const { favoritedSet, likedSet } = await loadUserInteractionSets(userRow?.id)

  if (rawId.startsWith('tpl-') || /^\d+$/.test(rawId)) {
    const numId = Number(rawId.replace(/^tpl-/, ''))
    const res = await db.query<TemplateRow>(
      `SELECT * FROM templates WHERE id = $1 AND is_deleted = FALSE LIMIT 1`,
      [numId],
    )
    if (!res.rows[0]) {
      return c.json({ error: '未找到该灵感模板' }, 404)
    }
    return c.json({
      item: mapTemplateRow(res.rows[0], favoritedSet, likedSet),
    })
  }

  if (UUID_RE.test(rawId)) {
    const res = await db.query<CommunityPostJoinedRow>(
      `SELECT p.*, u.nickname AS author_nickname, u.avatar_url AS author_avatar
       FROM community_posts p
       JOIN users u ON u.id = p.user_id
       WHERE p.id = $1 AND p.is_deleted = FALSE
       LIMIT 1`,
      [rawId],
    )
    if (!res.rows[0]) {
      return c.json({ error: '该社区作品已下架或不存在' }, 404)
    }
    return c.json({
      item: mapCommunityRow(res.rows[0], userRow?.id, favoritedSet, likedSet),
    })
  }

  return c.json({ error: '无效的作品编号' }, 400)
})

// 3. Unified Toggle Like & Favorite (syncs likes_count + Mijn Favorites)
async function toggleUserInspirationStar(
  userId: string,
  rawId: string,
): Promise<
  | { ok: true; liked: boolean; favorited: boolean; likesCount: number }
  | { ok: false; error: string }
> {
  const db = await getDb()

  if (rawId.startsWith('tpl-') || /^\d+$/.test(rawId)) {
    const numId = Number(rawId.replace(/^tpl-/, ''))
    if (!Number.isFinite(numId) || numId <= 0) {
      return { ok: false, error: '无效的模板编号' }
    }
    const canonicalId = `tpl-${numId}`

    const existing = await db.query<{ is_deleted: boolean }>(
      `SELECT is_deleted FROM favorites
       WHERE user_id = $1 AND target_type = 'template' AND target_id = $2
       LIMIT 1`,
      [userId, canonicalId],
    )
    const wasActive = existing.rows[0] ? !existing.rows[0].is_deleted : false
    const nextActive = !wasActive
    const nextDeleted = !nextActive

    await db.query(
      `INSERT INTO favorites (user_id, target_type, target_id, is_deleted, deleted_at)
       VALUES ($1, 'template', $2, $3, CASE WHEN $3 THEN NOW() ELSE NULL END)
       ON CONFLICT (user_id, target_type, target_id)
       DO UPDATE SET
         is_deleted = $3,
         deleted_at = CASE WHEN $3 THEN NOW() ELSE NULL END`,
      [userId, canonicalId, nextDeleted],
    )

    const delta = nextActive ? 1 : -1
    const upd = await db.query<{ likes_count: number }>(
      `UPDATE templates
       SET likes_count = GREATEST(0, likes_count + $2)
       WHERE id = $1
       RETURNING likes_count`,
      [numId, delta],
    )

    return {
      ok: true,
      liked: nextActive,
      favorited: nextActive,
      likesCount: upd.rows[0]?.likes_count ?? 0,
    }
  }

  if (!UUID_RE.test(rawId)) {
    return { ok: false, error: '无效的作品编号' }
  }

  const [existingFav, existingLike] = await Promise.all([
    db.query<{ is_deleted: boolean }>(
      `SELECT is_deleted FROM favorites
       WHERE user_id = $1 AND target_type = 'post' AND target_id = $2
       LIMIT 1`,
      [userId, rawId],
    ),
    db.query<{ is_deleted: boolean }>(
      `SELECT is_deleted FROM post_likes
       WHERE user_id = $1 AND post_id = $2
       LIMIT 1`,
      [userId, rawId],
    ),
  ])

  const wasActive = Boolean(
    (existingFav.rows[0] && !existingFav.rows[0].is_deleted) ||
      (existingLike.rows[0] && !existingLike.rows[0].is_deleted),
  )
  const nextActive = !wasActive
  const nextDeleted = !nextActive

  await Promise.all([
    db.query(
      `INSERT INTO post_likes (user_id, post_id, is_deleted, deleted_at)
       VALUES ($1, $2, $3, CASE WHEN $3 THEN NOW() ELSE NULL END)
       ON CONFLICT (user_id, post_id)
       DO UPDATE SET
         is_deleted = $3,
         deleted_at = CASE WHEN $3 THEN NOW() ELSE NULL END`,
      [userId, rawId, nextDeleted],
    ),
    db.query(
      `INSERT INTO favorites (user_id, target_type, target_id, is_deleted, deleted_at)
       VALUES ($1, 'post', $2, $3, CASE WHEN $3 THEN NOW() ELSE NULL END)
       ON CONFLICT (user_id, target_type, target_id)
       DO UPDATE SET
         is_deleted = $3,
         deleted_at = CASE WHEN $3 THEN NOW() ELSE NULL END`,
      [userId, rawId, nextDeleted],
    ),
  ])

  const countRes = await db.query<{ likes_count: number }>(
    `UPDATE community_posts
     SET likes_count = (
       SELECT COUNT(*)::int FROM post_likes WHERE post_id = $1 AND is_deleted = FALSE
     )
     WHERE id = $1
     RETURNING likes_count`,
    [rawId],
  )

  return {
    ok: true,
    liked: nextActive,
    favorited: nextActive,
    likesCount: countRes.rows[0]?.likes_count ?? 0,
  }
}

inspirationRoutes.post('/inspiration/:id/like', requireAuth, async (c) => {
  const userRow = c.get('userRow')!
  const rawId = c.req.param('id') || ''
  const res = await toggleUserInspirationStar(userRow.id, rawId)
  if (!res.ok) return c.json({ error: res.error }, 400)
  return c.json({
    liked: res.liked,
    favorited: res.favorited,
    likesCount: res.likesCount,
  })
})

// 4. Toggle Favorite & List Favorites
inspirationRoutes.post('/inspiration/:id/favorite', requireAuth, async (c) => {
  const userRow = c.get('userRow')!
  const rawId = c.req.param('id') || ''
  const res = await toggleUserInspirationStar(userRow.id, rawId)
  if (!res.ok) return c.json({ error: res.error }, 400)
  return c.json({
    liked: res.liked,
    favorited: res.favorited,
    likesCount: res.likesCount,
  })
})

inspirationRoutes.get('/favorites', requireAuth, async (c) => {
  const userRow = c.get('userRow')!
  const db = await getDb()
  const { favoritedSet, likedSet } = await loadUserInteractionSets(userRow.id)

  const favRes = await db.query<{ target_type: string; target_id: string }>(
    `SELECT target_type, target_id
     FROM favorites
     WHERE user_id = $1 AND is_deleted = FALSE
     ORDER BY updated_at DESC`,
    [userRow.id],
  )

  const tplIds: number[] = []
  const postIds: string[] = []
  for (const row of favRes.rows) {
    if (row.target_type === 'template') {
      const n = Number(row.target_id.replace(/^tpl-/, ''))
      if (Number.isFinite(n)) tplIds.push(n)
    } else if (UUID_RE.test(row.target_id)) {
      postIds.push(row.target_id)
    }
  }

  const [tplRes, postRes] = await Promise.all([
    tplIds.length
      ? db.query<TemplateRow>(
          `SELECT * FROM templates WHERE id = ANY($1::bigint[]) AND is_deleted = FALSE`,
          [tplIds],
        )
      : Promise.resolve({ rows: [] as TemplateRow[] }),
    postIds.length
      ? db.query<CommunityPostJoinedRow>(
          `SELECT p.*, u.nickname AS author_nickname, u.avatar_url AS author_avatar
           FROM community_posts p
           JOIN users u ON u.id = p.user_id
           WHERE p.id = ANY($1::uuid[]) AND p.is_deleted = FALSE`,
          [postIds],
        )
      : Promise.resolve({ rows: [] as CommunityPostJoinedRow[] }),
  ])

  const byId = new Map<string, InspirationItem>()
  for (const t of tplRes.rows) {
    const mapped = mapTemplateRow(t, favoritedSet, likedSet)
    byId.set(mapped.id, mapped)
  }
  for (const p of postRes.rows) {
    const mapped = mapCommunityRow(p, userRow.id, favoritedSet, likedSet)
    byId.set(mapped.id, mapped)
  }

  const items: InspirationItem[] = []
  for (const row of favRes.rows) {
    const key =
      row.target_type === 'template' && !row.target_id.startsWith('tpl-')
        ? `tpl-${row.target_id}`
        : row.target_id
    const hit = byId.get(key)
    if (hit) items.push(hit)
  }

  return c.json({ items })
})

// 5. Private User Works Portfolio (`/api/works*`)
interface DbWorkRow {
  id: string
  user_id: string
  image_url: string
  thumb_url: string
  original_url: string
  prompt: string
  model: string
  size: string
  aspect_ratio: number
  template_id: number | string | null
  created_at: string | Date
  published_post_id: string | null
}

function serializeWorkRow(w: DbWorkRow): WorkItem {
  return {
    id: w.id,
    imageUrl: w.image_url,
    thumbUrl: w.thumb_url || w.image_url,
    originalUrl: w.original_url || undefined,
    prompt: w.prompt || '',
    model: w.model || CONFIG.sub2apiDefaultImageModel,
    size: w.size || '3:4',
    aspectRatio: Number(w.aspect_ratio) || 1.2,
    templateId: w.template_id ? Number(w.template_id) : undefined,
    publishedPostId: w.published_post_id || null,
    createdAt: formatShortTime(w.created_at),
  }
}

inspirationRoutes.get('/works', requireAuth, async (c) => {
  const userRow = c.get('userRow')!
  const db = await getDb()

  const res = await db.query<DbWorkRow>(
    `SELECT w.*, p.id AS published_post_id
     FROM user_works w
     LEFT JOIN community_posts p
       ON p.work_id = w.id AND p.is_deleted = FALSE
     WHERE w.user_id = $1 AND w.is_deleted = FALSE
     ORDER BY w.created_at DESC
     LIMIT 100`,
    [userRow.id],
  )

  return c.json({ works: res.rows.map(serializeWorkRow) })
})

inspirationRoutes.get('/works/:id', requireAuth, async (c) => {
  const userRow = c.get('userRow')!
  const workId = c.req.param('id') || ''
  const db = await getDb()

  if (!UUID_RE.test(workId)) {
    return c.json({ error: '无效的作品编号' }, 400)
  }

  const res = await db.query<DbWorkRow>(
    `SELECT w.*, p.id AS published_post_id
     FROM user_works w
     LEFT JOIN community_posts p
       ON p.work_id = w.id AND p.is_deleted = FALSE
     WHERE w.id = $1 AND w.user_id = $2 AND w.is_deleted = FALSE
     LIMIT 1`,
    [workId, userRow.id],
  )
  if (!res.rows[0]) {
    return c.json({ error: '作品不存在或已删除' }, 404)
  }

  return c.json({ work: serializeWorkRow(res.rows[0]), savedInPortfolio: true })
})

inspirationRoutes.post('/works', requireAuth, async (c) => {
  const userRow = c.get('userRow')!
  const db = await getDb()
  const body = await c.req.json<{
    imageUrl: string
    thumbUrl?: string
    originalUrl?: string
    prompt?: string
    model?: string
    size?: string
    aspectRatio?: number
    templateId?: number
  }>()

  if (!body.imageUrl) {
    return c.json({ error: '缺少作品图片地址' }, 400)
  }

  const ins = await db.query<DbWorkRow>(
    `INSERT INTO user_works (
       user_id, image_url, thumb_url, original_url, prompt, model, size, aspect_ratio, template_id
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     RETURNING *, NULL::uuid AS published_post_id`,
    [
      userRow.id,
      body.imageUrl,
      body.thumbUrl || body.imageUrl,
      body.originalUrl || '',
      body.prompt || '',
      body.model || CONFIG.sub2apiDefaultImageModel,
      body.size || '3:4',
      Number(body.aspectRatio) || 1.2,
      body.templateId || null,
    ],
  )

  return c.json({ work: serializeWorkRow(ins.rows[0]) }, 201)
})

inspirationRoutes.delete('/works/:id', requireAuth, async (c) => {
  const userRow = c.get('userRow')!
  const workId = c.req.param('id') || ''
  const db = await getDb()

  await db.query(
    `UPDATE user_works SET is_deleted = TRUE, deleted_at = NOW()
     WHERE id = $1 AND user_id = $2 AND is_deleted = FALSE`,
    [workId, userRow.id],
  )
  await db.query(
    `UPDATE community_posts SET is_deleted = TRUE, deleted_at = NOW()
     WHERE work_id = $1 AND user_id = $2 AND is_deleted = FALSE`,
    [workId, userRow.id],
  )

  return c.json({ ok: true })
})

inspirationRoutes.post('/works/:id/restore', requireAuth, async (c) => {
  const userRow = c.get('userRow')!
  const workId = c.req.param('id') || ''
  const db = await getDb()

  await db.query(
    `UPDATE user_works SET is_deleted = FALSE, deleted_at = NULL
     WHERE id = $1 AND user_id = $2`,
    [workId, userRow.id],
  )
  return c.json({ ok: true })
})

// 6. Publish / Unpublish to Community Square (`/api/community/posts*`)
// ONLY when a user explicitly publishes to the Inspiration Square is the final
// image uploaded & persisted to server storage + PostgreSQL `community_posts`!
inspirationRoutes.get('/community/mine', requireAuth, async (c) => {
  const userRow = c.get('userRow')!
  const db = await getDb()
  const { favoritedSet, likedSet } = await loadUserInteractionSets(userRow.id)

  const res = await db.query<CommunityPostJoinedRow>(
    `SELECT p.*, u.nickname AS author_nickname, u.avatar_url AS author_avatar
     FROM community_posts p
     JOIN users u ON u.id = p.user_id
     WHERE p.user_id = $1 AND p.is_deleted = FALSE
     ORDER BY p.created_at DESC
     LIMIT 100`,
    [userRow.id],
  )

  const publishedByWorkId: Record<string, string> = {}
  for (const r of res.rows) {
    if (r.work_id) {
      publishedByWorkId[r.work_id] = r.id
    }
  }

  return c.json({
    items: res.rows.map((r) =>
      mapCommunityRow(r, userRow.id, favoritedSet, likedSet),
    ),
    publishedByWorkId,
  })
})

inspirationRoutes.post('/community/posts', requireAuth, async (c) => {
  const userRow = c.get('userRow')!
  const db = await getDb()
  const contentType = c.req.header('content-type') || ''

  let workId: string | null = null
  let rawBuffer: Buffer | null = null
  let remoteOrDataUrl = ''
  let title = ''
  let description = ''
  let prompt = ''
  let model = CONFIG.sub2apiDefaultImageModel
  let size = '3:4'
  let category: Exclude<TemplateCategoryId, 'all' | 'community'> = 'portrait'
  let tags: string[] = []
  let requiresImage = false
  let showPrompt = true

  if (contentType.includes('multipart/form-data')) {
    const form = await c.req.formData()
    const file = form.get('file')
    if (file instanceof File) {
      rawBuffer = Buffer.from(await file.arrayBuffer())
    }
    const rawWorkId = String(form.get('workId') || '').trim()
    workId = UUID_RE.test(rawWorkId) ? rawWorkId : null
    remoteOrDataUrl = String(form.get('imageUrl') || '').trim()
    title = String(form.get('title') || '').trim()
    description = String(form.get('description') || '').trim()
    prompt = String(form.get('prompt') || '').trim()
    model = String(form.get('model') || CONFIG.sub2apiDefaultImageModel).trim()
    size = String(form.get('size') || '3:4').trim()
    category = (String(form.get('category') || 'portrait').trim() ||
      'portrait') as Exclude<TemplateCategoryId, 'all' | 'community'>
    const tagsRaw = String(form.get('tags') || '').trim()
    if (tagsRaw) {
      try {
        const parsed = JSON.parse(tagsRaw)
        if (Array.isArray(parsed)) tags = parsed.map(String)
      } catch {
        tags = tagsRaw.split(',').map((s) => s.trim())
      }
    }
    requiresImage = form.get('requiresImage') === 'true'
    showPrompt = form.get('showPrompt') !== 'false'
  } else {
    const body = await c.req.json<{
      workId?: string
      imageUrl?: string
      prompt?: string
      model?: string
      size?: string
      requiresImage?: boolean
      title: string
      description?: string
      category: Exclude<TemplateCategoryId, 'all' | 'community'>
      tags?: string[]
      showPrompt?: boolean
    }>()
    workId = body.workId && UUID_RE.test(body.workId) ? body.workId : null
    remoteOrDataUrl = (body.imageUrl || '').trim()
    title = (body.title || '').trim()
    description = (body.description || '').trim()
    prompt = (body.prompt || '').trim()
    model = body.model || CONFIG.sub2apiDefaultImageModel
    size = body.size || '3:4'
    category = body.category || 'portrait'
    tags = Array.isArray(body.tags) ? body.tags : []
    requiresImage = Boolean(body.requiresImage)
    showPrompt = body.showPrompt !== false
  }

  // Prevent duplicate active publish of the same local work
  if (workId) {
    const existingPost = await db.query<{ id: string }>(
      `SELECT id FROM community_posts
       WHERE work_id = $1 AND user_id = $2 AND is_deleted = FALSE
       LIMIT 1`,
      [workId, userRow.id],
    )
    if (existingPost.rows[0]) {
      return c.json({ error: '该作品已发布在灵感广场' }, 409)
    }
  }

  if (!rawBuffer) {
    if (!remoteOrDataUrl) {
      return c.json({ error: '请上传需要发布的作品图片' }, 400)
    }
    if (remoteOrDataUrl.startsWith('data:image/')) {
      rawBuffer = decodeDataUrl(remoteOrDataUrl).buffer
    } else {
      rawBuffer = (await resolveImageSourceToBuffer(remoteOrDataUrl)).buffer
    }
  }

  const persisted = await persistImageAsset(rawBuffer, 'community')

  const status =
    CONFIG.communityReviewMode === 'manual' ? 'pending_review' : 'published'
  const cleanTags = tags
    .map((t) => String(t).trim())
    .filter(Boolean)
    .slice(0, 3)
  if (cleanTags.length === 0) cleanTags.push('人像写真')

  const postIns = await db.query<CommunityPostJoinedRow>(
    `INSERT INTO community_posts (
       work_id, user_id, title, description, cover_url, thumb_url, aspect_ratio,
       prompt, model, size, category, tags_json, requires_image, show_prompt, status
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb, $13, $14, $15)
     RETURNING *, $16::text AS author_nickname, $17::text AS author_avatar`,
    [
      workId,
      userRow.id,
      (title || '我的光影作品').slice(0, 120),
      description.slice(0, 400),
      persisted.url,
      persisted.thumbUrl,
      persisted.aspectRatio,
      prompt,
      model,
      size,
      category,
      JSON.stringify(cleanTags),
      requiresImage,
      showPrompt,
      status,
      userRow.nickname,
      userRow.avatar_url,
    ],
  )

  const { favoritedSet, likedSet } = await loadUserInteractionSets(userRow.id)
  return c.json(
    {
      post: mapCommunityRow(
        postIns.rows[0],
        userRow.id,
        favoritedSet,
        likedSet,
      ),
      workId: workId || postIns.rows[0].id,
    },
    201,
  )
})

inspirationRoutes.delete('/community/posts/:id', requireAuth, async (c) => {
  const userRow = c.get('userRow')!
  const postId = c.req.param('id')
  const db = await getDb()

  const cond =
    userRow.role === 'admin'
      ? `id = $1 AND is_deleted = FALSE`
      : `id = $1 AND user_id = $2 AND is_deleted = FALSE`
  const params = userRow.role === 'admin' ? [postId] : [postId, userRow.id]

  const upd = await db.query<{ work_id: string }>(
    `UPDATE community_posts
     SET is_deleted = TRUE, deleted_at = NOW()
     WHERE ${cond}
     RETURNING work_id`,
    params,
  )

  return c.json({ ok: true, workId: upd.rows[0]?.work_id || null })
})

inspirationRoutes.post('/community/posts/:id/restore', requireAuth, async (c) => {
  const userRow = c.get('userRow')!
  const postId = c.req.param('id')
  const db = await getDb()

  await db.query(
    `UPDATE community_posts
     SET is_deleted = FALSE, deleted_at = NULL
     WHERE id = $1 AND user_id = $2`,
    [postId, userRow.id],
  )
  return c.json({ ok: true })
})
