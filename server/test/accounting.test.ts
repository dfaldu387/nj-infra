import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { boot } from './helpers'

let t: Awaited<ReturnType<typeof boot>>, acc: any, clerk: any, hr: any, adm: any, food: any
const A: Record<string, number> = {}
let cust = 0, cust2 = 0, ven = 0
const day = (n: number) => { const d = new Date(Date.now() + n * 864e5); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10) }, today = day(0)
before(async () => {
  t = await boot(); [acc, clerk, hr, adm] = await Promise.all(['Accounts Manager', 'Accountant', 'HR Manager', 'Company Admin'].map((r) => t.as(r))); food = await t.login('accounts.manager@demo.snackeat.example')
  for (const a of await t.db.query('SELECT id, account_code FROM accounts WHERE company_id = 1')) A[a.account_code] = a.id
  const add = async (k: string, b: object) => { const r = await acc('POST', `/records/r/${k}`, b); assert.equal(r.status, 201, JSON.stringify(r.data)); return r.data.id }
  cust = await add('customers', { name: 'Test Buyer', type: 'Private', credit_days: 30, status: 'Active' }); cust2 = await add('customers', { name: 'Other Buyer', type: 'Private', status: 'Active' }); ven = await add('vendors', { name: 'Test Seller', type: 'Supplier', status: 'Active' })
})
after(() => t.stop())

const post = (b: any, who = acc) => who('POST', '/accounting/vouchers', { date: today, ...b })
const ok = async (b: any) => { const r = await post(b); assert.equal(r.status, 201, JSON.stringify(r.data)); return r.data as { id: number; code: string } }
const fails = async (b: any, re: RegExp) => { const r = await post(b); assert.equal(r.status, 400, JSON.stringify(r.data)); assert.match(r.data.error + JSON.stringify(r.data.fields ?? ''), re) }
const due = async (side: 'receivable' | 'payable', party: number, q = '') => (await acc('GET', `/accounting/outstanding${q}`)).data[side].filter((x: any) => x.party_id === party)
const sale = (ref: string, gross: number, x: object = {}) => ({ type: 'Sales', lines: [{ customer_id: cust, debit: gross, bills: [{ kind: 'New', ref, due_date: day(-45), amount: gross }] }, { account_id: A['4000'], credit: gross }], date: day(-75), ...x })
const receipt = (amount: number, bills: object[], x: object = {}) => ({ type: 'Receipt', lines: [{ account_id: A['1010'], debit: amount }, { customer_id: cust, credit: amount, bills }], ...x })
/** Invariants that must hold whatever has been posted. */
async function booksAreSound() {
  const q = async (s: string) => (await t.db.query(s))[0]
  assert.equal((await q('SELECT count(*)::int AS n FROM (SELECT voucher_id FROM ledger_entries GROUP BY 1 HAVING sum(debit) <> sum(credit)) x')).n, 0, 'every voucher balances')
  assert.equal((await q(`SELECT count(*)::int AS n FROM (SELECT l.id FROM voucher_lines l JOIN vouchers v ON v.id=l.voucher_id LEFT JOIN bill_refs b ON b.line_id=l.id WHERE v.status<>'Cancelled' AND (l.customer_id IS NOT NULL OR l.vendor_id IS NOT NULL) GROUP BY l.id HAVING coalesce(sum(b.amount),0) <> l.debit-l.credit) x`)).n, 0, 'bill details add up to each party line')
  assert.equal((await q(`SELECT count(*)::int AS n FROM ledger_entries l JOIN accounts a ON a.id=l.account_id WHERE (a.account_code='1100') <> (l.customer_id IS NOT NULL) OR (a.account_code='2000') <> (l.vendor_id IS NOT NULL)`)).n, 0, 'control accounts are made of parties')
  assert.equal((await q(`SELECT count(*)::int AS n FROM client_invoices i WHERE status<>'Draft' AND coalesce(received_amount,0) <> coalesce((SELECT -sum(b.amount) FROM bill_refs b JOIN vouchers v ON v.id=b.voucher_id WHERE v.status='Posted' AND b.kind='Against' AND b.customer_id=i.customer_id AND b.ref=i.code),0)`)).n, 0, 'invoices follow their receipts')
  assert.equal((await q(`SELECT count(*)::int AS n FROM purchase_bills i WHERE coalesce(paid_amount,0) <> coalesce((SELECT sum(b.amount) FROM bill_refs b JOIN vouchers v ON v.id=b.voucher_id WHERE v.status='Posted' AND b.kind='Against' AND b.vendor_id=i.vendor_id AND b.ref=i.bill_no),0)`)).n, 0, 'bills follow their payments')
}

test('the sample books are sound', async () => {
  await booksAreSound()
  for (const id of [1, 2, 3]) {
    const bank = (await t.db.query(`SELECT min(b) AS low FROM (SELECT sum(l.debit-l.credit) OVER (ORDER BY l.voucher_date, l.line_id) AS b FROM ledger_entries l JOIN accounts a ON a.id=l.account_id WHERE a.company_id=$1 AND a.account_code='1010') x`, [id]))[0].low
    assert.ok(bank > 0, `bank of company ${id} never goes below zero, lowest ${bank}`)
    const cash = (await t.db.query(`SELECT sum(l.debit-l.credit) AS b FROM ledger_entries l JOIN accounts a ON a.id=l.account_id WHERE a.company_id=$1 AND a.account_code='1000'`, [id]))[0].b; assert.ok(cash > 0, `cash ${id}`)
  }
})
test('a voucher takes several lines and keeps its own number series', async () => {
  const v = await ok({ type: 'Payment', narration: 'Loan', lines: [{ account_id: A['2200'], debit: 1000.1 }, { account_id: A['6200'], debit: 200.2 }, { account_id: A['1010'], credit: 1200.3 }] })
  assert.match(v.code, /^PMT-\d{4}$/)
  const w = await ok({ type: 'Contra', lines: [{ account_id: A['1000'], debit: 500 }, { account_id: A['1010'], credit: 500 }] }); assert.match(w.code, /^CON-\d{4}$/)
  const got = (await acc('GET', `/accounting/vouchers/${v.id}`)).data; assert.equal(got.lines.length, 3); assert.equal(got.amount, 1200.3)
})
test('a voucher that does not balance is refused by the server and by the database', async () => {
  await fails({ type: 'Journal', lines: [{ account_id: A['6300'], debit: 100 }, { account_id: A['1520'], credit: 99.99 }] }, /difference is ₹0.01/)
  await fails({ type: 'Journal', lines: [{ account_id: A['6300'], debit: 100.005 }, { account_id: A['1520'], credit: 100.005 }] }, /two decimals/)
  await assert.rejects(t.db.tx(async (q: any) => { const [v] = await q.query(`INSERT INTO vouchers (company_id, code, voucher_date, type, amount, status) VALUES (1,'X-1','2026-12-01','Journal',10,'Posted') RETURNING id`); await q.query(`INSERT INTO voucher_lines (company_id, voucher_id, position, account_id, debit) VALUES (1,$1,1,$2,10)`, [v.id, A['6300']]) }), /does not balance/)
})
test('each type accepts only the ledgers that belong to it', async () => {
  await fails({ type: 'Contra', lines: [{ account_id: A['1000'], debit: 5 }, { account_id: A['4000'], credit: 5 }] }, /cash and bank accounts only/)
  await fails({ type: 'Journal', lines: [{ account_id: A['6100'], debit: 5 }, { account_id: A['1010'], credit: 5 }] }, /does not use cash or bank/)
  await fails({ type: 'Payment', lines: [{ account_id: A['6100'], debit: 5 }, { account_id: A['4000'], credit: 5 }] }, /cash or bank account on the credit side/)
  await fails({ type: 'Receipt', lines: [{ account_id: A['1010'], debit: 5 }, { account_id: A['1100'], credit: 5 }] }, /Choose the customer/)
  await fails({ type: 'Journal', lines: [{ account_id: A['6100'], debit: 5, credit: 5 }, { account_id: A['1520'], credit: 5 }] }, /not both/)
})
test('outstanding follows every receipt, and nothing can be settled twice', async () => {
  await ok(sale('T-1', 1180)); let [b] = await due('receivable', cust)
  assert.deepEqual([b.number, b.amount, b.outstanding, b.overdue_days], ['T-1', 1180, 1180, 45])
  const r1 = await ok(receipt(500, [{ kind: 'Against', ref: 't-1', amount: 500 }])); [b] = await due('receivable', cust); assert.equal(b.outstanding, 680)
  await fails(receipt(700, [{ kind: 'Against', ref: 'T-1', amount: 700 }]), /for ₹1,180, but ₹1,200/)
  await fails(receipt(10, [{ kind: 'Against', ref: 'NOPE', amount: 10 }]), /has no bill NOPE/)
  await fails(receipt(10, [{ kind: 'New', ref: 'T-9', amount: 10 }]), /cannot raise one/)
  await fails(receipt(10, [{ kind: 'Against', ref: 'T-1', amount: 20 }]), /add up to more/)
  await fails(sale('t-1', 50), /already entered/)
  // The receipt can be changed to settle the whole bill, leaving the rest on account.
  const put = await acc('PUT', `/accounting/vouchers/${r1.id}`, { date: today, ...receipt(1300, [{ kind: 'Against', ref: 'T-1', amount: 1180 }]) }); assert.equal(put.status, 200, JSON.stringify(put.data))
  const left = await due('receivable', cust); assert.deepEqual(left.map((x: any) => [x.number, x.outstanding]), [[null, -120]])
  // As it stood before the receipt.
  const then = await due('receivable', cust, `?on=${day(-1)}`); assert.deepEqual(then.map((x: any) => [x.number, x.outstanding, x.overdue_days]), [['T-1', 1180, 44]])
  const led = (await acc('GET', `/accounting/ledger?key=c${cust}&from=${day(-90)}`)).data; assert.equal(led.closing, -120); assert.equal(led.rows[1].particulars, 'Bank – Current Account')
  await booksAreSound()
})
test('a bill cannot disappear while money is settled against it', async () => {
  const s = await ok(sale('T-2', 300)), r = await ok(receipt(100, [{ kind: 'Against', ref: 'T-2', amount: 100 }]))
  const c = await acc('POST', `/accounting/vouchers/${s.id}/cancel`, { reason: 'typed twice' }); assert.equal(c.status, 400); assert.match(c.data.error, /settled against it/)
  assert.equal((await acc('PUT', `/accounting/vouchers/${s.id}`, sale('T-2B', 300))).status, 400)
  assert.equal((await acc('POST', `/accounting/vouchers/${r.id}/cancel`, { reason: '' })).status, 400, 'a reason is needed')
  assert.equal((await acc('POST', `/accounting/vouchers/${r.id}/cancel`, { reason: 'cheque returned' })).status, 200)
  assert.equal((await due('receivable', cust)).find((x: any) => x.number === 'T-2').outstanding, 300)
  const v = (await acc('GET', `/accounting/vouchers/${r.id}`)).data; assert.equal(v.status, 'Cancelled'); assert.equal(v.lines.length, 2, 'the entries stay on record'); assert.match(v.history[0].summary, /cheque returned/)
  assert.equal((await acc('PUT', `/accounting/vouchers/${r.id}`, { date: today, ...receipt(100, []) })).status, 400)
  assert.equal((await acc('DELETE', `/records/r/vouchers/${r.id}`)).status, 403, 'vouchers are never deleted')
  assert.equal((await acc('POST', '/records/r/vouchers', { type: 'Journal', amount: 1 })).status, 403)
  await booksAreSound()
})
test('two receipts at the same moment cannot over-settle one bill', async () => {
  await ok(sale('T-3', 1000))
  const r = await Promise.all([1, 2, 3].map(() => post(receipt(600, [{ kind: 'Against', ref: 'T-3', amount: 600 }])))); assert.deepEqual(r.map((x) => x.status).sort(), [201, 400, 400])
})
test('drafts stay out of the books until they are posted', async () => {
  const before = (await due('receivable', cust2)).length, d = await ok({ type: 'Sales', status: 'Draft', lines: [{ customer_id: cust2, debit: 90, bills: [{ kind: 'New', ref: 'D-1', amount: 90 }] }, { account_id: A['4000'], credit: 90 }] })
  assert.equal((await due('receivable', cust2)).length, before)
  assert.equal((await acc('GET', '/accounting/home')).data.drafts, 1, 'drafts are counted in the open')
  const body = { type: 'Sales', date: today, lines: [{ customer_id: cust2, debit: 90, bills: [{ kind: 'New', ref: 'D-1', amount: 90 }] }, { account_id: A['4000'], credit: 90 }] }
  assert.equal((await acc('PUT', `/accounting/vouchers/${d.id}`, body)).status, 200); assert.equal((await due('receivable', cust2)).length, before + 1)
  assert.equal((await acc('PUT', `/accounting/vouchers/${d.id}`, { ...body, status: 'Draft' })).status, 400)
})
test('entries in a closed year are refused', async () => {
  const [y] = await t.db.query(`SELECT start_date FROM financial_years WHERE company_id=1 AND status='Closed'`)
  await fails(sale('OLD', 10, { date: y.start_date }), /closed/)
  const [old] = await t.db.query(`SELECT id FROM vouchers WHERE company_id=1 AND voucher_date >= $1 AND type='Journal' ORDER BY voucher_date LIMIT 1`, [y.start_date]); assert.equal((await acc('POST', `/accounting/vouchers/${old.id}/cancel`, { reason: 'late change' })).status, 400)
})
test('an invoice writes one voucher and keeps it in step', async () => {
  const inv = { customer_id: cust2, description: 'Chairs', invoice_date: today, due_date: day(30), taxable: 1000, tax_amount: 180, status: 'Sent' }
  const { id } = (await acc('POST', '/records/r/client_invoices', inv)).data, url = `/records/r/client_invoices/${id}`, row = async () => (await acc('GET', url)).data.row
  const vouchers = () => t.db.query(`SELECT id, amount, status FROM vouchers WHERE source='client_invoices' AND source_id=$1`, [id]); let [v, ...more] = await vouchers(); assert.equal(more.length, 0); assert.equal(v.amount, 1180)
  const code = (await row()).code
  assert.equal((await acc('PUT', `/accounting/vouchers/${v.id}`, sale('X', 5))).status, 400, 'changed through the invoice only')
  await ok({ type: 'Receipt', lines: [{ account_id: A['1010'], debit: 400 }, { customer_id: cust2, credit: 400, bills: [{ kind: 'Against', ref: code, amount: 400 }] }] })
  assert.deepEqual([(await row()).received_amount, (await row()).status], [400, 'Partially Paid'])
  assert.equal((await acc('PATCH', url, { received_amount: 1180, status: 'Paid' })).status, 200); assert.deepEqual([(await row()).received_amount, (await row()).status], [400, 'Partially Paid'], 'paid amounts cannot be typed in')
  assert.equal((await acc('PATCH', url, { taxable: 200, tax_amount: 36 })).status, 400, 'below what was received')
  assert.equal((await acc('PATCH', url, { taxable: 2000, tax_amount: 360 })).status, 200); [v] = await vouchers(); assert.equal(v.amount, 2360)
  assert.equal((await acc('DELETE', url)).status, 400); assert.equal((await acc('PATCH', url, { customer_id: cust })).status, 400)
  await booksAreSound()
  const free = (await acc('POST', '/records/r/client_invoices', inv)).data.id; assert.equal((await acc('DELETE', `/records/r/client_invoices/${free}`)).status, 200)
  assert.equal((await t.db.query(`SELECT status FROM vouchers WHERE source='client_invoices' AND source_id=$1`, [free]))[0].status, 'Cancelled')
})
test('purchase bills, payments with TDS, expenses and income reach the books once', async () => {
  const bill = (await acc('POST', '/records/r/purchase_bills', { bill_no: 'S/77', vendor_id: ven, bill_date: day(-40), due_date: day(-10), taxable: 1000, tax_amount: 180 })).data.id
  assert.equal((await due('payable', ven))[0].overdue_days, 10)
  assert.equal((await acc('POST', '/records/r/purchase_bills', { bill_no: 's/77', vendor_id: ven, bill_date: today, due_date: today, taxable: 1, tax_amount: 0 })).status, 400, 'the same supplier bill cannot be entered twice')
  const pay = (await clerk('POST', '/records/r/vendor_payments', { vendor_id: ven, bill_id: bill, paid_on: today, amount: 1160, tds: 20, mode: 'NEFT', status: 'Draft' })).data.id
  const sub = await clerk('POST', `/records/r/vendor_payments/${pay}/submit`); assert.equal((await due('payable', ven))[0].outstanding, 1180, 'nothing moves before it is paid')
  assert.equal((await acc('POST', `/approvals/${sub.data.id}/decide`, { action: 'Approved' })).data.final, true)
  assert.equal((await acc('PATCH', `/records/r/vendor_payments/${pay}`, { status: 'Paid' })).status, 200)
  assert.equal((await due('payable', ven)).length, 0); assert.equal((await acc('GET', `/records/r/purchase_bills/${bill}`)).data.row.status, 'Paid')
  const n = async (s: string) => (await t.db.query(`SELECT count(*)::int AS n FROM vouchers WHERE source=$1 AND company_id=1`, [s]))[0].n, b = await n('incomes')
  assert.equal((await acc('POST', '/records/r/incomes', { received_on: today, description: 'Scrap', category: 'Scrap Sale', amount: 50, status: 'Received' })).status, 201); assert.equal(await n('incomes'), b + 1)
  await booksAreSound()
})
test('totals agree at every level', async () => {
  const q = `?from=${day(-200)}&to=${today}`, tb = (await acc('GET', `/accounting/trial-balance${q}`)).data, sum = (r: any[], k: string) => Math.round(r.reduce((a, x) => a + x[k] * 100, 0))
  assert.equal(sum(tb, 'closing'), 0); assert.equal(sum(tb, 'debit'), sum(tb, 'credit'))
  for (const [code, of, side, sign] of [['1100', 'customer', 'receivable', 1], ['2000', 'vendor', 'payable', -1]] as const) {
    const a = tb.find((x: any) => x.code === code), parties = (await acc('GET', `/accounting/party-balances/${of}${q}`)).data, open = (await acc('GET', '/accounting/outstanding')).data[side]
    assert.equal(sum(parties, 'closing'), Math.round(a.closing * 100)); assert.equal(sum(open, 'outstanding') * sign, Math.round(a.closing * 100), `${side} equals the control account`)
    const p = parties[0], led = (await acc('GET', `/accounting/ledger${q}&key=${p.key}`)).data; assert.equal(led.opening, p.opening); assert.equal(led.closing, p.closing)
  }
  const s = (await acc('GET', '/analytics/statement')).data.closing, of = (n: string) => sum(s.filter((x: any) => x.nature === n), 'balance'); assert.equal(of('Asset') - of('Liability') - of('Equity') - of('Income') + of('Expense'), 0)
  const cf = (await acc('GET', `/analytics/cash-flow${q}`)).data, cash = tb.filter((x: any) => ['1000', '1010', '1020'].includes(x.code)); assert.equal(sum(cf.rows, 'operating') + sum(cf.rows, 'investing') + sum(cf.rows, 'financing'), sum(cash, 'closing') - sum(cash, 'opening'))
  const book = (await acc('GET', `/accounting/day-book?from=${today}&to=${today}&type=Receipt`)).data; assert.ok(book.length && book.every((x: any) => x.type === 'Receipt' && x.voucher_date === today))
})
test('roles and companies stay apart', async () => {
  const j = { type: 'Journal', lines: [{ account_id: A['6300'], debit: 5 }, { account_id: A['1520'], credit: 5 }] }
  assert.equal((await post(j, hr)).status, 403); assert.equal((await hr('GET', '/accounting/outstanding')).status, 403)
  const mine = await post(j, clerk); assert.equal(mine.status, 201); assert.equal((await clerk('POST', `/accounting/vouchers/${mine.data.id}/cancel`, { reason: 'mistake' })).status, 403)
  assert.equal((await post(j, food)).status, 400, 'ledgers of another company'); assert.equal((await food('GET', `/accounting/vouchers/${mine.data.id}`)).status, 404); assert.equal((await food('POST', `/accounting/vouchers/${mine.data.id}/cancel`, { reason: 'not mine' })).status, 404)
  const [c] = await t.db.query('SELECT id FROM customers WHERE company_id=1 LIMIT 1'); const sneak = await post({ type: 'Receipt', lines: [{ account_id: A['1010'], debit: 5 }, { customer_id: c.id, credit: 5 }] }, food); assert.equal(sneak.status, 400)
  assert.equal((await food('GET', `/accounting/ledger?key=c${c.id}`)).data.rows.length, 0)
  const view = await t.as('Group Owner', 'group'); assert.equal((await view('GET', '/accounting/outstanding')).status, 409); assert.equal((await post(j, view)).status, 409)
})
test('a bill without a number takes the voucher number, and changing only a bill is recorded', async () => {
  const body = (due: string, ref = '') => ({ type: 'Sales', date: today, lines: [{ customer_id: cust, debit: 90, bills: [{ kind: 'New', ref, due_date: due, amount: 90 }] }, { account_id: A['4000'], credit: 90 }] })
  const v = await ok(body(day(5))); assert.ok((await acc('GET', '/accounting/outstanding')).data.receivable.some((b: any) => b.number === v.code && b.outstanding === 90))
  assert.equal((await acc('PUT', `/accounting/vouchers/${v.id}`, body(day(9), v.code))).status, 200)
  const [h] = (await acc('GET', `/accounting/vouchers/${v.id}`)).data.history; assert.deepEqual(Object.keys(h.changes), ['Bills']); assert.match(h.changes.Bills.to, new RegExp(day(9)))
  assert.equal((await post({ type: 'Receipt', date: today, lines: [{ account_id: A['1010'], debit: 5 }, { customer_id: cust, credit: 5, bills: [{ kind: 'Against', ref: '', amount: 5 }] }] })).status, 400)
})
test('income and expenses start again each April', async () => {
  const y = Number(today.slice(0, 4)) - (today.slice(5) < '04-01' ? 1 : 0), from = `${y}-04-01`, before = `${y}-03-31`, sum = (r: any[], k: string) => Math.round(r.reduce((a, x) => a + x[k] * 100, 0))
  const tb = (await acc('GET', `/accounting/trial-balance?from=${from}&to=${today}`)).data, yearly = tb.filter((x: any) => ['Income', 'Expense'].includes(x.nature)), old = tb.find((x: any) => x.key === 'pl')
  assert.ok(yearly.length && yearly.every((x: any) => x.opening === 0)); assert.equal(sum(tb, 'opening'), 0); assert.equal(sum(tb, 'closing'), 0)
  const s = (await acc('GET', `/analytics/statement?from=2000-04-01&to=${before}`)).data.period, of = (n: string) => sum(s.filter((x: any) => x.nature === n), 'balance')
  assert.equal(Math.round(old.opening * 100), of('Expense') - of('Income'), 'earlier profit is carried in one line')
  const sales = yearly.find((x: any) => x.nature === 'Income' && x.closing), led = (await acc('GET', `/accounting/ledger?key=${sales.key}&from=${from}&to=${today}`)).data
  assert.equal(led.opening, 0); assert.equal(led.closing, sales.closing); assert.equal((await acc('GET', '/accounting/ledgers')).data.find((l: any) => l.key === sales.key).balance, sales.closing)
})
test('matching the bank marks lines, and every change is in the history', async () => {
  const [l] = await t.db.query(`SELECT l.id, l.voucher_id FROM voucher_lines l JOIN accounts a ON a.id=l.account_id WHERE a.company_id=1 AND a.kind='Bank' AND NOT l.reconciled LIMIT 1`), [o] = await t.db.query(`SELECT l.id FROM voucher_lines l JOIN accounts a ON a.id=l.account_id WHERE a.company_id=2 AND a.kind='Bank' LIMIT 1`)
  assert.equal((await acc('POST', '/accounting/reconcile', { ids: [l.id], reconciled: true })).status, 200); assert.equal((await acc('POST', '/accounting/reconcile', { ids: [l.id, o.id], reconciled: true })).status, 400)
  const v = await ok({ type: 'Journal', narration: 'first', lines: [{ account_id: A['6300'], debit: 7 }, { account_id: A['1520'], credit: 7 }] })
  await acc('PUT', `/accounting/vouchers/${v.id}`, { type: 'Journal', date: today, narration: 'second', lines: [{ account_id: A['6300'], debit: 8 }, { account_id: A['1520'], credit: 8 }] })
  const h = (await adm('GET', `/accounting/vouchers/${v.id}`)).data.history; assert.equal(h.length, 2); assert.deepEqual(h[0].changes.Narration, { from: 'first', to: 'second' }); assert.match(h[0].changes.Entries.from, /₹7/)
})
