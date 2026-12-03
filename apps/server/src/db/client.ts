import fs from 'node:fs/promises'
import pg from 'pg'
import { PGlite } from '@electric-sql/pglite'
import { CONFIG } from '../config.js'

export interface QueryResult<T = Record<string, unknown>> {
  rows: T[]
  rowCount: number
}

export interface DbClient {
  readonly driver: 'pg' | 'pglite'
  query<T = Record<string, unknown>>(
    sql: string,
    params?: unknown[],
  ): Promise<QueryResult<T>>
  exec(sql: string): Promise<void>
  close(): Promise<void>
}

let singletonDb: DbClient | null = null
let initPromise: Promise<DbClient> | null = null

async function createDbClient(): Promise<DbClient> {
  if (
    CONFIG.databaseUrl &&
    /^postgres(?:ql)?:\/\//i.test(CONFIG.databaseUrl) &&
    process.env.USE_PGLITE !== 'true'
  ) {
    const pool = new pg.Pool({
      connectionString: CONFIG.databaseUrl,
      max: 12,
      connectionTimeoutMillis: 4000,
    })

    try {
      await pool.query('SELECT 1')
      console.log('[db] Connected to external PostgreSQL via DATABASE_URL')
      return {
        driver: 'pg',
        async query<T = Record<string, unknown>>(
          sql: string,
          params?: unknown[],
        ): Promise<QueryResult<T>> {
          const res = await pool.query(sql, params)
          return {
            rows: res.rows as T[],
            rowCount: res.rowCount ?? res.rows.length,
          }
        },
        async exec(sql: string) {
          await pool.query(sql)
        },
        async close() {
          await pool.end()
        },
      }
    } catch (err) {
      await pool.end().catch(() => {})
      if (CONFIG.nodeEnv === 'production') {
        throw err
      }
      console.warn(
        `[db] External PostgreSQL unreachable (${(err as Error).message}); falling back to embedded PGlite at ${CONFIG.pgliteDataDir}`,
      )
    }
  }

  await fs.mkdir(CONFIG.pgliteDataDir, { recursive: true })
  const pglite = await PGlite.create(CONFIG.pgliteDataDir)
  console.log(`[db] Initialized embedded PostgreSQL (PGlite) at ${CONFIG.pgliteDataDir}`)

  return {
    driver: 'pglite',
    async query<T = Record<string, unknown>>(
      sql: string,
      params?: unknown[],
    ): Promise<QueryResult<T>> {
      const res = await pglite.query<T>(sql, params)
      return {
        rows: res.rows,
        rowCount: res.affectedRows ?? res.rows.length,
      }
    },
    async exec(sql: string) {
      await pglite.exec(sql)
    },
    async close() {
      await pglite.close()
    },
  }
}

export async function getDb(): Promise<DbClient> {
  if (singletonDb) return singletonDb
  if (!initPromise) {
    initPromise = createDbClient().then((client) => {
      singletonDb = client
      return client
    })
  }
  return initPromise
}
