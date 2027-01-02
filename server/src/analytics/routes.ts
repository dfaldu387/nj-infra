import { Router } from 'express'
import { can, navModules, resourceGrant, resourceMap, statusField } from '@shared'
import { requireAuth, requireCompany, requirePermission } from '../auth/auth'
import { db } from '../db/client'
import { forbidden, notFound } from '../lib/http'
import { labelSql } from '../records/query'
import { openBills } from '../accounting/queries'
import { balances, monthly, range } from './queries'
import { reports } from './reports'

export const analyticsRouter = Router()
analyticsRouter.use(requireAuth)
// Totals are always one company's. Only search and plain record counts may span companies.
analyticsRouter.use((req, res, next) => (/^\/(search|module\/)/.test(req.path) ? next() : requireCompany(req, res, next)))
const r = analyticsRouter
const sum = (rows: any[], k: string) => rows.reduce((a, x) => a + (Number(x[k]) || 0), 0)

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

// ───────────── Finance
const finance = requirePermission('finance')
r.get('/statement', finance, async (req, res) => { const { from, to } = range(req.query); res.json({ period: await balances(db, from, to), closing: await balances(db, null, to), from, to }) })
r.get('/cash-flow', finance, async (req, res) => {
  const { from, to } = range(req.query)
  const [open] = await db.query(`SELECT coalesce(sum(l.debit-l.credit),0) AS v FROM ledger_entries l JOIN accounts a ON a.id=l.account_id WHERE a.kind IN ('Bank','Cash') AND l.voucher_date < $1`, [from])
  // A voucher's cash movement is explained by its other lines, which add up to the same amount.
  const rows = await db.query(`WITH x AS (SELECT l.voucher_id, to_char(l.voucher_date,'YYYY-MM') AS month, a.kind IN ('Bank','Cash') AS money, g.schedule, g.nature, l.debit-l.credit AS v FROM ledger_entries l JOIN accounts a ON a.id=l.account_id JOIN account_groups g ON g.id=a.group_id WHERE l.voucher_date BETWEEN $1 AND $2 AND EXISTS (SELECT 1 FROM voucher_lines o JOIN accounts oa ON oa.id=o.account_id WHERE o.voucher_id=l.voucher_id AND oa.kind IN ('Bank','Cash'))),
    v AS (SELECT voucher_id, month, coalesce(sum(v) FILTER (WHERE money),0) AS net, coalesce(-sum(v) FILTER (WHERE NOT money AND schedule='Fixed Assets'),0) AS investing, coalesce(-sum(v) FILTER (WHERE NOT money AND schedule IS DISTINCT FROM 'Fixed Assets' AND (nature='Equity' OR schedule='Borrowings')),0) AS financing FROM x GROUP BY 1,2)
    SELECT month, sum(greatest(net,0)) AS inflow, sum(greatest(-net,0)) AS outflow, sum(net-investing-financing) AS operating, sum(investing) AS investing, sum(financing) AS financing FROM v GROUP BY 1 ORDER BY 1`, [from, to])
  res.json({ opening: open.v, rows })
})
r.get('/finance-overview', finance, async (req, res) => {
  const { from, to } = range(req.query)
  const [months, period, recv, pay, bal] = await Promise.all([monthly(db, from, to), balances(db, from, to), openBills(db, 'receivable', to), openBills(db, 'payable', to), balances(db, null, to)])
  res.json({ months, heads: period.filter((a) => a.nature === 'Expense' && a.balance > 0).sort((a, b) => b.balance - a.balance).slice(0, 8).map((a) => ({ head: a.name, actual: a.balance })), receivable: recv, payable: pay, cash: sum(bal.filter((b) => ['Bank', 'Cash'].includes(b.kind)), 'balance'), gst: (bal.find((b) => b.account_code === '2100')?.balance ?? 0) - (bal.find((b) => b.account_code === '1200')?.balance ?? 0) })
})
// The GST screen reuses a report without needing the Reports module.
const financeReport = (key: string) => async (req: any, res: any) => { const { run, ...meta } = reports[key]; res.json({ ...meta, rows: await run(db, range(req.query)) }) }
r.get('/gst-summary', finance, financeReport('gst'))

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
const SEARCH: [string, string][] = [['employees', '/erp/business/organization/employees?id='], ['customers', '/erp/business/finance/customers?id='], ['vendors', '/erp/business/finance/vendors?id='], ['client_invoices', '/erp/business/finance/invoices?id='], ['purchase_bills', '/erp/business/finance/purchase-invoices?id='], ['accounts', '/erp/business/finance/ledger?key=a'], ['documents', '/erp/business/documents/all?id='], ['job_openings', '/erp/business/hr/recruitment?id=']]
r.get('/search', async (req, res) => {
  const term = String(req.query.q ?? '').trim().slice(0, 80)
  if (term.length < 2) return void res.json([])
  const out = await Promise.all(SEARCH.filter(([k]) => resourceGrant(req.user.permissions, k, 'view') === true).map(async ([k, link]) => {
    const rs = resourceMap[k]
    const rows = await db.query(`SELECT t.id, ${labelSql(rs, 't')} AS label, ${rs.prefix ? 't.code' : 'NULL'} AS code${req.user.company ? '' : ', (SELECT short_name FROM companies c WHERE c.id = t.company_id) AS company'} FROM ${k} t WHERE (${labelSql(rs, 't')}) ILIKE $1 ${rs.prefix ? 'OR t.code ILIKE $1' : ''} LIMIT 5`, [`%${term.replace(/[\\%_]/g, '\\$&')}%`])
    return rows.map((x) => ({ ...x, type: rs.singular, link: link + x.id }))
  }))
  res.json(out.flat().slice(0, 30))
})
