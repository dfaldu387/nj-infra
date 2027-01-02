import { Router } from 'express'
import { z } from 'zod'
import { ACTIONS, GROUP_ADMINS, MODULES, can, objectSchema, resources, settingsForms } from '@shared'
import { loadPermissions, requireAuth, requireCompany, requirePermission } from '../auth/auth'
import { db } from '../db/client'
import { asSystem } from '../db/tenant'
import { bad, forbidden, notFound } from '../lib/http'
import { audit, getSetting } from './audit'

export const systemRouter = Router()
systemRouter.use(requireAuth)
const r = systemRouter

// ───────────── Notifications
const SCOPE = `(n.user_id = $1 OR n.role_id = $2 OR (n.user_id IS NULL AND n.role_id IS NULL AND (n.module IS NULL OR n.module = ANY($3::text[]))))`
const scope = (u: Express.Request['user' & keyof Express.Request] | any) => [u.id, u.role_id, Object.keys(u.permissions)]
r.get('/notifications', async (req, res) => {
  const kind = String(req.query.kind ?? '')
  const rows = await db.query(`SELECT n.*, EXISTS (SELECT 1 FROM notification_reads x WHERE x.notification_id=n.id AND x.user_id=$1) AS read FROM notifications n WHERE ${SCOPE} AND ($4='' OR n.kind=$4) ORDER BY n.created_at DESC, n.id DESC LIMIT 100`, [...scope(req.user), kind])
  const [{ unread }] = await db.query(`SELECT count(*)::int AS unread FROM notifications n WHERE ${SCOPE} AND NOT EXISTS (SELECT 1 FROM notification_reads x WHERE x.notification_id=n.id AND x.user_id=$1)`, scope(req.user))
  res.json({ rows, unread })
})
r.post('/notifications/read', async (req, res) => {
  const { ids } = z.object({ ids: z.array(z.number().int()).max(500).optional() }).parse(req.body)
  await db.query(`INSERT INTO notification_reads (notification_id, user_id) SELECT n.id, $1 FROM notifications n WHERE ${SCOPE} AND ($4::int[] IS NULL OR n.id = ANY($4::int[])) ON CONFLICT DO NOTHING`, [...scope(req.user), ids ?? null])
  res.json({ ok: true })
})

// ───────────── Permission matrix
r.get('/permissions', async (req, res) => {
  if (!can(req.user.permissions, 'settings', 'view')) throw forbidden()
  const roles = await db.query('SELECT id, name, scope, description, is_system, (SELECT count(*)::int FROM users u WHERE u.role_id = roles.id) AS users FROM roles ORDER BY id')
  res.json(await Promise.all(roles.map(async (x) => ({ ...x, permissions: await loadPermissions(db, x.id) }))))
})
r.put('/permissions/:roleId', requirePermission('settings', 'edit'), async (req, res) => {
  if (!req.user.groupAdmin) throw forbidden('Permissions are shared by all companies. Only group administration can change them.')
  const roleId = Number(req.params.roleId) || 0
  const perms = z.partialRecord(z.enum(MODULES), z.array(z.enum(ACTIONS))).parse(req.body)
  const [role] = await db.query('SELECT name FROM roles WHERE id = $1', [roleId])
  if (!role) throw notFound()
  if (GROUP_ADMINS.includes(role.name)) throw bad(`${role.name} always keeps full access.`)
  if (roleId === req.user.role_id) throw bad('You cannot change the permissions of your own role.')
  await db.tx(async (q) => {
    await q.query('DELETE FROM role_permissions WHERE role_id = $1', [roleId])
    for (const [m, actions] of Object.entries(perms)) for (const a of new Set(actions)) await q.query('INSERT INTO role_permissions (role_id, module, action) VALUES ($1,$2,$3)', [roleId, m, a])
    await audit(q, { user: req.user, action: 'update', resource: 'roles', recordId: roleId, summary: `Changed permissions for ${role.name}`, ip: req.ip })
  })
  res.json({ ok: true })
})

// ───────────── Settings forms
r.get('/settings/:key', requireCompany, async (req, res) => {
  const form = Object.hasOwn(settingsForms, String(req.params.key)) ? settingsForms[String(req.params.key)] : undefined
  if (!form) throw notFound()
  if (!can(req.user.permissions, form.module, 'view') && !can(req.user.permissions, 'settings', 'view')) throw forbidden()
  res.json(await getSetting(db, String(req.params.key)))
})
r.put('/settings/:key', requireCompany, async (req, res) => {
  const key = String(req.params.key), form = Object.hasOwn(settingsForms, key) ? settingsForms[key] : undefined
  if (!form) throw notFound()
  if (!can(req.user.permissions, form.module, 'edit') && !can(req.user.permissions, 'settings', 'edit')) throw forbidden()
  const value = objectSchema(form.fields).parse(req.body) as Record<string, any>
  for (const k of ['linkedin', 'instagram', 'facebook', 'youtube']) if (value[k] && !/^https:\/\//.test(value[k])) throw bad('Some fields need attention.', { [k]: 'Enter a full https:// link' })
  await db.query('INSERT INTO settings (key, value) VALUES ($1,$2) ON CONFLICT (company_id, key) DO UPDATE SET value = excluded.value, updated_at = now()', [key, JSON.stringify(value)])
  if (key === 'company') await asSystem(() => db.query('UPDATE companies SET name = $2, gstin = $3, pan = $4, cin = $5, address = $6, city = $7, state = $8, updated_at = now() WHERE id = $1', [req.user.company!.id, value.name, value.gstin ?? null, value.pan ?? null, value.cin ?? null, value.address ?? null, value.city ?? null, value.state ?? null]))
  await audit(db, { user: req.user, action: 'update', resource: 'settings', summary: `Updated ${form.title}`, ip: req.ip })
  res.json({ ok: true })
})

// ───────────── Audit & backup
r.get('/audit', requirePermission('settings'), async (req, res) => {
  const { q = '', action = '', page = '1' } = req.query as Record<string, string>
  const where = `WHERE ($1 = '' OR summary ILIKE '%'||$1||'%' OR user_name ILIKE '%'||$1||'%' OR resource ILIKE '%'||$1||'%') AND ($2 = '' OR action = $2)`
  const rows = await db.query(`SELECT a.*, (SELECT short_name FROM companies c WHERE c.id = a.company_id) AS company FROM audit_logs a ${where} ORDER BY id DESC LIMIT 25 OFFSET ${(Math.max(1, Number(page) || 1) - 1) * 25}`, [q.slice(0, 80), action])
  res.json({ rows, total: (await db.query(`SELECT count(*)::int AS n FROM audit_logs ${where}`, [q.slice(0, 80), action]))[0].n })
})
r.get('/backup', requirePermission('settings', 'export'), async (req, res) => {
  if (!req.user.groupAdmin) throw forbidden('Only group administration can export full data.')
  const data: Record<string, unknown> = {}
  for (const x of resources) {
    const rows = await db.query(`SELECT * FROM ${x.key} ORDER BY id`)
    data[x.key] = x.key === 'users' ? rows.map(({ password_hash: _p, ...u }) => u) : rows
    if (x.lines) data[x.lines.table] = await db.query(`SELECT * FROM ${x.lines.table} ORDER BY parent_id, position`)
  }
  for (const t of ['voucher_lines', 'bill_refs', 'role_permissions', 'approvals', 'approval_actions', 'settings', 'document_versions', 'companies', 'company_modules', 'user_access']) data[t] = await db.query(`SELECT * FROM ${t}`)
  await audit(db, { user: req.user, action: 'export', resource: 'backup', summary: 'Downloaded a full data export', ip: req.ip })
  res.attachment(`${req.user.company?.code.toLowerCase() ?? 'group'}-backup-${new Date().toISOString().slice(0, 10)}.json`).json({ exportedAt: new Date().toISOString(), tables: data })
})
r.get('/system-info', requirePermission('settings'), async (_req, res) => {
  const [size] = await db.query('SELECT pg_database_size(current_database()) AS bytes')
  res.json({ engine: db.kind, bytes: size.bytes, tables: resources.length, auditEntries: (await db.query('SELECT count(*)::int AS n FROM audit_logs'))[0].n, lastBackup: (await db.query(`SELECT max(created_at) AS d FROM audit_logs WHERE resource='backup'`))[0].d })
})
