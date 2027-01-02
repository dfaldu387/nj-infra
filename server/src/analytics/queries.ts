import type { Queryable, Row } from '../db/client'
import { today } from '../lib/http'

export const monthly = (q: Queryable, from: string, to: string): Promise<Row[]> => q.query(`
  SELECT to_char(m, 'YYYY-MM') AS month, coalesce(x.revenue,0) AS revenue, coalesce(x.expense,0) AS expense
  FROM generate_series(date_trunc('month',$1::date), least($2::date, current_date), interval '1 month') m
  LEFT JOIN (SELECT date_trunc('month', l.voucher_date) AS mm, sum(CASE WHEN g.nature = 'Income' THEN l.credit - l.debit ELSE 0 END) AS revenue, sum(CASE WHEN g.nature = 'Expense' THEN l.debit - l.credit ELSE 0 END) AS expense
    FROM ledger_entries l JOIN accounts a ON a.id = l.account_id JOIN account_groups g ON g.id = a.group_id
    WHERE l.voucher_date BETWEEN $1 AND $2 GROUP BY 1) x ON x.mm = m ORDER BY m`, [from, to])

/** Closing balance per account. Debit positive for assets and expenses, credit positive otherwise. */
export const balances = (q: Queryable, from: string | null, to: string): Promise<Row[]> => q.query(`
  SELECT a.id, a.account_code, a.name, a.kind, g.name AS group_name, g.nature, g.schedule, coalesce(sum(CASE WHEN g.nature IN ('Asset','Expense') THEN l.debit - l.credit ELSE l.credit - l.debit END),0) AS balance
  FROM accounts a JOIN account_groups g ON g.id = a.group_id LEFT JOIN ledger_entries l ON l.account_id = a.id AND ($1::date IS NULL OR l.voucher_date >= $1::date) AND l.voucher_date <= $2::date
  GROUP BY a.id, g.id ORDER BY a.account_code`, [from, to])

export const range = (query: Record<string, any>) => {
  const iso = /^\d{4}-\d{2}-\d{2}$/, t = today(), y = +t.slice(0, 4) - (t.slice(5) < '04-01' ? 1 : 0)
  return { from: iso.test(query.from) ? (query.from as string) : `${y}-04-01`, to: iso.test(query.to) ? (query.to as string) : t }
}
