import type { Queryable } from '../db/client'

/** Next document number for a table, e.g. PO-0042. Must run inside a transaction. */
export async function nextCode(q: Queryable, table: string, prefix: string) {
  await q.query('SELECT pg_advisory_xact_lock(hashtext($1))', [table])
  const [r] = await q.query(`SELECT coalesce(max(substring(code from '-([0-9]{1,8})$')::int), 0) + 1 AS n FROM ${table} WHERE code LIKE $1 || '-%'`, [prefix])
  return `${prefix}-${String(r.n).padStart(4, '0')}`
}
