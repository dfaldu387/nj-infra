import type { Resource } from '@shared'
import type { Queryable, Row } from '../db/client'
import { nextCode } from '../lib/codes'
import { bad, today } from '../lib/http'
import { getSetting, notify } from '../system/audit'

/** Account codes from the seeded chart of accounts used for automatic posting. */
export const ACC = { bank: '1010', cash: '1000', debtors: '1100', gstInput: '1200', creditors: '2000', gstOutput: '2100', tds: '2110', retentionPayable: '2020', revenue: '4000', otherIncome: '4100', material: '5000', labour: '5100', subcontract: '5200', equipment: '5300', siteOverheads: '5400', office: '6100' } as const

interface Posting { type: string; date: string; debit: string; credit: string; amount: number; project?: number | null; party?: string | null; reference?: string | null; narration: string }

export async function post(q: Queryable, p: Posting) {
  if (!(p.amount > 0)) return
  const accounts = await q.query('SELECT id, account_code FROM accounts WHERE account_code = ANY($1::text[])', [[p.debit, p.credit]])
  const id = (c: string) => accounts.find((a) => a.account_code === c)?.id
  if (!id(p.debit) || !id(p.credit)) throw bad('The chart of accounts is missing an account needed for automatic posting.')
  await q.query(`INSERT INTO vouchers (code, voucher_date, type, debit_account_id, credit_account_id, amount, project_id, party, reference, narration, status) VALUES ($10,$1,$2,$3,$4,$5,$6,$7,$8,$9,'Posted')`, [p.date, p.type, id(p.debit), id(p.credit), p.amount, p.project ?? null, p.party ?? null, p.reference ?? null, p.narration, await nextCode(q, 'vouchers', 'VCH')])
}

const name = async (q: Queryable, table: 'vendors' | 'customers' | 'materials' | 'warehouses', id: number) => (await q.query(`SELECT name FROM ${table} WHERE id = $1`, [id]))[0]?.name as string

async function stockMovement(q: Queryable, row: Row) {
  if (row.type !== 'Adjustment' && row.qty <= 0) throw bad('Some fields need attention.', { qty: 'Enter a quantity above zero' })
  if (row.type === 'Transfer' && (!row.to_warehouse_id || row.to_warehouse_id === row.warehouse_id)) throw bad('Some fields need attention.', { to_warehouse_id: 'Choose a different destination store' })
  const [{ bal }] = await q.query('SELECT coalesce(sum(qty),0) AS bal FROM stock_moves WHERE material_id = $1 AND warehouse_id = $2', [row.material_id, row.warehouse_id])
  if (bal < 0) throw bad('Some fields need attention.', { qty: `Not enough stock in this store. Available: ${(bal + Math.abs(row.qty)).toLocaleString('en-IN')}` })
  const [m] = await q.query('SELECT name, unit, min_stock, (SELECT coalesce(sum(qty),0) FROM stock_moves WHERE material_id = m.id) AS stock FROM materials m WHERE id = $1', [row.material_id])
  if (m.stock <= m.min_stock && !['Inward', 'Return'].includes(row.type) && (await getSetting(q, 'notifications')).stock !== false)
    await notify(q, { kind: 'stock', title: `${m.name} is below minimum stock`, body: `${m.stock} ${m.unit} left against a minimum of ${m.min_stock} ${m.unit}.`, link: '/erp/inventory/alerts', tone: 'warning', module: 'inventory' })
}

export async function afterCreate(q: Queryable, res: Resource, row: Row, _user: Row) {
  switch (res.key) {
    case 'stock_txns': return stockMovement(q, row)
    case 'grns': {
      if (row.status === 'Rejected') return
      const [po] = await q.query('SELECT p.project_id, p.status, p.code, (SELECT rate FROM purchase_order_items i WHERE i.parent_id = p.id AND i.material_id = $2 LIMIT 1) AS rate FROM purchase_orders p WHERE p.id = $1', [row.po_id, row.material_id])
      if (['Draft', 'Pending Approval', 'Rejected', 'Cancelled'].includes(po.status)) throw bad(`${po.code} is ${po.status.toLowerCase()}. Goods can only be received against an approved order.`)
      const [mat] = await q.query('SELECT standard_rate FROM materials WHERE id = $1', [row.material_id])
      await q.query(`INSERT INTO stock_txns (code, txn_date, type, material_id, warehouse_id, qty, rate, project_id, reference) VALUES ($8,$1,'Inward',$2,$3,$4,$5,$6,$7)`, [row.received_on, row.material_id, row.warehouse_id, row.qty, po.rate ?? mat.standard_rate, po.project_id, row.code, await nextCode(q, 'stock_txns', 'STX')])
      const [s] = await q.query(`SELECT (SELECT coalesce(sum(qty),0) FROM purchase_order_items WHERE parent_id = $1) AS ordered, (SELECT coalesce(sum(qty),0) FROM grns WHERE po_id = $1 AND status <> 'Rejected') AS received`, [row.po_id])
      await q.query('UPDATE purchase_orders SET status = $2, updated_at = now() WHERE id = $1', [row.po_id, s.received >= s.ordered ? 'Received' : 'Partially Received'])
      return
    }
    case 'purchase_bills': {
      const party = await name(q, 'vendors', row.vendor_id)
      const base = { type: 'Purchase', date: row.bill_date, project: row.project_id, party, reference: row.code, credit: ACC.creditors }
      await post(q, { ...base, debit: ACC.material, amount: row.taxable, narration: `Purchase bill ${row.bill_no}` })
      await post(q, { ...base, debit: ACC.gstInput, amount: row.tax_amount, narration: `Input GST on ${row.bill_no}` })
      return
    }
    case 'leads': return void (await notify(q, { kind: 'task', title: `New lead: ${row.title}`, body: row.company, link: `/erp/crm/leads?id=${row.id}`, module: 'crm' }))
    case 'site_issues': if (['High', 'Critical'].includes(row.severity)) await notify(q, { kind: 'task', title: `${row.severity} site issue: ${row.title}`, link: `/erp/sites/issues?id=${row.id}`, tone: 'critical', module: 'sites' }); return
    case 'incidents': return void (await notify(q, { kind: 'task', title: `${row.type} reported: ${row.title}`, link: `/erp/hse/incidents?id=${row.id}`, tone: row.type === 'Near Miss' ? 'warning' : 'critical', module: 'hse' }))
  }
  await money(q, res, {}, row)
}

export async function afterUpdate(q: Queryable, res: Resource, prev: Row, row: Row, _user: Row) {
  if (res.key === 'stock_txns') return stockMovement(q, row)
  await money(q, res, prev, row)
}

/** Posts accounting entries when a document reaches its financial event. */
async function money(q: Queryable, res: Resource, prev: Row, row: Row) {
  const became = (s: string) => row.status === s && prev.status !== s
  if (res.key === 'client_invoices') {
    const party = await name(q, 'customers', row.customer_id), base = { project: row.project_id, party, reference: row.code }
    if (row.received_amount > row.total_amount) throw bad('Some fields need attention.', { received_amount: 'Cannot exceed the invoice value' })
    if (row.status !== 'Draft' && (!prev.status || prev.status === 'Draft')) {
      await post(q, { ...base, type: 'Sales', date: row.invoice_date, debit: ACC.debtors, credit: ACC.revenue, amount: row.taxable, narration: `Invoice ${row.code}: ${row.description}` })
      await post(q, { ...base, type: 'Sales', date: row.invoice_date, debit: ACC.debtors, credit: ACC.gstOutput, amount: row.tax_amount, narration: `Output GST on ${row.code}` })
    }
    const delta = (row.received_amount ?? 0) - (prev.received_amount ?? 0)
    if (delta > 0) {
      await post(q, { ...base, type: 'Receipt', date: today(), debit: ACC.bank, credit: ACC.debtors, amount: delta, narration: `Receipt against ${row.code}` })
      await q.query('UPDATE client_invoices SET status = $2 WHERE id = $1', [row.id, row.received_amount >= row.total_amount ? 'Paid' : 'Partially Paid'])
    }
  }
  if (res.key === 'vendor_payments' && became('Paid')) {
    const party = await name(q, 'vendors', row.vendor_id)
    await post(q, { type: 'Payment', date: row.paid_on, debit: ACC.creditors, credit: row.mode === 'Cash' ? ACC.cash : ACC.bank, amount: row.amount, project: row.project_id, party, reference: row.code, narration: `Payment to ${party}` })
    await post(q, { type: 'Journal', date: row.paid_on, debit: ACC.creditors, credit: ACC.tds, amount: row.tds ?? 0, project: row.project_id, party, reference: row.code, narration: `TDS on ${row.code}` })
    if (row.bill_id) await q.query(`UPDATE purchase_bills SET paid_amount = least(total_amount, coalesce(paid_amount,0) + $2), status = CASE WHEN coalesce(paid_amount,0) + $2 >= total_amount THEN 'Paid' ELSE 'Partially Paid' END WHERE id = $1`, [row.bill_id, row.amount + (row.tds ?? 0)])
  }
  if (res.key === 'expenses' && became('Paid')) await post(q, { type: 'Payment', date: row.expense_date, debit: row.project_id ? ACC.siteOverheads : ACC.office, credit: row.paid_by === 'Petty Cash' ? ACC.cash : ACC.bank, amount: row.amount, project: row.project_id, reference: row.code, narration: row.description })
  if (res.key === 'incomes' && became('Received')) await post(q, { type: 'Receipt', date: row.received_on, debit: ACC.bank, credit: ACC.otherIncome, amount: row.amount, project: row.project_id, party: row.received_from, reference: row.code, narration: row.description })
  if (res.key === 'subcontractor_bills' && became('Approved')) {
    const party = await name(q, 'vendors', row.vendor_id), base = { type: 'Purchase', date: row.bill_date, debit: ACC.subcontract, project: row.project_id, party, reference: row.code }
    await post(q, { ...base, credit: ACC.creditors, amount: row.net_payable, narration: `Subcontract bill ${row.bill_no}` })
    await post(q, { ...base, credit: ACC.retentionPayable, amount: row.retention, narration: `Retention on ${row.bill_no}` })
    await post(q, { ...base, credit: ACC.tds, amount: row.tds, narration: `TDS on ${row.bill_no}` })
  }
  if (res.key === 'subcontractor_bills' && became('Paid')) await post(q, { type: 'Payment', date: today(), debit: ACC.creditors, credit: ACC.bank, amount: row.net_payable, project: row.project_id, party: await name(q, 'vendors', row.vendor_id), reference: row.code, narration: `Payment of ${row.bill_no}` })
  if (res.key === 'labour_wages' && became('Paid')) await post(q, { type: 'Payment', date: row.period_end, debit: ACC.labour, credit: ACC.bank, amount: row.net, project: (await q.query('SELECT project_id FROM sites WHERE id = $1', [row.site_id]))[0]?.project_id, party: await name(q, 'vendors', row.contractor_id), reference: row.code, narration: `Wages ${row.period}` })
}
