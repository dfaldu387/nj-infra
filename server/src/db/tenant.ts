import { AsyncLocalStorage } from 'node:async_hooks'
import type { Queryable } from './client'

/**
 * Who a query runs for. The database enforces it through row-level security, so a query
 * that forgets to mention the company still cannot see or change another company's rows.
 */
export interface Tenant {
  /** Company that new and changed records belong to. Null in group view, which is read-only. */
  company: number | null
  /** Companies whose records may be read. */
  companies: number[]
  /** May read group-level records and manage shared users and roles. */
  group: boolean
  user: number | null
}
type Scope = Tenant | 'system'
const store = new AsyncLocalStorage<Scope>()

export const runAs = <T>(scope: Tenant, fn: () => T): T => store.run(scope, fn)
/** Bypasses company separation. Only for sign-in, setup and group administration that checks rights itself. */
export const asSystem = <T>(fn: () => T): T => store.run('system', fn)
export function currentScope(): Scope {
  const s = store.getStore()
  // Fail closed: code that lost its context must never fall back to seeing everything.
  if (!s) throw new Error('Database used without a company context.')
  return s
}

const int = (n: number) => { if (!Number.isInteger(n)) throw new Error('Invalid company context.'); return n }
export const scopeSql = (t: Tenant) =>
  `SET LOCAL ROLE nj_app; SET LOCAL app.company = '${t.company === null ? '' : int(t.company)}'; SET LOCAL app.companies = '{${t.companies.map(int).join(',')}}'; SET LOCAL app.is_group = '${t.group ? 1 : 0}'; SET LOCAL app.user_id = '${t.user === null ? '' : int(t.user)}';`

export type Exec = Queryable & { exec(sql: string): Promise<void> }
/** Switches an open transaction to one company, e.g. while loading its starting data. */
export const enterCompany = (q: Exec, company: number) => q.exec(scopeSql({ company, companies: [company], group: false, user: null }))
export const leaveCompany = (q: Exec) => q.exec('RESET ROLE')
