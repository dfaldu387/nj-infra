import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

process.env.DATABASE_URL = ''
process.env.DEMO_MODE = 'true'
process.env.DEMO_PASSWORD = 'test-password-123'
process.env.UPLOAD_DIR = mkdtempSync(path.join(tmpdir(), 'nj-test-'))

/** Boots the API on an in-memory PostgreSQL with demo data. */
export async function boot() {
  const { connect } = await import('../src/db/client')
  const { setup } = await import('../src/db/setup')
  const { createApp } = await import('../src/app')
  const db = await connect('memory://'); await setup(db)
  const server: Server = await new Promise((ok) => { const s = createApp().listen(0, () => ok(s)) })
  const base = `http://localhost:${(server.address() as AddressInfo).port}/api`
  const client = (cookie = '') => async (method: string, url: string, body?: unknown, headers: Record<string, string> = {}) => {
    const r = await fetch(base + url, { method, headers: { cookie, 'x-requested-with': 'nj-infra', ...(body instanceof FormData ? {} : { 'content-type': 'application/json' }), ...headers }, body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body) })
    const text = await r.text(); let data: any = text; try { data = JSON.parse(text) } catch { /* not JSON */ }
    return { status: r.status, data, cookie: r.headers.get('set-cookie')?.split(';')[0] ?? '' }
  }
  const anon = client()
  const as = async (role: string) => client((await anon('POST', '/auth/demo-login', { role })).cookie)
  return { db, anon, as, client, stop: async () => { server.closeAllConnections(); server.close(); await db.close() } }
}
