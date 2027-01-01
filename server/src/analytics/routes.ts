import { Router } from 'express'
import { z } from 'zod'
import { can, navModules, resourceGrant, resourceMap, statusField } from '@shared'
import { requireAuth, requirePermission } from '../auth/auth'
import { db } from '../db/client'
import { forbidden, notFound, today } from '../lib/http'
import { mayDecide } from '../approvals/service'
import { labelSql } from '../records/query'
import { audit } from '../system/audit'
import { aging, balances, costByHead, lowStock, monthly, projectFinance, range, stockOnHand } from './queries'
import { reports } from './reports'

export const analyticsRouter = Router()
analyticsRouter.use(requireAuth)
const r = analyticsRouter
const sum = (rows: any[], k: string) => rows.reduce((a, x) => a + (Number(x[k]) || 0), 0)
const MONEY = ['contract_value', 'budget', 'cost', 'billed', 'billed_gross', 'received'] as const

r.get('/dashboard', requirePermission('dashboard'), async (req, res) => {
  const { from, to, project } = range(req.query), perms = req.user.permissions
  // Each block is included only when the role can open the module behind it.
  const see = (m: string) => can(perms, m, 'view'), fin = see('finance') || see('billing')
  const [projects, months, heads, pos, low, trades, sites, safety, activity, deadlines, approvals, people, recv, pay] = await Promise.all([
    see('projects') ? projectFinance(db, project) : [],
    fin ? monthly(db, from, to, project) : [],
    fin ? costByHead(db, project) : [],
    see('procurement') ? db.query(`SELECT status, count(*)::int AS n, coalesce(sum(total_amount),0) AS value FROM purchase_orders WHERE ($1=0 OR project_id=$1) AND order_date BETWEEN $2 AND $3 GROUP BY status`, [project, from, to]) : [],
    see('inventory') ? lowStock(db) : [],
    see('workforce') ? db.query(`SELECT l.trade, sum(l.present)::int AS n FROM labour_attendance l JOIN sites s ON s.id=l.site_id WHERE l.work_date=(SELECT max(work_date) FROM labour_attendance) AND ($1=0 OR s.project_id=$1) GROUP BY 1 ORDER BY n DESC`, [project]) : [],
    see('sites') ? db.query(`SELECT s.id, s.code, s.name, s.progress, s.status, s.labour_capacity, (SELECT labour_present FROM dprs d WHERE d.site_id=s.id ORDER BY report_date DESC, id DESC LIMIT 1) AS labour, (SELECT count(*)::int FROM site_issues i WHERE i.site_id=s.id AND i.status IN ('Open','In Progress')) AS issues FROM sites s WHERE s.status<>'Closed' AND ($1=0 OR s.project_id=$1) ORDER BY s.progress DESC LIMIT 7`, [project]) : [],
    see('hse') ? db.query(`SELECT to_char(date_trunc('month',i.occurred_on),'YYYY-MM') AS month, i.type, count(*)::int AS n FROM incidents i JOIN sites s ON s.id=i.site_id WHERE i.occurred_on >= (date_trunc('month', current_date) - interval '5 months') AND ($1=0 OR s.project_id=$1) GROUP BY 1,2 ORDER BY 1`, [project]) : [],
    see('sites') ? db.query(`SELECT d.id, d.report_date AS date, d.work_completed AS text, s.name AS site, d.labour_present, d.created_at FROM dprs d JOIN sites s ON s.id=d.site_id WHERE ($1=0 OR d.project_id=$1) ORDER BY d.report_date DESC, d.id DESC LIMIT 6`, [project]) : [],
    see('projects') ? db.query(`SELECT * FROM (SELECT 'Milestone' AS kind, m.name AS title, p.name AS project, m.due_date AS due, '/erp/projects/milestones?id='||m.id AS link FROM milestones m JOIN projects p ON p.id=m.project_id WHERE m.status='Upcoming' AND m.due_date >= current_date AND ($1=0 OR m.project_id=$1) UNION ALL SELECT 'Tender', t.title, t.authority, t.due_date, '/erp/tender/tenders?id='||t.id FROM tenders t WHERE $2 AND t.status IN ('Invited','Under Preparation','Ready to Submit') AND t.due_date >= current_date AND $1=0 UNION ALL SELECT 'Tax filing', f.return_type||' for '||f.period, 'Statutory', f.due_on, '/erp/finance/tax?id='||f.id FROM tax_filings f WHERE $3 AND f.status='Upcoming' AND f.due_on >= current_date AND $1=0) x ORDER BY due LIMIT 7`, [project, see('tender'), see('finance')]) : [],
    see('approvals') ? db.query(`SELECT a.*, p.name AS project_name FROM approvals a LEFT JOIN projects p ON p.id=a.project_id WHERE a.status='Pending' AND ($1=0 OR a.project_id=$1) AND ($2 OR a.requested_by=$3) ORDER BY a.due_on`, [project, can(perms, 'approvals', 'approve'), req.user.id]) : [],
    db.query(`SELECT (SELECT count(*)::int FROM employees WHERE status<>'Exited') AS employees, (SELECT count(*)::int FROM sites WHERE status='Active' AND ($1=0 OR project_id=$1)) AS sites`, [project]),
    fin ? aging(db, 'receivable', project) : [], fin ? aging(db, 'payable', project) : [],
  ])
  // Early in a month nothing is billed yet, so the headline uses the latest month with revenue.
  const at = Math.max(months.findLastIndex((m) => m.revenue > 0), 0), last = months[at], prev = months[at - 1]
  if (!fin) for (const p of projects) for (const k of MONEY) delete p[k]
  res.json({
    finance: fin, generatedAt: new Date().toISOString(), range: { from, to },
    kpis: {
      total: projects.length, active: projects.filter((p) => ['In Progress', 'Delayed'].includes(p.status)).length, completed: projects.filter((p) => ['Completed', 'Closed'].includes(p.status)).length, behind: projects.filter((p) => p.behind).length,
      contract: sum(projects, 'contract_value'), expenditure: sum(projects, 'cost'), billed: sum(projects, 'billed'), receivable: sum(recv, 'outstanding'), receivableOverdue: sum(recv.filter((x) => x.overdue_days > 0), 'outstanding'), payable: sum(pay, 'outstanding'), payableOverdue: sum(pay.filter((x) => x.overdue_days > 0), 'outstanding'),
      employees: people[0].employees, sites: people[0].sites, approvals: approvals.length, approvalsOverdue: approvals.filter((a) => a.due_on < today()).length, revenue: last?.revenue ?? 0, revenueMonth: last?.month, revenuePrev: prev?.revenue ?? 0,
    },
    projects, months, heads, procurement: pos, lowStock: low.slice(0, 6), lowStockCount: low.length, trades, sites, safety, activity, deadlines,
    approvals: approvals.slice(0, 6).map((a) => ({ ...a, mine: mayDecide(a, req.user) })),
  })
})

r.get('/portfolio', requirePermission('projects'), async (req, res) => {
  const rows = await projectFinance(db, Number(req.query.project) || 0)
  if (!can(req.user.permissions, 'finance', 'view') && !can(req.user.permissions, 'billing', 'view')) for (const p of rows) for (const k of MONEY) delete p[k]
  res.json(rows)
})
r.get('/cost-heads', requirePermission('projects'), async (req, res) => {
  if (!can(req.user.permissions, 'finance', 'view') && !can(req.user.permissions, 'billing', 'view')) throw forbidden('Cost information needs access to Finance or Billing.')
  res.json(await costByHead(db, Number(req.query.project) || 0))
})
r.get('/project/:id', requirePermission('projects'), async (req, res) => {
  const id = Number(req.params.id) || 0, [p] = await projectFinance(db, id || -1)
  if (!p) throw notFound()
  const fin = can(req.user.permissions, 'finance', 'view') || can(req.user.permissions, 'billing', 'view')
  const [info, heads, months, team, milestones, tasks, sites, dprs, counts] = await Promise.all([
    db.query('SELECT description, manager_id, customer_id FROM projects WHERE id=$1', [id]), fin ? costByHead(db, id) : [], fin ? monthly(db, p.start_date, today(), id) : [],
    db.query('SELECT m.id, e.name, m.role, m.allocation, e.phone FROM project_members m JOIN employees e ON e.id=m.employee_id WHERE m.project_id=$1 ORDER BY m.id', [id]),
    db.query('SELECT id, name, due_date, achieved_on, billing_pct, status FROM milestones WHERE project_id=$1 ORDER BY due_date', [id]),
    db.query(`SELECT status, count(*)::int AS n FROM tasks WHERE project_id=$1 GROUP BY 1`, [id]),
    db.query('SELECT s.id, s.name, s.progress, s.status, e.name AS manager FROM sites s LEFT JOIN employees e ON e.id=s.manager_id WHERE s.project_id=$1', [id]),
    db.query('SELECT d.id, d.report_date, d.work_completed, d.labour_present, d.weather, d.image, s.name AS site FROM dprs d JOIN sites s ON s.id=d.site_id WHERE d.project_id=$1 ORDER BY d.report_date DESC LIMIT 5', [id]),
    db.query(`SELECT (SELECT count(*)::int FROM purchase_orders WHERE project_id=$1) AS orders, (SELECT count(*)::int FROM site_issues i JOIN sites s ON s.id=i.site_id WHERE s.project_id=$1 AND i.status IN ('Open','In Progress')) AS issues, (SELECT count(*)::int FROM incidents i JOIN sites s ON s.id=i.site_id WHERE s.project_id=$1) AS incidents, (SELECT count(*)::int FROM documents WHERE project_id=$1) AS documents`, [id]),
  ])
  if (!fin) for (const k of MONEY) delete p[k]
  res.json({ ...p, ...info[0], finance: fin, heads, months, team, milestones, tasks, sites, dprs, counts: counts[0] })
})

/** Record counts for a module's landing page. */
r.get('/module/:key', async (req, res) => {
  const mod = navModules.find((m) => m.key === req.params.key)
  if (!mod) throw notFound()
  const keys = [...new Set(mod.items.map((i) => i.res).filter(Boolean))] as string[]
  const out = await Promise.all(keys.filter((k) => resourceGrant(req.user.permissions, k, 'view') === true).map(async (k) => {
    const st = statusField(resourceMap[k])
    const rows = await db.query(st ? `SELECT status, count(*)::int AS n FROM ${k} GROUP BY 1` : `SELECT NULL AS status, count(*)::int AS n FROM ${k}`)
    return [k, { total: sum(rows, 'n'), statuses: st ? Object.fromEntries(rows.map((x) => [x.status, x.n])) : {} }]
  }))
  res.json(Object.fromEntries(out))
})

r.get('/stock', requirePermission('inventory'), async (req, res) => res.json({ rows: await stockOnHand(db, Number(req.query.project) || 0), low: await lowStock(db), moves: await db.query(`SELECT to_char(date_trunc('month', txn_date),'YYYY-MM') AS month, sum(CASE WHEN type='Inward' THEN qty*coalesce(s.rate,m.standard_rate) ELSE 0 END) AS inward, sum(CASE WHEN type IN ('Issue','Consumption','Outward') THEN qty*coalesce(s.rate,m.standard_rate) ELSE 0 END) AS outward FROM stock_txns s JOIN materials m ON m.id=s.material_id GROUP BY 1 ORDER BY 1 DESC LIMIT 6`).then((x) => x.reverse()) }))
r.get('/stock-ledger', requirePermission('inventory'), async (req, res) => {
  const material = Number(req.query.material) || 0, store = Number(req.query.warehouse) || 0
  res.json(await db.query(`SELECT v.txn_id, t.code, v.txn_date, v.type, w.name AS warehouse, p.name AS project, v.reference, v.rate, v.qty, sum(v.qty) OVER (ORDER BY v.txn_date, v.txn_id, v.qty) AS balance FROM stock_moves v JOIN stock_txns t ON t.id=v.txn_id JOIN warehouses w ON w.id=v.warehouse_id LEFT JOIN projects p ON p.id=v.project_id WHERE v.material_id=$1 AND ($2=0 OR v.warehouse_id=$2) ORDER BY v.txn_date, v.txn_id, v.qty`, [material, store]))
})
r.get('/vendor-ledger/:id', requirePermission('vendors'), async (req, res) => res.json(await db.query(`SELECT *, sum(credit - debit) OVER (ORDER BY date, ord, id) AS balance FROM (SELECT id, 1 AS ord, bill_date AS date, 'Bill' AS kind, code, bill_no AS reference, 0::numeric AS debit, total_amount AS credit FROM purchase_bills WHERE vendor_id=$1 UNION ALL SELECT id, 2, bill_date, 'Subcontract bill', code, bill_no, 0, net_payable FROM subcontractor_bills WHERE vendor_id=$1 AND status IN ('Approved','Paid') UNION ALL SELECT id, 3, paid_on, 'Payment', code, reference, amount+coalesce(tds,0), 0 FROM vendor_payments WHERE vendor_id=$1 AND status='Paid' UNION ALL SELECT id, 4, bill_date, 'Settled', code, 'Subcontract payment', net_payable, 0 FROM subcontractor_bills WHERE vendor_id=$1 AND status='Paid') x ORDER BY date, ord, id`, [Number(req.params.id) || 0])))
r.get('/site-workforce', requirePermission('workforce'), async (req, res) => {
  const p = Number(req.query.project) || 0
  res.json({
    date: (await db.query('SELECT max(work_date) AS d FROM labour_attendance'))[0].d,
    sites: await db.query(`SELECT s.id, s.name, p.name AS project, s.labour_capacity, l.trade, sum(l.present)::int AS present, sum(l.absent)::int AS absent FROM labour_attendance l JOIN sites s ON s.id=l.site_id JOIN projects p ON p.id=s.project_id WHERE l.work_date=(SELECT max(work_date) FROM labour_attendance) AND ($1=0 OR s.project_id=$1) GROUP BY s.id, p.name, l.trade ORDER BY s.id`, [p]),
    trend: await db.query(`SELECT l.work_date AS date, sum(l.present)::int AS present, sum(l.absent)::int AS absent FROM labour_attendance l JOIN sites s ON s.id=l.site_id WHERE ($1=0 OR s.project_id=$1) GROUP BY 1 ORDER BY 1 DESC LIMIT 14`, [p]).then((x) => x.reverse()),
  })
})
r.get('/site-timeline', requirePermission('sites'), async (req, res) => {
  const p = Number(req.query.project) || 0, s = Number(req.query.site) || 0
  res.json(await db.query(`SELECT x.*, s.name AS site, p.name AS project FROM (
    SELECT 'dpr' AS kind, id, site_id, report_date AS date, work_completed AS title, remarks AS body, image, status, weather AS tag, labour_present AS count, equipment_used AS extra FROM dprs
    UNION ALL SELECT 'issue', id, site_id, raised_on, title, details, NULL, status, severity, NULL, NULL FROM site_issues
    UNION ALL SELECT 'visit', id, site_id, visited_on, purpose, observations, NULL, status, visitor, NULL, NULL FROM site_visits
    UNION ALL SELECT 'inspection', id, site_id, inspected_on, subject, observations, NULL, status, type, score::int, NULL FROM inspections WHERE status<>'Scheduled'
    UNION ALL SELECT 'instruction', id, site_id, issued_on, subject, instruction, NULL, status, issued_by, NULL, NULL FROM site_instructions) x
    JOIN sites s ON s.id=x.site_id JOIN projects p ON p.id=s.project_id WHERE ($1=0 OR s.project_id=$1) AND ($2=0 OR s.id=$2) AND x.date <= current_date ORDER BY x.date DESC, x.kind, x.id DESC LIMIT 80`, [p, s]))
})
r.get('/safety', requirePermission('hse'), async (req, res) => {
  const p = Number(req.query.project) || 0, scope = `JOIN sites s ON s.id=i.site_id WHERE ($1=0 OR s.project_id=$1)`
  const [trend, bySite, open, last, training] = await Promise.all([
    db.query(`SELECT to_char(date_trunc('month',i.occurred_on),'YYYY-MM') AS month, i.type, count(*)::int AS n FROM incidents i ${scope} AND i.occurred_on >= (date_trunc('month', current_date) - interval '11 months') GROUP BY 1,2 ORDER BY 1`, [p]),
    db.query(`SELECT s.name AS site, count(*)::int AS n, coalesce(sum(i.lost_days),0) AS lost FROM incidents i ${scope} GROUP BY 1 ORDER BY n DESC`, [p]),
    db.query(`SELECT i.id, i.code, i.action, i.due_on, i.status, s.name AS site, e.name AS owner FROM corrective_actions i LEFT JOIN employees e ON e.id=i.owner_id ${scope} AND i.source='Safety' AND i.status<>'Closed' ORDER BY i.due_on`, [p]),
    db.query(`SELECT max(i.occurred_on) AS d, coalesce(sum(i.lost_days) FILTER (WHERE i.occurred_on >= current_date - 365),0) AS lost FROM incidents i ${scope} AND i.type='Accident'`, [p]),
    db.query(`SELECT count(*)::int AS n, coalesce(sum(attendees),0)::int AS people FROM trainings WHERE type='Safety' AND status='Completed' AND held_on >= current_date - 90`),
  ])
  res.json({ trend, bySite, actions: open, lastAccident: last[0].d, lostDays: last[0].lost, training: training[0] })
})

// ───────────── Finance
const finance = requirePermission('finance')
r.get('/ledger', finance, async (req, res) => {
  const { from, to, project } = range(req.query), account = Number(req.query.account) || 0
  const [open] = await db.query('SELECT coalesce(sum(debit-credit),0) AS v FROM ledger_entries WHERE account_id=$1 AND voucher_date < $2 AND ($3=0 OR project_id=$3)', [account, from, project])
  const rows = await db.query(`SELECT l.*, c.name AS contra, p.name AS project FROM ledger_entries l JOIN accounts c ON c.id=l.contra_id LEFT JOIN projects p ON p.id=l.project_id WHERE l.account_id=$1 AND l.voucher_date BETWEEN $2 AND $3 AND ($4=0 OR l.project_id=$4) ORDER BY l.voucher_date, l.voucher_id`, [account, from, to, project])
  let b = open.v
  res.json({ opening: open.v, rows: rows.map((x) => ({ ...x, balance: (b = Math.round((b + x.debit - x.credit) * 100) / 100) })), closing: b })
})
r.post('/reconcile', requirePermission('finance', 'edit'), async (req, res) => {
  const { ids, reconciled } = z.object({ ids: z.array(z.number().int()).min(1).max(500), reconciled: z.boolean() }).parse(req.body)
  await db.tx(async (q) => { await q.query('UPDATE vouchers SET reconciled=$2, updated_at=now() WHERE id=ANY($1::int[])', [ids, reconciled]); await audit(q, { user: req.user, action: 'update', resource: 'vouchers', summary: `${reconciled ? 'Reconciled' : 'Un-reconciled'} ${ids.length} bank entries`, ip: req.ip }) })
  res.json({ ok: true })
})
r.get('/aging/:kind', async (req, res) => {
  const kind = req.params.kind === 'payable' ? 'payable' : 'receivable'
  if (!can(req.user.permissions, 'finance', 'view') && !(kind === 'receivable' && can(req.user.permissions, 'billing', 'view'))) throw forbidden()
  res.json(await aging(db, kind, Number(req.query.project) || 0))
})
r.get('/statement', finance, async (req, res) => { const { from, to } = range(req.query); res.json({ period: await balances(db, from, to), closing: await balances(db, null, to), from, to }) })
r.get('/cash-flow', finance, async (req, res) => {
  const { from, to, project } = range(req.query)
  const [open] = await db.query(`SELECT coalesce(sum(l.debit-l.credit),0) AS v FROM ledger_entries l JOIN accounts a ON a.id=l.account_id WHERE a.kind IN ('Bank','Cash') AND l.voucher_date < $1`, [from])
  res.json({ opening: project ? 0 : open.v, rows: await db.query(`SELECT to_char(date_trunc('month',l.voucher_date),'YYYY-MM') AS month, sum(l.debit) AS inflow, sum(l.credit) AS outflow, sum(l.debit-l.credit) FILTER (WHERE g.nature='Income' OR c.kind IN ('Receivable','Payable','Tax') OR g.nature='Expense') AS operating, coalesce(sum(l.debit-l.credit) FILTER (WHERE g.schedule='Fixed Assets'),0) AS investing, coalesce(sum(l.debit-l.credit) FILTER (WHERE g.nature='Equity' OR g.schedule='Borrowings'),0) AS financing FROM ledger_entries l JOIN accounts a ON a.id=l.account_id JOIN accounts c ON c.id=l.contra_id JOIN account_groups g ON g.id=c.group_id WHERE a.kind IN ('Bank','Cash') AND l.type<>'Contra' AND l.voucher_date BETWEEN $1 AND $2 AND ($3=0 OR l.project_id=$3) GROUP BY 1 ORDER BY 1`, [from, to, project]) })
})
r.get('/finance-overview', finance, async (req, res) => {
  const { from, to, project } = range(req.query)
  const [months, heads, recv, pay, bal] = await Promise.all([monthly(db, from, to, project), costByHead(db, project), aging(db, 'receivable', project), aging(db, 'payable', project), balances(db, null, to)])
  res.json({ months, heads, receivable: recv, payable: pay, cash: sum(bal.filter((b) => ['Bank', 'Cash'].includes(b.kind)), 'balance'), gst: (bal.find((b) => b.account_code === '2100')?.balance ?? 0) - (bal.find((b) => b.account_code === '1200')?.balance ?? 0) })
})
// Finance screens reuse two reports without needing the Reports module.
const financeReport = (key: string) => async (req: any, res: any) => { const { run, ...meta } = reports[key]; res.json({ ...meta, rows: await run(db, range(req.query)) }) }
r.get('/gst-summary', finance, financeReport('gst'))
r.get('/profitability', finance, financeReport('project-profitability'))
r.get('/progress-billing', requirePermission('billing'), async (_req, res) => res.json({ projects: await projectFinance(db), milestones: await db.query('SELECT project_id, name, due_date, billing_pct, status FROM milestones WHERE billing_pct > 0 ORDER BY due_date') }))

// ───────────── Reports
r.get('/reports', requirePermission('reports'), (req, res) => void res.json(Object.entries(reports).filter(([, x]) => can(req.user.permissions, x.module, 'view')).map(([key, { run: _run, ...x }]) => ({ key, ...x }))))
r.get('/reports/:key', requirePermission('reports'), async (req, res) => {
  const rep = Object.hasOwn(reports, String(req.params.key)) ? reports[String(req.params.key)] : undefined
  if (!rep) throw notFound('Unknown report.')
  if (!can(req.user.permissions, rep.module, 'view')) throw forbidden()
  const { run, ...meta } = rep
  res.json({ ...meta, rows: await run(db, range(req.query)) })
})

/** Global search across the main record types the user can open. */
const SEARCH: [string, string][] = [['projects', '/erp/projects/p/'], ['sites', '/erp/sites/sites?id='], ['customers', '/erp/crm/customers?id='], ['leads', '/erp/crm/leads?id='], ['tenders', '/erp/tender/tenders?id='], ['boqs', '/erp/tender/boq/'], ['vendors', '/erp/vendors/registration?id='], ['purchase_orders', '/erp/procurement/orders?id='], ['materials', '/erp/inventory/materials?id='], ['employees', '/erp/organization/employees?id='], ['equipment', '/erp/equipment/master?id='], ['client_invoices', '/erp/finance/invoices?id=']]
r.get('/search', async (req, res) => {
  const term = String(req.query.q ?? '').trim().slice(0, 80)
  if (term.length < 2) return void res.json([])
  const out = await Promise.all(SEARCH.filter(([k]) => resourceGrant(req.user.permissions, k, 'view') === true).map(async ([k, link]) => {
    const rs = resourceMap[k]
    const rows = await db.query(`SELECT t.id, ${labelSql(rs, 't')} AS label, ${rs.prefix ? 't.code' : 'NULL'} AS code FROM ${k} t WHERE (${labelSql(rs, 't')}) ILIKE $1 ${rs.prefix ? 'OR t.code ILIKE $1' : ''} LIMIT 5`, [`%${term.replace(/[\\%_]/g, '\\$&')}%`])
    return rows.map((x) => ({ ...x, type: rs.singular, link: link + x.id }))
  }))
  res.json(out.flat().slice(0, 30))
})
