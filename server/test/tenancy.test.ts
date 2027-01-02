import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { resources } from '@shared'
import { boot } from './helpers'

const INFRA = 1, FOOD = 2, FURN = 3
let t: Awaited<ReturnType<typeof boot>>, owner: any, group: any, food: any, furn: any, foodAcc: any, hr: any, hrFood: any, fin: any, infraAdmin: any
before(async () => {
  t = await boot();
  [owner, group, food, furn, foodAcc, hr, hrFood, fin, infraAdmin] = await Promise.all([t.as('Group Owner', FOOD), t.as('Group Owner', 'group'), t.login('company.admin@demo.snackeat.example'), t.login('company.admin@demo.njfurniture.example'), t.login('accounts.manager@demo.snackeat.example'), t.as('HR Manager'), t.as('HR Manager', FOOD), t.as('Group Finance Head', 'group'), t.as('Company Admin')])
})
after(() => t.stop())
const one = async (sql: string, p: unknown[] = []) => (await t.db.query(sql, p))[0]

test('every company-owned table is protected by the database itself', async () => {
  const open = await t.db.query(`SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind = 'r' AND NOT c.relrowsecurity AND has_table_privilege('nj_app', c.oid, 'SELECT') ORDER BY 1`)
  assert.deepEqual(open.map((x) => x.relname), ['groups'])
  const unsafe = await t.db.query(`SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind = 'v' AND NOT coalesce(c.reloptions::text, '') LIKE '%security_invoker=true%'`)
  assert.deepEqual(unsafe, [])
})
test('links between company records always include the company', async () => {
  // notification_reads only stores a person's own read marks and holds no business data.
  const plain = await t.db.query(`SELECT c.conrelid::regclass::text AS t, pg_get_constraintdef(c.oid) AS def FROM pg_constraint c WHERE c.contype = 'f' AND array_length(c.conkey, 1) = 1 AND c.conrelid::regclass::text <> 'notification_reads' AND c.confrelid::regclass::text NOT IN ('users','roles','companies','groups')`)
  assert.deepEqual(plain, [])
})
test('lists, records and totals show one company only', async () => {
  for (const res of resources.filter((r) => !['users', 'roles'].includes(r.key))) {
    const r = await food('GET', `/records/r/${res.key}?size=100`)
    if (r.status === 403) continue
    assert.equal(r.status, 200, res.key)
    const n = (await one(`SELECT count(*)::int AS n FROM ${res.key} WHERE company_id = ${FOOD}`)).n
    assert.ok(r.data.total <= n, `${res.key}: ${r.data.total} > ${n}`)
    const ids = r.data.rows.map((x: any) => x.id)
    assert.equal((await one(`SELECT count(*)::int AS n FROM ${res.key} WHERE id = ANY($1::int[]) AND company_id <> ${FOOD}`, [ids])).n, 0, res.key)
  }
})
test('records of another company cannot be read, changed or deleted by id', async () => {
  const c = await one(`SELECT id, name FROM customers WHERE company_id = ${FURN} LIMIT 1`), url = `/records/r/customers/${c.id}`
  assert.equal((await food('GET', url)).status, 404)
  assert.equal((await food('PATCH', url, { name: 'Hacked' })).status, 404)
  assert.equal((await food('DELETE', url)).status, 404)
  assert.equal((await one('SELECT name FROM customers WHERE id = $1', [c.id])).name, c.name)
})
test('a record cannot point at another company', async () => {
  const v = await one(`SELECT id FROM vendors WHERE company_id = ${FURN} LIMIT 1`)
  const r = await food('POST', '/records/r/purchase_bills', { bill_no: 'X-1', vendor_id: v.id, bill_date: '2026-12-01', due_date: '2026-12-31', taxable: 100, tax_amount: 5, status: 'Unpaid' })
  assert.equal(r.status, 400, JSON.stringify(r.data))
})
test('a company named in the request body is ignored', async () => {
  const r = await food('POST', '/records/r/customers', { name: 'Body Test', type: 'Dealer', status: 'Active', company_id: FURN })
  if (r.status === 201) assert.equal((await one('SELECT company_id FROM customers WHERE id = $1', [r.data.id])).company_id, FOOD)
  else assert.equal(r.status, 400)
})
test('a company the account may not open is refused', async () => {
  for (const c of [String(INFRA), String(FURN), 'group', '999', '2 OR 1=1']) assert.equal((await food('GET', '/records/r/customers', undefined, { 'x-company': c })).status, 403, c)
  assert.equal((await food('GET', `/records/r/customers?company=${FURN}`)).status, 403)
  const me = await food('GET', '/auth/me', undefined, { 'x-company': String(FURN) })
  assert.equal(me.data.user.company.id, FOOD); assert.deepEqual(me.data.user.companies.map((c: any) => c.id), [FOOD])
})
test('pick lists, search, backup and audit stay inside the company', async () => {
  const names = new Set((await t.db.query(`SELECT name FROM customers WHERE company_id <> ${FOOD}`)).map((x) => x.name))
  const l = await food('GET', '/records/lookup/customers'); assert.equal(l.status, 200, JSON.stringify(l.data)); assert.ok(l.data.length); assert.ok(l.data.every((x: any) => !names.has(x.label)))
  const s = await food('GET', '/analytics/search?q=furniture'); assert.equal(s.status, 200); assert.ok(!JSON.stringify(s.data).includes('Gokul'))
  const audit = await food('GET', '/system/audit?size=100'); assert.equal(audit.status, 200)
  assert.ok((audit.data.rows ?? audit.data).every((x: any) => x.company_id === FOOD))
  assert.equal((await food('GET', '/system/backup')).status, 403)
  const b = await owner('GET', '/system/backup'); assert.equal(b.status, 200); assert.ok(!JSON.stringify(b.data).includes('Gokul Furniture Mart')); assert.ok(JSON.stringify(b.data).includes('Rangilo Distributors'))
})
test('each company keeps its own number series, settings and books', async () => {
  const codes = await t.db.query(`SELECT company_id FROM client_invoices WHERE code = 'INV-0001' ORDER BY 1`); assert.deepEqual(codes.map((x) => x.company_id), [INFRA, FOOD, FURN])
  const make = async (c: any) => (await c('POST', '/records/r/customers', { name: 'Series Test', type: 'Dealer', status: 'Active' })).data
  const a = await make(food), b = await make(furn); assert.ok(a.id && b.id)
  const [x, y] = [await one('SELECT code FROM customers WHERE id=$1', [a.id]), await one('SELECT code FROM customers WHERE id=$1', [b.id])]
  assert.match(x.code, /^CUS-\d{4}$/); assert.match(y.code, /^CUS-\d{4}$/)
  const before = (await furn('GET', '/system/settings/company')).data.name
  assert.equal((await food('PUT', '/system/settings/company', { ...(await food('GET', '/system/settings/company')).data, name: 'SNACKEAT FOODS PRIVATE LIMITED', tagline: 'Crunch' })).status, 200)
  assert.equal((await furn('GET', '/system/settings/company')).data.name, before)
  for (const id of [INFRA, FOOD, FURN]) {
    const v = await one(`SELECT sum(debit) AS d, sum(credit) AS c FROM ledger_entries WHERE company_id = ${id}`); assert.ok(v.d > 0); assert.ok(Math.abs(v.d - v.c) < 0.01)
  }
})
test('sample receivables, payables and GST agree with the ledger in every company', async () => {
  const gl = (c: number, code: string) => one(`SELECT coalesce(sum(l.debit - l.credit),0)::numeric(18,2) AS v FROM ledger_entries l JOIN accounts a ON a.id = l.account_id WHERE a.company_id = $1 AND a.account_code = $2`, [c, code]).then((r) => Number(r.v))
  for (const c of [INFRA, FOOD, FURN]) {
    const onAccount = async (p: string) => Number((await one(`SELECT coalesce(sum(amount),0) AS v FROM bill_refs WHERE company_id = ${c} AND kind = 'On Account' AND ${p} IS NOT NULL`)).v)
    const inv = Number((await one(`SELECT sum(total_amount - coalesce(received_amount,0)) AS v FROM client_invoices WHERE company_id = ${c}`)).v) + (await onAccount('customer_id')), bill = Number((await one(`SELECT sum(total_amount - coalesce(paid_amount,0)) AS v FROM purchase_bills WHERE company_id = ${c}`)).v) - (await onAccount('vendor_id'))
    assert.ok(Math.abs((await gl(c, '1100')) - inv) < 0.05, `debtors ${c}`); assert.ok(Math.abs((await gl(c, '2000')) + bill) < 0.05, `creditors ${c}`)
    assert.ok((await gl(c, '1200')) >= -0.01, `input GST ${c}`); assert.ok((await gl(c, '2100')) <= 0.01, `output GST ${c}`); assert.ok((await gl(c, '1010')) > 0, `bank ${c}`)
  }
})
test('group view compares companies without mixing or editing them', async () => {
  const o = (await group('GET', '/group/overview')).data; assert.equal(o.companies.length, 3)
  for (const c of o.companies) {
    const r = await one(`SELECT sum(CASE WHEN g.nature='Income' THEN l.credit-l.debit ELSE 0 END)::numeric(18,2) AS v FROM ledger_entries l JOIN accounts a ON a.id=l.account_id JOIN account_groups g ON g.id=a.group_id WHERE a.company_id=$1 AND l.voucher_date BETWEEN $2 AND $3`, [c.id, o.range.from, o.range.to])
    assert.ok(Math.abs(Number(r.v) - c.revenue) < 0.01, c.code)
    const single = await owner('GET', `/group/company?from=${o.range.from}&to=${o.range.to}`, undefined, { 'x-company': String(c.id) }); assert.equal(single.status, 200, JSON.stringify(single.data)); assert.ok(Math.abs(single.data.profit - c.profit) < 0.01, `${c.code} profit`)
  }
  assert.ok(Math.abs(o.combined.revenue - o.companies.reduce((a: number, c: any) => a + c.revenue, 0)) < 0.01)
  const list = await group('GET', '/records/r/customers?size=100'); assert.ok(new Set(list.data.rows.map((x: any) => x.company_id__label)).size === 3)
  assert.equal((await group('POST', '/records/r/customers', { name: 'No', type: 'Dealer', status: 'Active' })).status, 409)
  for (const u of ['/analytics/statement?type=trial-balance', '/analytics/cash-flow', '/analytics/gst-summary', '/system/settings/company']) assert.equal((await group('GET', u)).status, 409, u)
})
test('an approval decided in group view stays in its own company', async () => {
  const a = await one(`SELECT id, resource, record_id FROM approvals WHERE company_id = ${FURN} AND status = 'Pending' AND type = 'Leave Request'`)
  const r = await group('POST', `/approvals/${a.id}/decide`, { action: 'Approved' }); assert.equal(r.status, 200, JSON.stringify(r.data))
  assert.equal((await one(`SELECT status FROM leaves WHERE id = $1`, [a.record_id])).status, 'Approved')
  assert.equal((await one(`SELECT company_id FROM audit_logs WHERE action = 'approve' ORDER BY id DESC LIMIT 1`)).company_id, FURN)
  assert.equal((await one(`SELECT company_id FROM approval_actions WHERE approval_id = $1 ORDER BY id DESC LIMIT 1`, [a.id])).company_id, FURN)
  const b = await one(`SELECT id FROM approvals WHERE company_id = ${FURN} AND status = 'Pending' LIMIT 1`)
  assert.ok([403, 404].includes((await food('POST', `/approvals/${b.id}/decide`, { action: 'Approved' })).status))
})
test('access follows the role held in each company', async () => {
  assert.equal((await hr('GET', '/records/r/employees')).status, 200)
  const e = await hrFood('GET', '/records/r/employees?size=100'); assert.equal(e.data.total, 14)
  for (const c of [hr, hrFood]) { assert.equal((await c('GET', '/records/r/vouchers')).status, 403); assert.equal((await c('GET', '/analytics/statement')).status, 403) }
  const o = await hr('GET', '/group/overview', undefined, { 'x-company': 'group' }); assert.equal(o.status, 200); assert.equal(o.data.finance, false); assert.equal(o.data.combined.revenue, 0)
  const f = await fin('GET', '/group/overview'); assert.equal(f.data.finance, true); assert.equal(f.data.companies.length, 3)
  assert.equal((await fin('GET', '/group/companies')).status, 403); assert.equal((await fin('GET', '/group/access')).status, 403)
})
test('only group administration manages companies, roles and cross-company access', async () => {
  for (const c of [food, infraAdmin, hr]) { assert.equal((await c('GET', '/group/companies')).status, 403); assert.equal((await c('POST', '/group/companies', {})).status, 403); assert.equal((await c('PUT', '/group/access/1', [])).status, 403) }
  assert.equal((await food('POST', '/records/r/roles', { name: 'Mine', status: 'Active' })).status, 403)
  const role = async (n: string) => (await one('SELECT id FROM roles WHERE name = $1', [n])).id
  const u = { name: 'A B', email: 'a.b@demo.example', password: 'long-password-1', status: 'Active' }
  assert.equal((await food('POST', '/records/r/users', { ...u, role_id: await role('Group Owner') })).status, 403)
  assert.equal((await owner('POST', '/records/r/users', { ...u, role_id: await role('Group Owner') })).status, 400)
  assert.equal((await group('POST', '/records/r/users', { ...u, role_id: await role('Employee') })).status, 400)
  const other = await one(`SELECT id FROM users WHERE company_id = ${FURN} LIMIT 1`)
  assert.equal((await food('PATCH', `/records/r/users/${other.id}`, { password: 'long-password-2' })).status, 404)
  // HR Manager is visible in the food company through extra access, but is owned by N.J. Infra.
  const h = await one(`SELECT id FROM users WHERE email = 'hr.manager@demo.njinfra.example'`)
  assert.equal((await food('PATCH', `/records/r/users/${h.id}`, { password: 'long-password-2' })).status, 403)
  assert.equal((await t.anon('POST', '/auth/login', { email: 'hr.manager@demo.njinfra.example', password: 'test-password-123' })).status, 200)
})
test('a new company starts with its own books and only its modules', async () => {
  const body = { name: 'Test Trading Private Limited', short_name: 'Test Trading', code: 'TTP', industry: 'trading', color: '#445566', status: 'Active', city: 'Surat', state: 'Gujarat', modules: [] }
  assert.equal((await group('POST', '/group/companies', { ...body, gstin: 'bad' })).status, 400)
  const r = await group('POST', '/group/companies', body); assert.equal(r.status, 201, JSON.stringify(r.data))
  const c = { 'x-company': String(r.data.id) }
  assert.equal((await group('POST', '/group/companies', body)).status, 409)
  assert.equal((await owner('GET', '/records/r/accounts', undefined, c)).data.total, (await one(`SELECT count(*)::int AS n FROM accounts WHERE company_id = ${FOOD}`)).n)
  assert.equal((await owner('GET', '/records/r/customers', undefined, c)).data.total, 0)
  assert.equal((await owner('GET', '/records/r/cms_posts', undefined, c)).status, 403)
  assert.equal((await owner('GET', '/analytics/statement?type=trial-balance', undefined, c)).status, 200)
  assert.equal((await owner('POST', '/records/r/customers', { name: 'First', type: 'Dealer', status: 'Active' }, c)).status, 201)
  assert.equal((await owner('GET', '/records/r/customers', undefined, c)).data.rows[0].code, 'CUS-0001')
  assert.equal((await group('PATCH', `/group/companies/${r.data.id}`, { ...body, status: 'Inactive' })).status, 200)
  assert.equal((await owner('GET', '/records/r/customers', undefined, c)).status, 403)
})
test('extra access can be given and taken away', async () => {
  const u = await one(`SELECT id FROM users WHERE email = 'accounts.manager@demo.snackeat.example'`), role = (await one(`SELECT id FROM roles WHERE name = 'Accountant'`)).id, at = { 'x-company': String(FURN) }
  assert.equal((await foodAcc('GET', '/records/r/vouchers', undefined, at)).status, 403)
  assert.equal((await group('PUT', `/group/access/${u.id}`, [{ company_id: FURN, role_id: role }])).status, 200)
  const r = await foodAcc('GET', '/auth/me', undefined, at); assert.equal(r.data.user.role, 'Accountant'); assert.equal((await foodAcc('GET', '/records/r/vouchers', undefined, at)).status, 200)
  assert.equal((await group('PUT', `/group/access/${u.id}`, [])).status, 200)
  assert.equal((await foodAcc('GET', '/records/r/vouchers', undefined, at)).status, 403)
})
test('the public website shows only its own company', async () => {
  const r = await t.anon('GET', '/public/site'); assert.equal(r.status, 200); assert.ok(r.data.projects.length); assert.ok(!JSON.stringify(r.data).includes('SNACKEAT'))
  const e = await t.anon('POST', '/public/enquiry', { name: 'T', email: 'a@b.com', type: 'Project', message: 'Hello there' }, { 'x-company': '3' }); assert.equal(e.status, 201, JSON.stringify(e.data))
  assert.equal((await one('SELECT company_id FROM enquiries WHERE code = $1 ORDER BY id DESC', [e.data.reference])).company_id, INFRA)
})
