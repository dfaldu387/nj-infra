import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { Router, type NextFunction, type Request, type Response } from 'express'
import { z } from 'zod'
import { GROUP_ADMINS, can, type Action, type CompanyRef, type PermissionMap } from '@shared'
import { db, type Queryable } from '../db/client'
import { asSystem, runAs, type Tenant } from '../db/tenant'
import { env } from '../env'
import { HttpError, bad, forbidden, rateLimit } from '../lib/http'
import { BASE } from '../lib/original'
import { audit } from '../system/audit'

export interface SessionUser {
  id: number; name: string; email: string; role: string; role_id: number; employee_id: number | null; permissions: PermissionMap
  /** Group roles reach every company; other roles only the companies they were given. */
  scope: 'Group' | 'Company'
  groupAdmin: boolean
  /** The open company, or null in group view. */
  company: CompanyRef | null
  companies: CompanyRef[]
}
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
const COOKIE = 'nj_group_session'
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
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: env.secureCookies, path: BASE, ...(remember ? { maxAge: ms } : {}) })
}

/** Companies an account may open, each with the role it holds there. */
async function companiesOf(u: { id: number; role_id: number; company_id: number | null; scope: string }): Promise<CompanyRef[]> {
  return db.query<CompanyRef>(`SELECT c.id, c.code, c.name, c.short_name, c.industry, c.color, c.logo, c.city, x.role_id, r.name AS role,
      (SELECT count(*)::int FROM branches b WHERE b.company_id = c.id AND b.status = 'Active') AS branches,
      (SELECT coalesce(json_agg(m.module ORDER BY m.module), '[]') FROM company_modules m WHERE m.company_id = c.id) AS modules
    FROM companies c
    JOIN LATERAL (SELECT $2::int AS role_id WHERE $4 = 'Group' OR c.id = $3
      UNION ALL SELECT a.role_id FROM user_access a WHERE a.user_id = $1 AND a.company_id = c.id AND $4 <> 'Group' AND c.id IS DISTINCT FROM $3) x ON true
    JOIN roles r ON r.id = x.role_id
    WHERE c.status = 'Active' ORDER BY c.id`, [u.id, u.role_id, u.company_id, u.scope])
}

const restrict = (p: PermissionMap, keep: (module: string, action: Action) => boolean): PermissionMap =>
  Object.fromEntries(Object.entries(p).map(([m, a]) => [m, (a ?? []).filter((x) => keep(m, x))]).filter(([, a]) => a!.length))

/** Narrows an account to one company (or to group view) with exactly the rights it has there. */
async function openScope(u: any, companies: CompanyRef[], company: CompanyRef | null): Promise<SessionUser> {
  const base = { id: u.id, name: u.name, email: u.email, employee_id: u.employee_id, scope: u.scope, groupAdmin: u.scope === 'Group' && GROUP_ADMINS.includes(u.role), companies }
  const perms = new Map<number, PermissionMap>()
  for (const id of new Set(company ? [company.role_id] : companies.map((c) => c.role_id))) perms.set(id, await loadPermissions(db, id))
  if (company) return { ...base, company, role: company.role, role_id: company.role_id, permissions: restrict(perms.get(company.role_id)!, (m) => company.modules.includes(m)) }
  // Group view shows several companies at once, so it grants only what the account may do in all of them, and never edits.
  const all = [...perms.values()], [first = {}] = all, on = new Set(companies.flatMap((c) => c.modules))
  const permissions = restrict(first, (m, a) => on.has(m) && all.every((p) => can(p, m, a)) && (['view', 'export', 'approve'].includes(a) || (m === 'settings' && base.groupAdmin)))
  return { ...base, company: null, role: u.role, role_id: u.role_id, permissions }
}

/** The same account, opened in one specific company. Used when a decision made in group view lands in a company. */
export async function inCompany(user: SessionUser, companyId: number): Promise<SessionUser> {
  const company = user.companies.find((c) => c.id === companyId)
  if (!company) throw forbidden('You do not have access to this company.')
  return asSystem(() => openScope(user, user.companies, company))
}
export const tenantOf = (u: SessionUser): Tenant => ({ company: u.company?.id ?? null, companies: u.company ? [u.company.id] : u.companies.map((c) => c.id), group: u.groupAdmin, user: u.id })

/** `strict` rejects a company the account may not open; otherwise the account's own default is used. */
async function sessionUser(req: Request, strict = true): Promise<SessionUser | null> {
  const token = readCookie(req)
  if (!token) return null
  const [u] = await db.query(`SELECT u.id, u.name, u.email, u.role_id, u.company_id, u.employee_id, r.name AS role, r.scope FROM sessions s JOIN users u ON u.id = s.user_id JOIN roles r ON r.id = u.role_id WHERE s.token_hash = $1 AND s.expires_at > now() AND u.status = 'Active'`, [sha(token)])
  if (!u) return null
  const companies = await companiesOf(u as any), want = String(req.headers['x-company'] ?? req.query.company ?? '')
  const home = u.scope === 'Group' ? null : companies.find((c) => c.id === u.company_id) ?? companies[0] ?? null
  if (!want) return openScope(u, companies, home)
  // Group view needs something to compare: a group role, or access to more than one company.
  if (want === 'group' && (u.scope === 'Group' || companies.length > 1)) return openScope(u, companies, null)
  const company = companies.find((c) => String(c.id) === want)
  if (company) return openScope(u, companies, company)
  if (strict) throw new HttpError(403, 'You do not have access to this company.')
  return openScope(u, companies, home)
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const user = await asSystem(() => sessionUser(req))
  if (!user) throw new HttpError(401, 'Please sign in to continue.')
  if (!user.companies.length && user.scope !== 'Group') throw forbidden('Your account is not linked to an active company.')
  req.user = user
  runAs(tenantOf(user), next)
}
/** File uploads arrive on stream events that lose the request context; this restores it. */
export const keepScope = (req: Request, _res: Response, next: NextFunction) => runAs(tenantOf(req.user), next)
/** For books and settings that belong to one company. */
export function requireCompany(req: Request, _res: Response, next: NextFunction) {
  if (!req.user.company) throw new HttpError(409, 'Choose a company first. This screen shows one company at a time.')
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
// Sign-in happens before any company is known.
authRouter.use((_req, _res, next) => asSystem(next))
const limiter = rateLimit(20, 10 * 60_000)
/** Role switching in demo mode checks no password, so it has its own looser limit. */
const demoLimiter = rateLimit(100, 10 * 60_000)

authRouter.get('/me', async (req, res) => { const user = await sessionUser(req, false), [group] = await db.query('SELECT name, tagline FROM groups ORDER BY id LIMIT 1'); res.json({ user, demo: env.demo, group }) })

authRouter.post('/login', limiter, async (req, res) => {
  const { email, password, remember } = z.object({ email: z.string().trim().min(1, 'Enter your email'), password: z.string().min(1, 'Enter your password'), remember: z.boolean().optional() }).parse(req.body)
  const [u] = await db.query('SELECT id, name, company_id, password_hash, status FROM users WHERE lower(email) = lower($1)', [email])
  // Always verify something so response time does not reveal whether the account exists.
  const ok = await verifyPassword(password, u?.password_hash ?? (await DUMMY))
  if (!u || !ok || u.status !== 'Active') {
    await audit(db, { user: null, action: 'login_failed', resource: 'users', summary: `Failed sign-in for ${email.slice(0, 80)}`, ip: req.ip })
    throw new HttpError(401, 'The email or password is incorrect.')
  }
  await startSession(req, res, u.id, !!remember)
  await audit(db, { user: u as any, action: 'login', resource: 'users', recordId: u.id, summary: `${u.name} signed in`, ip: req.ip, company: u.company_id })
  res.json({ ok: true })
})

// Demonstration only: sign in as a sample role without a password.
authRouter.get('/demo-roles', async (_req, res) => {
  if (!env.demo) return void res.json([])
  res.json(await db.query(`SELECT u.id, r.name AS role, r.scope, r.description, u.name, c.short_name AS company FROM users u JOIN roles r ON r.id = u.role_id LEFT JOIN companies c ON c.id = u.company_id WHERE u.email LIKE '%@demo.%.example' AND u.status = 'Active' ORDER BY u.company_id NULLS FIRST, r.id, u.id`))
})
authRouter.post('/demo-login', demoLimiter, async (req, res) => {
  if (!env.demo) throw forbidden('Demo sign-in is disabled.')
  const { role, user } = z.object({ role: z.string().optional(), user: z.number().int().optional() }).parse(req.body)
  const [u] = await db.query(`SELECT u.id, u.name, u.company_id FROM users u JOIN roles r ON r.id = u.role_id WHERE (u.id = $2 OR ($2::int IS NULL AND r.name = $1)) AND u.email LIKE '%@demo.%.example' AND u.status = 'Active' ORDER BY u.id LIMIT 1`, [role ?? '', user ?? null])
  if (!u) throw bad('That demo account is not available.')
  await startSession(req, res, u.id, false)
  await audit(db, { user: u as any, action: 'login', resource: 'users', recordId: u.id, summary: `${u.name} signed in (demo)`, ip: req.ip, company: u.company_id })
  res.json({ ok: true })
})

authRouter.post('/logout', async (req, res) => {
  const token = readCookie(req)
  if (token) await db.query('DELETE FROM sessions WHERE token_hash = $1', [sha(token)])
  res.clearCookie(COOKIE, { path: BASE }).json({ ok: true })
})

authRouter.post('/forgot', limiter, async (req, res) => {
  const { email } = z.object({ email: z.email('Enter a valid email') }).parse(req.body)
  const [u] = await db.query(`SELECT id, name, email, company_id FROM users WHERE lower(email) = lower($1) AND status = 'Active'`, [email])
  if (u) {
    const token = randomBytes(32).toString('base64url')
    await db.query('INSERT INTO password_resets (token_hash, user_id, expires_at) VALUES ($1,$2,$3)', [sha(token), u.id, new Date(Date.now() + 36e5).toISOString()])
    await audit(db, { user: u as any, action: 'password_reset_requested', resource: 'users', recordId: u.id, summary: `Password reset requested for ${u.name}`, ip: req.ip, company: u.company_id })
    // No mail server is connected. The link goes to the server console, never to the browser or a shared log table.
    await db.query(`INSERT INTO email_outbox (company_id, recipient, subject, body, template, status) VALUES ($2,$1,'Reset your password','A reset link was generated. For security it is not stored here.','password_reset','Queued (demo)')`, [u.email, u.company_id])
    console.log(`[password reset] ${u.email}: /erp/business/reset-password?token=${token}`)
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
authRouter.post('/change-password', requireAuth, limiter, (_req, _res, next) => asSystem(next), async (req, res) => {
  const { current, password } = z.object({ current: z.string().min(1, 'Enter your current password'), password: passwordRule }).parse(req.body)
  const [u] = await db.query('SELECT password_hash FROM users WHERE id = $1', [req.user.id])
  if (!(await verifyPassword(current, u.password_hash))) throw bad('Your current password is incorrect.', { current: 'Incorrect password' })
  await db.query('UPDATE users SET password_hash = $2 WHERE id = $1', [req.user.id, await hashPassword(password)])
  await db.query('DELETE FROM sessions WHERE user_id = $1 AND token_hash <> $2', [req.user.id, sha(readCookie(req)!)])
  await audit(db, { user: req.user, action: 'password_changed', resource: 'users', recordId: req.user.id, summary: `${req.user.name} changed their password`, ip: req.ip, company: req.user.company?.id ?? null })
  res.json({ ok: true })
})
