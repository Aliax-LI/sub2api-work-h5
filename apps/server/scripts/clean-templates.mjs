#!/usr/bin/env node
/**
 * 清洗 /Users/lixin/WeChatProjects/auto-alpha-ps/database-export/templates_all.json
 * 产出：
 * 1. apps/server/db/init/02_seed_templates.sql（PostgreSQL 初始化灌库 SQL，全量走 MinIO CDN 封面）
 * 2. apps/web/src/data/curatedTemplates.json（精选 36 条高质真数据，供无数据库离线/UI 预览）
 */
import fs from 'node:fs'
import path from 'node:path'

const SOURCE_FILE =
  process.env.TEMPLATES_SOURCE ||
  '/Users/lixin/WeChatProjects/auto-alpha-ps/database-export/templates_all.json'
const CDN_PREFIX =
  process.env.TEMPLATE_CDN_PREFIX ||
  'https://inner-oss-wlcb.bellecdn.cn/files/platform-ai-base/youmind/templates'

const ROOT_DIR = path.resolve(import.meta.dirname, '../../..')
const OUT_SQL = path.join(ROOT_DIR, 'apps/server/db/init/02_seed_templates.sql')
const OUT_CURATED = path.join(ROOT_DIR, 'apps/web/src/data/curatedTemplates.json')

// 严格剔除的非“手机影像/美学创作”噪声标签
const NOISE_ONLY_TAGS = new Set([
  'App / 网页设计',
  '图表',
  '信息图 / 教育视觉图',
  'YouTube 缩略图',
])

// 噪声标题关键词（UI原型/数据图表/PPT/流程图/思维导图/水印图等）
const NOISE_TITLE_RE =
  /(网页设计|UI\s*界面|界面原型|仪表盘|dashboard|数据图表|信息图|流程图|思维导图|YouTube\s*缩略图|PPT|幻灯片|原型图|线框图|wireframe|架构图|路线图|简历模板|代码截图|higgsfield|摄像机角度网格|测试网格)/i

// 原始 41 个采集标签 → 精炼中文灵感标签映射（null 表示直接丢弃的脏/泛标签）
const RAW_TAG_MAP = {
  '人像 / 自拍': '人像写真',
  '个人资料 / 头像': '头像定制',
  '网红 / 模特': '时尚大片',
  '时尚单品': '时尚大片',
  '团体 / 情侣': '双人合照',
  '电影 / 电影剧照': '电影感',
  '复古 / 怀旧': '复古胶片',
  '极简主义': '极简美学',
  '赛博朋克 / 科幻': '赛博科幻',
  '动漫 / 漫画': '二次元',
  '漫画 / 故事板': '二次元',
  '漫画 / 图画小说': '二次元',
  '插画': '插画绘本',
  'Q 版 / Q 萌风': 'Q萌治愈',
  '水墨 / 中国风': '新中式国风',
  '水彩画': '水彩油画',
  '油画': '水彩油画',
  '草图 / 线稿': '手绘线稿',
  '3D 渲染': '3D 潮玩',
  '游戏素材': '3D 潮玩',
  '等距': '微缩世界',
  '像素艺术': '像素风',
  '产品': '产品棚拍',
  '产品营销': '产品棚拍',
  '电商主图': '电商主图',
  '海报 / 传单': '创意海报',
  '建筑 / 室内设计': '空间建筑',
  '城市风光 / 街道': '城市街景',
  '风景 / 自然': '自然风光',
  '动物 / 生物': '萌宠写真',
  '食品 / 饮料': '美食摄影',
  '车辆': '城市街景',
  // 以下为泛滥/机翻/非视觉噪声标签，清洗丢弃
  '摄影': null,
  '角色': null,
  '社交媒体帖子': null,
  '文本 / 排版': null,
  '摘要 / 背景': null,
  'App / 网页设计': null,
  '图表': null,
  '信息图 / 教育视觉图': null,
  'YouTube 缩略图': null,
}

// 一级分类判定规则（基于标题主语义 + 清洗后前 3 个核心标签，确保分类精准）
function resolveCategory(finalTags, rawTagsSet, title) {
  const tagsSet = new Set(finalTags)
  if (/(美食|咖啡|甜品|奶茶|料理|蛋糕|饮品|餐厅|早餐|晚餐|汉堡|水果|零食)/.test(title)) {
    return 'food'
  }
  if (/(香水|护肤品|化妆品|电商|商品|包装|瓶身|产品摄影|棚拍静物|主图|海报|广告)/.test(title) && !/(人像|肖像|自拍|女孩|男性|女性|模特)/.test(title)) {
    return /(海报|封面|卡片)/.test(title) ? 'poster' : 'product'
  }
  if (/(手办|盲盒|微缩|黏土|粘土|毛毡|皮克斯|3D|像素|等距)/i.test(title)) {
    return '3d'
  }
  if (/(动漫|二次元|漫画|卡通|插画|水彩|油画|国风|水墨|素描|线稿|Q版|绘本|涂鸦)/.test(title)) {
    return 'anime'
  }
  if (/(海报|传单|杂志封面|节日|中秋|春节|圣诞|贺卡)/.test(title)) {
    return 'poster'
  }
  if (/(胶片|王家卫|电影感|复古|港风|富士|柯达|Portra|黑白电影|黑色电影|赛博|雨夜)/i.test(title)) {
    return 'film'
  }
  if (/(人像|肖像|自拍|头像|写真|穿搭|时尚|情侣|合照|人物|女孩|男性|女性|美女|帅哥)/.test(title)) {
    return 'portrait'
  }
  if (/(风景|自然|建筑|室内|房间|街景|城市|海边|森林|雪山|猫|狗|宠物|动物|汽车|跑车|花束)/.test(title)) {
    return 'scene'
  }
  // 标题无明确主语时按核心标签归类
  if (tagsSet.has('美食摄影')) return 'food'
  if (tagsSet.has('电商主图') || (tagsSet.has('产品棚拍') && !tagsSet.has('人像写真'))) return 'product'
  if (tagsSet.has('3D 潮玩') || tagsSet.has('微缩世界') || tagsSet.has('像素风')) return '3d'
  if (tagsSet.has('二次元') || tagsSet.has('Q萌治愈') || tagsSet.has('水彩油画') || tagsSet.has('新中式国风') || tagsSet.has('手绘线稿') || (tagsSet.has('插画绘本') && !rawTagsSet.has('摄影'))) return 'anime'
  if (tagsSet.has('创意海报') && !tagsSet.has('人像写真')) return 'poster'
  if (tagsSet.has('复古胶片') || tagsSet.has('赛博科幻') || tagsSet.has('电影感')) return 'film'
  if (tagsSet.has('自然风光') || tagsSet.has('城市街景') || tagsSet.has('空间建筑') || tagsSet.has('萌宠写真')) return 'scene'
  if (tagsSet.has('人像写真') || tagsSet.has('头像定制') || tagsSet.has('时尚大片') || tagsSet.has('双人合照')) return 'portrait'
  return 'portrait'
}

// 按分类补足高区分度标签，控制最终每条 1–3 个标签
const CATEGORY_FALLBACK_TAG = {
  portrait: '人像写真',
  film: '电影感',
  product: '产品棚拍',
  poster: '创意海报',
  anime: '插画绘本',
  '3d': '3D 潮玩',
  scene: '自然风光',
  food: '美食摄影',
}

function cleanTitle(raw) {
  let t = String(raw || '').trim()
  // 去掉常见采集前缀
  t = t.replace(/^(GPT[\s-]*Image[\s-]*[\d.]*|Nano[\s-]*Banana[\s-]*Pro?|Midjourney[\s-]*v?[\d.]*|Flux[\s-]*[\d.]*|AI[\s-]*生图|SDXL)\s*[:：\-—]?\s*/i, '')
  // 去掉结尾“提示词 / 提示 / Prompt”
  t = t.replace(/[\s\-—·]*(的)?(提示词|生图提示|Prompt)\s*$/i, '')
  // 合并多余空格
  t = t.replace(/\s+/g, ' ').trim()
  return t
}

function cleanText(raw) {
  return String(raw || '')
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function hasChinese(str) {
  return /[\u4e00-\u9fff]/.test(str)
}

function sqlStr(val) {
  if (val === null || val === undefined) return 'NULL'
  return `'${String(val).replace(/'/g, "''")}'`
}

function clampAspectRatio(val) {
  const n = Number(val)
  if (!Number.isFinite(n) || n < 0.55 || n > 2.0) return 1.25
  return Math.round(n * 100) / 100
}

function computeQualityScore(item, title, prompt, desc, tags) {
  let score = 50
  if (item.requiresImage) score += 10 // 手机用户最常做“上传照片做同款”
  if (prompt.length >= 60 && prompt.length <= 1200) score += 12
  else if (prompt.length > 2000) score -= 8
  if (desc.length >= 15) score += 6
  if (title.length >= 4 && title.length <= 22) score += 8
  if (tags.length >= 2) score += 5
  const likes = Number(item.likes) || 0
  if (likes >= 3000) score += 16
  else if (likes >= 1000) score += 12
  else if (likes >= 300) score += 7
  else if (likes >= 100) score += 3
  return Math.max(10, Math.min(100, score))
}

function main() {
  if (!fs.existsSync(SOURCE_FILE)) {
    console.error(`Source file not found: ${SOURCE_FILE}`)
    process.exit(1)
  }

  const lines = fs.readFileSync(SOURCE_FILE, 'utf-8').split(/\r?\n/)
  const seenIds = new Set()
  const seenTitleNorm = new Set()
  const cleaned = []

  const stats = {
    total: 0,
    kept: 0,
    droppedInvalid: 0,
    droppedEnglish: 0,
    droppedShortPrompt: 0,
    droppedNoise: 0,
    droppedDuplicate: 0,
    byCategory: {},
    byTag: {},
  }

  for (const line of lines) {
    if (!line.trim()) continue
    stats.total++
    let raw
    try {
      raw = JSON.parse(line)
    } catch {
      stats.droppedInvalid++
      continue
    }

    const idNum = Number(raw.id ?? raw._id)
    if (!Number.isInteger(idNum) || idNum <= 0 || seenIds.has(idNum)) {
      stats.droppedDuplicate++
      continue
    }

    const title = cleanTitle(raw.title)
    const prompt = cleanText(raw.prompt)
    const description = cleanText(raw.description)

    if (!title || title.length < 2) {
      stats.droppedInvalid++
      continue
    }
    if (!hasChinese(title) || !hasChinese(prompt)) {
      stats.droppedEnglish++
      continue
    }
    if (prompt.length < 20) {
      stats.droppedShortPrompt++
      continue
    }

    const rawTags = Array.isArray(raw.tags) ? raw.tags.map((t) => String(t).trim()) : []
    const rawTagsSet = new Set(rawTags)

    // 噪声过滤：命中纯非摄影/UI图表类标签、噪声标题或竞品水印词
    const hasNoiseTag = rawTags.some((t) => NOISE_ONLY_TAGS.has(t))
    if (NOISE_TITLE_RE.test(title) || /higgsfield/i.test(prompt) || hasNoiseTag) {
      stats.droppedNoise++
      continue
    }

    // 标题去重（归一化后相同标题保留点赞更高的先出现项）
    const titleKey = title.toLowerCase().replace(/[\s·\-_,，。!！?？]/g, '')
    if (seenTitleNorm.has(titleKey)) {
      stats.droppedDuplicate++
      continue
    }

    // 映射为干净中文标签（最多 3 个）
    const mappedTags = []
    for (const rt of rawTags) {
      const m = RAW_TAG_MAP[rt]
      if (m && !mappedTags.includes(m)) mappedTags.push(m)
    }

    // 关键词补充质感标签
    if (/(胶片|柯达|富士|Portra)/i.test(`${title} ${prompt}`) && !mappedTags.includes('复古胶片')) {
      mappedTags.unshift('复古胶片')
    } else if (/(柔光|逆光|窗光|光影)/.test(title) && !mappedTags.includes('柔和光影')) {
      mappedTags.push('柔和光影')
    }

    const topTags = mappedTags.slice(0, 3)
    const category = resolveCategory(topTags, rawTagsSet, title)

    if (topTags.length === 0) {
      topTags.push(CATEGORY_FALLBACK_TAG[category] || '人像写真')
    }
    const finalTags = topTags.slice(0, 3)

    seenIds.add(idNum)
    seenTitleNorm.add(titleKey)

    const coverUrl = `${CDN_PREFIX}/${idNum}.jpg`
    const authorName = cleanText(raw.author?.name) || '光匣精选'
    const likesCount = Math.max(0, Math.round(Number(raw.likes) || 0))
    const aspectRatio = clampAspectRatio(raw.aspectRatio)
    const qualityScore = computeQualityScore(raw, title, prompt, description, finalTags)
    const sourceCreatedAt =
      raw.createdAt && !Number.isNaN(Date.parse(raw.createdAt))
        ? new Date(raw.createdAt).toISOString()
        : null

    cleaned.push({
      id: idNum,
      title: title.slice(0, 160),
      description,
      prompt,
      coverUrl,
      requiresImage: Boolean(raw.requiresImage),
      category,
      tags: finalTags,
      authorName: authorName.slice(0, 80),
      aspectRatio,
      likesCount,
      qualityScore,
      sourceCreatedAt,
    })

    stats.kept++
    stats.byCategory[category] = (stats.byCategory[category] || 0) + 1
    for (const tg of finalTags) {
      stats.byTag[tg] = (stats.byTag[tg] || 0) + 1
    }
  }

  // 按质量分 + 点赞排序
  cleaned.sort((a, b) => b.qualityScore - a.qualityScore || b.likesCount - a.likesCount || b.id - a.id)

  // 写出 PostgreSQL 分批 INSERT SQL（每批 200 行，导入极快且支持幂等重跑）
  fs.mkdirSync(path.dirname(OUT_SQL), { recursive: true })
  const out = fs.createWriteStream(OUT_SQL, { encoding: 'utf-8' })
  out.write(`-- 光匣 Studio · 清洗后的官方灵感模板初始化 SQL\n`)
  out.write(`-- 源文件：templates_all.json (${stats.total} 条) -> 清洗入库 ${stats.kept} 条\n`)
  out.write(`-- 封面已统一切换为 MinIO CDN：${CDN_PREFIX}/{id}.jpg\n\n`)
  out.write(`BEGIN;\n\n`)

  const BATCH_SIZE = 200
  for (let i = 0; i < cleaned.length; i += BATCH_SIZE) {
    const chunk = cleaned.slice(i, i + BATCH_SIZE)
    out.write(
      `INSERT INTO templates (id, title, description, prompt, cover_url, requires_image, category, tags_json, author_name, aspect_ratio, likes_count, quality_score, status, source_created_at) VALUES\n`
    )
    const values = chunk.map((r) => {
      return `(${r.id}, ${sqlStr(r.title)}, ${sqlStr(r.description)}, ${sqlStr(r.prompt)}, ${sqlStr(r.coverUrl)}, ${r.requiresImage ? 'TRUE' : 'FALSE'}, ${sqlStr(r.category)}, ${sqlStr(JSON.stringify(r.tags))}::jsonb, ${sqlStr(r.authorName)}, ${r.aspectRatio}, ${r.likesCount}, ${r.qualityScore}, 'active', ${r.sourceCreatedAt ? `${sqlStr(r.sourceCreatedAt)}::timestamptz` : 'NULL'})`
    })
    out.write(values.join(',\n'))
    out.write(
      `\nON CONFLICT (id) DO UPDATE SET\n  title = EXCLUDED.title,\n  description = EXCLUDED.description,\n  prompt = EXCLUDED.prompt,\n  cover_url = EXCLUDED.cover_url,\n  requires_image = EXCLUDED.requires_image,\n  category = EXCLUDED.category,\n  tags_json = EXCLUDED.tags_json,\n  author_name = EXCLUDED.author_name,\n  aspect_ratio = EXCLUDED.aspect_ratio,\n  likes_count = EXCLUDED.likes_count,\n  quality_score = EXCLUDED.quality_score,\n  updated_at = NOW();\n\n`
    )
  }

  out.write(`COMMIT;\n`)
  out.end()

  // 额外挑出每个分类 5 条共 40 条精选真实数据，供前端阶段 1 无库预览使用
  const curated = []
  const perCat = {}
  for (const r of cleaned) {
    perCat[r.category] = perCat[r.category] || 0
    if (perCat[r.category] < 5) {
      curated.push(r)
      perCat[r.category]++
    }
    if (curated.length >= 40) break
  }
  fs.mkdirSync(path.dirname(OUT_CURATED), { recursive: true })
  fs.writeFileSync(OUT_CURATED, JSON.stringify(curated, null, 2), 'utf-8')

  console.log('=== 清洗统计 ===')
  console.log(JSON.stringify(stats, null, 2))
  console.log('SQL 输出：', OUT_SQL)
  console.log('前端精选 JSON：', OUT_CURATED, `(${curated.length} 条)`)
}

main()
