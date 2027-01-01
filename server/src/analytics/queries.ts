import type { Queryable, Row } from '../db/client'
import { today } from '../lib/http'

export const HEAD_ACCOUNT: Record<string, string> = { '5000': 'Material', '5100': 'Labour', '5200': 'Subcontract', '5300': 'Equipment', '5400': 'Site Overheads' }
const HEADS = `('5000','5100','5200','5300','5400')`

/** Commercial position of every project, derived from the ledger and invoices. */
export const projectFinance = (q: Queryable, project = 0): Promise<Row[]> => q.query(`
  SELECT p.id, p.code, p.name, p.location, p.image, p.status, p.start_date, p.end_date, p.progress, p.planned_progress, p.contract_value, p.budget,
    c.name AS category, cu.name AS client, e.name AS manager,
    coalesce(cost.v,0) AS cost, coalesce(inv.billed,0) AS billed, coalesce(inv.gross,0) AS billed_gross, coalesce(inv.received,0) AS received,
    (p.status NOT IN ('Completed','Closed','Planning','On Hold') AND (p.status = 'Delayed' OR p.progress < p.planned_progress - 5 OR p.end_date < current_date)) AS behind
  FROM projects p
  LEFT JOIN project_categories c ON c.id = p.category_id LEFT JOIN customers cu ON cu.id = p.customer_id LEFT JOIN employees e ON e.id = p.manager_id
  LEFT JOIN (SELECT l.project_id, sum(l.debit - l.credit) AS v FROM ledger_entries l JOIN accounts a ON a.id = l.account_id WHERE a.account_code IN ${HEADS} GROUP BY 1) cost ON cost.project_id = p.id
  LEFT JOIN (SELECT project_id, sum(taxable) AS billed, sum(total_amount) AS gross, sum(received_amount) AS received FROM client_invoices WHERE status <> 'Draft' GROUP BY 1) inv ON inv.project_id = p.id
  WHERE ($1 = 0 OR p.id = $1) ORDER BY p.id`, [project])

export const monthly = (q: Queryable, from: string, to: string, project = 0): Promise<Row[]> => q.query(`
  SELECT to_char(m, 'YYYY-MM') AS month, coalesce(x.revenue,0) AS revenue, coalesce(x.expense,0) AS expense
  FROM generate_series(date_trunc('month',$1::date), least($2::date, current_date), interval '1 month') m
  LEFT JOIN (SELECT date_trunc('month', l.voucher_date) AS mm, sum(CASE WHEN g.nature = 'Income' THEN l.credit - l.debit ELSE 0 END) AS revenue, sum(CASE WHEN g.nature = 'Expense' THEN l.debit - l.credit ELSE 0 END) AS expense
    FROM ledger_entries l JOIN accounts a ON a.id = l.account_id JOIN account_groups g ON g.id = a.group_id
    WHERE l.voucher_date BETWEEN $1 AND $2 AND ($3 = 0 OR l.project_id = $3) GROUP BY 1) x ON x.mm = m ORDER BY m`, [from, to, project])

export const costByHead = async (q: Queryable, project = 0) => {
  const actual = await q.query(`SELECT a.account_code, sum(l.debit - l.credit) AS v FROM ledger_entries l JOIN accounts a ON a.id = l.account_id WHERE a.account_code IN ${HEADS} AND l.project_id IS NOT NULL AND ($1 = 0 OR l.project_id = $1) GROUP BY 1`, [project])
  const budget = await q.query(`SELECT head, sum(amount) AS v FROM project_budgets WHERE status = 'Approved' AND ($1 = 0 OR project_id = $1) GROUP BY 1`, [project])
  return ['Material', 'Labour', 'Subcontract', 'Equipment', 'Site Overheads', 'Contingency'].map((head) => ({ head, budget: budget.find((b) => b.head === head)?.v ?? 0, actual: actual.find((a) => HEAD_ACCOUNT[a.account_code] === head)?.v ?? 0 }))
}

export const stockOnHand = (q: Queryable, project = 0): Promise<Row[]> => q.query(`
  SELECT m.id AS material_id, m.code, m.name, m.unit, m.standard_rate, m.min_stock, c.name AS category, w.id AS warehouse_id, w.name AS warehouse, w.type AS store_type, s.project_id, p.name AS project, sum(v.qty) AS qty
  FROM stock_moves v JOIN materials m ON m.id = v.material_id LEFT JOIN material_categories c ON c.id = m.category_id JOIN warehouses w ON w.id = v.warehouse_id
  LEFT JOIN sites s ON s.id = w.site_id LEFT JOIN projects p ON p.id = s.project_id
  WHERE ($1 = 0 OR s.project_id = $1) GROUP BY m.id, c.name, w.id, s.project_id, p.name ORDER BY m.name, w.id`, [project])

export const lowStock = (q: Queryable): Promise<Row[]> => q.query(`
  SELECT m.id, m.code, m.name, m.unit, m.min_stock, m.standard_rate, coalesce(sum(v.qty),0) AS qty FROM materials m LEFT JOIN stock_moves v ON v.material_id = m.id
  WHERE m.status = 'Active' AND m.min_stock > 0 GROUP BY m.id HAVING coalesce(sum(v.qty),0) <= m.min_stock ORDER BY coalesce(sum(v.qty),0) / m.min_stock`)

export async function aging(q: Queryable, kind: 'receivable' | 'payable', project = 0) {
  const t = kind === 'receivable' ? { table: 'client_invoices', party: 'customers', key: 'customer_id', paid: 'received_amount', date: 'invoice_date', label: 'code' } : { table: 'purchase_bills', party: 'vendors', key: 'vendor_id', paid: 'paid_amount', date: 'bill_date', label: 'bill_no' }
  return q.query(`SELECT x.id, x.${t.label} AS number, x.${t.key} AS party_id, c.name AS party, p.name AS project, x.${t.date} AS doc_date, x.due_date, x.total_amount AS amount, x.total_amount - coalesce(x.${t.paid},0) AS outstanding, (current_date - x.due_date) AS overdue_days
    FROM ${t.table} x JOIN ${t.party} c ON c.id = x.${t.key} LEFT JOIN projects p ON p.id = x.project_id
    WHERE x.status NOT IN ('Draft','Paid') AND x.total_amount > coalesce(x.${t.paid},0) AND ($1 = 0 OR x.project_id = $1) ORDER BY x.due_date`, [project])
}

/** Closing balance per account. Debit positive for assets and expenses, credit positive otherwise. */
export const balances = (q: Queryable, from: string | null, to: string): Promise<Row[]> => q.query(`
  SELECT a.id, a.account_code, a.name, a.kind, g.name AS group_name, g.nature, g.schedule, coalesce(sum(CASE WHEN g.nature IN ('Asset','Expense') THEN l.debit - l.credit ELSE l.credit - l.debit END),0) AS balance
  FROM accounts a JOIN account_groups g ON g.id = a.group_id LEFT JOIN ledger_entries l ON l.account_id = a.id AND ($1::date IS NULL OR l.voucher_date >= $1::date) AND l.voucher_date <= $2::date
  GROUP BY a.id, g.id ORDER BY a.account_code`, [from, to])

export const range = (query: Record<string, any>) => {
  const iso = /^\d{4}-\d{2}-\d{2}$/, t = today(), y = +t.slice(0, 4) - (t.slice(5) < '04-01' ? 1 : 0)
  return { from: iso.test(query.from) ? (query.from as string) : `${y}-04-01`, to: iso.test(query.to) ? (query.to as string) : t, project: Number(query.project) || 0 }
}
