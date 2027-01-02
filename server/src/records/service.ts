import { GROUP_RESOURCES, computeLine, computeRecord, can, fieldOf, objectSchema, resourceGrant, statusField, storedFields, writableFields, type Action, type Resource } from '@shared'
import { z } from 'zod'
import { hashPassword, type SessionUser } from '../auth/auth'
import type { Queryable, Row } from '../db/client'
import { nextCode } from '../lib/codes'
import { HttpError, bad, forbidden, notFound } from '../lib/http'
import { audit } from '../system/audit'
import { afterCreate, afterUpdate, beforeDelete } from './hooks'
import { Where, applyAccess, applyFilters, getResource, labelSql, orderSql, selectSql, visibleFields } from './query'

export async function listRecords(q: Queryable, res: Resource, user: SessionUser, query: Record<string, unknown>, action: Action = 'view') {
  const limit = Math.min(Math.max(Number(query.size) || 15, 1), 5000), page = Math.max(Number(query.page) || 1, 1)
  const { cols, joins } = selectSql(res, user)
  const w = new Where(); applyAccess(w, res, user, action); applyFilters(w, res, query, user)
  const sumCols = visibleFields(res, user).filter((f) => f.type === 'money' && f.col && !/rate|cost$|wage|salary/.test(f.key))
  const rows = await q.query(`SELECT ${cols} FROM ${res.key} t ${joins} ${w.sql} ${orderSql(res, query.sort, query.dir, user)} LIMIT ${limit} OFFSET ${(page - 1) * limit}`, w.params)
  const [agg] = await q.query(`SELECT count(*)::int AS total${sumCols.map((f) => `, coalesce(sum(t.${f.key}),0) AS ${f.key}`).join('')} FROM ${res.key} t ${w.sql}`, w.params)
  const { total, ...sums } = agg
  let statusCounts: Record<string, number> = {}
  if (statusField(res)) {
    const s = new Where(); applyAccess(s, res, user, action); applyFilters(s, res, query, user, true)
    statusCounts = Object.fromEntries((await q.query(`SELECT t.status, count(*)::int AS n FROM ${res.key} t ${s.sql} GROUP BY t.status`, s.params)).map((r) => [r.status, r.n]))
  }
  return { rows, total, sums, statusCounts, page, size: limit }
}

export async function getRecord(q: Queryable, res: Resource, user: SessionUser, id: number, action: Action = 'view'): Promise<Row> {
  const { cols, joins } = selectSql(res, user)
  const w = new Where(); w.add((p) => `t.id = ${p}`, id); applyAccess(w, res, user, action)
  const [row] = await q.query(`SELECT ${cols} FROM ${res.key} t ${joins} ${w.sql}`, w.params)
  if (!row) throw notFound()
  return row
}

export async function getLines(q: Queryable, res: Resource, id: number) {
  return res.lines ? q.query(`SELECT * FROM ${res.lines.table} WHERE parent_id = $1 ORDER BY position`, [id]) : []
}

/** Company records change inside their company; shared roles change only in group administration. */
function assertScope(res: Resource, user: SessionUser) {
  if (res.system) throw forbidden('These records are written by the system.')
  if (res.key === 'roles') { if (!user.groupAdmin) throw forbidden('Roles are shared by all companies. Only group administration can change them.'); return }
  if (!user.company && !GROUP_RESOURCES.has(res.key)) throw new HttpError(409, `Choose a company first. ${res.label} are added and changed inside one company.`)
}

/** Writes must land inside the filters a role is limited to. */
function assertWritable(res: Resource, user: SessionUser, row: Row, action: Action) {
  const grant = resourceGrant(user.permissions, res.key, action)
  if (!grant) throw forbidden()
  if (Array.isArray(grant) && !grant.some((f) => Object.entries(f).every(([k, v]) => String(row[k]) === v))) throw forbidden('Your role cannot save records of this type.')
}

/** Approval-controlled states can only be reached through the approval engine or by an approver. */
function assertStatusChange(res: Resource, user: SessionUser, prev: string | null, next: string | null) {
  const ap = res.approval, f = statusField(res)
  if (!ap || !f || !next || prev === next) return
  const order = f.options!, pending = order.indexOf(ap.pending), approved = order.indexOf(ap.approved)
  if (order.indexOf(next) < pending) { if (prev && order.indexOf(prev) >= pending && !can(user.permissions, res.module, 'approve')) throw bad('This record is locked by the approval workflow.'); return }
  if (next === ap.pending) throw bad('Use “Submit for approval” to start the approval workflow.')
  const wasApproved = !!prev && order.indexOf(prev) >= approved && prev !== ap.rejected
  if (next !== ap.approved && next !== ap.rejected) { if (!wasApproved) throw bad(`Only an approved ${res.singular.toLowerCase()} can be marked “${next}”.`); return }
  throw bad(`“${next}” is set by the approval workflow. Submit the record for approval.`)
}

/** Group roles are given only in group view by group administration, company roles only inside a company. */
export async function assertUserRules(q: Queryable, user: SessionUser, data: Row, prev?: Row) {
  const ids = [data.role_id, prev?.role_id].filter(Boolean)
  const group = (await q.query(`SELECT 1 FROM roles WHERE scope = 'Group' AND id = ANY($1::int[])`, [ids])).length > 0
  if (group && !user.groupAdmin) throw forbidden('Only group administration can manage group accounts.')
  if (group && user.company) throw bad('Group roles reach every company. Switch to Group View to manage them.', { role_id: 'Choose a company role here' })
  if (!user.company && data.role_id && (await q.query(`SELECT 1 FROM roles WHERE scope <> 'Group' AND id = $1`, [data.role_id])).length) throw bad('Some fields need attention.', { role_id: 'This is a company role. Open the company first, then add the user there' })
}

async function toColumns(res: Resource, data: Row) {
  const out: Row = {}
  for (const f of storedFields(res)) if (data[f.key] !== undefined) out[f.key] = data[f.key]
  if (res.key === 'users' && data.password) out.password_hash = await hashPassword(data.password)
  return out
}

export async function saveLines(q: Queryable, res: Resource, id: number, input: unknown): Promise<Row> {
  const cfg = res.lines!
  const lines = z.array(objectSchema(cfg.fields)).max(1000).parse(input).map((l) => computeLine(l as Row))
  await q.query(`DELETE FROM ${cfg.table} WHERE parent_id = $1`, [id])
  const keys = cfg.fields.map((f) => f.key)
  for (const [i, line] of lines.entries())
    await q.query(`INSERT INTO ${cfg.table} (parent_id, position, ${keys.join(', ')}) VALUES ($1,$2,${keys.map((_, k) => `$${k + 3}`).join(',')})`, [id, i + 1, ...keys.map((k) => line[k] ?? null)])
  const net = lines.reduce((a, l) => a + (l.amount ?? 0), 0), gross = lines.reduce((a, l) => a + (l.total ?? 0), 0)
  const t = cfg.totals ?? {}, out: Row = {}
  if (t.net) out[t.net] = Math.round(net * 100) / 100
  if (t.tax) out[t.tax] = Math.round((gross - net) * 100) / 100
  if (t.gross) out[t.gross] = Math.round(gross * 100) / 100
  return out
}

const same = (a: unknown, b: unknown) => (a ?? null) === (b ?? null) || (a != null && b != null && String(a) === String(b))

export async function createRecord(q: Queryable, res: Resource, user: SessionUser, body: Row, ip?: string) {
  assertScope(res, user)
  const data = objectSchema(res.fields).parse(body) as Row
  const stat = statusField(res)
  if (stat?.readOnly) data[stat.key] = stat.default
  assertWritable(res, user, data, 'create')
  assertStatusChange(res, user, null, data.status ?? null)
  if (res.key === 'users') { if (!data.password) throw bad('Some fields need attention.', { password: 'Set an initial password' }); await assertUserRules(q, user, data) }
  Object.assign(data, computeRecord(res.key, data))
  if (res.prefix) data.code = await nextCode(q, res.key, res.prefix)
  const cols = await toColumns(res, data), keys = Object.keys(cols)
  const [{ id }] = await q.query<{ id: number }>(`INSERT INTO ${res.key} (${keys.join(', ')}, created_by) VALUES (${keys.map((_, i) => `$${i + 1}`).join(',')}, $${keys.length + 1}) RETURNING id`, [...keys.map((k) => cols[k]), user.id])
  if (res.lines && Array.isArray(body.lines)) await applyTotals(q, res, id, await saveLines(q, res, id, body.lines))
  const row = (await q.query(`SELECT * FROM ${res.key} WHERE id = $1`, [id]))[0]
  await afterCreate(q, res, row, user, ip)
  await audit(q, { user, action: 'create', resource: res.key, recordId: id, summary: `Created ${res.singular.toLowerCase()} ${row.code ?? row[res.title] ?? ''}`.trim(), ip })
  return id
}

async function applyTotals(q: Queryable, res: Resource, id: number, totals: Row) {
  const [cur] = await q.query(`SELECT * FROM ${res.key} WHERE id = $1`, [id])
  const next = { ...totals, ...computeRecord(res.key, { ...cur, ...totals }) }, keys = Object.keys(next)
  if (keys.length) await q.query(`UPDATE ${res.key} SET ${keys.map((k, i) => `${k} = $${i + 2}`).join(', ')}, updated_at = now() WHERE id = $1`, [id, ...keys.map((k) => next[k])])
}

export async function updateRecord(q: Queryable, res: Resource, user: SessionUser, id: number, body: Row, ip?: string) {
  assertScope(res, user)
  const prev = await getRecord(q, res, user, id, 'edit')
  const editable = writableFields(res.fields).filter((f) => f.key in body && (!f.sensitive || f.sensitive.some((m) => can(user.permissions, m, 'view'))))
  const data = objectSchema(editable).parse(body) as Row
  if (data.password === null) delete data.password
  assertWritable(res, user, { ...prev, ...data }, 'edit')
  assertStatusChange(res, user, prev.status, data.status ?? null)
  const ap = res.approval
  const changed = Object.keys(data).filter((k) => k === 'password' || !same(prev[k], data[k]))
  const locked = ap && [ap.pending, ap.approved].includes(prev.status) && !can(user.permissions, res.module, 'approve')
  if (locked && (changed.some((k) => k !== 'status') || body.lines)) throw bad(`This record is ${prev.status.toLowerCase()} and can no longer be edited.`)
  if (ap && prev.status === ap.pending && (changed.length || body.lines)) throw bad('This record is waiting for approval. It can be edited after a decision.')
  if (res.key === 'users') await assertUserRules(q, user, data, prev)
  const merged = { ...prev, ...data }
  Object.assign(data, computeRecord(res.key, merged))
  const cols = await toColumns(res, data), keys = Object.keys(cols)
  const done = await q.query(`UPDATE ${res.key} SET ${[...keys.map((k, i) => `${k} = $${i + 2}`), 'updated_at = now()'].join(', ')} WHERE id = $1 RETURNING id`, [id, ...keys.map((k) => cols[k])])
  if (!done.length) throw forbidden('This record belongs to another company.')
  if (res.lines && Array.isArray(body.lines)) { await applyTotals(q, res, id, await saveLines(q, res, id, body.lines)); changed.push('line items') }
  if (res.key === 'users' && (changed.includes('password') || changed.includes('status') || changed.includes('role_id'))) await q.query('DELETE FROM sessions WHERE user_id = $1 AND user_id <> $2', [id, user.id])
  const row = (await q.query(`SELECT * FROM ${res.key} WHERE id = $1`, [id]))[0]
  await afterUpdate(q, res, prev, row, user, ip)
  if (changed.length) {
    const changes = Object.fromEntries(changed.map((k) => [fieldOf(res, k)?.label ?? k, k === 'password' || fieldOf(res, k)?.sensitive ? { from: '•••', to: '•••' } : { from: prev[k] ?? null, to: data[k] ?? null }]))
    await audit(q, { user, action: 'update', resource: res.key, recordId: id, summary: `Updated ${res.singular.toLowerCase()} ${row.code ?? row[res.title] ?? ''}`.trim(), changes, ip })
  }
}

export async function deleteRecord(q: Queryable, res: Resource, user: SessionUser, id: number, ip?: string) {
  assertScope(res, user)
  const prev = await getRecord(q, res, user, id, 'delete')
  if (res.key === 'users') { if (id === user.id) throw bad('You cannot delete your own account.'); await assertUserRules(q, user, {}, prev) }
  if (res.key === 'roles' && prev.is_system) throw bad('Built-in roles cannot be deleted.')
  if (res.approval && prev.status === res.approval.pending) throw bad('This record is waiting for approval and cannot be deleted.')
  await beforeDelete(q, res, id, user, ip)
  if (!(await q.query(`DELETE FROM ${res.key} WHERE id = $1 RETURNING id`, [id])).length) throw forbidden('This record belongs to another company.')
  await audit(q, { user, action: 'delete', resource: res.key, recordId: id, summary: `Deleted ${res.singular.toLowerCase()} ${prev.code ?? prev[res.title] ?? ''}`.trim(), ip })
}

/** Id + label lists for reference pickers. Exposes display names only. */
export async function lookup(q: Queryable, key: string, term: string) {
  const res = getResource(key)
  if (['users', 'email_outbox', 'vouchers', 'payroll', 'job_applications', 'documents'].includes(key)) throw forbidden()
  const label = labelSql(res, 't')
  return q.query(`SELECT t.id, ${label} AS label${res.prefix ? ', t.code' : ''} FROM ${key} t WHERE ($1 = '' OR (${label}) ILIKE '%' || $1 || '%') ORDER BY label LIMIT 500`, [term.slice(0, 80)])
}
