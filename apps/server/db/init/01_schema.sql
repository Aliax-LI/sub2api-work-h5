-- 光匣 Studio · PostgreSQL 初始化建表脚本
-- 版本：v1.1
-- 规范：
--   1. 全表统一具备逻辑删除与审计字段：is_deleted / deleted_at / created_at / updated_at
--   2. 唯一约束与核心查询索引默认过滤 is_deleted = FALSE，支持软删后重建
--   3. 用户密码与积分计费托管在 Sub2API，本地 users 表存业务资料、角色与偏好

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 自动维护 updated_at 的通用触发器函数
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 1. 主用户表（首次通过 Sub2API 登录/注册成功时按 sub2api_user_id 自动 UPSERT）
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sub2api_user_id BIGINT NOT NULL,
  email VARCHAR(255) NOT NULL,
  nickname VARCHAR(64) NOT NULL DEFAULT '',
  avatar_url TEXT NOT NULL DEFAULT '',
  bio VARCHAR(240) NOT NULL DEFAULT '',
  style_tags_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  role VARCHAR(20) NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'banned')),
  preferences_json JSONB NOT NULL DEFAULT '{
    "defaultImageModel": "gpt-image-2.5",
    "defaultRatio": "3:4",
    "defaultQuality": "high",
    "defaultCount": 1,
    "autoSaveWorks": true,
    "watermarkFreeDownload": true
  }'::jsonb,
  bound_key_id BIGINT,
  bound_api_key TEXT NOT NULL DEFAULT '',
  bound_group_id BIGINT,
  bound_group_name VARCHAR(120) NOT NULL DEFAULT '',
  bound_group_allows_image BOOLEAN NOT NULL DEFAULT TRUE,
  last_login_at TIMESTAMPTZ,
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_users_sub2api_user_id
  ON users (sub2api_user_id) WHERE is_deleted = FALSE;
CREATE INDEX IF NOT EXISTS idx_users_email
  ON users (email) WHERE is_deleted = FALSE;

DROP TRIGGER IF EXISTS trg_users_updated_at ON users;
CREATE TRIGGER trg_users_updated_at
  BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 2. 官方灵感模板表（由 templates_all.json 清洗后灌入，全量走 MinIO CDN 封面）
CREATE TABLE IF NOT EXISTS templates (
  id BIGINT PRIMARY KEY,
  title VARCHAR(160) NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  prompt TEXT NOT NULL,
  cover_url TEXT NOT NULL,
  reference_images_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  requires_image BOOLEAN NOT NULL DEFAULT FALSE,
  category VARCHAR(32) NOT NULL,
  tags_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  author_name VARCHAR(80) NOT NULL DEFAULT '光匣精选',
  author_avatar TEXT NOT NULL DEFAULT '',
  aspect_ratio REAL NOT NULL DEFAULT 1.25,
  likes_count INTEGER NOT NULL DEFAULT 0,
  remixes_count INTEGER NOT NULL DEFAULT 0,
  quality_score INTEGER NOT NULL DEFAULT 50,
  status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'hidden')),
  source_created_at TIMESTAMPTZ,
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_templates_category_score
  ON templates (status, category, quality_score DESC, likes_count DESC)
  WHERE is_deleted = FALSE;
CREATE INDEX IF NOT EXISTS idx_templates_tags_gin
  ON templates USING GIN (tags_json)
  WHERE is_deleted = FALSE;
CREATE INDEX IF NOT EXISTS idx_templates_requires_image
  ON templates (status, requires_image, quality_score DESC)
  WHERE is_deleted = FALSE;

DROP TRIGGER IF EXISTS trg_templates_updated_at ON templates;
CREATE TRIGGER trg_templates_updated_at
  BEFORE UPDATE ON templates FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 3. 创作与灵感助手会话表
CREATE TABLE IF NOT EXISTS chat_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  kind VARCHAR(20) NOT NULL DEFAULT 'image' CHECK (kind IN ('image', 'assistant')),
  title VARCHAR(160) NOT NULL DEFAULT '新创作',
  cover_url TEXT NOT NULL DEFAULT '',
  message_count INTEGER NOT NULL DEFAULT 0,
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_chat_sessions_user_updated
  ON chat_sessions (user_id, updated_at DESC) WHERE is_deleted = FALSE;

DROP TRIGGER IF EXISTS trg_chat_sessions_updated_at ON chat_sessions;
CREATE TRIGGER trg_chat_sessions_updated_at
  BEFORE UPDATE ON chat_sessions FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 4. 会话消息表
CREATE TABLE IF NOT EXISTS chat_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES chat_sessions(id),
  role VARCHAR(20) NOT NULL CHECK (role IN ('user', 'assistant')),
  text TEXT NOT NULL DEFAULT '',
  ref_images_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  outputs_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  prompt_recipes_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  task_id UUID,
  cost_credits NUMERIC(12, 4) NOT NULL DEFAULT 0,
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_chat_messages_session_created
  ON chat_messages (session_id, created_at ASC) WHERE is_deleted = FALSE;

DROP TRIGGER IF EXISTS trg_chat_messages_updated_at ON chat_messages;
CREATE TRIGGER trg_chat_messages_updated_at
  BEFORE UPDATE ON chat_messages FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 5. 异步生图任务表（解决手机切后台断线续接）
CREATE TABLE IF NOT EXISTS generation_tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  session_id UUID REFERENCES chat_sessions(id),
  message_id UUID REFERENCES chat_messages(id),
  status VARCHAR(20) NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'running', 'succeeded', 'failed', 'canceled')),
  progress INTEGER NOT NULL DEFAULT 0 CHECK (progress >= 0 AND progress <= 100),
  params_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  result_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  error_message TEXT NOT NULL DEFAULT '',
  cost_credits NUMERIC(12, 4) NOT NULL DEFAULT 0,
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_generation_tasks_user_created
  ON generation_tasks (user_id, created_at DESC) WHERE is_deleted = FALSE;

DROP TRIGGER IF EXISTS trg_generation_tasks_updated_at ON generation_tasks;
CREATE TRIGGER trg_generation_tasks_updated_at
  BEFORE UPDATE ON generation_tasks FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 6. 用户私有作品集（存储成片与对应参考原图用于前后对比）
CREATE TABLE IF NOT EXISTS user_works (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  task_id UUID REFERENCES generation_tasks(id),
  image_url TEXT NOT NULL,
  thumb_url TEXT NOT NULL DEFAULT '',
  original_url TEXT NOT NULL DEFAULT '',
  prompt TEXT NOT NULL DEFAULT '',
  model VARCHAR(64) NOT NULL DEFAULT '',
  size VARCHAR(32) NOT NULL DEFAULT 'auto',
  aspect_ratio REAL NOT NULL DEFAULT 1.25,
  template_id BIGINT REFERENCES templates(id),
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_works_user_created
  ON user_works (user_id, created_at DESC) WHERE is_deleted = FALSE;

DROP TRIGGER IF EXISTS trg_user_works_updated_at ON user_works;
CREATE TRIGGER trg_user_works_updated_at
  BEFORE UPDATE ON user_works FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 7. 灵感广场社区公开作品表（存储公开成片、标题、分类、标签与提示词）
CREATE TABLE IF NOT EXISTS community_posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  work_id UUID NOT NULL REFERENCES user_works(id),
  user_id UUID NOT NULL REFERENCES users(id),
  title VARCHAR(120) NOT NULL,
  description VARCHAR(400) NOT NULL DEFAULT '',
  cover_url TEXT NOT NULL,
  thumb_url TEXT NOT NULL DEFAULT '',
  aspect_ratio REAL NOT NULL DEFAULT 1.25,
  prompt TEXT NOT NULL DEFAULT '',
  model VARCHAR(64) NOT NULL DEFAULT '',
  size VARCHAR(32) NOT NULL DEFAULT 'auto',
  category VARCHAR(32) NOT NULL,
  tags_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  requires_image BOOLEAN NOT NULL DEFAULT FALSE,
  show_prompt BOOLEAN NOT NULL DEFAULT TRUE,
  likes_count INTEGER NOT NULL DEFAULT 0,
  remixes_count INTEGER NOT NULL DEFAULT 0,
  status VARCHAR(20) NOT NULL DEFAULT 'published'
    CHECK (status IN ('published', 'hidden', 'pending_review')),
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 同一私有作品仅允许一条未删除的公开记录；下架（软删）后可再次重新发布
CREATE UNIQUE INDEX IF NOT EXISTS uq_community_posts_work_active
  ON community_posts (work_id) WHERE is_deleted = FALSE;
CREATE INDEX IF NOT EXISTS idx_community_posts_status_created
  ON community_posts (status, created_at DESC) WHERE is_deleted = FALSE;
CREATE INDEX IF NOT EXISTS idx_community_posts_category_likes
  ON community_posts (status, category, likes_count DESC, created_at DESC) WHERE is_deleted = FALSE;
CREATE INDEX IF NOT EXISTS idx_community_posts_user
  ON community_posts (user_id, created_at DESC) WHERE is_deleted = FALSE;

DROP TRIGGER IF EXISTS trg_community_posts_updated_at ON community_posts;
CREATE TRIGGER trg_community_posts_updated_at
  BEFORE UPDATE ON community_posts FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 8. 社区作品点赞表（独立主键 + 逻辑删除，取消点赞记为软删以便幂等复原）
CREATE TABLE IF NOT EXISTS post_likes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  post_id UUID NOT NULL REFERENCES community_posts(id),
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_post_likes_user_post
  ON post_likes (user_id, post_id);
CREATE INDEX IF NOT EXISTS idx_post_likes_post_active
  ON post_likes (post_id) WHERE is_deleted = FALSE;

DROP TRIGGER IF EXISTS trg_post_likes_updated_at ON post_likes;
CREATE TRIGGER trg_post_likes_updated_at
  BEFORE UPDATE ON post_likes FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 9. 统一收藏表（官方模板 & 社区公开作品，支持逻辑删除与取消后恢复）
CREATE TABLE IF NOT EXISTS favorites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  target_type VARCHAR(16) NOT NULL CHECK (target_type IN ('template', 'post')),
  target_id VARCHAR(64) NOT NULL,
  snapshot_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_favorites_user_target
  ON favorites (user_id, target_type, target_id);
CREATE INDEX IF NOT EXISTS idx_favorites_user_active
  ON favorites (user_id, updated_at DESC) WHERE is_deleted = FALSE;

DROP TRIGGER IF EXISTS trg_favorites_updated_at ON favorites;
CREATE TRIGGER trg_favorites_updated_at
  BEFORE UPDATE ON favorites FOR EACH ROW EXECUTE FUNCTION set_updated_at();


-- 10. 服务端登录会话表（托管 Sub2API access/refresh token，支持自动续期与逻辑删除登出）
CREATE TABLE IF NOT EXISTS user_auth_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  token_hash VARCHAR(128) NOT NULL,
  sub2_access_token TEXT NOT NULL,
  sub2_refresh_token TEXT NOT NULL DEFAULT '',
  sub2_expires_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ NOT NULL,
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_user_auth_sessions_token_hash
  ON user_auth_sessions (token_hash) WHERE is_deleted = FALSE;
CREATE INDEX IF NOT EXISTS idx_user_auth_sessions_user
  ON user_auth_sessions (user_id, expires_at DESC) WHERE is_deleted = FALSE;

DROP TRIGGER IF EXISTS trg_user_auth_sessions_updated_at ON user_auth_sessions;
CREATE TRIGGER trg_user_auth_sessions_updated_at
  BEFORE UPDATE ON user_auth_sessions FOR EACH ROW EXECUTE FUNCTION set_updated_at();
