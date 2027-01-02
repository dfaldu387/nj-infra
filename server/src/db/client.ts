import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { PGlite, type Transaction } from '@electric-sql/pglite'
import pg from 'pg'
import { env } from '../env'
import { currentScope, scopeSql, type Exec } from './tenant'

export type Row = Record<string, any>
export interface Queryable { query<T = Row>(sql: string, params?: unknown[]): Promise<T[]> }
export interface Database extends Queryable {
  exec(sql: string): Promise<void>
  tx<T>(fn: (q: Exec) => Promise<T>): Promise<T>
  close(): Promise<void>
  kind: 'embedded' | 'server'
}

// NUMERIC and BIGINT become JS numbers, DATE stays an ISO yyyy-mm-dd string.
const NUMERIC = 1700, BIGINT = 20, DATE = 1082

/** The embedded database is damaged if two processes open it, so the first one holds a lock file. */
export function lock(dir: string) {
  const file = `${dir}.lock`
  for (let attempt = 0; ; attempt++) {
    try { writeFileSync(file, String(process.pid), { flag: 'wx' }); break } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e
      const pid = Number(readFileSync(file, 'utf8'))
      let alive = false
      try { if (pid && pid !== process.pid) { process.kill(pid, 0); alive = true } } catch (k) { alive = (k as NodeJS.ErrnoException).code === 'EPERM' }
      if (alive || attempt > 2) {
        console.error(`The app is already running (process ${pid}) and is using this database. Stop that copy first. If it is not running, delete ${file} and try again.`)
        process.exit(1)
      }
      rmSync(file, { force: true }) // left behind by a process that no longer exists
    }
  }
  process.on('exit', () => rmSync(file, { force: true }))
}

async function embedded(dir: string): Promise<Database> {
  if (dir !== 'memory://') { mkdirSync(dir, { recursive: true }); lock(dir) }
  const db = await PGlite.create(dir, { parsers: { [NUMERIC]: Number, [BIGINT]: Number, [DATE]: (v: string) => v } })
  const wrap = (c: PGlite | Transaction): Queryable => ({ query: async <T>(sql: string, params: unknown[] = []) => (await c.query<T>(sql, params as any[])).rows })
  return { ...wrap(db), kind: 'embedded', exec: async (sql) => void (await db.exec(sql)), tx: (fn) => db.transaction((t) => fn({ ...wrap(t), exec: async (sql) => void (await t.exec(sql)) })) as any, close: () => db.close() }
}

function server(url: string): Database {
  pg.types.setTypeParser(NUMERIC, Number)
  pg.types.setTypeParser(BIGINT, Number)
  pg.types.setTypeParser(DATE, (v) => v)
  const pool = new pg.Pool({ connectionString: url, max: 10 })
  const wrap = (c: pg.Pool | pg.PoolClient): Queryable => ({ query: async <T>(sql: string, params: unknown[] = []) => (await c.query(sql, params as any[])).rows as T[] })
  return {
    ...wrap(pool), kind: 'server',
    exec: async (sql) => void (await pool.query(sql)),
    async tx(fn) {
      const c = await pool.connect()
      try { await c.query('BEGIN'); const out = await fn({ ...wrap(c), exec: async (sql) => void (await c.query(sql)) }); await c.query('COMMIT'); return out }
      catch (e) { await c.query('ROLLBACK'); throw e } finally { c.release() }
    },
    close: () => pool.end(),
  }
}

let raw: Database
/** Opens the connection and returns it unscoped. Application code uses `db` below instead. */
export async function connect(dir = env.dataDir) {
  raw = env.databaseUrl ? server(env.databaseUrl) : await embedded(dir)
  return raw
}

/** Every query runs inside the company context of the current request (see tenant.ts). */
export const db: Pick<Database, 'query' | 'tx'> & { readonly kind: Database['kind'] } = {
  get kind() { return raw.kind },
  query(sql, params) { return currentScope() === 'system' ? raw.query(sql, params) : this.tx((q) => q.query(sql, params)) as any },
  tx(fn) {
    const scope = currentScope()
    return scope === 'system' ? raw.tx(fn) : raw.tx(async (q) => { await q.exec(scopeSql(scope)); return fn(q) })
  },
}
