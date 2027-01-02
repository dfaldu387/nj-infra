import type { Resource } from '@shared'
import { GROUP_ADMINS, resourceMap } from '@shared'
import type { SessionUser } from '../auth/auth'
import type { Queryable, Row } from '../db/client'
import { addDays, bad, forbidden, notFound, today } from '../lib/http'
import { afterUpdate } from '../records/hooks'
import { getRecord } from '../records/service'
import { audit, getSetting, notify } from '../system/audit'

interface Level { role_id: number; role: string; sla: number }

export async function levelsFor(q: Queryable, type: string, amount: number): Promise<Level[]> {
  const rows = await q.query(`SELECT a.role_id, r.name AS role, coalesce(a.sla_days, 2)::int AS sla FROM approval_rules a JOIN roles r ON r.id = a.role_id WHERE a.type = $1 AND a.status = 'Active' AND (a.level = 1 OR coalesce(a.min_amount,0) <= $2) ORDER BY a.level, a.id`, [type, amount])
  return rows as Level[]
}

export async function submitForApproval(q: Queryable, res: Resource, id: number, user: SessionUser, ip?: string) {
  const ap = res.approval
  if (!ap) throw bad('This record type does not use approvals.')
  const row = await getRecord(q, res, user, id)
  const order = res.fields.find((f) => f.type === 'status')!.options!
  if (row.status !== ap.rejected && order.indexOf(row.status) >= order.indexOf(ap.pending)) throw bad(`This record is already ${row.status.toLowerCase()}.`)
  const amount = ap.amount ? Number(row[ap.amount] ?? 0) : 0
  const levels = await levelsFor(q, ap.type, amount)
  if (!levels.length) throw bad(`No approval workflow is configured for ${ap.type}. Add one in Approval Settings.`)
  const title = row[res.title] ?? res.singular
  const [a] = await q.query('INSERT INTO approvals (type, resource, record_id, reference, title, amount, requested_by, requested_by_name, levels, due_on) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id', [ap.type, res.key, id, row.code ?? null, title, ap.amount ? amount : null, user.id, user.name, JSON.stringify(levels), addDays(today(), levels[0].sla)])
  await q.query(`UPDATE ${res.key} SET status = $2, updated_at = now() WHERE id = $1`, [id, ap.pending])
  await q.query(`INSERT INTO approval_actions (approval_id, level, action, actor_id, actor_name) VALUES ($1, 0, 'Submitted', $2, $3)`, [a.id, user.id, user.name])
  await alertApprover(q, a.id, ap.type, title, levels[0])
  await audit(q, { user, action: 'submit', resource: res.key, recordId: id, summary: `Submitted ${row.code ?? title} for approval`, ip })
  return { id: a.id, approver: levels[0].role }
}

async function alertApprover(q: Queryable, id: number, type: string, title: string, level: Level) {
  const s = await getSetting(q, 'notifications')
  if (s.approvals === false) return
  await notify(q, { kind: 'approval', title: `${type} needs your approval`, body: title, link: `/erp/business/approvals/pending?id=${id}`, tone: 'warning', roleId: level.role_id })
  if (s.email_enabled) await q.query(`INSERT INTO email_outbox (recipient, subject, body, template, status) SELECT email, $2, $3, 'approval_request', 'Queued (demo)' FROM users u WHERE status = 'Active' AND ((role_id = $1 AND company_id = app_company()) OR EXISTS (SELECT 1 FROM user_access a WHERE a.user_id = u.id AND a.company_id = app_company() AND a.role_id = $1))`, [level.role_id, `Approval needed: ${type}`, title])
}

export const mayDecide = (a: Row, user: SessionUser) => a.status === 'Pending' && (GROUP_ADMINS.includes(user.role) || (a.levels[a.level - 1]?.role_id === (user.companies.find((c) => c.id === a.company_id)?.role_id ?? user.role_id) && a.requested_by !== user.id))

export async function decide(q: Queryable, id: number, action: 'Approved' | 'Rejected', comment: string | null, user: SessionUser, ip?: string) {
  const [a] = await q.query('SELECT * FROM approvals WHERE id = $1 FOR UPDATE', [id])
  if (!a) throw notFound()
  if (a.status !== 'Pending') throw bad(`This request was already ${a.status.toLowerCase()}.`)
  if (!mayDecide(a, user)) throw forbidden(a.requested_by === user.id ? 'You cannot approve your own request.' : `This level is assigned to ${a.levels[a.level - 1]?.role}.`)
  if (action === 'Rejected' && !comment) throw bad('Some fields need attention.', { comment: 'Explain why this is being rejected' })
  await q.query('INSERT INTO approval_actions (approval_id, level, action, comment, actor_id, actor_name) VALUES ($1,$2,$3,$4,$5,$6)', [id, a.level, action, comment, user.id, user.name])
  const res = resourceMap[a.resource], final = action === 'Rejected' || a.level >= a.levels.length
  if (final) {
    const next = action === 'Approved' ? res.approval!.approved : res.approval!.rejected
    await q.query('UPDATE approvals SET status = $2, decided_at = now() WHERE id = $1', [id, action])
    const [prev] = await q.query(`SELECT * FROM ${a.resource} WHERE id = $1`, [a.record_id])
    if (prev) {
      const [row] = await q.query(`UPDATE ${a.resource} SET status = $2, updated_at = now() WHERE id = $1 RETURNING *`, [a.record_id, next])
      await afterUpdate(q, res, prev, row, user, ip)
    }
    if (a.requested_by) await notify(q, { kind: 'approval', title: `${a.type} ${action.toLowerCase()}: ${a.reference ?? a.title}`, body: comment ?? undefined, link: `/erp/business/approvals/history?id=${id}`, tone: action === 'Approved' ? 'good' : 'critical', userId: a.requested_by })
  } else {
    await q.query('UPDATE approvals SET level = level + 1, due_on = $2 WHERE id = $1', [id, addDays(today(), a.levels[a.level].sla)])
    await alertApprover(q, id, a.type, a.title, a.levels[a.level])
  }
  await audit(q, { user, action: action === 'Approved' ? 'approve' : 'reject', resource: a.resource, recordId: a.record_id, summary: `${action} ${a.type.toLowerCase()} ${a.reference ?? a.title} (level ${a.level} of ${a.levels.length})`, ip })
  return { final }
}
