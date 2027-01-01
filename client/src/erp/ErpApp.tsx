import { navModules } from '@shared'
import { lazy, type ComponentType } from 'react'
import { Navigate, Route, Routes, useParams } from 'react-router'
import { useAuth } from '@/lib/auth'
import { Button, Empty } from '@/ui/core'
import ErpLayout from './layout/ErpLayout'
import { useNavAccess } from './layout/Sidebar'
import { ForgotPassword, Login, ResetPassword } from './Login'
import type { PageProps } from './kit'
import { RecordPage } from './records/RecordPage'

/** Loads one named export as its own chunk. */
const page = (load: () => Promise<any>, name = 'default') => lazy(() => load().then((m) => ({ default: m[name] as ComponentType<any> })))
const Dashboard = page(() => import('./modules/Dashboard')), Hub = page(() => import('./modules/Hub')), Workspace = page(() => import('./modules/projects/Workspace')), Boq = page(() => import('./modules/sales/Boq'))
const portfolio = () => import('./modules/projects/Portfolio'), work = () => import('./modules/projects/Work'), pipe = () => import('./modules/sales/Pipeline'), sites = () => import('./modules/sites/Sites'), stock = () => import('./modules/stock/Stock'), fin = () => import('./modules/finance/Finance'), people = () => import('./modules/people/People'), sys = () => import('./modules/system/System')
const Profile = page(sys, 'Profile')
/** Bespoke screens, keyed by the `page` value in the shared navigation map. */
const PAGES: Record<string, ComponentType<PageProps>> = {
  'settings-form': page(sys, 'SettingsForm'), permissions: page(sys, 'Permissions'), notifications: page(sys, 'Notifications'), 'cms-content': page(sys, 'CmsContent'), media: page(sys, 'Media'), integrations: page(sys, 'Integrations'), backup: page(sys, 'Backup'), audit: page(sys, 'Audit'),
  'org-chart': page(people, 'OrgChart'), directory: page(people, 'Directory'), documents: page(people, 'Documents'),
  pipeline: page(pipe, 'Pipeline'), conversion: page(pipe, 'Conversion'), 'bid-comparison': page(pipe, 'BidComparison'), estimator: page(() => import('./modules/sales/Estimator')), approvals: page(() => import('./modules/Approvals')), reports: page(() => import('./modules/Reports')),
  portfolio: page(portfolio, 'Portfolio'), 'project-progress': page(portfolio, 'ProjectProgress'), 'cost-tracking': page(portfolio, 'CostTracking'), gantt: page(() => import('./modules/projects/Gantt')), wbs: page(work, 'Wbs'), 'task-board': page(work, 'TaskBoard'), calendar: page(work, 'Calendar'),
  'site-timeline': page(sites, 'SiteTimeline'), 'site-photos': page(sites, 'SitePhotos'), 'site-workforce': page(sites, 'SiteWorkforce'), biometric: page(sites, 'Biometric'), safety: page(sites, 'Safety'), 'equipment-availability': page(sites, 'EquipmentAvailability'),
  stock: page(stock, 'Stock'), 'stock-ledger': page(stock, 'StockLedger'), valuation: page(stock, 'Valuation'), 'vendor-comparison': page(stock, 'VendorComparison'), 'vendor-ledger': page(stock, 'VendorLedger'),
  ledger: page(fin, 'Ledger'), reconciliation: page(fin, 'Reconciliation'), aging: page(fin, 'Aging'), gst: page(fin, 'Gst'), statement: page(fin, 'Statement'), 'cash-flow': page(fin, 'CashFlow'), profitability: page(fin, 'Profitability'), 'progress-billing': page(fin, 'ProgressBilling'),
}
const Message = ({ title, children }: { title: string; children: string }) => <div className="py-20"><Empty title={title} action={<Button to="/erp">Back to dashboard</Button>}>{children}</Empty></div>
const Denied = () => <Message title="You do not have access to this page">Ask a Super Admin to extend your role if you need it.</Message>

function ModuleRoute() {
  const { module = '', slug } = useParams(), { can } = useAuth(), allowed = useNavAccess(), mod = navModules.find((m) => m.key === module)
  if (!mod) return <Message title="Page not found">This address does not match any screen.</Message>
  if (!can(mod.key)) return <Denied />
  if (!slug) return <Hub key={mod.key} mod={mod} />
  const item = mod.items.find((i) => i.slug === slug)
  if (!item) return <Message title="Page not found">This address does not match any screen.</Message>
  if (!allowed(mod.key, item)) return <Denied />
  const key = `${mod.key}/${slug}`
  if (item.res) return <RecordPage key={key} item={item} module={mod.key} />
  const P = PAGES[item.page!]
  return P ? <P key={key} item={item} module={mod.key} /> : <Message title="Page not found">This screen is missing.</Message>
}
const Guard = ({ module, C }: { module: string; C: ComponentType }) => (useAuth().can(module) ? <C /> : <Denied />)

export default function ErpApp() {
  return (
    <Routes>
      <Route path="login" element={<Login />} /><Route path="forgot-password" element={<ForgotPassword />} /><Route path="reset-password" element={<ResetPassword />} />
      <Route element={<ErpLayout />}>
        <Route index element={<Dashboard />} /><Route path="dashboard" element={<Navigate to="/erp" replace />} /><Route path="profile" element={<Profile />} />
        <Route path="projects/p/:id" element={<Guard module="projects" C={Workspace} />} /><Route path="tender/boq/:id" element={<Guard module="tender" C={Boq} />} />
        <Route path=":module" element={<ModuleRoute />} /><Route path=":module/:slug" element={<ModuleRoute />} /><Route path="*" element={<Message title="Page not found">This address does not match any screen.</Message>} />
      </Route>
    </Routes>
  )
}
