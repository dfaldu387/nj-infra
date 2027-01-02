import { Router } from 'express'
import { z } from 'zod'
import { inCompany, requireAuth, requirePermission, tenantOf } from '../auth/auth'
import { db } from '../db/client'
import { runAs } from '../db/tenant'
import { notFound } from '../lib/http'
import { decide, mayDecide } from './service'

export const approvalsRouter = Router()
approvalsRouter.use(requireAuth, requirePermission('approvals'))

approvalsRouter.get('/', async (req, res) => {
  const { status = '', type = '' } = req.query as Record<string, string>
  // Other roles follow only their own requests; approver roles see the full queue.
  const ownOnly = !req.user.permissions.approvals?.includes('approve')
  const rows = await db.query(`SELECT a.*, co.short_name AS company, (SELECT coalesce(json_agg(x ORDER BY x.id), '[]') FROM approval_actions x WHERE x.approval_id = a.id) AS actions
    FROM approvals a JOIN companies co ON co.id = a.company_id
    WHERE ($1 = '' OR a.status = $1) AND ($2 = '' OR a.type LIKE $2 || '%') AND (NOT $3::boolean OR a.requested_by = $4)
    ORDER BY (a.status = 'Pending') DESC, coalesce(a.decided_at, a.created_at) DESC LIMIT 300`, [status, type, ownOnly, req.user.id])
  const counts = await db.query(`SELECT status, count(*)::int AS n FROM approvals a WHERE ($1 = '' OR type LIKE $1 || '%') AND (NOT $2::boolean OR requested_by = $3) GROUP BY status`, [type, ownOnly, req.user.id])
  res.json({ rows: rows.map((a) => ({ ...a, mine: mayDecide(a, req.user) })), counts: Object.fromEntries(counts.map((c) => [c.status, c.n])) })
})
approvalsRouter.post('/:id/decide', async (req, res) => {
  const { action, comment } = z.object({ action: z.enum(['Approved', 'Rejected']), comment: z.string().trim().max(1000).optional() }).parse(req.body)
  const id = Number(req.params.id) || 0, [a] = await db.query('SELECT company_id FROM approvals WHERE id = $1', [id])
  if (!a) throw notFound()
  // From group view the decision is carried out inside the company that asked for it.
  const user = await inCompany(req.user, a.company_id)
  res.json(await runAs(tenantOf(user), () => db.tx((q) => decide(q, id, action, comment || null, user, req.ip))))
})
