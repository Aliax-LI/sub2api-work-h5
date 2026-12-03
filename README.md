# 光匣 (GuangXia Studio)

面向移动端的 AI 影像创作与摄影灵感社区 H5 / PWA 应用，基于 **pnpm Monorepo** 构建，提供对话式文生图、参考图精修二创、摄影灵感助手、自适应比例瀑布流广场、原图对比与云端作品集完整闭环。

## 核心能力

- **对话式影像创作台**
  - 左下拍立得参考图卡槽支持相册多图、相机实拍与近期作品快速带入，支持文生图与图生图无缝切换。
  - 模块化独立参数胶囊（生图模型、6 种画幅比例与实时像素回显、4 档清晰度、1–4 张连拍），按模式隔离输入草稿。
  - 后台异步生成任务支持多阶段实时显影进度、用时计数、中途取消、断线重连恢复，以及成片一键「改图 / 发广场 / 保存原图 / 重新生成」。
- **摄影灵感助手（SSE 流式对话）**
  - 支持带参考图多轮对话分析构图与布光，增量流式输出结构化可出图配方卡片，一键带入画图模式。
- **自适应比例灵感中心与全屏暗房预览**
  - 内置清洗入库的 **21,149** 条高质量摄影与设计模板，结合用户发布的社区作品，支持分类筛选与关键词检索。
  - 双列瀑布流与详情页均按原图真实宽高比完整呈现缩略图与大图，支持点击进入全屏暗房预览（双击/双指缩放、拖拽平移、分辨率比例回显与原图下载）。
- **本地优先存储（IndexedDB）与广场按需上云**
  - 所有用户生成的成片、上传的参考原图、个人作品集与创作/助手历史会话均持久化在**用户浏览器本地 IndexedDB**（`guangxia-local-studio` 二进制 `Blob` 存储），服务端零磁盘落盘、零冗余数据库占用。
  - **仅当用户主动点击「发广场」**公开分享时，成片才会上传并存入服务端存储与 PostgreSQL `community_posts`（私人参考原图始终保留在本地浏览器）。
  - 单参考图修图任务提供可选的前后滑动对比（`BeforeAfterSlider`）与按住看原图；设置页实时统计浏览器本地图片缓存体积并支持一键清理。
- **Sub2API 账号与计费集成**
  - 对接 Sub2API 邮箱注册/登录、`access_token` 自动续期、专属「光匣」API Key 自动初始化与创作线路切换、卡密兑换及积分收支明细同步。

## 目录结构

```text
sub2api-work-h5/
├── apps/
│   ├── web/                  # 移动端 H5 / PWA 前端 (React 19 + Vite 6 + Tailwind CSS v4 + Zustand)
│   └── server/               # BFF 服务端 (Hono + PostgreSQL / PGlite + Sharp + S3/Local Storage)
│       ├── db/init/          # PostgreSQL 建表脚本 (01_schema.sql) 与模板种子数据 (02_seed_templates.sql)
│       └── src/              # 认证、会话、异步生图、流式助手、灵感社区与存储路由
├── packages/
│   └── shared/               # 前后端共享 TypeScript 类型与业务常量 (@guangxia/shared)
├── DESIGN.md                 # 画廊极简视觉与交互设计规范
├── docker-compose.yml        # PostgreSQL 16 容器编排配置
└── .env.example              # 环境变量配置模板
```

## 技术栈

| 层级 | 技术选型 |
| :--- | :--- |
| **前端 (`@guangxia/web`)** | React 19、TypeScript、Vite 6、Tailwind CSS v4、Zustand、React Router v7、Lucide Icons、`vite-plugin-pwa` |
| **后端 (`@guangxia/server`)** | Node.js (>= 20)、Hono、PostgreSQL (`pg`) / 内嵌持久化 `PGlite`、`sharp`（WebP 缩略图与头像裁切）、AWS S3 SDK |
| **包管理与构建** | `pnpm` Workspace |

## 快速开始

### 1. 安装依赖

```bash
pnpm install
```

### 2. 配置环境变量（可选）

复制环境变量模板并按需调整：

```bash
cp .env.example .env
```

> **零配置本地启动说明**：若未配置 `DATABASE_URL`，后端会自动启用内嵌持久化的 PostgreSQL（`@electric-sql/pglite`，数据保存在 `./data/pgdata`），并在首次启动时自动执行建表与 21,149 条灵感模板入库，无需依赖本机 Docker 即可完整运行。

如需使用独立 PostgreSQL 16 容器：

```bash
docker compose up -d
# 在 .env 中设置 DATABASE_URL=postgresql://guangxia:guangxia@localhost:5432/guangxia
```

### 3. 启动开发环境

```bash
# 并行启动前端 (:5173) 与后端 API (:3100)
pnpm dev
```

- **H5 / PWA 前端地址**：`http://localhost:5173`（开发态已自动代理 `/api` 与 `/uploads` 至 `:3100`）
- **后端健康检查**：`http://localhost:3100/api/health`

### 4. 生产构建与类型检查

```bash
# 全仓类型检查
pnpm typecheck

# 构建全部包 (@guangxia/shared + @guangxia/server + @guangxia/web)
pnpm build
```

### 5. Docker 一键生产部署

项目内置多阶段 `Dockerfile` 与 `docker-compose.yml`，单容器同时托管构建后的 H5 / PWA 前端静态资源与 Hono BFF 接口，并自动编排 PostgreSQL 数据库与 21,149 条灵感模板初始化：

```bash
cp .env.example .env
docker compose up -d --build
```

启动后默认监听宿主机 `http://<SERVER_IP>:3100`（可通过 `.env` 中的 `APP_PORT` 自定义端口）。

## 环境变量说明

| 变量名 | 默认值 | 说明 |
| :--- | :--- | :--- |
| `PORT` | `3100` | 后端 API 监听端口 |
| `DATABASE_URL` | 空（自动回退 `PGlite`） | 标准 PostgreSQL 连接串 |
| `PGLITE_DATA_DIR` | `./data/pgdata` | 未设置 `DATABASE_URL` 时的本地持久化目录 |
| `SUB2API_BASE_URL` | `https://sub2api.e2mai3lzz.top` | 上游 Sub2API 网关地址 |
| `SUB2API_APP_KEY_NAME` | `光匣` | 自动创建/绑定的应用专属 API Key 名称 |
| `SUB2API_DEFAULT_GROUP_ID` | `12` | 新账号默认绑定的生图线路分组 ID |
| `SUB2API_DEFAULT_IMAGE_MODEL` | `gpt-image-2.5` | 默认生图模型 |
| `SUB2API_DEFAULT_CHAT_MODEL` | `auto` | 灵感助手默认对话模型 |
| `STORAGE_DRIVER` | `local` | 存储驱动：`local`（本地磁盘）或 `s3`（兼容 S3 / MinIO / OSS） |
| `STORAGE_LOCAL_DIR` | `./data/uploads` | 本地模式下原图与 WebP 缩略图存储目录 |
| `COMMUNITY_REVIEW_MODE` | `auto` | 社区发布策略：`auto`（即时上架）或 `manual`（人工待审） |

## 后端接口概览

- `GET /api/health`：服务状态、数据库驱动与模板入库数量检查
- `POST /api/auth/send-verify-code` / `login` / `register` / `logout`、`GET /api/auth/session`：认证与会话续期
- `GET /api/account/summary` / `logs`、`POST /api/account/redeem`：积分概览、收支流水与卡密兑换
- `PATCH /api/profile`、`POST /api/profile/avatar`、`PUT /api/config/group`、`POST /api/config/sync-key`：个人资料、线路切换与密钥同步
- `GET|POST|DELETE /api/sessions*`：多会话持久化与软删恢复
- `POST /api/images/tasks`、`GET /api/images/tasks/:id`、`POST /api/images/tasks/:id/cancel`、`POST /api/images/retry`：异步生图任务生命周期
- `POST /api/chat/stream`：摄影灵感助手 SSE 流式对话与配方提取
- `GET /api/inspiration`、`GET /api/inspiration/:id`、`POST /api/inspiration/:id/like|favorite`：灵感中心检索与互动
- `GET|POST|DELETE /api/works*`、`POST|DELETE /api/community/posts*`：个人作品集与社区广场上下架
- `POST /api/uploads/reference`、`GET /api/files/download`：参考图上传与同源安全原图下载
