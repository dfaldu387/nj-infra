import { GROUP_ADMINS, can, fieldOf, isCompanyOwned, resourceGrant, resourceMap, statusField, storedFields, type Action, type Resource } from '@shared'
import type { SessionUser } from '../auth/auth'
import { bad, forbidden, notFound } from '../lib/http'

export function getResource(key: string): Resource {
  const res = Object.hasOwn(resourceMap, key) ? resourceMap[key] : undefined
  if (!res) throw notFound('Unknown record type.')
  return res
}

const SENIOR = [...GROUP_ADMINS, 'Company Admin', 'Company Director']
const JUNIOR = ['Site Engineer', 'Store Manager', 'Employee']

export class Where {
  parts: string[] = []
  params: unknown[] = []
  add(sql: (p: string) => string, value: unknown) { this.params.push(value); this.parts.push(sql(`$${this.params.length}`)) }
  get sql() { return this.parts.length ? 'WHERE ' + this.parts.join(' AND ') : '' }
}

/** Adds the row-level limits that the user's role carries for this resource. */
export function applyAccess(w: Where, res: Resource, user: SessionUser, action: Action) {
  const grant = resourceGrant(user.permissions, res.key, action)
  if (!grant) throw forbidden()
  if (Array.isArray(grant)) {
    const ors = grant.map((f) => '(' + Object.entries(f).map(([k, v]) => { w.params.push(v); return `t.${k} = $${w.params.length}` }).join(' AND ') + ')')
    w.parts.push('(' + ors.join(' OR ') + ')')
  }
  if (res.key === 'documents') {
    if (!SENIOR.includes(user.role)) w.parts.push(`t.access <> 'Confidential'`)
    if (JUNIOR.includes(user.role)) w.parts.push(`t.access <> 'Managers'`)
  }
}

/** Fields the user may see; salary and bank columns need a specific module. */
export const visibleFields = (res: Resource, user: SessionUser) =>
  storedFields(res).filter((f) => !f.sensitive || f.sensitive.some((m) => can(user.permissions, m, 'view')))

export function selectSql(res: Resource, user: SessionUser) {
  const cols = ['t.id', 't.created_at', 't.updated_at'], joins: string[] = []
  // Group view mixes companies in one list, so every row says whose it is.
  if (!user.company && res.key !== 'roles') { cols.push('t.company_id', 'co.short_name AS company_id__label'); joins.push('LEFT JOIN companies co ON co.id = t.company_id') }
  visibleFields(res, user).forEach((f, i) => {
    cols.push(`t.${f.key}`)
    if (f.type !== 'ref') return
    const target = resourceMap[f.ref!]
    joins.push(`LEFT JOIN ${f.ref} j${i} ON j${i}.id = t.${f.key}`)
    cols.push(`${labelSql(target, `j${i}`)} AS ${f.key}__label`)
  })
  return { cols: cols.join(', '), joins: joins.join(' ') }
}
/** Documents such as bills are best recognised by number, people and firms by name. */
const NUMBERED = new Set(['purchase_bills'])
export const labelSql = (res: Resource, alias: string) => (NUMBERED.has(res.key) ? `${alias}.code || ' · ' || coalesce(${alias}.${res.title}, '')` : `${alias}.${res.title}`)

export function applyFilters(w: Where, res: Resource, q: Record<string, unknown>, user: SessionUser, skipStatus = false) {
  const visible = new Set(visibleFields(res, user).map((f) => f.key))
  for (const [k, raw] of Object.entries(q)) {
    if (!k.startsWith('f_') || typeof raw !== 'string' || raw === '') continue
    const key = k.slice(2), f = fieldOf(res, key)
    if (!f || !visible.has(key)) throw bad(`Unknown filter: ${key}`)
    if (skipStatus && f.type === 'status') continue
    w.add((p) => `t.${key}::text = ANY(${p}::text[])`, raw.split('|'))
  }
  if (isCompanyOwned(res.key) && Number(q.company_id)) w.add((p) => `t.company_id = ${p}`, Number(q.company_id))
  const iso = /^\d{4}-\d{2}-\d{2}$/
  if (res.dateField && typeof q.from === 'string' && iso.test(q.from)) w.add((p) => `t.${res.dateField} >= ${p}::date`, q.from)
  if (res.dateField && typeof q.to === 'string' && iso.test(q.to)) w.add((p) => `t.${res.dateField} <= ${p}::date`, q.to)
  const term = typeof q.q === 'string' ? q.q.trim().slice(0, 100) : ''
  if (term) {
    w.params.push(`%${term.replace(/[\\%_]/g, '\\$&')}%`)
    const p = `$${w.params.length}`
    const ors = storedFields(res).flatMap((f, i) => {
      if (!visible.has(f.key)) return []
      if (['text', 'code', 'textarea', 'email', 'phone', 'select', 'status'].includes(f.type)) return [`t.${f.key} ILIKE ${p}`]
      if (f.type === 'ref') return [`EXISTS (SELECT 1 FROM ${f.ref} s${i} WHERE s${i}.id = t.${f.key} AND (${labelSql(resourceMap[f.ref!], `s${i}`)}) ILIKE ${p})`]
      return []
    })
    w.parts.push(`(${ors.join(' OR ')})`)
  }
}

export function orderSql(res: Resource, sort: unknown, dir: unknown, user: SessionUser) {
  const key = typeof sort === 'string' && visibleFields(res, user).some((f) => f.key === sort) ? sort : undefined
  const [k, d] = key ? [key, dir === 'desc' ? 'DESC' : 'ASC'] : res.sort ? [res.sort[0], res.sort[1].toUpperCase()] : ['id', 'DESC']
  const f = fieldOf(res, k)
  return `ORDER BY ${f?.type === 'ref' ? `${k}__label` : `t.${k}`} ${d} NULLS LAST, t.id DESC`
}
export { statusField }
