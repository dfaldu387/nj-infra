import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

// TEST_DATABASE_URL runs the same tests on a real, empty PostgreSQL database.
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? ''
process.env.ORIGINAL_APP_URL = ''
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
  const base = `http://localhost:${(server.address() as AddressInfo).port}/erp/business/api`
  const client = (cookie = '') => async (method: string, url: string, body?: unknown, headers: Record<string, string> = {}) => {
    const r = await fetch(base + url, { method, headers: { cookie, 'x-requested-with': 'nj-infra', ...(body instanceof FormData ? {} : { 'content-type': 'application/json' }), ...headers }, body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body) })
    const text = await r.text(); let data: any = text; try { data = JSON.parse(text) } catch { /* not JSON */ }
    return { status: r.status, data, cookie: r.headers.get('set-cookie')?.split(';')[0] ?? '' }
  }
  const anon = client()
  const infra = (role: string) => `${role.toLowerCase().replaceAll(' ', '.')}@demo.${role.startsWith('Group') ? 'njgroup' : 'njinfra'}.example`
  const login = async (email: string, company?: number | 'group') => {
    const [u] = await db.query('SELECT id FROM users WHERE email = $1', [email]), call = client((await anon('POST', '/auth/demo-login', { user: u.id })).cookie)
    return (method: string, url: string, body?: unknown, headers: Record<string, string> = {}) => call(method, url, body, { ...(company ? { 'x-company': String(company) } : {}), ...headers })
  }
  /** Signs in by role. Group roles open N.J. Infra unless another company, or 'group', is given. */
  const as = (role: string, company: number | 'group' | undefined = role.startsWith('Group') ? 1 : undefined) => login(infra(role), company)
  return { db, anon, as, login, client, stop: async () => { server.closeAllConnections(); server.close(); await db.close() } }
}
