import { MODULES, type ModuleKey } from './roles'

/** Records shared by the whole group. Everything else belongs to exactly one company. */
export const GROUP_RESOURCES = new Set(['users', 'roles'])
export const isCompanyOwned = (key: string) => !GROUP_RESOURCES.has(key)
/** Roles with control over every company. */
export const GROUP_ADMINS = ['Group Owner', 'Group Master Admin']

/** Always on: a company cannot run without these. */
export const CORE_MODULES: ModuleKey[] = ['dashboard', 'organization', 'finance', 'hr', 'documents', 'reports', 'approvals', 'communication', 'settings']
export const OPTIONAL_MODULES = MODULES.filter((m) => !CORE_MODULES.includes(m))

/** Lines of business offered when a company is added. The type sets its first ledger names and departments. */
export const INDUSTRIES: Record<string, { label: string }> = {
  construction: { label: 'Construction & Infrastructure' }, food: { label: 'Food & Beverages' }, furniture: { label: 'Furniture & Interiors' },
  trading: { label: 'Trading & Distribution' }, services: { label: 'Professional Services' }, other: { label: 'Other' },
}

export interface CompanyRef { id: number; code: string; name: string; short_name: string; industry: string; color: string; logo: string | null; city: string | null; branches: number; role: string; role_id: number; modules: string[] }
