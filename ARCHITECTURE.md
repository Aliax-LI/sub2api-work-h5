# 光匣 H5 / PWA · 前后端技术架构方案

> 目标形态：面向手机用户的 H5 / PWA 独立应用（支持保存到手机主屏幕全屏运行），自建轻量 BFF 后端 + PostgreSQL + 可插拔图片存储，结合 Sub2API 提供账号、分组、专用 Key、计费、生图与流式对话能力。

---

## 1. 技术栈总览

| 层级 | 选型 | 说明 |
|---|---|---|
| **Monorepo** | `pnpm workspaces` | `apps/web`（前端）、`apps/server`（后端）、`packages/shared`（前后端共享 TypeScript 类型与常量） |
| **前端 H5 / PWA** | React 19 + TypeScript + Vite 6 + Tailwind CSS v4 + `vite-plugin-pwa` | 状态管理用 Zustand（带持久化），图标用 `lucide-react`，路由用 React Router v7 |
| **后端 BFF / API** | Node.js 22 + Hono + TypeScript + Drizzle ORM | 轻量高性能、原生流式 SSE 支持、与前端共享类型定义 |
| **数据库** | PostgreSQL 16 | 存储用户、清洗后灵感模板、社区公开作品、点赞收藏、私有作品集、会话消息与异步生图任务 |
| **图片存储** | 抽象 `StorageProvider`（默认本地磁盘 + `sharp` 缩略图，可切换 MinIO / S3 / OSS） | 保证成片永久可访问、缩略图快速加载与同域原图下载 |
| **部署** | Docker Compose（`web` + `server` + `postgres` + `caddy/nginx`） | 生产环境提供 HTTPS，完整支持 PWA 安装与语音输入 |

---

## 2. 系统架构与数据流

```mermaid
flowchart TB
    User["手机浏览器 / 桌面 PWA (100dvh)"]
    Gateway["Nginx / Caddy (HTTPS · 同域反代)"]
    Web["apps/web (静态构建 + Service Worker)"]
    Server["apps/server (Hono BFF + 业务 API)"]
    PG[("PostgreSQL 16\n用户 / 模板 / 广场 / 作品 / 会话 / 任务")]
    Storage[("StorageProvider\n本地磁盘 / MinIO / S3 / OSS")]
    Sub2API["Sub2API 网关\nhttps://sub2api.e2mai3lzz.top"]

    User --> Gateway
    Gateway -->|"/, /assets/*"| Web
    Gateway -->|"/api/*, /uploads/*"| Server
    Server --> PG
    Server --> Storage
    Server -->|"登录/注册/Key/分组/积分/生图/流式对话"| Sub2API
```

### 核心架构设计原则
1. **Sub2API 作为账号与计费中心**：注册、登录、验证码、刷新 Token、专用 Key（「光匣」）、分组切换（`allow_image_generation` 校验）、卡密兑换、积分余额与调用明细均通过后端同域代理直通 Sub2API。
2. **双模式协作闭环**：
   - `画图` 模式对接 Sub2API `/v1/images/generations` 与 `/v1/images/edits`（默认 `gpt-image-2.5`，支持多图 `n=1..4`、画幅与质量参数）。
   - `助手` 模式对接 Sub2API `/v1/responses` 流式 SSE（模型 `auto`），聚焦提示词润色与多方案拆解，通过结构化卡片上的「去画图」将参考图与提示词无缝带入画图工作台。
3. **异步生图任务持久化**：后端接管生图请求并立即返回 `taskId`，前端轮询并在切回前台时恢复状态；成片完成后后端自动持久化原图与 WebP 缩略图，并按用户设置自动存入作品集。
4. **移动端 PWA 工程适配**：
   - 视口锁定 `100dvh` 搭配 `safe-area-inset-*` 与 `16px` 输入框防缩放；
   - 自动识别 `standalone` 运行态、iOS Safari、Android `beforeinstallprompt` 与微信内置浏览器；
   - 支持同域 `/api/files/download` 与 Web Share API (`navigator.share({ files })`) 保存原图。

---

## 3. 目录结构

```text
sub2api-work-h5/
├── package.json
├── pnpm-workspace.yaml
├── .env.example
├── DESIGN.md
├── PRODUCT.md
├── PROTOTYPE.md
├── ARCHITECTURE.md
├── packages/
│   └── shared/                   # 共享类型与常量
└── apps/
    ├── web/                      # React 19 + Vite + Tailwind + PWA
    │   ├── public/               # PWA 图标 (icon.svg)
    │   └── src/
    │       ├── styles/           # tokens & safe-area (index.css)
    │       ├── data/             # 清洗后的精选模板 JSON
    │       ├── components/       # TabBar / MobileShell / SessionDrawer / PwaGuideSheet / PublishToSquareSheet / BeforeAfterSlider
    │       ├── pages/            # Create / Inspiration / TemplateDetail / Compare / Profile / Credits / ProfileEdit / Settings / Auth
    │       └── stores/           # Zustand 持久化状态管理
    └── server/                   # Hono + TypeScript + PostgreSQL
        ├── db/init/              # 01_schema.sql & 02_seed_templates.sql
        ├── scripts/              # clean-templates.mjs（模板清洗与 SQL 生成）
        └── src/                  # 服务端入口与 API 路由
```

---

## 4. 数据库 Schema（PostgreSQL）

> 统一规范：所有业务表均包含 `is_deleted`、`deleted_at`、`created_at`、`updated_at`（通过 `set_updated_at()` 触发器自动维护），唯一约束与核心查询索引按 `WHERE is_deleted = FALSE` 过滤。

| 表名 | 核心字段 | 用途 |
|---|---|---|
| `users` | `id` (UUID, PK), `sub2api_user_id` (BIGINT), `email`, `nickname`, `avatar_url`, `bio`, `style_tags_json`, `role`, `status`, `preferences_json`, `bound_key_id`, `bound_group_id`, `bound_group_name`, `last_login_at` | 本地主用户表：承载资料、角色、创作偏好与分组信息 |
| `templates` | `id` (BIGINT, PK), `title`, `description`, `prompt`, `cover_url`, `reference_images_json`, `requires_image`, `category`, `tags_json`, `author_name`, `aspect_ratio`, `likes_count`, `remixes_count`, `quality_score`, `status` | 清洗后的灵感模板库（21,149 条，MinIO CDN 封面） |
| `chat_sessions` | `id` (UUID, PK), `user_id` (FK), `kind`, `title`, `cover_url`, `message_count` | 创作与助手历史会话 |
| `chat_messages` | `id` (UUID, PK), `session_id` (FK), `role`, `text`, `ref_images_json`, `outputs_json`, `prompt_recipes_json`, `task_id`, `cost_credits` | 对话流与生图结果记录 |
| `generation_tasks` | `id` (UUID, PK), `user_id` (FK), `session_id`, `message_id`, `status`, `progress`, `params_json`, `result_json`, `error_message`, `cost_credits` | 异步生图任务队列与断线续接 |
| `user_works` | `id` (UUID, PK), `user_id` (FK), `task_id`, `image_url`, `thumb_url`, `original_url`, `prompt`, `model`, `size`, `aspect_ratio`, `template_id` | 用户私有作品集（含参考原图以便前后对比） |
| `community_posts` | `id` (UUID, PK), `work_id` (FK), `user_id` (FK), `title`, `description`, `cover_url`, `thumb_url`, `aspect_ratio`, `prompt`, `model`, `size`, `category`, `tags_json`, `requires_image`, `show_prompt`, `likes_count`, `remixes_count`, `status` | 灵感广场社区公开作品 |
| `post_likes` | `id` (UUID, PK), `user_id` (FK), `post_id` (FK) | 广场作品点赞记录 |
| `favorites` | `id` (UUID, PK), `user_id` (FK), `target_type`, `target_id`, `snapshot_json` | 官方模板与社区作品收藏 |

---

## 5. 后端 API 路由规划（`/api/*`）

- **认证与账户**：`/api/auth/{public-settings,send-verify-code,register,login,refresh,logout}`、`/api/account/{summary,logs,redeem}`
- **资料与配置**：`/api/profile`、`/api/profile/avatar`、`/api/config/{groups,group,models}`
- **创作与助手**：`/api/uploads/reference`、`/api/images/tasks`、`/api/images/tasks/:taskId`、`/api/images/tasks/:taskId/cancel`、`/api/chat/stream`
- **会话、作品集、广场与文件**：`/api/sessions*`、`/api/works*`、`/api/community/posts*`、`/api/templates*`、`/api/favorites*`、`/api/files/download`

---

## 6. 存储层抽象

```ts
export interface StorageProvider {
  putObject(input: { key: string; body: Buffer; contentType: string }): Promise<{ key: string; url: string }>
  deleteObject(key: string): Promise<void>
  getPublicUrl(key: string): string
}
```

- `STORAGE_DRIVER=local`：写入 `STORAGE_LOCAL_DIR` 并由 `sharp` 生成 WebP 缩略图，通过 `/uploads/*` 提供静态访问。
- `STORAGE_DRIVER=s3`：通过 `S3_ENDPOINT` / `S3_BUCKET` / `S3_PUBLIC_URL` 对接 MinIO、OSS 或 R2。
