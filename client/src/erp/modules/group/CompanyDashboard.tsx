import { useQuery } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { api } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { date, daysUntil, inr, num, shortDate } from '@/lib/format'
import { Card, Load, MoreLink, Pill } from '@/ui/core'
import { CompanyBadge, industryLabel } from '../../layout/CompanySwitcher'
import { PageSkeleton } from '../../layout/ErpLayout'
import { EntryButtons } from '../accounts/EntryButtons'
import { MoneyCard, OutstandingCard, useAccountsHome } from '../accounts/Gateway'
import { entryUrl, useVoucherKeys } from '../accounts/lib'
import { Decide } from '../Approvals'

/** One company's day: entries and outstanding first, then people and decisions. Charts are under Reports. */
export default function CompanyDashboard() {
  const { user, can } = useAuth(), c = user!.company!, nav = useNavigate(), q = useQuery({ queryKey: ['company-overview'], queryFn: () => api.get('/group/company'), enabled: can('dashboard') }), accounts = useAccountsHome(can('finance')), enter = can('finance', 'create')
  useVoucherKeys((t) => nav(entryUrl({ type: t })), enter)
  return (
    <div className="space-y-4">
      <title>{`Dashboard | ${c.short_name}`}</title>
      <header className="flex items-center gap-4"><CompanyBadge c={c} size={52} /><div><h1 className="text-2xl font-extrabold tracking-tight">{c.short_name}</h1><p className="mt-0.5 text-sm text-muted">{industryLabel(c.industry)}. Welcome, {user!.name.split(' ')[0]}.</p></div></header>
      {enter && <EntryButtons large onPick={(t) => nav(entryUrl({ type: t }))} />}
      {can('finance') && <Load q={accounts} skeleton={<PageSkeleton />}>{(d) => <div className="grid items-start gap-4 lg:grid-cols-2 xl:grid-cols-[1fr_1fr_320px]"><OutstandingCard side="receivable" bills={d.receivable} max={5} /><OutstandingCard side="payable" bills={d.payable} max={5} /><MoneyCard rows={d.money} /></div>}</Load>}
      {can('dashboard') ? <Load q={q} skeleton={can('finance') ? <span /> : <PageSkeleton />}>{(d) => <Board d={d} />}</Load> : !can('finance') && <Card title="Your work">Use the menu to open the screens your role can use.</Card>}
    </div>
  )
}
function Board({ d }: { d: any }) {
  const { can } = useAuth()
  return (
    <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
      {can('approvals') && <Rows title="Waiting for a decision" to="/erp/business/approvals/pending" empty="Nothing is waiting.">{d.approvals.map((a: any) => <li key={a.id} className="flex items-center gap-3 px-5 py-2.5"><div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold text-navy">{a.title}</p><p className="truncate text-[13px] text-muted">{a.type}{a.amount ? `, ${inr(a.amount)}` : ''}</p></div>{a.mine ? <Decide a={a} compact /> : <Pill tone={daysUntil(a.due_on) < 0 ? 'bad' : 'neutral'}>{a.levels[a.level - 1]?.role}</Pill>}</li>)}</Rows>}
      {d.finance && <Rows title="Tax returns due" to="/erp/business/finance/tax" empty="No return is due.">{d.due.map((t: any) => { const n = daysUntil(t.due_on); return <li key={t.id} className="flex items-center justify-between gap-3 px-5 py-2.5 text-sm"><div className="min-w-0"><p className="truncate font-semibold text-navy">{t.title}</p><p className="text-[13px] text-muted">Due {shortDate(t.due_on)}</p></div><Pill tone={n < 0 ? 'bad' : n <= 7 ? 'warn' : 'neutral'}>{n < 0 ? `${-n} days late` : n === 0 ? 'Today' : `${n} days`}</Pill></li> })}</Rows>}
      {d.finance && <Card pad={false} title="This financial year" sub={`${shortDate(d.range.from)} to ${date(d.range.to)}`} action={<MoreLink to="/erp/business/finance/profit-loss">Profit and loss</MoreLink>}><Pairs rows={[['Revenue', inr(d.revenue)], ['Expenses', inr(d.expense)], [d.profit >= 0 ? 'Profit' : 'Loss', inr(Math.abs(d.profit))]]} /></Card>}
      {d.hr && <Card pad={false} title="People" action={<MoreLink to="/erp/business/hr/directory">Directory</MoreLink>}><Pairs rows={[['Employees', num(d.staff?.n ?? 0)], ['On leave today', num(d.staff?.on_leave ?? 0)], ['Serving notice', num(d.staff?.notice ?? 0)], ['Open positions', num(d.staff?.vacancies ?? 0)], ...(d.payroll?.period ? [[`Payroll, ${d.payroll.period}`, inr(d.payroll.net)] as [string, string]] : [])]} /></Card>}
      {d.notices.length > 0 && <Rows title="Notices" to="/erp/business/communication" empty="">{d.notices.map((n: any) => <li key={n.id} className="px-5 py-2.5"><p className="text-sm font-semibold text-navy">{n.title}</p><p className="line-clamp-2 text-[13px] text-muted">{n.message}</p></li>)}</Rows>}
    </div>
  )
}
const Rows = ({ title, to, empty, children }: { title: string; to: string; empty: string; children: ReactNode[] }) => <Card pad={false} title={title} action={<MoreLink to={to} />}><ul className="divide-y divide-line border-t border-line">{children}{!children.length && <li className="px-5 py-10 text-center text-sm text-muted">{empty}</li>}</ul></Card>
const Pairs = ({ rows }: { rows: [string, string][] }) => <dl className="divide-y divide-line border-t border-line">{rows.map(([l, v]) => <div key={l} className="flex justify-between px-5 py-2.5 text-sm"><dt className="text-muted">{l}</dt><dd className="tnum font-semibold text-navy">{v}</dd></div>)}</dl>
