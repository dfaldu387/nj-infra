export const MODULES = ['dashboard', 'organization', 'hr', 'finance', 'documents', 'reports', 'approvals', 'communication', 'website', 'settings'] as const
export type ModuleKey = (typeof MODULES)[number]
export const ACTIONS = ['view', 'create', 'edit', 'delete', 'approve', 'export'] as const
export type Action = (typeof ACTIONS)[number]
export type PermissionMap = Partial<Record<string, Action[]>>

const all = [...ACTIONS]
const view: Action[] = ['view']
const ro: Action[] = ['view', 'export']
const work: Action[] = ['view', 'create', 'edit', 'export']
const own: Action[] = ['view', 'create', 'edit', 'delete', 'approve', 'export']
const every = (a: Action[], skip: string[] = []): PermissionMap =>
  Object.fromEntries(MODULES.filter((x) => !skip.includes(x)).map((x) => [x, a]))

/** Default permission matrix. Editable afterwards in Settings → Roles & Permissions. */
export const ROLES: { name: string; description: string; scope?: 'Group'; permissions: PermissionMap }[] = [
  { name: 'Group Owner', scope: 'Group', description: 'Owns the group: every company, every module', permissions: every(all) },
  { name: 'Group Master Admin', scope: 'Group', description: 'Runs the platform: companies, users, roles and settings', permissions: every(all) },
  { name: 'Group Finance Head', scope: 'Group', description: 'Sees and controls the books of every company', permissions: { dashboard: view, finance: own, documents: work, reports: ro, approvals: ['view', 'approve'], communication: view } },
  { name: 'Company Admin', description: 'Runs day-to-day administration of one company', permissions: every(all) },
  { name: 'Company Director', description: 'Company-wide visibility with approval authority', permissions: { ...every(['view', 'approve', 'export'], ['settings']) } },
  // Operational roles kept from the construction version. They reach the shared modules only, never the books or HR records.
  { name: 'Project Manager', description: 'Runs projects; files documents and follows requests', permissions: { dashboard: view, documents: work, approvals: view, communication: view } },
  { name: 'Site Engineer', description: 'Works on site; adds documents and follows requests', permissions: { dashboard: view, documents: ['view', 'create'], approvals: view, communication: view } },
  { name: 'Accounts Manager', description: 'Owns accounts, taxation, receivables and payments', permissions: { dashboard: view, finance: own, documents: work, reports: ro, approvals: ['view', 'approve'], communication: view } },
  { name: 'Accountant', description: 'Enters vouchers, bills and receipts for one company', permissions: { dashboard: view, finance: work, documents: ['view', 'create'], reports: ro, approvals: view, communication: view } },
  { name: 'Sales Manager', description: 'Looks after customers; adds documents and follows requests', permissions: { dashboard: view, documents: ['view', 'create'], approvals: view, communication: view } },
  { name: 'Purchase Manager', description: 'Looks after suppliers; files documents and follows requests', permissions: { dashboard: view, documents: work, approvals: view, communication: view } },
  { name: 'HR Manager', description: 'Owns people, attendance, payroll and recruitment', permissions: { dashboard: view, hr: own, organization: ['view', 'create', 'edit', 'export'], documents: work, reports: ro, approvals: ['view', 'approve'], communication: ['view', 'create'] } },
  { name: 'Store Manager', description: 'Looks after stores; adds documents and follows requests', permissions: { dashboard: view, documents: ['view', 'create'], approvals: view, communication: view } },
  { name: 'Employee', description: 'Basic access to notifications and announcements', permissions: { dashboard: view, communication: view } },
]
