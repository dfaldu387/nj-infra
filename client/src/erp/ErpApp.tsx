import { navModules } from '@shared'
import { lazy, type ComponentType } from 'react'
import { Navigate, Route, Routes, useParams } from 'react-router'
import { useAuth } from '@/lib/auth'
import { Button, Empty } from '@/ui/core'
import ErpLayout from './layout/ErpLayout'
import { ChooseCompany } from './layout/CompanySwitcher'
import { needsCompany, useNavAccess } from './layout/Sidebar'
import { ForgotPassword, Login, ResetPassword } from './Login'
import type { PageProps } from './kit'
import { RecordPage } from './records/RecordPage'

/** Loads one named export as its own chunk. */
const page = (load: () => Promise<any>, name = 'default') => lazy(() => load().then((m) => ({ default: m[name] as ComponentType<any> })))
const Hub = page(() => import('./modules/Hub')), Gateway = page(() => import('./modules/accounts/Gateway'))
const GroupDashboard = page(() => import('./modules/group/GroupDashboard')), CompanyDashboard = page(() => import('./modules/group/CompanyDashboard')), Companies = page(() => import('./modules/group/Companies')), Access = page(() => import('./modules/group/Access'))
const books = () => import('./modules/accounts/Books'), fin = () => import('./modules/accounts/Statements'), people = () => import('./modules/people/People'), sys = () => import('./modules/system/System')
const Profile = page(sys, 'Profile')
/** Bespoke screens, keyed by the `page` value in the shared navigation map. */
const PAGES: Record<string, ComponentType<PageProps>> = {
  'settings-form': page(sys, 'SettingsForm'), permissions: page(sys, 'Permissions'), notifications: page(sys, 'Notifications'), 'cms-content': page(sys, 'CmsContent'), media: page(sys, 'Media'), integrations: page(sys, 'Integrations'), backup: page(sys, 'Backup'), audit: page(sys, 'Audit'),
  'org-chart': page(people, 'OrgChart'), directory: page(people, 'Directory'), documents: page(people, 'Documents'),
  approvals: page(() => import('./modules/Approvals')), reports: page(() => import('./modules/Reports')), 'finance-charts': page(() => import('./modules/accounts/Charts'), 'FinanceCharts'),
  'voucher-entry': page(() => import('./modules/accounts/VoucherEntry')), 'day-book': page(books, 'DayBook'), ledger: page(books, 'Ledger'), 'trial-balance': page(books, 'TrialBalance'), outstanding: page(() => import('./modules/accounts/Outstanding'), 'Outstanding'),
  reconciliation: page(fin, 'Reconciliation'), gst: page(fin, 'Gst'), statement: page(fin, 'Statement'), 'cash-flow': page(fin, 'CashFlow'),
}
const Message = ({ title, children }: { title: string; children: string }) => <div className="py-20"><Empty title={title} action={<Button to="/erp/business">Back to dashboard</Button>}>{children}</Empty></div>
const Denied = () => <Message title="You do not have access to this page">Ask your administrator to extend your role if you need it.</Message>

function ModuleRoute() {
  const { module = '', slug } = useParams(), { can, groupView } = useAuth(), allowed = useNavAccess(), mod = navModules.find((m) => m.key === module)
  if (!mod) return <Message title="Page not found">This address does not match any screen.</Message>
  if (!can(mod.key)) return <Denied />
  // Accounts opens on entry and outstanding instead of the general module page.
  if (!slug) return mod.key === 'finance' && !groupView ? <Gateway mod={mod} /> : <Hub key={mod.key} mod={mod} />
  const item = mod.items.find((i) => i.slug === slug)
  if (!item) return <Message title="Page not found">This address does not match any screen.</Message>
  if (!allowed(mod.key, item)) return <Denied />
  if (groupView && needsCompany(item)) return <ChooseCompany title={item.label} />
  const key = `${mod.key}/${slug}`
  if (item.res) return <RecordPage key={key} item={item} module={mod.key} />
  const P = PAGES[item.page!]
  return P ? <P key={key} item={item} module={mod.key} /> : <Message title="Page not found">This screen is missing.</Message>
}
const GroupOnly = ({ C }: { C: ComponentType }) => (useAuth().user!.groupAdmin ? <C /> : <Denied />)
/** Group view compares companies; an open company shows its own day. */
const Home = () => (useAuth().groupView ? <GroupDashboard /> : <CompanyDashboard />)

export default function ErpApp() {
  return (
    <Routes>
      <Route path="login" element={<Login />} /><Route path="forgot-password" element={<ForgotPassword />} /><Route path="reset-password" element={<ResetPassword />} />
      <Route element={<ErpLayout />}>
        <Route index element={<Home />} /><Route path="group" element={<Navigate to="/erp/business/group/companies" replace />} /><Route path="group/companies" element={<GroupOnly C={Companies} />} /><Route path="group/access" element={<GroupOnly C={Access} />} /><Route path="dashboard" element={<Navigate to="/erp/business" replace />} /><Route path="profile" element={<Profile />} />
        <Route path=":module" element={<ModuleRoute />} /><Route path=":module/:slug" element={<ModuleRoute />} /><Route path="*" element={<Message title="Page not found">This address does not match any screen.</Message>} />
      </Route>
    </Routes>
  )
}
