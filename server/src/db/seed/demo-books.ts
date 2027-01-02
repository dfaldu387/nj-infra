import { voucherPrefix } from '../../accounting/vouchers'
import type { VoucherType } from '@shared'
import { addDays, fyOf } from '../../lib/http'
import type { Queryable, Row } from '../client'
import { MONTHS, type Profile } from './demo-profiles'
import { ins, type rng } from './util'

export interface Books { q: Queryable; R: ReturnType<typeof rng>; t: string; p: Profile; cust: number[]; ven: number[]; employee: number }
/** A ledger is an account code, a customer (c0, c1 ...) or a supplier (v0, v1 ...). */
interface L { to: string; dr?: number; cr?: number; kind?: 'New' | 'Against'; ref?: string; due?: string }
interface V { date: string; type: VoucherType; lines: L[]; narration: string; reference?: string; source?: string; doc?: number }
const k = (x: number) => Math.round(x / 1000) * 1000, r2 = (x: number) => Math.round(x * 100) / 100

/** Loads vouchers in bulk. The database still checks that every one of them balances. */
async function load(q: Queryable, vouchers: V[], today: string, cust: number[], ven: number[]) {
  const acc = Object.fromEntries((await q.query('SELECT id, account_code AS c, name FROM accounts')).map((a) => [a.c, a]))
  const party = async (tb: string) => Object.fromEntries((await q.query(`SELECT id, name FROM ${tb}`)).map((x) => [x.id, x.name]))
  const names = { c: await party('customers'), v: await party('vendors') } as Record<string, Record<number, string>>
  const of = (to: string) => (/^\d/.test(to) ? { account_id: acc[to].id, customer_id: null, vendor_id: null, name: acc[to].name as string } : to[0] === 'c' ? { account_id: acc['1100'].id, customer_id: cust[+to.slice(1)], vendor_id: null, name: names.c[cust[+to.slice(1)]] } : { account_id: acc['2000'].id, customer_id: null, vendor_id: ven[+to.slice(1)], name: names.v[ven[+to.slice(1)]] })
  const list = vouchers.filter((v) => v.date <= today).map((v) => ({ ...v, lines: v.lines.filter((l) => l.dr || l.cr) })).filter((v) => v.lines.length).sort((a, b) => a.date.localeCompare(b.date)), n: Record<string, number> = {}
  const money = (to: string) => ['1000', '1010', '1020'].includes(to)
  const ids = await ins(q, 'vouchers', list.map((v) => {
    const main = v.lines.find((l) => /^[cv]/.test(l.to)) ?? v.lines.find((l) => !money(l.to)) ?? v.lines[0], prefix = voucherPrefix(v.type)
    return { code: `${prefix}-${String((n[prefix] = (n[prefix] ?? 0) + 1)).padStart(4, '0')}`, voucher_date: v.date, type: v.type, party: of(main.to).name, amount: r2(v.lines.reduce((a, l) => a + (l.dr ?? 0), 0)), reference: v.reference ?? null, narration: v.narration, status: 'Posted', source: v.source ?? null, source_id: v.doc ?? null }
  }))
  const lines = list.flatMap((v, i) => v.lines.map((l, position) => ({ l, row: { voucher_id: ids[i], position: position + 1, debit: r2(l.dr ?? 0), credit: r2(l.cr ?? 0), reconciled: money(l.to) && v.date < addDays(today, -20), ...of(l.to) } })))
  const lineIds = await ins(q, 'voucher_lines', lines.map(({ row: { name: _n, ...x } }) => x))
  await ins(q, 'bill_refs', lines.flatMap(({ l, row }, i) => (!/^[cv]/.test(l.to) ? [] : [{ voucher_id: row.voucher_id, line_id: lineIds[i], customer_id: row.customer_id, vendor_id: row.vendor_id, kind: l.kind ?? 'On Account', ref: l.ref ?? null, due_date: l.due ?? null, amount: r2(row.debit - row.credit) }])))
}

/** Two financial years of sales, purchases, receipts, payments and month-end entries. */
export async function seedBooks({ q, R, t, p, cust, ven, employee }: Books) {
  const day = (n: number) => addDays(t, n), late = (d: string) => Math.round((Date.parse(t) - Date.parse(d)) / 864e5)
  const V: V[] = [], invoices: Row[] = [], bills: Row[] = [], payments: (Row & { bill: number })[] = []
  const start = `${+fyOf(t).from.slice(0, 4) - 1}-04-01`, open = addDays(start, -1)
  const add = (date: string, type: VoucherType, narration: string, lines: L[], x: Partial<V> = {}) => V.push({ date, type, narration, lines, ...x })
  const pay = (date: string, to: string, amount: number, narration: string) => amount > 0 && add(date, 'Payment', narration, [{ to, dr: amount }, { to: '1010', cr: amount }])
  add(open, 'Receipt', 'Opening balance: share capital', [{ to: '1010', dr: p.capital }, { to: '3000', cr: p.capital }])
  add(open, 'Journal', 'Opening balance: plant, financed by reserves and a term loan', [{ to: '1500', dr: p.plant }, { to: '3100', cr: p.reserves }, { to: '2200', cr: p.plant - p.reserves }])
  add(start, 'Contra', 'Cash withdrawn for petty cash', [{ to: '1000', dr: 4e5 }, { to: '1010', cr: 4e5 }])

  let carry = 0, gstDue = 0
  for (let d = new Date(start + 'T00:00:00Z'), m = 0; d.toISOString().slice(0, 10) <= t; d.setUTCMonth(d.getUTCMonth() + 1), m++) {
    const mth = d.toISOString().slice(0, 7), on = (dd: number) => `${mth}-${String(dd).padStart(2, '0')}`, mon = `${MONTHS[+mth.slice(5) - 1]} ${mth.slice(0, 4)}`
    // Steady growth with a festive lift in October and November.
    const sales = p.sales * (1 + m * 0.011) * ([10, 11].includes(+mth.slice(5)) ? 1.17 : 1) * R.near(1, 0.05)
    pay(on(20), '2100', gstDue, 'GST paid for the previous month')
    let out = 0, inp = 0
    for (let n = 0; n < 3; n++) {
      const c = (m + n * 2) % cust.length, date = on([6, 15, 25][n]); if (date > t) continue
      const taxable = k(sales * [0.38, 0.34, 0.28][n]), tax = r2((taxable * p.gst) / 100), gross = r2(taxable + tax), due = addDays(date, p.customers[c][3]), age = late(due), code = `INV-${String(invoices.length + 1).padStart(4, '0')}`
      // Most customers settle within a few weeks. The fourth one is a slow payer, so every ageing column has something in it.
      const slow = c === 3, paid = slow ? (age > 100 ? gross : age > 45 ? k(gross * 0.4) : 0) : age > 35 || (age > 0 && R.next() > 0.45) ? gross : age > -8 && R.next() > 0.65 ? k(gross * 0.5) : 0
      invoices.push({ code, customer_id: cust[c], description: `${p.product[(m + n) % p.product.length]}, ${mon}`, invoice_date: date, due_date: due, taxable, tax_amount: tax, received_amount: paid, status: paid >= gross ? 'Paid' : paid ? 'Partially Paid' : due < t ? 'Overdue' : 'Sent' })
      add(date, 'Sales', `Invoice ${code}: ${p.product[(m + n) % p.product.length]}, ${mon}`, [{ to: `c${c}`, dr: gross, kind: 'New', ref: code, due }, { to: '4000', cr: taxable }, { to: '2100', cr: tax }], { reference: code, source: 'client_invoices', doc: invoices.length - 1 }); out += tax
      const rd = addDays(due, slow ? 40 : R.int(-3, 12))
      if (paid) add(rd > t ? t : rd < date ? date : rd, 'Receipt', `Received against ${code}`, [{ to: '1010', dr: paid }, { to: `c${c}`, cr: paid, kind: 'Against', ref: code }], { reference: `UTR${R.int(10000000, 99999999)}` })
    }
    for (let n = 0; n < 2; n++) {
      const v = (m + n * 2) % (ven.length - 1), date = on([4, 17][n]); if (date > t) continue
      const taxable = k(sales * p.mix[0] * [0.55, 0.45][n]), tax = r2((taxable * p.gst) / 100), gross = r2(taxable + tax), due = addDays(date, 30), paid = due < day(-20) || (due < t && R.next() > 0.5) ? gross : 0, bill_no = `${p.vendors[v][0].slice(0, 2).toUpperCase()}/${mth.slice(2).replace('-', '')}/${n + 1}`
      bills.push({ bill_no, vendor_id: ven[v], bill_date: date, due_date: due, taxable, tax_amount: tax, paid_amount: paid, status: paid ? 'Paid' : 'Unpaid' })
      add(date, 'Purchase', `Purchase bill ${bill_no}`, [{ to: '5000', dr: taxable }, { to: '1200', dr: tax }, { to: `v${v}`, cr: gross, kind: 'New', ref: bill_no, due }], { reference: bill_no, source: 'purchase_bills', doc: bills.length - 1 }); inp += tax
      if (paid) {
        const pd = addDays(due, 2) > t ? t : addDays(due, 2), reference = `UTR${R.int(10000000, 99999999)}`
        payments.push({ vendor_id: ven[v], bill: bills.length - 1, paid_on: pd, amount: paid, mode: paid > 2e6 ? 'RTGS' : 'NEFT', reference, status: 'Paid' })
        add(pd, 'Payment', `Payment of bill ${bill_no}`, [{ to: `v${v}`, dr: paid, kind: 'Against', ref: bill_no }, { to: '1010', cr: paid }], { reference, source: 'vendor_payments', doc: payments.length - 1 })
      }
    }
    // Month-end set-off; only what the output tax covers is used, the rest carries forward.
    const last = addDays(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)).toISOString().slice(0, 10), -1), used = r2(Math.min(out, inp + carry))
    if (last <= t) { add(last, 'Journal', `GST input set-off for ${mon}`, [{ to: '2100', dr: used }, { to: '1200', cr: used }]); gstDue = r2(out - used); carry = r2(inp + carry - used) } else gstDue = 0
    for (const [dd, code, share, label] of [[7, '5100', p.mix[1], 'Wages'], [12, '5200', p.mix[2], 'Outside work'], [14, '5300', p.mix[3], 'Power and fuel'], [18, '5400', p.mix[4], 'Operating overheads']] as const) pay(on(dd), code, k(sales * share * R.near(1, 0.06)), `${label}, ${mon}`)
    pay(on(1), '6000', k(p.office * 0.72), `Office salaries, ${mon}`); pay(on(10), '6100', k(p.office * 0.28 * R.near(1, 0.1)), `Rent, utilities and administration, ${mon}`)
    const interest = k(p.loan * 0.4), part = k(p.loan * 0.6), dep = k(p.plant * 0.0095)
    add(on(5), 'Payment', 'Term loan instalment with interest', [{ to: '2200', dr: part }, { to: '6200', dr: interest }, { to: '1010', cr: part + interest }])
    add(on(28), 'Journal', 'Depreciation for the month', [{ to: '6300', dr: dep }, { to: '1520', cr: dep }])
  }
  // Money that arrived or went out without a bill number yet: it stays on account until it is matched.
  const adv = k(p.sales * 0.06), sadv = k(p.sales * 0.04)
  add(day(-4), 'Receipt', 'Part payment received, bill details awaited', [{ to: '1010', dr: adv }, { to: 'c0', cr: adv }], { reference: `UTR${R.int(10000000, 99999999)}` })
  add(day(-6), 'Payment', 'Advance to supplier', [{ to: 'v1', dr: sadv }, { to: '1010', cr: sadv }], { reference: `UTR${R.int(10000000, 99999999)}` })

  const ids: Record<string, number[]> = {}
  ids.client_invoices = await ins(q, 'client_invoices', invoices)
  ids.purchase_bills = await ins(q, 'purchase_bills', bills)
  ids.vendor_payments = await ins(q, 'vendor_payments', payments.map(({ bill, ...x }) => ({ ...x, bill_id: ids.purchase_bills[bill] })))
  const EX: [string, string, number][] = [['Diesel for generator', 'Fuel', 8600], ['Printer cartridges and paper', 'Office', 4350], ['Taxi to Ahmedabad for client visit', 'Travel', 6200], ['Loading and unloading', 'Operations', 9800], ['Broadband and telephone', 'Utilities', 3540], ['Legal drafting fee', 'Professional Fees', 15000], ['Tea and guest expenses', 'Miscellaneous', 2280]]
  const expenses: Row[] = Array.from({ length: 18 }, (_, i) => { const [description, category, amount] = EX[i % EX.length]; return { expense_date: day(-i * 4 - 5), description, category, amount: k(amount * R.near(1, 0.3)) || 1000, paid_by: i % 3 ? 'Petty Cash' : 'Bank', status: i === 1 ? 'Approved' : 'Paid' } })
  expenses.push({ expense_date: day(-3), description: 'Travel for customer meeting', category: 'Travel', amount: 18400, paid_by: 'Employee', employee_id: employee, status: 'Draft' }, { expense_date: day(-2), description: 'Office chairs, two', category: 'Office', amount: 11600, paid_by: 'Bank', status: 'Draft' })
  ids.expenses = await ins(q, 'expenses', expenses)
  expenses.forEach((e, doc) => e.status === 'Paid' && add(e.expense_date, 'Payment', e.description, [{ to: e.category === 'Operations' ? '5400' : '6100', dr: e.amount }, { to: e.paid_by === 'Petty Cash' ? '1000' : '1010', cr: e.amount }], { reference: `EXP-${String(doc + 1).padStart(4, '0')}`, source: 'expenses', doc }))
  const incomes: Row[] = [['Sale of scrap', 'Scrap Sale', 46500, 'Jay Scrap Traders (Sample)', -35, 'Received'], ['Interest on fixed deposit', 'Interest', 28200, 'Sample Bank', -18, 'Received'], ['Shop rent, ground floor', 'Rent', 22000, 'Tenant (Sample)', -2, 'Received'], ['Insurance claim, transit damage', 'Insurance Claim', 64000, 'Sample Insurance', 12, 'Expected']].map(([description, category, amount, received_from, d, status]) => ({ description, category, amount, received_from, received_on: day(d as number), status }))
  ids.incomes = await ins(q, 'incomes', incomes)
  incomes.forEach((e, doc) => e.status === 'Received' && add(e.received_on, 'Receipt', `${e.description}, from ${e.received_from}`, [{ to: '1010', dr: e.amount }, { to: '4100', cr: e.amount }], { reference: `INC-${String(doc + 1).padStart(4, '0')}`, source: 'incomes', doc }))
  await load(q, V.map((v) => (v.source ? { ...v, doc: ids[v.source][v.doc!] } : v)), t, cust, ven)

  const mn = (o: number) => { const d = new Date(t + 'T00:00:00Z'); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + o); return d }
  await ins(q, 'tax_filings', [-4, -3, -2, -1, 0].flatMap((o) => { const m = mn(o), nx = mn(o + 1).toISOString().slice(0, 8), period = `${MONTHS[m.getUTCMonth()]} ${m.getUTCFullYear()}`; return [['GSTR-1', '11'], ['GSTR-3B', '20']].map(([return_type, dd]) => ({ return_type, period, due_on: nx + dd, filed_on: nx + dd < t ? addDays(nx + dd, -2) : null, acknowledgement: nx + dd < t ? 'SAMPLE-ARN' : null, status: nx + dd < t ? 'Filed' : 'Upcoming' })) }))
  // Waiting for approval: one supplier payment against a bill that is still open.
  const free = bills.findIndex((b) => b.status === 'Unpaid')
  return ins(q, 'vendor_payments', [{ vendor_id: bills[free]?.vendor_id ?? ven[0], bill_id: free < 0 ? null : ids.purchase_bills[free], paid_on: day(2), amount: free < 0 ? 50000 : k(bills[free].taxable * 0.5), mode: 'NEFT', status: 'Draft' }])
}
