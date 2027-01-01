import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { boot } from './helpers'

let t: Awaited<ReturnType<typeof boot>>, sa: any, dir: any, pur: any, acc: any
before(async () => { t = await boot(); [sa, dir, pur, acc] = await Promise.all(['Super Admin', 'Director', 'Purchase Manager', 'Accounts Manager'].map((r) => t.as(r))) })
after(() => t.stop())
const trial = async () => (await t.db.query('SELECT sum(debit)-sum(credit) AS d FROM ledger_entries'))[0].d
const today = new Date().toISOString().slice(0, 10)

test('ledger balances and the balance sheet ties to profit', async () => {
  assert.equal(await trial(), 0)
  const s = (await sa('GET', '/analytics/statement')).data.closing, sum = (n: string) => s.filter((x: any) => x.nature === n).reduce((a: number, x: any) => a + x.balance, 0)
  assert.ok(Math.abs(sum('Asset') - sum('Liability') - sum('Equity') - sum('Income') + sum('Expense')) < 0.01)
})
test('purchase order runs through two approval levels, then receipt updates stock', async () => {
  const [m] = await t.db.query('SELECT id FROM materials ORDER BY id LIMIT 1')
  const po = await pur('POST', '/records/r/purchase_orders', { subject: 'Test', vendor_id: 1, project_id: 1, order_date: today, status: 'Draft', lines: [{ material_id: m.id, description: 'Cement', unit: 'Bag', qty: 10000, rate: 400, tax_pct: 18 }] })
  assert.equal(po.status, 201, JSON.stringify(po.data)); const id = po.data.id, get = async () => (await pur('GET', `/records/r/purchase_orders/${id}`)).data.row
  assert.equal((await get()).total_amount, 4720000)
  assert.equal((await pur('PATCH', `/records/r/purchase_orders/${id}`, { status: 'Approved' })).status, 400)
  const grn = { po_id: id, received_on: today, warehouse_id: 1, challan_no: 'T1', material_id: m.id, qty: 4000, status: 'Received' }
  assert.equal((await pur('POST', '/records/r/grns', grn)).status, 400, 'cannot receive against a draft order')
  const sub = await pur('POST', `/records/r/purchase_orders/${id}/submit`); assert.equal(sub.status, 200)
  assert.equal((await pur('POST', `/records/r/purchase_orders/${id}/submit`)).status, 400)
  const url = `/approvals/${sub.data.id}/decide`
  assert.equal((await pur('POST', url, { action: 'Approved' })).status, 403, 'no self approval')
  assert.equal((await dir('POST', url, { action: 'Approved' })).status, 403, 'not the director’s level yet')
  assert.equal((await sa('POST', url, { action: 'Approved' })).data.final, false)
  assert.equal((await dir('POST', url, { action: 'Rejected' })).status, 400, 'rejection needs a comment')
  assert.equal((await dir('POST', url, { action: 'Approved', comment: 'ok' })).data.final, true)
  assert.equal((await get()).status, 'Approved')
  const stock = async () => (await t.db.query('SELECT sum(qty) AS q FROM stock_moves WHERE material_id=$1 AND warehouse_id=1', [m.id]))[0].q
  const before = await stock(); const g = await pur('POST', '/records/r/grns', grn); assert.equal(g.status, 201, JSON.stringify(g.data)); assert.equal(await stock(), before + 4000); assert.equal((await get()).status, 'Partially Received')
})
test('stock cannot go negative', async () => {
  const r = await sa('POST', '/records/r/stock_txns', { txn_date: today, type: 'Issue', material_id: 1, warehouse_id: 1, qty: 9999999 }); assert.equal(r.status, 400); assert.match(r.data.fields.qty, /Available/)
})
test('invoices and payments post balanced entries', async () => {
  const n = async () => (await t.db.query('SELECT count(*)::int AS n FROM vouchers'))[0].n, a = await n()
  const inv = await acc('POST', '/records/r/client_invoices', { customer_id: 1, project_id: 1, description: 'T', invoice_date: today, due_date: today, taxable: 1000, tax_amount: 180, status: 'Sent' }); assert.equal(inv.status, 201); assert.equal(await n(), a + 2)
  assert.equal((await acc('PATCH', `/records/r/client_invoices/${inv.data.id}`, { received_amount: 5000 })).status, 400)
  assert.equal((await acc('PATCH', `/records/r/client_invoices/${inv.data.id}`, { received_amount: 1180 })).status, 200)
  assert.equal((await acc('GET', `/records/r/client_invoices/${inv.data.id}`)).data.row.status, 'Paid'); assert.equal(await n(), a + 3); assert.equal(await trial(), 0)
})
test('failed writes leave nothing behind', async () => {
  const c = async () => (await sa('GET', '/records/r/boqs')).data.total, a = await c()
  assert.equal((await sa('POST', '/records/r/boqs', { title: 'X', status: 'Draft', lines: [{ description: 'no item number' }] })).status, 400); assert.equal(await c(), a)
})
test('records in use cannot be deleted; unused ones can', async () => {
  assert.equal((await sa('DELETE', '/records/r/projects/1')).status, 409)
  const x = await sa('POST', '/records/r/units', { name: 'Test', symbol: 'T', status: 'Active' }); assert.equal((await sa('DELETE', `/records/r/units/${x.data.id}`)).status, 200)
})
test('a won lead becomes a customer', async () => {
  const r = await sa('POST', '/records/leads/5/convert'); assert.equal(r.status, 200, JSON.stringify(r.data)); assert.equal((await sa('GET', '/records/r/leads/5')).data.row.status, 'Won')
})
test('changes are written to the audit log', async () => {
  await sa('PATCH', '/records/r/projects/1', { progress: 65 }); const h = (await sa('GET', '/records/r/projects/1')).data.history[0]; assert.equal(h.action, 'update'); assert.equal(h.changes['Physical Progress'].to, 65)
})
