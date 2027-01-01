import { Router } from 'express'
import { z } from 'zod'
import { requireAuth, requirePermission } from '../auth/auth'
import { db } from '../db/client'
import { decide, mayDecide } from './service'

export const approvalsRouter = Router()
approvalsRouter.use(requireAuth, requirePermission('approvals'))

approvalsRouter.get('/', async (req, res) => {
  const { status = '', type = '', project = '' } = req.query as Record<string, string>
  // Site and store roles follow only their own requests; approver roles see the full queue.
  const ownOnly = !req.user.permissions.approvals?.includes('approve')
  const rows = await db.query(`SELECT a.*, p.name AS project_name, (SELECT coalesce(json_agg(x ORDER BY x.id), '[]') FROM approval_actions x WHERE x.approval_id = a.id) AS actions
    FROM approvals a LEFT JOIN projects p ON p.id = a.project_id
    WHERE ($1 = '' OR a.status = $1) AND ($2 = '' OR a.type LIKE $2 || '%') AND ($3 = 0 OR a.project_id = $3) AND (NOT $4::boolean OR a.requested_by = $5)
    ORDER BY (a.status = 'Pending') DESC, coalesce(a.decided_at, a.created_at) DESC LIMIT 300`, [status, type, Number(project) || 0, ownOnly, req.user.id])
  const counts = await db.query(`SELECT status, count(*)::int AS n FROM approvals a WHERE ($1 = '' OR type LIKE $1 || '%') AND (NOT $2::boolean OR requested_by = $3) GROUP BY status`, [type, ownOnly, req.user.id])
  res.json({ rows: rows.map((a) => ({ ...a, mine: mayDecide(a, req.user) })), counts: Object.fromEntries(counts.map((c) => [c.status, c.n])) })
})
approvalsRouter.post('/:id/decide', async (req, res) => {
  const { action, comment } = z.object({ action: z.enum(['Approved', 'Rejected']), comment: z.string().trim().max(1000).optional() }).parse(req.body)
  res.json(await db.tx((q) => decide(q, Number(req.params.id), action, comment || null, req.user, req.ip)))
})
