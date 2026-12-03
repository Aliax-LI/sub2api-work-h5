import path from 'node:path'
import { fileURLToPath } from 'node:url'
import dotenv from 'dotenv'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(__dirname, '../../..')

dotenv.config({ path: path.join(repoRoot, '.env') })
dotenv.config()

export const CONFIG = {
  port: Number(process.env.PORT || 3100),
  nodeEnv: process.env.NODE_ENV || 'development',
  databaseUrl: (process.env.DATABASE_URL || '').trim(),
  pgliteDataDir: path.resolve(
    repoRoot,
    process.env.PGLITE_DATA_DIR || './data/pgdata',
  ),
  sqlInitDir: path.resolve(__dirname, '../db/init'),

  // Sub2API
  sub2apiBaseUrl: (
    process.env.SUB2API_BASE_URL || 'https://sub2api.e2mai3lzz.top'
  ).replace(/\/+$/, ''),
  get sub2apiApiV1() {
    return `${this.sub2apiBaseUrl}/api/v1`
  },
  sub2apiAppKeyName: process.env.SUB2API_APP_KEY_NAME || '光匣',
  sub2apiDefaultGroupId: Number(process.env.SUB2API_DEFAULT_GROUP_ID || 12),
  sub2apiDefaultGroupName: process.env.SUB2API_DEFAULT_GROUP_NAME || '限时特价',
  sub2apiDefaultImageModel:
    process.env.SUB2API_DEFAULT_IMAGE_MODEL || 'gpt-image-2.5',
  sub2apiDefaultChatModel: process.env.SUB2API_DEFAULT_CHAT_MODEL || 'auto',

  // Storage
  storageDriver: (process.env.STORAGE_DRIVER || 'local') as 'local' | 's3',
  storageLocalDir: path.resolve(
    repoRoot,
    process.env.STORAGE_LOCAL_DIR || './data/uploads',
  ),
  storagePublicPrefix: (
    process.env.STORAGE_PUBLIC_PREFIX || '/uploads'
  ).replace(/\/+$/, ''),

  // S3 / MinIO / OSS
  s3Endpoint: process.env.S3_ENDPOINT || '',
  s3Region: process.env.S3_REGION || 'us-east-1',
  s3Bucket: process.env.S3_BUCKET || '',
  s3AccessKey: process.env.S3_ACCESS_KEY || '',
  s3SecretKey: process.env.S3_SECRET_KEY || '',
  s3PublicUrl: (process.env.S3_PUBLIC_URL || '').replace(/\/+$/, ''),

  // Community
  communityReviewMode: (process.env.COMMUNITY_REVIEW_MODE || 'auto') as
    | 'auto'
    | 'manual',

  // Session cookie
  sessionCookieName: 'gx_session',
  sessionMaxAgeSec: 60 * 60 * 24 * 30, // 30 days
}
