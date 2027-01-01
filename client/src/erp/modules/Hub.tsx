import { useQuery } from '@tanstack/react-query'
import { ArrowUpRight } from 'lucide-react'
import { Link } from 'react-router'
import { resourceMap, type NavItem, type NavModule } from '@shared'
import { api } from '@/lib/api'
import { useAuth, useProject } from '@/lib/auth'
import { inr, monthLabel, num } from '@/lib/format'
import { Card, MoreLink, Progress, Skeleton, Status } from '@/ui/core'
import { Columns, HBars } from '@/ui/charts'
import { Icon } from '@/ui/icon'
import { Figures, sumOf } from '../kit'
import { PageHeader } from '../layout/PageHeader'
import { useNavAccess } from '../layout/Sidebar'
import { statusTone } from '../records/cell'
import { MiniTimeline } from './projects/Gantt'
import { usePortfolio } from './projects/Portfolio'
import { SafetyBoard } from './sites/Sites'
import { StockBoard, useStock } from './stock/Stock'

function FinanceBoard() {
  const { project } = useProject(), { data: d } = useQuery({ queryKey: ['finance-overview', project], queryFn: () => api.get('/analytics/finance-overview', { project: project || '' }) }); if (!d) return <Skeleton className="mb-4 h-96" />
  const rev = sumOf(d.months, 'revenue'), exp = sumOf(d.months, 'expense')
  return <><Figures items={[{ label: 'Cash and bank', value: inr(d.cash) }, { label: 'Revenue this year', value: inr(rev) }, { label: 'Surplus this year', value: inr(rev - exp), tone: rev >= exp ? 'good' : 'bad', note: `${num(((rev - exp) / Math.max(1, rev)) * 100, 1)}% margin` }, { label: 'Receivable', value: inr(sumOf(d.receivable, 'outstanding')), note: `${inr(sumOf(d.receivable.filter((x: any) => x.overdue_days > 0), 'outstanding'))} overdue` }, { label: 'Payable', value: inr(sumOf(d.payable, 'outstanding')), note: `${inr(sumOf(d.payable.filter((x: any) => x.overdue_days > 0), 'outstanding'))} overdue` }]} />
    <div className="mb-4 grid gap-4 xl:grid-cols-[1.5fr_1fr]"><Card title="Revenue and expenses" sub="This financial year" action={<MoreLink to="/erp/finance/profit-loss">Profit and loss</MoreLink>}><Columns data={d.months} x="month" labelFormat={monthLabel} format="money" height={275} series={[{ key: 'revenue', label: 'Revenue' }, { key: 'expense', label: 'Expenses' }]} /></Card><Card title="Budget vs actual" action={<MoreLink to="/erp/finance/profitability">By project</MoreLink>}><HBars data={d.heads} x="head" format="money" series={[{ key: 'budget', label: 'Budget', color: '#B9C5D2' }, { key: 'actual', label: 'Actual' }]} /></Card></div></>
}
function StockHub() { const { project } = useProject(), { data: d } = useStock(project); if (!d) return <Skeleton className="mb-4 h-80" />; const rows = d.rows.filter((r: any) => r.qty); return <><Figures items={[{ label: 'Stock value', value: inr(rows.reduce((a: number, r: any) => a + r.qty * r.standard_rate, 0)) }, { label: 'Materials in stock', value: new Set(rows.map((r: any) => r.material_id)).size }, { label: 'Stores holding stock', value: new Set(rows.map((r: any) => r.warehouse_id)).size }, { label: 'Below minimum', value: d.low.length, tone: d.low.length ? 'bad' : 'good', note: <Link className="font-semibold text-info hover:underline" to="/erp/inventory/alerts">Review alerts</Link> }]} /><StockBoard d={d} /></> }
function SafetyHub() { const { project } = useProject(), { data } = useQuery({ queryKey: ['safety', project], queryFn: () => api.get('/analytics/safety', { project: project || '' }) }); return data ? <div className="mb-4"><SafetyBoard d={data} /></div> : <Skeleton className="mb-4 h-80" /> }
function ProjectsHub() { const { project } = useProject(), { data } = usePortfolio(project); return data ? <Card className="mb-4" title="Project timeline" action={<MoreLink to="/erp/projects/portfolio">Open portfolio</MoreLink>}><MiniTimeline projects={data} /></Card> : <Skeleton className="mb-4 h-72" /> }
function SitesHub() {
  const { project } = useProject(), { data } = useQuery({ queryKey: ['list', 'sites', 'hub', project], queryFn: () => api.get('/records/r/sites', { size: 100, project: project || '' }) }), photos = useQuery({ queryKey: ['site-timeline', project, 0], queryFn: () => api.get<any[]>('/analytics/site-timeline', { project: project || '' }) }); if (!data) return <Skeleton className="mb-4 h-72" />
  const pics = (photos.data ?? []).filter((x) => x.image).slice(0, 6)
  return <div className="mb-4 grid gap-4 xl:grid-cols-[1.3fr_1fr]"><Card title="Active sites" action={<MoreLink to="/erp/sites/sites" />}><ul className="grid gap-x-8 gap-y-4 md:grid-cols-2">{data.rows.filter((s: any) => s.status !== 'Closed').slice(0, 10).map((s: any) => <li key={s.id}><Link to={`/erp/sites/sites?id=${s.id}`} className="group block"><span className="flex justify-between gap-3 text-sm"><span className="truncate font-semibold text-navy group-hover:underline">{s.name}</span><span className="tnum font-bold">{num(s.progress, 0)}%</span></span><Progress value={s.progress} className="mt-2 h-1.5" /><span className="mt-1.5 block truncate text-[13px] text-muted">{s.project_id__label}</span></Link></li>)}</ul></Card><Card title="Latest from site" action={<MoreLink to="/erp/sites/photos">All photos</MoreLink>}><div className="grid grid-cols-3 gap-2">{pics.map((p, i) => <Link key={p.id} to="/erp/sites/photos" className={`relative overflow-hidden rounded-lg ${i === 0 ? 'col-span-2 row-span-2' : ''}`}><img src={p.image} alt={p.title} className="aspect-[4/3] h-full w-full object-cover" /><span className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-navy-deep/90 px-2 pt-5 pb-1.5 text-xs text-white">{p.site}</span></Link>)}</div></Card></div>
}
const BOARDS: Record<string, () => React.ReactNode> = { finance: () => <FinanceBoard />, inventory: () => <StockHub />, hse: () => <SafetyHub />, projects: () => <ProjectsHub />, sites: () => <SitesHub /> }

/** Record types whose status mix best summarises a module. */
function pickKeys(mod: NavModule, counts: any) { return [...new Set(mod.items.map((i) => i.res).filter(Boolean) as string[])].filter((k) => counts[k]?.total && Object.keys(counts[k].statuses).length > 1).sort((a, b) => Object.keys(counts[b].statuses).length - Object.keys(counts[a].statuses).length).slice(0, 3) }

/** Landing page for a module: key figures, status summary and every screen in it. */
export default function Hub({ mod }: { mod: NavModule }) {
  const allowed = useNavAccess(), { canRes } = useAuth(), { data: counts } = useQuery({ queryKey: ['module', mod.key], queryFn: () => api.get(`/analytics/module/${mod.key}`) }), items = mod.items.filter((i) => allowed(mod.key, i)), sections = [...new Set(items.map((i) => i.section ?? 'Screens'))]
  const n = (i: NavItem) => { const c = i.res && counts?.[i.res]; if (!c) return null; const f = i.filter ?? {}; if (Object.keys(f).some((k) => k !== 'status')) return null; return f.status ? f.status.split('|').reduce((a, s) => a + (c.statuses[s] ?? 0), 0) : c.total }
  const screen = (k: string) => items.find((i) => i.res === k)?.slug
  return <><PageHeader title={mod.label} desc={mod.desc} trail={[{ label: mod.short }]} />{BOARDS[mod.key]?.()}
    {counts && !BOARDS[mod.key] && pickKeys(mod, counts).length > 0 && <div className="mb-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">{pickKeys(mod, counts).map((k) => { const c = counts[k], r = resourceMap[k], tone = { good: 'bg-good', warn: 'bg-amber', bad: 'bg-bad', info: 'bg-info', neutral: 'bg-[#B9C5D2]' }; return <Card key={k} title={r.label} action={screen(k) && canRes(k) && <MoreLink to={`/erp/${mod.key}/${screen(k)}`}>Open</MoreLink>}><p className="tnum font-display text-3xl font-extrabold text-navy">{num(c.total)}</p><div className="mt-3.5 flex h-2.5 gap-0.5 overflow-hidden rounded">{Object.entries(c.statuses).map(([s, v]: any) => <span key={s} title={`${s}: ${v}`} className={tone[statusTone(r, s)]} style={{ width: `${(v / c.total) * 100}%` }} />)}</div><ul className="mt-3.5 grid grid-cols-2 gap-x-4 gap-y-1.5">{Object.entries(c.statuses).slice(0, 6).map(([s, v]: any) => <li key={s} className="flex items-center justify-between gap-2"><Status value={s} tone={statusTone(r, s)} /><span className="tnum text-sm font-semibold text-navy">{v}</span></li>)}</ul></Card> })}</div>}
    <div className="overflow-hidden rounded-xl border border-line bg-white shadow-card">{sections.map((s, i) => <section key={s} className={i ? 'border-t border-line' : ''}><div className="grid md:grid-cols-[190px_1fr]"><div className="flex items-start gap-2.5 bg-paper/60 px-5 py-5 md:border-r md:border-line">{i === 0 && <Icon name={mod.icon} className="size-5 text-amber-deep" />}<h2 className="text-sm font-bold">{s}</h2></div><ul className="grid sm:grid-cols-2 2xl:grid-cols-3">{items.filter((x) => (x.section ?? 'Screens') === s).map((x) => { const c = n(x); return <li key={x.slug}><Link to={`/erp/${mod.key}/${x.slug}`} className="group flex h-full items-start gap-3 px-5 py-4 transition hover:bg-paper"><span className="min-w-0 flex-1"><span className="flex items-center gap-1.5 text-sm font-semibold text-navy">{x.label}<ArrowUpRight className="size-3.5 text-faint opacity-0 transition group-hover:opacity-100" /></span><span className="mt-0.5 block text-[13px] text-muted">{x.desc}</span></span>{c !== null && <span className="tnum rounded-md bg-concrete/60 px-2 py-0.5 text-[13px] font-semibold text-steel">{num(c)}</span>}</Link></li> })}</ul></div></section>)}</div></>
}
