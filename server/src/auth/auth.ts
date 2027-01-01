import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { Router, type NextFunction, type Request, type Response } from 'express'
import { z } from 'zod'
import { can, type Action, type PermissionMap } from '@shared'
import { db, type Queryable } from '../db/client'
import { env } from '../env'
import { HttpError, bad, forbidden, rateLimit } from '../lib/http'
import { audit } from '../system/audit'

export interface SessionUser { id: number; name: string; email: string; role: string; role_id: number; employee_id: number | null; permissions: PermissionMap }
declare module 'express-serve-static-core' { interface Request { user: SessionUser } }

const scryptAsync = promisify(scrypt) as (p: string, s: Buffer, l: number, o: object) => Promise<Buffer>
const PARAMS = { N: 16384, r: 8, p: 5 }
export async function hashPassword(password: string) {
  const salt = randomBytes(16)
  return `scrypt$${salt.toString('hex')}$${(await scryptAsync(password, salt, 64, PARAMS)).toString('hex')}`
}
export async function verifyPassword(password: string, stored: string) {
  const [, salt, hash] = stored.split('$')
  const actual = await scryptAsync(password, Buffer.from(salt, 'hex'), 64, PARAMS)
  return timingSafeEqual(actual, Buffer.from(hash, 'hex'))
}
const DUMMY = hashPassword(randomBytes(12).toString('hex'))
const sha = (v: string) => createHash('sha256').update(v).digest('hex')
const COOKIE = 'nj_session'
const readCookie = (req: Request) => req.headers.cookie?.split(/;\s*/).find((c) => c.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1)

export async function loadPermissions(q: Queryable, roleId: number): Promise<PermissionMap> {
  const out: PermissionMap = {}
  for (const r of await q.query<{ module: string; action: Action }>('SELECT module, action FROM role_permissions WHERE role_id = $1', [roleId])) (out[r.module] ??= []).push(r.action)
  return out
}

async function startSession(req: Request, res: Response, userId: number, remember: boolean) {
  const token = randomBytes(32).toString('base64url')
  const ms = remember ? 30 * 864e5 : 12 * 36e5
  await db.query('DELETE FROM sessions WHERE expires_at < now()')
  await db.query('INSERT INTO sessions (token_hash, user_id, expires_at, user_agent) VALUES ($1,$2,$3,$4)', [sha(token), userId, new Date(Date.now() + ms).toISOString(), (req.headers['user-agent'] ?? '').slice(0, 200)])
  await db.query('UPDATE users SET last_login = $2 WHERE id = $1', [userId, new Date().toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })])
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: env.secureCookies, path: '/', ...(remember ? { maxAge: ms } : {}) })
}

async function sessionUser(req: Request): Promise<SessionUser | null> {
  const token = readCookie(req)
  if (!token) return null
  const [u] = await db.query(`SELECT u.id, u.name, u.email, u.role_id, u.employee_id, r.name AS role FROM sessions s JOIN users u ON u.id = s.user_id JOIN roles r ON r.id = u.role_id WHERE s.token_hash = $1 AND s.expires_at > now() AND u.status = 'Active'`, [sha(token)])
  return u ? ({ ...u, permissions: await loadPermissions(db, u.role_id) } as SessionUser) : null
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const user = await sessionUser(req)
  if (!user) throw new HttpError(401, 'Please sign in to continue.')
  req.user = user
  next()
}
export const requirePermission = (module: string, action: Action = 'view') => (req: Request, _res: Response, next: NextFunction) => {
  if (!can(req.user.permissions, module, action)) throw forbidden()
  next()
}
/** Cookies are SameSite=Lax; the custom header additionally blocks cross-site form posts. */
export function csrfGuard(req: Request, _res: Response, next: NextFunction) {
  if (!['GET', 'HEAD'].includes(req.method) && req.headers['x-requested-with'] !== 'nj-infra') throw forbidden('Request blocked.')
  next()
}

export const passwordRule = z.string().min(10, 'Use at least 10 characters').max(200)
export const authRouter = Router()
const limiter = rateLimit(20, 10 * 60_000)
/** Role switching in demo mode checks no password, so it has its own looser limit. */
const demoLimiter = rateLimit(100, 10 * 60_000)

authRouter.get('/me', async (req, res) => { const user = await sessionUser(req); res.json({ user, demo: env.demo }) })

authRouter.post('/login', limiter, async (req, res) => {
  const { email, password, remember } = z.object({ email: z.string().trim().min(1, 'Enter your email'), password: z.string().min(1, 'Enter your password'), remember: z.boolean().optional() }).parse(req.body)
  const [u] = await db.query('SELECT id, name, password_hash, status FROM users WHERE lower(email) = lower($1)', [email])
  // Always verify something so response time does not reveal whether the account exists.
  const ok = await verifyPassword(password, u?.password_hash ?? (await DUMMY))
  if (!u || !ok || u.status !== 'Active') {
    await audit(db, { user: null, action: 'login_failed', resource: 'users', summary: `Failed sign-in for ${email.slice(0, 80)}`, ip: req.ip })
    throw new HttpError(401, 'The email or password is incorrect.')
  }
  await startSession(req, res, u.id, !!remember)
  await audit(db, { user: u as any, action: 'login', resource: 'users', recordId: u.id, summary: `${u.name} signed in`, ip: req.ip })
  res.json({ ok: true })
})

// Demonstration only: sign in as a sample role without a password.
authRouter.get('/demo-roles', async (_req, res) => {
  if (!env.demo) return void res.json([])
  res.json(await db.query(`SELECT r.name AS role, r.description, u.name FROM users u JOIN roles r ON r.id = u.role_id WHERE u.email LIKE '%@demo.njinfra.example' AND u.status = 'Active' ORDER BY r.id`))
})
authRouter.post('/demo-login', demoLimiter, async (req, res) => {
  if (!env.demo) throw forbidden('Demo sign-in is disabled.')
  const { role } = z.object({ role: z.string() }).parse(req.body)
  const [u] = await db.query(`SELECT u.id, u.name FROM users u JOIN roles r ON r.id = u.role_id WHERE r.name = $1 AND u.email LIKE '%@demo.njinfra.example' AND u.status = 'Active' LIMIT 1`, [role])
  if (!u) throw bad('That demo account is not available.')
  await startSession(req, res, u.id, false)
  await audit(db, { user: u as any, action: 'login', resource: 'users', recordId: u.id, summary: `${u.name} signed in (demo)`, ip: req.ip })
  res.json({ ok: true })
})

authRouter.post('/logout', async (req, res) => {
  const token = readCookie(req)
  if (token) await db.query('DELETE FROM sessions WHERE token_hash = $1', [sha(token)])
  res.clearCookie(COOKIE, { path: '/' }).json({ ok: true })
})

authRouter.post('/forgot', limiter, async (req, res) => {
  const { email } = z.object({ email: z.email('Enter a valid email') }).parse(req.body)
  const [u] = await db.query(`SELECT id, name, email FROM users WHERE lower(email) = lower($1) AND status = 'Active'`, [email])
  if (u) {
    const token = randomBytes(32).toString('base64url')
    await db.query('INSERT INTO password_resets (token_hash, user_id, expires_at) VALUES ($1,$2,$3)', [sha(token), u.id, new Date(Date.now() + 36e5).toISOString()])
    await audit(db, { user: u as any, action: 'password_reset_requested', resource: 'users', recordId: u.id, summary: `Password reset requested for ${u.name}`, ip: req.ip })
    // No mail server is connected. The link goes to the server console, never to the browser or a shared log table.
    await db.query(`INSERT INTO email_outbox (recipient, subject, body, template, status) VALUES ($1,'Reset your password','A reset link was generated. For security it is not stored here.','password_reset','Queued (demo)')`, [u.email])
    console.log(`[password reset] ${u.email}: /erp/reset-password?token=${token}`)
  }
  res.json({ ok: true })
})
authRouter.post('/reset', limiter, async (req, res) => {
  const { token, password } = z.object({ token: z.string().min(10), password: passwordRule }).parse(req.body)
  const hash = await hashPassword(password)
  await db.tx(async (q) => {
    const [r] = await q.query('UPDATE password_resets SET used_at = now() WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now() RETURNING user_id', [sha(token)])
    if (!r) throw bad('This reset link has expired or was already used.')
    await q.query('UPDATE users SET password_hash = $2 WHERE id = $1', [r.user_id, hash])
    await q.query('DELETE FROM sessions WHERE user_id = $1', [r.user_id])
  })
  res.json({ ok: true })
})
authRouter.post('/change-password', requireAuth, limiter, async (req, res) => {
  const { current, password } = z.object({ current: z.string().min(1, 'Enter your current password'), password: passwordRule }).parse(req.body)
  const [u] = await db.query('SELECT password_hash FROM users WHERE id = $1', [req.user.id])
  if (!(await verifyPassword(current, u.password_hash))) throw bad('Your current password is incorrect.', { current: 'Incorrect password' })
  await db.query('UPDATE users SET password_hash = $2 WHERE id = $1', [req.user.id, await hashPassword(password)])
  await db.query('DELETE FROM sessions WHERE user_id = $1 AND token_hash <> $2', [req.user.id, sha(readCookie(req)!)])
  await audit(db, { user: req.user, action: 'password_changed', resource: 'users', recordId: req.user.id, summary: `${req.user.name} changed their password`, ip: req.ip })
  res.json({ ok: true })
})
