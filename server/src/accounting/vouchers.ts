import { VOUCHER_TYPES, can, type VoucherType } from '@shared'
import { z } from 'zod'
import type { SessionUser } from '../auth/auth'
import type { Queryable, Row } from '../db/client'
import { nextCode } from '../lib/codes'
import { HttpError, bad, notFound } from '../lib/http'
import { audit } from '../system/audit'

/** Account codes from the starting chart of accounts that the system itself posts to. */
export const ACC = { cash: '1000', bank: '1010', debtors: '1100', gstInput: '1200', creditors: '2000', gstOutput: '2100', tds: '2110', revenue: '4000', otherIncome: '4100', material: '5000', overheads: '5400', office: '6100' } as const

// Money is handled as whole paise, never as fractions, so totals are exact.
const paise = (v: number) => Math.round(v * 100)
const rupees = (p: number) => p / 100
export const show = (p: number) => `₹${rupees(p).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Enter a valid date').refine((v) => !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v), 'Enter a valid date')
const amount = z.coerce.number({ error: 'Enter an amount' }).min(0, 'Amounts cannot be negative').max(1e13, 'This amount is too large').refine((v) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-4, 'Use at most two decimals')
const id = z.number().int().positive().nullish()
const text = (n: number) => z.string().trim().max(n, 'This text is too long').nullish().transform((v) => v || null)
export const voucherInput = z.object({
  type: z.enum(VOUCHER_TYPES), date: day, reference: text(100), narration: text(1000), status: z.enum(['Posted', 'Draft']).default('Posted'),
  lines: z.array(z.object({
    account_id: id, customer_id: id, vendor_id: id, debit: amount.default(0), credit: amount.default(0),
    /** New: this voucher creates the bill, named after the voucher if no number is given. Against: it settles one. Whatever is left is kept on account. */
    bills: z.array(z.object({ kind: z.enum(['New', 'Against']), ref: z.string().trim().max(100), due_date: day.nullish(), amount }).refine((b) => b.kind === 'New' || b.ref, 'Choose the bill being settled')).max(200).default([]),
  })).min(2, 'A voucher needs at least one debit and one credit').max(200),
})
export type VoucherInput = z.input<typeof voucherInput>
interface Source { source: string; id: number }

interface Touched { side: 'customer' | 'vendor'; party: number; ref: string }
const keyOf = (t: Touched) => `${t.side}|${t.party}|${t.ref}`

async function assertOpen(q: Queryable, date: string) {
  const [y] = await q.query(`SELECT name FROM financial_years WHERE status = 'Closed' AND $1::date BETWEEN start_date AND end_date`, [date])
  if (y) throw bad(`Financial year ${y.name} is closed. Reopen it in Settings before changing its entries.`, { date: 'This year is closed' })
}

/** Bills a voucher touches, so that their pending amounts can be checked and passed on. */
const touchedBy = async (q: Queryable, voucher: number): Promise<Touched[]> =>
  (await q.query('SELECT customer_id, vendor_id, ref FROM bill_refs WHERE voucher_id = $1 AND ref IS NOT NULL', [voucher])).map((b) => ({ side: b.customer_id ? 'customer' : 'vendor', party: b.customer_id ?? b.vendor_id, ref: b.ref }))

/** Every settlement must point at a bill that exists, and may never exceed it. Then the source documents follow. */
async function settle(q: Queryable, touched: Touched[]) {
  for (const t of new Map(touched.map((x) => [keyOf(x), x])).values()) {
    const [b] = await q.query(`SELECT coalesce(sum(b.amount) FILTER (WHERE b.kind='New'),0) AS made, coalesce(sum(b.amount) FILTER (WHERE b.kind='Against'),0) AS settled FROM bill_refs b JOIN vouchers v ON v.id = b.voucher_id WHERE v.status = 'Posted' AND b.${t.side}_id = $1 AND b.ref = $2`, [t.party, t.ref])
    const made = paise(b.made), settled = paise(b.settled)
    if (settled && !made) throw bad(`Bill ${t.ref} has ${show(Math.abs(settled))} settled against it, so it cannot be removed or renamed. Change those entries first.`)
    if (Math.abs(settled) > Math.abs(made) || settled * made > 0) throw bad(`Bill ${t.ref} is for ${show(Math.abs(made))}, but ${show(Math.abs(settled))} would be settled against it.`)
    const paid = rupees(Math.abs(settled))
    if (t.side === 'customer') await q.query(`UPDATE client_invoices SET received_amount = $3::numeric, status = CASE WHEN $3::numeric >= total_amount THEN 'Paid' WHEN $3::numeric > 0 THEN 'Partially Paid' WHEN due_date < current_date THEN 'Overdue' ELSE 'Sent' END WHERE customer_id = $1 AND code = $2 AND status <> 'Draft'`, [t.party, t.ref, paid])
    else await q.query(`UPDATE purchase_bills SET paid_amount = $3::numeric, status = CASE WHEN $3::numeric >= total_amount THEN 'Paid' WHEN $3::numeric > 0 THEN 'Partially Paid' ELSE 'Unpaid' END WHERE vendor_id = $1 AND bill_no = $2`, [t.party, t.ref, paid])
  }
}

const entries = async (q: Queryable, voucher: number) => (await q.query(`SELECT coalesce(c.name, n.name, a.name) AS name, l.debit, l.credit FROM voucher_lines l JOIN accounts a ON a.id = l.account_id LEFT JOIN customers c ON c.id = l.customer_id LEFT JOIN vendors n ON n.id = l.vendor_id WHERE l.voucher_id = $1 ORDER BY l.position`, [voucher])).map((l) => `${l.debit ? 'Dr' : 'Cr'} ${l.name} ${show(paise(l.debit || l.credit))}`).join('; ')

const billNotes = async (q: Queryable, voucher: number) => (await q.query(`SELECT kind, ref, due_date, abs(amount) AS amount FROM bill_refs WHERE voucher_id = $1 ORDER BY id`, [voucher])).map((b) => `${b.kind}${b.ref ? ` ${b.ref}` : ''} ${show(paise(b.amount))}${b.due_date ? ` due ${b.due_date}` : ''}`).join(', ')

/** Creates or changes a voucher. The only way anything reaches the books. */
export async function saveVoucher(q: Queryable, user: SessionUser, raw: VoucherInput, opt: { id?: number; source?: Source; ip?: string } = {}): Promise<{ id: number; code: string }> {
  const v = voucherInput.parse(raw)
  // One writer at a time per company, so two receipts can never settle the same bill twice.
  await q.query(`SELECT pg_advisory_xact_lock(hashtext('books'), app_company())`)
  const [prev] = opt.id ? await q.query('SELECT * FROM vouchers WHERE id = $1', [opt.id]) : []
  if (opt.id && !prev) throw notFound('Voucher not found.')
  if (prev && !opt.source) {
    if (prev.source) throw bad(`${prev.code} was made from another document. Change that document and this voucher follows.`)
    if (prev.status === 'Cancelled') throw bad('A cancelled voucher cannot be changed. Enter a new one.')
    if (prev.status === 'Posted' && v.status === 'Draft') throw bad('A posted voucher cannot go back to draft. Cancel it instead.')
    if (prev.type !== v.type) throw bad('The voucher type cannot be changed. Cancel this voucher and enter a new one.')
  }
  await assertOpen(q, v.date)
  if (prev) await assertOpen(q, prev.voucher_date)

  const accounts = new Map((await q.query(`SELECT a.id, a.account_code, a.name, a.kind, a.status, g.nature FROM accounts a JOIN account_groups g ON g.id = a.group_id`)).map((a) => [a.id as number, a]))
  const control = (code: string) => { const a = [...accounts.values()].find((x) => x.account_code === code); if (!a) throw bad(`The chart of accounts is missing account ${code}, which is needed here.`); return a }
  const names = async (table: 'customers' | 'vendors', ids: number[]) => new Map(ids.length ? (await q.query(`SELECT id, name FROM ${table} WHERE id = ANY($1::int[]) AND company_id = app_company()`, [ids])).map((x) => [x.id as number, x.name as string]) : [])
  const pick = (k: 'customer_id' | 'vendor_id') => v.lines.map((l) => l[k]).filter(Boolean) as number[]
  const [customers, vendors] = [await names('customers', pick('customer_id')), await names('vendors', pick('vendor_id'))]

  const lines = v.lines.map((l, i) => {
    const at = (m: string, f = 'account') => bad(`Line ${i + 1}: ${m}`, { [`lines.${i}.${f}`]: m })
    if ([l.account_id, l.customer_id, l.vendor_id].filter(Boolean).length !== 1) throw at('Choose a ledger')
    const party = l.customer_id ? customers.get(l.customer_id) : l.vendor_id ? vendors.get(l.vendor_id) : undefined
    const acc = l.customer_id ? control(ACC.debtors) : l.vendor_id ? control(ACC.creditors) : accounts.get(l.account_id!)
    if (!acc || ((l.customer_id || l.vendor_id) && !party)) throw at('This ledger does not exist in this company')
    if (l.account_id && acc.account_code === ACC.debtors) throw at('Choose the customer, not Sundry Debtors, so that the outstanding stays correct')
    if (l.account_id && acc.account_code === ACC.creditors) throw at('Choose the supplier, not Sundry Creditors, so that the outstanding stays correct')
    if (acc.status === 'Inactive') throw at(`${acc.name} is inactive`)
    const dr = paise(l.debit), cr = paise(l.credit)
    if (!dr === !cr) throw at(dr ? 'Enter a debit or a credit, not both' : 'Enter an amount', 'amount')
    const signed = dr - cr, grows = l.customer_id ? signed > 0 : signed < 0, sign = Math.sign(signed)
    if (!party && l.bills.length) throw at('Bill references belong to customers and suppliers', 'bills')
    const bills = l.bills.filter((b) => b.amount > 0).map((b) => {
      if ((b.kind === 'New') !== grows) throw at(grows ? 'This side raises a new bill; it cannot settle one' : 'This side settles bills; it cannot raise one', 'bills')
      return { kind: b.kind as string, ref: b.ref as string | null, due_date: b.kind === 'New' ? b.due_date ?? v.date : null, amount: paise(b.amount) * sign }
    })
    if (new Set(bills.map((b) => b.ref!.toLowerCase())).size !== bills.length) throw at('The same bill is listed twice', 'bills')
    const left = signed - bills.reduce((a, b) => a + b.amount, 0)
    if (left * sign < 0) throw at(`The bills add up to more than ${show(Math.abs(signed))}`, 'bills')
    if (party && left) bills.push({ kind: 'On Account', ref: null, due_date: null, amount: left })
    return { account_id: acc.id as number, customer_id: l.customer_id ?? null, vendor_id: l.vendor_id ?? null, name: party ?? (acc.name as string), kind: acc.kind as string, nature: acc.nature as string, dr, cr, bills }
  })
  const dr = lines.reduce((a, l) => a + l.dr, 0), cr = lines.reduce((a, l) => a + l.cr, 0)
  if (dr !== cr) throw bad(`Debit ${show(dr)} and credit ${show(cr)} do not match. The difference is ${show(Math.abs(dr - cr))}.`, { lines: 'Debit and credit must be equal' })

  const money = (l: (typeof lines)[number]) => l.kind === 'Cash' || l.kind === 'Bank'
  const rule: Record<VoucherType, [boolean, string]> = {
    Contra: [lines.every(money), 'A contra entry moves money between cash and bank accounts only.'],
    Payment: [lines.some((l) => money(l) && l.cr > 0), 'A payment needs a cash or bank account on the credit side.'],
    Receipt: [lines.some((l) => money(l) && l.dr > 0), 'A receipt needs a cash or bank account on the debit side.'],
    Journal: [!lines.some(money), 'A journal does not use cash or bank. Enter a payment, receipt or contra instead.'],
    Sales: [lines.some((l) => l.nature === 'Income' && l.cr > 0) && lines.some((l) => (l.customer_id || money(l)) && l.dr > 0), 'A sale needs the customer, or cash or bank, on the debit side and a sales ledger on the credit side.'],
    Purchase: [lines.some((l) => ['Expense', 'Asset'].includes(l.nature) && l.dr > 0) && lines.some((l) => (l.vendor_id || money(l)) && l.cr > 0), 'A purchase needs a purchase ledger on the debit side and the supplier, or cash or bank, on the credit side.'],
  }
  if (!rule[v.type][0]) throw bad(rule[v.type][1])

  // The ledger shown in lists: the party if there is one, otherwise the first line that is not cash or bank.
  const main = lines.find((l) => l.customer_id || l.vendor_id) ?? lines.find((l) => !money(l)) ?? lines.find((l) => l.dr > 0)!
  const code = prev?.code ?? (await nextCode(q, 'vouchers', PREFIX[v.type]))
  const touched = prev ? await touchedBy(q, prev.id) : [], before = prev ? await entries(q, prev.id) : '', billsBefore = prev ? await billNotes(q, prev.id) : ''
  const cols = { voucher_date: v.date, type: v.type, party: main.name, amount: rupees(dr), reference: v.reference, narration: v.narration, status: v.status }
  const keys = Object.keys(cols) as (keyof typeof cols)[], vals = keys.map((k) => cols[k])
  const voucher = prev
    ? (await q.query(`UPDATE vouchers SET ${keys.map((k, i) => `${k} = $${i + 2}`).join(', ')}, updated_at = now() WHERE id = $1 RETURNING id`, [prev.id, ...vals]))[0]
    : (await q.query(`INSERT INTO vouchers (${keys.join(', ')}, code, source, source_id, created_by) VALUES (${[...keys, 1, 2, 3, 4].map((_, i) => `$${i + 1}`).join(',')}) RETURNING id`, [...vals, code, opt.source?.source ?? null, opt.source?.id ?? null, user.id || null]))[0]
  if (!voucher) throw notFound('Voucher not found.')

  // A bank entry that was already matched stays matched if the same ledger still carries the same amount.
  const matched = prev ? await q.query('SELECT account_id, debit, credit FROM voucher_lines WHERE voucher_id = $1 AND reconciled', [prev.id]) : []
  if (prev) { await q.query('DELETE FROM bill_refs WHERE voucher_id = $1', [prev.id]); await q.query('DELETE FROM voucher_lines WHERE voucher_id = $1', [prev.id]) }
  for (const [i, l] of lines.entries()) {
    const same = matched.some((m) => m.account_id === l.account_id && paise(m.debit) === l.dr && paise(m.credit) === l.cr)
    const [{ id: line }] = await q.query('INSERT INTO voucher_lines (voucher_id, position, account_id, customer_id, vendor_id, debit, credit, reconciled) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id', [voucher.id, i + 1, l.account_id, l.customer_id, l.vendor_id, rupees(l.dr), rupees(l.cr), same])
    for (const b of l.bills) {
      let ref = b.kind === 'New' ? b.ref || code : b.ref
      if (ref) {
        // Typed references are matched without regard to capitals, then stored the way the bill has them.
        const [known] = await q.query(`SELECT b.ref, v.code FROM bill_refs b JOIN vouchers v ON v.id = b.voucher_id WHERE b.kind = 'New' AND b.${l.customer_id ? 'customer' : 'vendor'}_id = $1 AND lower(b.ref) = lower($2)`, [l.customer_id ?? l.vendor_id, ref])
        if (b.kind === 'New' && known) throw bad(`Bill ${known.ref} is already entered for ${l.name} in ${known.code}.`, { [`lines.${i}.bills`]: 'This bill number is already used' })
        if (b.kind === 'Against') { if (!known) throw bad(`${l.name} has no bill ${ref}.`); ref = known.ref }
      }
      await q.query('INSERT INTO bill_refs (voucher_id, line_id, customer_id, vendor_id, kind, ref, due_date, amount) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)', [voucher.id, line, l.customer_id, l.vendor_id, b.kind, ref, b.due_date, rupees(b.amount)])
    }
  }
  touched.push(...(await touchedBy(q, voucher.id)))
  if (v.status === 'Posted') await settle(q, touched)

  const after = await entries(q, voucher.id), billsAfter = await billNotes(q, voucher.id), what = `${v.type.toLowerCase()} voucher ${code}`
  const diff = Object.fromEntries(([['Date', prev?.voucher_date, v.date], ['Reference', prev?.reference, v.reference], ['Narration', prev?.narration, v.narration], ['Status', prev?.status, v.status], ['Entries', before, after], ['Bills', billsBefore, billsAfter]] as const).filter(([, a, b]) => (a ?? null) !== (b ?? null)).map(([k, from, to]) => [k, { from: from ?? null, to: to ?? null }]))
  if (!prev || Object.keys(diff).length) await audit(q, { user, action: prev ? 'update' : 'create', resource: 'vouchers', recordId: voucher.id, summary: `${prev ? 'Updated' : 'Created'} ${what} for ${show(dr)}`, changes: prev ? diff : undefined, ip: opt.ip })
  return { id: voucher.id, code }
}
const PREFIX: Record<VoucherType, string> = { Contra: 'CON', Payment: 'PMT', Receipt: 'RCT', Journal: 'JRN', Sales: 'SAL', Purchase: 'PUR' }
export const voucherPrefix = (t: VoucherType) => PREFIX[t]

/** Takes a voucher out of the books. The number, entries and reason stay on record. */
export async function cancelVoucher(q: Queryable, user: SessionUser, voucher: number, reason: string, opt: { source?: boolean; ip?: string } = {}) {
  await q.query(`SELECT pg_advisory_xact_lock(hashtext('books'), app_company())`)
  const [v] = await q.query('SELECT * FROM vouchers WHERE id = $1', [voucher])
  if (!v) throw notFound('Voucher not found.')
  if (v.status === 'Cancelled') { if (opt.source) return; throw bad('This voucher is already cancelled.') }
  if (v.source && !opt.source) throw bad(`${v.code} was made from another document. Change that document and this voucher follows.`)
  await assertOpen(q, v.voucher_date)
  const touched = await touchedBy(q, v.id)
  if (!(await q.query(`UPDATE vouchers SET status = 'Cancelled', updated_at = now() WHERE id = $1 RETURNING id`, [v.id])).length) throw notFound('Voucher not found.')
  await q.query('DELETE FROM bill_refs WHERE voucher_id = $1', [v.id])
  await settle(q, touched)
  await audit(q, { user, action: 'cancel', resource: 'vouchers', recordId: v.id, summary: `Cancelled ${v.type.toLowerCase()} voucher ${v.code}: ${reason}`, changes: { Status: { from: v.status, to: 'Cancelled' } }, ip: opt.ip })
}

// ───────────── Documents that write their own voucher
type Line = VoucherInput['lines'][number]
/** The voucher a document should have right now, or null if it is not in the books yet. */
async function wanted(q: Queryable, key: string, x: Row): Promise<VoucherInput | null> {
  const acc = async (c: string) => { const [a] = await q.query('SELECT id FROM accounts WHERE account_code = $1', [c]); if (!a) throw bad(`The chart of accounts is missing account ${c}, which is needed here.`); return a.id as number }
  const used = (ls: Line[]) => ls.filter((l) => (l.debit ?? 0) as number || (l.credit ?? 0) as number)
  switch (key) {
    case 'client_invoices': return x.status === 'Draft' ? null : { type: 'Sales', date: x.invoice_date, reference: x.code, narration: `Invoice ${x.code}: ${x.description}`, lines: used([{ customer_id: x.customer_id, debit: x.total_amount, bills: [{ kind: 'New', ref: x.code, due_date: x.due_date, amount: x.total_amount }] }, { account_id: await acc(ACC.revenue), credit: x.taxable }, { account_id: await acc(ACC.gstOutput), credit: x.tax_amount }]) }
    case 'purchase_bills': return { type: 'Purchase', date: x.bill_date, reference: x.bill_no, narration: `Purchase bill ${x.bill_no}`, lines: used([{ account_id: await acc(ACC.material), debit: x.taxable }, { account_id: await acc(ACC.gstInput), debit: x.tax_amount }, { vendor_id: x.vendor_id, credit: x.total_amount, bills: [{ kind: 'New', ref: x.bill_no, due_date: x.due_date, amount: x.total_amount }] }]) }
    case 'vendor_payments': {
      if (x.status !== 'Paid') return null
      const total = paise(x.amount) + paise(x.tds ?? 0), bills: NonNullable<Line['bills']> = []
      if (x.bill_id) {
        const [b] = await q.query('SELECT bill_no, vendor_id FROM purchase_bills WHERE id = $1', [x.bill_id])
        if (b.vendor_id !== x.vendor_id) throw bad('Some fields need attention.', { bill_id: 'This bill belongs to another supplier' })
        // What other vouchers have left open on this bill; anything above it stays on account.
        const [o] = await q.query(`SELECT coalesce(-sum(r.amount),0) AS v FROM bill_refs r JOIN vouchers v ON v.id = r.voucher_id WHERE v.status = 'Posted' AND r.vendor_id = $1 AND r.ref = $2 AND NOT (v.source IS NOT DISTINCT FROM 'vendor_payments' AND v.source_id IS NOT DISTINCT FROM $3)`, [x.vendor_id, b.bill_no, x.id])
        const use = Math.min(total, Math.max(0, paise(o.v)))
        if (use) bills.push({ kind: 'Against', ref: b.bill_no, amount: rupees(use) })
      }
      return { type: 'Payment', date: x.paid_on, reference: x.reference ?? x.code, narration: `Supplier payment ${x.code}${x.tds ? ', tax deducted at source' : ''}`, lines: used([{ vendor_id: x.vendor_id, debit: rupees(total), bills }, { account_id: await acc(x.mode === 'Cash' ? ACC.cash : ACC.bank), credit: x.amount }, { account_id: await acc(ACC.tds), credit: x.tds ?? 0 }]) }
    }
    case 'expenses': return x.status !== 'Paid' ? null : { type: 'Payment', date: x.expense_date, reference: x.code, narration: x.description, lines: [{ account_id: await acc(x.category === 'Operations' ? ACC.overheads : ACC.office), debit: x.amount }, { account_id: await acc(x.paid_by === 'Petty Cash' ? ACC.cash : ACC.bank), credit: x.amount }] }
    case 'incomes': return x.status !== 'Received' ? null : { type: 'Receipt', date: x.received_on, reference: x.code, narration: `${x.description}${x.received_from ? `, from ${x.received_from}` : ''}`, lines: [{ account_id: await acc(ACC.bank), debit: x.amount }, { account_id: await acc(ACC.otherIncome), credit: x.amount }] }
    default: return null
  }
}
export const POSTING_DOCUMENTS = new Set(['client_invoices', 'purchase_bills', 'vendor_payments', 'expenses', 'incomes'])
/** Fields that change the books. Editing anything else leaves the voucher alone, even in a closed year. */
const MATTERS: Record<string, string[]> = {
  client_invoices: ['customer_id', 'description', 'invoice_date', 'due_date', 'taxable', 'tax_amount'], purchase_bills: ['bill_no', 'vendor_id', 'bill_date', 'due_date', 'taxable', 'tax_amount'],
  vendor_payments: ['vendor_id', 'bill_id', 'paid_on', 'amount', 'mode', 'reference', 'tds'], expenses: ['expense_date', 'description', 'category', 'amount', 'paid_by'], incomes: ['received_on', 'description', 'amount', 'received_from'],
}
export async function syncDocument(q: Queryable, user: SessionUser, key: string, row: Row, prev: Row | null, ip?: string) {
  const [v] = await q.query('SELECT id, status FROM vouchers WHERE source = $1 AND source_id = $2', [key, row.id])
  const want = await wanted(q, key, row)
  if (!want) { if (v) await cancelVoucher(q, user, v.id, 'the document was taken back', { source: true, ip }); return }
  if (v?.status === 'Posted' && prev && !MATTERS[key].some((f) => String(prev[f] ?? '') !== String(row[f] ?? ''))) {
    // The status always follows the receipts and payments, whatever was chosen in the form.
    if (key === 'client_invoices' || key === 'purchase_bills') await settle(q, await touchedBy(q, v.id))
    return
  }
  await saveVoucher(q, user, want, { id: v?.id, source: { source: key, id: row.id }, ip })
}
export async function removeDocument(q: Queryable, user: SessionUser, key: string, id: number, ip?: string) {
  const [v] = await q.query('SELECT id FROM vouchers WHERE source = $1 AND source_id = $2', [key, id])
  if (v) await cancelVoucher(q, user, v.id, 'the document was deleted', { source: true, ip })
}
export const assertMay = (user: SessionUser, action: 'create' | 'edit' | 'delete') => { if (!can(user.permissions, 'finance', action)) throw new HttpError(403, 'You do not have permission to do this.') }
