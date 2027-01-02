import type { Queryable, Row } from '../db/client'
import { fyOf } from '../lib/http'
import { ACC } from './vouchers'

export type Side = 'receivable' | 'payable'
/**
 * Open bills on a date, worked out from the bill references on posted vouchers and nothing else.
 * Receivables and payables are both positive when money is owed; on-account money is negative.
 */
export const billsSql = (side: Side, where = '') => {
  const [party, table, sign] = side === 'receivable' ? ['customer_id', 'customers', ''] : ['vendor_id', 'vendors', '-']
  return `SELECT b.company_id, b.${party} AS party_id, p.name AS party, p.phone, b.ref AS number, min(v.id) FILTER (WHERE b.kind = 'New') AS voucher_id, min(v.voucher_date) FILTER (WHERE b.kind = 'New') AS doc_date, max(b.due_date) AS due_date, coalesce(${sign}sum(b.amount) FILTER (WHERE b.kind = 'New'), 0) AS amount, ${sign}sum(b.amount) AS outstanding, CASE WHEN b.ref IS NULL THEN 0 ELSE greatest(0, $1::date - max(b.due_date)) END AS overdue_days
    FROM bill_refs b JOIN vouchers v ON v.id = b.voucher_id JOIN ${table} p ON p.id = b.${party}
    WHERE v.status = 'Posted' AND v.voucher_date <= $1::date ${where} GROUP BY b.company_id, b.${party}, p.name, p.phone, b.ref HAVING sum(b.amount) <> 0`
}
export const openBills = (q: Queryable, side: Side, on: string): Promise<Row[]> => q.query(`${billsSql(side)} ORDER BY due_date NULLS LAST, number`, [on])
/** Bills of one party that can still be settled, leaving out what the voucher being edited has settled itself. */
export const partyBills = (q: Queryable, side: Side, party: number, except: number): Promise<Row[]> =>
  q.query(`${billsSql(side, `AND b.${side === 'receivable' ? 'customer_id' : 'vendor_id'} = $2 AND v.id <> $3`)} ORDER BY due_date NULLS LAST, number`, ['9999-12-31', party, except])

/** Income and expenses start again every April; earlier years sit in the Profit & Loss account. */
const fyStart = (day: string) => fyOf(day).from
const YEARLY = `('Income','Expense')`

/** Every ledger a person can choose, with its balance today. Debit is positive. */
export const ledgers = (q: Queryable, on: string): Promise<Row[]> => q.query(`
  WITH b AS (SELECT account_id, customer_id, vendor_id, sum(debit - credit) AS v FROM ledger_entries l JOIN accounts a ON a.id = l.account_id JOIN account_groups g ON g.id = a.group_id WHERE voucher_date <= $1 AND (g.nature NOT IN ${YEARLY} OR voucher_date >= $2) GROUP BY 1,2,3)
  SELECT 'a' || a.id AS key, a.id, 'account' AS of, a.name AS label, a.account_code AS code, a.kind, g.name AS grp, g.nature, NULL::numeric AS credit_days, a.status = 'Active' AND a.account_code NOT IN ('${ACC.debtors}','${ACC.creditors}') AS usable, coalesce((SELECT sum(v) FROM b WHERE b.account_id = a.id),0) AS balance FROM accounts a JOIN account_groups g ON g.id = a.group_id
  UNION ALL SELECT 'c' || c.id, c.id, 'customer', c.name, c.code, 'Customer', 'Sundry Debtors', 'Asset', c.credit_days, c.status = 'Active', coalesce((SELECT sum(v) FROM b WHERE b.customer_id = c.id),0) FROM customers c
  UNION ALL SELECT 'v' || n.id, n.id, 'vendor', n.name, n.code, 'Supplier', 'Sundry Creditors', 'Liability', NULL, n.status <> 'Inactive', coalesce((SELECT sum(v) FROM b WHERE b.vendor_id = n.id),0) FROM vendors n
  ORDER BY label`, [on, fyStart(on)])

const LEDGER_COLUMN = { a: 'account_id', c: 'customer_id', v: 'vendor_id' } as const
/** One ledger with a running balance. Particulars name the other side of each voucher. */
export async function ledger(q: Queryable, key: string, from: string, to: string) {
  const m = /^([acv])(\d{1,9})$/.exec(key)
  if (!m) return { opening: 0, rows: [], closing: 0 }
  const col = LEDGER_COLUMN[m[1] as 'a'], id = Number(m[2])
  const [o] = await q.query(`SELECT coalesce(sum(l.debit - l.credit),0) AS v FROM ledger_entries l JOIN accounts a ON a.id = l.account_id JOIN account_groups g ON g.id = a.group_id WHERE l.${col} = $1 AND l.voucher_date < $2 AND (g.nature NOT IN ${YEARLY} OR l.voucher_date >= $3)`, [id, from, fyStart(from)])
  const rows = await q.query(`SELECT l.line_id AS id, l.voucher_id, l.code, l.voucher_date, l.type, l.reference, l.narration, l.debit, l.credit, l.reconciled, $4::numeric + sum(l.debit - l.credit) OVER (ORDER BY l.voucher_date, l.voucher_id, l.line_id) AS balance,
      (SELECT string_agg(x.name, ', ' ORDER BY x.position) FROM (SELECT coalesce(c.name, n.name, a.name) AS name, o.position FROM voucher_lines o JOIN accounts a ON a.id = o.account_id LEFT JOIN customers c ON c.id = o.customer_id LEFT JOIN vendors n ON n.id = o.vendor_id WHERE o.voucher_id = l.voucher_id AND (o.debit > 0) <> (l.debit > 0)) x) AS particulars
    FROM ledger_entries l WHERE l.${col} = $1 AND l.voucher_date BETWEEN $2 AND $3 ORDER BY l.voucher_date, l.voucher_id, l.line_id`, [id, from, to, o.v])
  return { opening: o.v as number, rows, closing: (rows.at(-1)?.balance ?? o.v) as number }
}

/** Opening, movement and closing for every account, or for the parties inside one control account. */
export const trialBalance = (q: Queryable, from: string, to: string): Promise<Row[]> => q.query(`
  SELECT 'a' || a.id AS key, a.account_code AS code, a.name, g.name AS grp, g.nature, CASE a.account_code WHEN '${ACC.debtors}' THEN 'customer' WHEN '${ACC.creditors}' THEN 'vendor' END AS parties,
    coalesce(sum(l.debit - l.credit) FILTER (WHERE l.voucher_date < $1),0) AS opening, coalesce(sum(l.debit) FILTER (WHERE l.voucher_date >= $1),0) AS debit, coalesce(sum(l.credit) FILTER (WHERE l.voucher_date >= $1),0) AS credit, coalesce(sum(l.debit - l.credit),0) AS closing
  FROM accounts a JOIN account_groups g ON g.id = a.group_id LEFT JOIN ledger_entries l ON l.account_id = a.id AND l.voucher_date <= $2 AND (g.nature NOT IN ${YEARLY} OR l.voucher_date >= $3) GROUP BY a.id, g.id
  UNION ALL SELECT 'pl', '', 'Profit & Loss A/c, earlier years', 'Profit & Loss A/c', 'Equity', NULL, sum(l.debit - l.credit), 0, 0, sum(l.debit - l.credit) FROM ledger_entries l JOIN accounts a ON a.id = l.account_id JOIN account_groups g ON g.id = a.group_id WHERE g.nature IN ${YEARLY} AND l.voucher_date < $3 HAVING sum(l.debit - l.credit) <> 0
  ORDER BY code`, [from, to, fyStart(from)])
export const partyBalances = (q: Queryable, of: 'customer' | 'vendor', from: string, to: string): Promise<Row[]> => q.query(`
  SELECT '${of[0]}' || p.id AS key, p.code, p.name, coalesce(sum(l.debit - l.credit) FILTER (WHERE l.voucher_date < $1),0) AS opening, coalesce(sum(l.debit) FILTER (WHERE l.voucher_date >= $1),0) AS debit, coalesce(sum(l.credit) FILTER (WHERE l.voucher_date >= $1),0) AS credit, coalesce(sum(l.debit - l.credit),0) AS closing
  FROM ${of}s p JOIN ledger_entries l ON l.${of}_id = p.id AND l.voucher_date <= $2 GROUP BY p.id ORDER BY p.name`, [from, to])

export const dayBook = (q: Queryable, from: string, to: string, type: string): Promise<Row[]> => q.query(`SELECT id, code, voucher_date, type, party, reference, narration, amount, status, source FROM vouchers WHERE voucher_date BETWEEN $1 AND $2 AND ($3 = '' OR type = $3) ORDER BY voucher_date, id LIMIT 5000`, [from, to, type])
