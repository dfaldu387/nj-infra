export const MODULES = [
  'dashboard', 'organization', 'crm', 'tender', 'projects', 'sites', 'inventory', 'procurement', 'vendors', 'workforce',
  'equipment', 'finance', 'billing', 'quality', 'hse', 'documents', 'hr', 'fleet', 'reports', 'approvals', 'communication',
  'website', 'settings',
] as const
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
export const ROLES: { name: string; description: string; permissions: PermissionMap }[] = [
  { name: 'Super Admin', description: 'Unrestricted control of the complete platform', permissions: every(all) },
  { name: 'Admin', description: 'Runs day-to-day administration across all modules', permissions: every(all) },
  { name: 'Director', description: 'Company-wide visibility with approval authority', permissions: { ...every(['view', 'approve', 'export'], ['settings']) } },
  { name: 'Project Manager', description: 'Owns project delivery, sites, quality and safety', permissions: { dashboard: view, projects: own, sites: own, tender: work, inventory: work, procurement: ['view', 'create', 'edit', 'approve', 'export'], vendors: ro, workforce: work, equipment: work, billing: work, quality: own, hse: own, documents: work, reports: ro, approvals: ['view', 'approve'], communication: view } },
  { name: 'Site Engineer', description: 'Records daily progress, materials and inspections on site', permissions: { dashboard: view, projects: view, sites: work, inventory: ['view', 'create'], workforce: ['view', 'create'], equipment: view, quality: work, hse: work, documents: ['view', 'create'], approvals: view, communication: view } },
  { name: 'Accounts Manager', description: 'Owns accounts, billing, taxation and payments', permissions: { dashboard: view, finance: own, billing: own, procurement: ro, vendors: work, projects: ro, documents: work, reports: ro, approvals: ['view', 'approve'], communication: view } },
  { name: 'Purchase Manager', description: 'Owns procurement, vendors and supply planning', permissions: { dashboard: view, procurement: own, vendors: own, inventory: work, projects: view, documents: work, reports: ro, approvals: ['view', 'approve'], communication: view } },
  { name: 'HR Manager', description: 'Owns people, attendance, payroll and recruitment', permissions: { dashboard: view, hr: own, workforce: own, organization: ['view', 'create', 'edit', 'export'], documents: work, reports: ro, approvals: ['view', 'approve'], communication: ['view', 'create'] } },
  { name: 'Store Manager', description: 'Owns warehouses, stock movement and material issue', permissions: { dashboard: view, inventory: own, procurement: ['view', 'create'], projects: view, equipment: view, documents: ['view', 'create'], approvals: view, communication: view } },
  { name: 'Employee', description: 'Basic access to notifications and announcements', permissions: { dashboard: view, communication: view } },
]
