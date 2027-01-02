import type { Queryable } from '../db/client'

interface Entry { user: { id: number; name: string } | null; action: string; resource: string; recordId?: number; summary: string; changes?: unknown; ip?: string; /** Only needed outside a company context. */ company?: number | null }
export const audit = (q: Queryable, e: Entry) =>
  q.query('INSERT INTO audit_logs (user_id, user_name, action, resource, record_id, summary, changes, ip, company_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,coalesce($9::int, app_company()))', [e.user?.id ?? null, e.user?.name ?? 'System', e.action, e.resource, e.recordId ?? null, e.summary, e.changes ? JSON.stringify(e.changes) : null, e.ip ?? null, e.company ?? null])

interface Note { kind: string; title: string; body?: string; link?: string; tone?: 'info' | 'good' | 'warning' | 'critical'; module?: string; roleId?: number; userId?: number }
/** Targets a user, a role, or everyone who can view `module`. */
export const notify = (q: Queryable, n: Note) =>
  q.query('INSERT INTO notifications (kind, title, body, link, tone, module, role_id, user_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)', [n.kind, n.title, n.body ?? null, n.link ?? null, n.tone ?? 'info', n.module ?? null, n.roleId ?? null, n.userId ?? null])

export async function getSetting<T = Record<string, any>>(q: Queryable, key: string): Promise<T> {
  const [r] = await q.query('SELECT value FROM settings WHERE key = $1 AND company_id = app_company()', [key])
  return (r?.value ?? {}) as T
}
