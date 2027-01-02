import { Router } from 'express'
import { z } from 'zod'
import { CORE_MODULES, GSTIN, INDUSTRIES, MODULES, PAN, ageBucket, can } from '@shared'
import { billsSql } from '../accounting/queries'
import { balances, monthly, range } from '../analytics/queries'
import { mayDecide } from '../approvals/service'
import { requireAuth } from '../auth/auth'
import { db, type Queryable } from '../db/client'
import { seedMasters } from '../db/seed/masters'
import { asSystem, enterCompany, leaveCompany } from '../db/tenant'
import { bad, forbidden, notFound, today } from '../lib/http'
import { audit } from '../system/audit'

export const groupRouter = Router()
groupRouter.use(requireAuth)
const r = groupRouter
const cents = (n: number) => Math.round(n * 100) / 100
const total = (rows: any[], k: string) => cents(rows.reduce((a, x) => a + (Number(x[k]) || 0), 0))

/** Side-by-side position of every company the account may see. Figures come from posted vouchers only. */
r.get('/overview', async (req, res) => {
  const u = req.user
  if (u.company) throw bad('Switch to Group View to compare companies.')
  if (!can(u.permissions, 'dashboard', 'view')) throw forbidden()
  const { from, to } = range(req.query), see = (m: string) => can(u.permissions, m, 'view'), fin = see('finance')
  const by = async (sql: string, params: unknown[] = []) => new Map((await db.query(sql, params)).map((x) => [x.company_id as number, x]))
  const none = new Map<number, any>()
  const [pl, cash, recv, pay, emp, appr, payroll, months, ageing, categories] = await Promise.all([
    fin ? by(`SELECT l.company_id, sum(CASE WHEN g.nature='Income' THEN l.credit-l.debit ELSE 0 END) AS revenue, sum(CASE WHEN g.nature='Expense' THEN l.debit-l.credit ELSE 0 END) AS expense FROM ledger_entries l JOIN accounts a ON a.id=l.account_id JOIN account_groups g ON g.id=a.group_id WHERE l.voucher_date BETWEEN $1 AND $2 GROUP BY 1`, [from, to]) : none,
    fin ? by(`SELECT l.company_id, sum(l.debit-l.credit) FILTER (WHERE a.kind IN ('Bank','Cash')) AS cash, sum(l.debit-l.credit) FILTER (WHERE g.nature='Asset') AS assets, sum(l.credit-l.debit) FILTER (WHERE g.nature='Liability') AS liabilities, sum(l.credit-l.debit) FILTER (WHERE g.schedule='Borrowings') AS loans, sum(l.credit-l.debit) FILTER (WHERE a.account_code IN ('2100','1200')) AS gst FROM ledger_entries l JOIN accounts a ON a.id=l.account_id JOIN account_groups g ON g.id=a.group_id WHERE l.voucher_date <= $1 GROUP BY 1`, [to]) : none,
    fin ? by(`SELECT company_id, sum(outstanding) AS v, sum(outstanding) FILTER (WHERE overdue_days > 0) AS overdue FROM (${billsSql('receivable')}) x GROUP BY 1`, [today()]) : none,
    fin ? by(`SELECT company_id, sum(outstanding) AS v, sum(outstanding) FILTER (WHERE overdue_days > 0) AS overdue FROM (${billsSql('payable')}) x GROUP BY 1`, [today()]) : none,
    by(`SELECT company_id, count(*) FILTER (WHERE status<>'Exited')::int AS n, count(*) FILTER (WHERE status='On Leave')::int AS on_leave, count(*) FILTER (WHERE joined_on >= current_date - 90 AND status<>'Exited')::int AS joined FROM employees GROUP BY 1`),
    see('approvals') ? by(`SELECT company_id, count(*)::int AS n FROM approvals WHERE status='Pending' GROUP BY 1`) : none,
    see('hr') || fin ? by(`SELECT p.company_id, sum(p.net_pay) AS v, max(p.period) AS period FROM payroll p WHERE p.pay_date = (SELECT max(x.pay_date) FROM payroll x WHERE x.company_id = p.company_id) GROUP BY 1`) : none,
    fin ? db.query(`SELECT to_char(date_trunc('month', l.voucher_date),'YYYY-MM') AS month, l.company_id, sum(CASE WHEN g.nature='Income' THEN l.credit-l.debit ELSE 0 END) AS revenue, sum(CASE WHEN g.nature='Expense' THEN l.debit-l.credit ELSE 0 END) AS expense FROM ledger_entries l JOIN accounts a ON a.id=l.account_id JOIN account_groups g ON g.id=a.group_id WHERE l.voucher_date BETWEEN $1 AND $2 GROUP BY 1,2 ORDER BY 1`, [from, to]) : [],
    fin ? Promise.all((['receivable', 'payable'] as const).map((side) => db.query(billsSql(side), [today()]))).then(([a, b]) => [...a.map((x) => ({ ...x, kind: 'receivable' })), ...b.map((x) => ({ ...x, kind: 'payable' }))].map((x: any) => ({ company_id: x.company_id, kind: x.kind, bucket: x.number ? ageBucket(x.overdue_days) : 'On account', amount: x.outstanding }))) : [],
    fin ? db.query(`SELECT l.company_id, a.name, sum(l.debit-l.credit) AS amount FROM ledger_entries l JOIN accounts a ON a.id=l.account_id JOIN account_groups g ON g.id=a.group_id WHERE g.nature='Expense' AND l.voucher_date BETWEEN $1 AND $2 GROUP BY 1,2 ORDER BY 3 DESC`, [from, to]) : [],
  ])
  const companies = u.companies.map((c) => {
    const p = pl.get(c.id), b = cash.get(c.id)
    return { ...c, revenue: p?.revenue ?? 0, expense: p?.expense ?? 0, profit: cents((p?.revenue ?? 0) - (p?.expense ?? 0)), cash: b?.cash ?? 0, assets: b?.assets ?? 0, liabilities: b?.liabilities ?? 0, loans: b?.loans ?? 0, gst: b?.gst ?? 0, receivable: recv.get(c.id)?.v ?? 0, receivableOverdue: recv.get(c.id)?.overdue ?? 0, payable: pay.get(c.id)?.v ?? 0, payableOverdue: pay.get(c.id)?.overdue ?? 0, employees: emp.get(c.id)?.n ?? 0, onLeave: emp.get(c.id)?.on_leave ?? 0, joined: emp.get(c.id)?.joined ?? 0, approvals: appr.get(c.id)?.n ?? 0, payroll: payroll.get(c.id)?.v ?? 0, payrollPeriod: payroll.get(c.id)?.period ?? null }
  })
  const keys = ['revenue', 'expense', 'profit', 'cash', 'assets', 'liabilities', 'loans', 'gst', 'receivable', 'receivableOverdue', 'payable', 'payableOverdue', 'employees', 'onLeave', 'joined', 'approvals', 'payroll']
  res.json({ finance: fin, range: { from, to }, companies, combined: Object.fromEntries(keys.map((k) => [k, total(companies, k)])), months, ageing, categories })
})

/** One company's headline position: its books, its people and what needs attention. */
r.get('/company', async (req, res) => {
  const u = req.user
  if (!u.company) throw bad('Choose a company first.')
  if (!can(u.permissions, 'dashboard', 'view')) throw forbidden()
  const { from, to } = range(req.query), see = (m: string) => can(u.permissions, m, 'view'), fin = see('finance'), hr = see('hr')
  const [pl, bal, recv, pay, people, top, approvals, spend, months, staff, attendance, payroll, due, notices] = await Promise.all([
    fin ? balances(db, from, to) : [], fin ? balances(db, null, to) : [],
    fin ? db.query(`SELECT coalesce(sum(outstanding),0) AS v, coalesce(sum(outstanding) FILTER (WHERE overdue_days > 0),0) AS overdue FROM (${billsSql('receivable')}) x`, [today()]) : [],
    fin ? db.query(`SELECT coalesce(sum(outstanding),0) AS v, coalesce(sum(outstanding) FILTER (WHERE overdue_days > 0),0) AS overdue FROM (${billsSql('payable')}) x`, [today()]) : [],
    hr ? db.query(`SELECT d.name, count(*)::int AS n FROM employees e LEFT JOIN departments d ON d.id=e.department_id WHERE e.status<>'Exited' GROUP BY 1 ORDER BY 2 DESC`) : [],
    fin ? db.query(`SELECT c.name, sum(i.taxable) AS amount FROM client_invoices i JOIN customers c ON c.id=i.customer_id WHERE i.status<>'Draft' AND i.invoice_date BETWEEN $1 AND $2 GROUP BY 1 ORDER BY 2 DESC LIMIT 6`, [from, to]) : [],
    see('approvals') ? db.query(`SELECT * FROM approvals WHERE status='Pending' AND ($1 OR requested_by=$2) ORDER BY due_on LIMIT 6`, [can(u.permissions, 'approvals', 'approve'), u.id]) : [],
    fin ? db.query(`SELECT a.name, sum(l.debit-l.credit) AS amount FROM ledger_entries l JOIN accounts a ON a.id=l.account_id JOIN account_groups g ON g.id=a.group_id WHERE g.nature='Expense' AND l.voucher_date BETWEEN $1 AND $2 GROUP BY 1 HAVING sum(l.debit-l.credit) > 0 ORDER BY 2 DESC LIMIT 7`, [from, to]) : [],
    fin ? monthly(db, from, to) : [],
    hr ? db.query(`SELECT count(*)::int AS n, count(*) FILTER (WHERE joined_on >= current_date - 90)::int AS joined, count(*) FILTER (WHERE status='Notice Period')::int AS notice, (SELECT coalesce(sum(vacancies),0)::int FROM job_openings WHERE status='Open') AS vacancies, (SELECT count(*)::int FROM leaves WHERE status='Approved' AND current_date BETWEEN from_date AND to_date) AS on_leave FROM employees WHERE status<>'Exited'`) : [],
    hr ? db.query(`SELECT work_date AS day, count(*) FILTER (WHERE status IN ('Present','Work From Home','Half Day'))::int AS present, count(*) FILTER (WHERE status NOT IN ('Present','Work From Home','Half Day'))::int AS away FROM employee_attendance GROUP BY 1 ORDER BY 1 DESC LIMIT 12`).then((x) => x.reverse()) : [],
    hr ? db.query(`SELECT max(period) AS period, sum(net_pay) AS net FROM payroll WHERE pay_date = (SELECT max(pay_date) FROM payroll)`) : [],
    fin ? db.query(`SELECT id, return_type||' for '||period AS title, due_on, liability FROM tax_filings WHERE status<>'Filed' ORDER BY due_on LIMIT 5`) : [],
    see('communication') ? db.query(`SELECT id, title, message, published_on FROM announcements WHERE status='Published' ORDER BY pinned DESC, published_on DESC LIMIT 3`) : [],
  ])
  const nature = (n: string) => total(pl.filter((x) => x.nature === n), 'balance')
  res.json({ finance: fin, hr, range: { from, to }, months, revenue: nature('Income'), expense: nature('Expense'), profit: cents(nature('Income') - nature('Expense')), cash: total(bal.filter((x) => ['Bank', 'Cash'].includes(x.kind)), 'balance'), receivable: recv[0] ?? null, payable: pay[0] ?? null, people, staff: staff[0] ?? null, attendance, payroll: payroll[0] ?? null, due, notices, top, approvals: approvals.map((a) => ({ ...a, mine: mayDecide(a, u) })), spend })
})

// ───────────── Group administration
const admin = [(req: any, _res: any, next: () => void) => { if (!req.user.groupAdmin) throw forbidden('Only group administration can do this.'); next() }]
const text = (max: number) => z.string().trim().max(max).nullish().transform((v) => v || null)
const reg = (p: { re: string; message: string }) => z.string().trim().toUpperCase().nullish().transform((v) => v || null).refine((v) => !v || new RegExp(p.re).test(v), p.message)
const companyInput = z.object({
  name: z.string().trim().min(3, 'Enter the registered name').max(160), short_name: z.string().trim().min(2, 'Enter a short name').max(40),
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{2,8}$/, 'Use 2 to 8 letters or digits'), industry: z.string().refine((v) => Object.hasOwn(INDUSTRIES, v), 'Choose a business type'),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Choose a colour'), status: z.enum(['Active', 'Inactive']).default('Active'),
  logo: z.string().max(90000, 'Use a smaller logo').regex(/^data:image\/png;base64,[A-Za-z0-9+/=]+$/, 'Upload a picture').nullish().transform((v) => v ?? null),
  gstin: reg(GSTIN), pan: reg(PAN), cin: text(30), address: text(300), city: text(80), state: text(80), modules: z.array(z.enum(MODULES)).max(MODULES.length),
})
type CompanyInput = z.infer<typeof companyInput>
const COLS = ['name', 'short_name', 'code', 'industry', 'color', 'logo', 'status', 'gstin', 'pan', 'cin', 'address', 'city', 'state'] as const

async function saveModules(q: Queryable, id: number, modules: string[]) {
  await q.query('DELETE FROM company_modules WHERE company_id = $1', [id])
  await q.query('INSERT INTO company_modules (company_id, module) SELECT $1, unnest($2::text[])', [id, [...new Set([...CORE_MODULES, ...modules])]])
}
/** Keeps the profile used on documents and the website in step with the company record. */
const syncProfile = (q: Queryable, id: number, c: CompanyInput) =>
  q.query(`UPDATE settings SET value = value || $2::jsonb, updated_at = now() WHERE company_id = $1 AND key = 'company'`, [id, JSON.stringify({ name: c.name, gstin: c.gstin, pan: c.pan, cin: c.cin, address: c.address, city: c.city, state: c.state })])

r.get('/companies', ...admin, async (_req, res) => {
  res.json(await asSystem(() => db.query(`SELECT c.*, (SELECT coalesce(json_agg(m.module), '[]') FROM company_modules m WHERE m.company_id=c.id) AS modules, (SELECT count(*)::int FROM employees e WHERE e.company_id=c.id AND e.status<>'Exited') AS employees, (SELECT count(*)::int FROM users u WHERE u.company_id=c.id AND u.status='Active') AS users, (SELECT count(*)::int FROM branches b WHERE b.company_id=c.id) AS branches, (SELECT count(*)::int FROM vouchers v WHERE v.company_id=c.id) AS vouchers FROM companies c ORDER BY c.id`)))
})
r.post('/companies', ...admin, async (req, res) => {
  const c = companyInput.parse(req.body)
  const id = await asSystem(() => db.tx(async (q) => {
    const [row] = await q.query<{ id: number }>(`INSERT INTO companies (group_id, ${COLS.join(', ')}) VALUES ((SELECT min(id) FROM groups), ${COLS.map((_, i) => `$${i + 1}`).join(',')}) RETURNING id`, COLS.map((k) => c[k]))
    await saveModules(q, row.id, c.modules)
    // Its own chart of accounts, tax rates, financial years, approval levels and settings.
    await enterCompany(q, row.id); await seedMasters(q, c); await leaveCompany(q)
    await syncProfile(q, row.id, c)
    await audit(q, { user: req.user, action: 'create', resource: 'companies', recordId: row.id, summary: `Added company ${c.name}`, ip: req.ip })
    return row.id
  }))
  res.status(201).json({ id })
})
r.patch('/companies/:id', ...admin, async (req, res) => {
  const id = Number(req.params.id) || 0, c = companyInput.parse(req.body)
  await asSystem(() => db.tx(async (q) => {
    const [prev] = await q.query('SELECT * FROM companies WHERE id = $1 FOR UPDATE', [id])
    if (!prev) throw notFound()
    if (c.status === 'Inactive' && prev.status === 'Active' && (await q.query(`SELECT 1 FROM companies WHERE status = 'Active' AND id <> $1`, [id])).length === 0) throw bad('At least one company must stay active.')
    await q.query(`UPDATE companies SET ${COLS.map((k, i) => `${k} = $${i + 2}`).join(', ')}, updated_at = now() WHERE id = $1`, [id, ...COLS.map((k) => c[k])])
    const before = (await q.query('SELECT module FROM company_modules WHERE company_id = $1', [id])).map((x) => x.module).sort().join(', ')
    await saveModules(q, id, c.modules); await syncProfile(q, id, c)
    const after = (await q.query('SELECT module FROM company_modules WHERE company_id = $1', [id])).map((x) => x.module).sort().join(', ')
    const changes: Record<string, unknown> = Object.fromEntries(COLS.filter((k) => (prev[k] ?? null) !== c[k]).map((k) => [k, k === 'logo' ? { from: prev[k] ? 'Logo' : null, to: c[k] ? 'New logo' : null } : { from: prev[k], to: c[k] }]))
    if (before !== after) changes.modules = { from: before, to: after }
    await audit(q, { user: req.user, action: 'update', resource: 'companies', recordId: id, summary: `Updated company ${c.name}`, changes, ip: req.ip })
  }))
  res.json({ ok: true })
})

/** Which companies each account can open, and with which role. */
r.get('/access', ...admin, async (_req, res) => {
  res.json(await asSystem(async () => ({
    users: await db.query(`SELECT u.id, u.name, u.email, u.status, u.company_id, u.role_id, r.name AS role, r.scope, u.last_login, (SELECT coalesce(json_agg(json_build_object('company_id', a.company_id, 'role_id', a.role_id)), '[]') FROM user_access a WHERE a.user_id=u.id) AS access FROM users u JOIN roles r ON r.id=u.role_id ORDER BY u.company_id NULLS FIRST, r.id, u.name`),
    roles: await db.query(`SELECT id, name, scope FROM roles ORDER BY id`),
    companies: await db.query(`SELECT id, short_name, color, status FROM companies ORDER BY id`),
  })))
})
r.put('/access/:userId', ...admin, async (req, res) => {
  const id = Number(req.params.userId) || 0, rows = z.array(z.object({ company_id: z.number().int(), role_id: z.number().int() })).max(200).parse(req.body)
  await asSystem(() => db.tx(async (q) => {
    const [u] = await q.query('SELECT u.name, u.company_id, r.scope FROM users u JOIN roles r ON r.id=u.role_id WHERE u.id = $1 FOR UPDATE OF u', [id])
    if (!u) throw notFound()
    if (u.scope === 'Group') throw bad('This account already reaches every company through its group role.')
    if (new Set(rows.map((x) => x.company_id)).size !== rows.length) throw bad('Each company can be listed once.')
    if (rows.some((x) => x.company_id === u.company_id)) throw bad('The home company is managed on the user record.')
    if (rows.length && (await q.query(`SELECT 1 FROM roles WHERE id = ANY($1::int[]) AND scope = 'Group'`, [rows.map((x) => x.role_id)])).length) throw bad('Group roles cannot be given for a single company.')
    await q.query('DELETE FROM user_access WHERE user_id = $1', [id])
    for (const x of rows) await q.query('INSERT INTO user_access (user_id, company_id, role_id) VALUES ($1,$2,$3)', [id, x.company_id, x.role_id])
    await audit(q, { user: req.user, action: 'update', resource: 'users', recordId: id, summary: `Changed company access for ${u.name} (${rows.length} additional)`, ip: req.ip, company: u.company_id })
  }))
  res.json({ ok: true })
})
