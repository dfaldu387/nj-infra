import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { boot } from './helpers'

let t: Awaited<ReturnType<typeof boot>>, sa: any, dir: any, acc: any, clerk: any
before(async () => { t = await boot(); [sa, dir, acc, clerk] = await Promise.all(['Group Master Admin', 'Company Director', 'Accounts Manager', 'Accountant'].map((r) => t.as(r))) })
after(() => t.stop())
const today = new Date().toISOString().slice(0, 10)

test('a large payment runs through two approval levels', async () => {
  const p = await clerk('POST', '/records/r/vendor_payments', { vendor_id: 1, paid_on: today, amount: 2500000, mode: 'RTGS', status: 'Draft' }); assert.equal(p.status, 201, JSON.stringify(p.data))
  const url = `/records/r/vendor_payments/${p.data.id}`, status = async () => (await acc('GET', url)).data.row.status
  assert.equal((await clerk('PATCH', url, { status: 'Paid' })).status, 400, 'cannot skip approval')
  const sub = await clerk('POST', `${url}/submit`); assert.equal(sub.status, 200); assert.equal((await clerk('POST', `${url}/submit`)).status, 400)
  const go = `/approvals/${sub.data.id}/decide`
  assert.equal((await clerk('POST', go, { action: 'Approved' })).status, 403, 'no self approval')
  assert.equal((await dir('POST', go, { action: 'Approved' })).status, 403, 'not the director’s level yet')
  assert.equal((await acc('POST', go, { action: 'Approved' })).data.final, false)
  assert.equal((await dir('POST', go, { action: 'Rejected' })).status, 400, 'rejection needs a comment')
  assert.equal((await dir('POST', go, { action: 'Approved', comment: 'ok' })).data.final, true); assert.equal(await status(), 'Approved')
})
test('failed writes leave nothing behind', async () => {
  const c = async () => (await sa('GET', '/records/r/purchase_bills')).data.total, a = await c()
  const [y] = await t.db.query(`SELECT start_date FROM financial_years WHERE company_id=1 AND status='Closed'`)
  assert.equal((await sa('POST', '/records/r/purchase_bills', { bill_no: 'Z1', vendor_id: 1, bill_date: y.start_date, due_date: today, taxable: 10, tax_amount: 0 })).status, 400); assert.equal(await c(), a)
})
test('records in use cannot be deleted; unused ones can', async () => {
  assert.equal((await sa('DELETE', '/records/r/customers/1')).status, 409)
  const x = await sa('POST', '/records/r/vendor_categories', { name: 'Test', status: 'Active' }); assert.equal((await sa('DELETE', `/records/r/vendor_categories/${x.data.id}`)).status, 200)
})
test('changes are written to the audit log', async () => {
  await sa('PATCH', '/records/r/customers/1', { credit_days: 77 }); const h = (await sa('GET', '/records/r/customers/1')).data.history[0]; assert.equal(h.action, 'update'); assert.equal(h.changes['Credit Days'].to, 77)
})
