import { AGE_BUCKETS } from '@shared'
import { useQuery } from '@tanstack/react-query'
import { ArrowRight, Building2, ClipboardCheck, Users, type LucideIcon } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { api } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { switchCompany } from '@/lib/company'
import { date, daysUntil, inr, monthLabel, num, shortDate } from '@/lib/format'
import { Columns, HBars, SERIES } from '@/ui/charts'
import { Card, Load, MoreLink, Pill, Segmented, cx } from '@/ui/core'
import { CompanyBadge, industryLabel } from '../../layout/CompanySwitcher'
import { PageSkeleton } from '../../layout/ErpLayout'
import { Decide } from '../Approvals'
import { PeriodPicker, usePeriod } from './period'

const add = (rows: any[], k: string) => rows.reduce((a, r) => a + (Number(r[k]) || 0), 0)
const pct = (a: number, b: number) => (b ? (a / b) * 100 : 0)

/** Blue, orange and green already mean companies on this page, so other charts stay neutral. */
const NEUTRAL = ['#3D5F84', '#9FB2C6']

export default function GroupDashboard() {
  const { user, group } = useAuth(), p = usePeriod()
  const q = useQuery({ queryKey: ['group-overview', p.range], queryFn: () => api.get('/group/overview', p.range), placeholderData: (x) => x })
  return (
    <div>
      <title>{`Group dashboard | ${group?.name ?? 'N J GROUP'} ERP`}</title>
      <header className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div><h1 className="text-2xl font-extrabold tracking-tight">{group?.name ?? 'Group'} overview</h1><p className="mt-1 text-sm text-muted">Welcome, {user!.name.split(' ')[0]}. Every company, side by side.</p></div>
        <PeriodPicker {...p} />
      </header>
      <Load q={q} skeleton={<PageSkeleton />}>{(d) => <Board d={d} dim={q.isPlaceholderData} />}</Load>
    </div>
  )
}

function Board({ d, dim }: { d: any; dim: boolean }) {
  const { can } = useAuth(), [off, setOff] = useState<number[]>([]), [metric, setMetric] = useState<'revenue' | 'expense' | 'profit'>('revenue')
  const all: any[] = d.companies, cs = all.filter((c) => !off.includes(c.id)), ids = new Set(cs.map((c) => c.id)), t = (k: string) => add(cs, k)
  // Colour belongs to the company, so hiding one never repaints the others.
  const colour = (id: number) => SERIES[all.findIndex((c) => c.id === id)] ?? '#8594A5'
  const months = useMemo(() => {
    const m: Record<string, any> = {}
    for (const r of d.months) { const x = (m[r.month] ??= { month: r.month }); x[`c${r.company_id}`] = metric === 'profit' ? r.revenue - r.expense : r[metric] }
    return Object.values(m)
  }, [d.months, metric])
  const age = (kind: string) => [...AGE_BUCKETS].map((b) => ({ bucket: b, amount: add(d.ageing.filter((x: any) => x.kind === kind && x.bucket === b && ids.has(x.company_id)), 'amount') }))
  const recv = age('receivable'), pay = age('payable'), ageing = recv.map((r, i) => ({ bucket: r.bucket, receivable: r.amount, payable: pay[i].amount }))
  const costs = Object.entries((d.categories as any[]).filter((x) => ids.has(x.company_id)).reduce<Record<string, number>>((a, x) => ({ ...a, [x.name]: (a[x.name] ?? 0) + x.amount }), {})).map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value)
  const margin = pct(t('profit'), t('revenue')), top = Math.max(1, ...cs.map((c) => c.revenue))
  return (
    <div className={cx('space-y-4 transition-opacity', dim && 'opacity-60')}>
      {all.length > 1 && <div className="no-print flex flex-wrap items-center gap-2" role="group" aria-label="Companies included">{all.map((c) => { const on = ids.has(c.id); return <button key={c.id} type="button" aria-pressed={on} disabled={on && cs.length === 1} onClick={() => setOff(on ? [...off, c.id] : off.filter((x) => x !== c.id))} className={cx('flex items-center gap-2 rounded-full border px-3 py-1.5 text-[13px] font-semibold transition', on ? 'border-line bg-white text-navy' : 'border-dashed border-faint text-muted line-through')}><span className="size-2.5 rounded-sm" style={{ background: on ? colour(c.id) : '#C3CCD7' }} />{c.short_name}</button> })}<span className="text-[13px] text-muted">{cs.length === all.length ? 'All companies included' : `${cs.length} of ${all.length} included`}</span></div>}

      <section className="overflow-hidden rounded-2xl bg-navy text-white shadow-card">
        <div className={cx('grid gap-px bg-white/10', d.finance ? 'lg:grid-cols-[1.35fr_1fr]' : '')}>
          {d.finance && <div className="flex flex-col bg-navy p-6 md:p-7">
            <p className="text-sm text-white/70">Combined revenue, {shortDate(d.range.from)} to {date(d.range.to)}</p>
            <p className="tnum mt-2 font-display text-[clamp(2.4rem,5vw,3.6rem)] leading-none font-extrabold tracking-tight">{inr(t('revenue'))}</p><div className="h-8" />
            <div className="mt-auto flex h-2.5 gap-0.5 overflow-hidden rounded" role="img" aria-label="Share of revenue by company">{cs.map((c) => <span key={c.id} style={{ width: `${pct(c.revenue, t('revenue'))}%`, background: colour(c.id) }} />)}</div>
            <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-1.5 text-[13px] text-white/80">{cs.map((c) => <li key={c.id} className="flex items-center gap-2"><span className="size-2.5 rounded-sm" style={{ background: colour(c.id) }} />{c.short_name}<b className="tnum text-white">{num(pct(c.revenue, t('revenue')), 0)}%</b></li>)}</ul>
          </div>}
          <dl className={cx('grid grid-cols-2 gap-px bg-white/10', !d.finance && 'md:grid-cols-4')}>
            {d.finance ? <><Big label="Combined expenses" value={inr(t('expense'))} note={`${num(pct(t('expense'), t('revenue')), 0)}% of revenue`} /><Big label="Combined profit" value={inr(t('profit'))} note={`${num(margin, 1)}% margin`} accent /><Big label="Cash and bank" value={inr(t('cash'))} note="All company accounts" /><Big label="Loans outstanding" value={inr(t('loans'))} note={`GST payable ${inr(t('gst'))}`} /></>
              : <><Big label="Companies" value={cs.length} note="You can open" /><Big label="Employees" value={num(t('employees'))} note={`${t('joined')} joined in 90 days`} /><Big label="On leave" value={t('onLeave')} note="Marked today" /><Big label="Last payroll" value={inr(t('payroll'))} note="Net pay, all companies" accent /></>}
          </dl>
        </div>
      </section>

      <div className="grid gap-3 sm:grid-cols-3">
        {d.finance && <><Kpi icon={Building2} label="Companies" value={cs.length} note={[...new Set(cs.map((c) => industryLabel(c.industry)))].length + ' lines of business'} to={undefined} />
        <Kpi icon={Users} label="Employees" value={num(t('employees'))} note={t('payroll') ? `Last payroll ${inr(t('payroll'))}` : `${t('onLeave')} on leave`} to={can('hr') ? '/erp/business/hr/employees' : undefined} /></>}
        {can('approvals') && <Kpi icon={ClipboardCheck} label="Pending approvals" value={t('approvals')} note={t('approvals') ? 'Waiting for a decision' : 'Nothing waiting'} to="/erp/business/approvals/pending" />}
      </div>

      <Card pad={false} title="Company performance" sub="Open a company to see its own books and people">
        <div className="overflow-x-auto border-t border-line"><table className="w-full min-w-[980px] text-sm"><thead><tr className="bg-paper text-left text-[13px] text-muted"><th className="px-5 py-2.5 font-semibold">Company</th>{d.finance && <><th className="w-[18%] px-3 font-semibold">Revenue</th><th className="px-3 text-right font-semibold">Profit</th><th className="px-3 text-right font-semibold whitespace-nowrap">Cash and bank</th><th className="px-3 text-right font-semibold">Receivable</th><th className="px-3 text-right font-semibold">Payable</th></>}<th className="px-3 text-right font-semibold">People</th><th className="px-3 text-right font-semibold">Approvals</th><th className="w-12"><span className="sr-only">Open</span></th></tr></thead>
          <tbody>{cs.map((c) => <tr key={c.id} onClick={() => switchCompany(c.id)} className="group cursor-pointer border-t border-line hover:bg-paper/70">
            <td className="px-5 py-3.5"><span className="flex items-center gap-3"><CompanyBadge c={c} /><span className="min-w-0"><button type="button" className="block text-left font-bold whitespace-nowrap text-navy group-hover:underline">{c.short_name}</button><span className="block text-[13px] whitespace-nowrap text-muted">{industryLabel(c.industry)}</span></span></span></td>
            {d.finance && <><td className="px-3"><span className="tnum font-semibold whitespace-nowrap text-navy">{inr(c.revenue)}</span><span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-concrete"><span className="block h-full rounded-full" style={{ width: `${(c.revenue / top) * 100}%`, background: colour(c.id) }} /></span></td><Num v={inr(c.profit)} n={`${num(pct(c.profit, c.revenue), 1)}% margin`} bad={c.profit < 0} /><Num v={inr(c.cash)} bad={c.cash < 0} /><Num v={inr(c.receivable)} n={c.receivableOverdue ? `${inr(c.receivableOverdue)} overdue` : 'None overdue'} /><Num v={inr(c.payable)} n={c.payableOverdue ? `${inr(c.payableOverdue)} overdue` : 'None overdue'} /></>}
            <Num v={num(c.employees)} /><Num v={c.approvals} /><td className="pr-4 text-right"><ArrowRight className="ml-auto size-4 text-faint transition group-hover:translate-x-0.5 group-hover:text-navy" /></td></tr>)}
          </tbody>
          {cs.length > 1 && <tfoot><tr className="border-t-2 border-line bg-paper/60 font-bold text-navy"><td className="px-5 py-3">Added together</td>{d.finance && <><td className="tnum px-3 whitespace-nowrap">{inr(t('revenue'))}</td><Num v={inr(t('profit'))} /><Num v={inr(t('cash'))} /><Num v={inr(t('receivable'))} /><Num v={inr(t('payable'))} /></>}<Num v={num(t('employees'))} /><Num v={t('approvals')} /><td /></tr></tfoot>}
        </table></div>
        {d.finance && <p className="border-t border-line px-5 py-3 text-[13px] text-muted">These are company figures added together, before removing transactions between the companies. They are not a consolidated financial statement.</p>}
      </Card>

      {d.finance && <div className="grid gap-4 xl:grid-cols-[1.6fr_1fr]">
        <Card title={`Monthly ${metric === 'expense' ? 'expenses' : metric}`} sub="By company, from posted vouchers" action={<Segmented label="Figure" value={metric} onChange={setMetric} options={[{ key: 'revenue', label: 'Revenue' }, { key: 'expense', label: 'Expenses' }, { key: 'profit', label: 'Profit' }]} />}><Columns data={months} x="month" labelFormat={monthLabel} format="money" height={290} series={cs.map((c) => ({ key: `c${c.id}`, label: c.short_name, color: colour(c.id) }))} /></Card>
        <Card title="Largest expenses" sub="By account, in this period"><HBars height={290} data={costs.slice(0, 7)} x="label" format="money" series={[{ key: 'value', label: 'Spent', color: NEUTRAL[0] }]} /></Card>
      </div>}
      <div className="grid gap-4 xl:grid-cols-2">
        {d.finance && <Card title="Money owed to us and by us" sub="By days past the due date"><HBars data={ageing} x="bucket" format="money" series={[{ key: 'receivable', label: 'Receivable', color: NEUTRAL[0] }, { key: 'payable', label: 'Payable', color: NEUTRAL[1] }]} /></Card>}
        {can('approvals') && <Waiting ids={ids} />}
      </div>
    </div>
  )
}
const Big = ({ label, value, note, accent }: { label: string; value: ReactNode; note?: ReactNode; accent?: boolean }) => <div className="bg-navy p-5 md:p-6"><dt className="text-[13px] text-white/70">{label}</dt><dd className={cx('tnum mt-2 font-display text-[26px] leading-none font-extrabold tracking-tight', accent && 'text-amber')}>{value}</dd><dd className="mt-2 text-[13px] text-white/60">{note}</dd></div>
const Num = ({ v, n, bad }: { v: ReactNode; n?: string; bad?: boolean }) => <td className="tnum px-3 text-right whitespace-nowrap"><span className={cx('font-semibold', bad ? 'text-bad' : 'text-navy')}>{v}</span>{n && <span className="block text-xs font-normal whitespace-nowrap text-muted">{n}</span>}</td>
function Kpi({ icon: I, label, value, note, to }: { icon: LucideIcon; label: string; value: ReactNode; note: ReactNode; to?: string }) {
  const body = <><I className="size-5 shrink-0 text-brand" /><span className="min-w-0"><span className="block text-[13.5px] text-muted">{label}</span><span className="tnum mt-1 block font-display text-2xl leading-none font-extrabold text-navy">{value}</span><span className="mt-1.5 block text-[13px] text-muted">{note}</span></span></>
  const box = 'flex items-start gap-3.5 rounded-xl border border-line bg-white p-4 shadow-card'
  return to ? <Link to={to} className={cx(box, 'transition hover:border-faint hover:shadow-lift')}>{body}</Link> : <div className={box}>{body}</div>
}
function Waiting({ ids }: { ids: Set<number> }) {
  const q = useQuery({ queryKey: ['approvals', 'Pending', '', 0], queryFn: () => api.get('/approvals', { status: 'Pending' }) }), rows = (q.data?.rows ?? []).filter((a: any) => ids.has(a.company_id))
  return <Card pad={false} title="Waiting for a decision" sub={`${rows.length} open requests across companies`} action={<MoreLink to="/erp/business/approvals/pending" />}><ul className="divide-y divide-line border-t border-line">{rows.slice(0, 6).map((a: any) => <li key={a.id} className="flex items-center gap-3 px-5 py-2.5"><div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold text-navy">{a.title}</p><p className="truncate text-[13px] text-muted">{a.company}, {a.type.toLowerCase()}{a.amount ? `, ${inr(a.amount)}` : ''}</p></div>{a.mine ? <Decide a={a} compact /> : <Pill tone={daysUntil(a.due_on) < 0 ? 'bad' : 'neutral'}>{a.levels[a.level - 1]?.role}</Pill>}</li>)}{!rows.length && <li className="px-5 py-12 text-center text-sm text-muted">{q.isLoading ? 'Loading requests' : 'Nothing is waiting.'}</li>}</ul></Card>
}
