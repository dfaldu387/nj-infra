import type { Action, PermissionMap } from './roles'
import { resourceAccess } from './nav'
import { resourceMap } from './registry'

/** Resources that control security: reachable only through their owning module. */
const STRICT = new Set(['users', 'roles', 'approval_rules', 'email_outbox', 'tax_rates', 'financial_years'])
/** Document access levels a role must earn, beyond module rights. */
export type Grant = true | Record<string, string>[] | false

export const can = (perms: PermissionMap, module: string, action: Action) => !!perms[module]?.includes(action)

/**
 * true  → every record; array → only records matching one of these filters
 * (e.g. HR sees only documents in the Employee category); false → no access.
 */
export function resourceGrant(perms: PermissionMap, key: string, action: Action): Grant {
  const res = resourceMap[key]
  if (!res) return false
  if (can(perms, res.module, action)) return true
  if (STRICT.has(key)) return false
  const filters: Record<string, string>[] = []
  for (const a of resourceAccess[key] ?? []) {
    if (!can(perms, a.module, action)) continue
    if (!a.filter) return true
    filters.push(a.filter)
  }
  return filters.length ? filters : false
}
