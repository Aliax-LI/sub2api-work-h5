import fs from 'node:fs/promises'
import path from 'node:path'
import { CONFIG } from '../config.js'
import { getDb } from './client.js'

let bootstrapped = false

async function extractInsertBatches(sqlFilePath: string): Promise<string[]> {
  const raw = await fs.readFile(sqlFilePath, 'utf-8')
  const parts = raw.split(/\n(?=INSERT INTO templates\b)/g)
  const batches: string[] = []
  for (const part of parts) {
    const idx = part.indexOf('INSERT INTO templates')
    if (idx === -1) continue
    let stmt = part.slice(idx).trim()
    stmt = stmt.replace(/\nCOMMIT;\s*$/i, '').trim()
    if (stmt) batches.push(stmt)
  }
  return batches
}

export async function bootstrapDatabase(): Promise<void> {
  if (bootstrapped) return
  const db = await getDb()

  const schemaPath = path.join(CONFIG.sqlInitDir, '01_schema.sql')
  let schemaSql = await fs.readFile(schemaPath, 'utf-8')
  if (db.driver === 'pglite') {
    schemaSql = schemaSql.replace(
      /CREATE\s+EXTENSION\s+IF\s+NOT\s+EXISTS\s+"pgcrypto"\s*;/gi,
      '-- pgcrypto skipped on pglite (gen_random_uuid is built-in)',
    )
  }
  await db.exec(schemaSql)

  // Ensure columns exist on upgraded databases & purge legacy demo curator rows if present
  await db.exec(`
    ALTER TABLE users ADD COLUMN IF NOT EXISTS bound_api_key TEXT NOT NULL DEFAULT '';
    ALTER TABLE users ADD COLUMN IF NOT EXISTS bound_group_allows_image BOOLEAN NOT NULL DEFAULT TRUE;
    ALTER TABLE community_posts DROP CONSTRAINT IF EXISTS community_posts_work_id_fkey;
    ALTER TABLE community_posts ALTER COLUMN work_id DROP NOT NULL;

    DELETE FROM post_likes
      WHERE post_id IN (
        SELECT id FROM community_posts
        WHERE user_id IN (SELECT id FROM users WHERE sub2api_user_id = -1)
      );
    DELETE FROM favorites
      WHERE target_type = 'post'
        AND target_id IN (
          SELECT id::text FROM community_posts
          WHERE user_id IN (SELECT id FROM users WHERE sub2api_user_id = -1)
        );
    DELETE FROM community_posts
      WHERE user_id IN (SELECT id FROM users WHERE sub2api_user_id = -1);
    DELETE FROM user_works
      WHERE user_id IN (SELECT id FROM users WHERE sub2api_user_id = -1);
    DELETE FROM users
      WHERE sub2api_user_id = -1;
  `)

  const countRes = await db.query<{ cnt: number }>(
    `SELECT COUNT(*)::int AS cnt FROM templates WHERE is_deleted = FALSE`,
  )
  const existingCount = countRes.rows[0]?.cnt ?? 0

  if (existingCount === 0) {
    const seedPath = path.join(CONFIG.sqlInitDir, '02_seed_templates.sql')
    try {
      const batches = await extractInsertBatches(seedPath)
      const initialBatches = batches.slice(0, 10)
      for (const stmt of initialBatches) {
        await db.exec(stmt)
      }
      console.log(
        `[db] Seeded initial ${Math.min(2000, batches.length * 200)} templates synchronously`,
      )

      const remaining = batches.slice(10)
      if (remaining.length > 0) {
        void (async () => {
          let done = 0
          for (const stmt of remaining) {
            try {
              await db.exec(stmt)
              done++
            } catch (err) {
              console.error(
                '[db] Background template batch error:',
                (err as Error).message,
              )
              break
            }
          }
          const finalRes = await db.query<{ cnt: number }>(
            `SELECT COUNT(*)::int AS cnt FROM templates WHERE is_deleted = FALSE`,
          )
          console.log(
            `[db] Background template seeding complete (${done} batches, total ${finalRes.rows[0]?.cnt ?? 0} templates)`,
          )
        })()
      }
    } catch (err) {
      console.warn('[db] Skipping 02_seed_templates.sql:', (err as Error).message)
    }
  } else {
    console.log(`[db] Templates ready (${existingCount} items in database)`)
  }

  bootstrapped = true
}
