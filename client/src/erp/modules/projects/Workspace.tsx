import { useQuery } from '@tanstack/react-query'
import { AlertTriangle, CalendarDays, CheckCircle2, Circle, CloudSun, FileText, MapPin, Pencil, Phone, ShieldAlert, ShoppingCart, UserRound } from 'lucide-react'
import { useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { resourceMap } from '@shared'
import { api } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { addDays, date, daysUntil, inr, monthLabel, num } from '@/lib/format'
import { Avatar, Button, Card, Empty, Load, MoreLink, Pill, Progress, Segmented, Status, Tabs, cx } from '@/ui/core'
import { Columns, HBars, Ring, Share } from '@/ui/charts'
import { Figures } from '../../kit'
import { PageHeader } from '../../layout/PageHeader'
import { PageSkeleton } from '../../layout/ErpLayout'
import { RecordForm } from '../../records/RecordForm'
import { RecordTable } from '../../records/RecordPage'
import { ReportTable } from '../Reports'
import { GanttChart, useTasks } from './Gantt'
import { Board } from './Work'

type Tab = 'overview' | 'planning' | 'tasks' | 'boq' | 'team' | 'procurement' | 'finance' | 'documents' | 'reports'
const NEED: Partial<Record<Tab, string>> = { boq: 'boqs', procurement: 'purchase_orders', documents: 'documents' }

export default function Workspace() {
  const id = Number(useParams().id), [sp, setSp] = useSearchParams(), { canRes, can } = useAuth(), [edit, setEdit] = useState(false)
  const q = useQuery({ queryKey: ['project', id], queryFn: () => api.get(`/analytics/project/${id}`) }), tab = (sp.get('tab') as Tab) ?? 'overview'
  const tabs = (['overview', 'planning', 'tasks', 'boq', 'team', 'procurement', 'finance', 'documents', 'reports'] as Tab[]).filter((t) => (NEED[t] ? canRes(NEED[t]!) : t === 'finance' ? can('finance') || can('billing') : t === 'reports' ? can('reports') : true))
  return <Load q={q} skeleton={<PageSkeleton />}>{(p) => (
    <div>
      <PageHeader title={p.name} desc={`${p.code}, ${p.category ?? 'Project'} for ${p.client ?? 'client to be assigned'}`} trail={[{ label: 'Projects', to: '/erp/projects' }, { label: 'Portfolio', to: '/erp/projects/portfolio' }, { label: p.code }]} badge={<Status value={p.status} />} actions={canRes('projects', 'edit') && <Button variant="outline" onClick={() => setEdit(true)}><Pencil className="size-4" />Edit project</Button>} />
      <section className="relative overflow-hidden rounded-xl bg-navy text-white shadow-card">
        {p.image && <img src={p.image} alt="" className="absolute inset-0 h-full w-full object-cover" />}<div className="absolute inset-0 bg-gradient-to-r from-navy-deep via-navy-deep/85 to-navy-deep/35" />
        <div className="relative grid gap-8 p-6 md:grid-cols-[auto_1fr] md:items-center md:p-8"><Ring value={p.progress} size={132} label="complete" />
          <dl className="grid grid-cols-2 gap-x-8 gap-y-5 lg:grid-cols-4">{[[MapPin, 'Location', p.location], [UserRound, 'Project manager', p.manager ?? 'Unassigned'], [CalendarDays, 'Duration', `${date(p.start_date)} to ${date(p.end_date)}`], p.finance ? [CheckCircle2, 'Contract value', inr(p.contract_value)] : [CheckCircle2, 'Planned progress', `${num(p.planned_progress, 0)}%`]].map(([I, l, v]: any) => <div key={l}><dt className="flex items-center gap-1.5 text-[13px] text-white/70"><I className="size-4 text-amber" />{l}</dt><dd className="mt-1 font-semibold">{v}</dd></div>)}<div className="col-span-2 lg:col-span-4"><div className="flex justify-between text-[13px] text-white/75"><span>Actual {num(p.progress, 0)}%</span><span>Plan {num(p.planned_progress, 0)}%</span></div><div className="relative mt-1.5 h-2 rounded-full bg-white/20"><span className="absolute inset-y-0 left-0 rounded-full bg-amber" style={{ width: `${p.progress}%` }} /><span className="absolute -inset-y-1 w-0.5 bg-white" style={{ left: `${Math.min(99.5, p.planned_progress)}%` }} /></div></div></dl>
        </div>
      </section>
      <Tabs className="my-4 border-b border-line" value={tab} onChange={(t) => setSp(t === 'overview' ? {} : { tab: t }, { replace: true })} tabs={tabs.map((t) => ({ key: t, label: t === 'boq' ? 'BOQ' : t[0].toUpperCase() + t.slice(1) }))} />
      <div key={tab} className="animate-fade">
        {tab === 'overview' && <Overview p={p} />}{tab === 'planning' && <Planning p={p} />}{tab === 'tasks' && <Tasks id={id} />}
        {tab === 'boq' && <RecordTable res={resourceMap.boqs} id="ws.boqs" lockProject={id} />}
        {tab === 'team' && <Team p={p} />}{tab === 'procurement' && <Procurement id={id} />}{tab === 'finance' && p.finance && <Finance p={p} />}
        {tab === 'documents' && <RecordTable res={resourceMap.documents} id="ws.documents" lockProject={id} />}{tab === 'reports' && <Reports id={id} start={p.start_date} />}
      </div>
      {edit && <RecordForm res={resourceMap.projects} row={{ ...p }} onClose={() => setEdit(false)} onSaved={() => setEdit(false)} />}
    </div>)}</Load>
}
const Milestones = ({ p }: { p: any }) => <ol className="relative space-y-4 before:absolute before:top-2 before:bottom-2 before:left-[9px] before:w-px before:bg-line">{p.milestones.map((m: any) => { const late = m.status !== 'Achieved' && daysUntil(m.due_date) < 0; return <li key={m.id} className="relative flex gap-3.5">{m.status === 'Achieved' ? <CheckCircle2 className="size-5 shrink-0 fill-good text-white" /> : <Circle className={cx('size-5 shrink-0 bg-white', late ? 'text-bad' : 'text-faint')} />}<div className="min-w-0 flex-1"><p className="text-sm font-semibold text-navy">{m.name}</p><p className="text-[13px] text-muted">{m.achieved_on ? `Achieved ${date(m.achieved_on)}` : `Due ${date(m.due_date)}`}{m.billing_pct ? `, ${num(m.billing_pct)}% billing` : ''}</p></div>{late && <Pill tone="bad">Overdue</Pill>}</li> })}{!p.milestones.length && <li className="py-6 text-center text-sm text-muted">No milestones yet.</li>}</ol>

function Overview({ p }: { p: any }) {
  const { can } = useAuth(), t = (s: string) => p.tasks.find((x: any) => x.status === s)?.n ?? 0
  return <><Figures items={p.finance ? [{ label: 'Billed to date', value: inr(p.billed), note: `${num((p.billed / Math.max(1, p.contract_value)) * 100, 0)}% of contract` }, { label: 'Cost to date', value: inr(p.cost), note: `${num((p.cost / Math.max(1, p.budget)) * 100, 0)}% of budget` }, { label: 'Margin to date', value: inr(p.billed - p.cost), tone: p.billed >= p.cost ? 'good' : 'bad', note: p.billed ? `${num(((p.billed - p.cost) / p.billed) * 100, 1)}% of billed` : 'Nothing billed yet' }, { label: 'Received', value: inr(p.received), note: `${inr(p.billed_gross - p.received)} outstanding with GST` }] : [{ label: 'Progress', value: `${num(p.progress, 0)}%` }, { label: 'Open issues', value: p.counts.issues }, { label: 'Purchase orders', value: p.counts.orders }, { label: 'Documents', value: p.counts.documents }]} />
    <div className="grid gap-4 lg:grid-cols-3"><div className="space-y-4 lg:col-span-2">
      <Card title="About this project"><p className="max-w-[75ch] text-sm leading-relaxed">{p.description || 'No description has been added.'}</p></Card>
      {p.finance && <Card title="Revenue and cost by month"><Columns data={p.months.slice(-14)} x="month" labelFormat={monthLabel} format="money" height={240} series={[{ key: 'revenue', label: 'Billed' }, { key: 'expense', label: 'Cost' }]} /></Card>}
      <Card title="Latest site reports" action={can('sites') && <MoreLink to="/erp/sites/dpr">All reports</MoreLink>}><ul className="space-y-4">{p.dprs.map((d: any) => <li key={d.id} className="flex gap-4">{d.image && <img src={d.image} alt={`Progress at ${d.site}`} loading="lazy" className="h-18 w-26 shrink-0 rounded-lg object-cover" />}<div className="min-w-0"><p className="text-sm font-medium text-navy">{d.work_completed}</p><p className="mt-1 flex flex-wrap items-center gap-x-3 text-[13px] text-muted"><span>{date(d.report_date)}</span><span>{d.site}</span><span>{num(d.labour_present)} workers</span><span className="flex items-center gap-1"><CloudSun className="size-3.5" />{d.weather}</span></p></div></li>)}{!p.dprs.length && <li className="py-6 text-center text-sm text-muted">No daily reports yet.</li>}</ul></Card>
    </div><div className="space-y-4">
      <Card title="Needs attention"><ul className="space-y-3 text-sm">{[[AlertTriangle, 'Open site issues', p.counts.issues, '/erp/sites/issues'], [ShieldAlert, 'Safety incidents logged', p.counts.incidents, '/erp/hse/incidents'], [ShoppingCart, 'Purchase orders', p.counts.orders, '?tab=procurement'], [FileText, 'Documents', p.counts.documents, '?tab=documents']].map(([I, l, n, to]: any) => <li key={l}><Link to={to} className="-mx-2 flex items-center gap-3 rounded-lg px-2 py-1 hover:bg-paper"><I className="size-4.5 text-faint" />{l}<span className="tnum ml-auto font-bold text-navy">{n}</span></Link></li>)}</ul></Card>
      <Card title="Milestones"><Milestones p={p} /></Card>
      <Card title="Tasks"><Share items={[{ label: 'Done', value: t('Done'), color: '#12917F' }, { label: 'In progress', value: t('In Progress') + t('Review'), color: '#2F6DB5' }, { label: 'To do', value: t('To Do'), color: '#B9C5D2' }, { label: 'Blocked', value: t('Blocked'), color: '#C74B6F' }]} /></Card>
      {p.sites.length > 0 && <Card title="Sites"><ul className="space-y-3.5">{p.sites.map((s: any) => <li key={s.id}><div className="mb-1.5 flex justify-between text-sm"><span className="font-medium text-navy">{s.name}</span><span className="tnum font-semibold">{num(s.progress, 0)}%</span></div><Progress value={s.progress} className="h-1.5" /><p className="mt-1 text-[13px] text-muted">{s.manager ?? 'No site manager'}</p></li>)}</ul></Card>}
    </div></div></>
}
function Planning({ p }: { p: any }) { const q = useTasks(p.id); return <div className="space-y-4"><Load q={q}>{(d) => <GanttChart tasks={d.rows} />}</Load><div className="grid gap-4 lg:grid-cols-[1fr_2fr]"><Card title="Milestones"><Milestones p={p} /></Card><RecordTable res={resourceMap.milestones} id="ws.milestones" lockProject={p.id} /></div></div> }
function Tasks({ id }: { id: number }) { const q = useTasks(id), [v, setV] = useState<'board' | 'list'>('board'); return <><div className="mb-3"><Segmented label="View" value={v} onChange={setV} options={[{ key: 'board', label: 'Board' }, { key: 'list', label: 'List' }]} /></div>{v === 'board' ? <Load q={q}>{(d) => <Board tasks={d.rows} project={id} />}</Load> : <RecordTable res={resourceMap.tasks} id="ws.tasks" lockProject={id} />}</> }
function Team({ p }: { p: any }) { return <div className="space-y-4"><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{p.team.map((m: any) => <div key={m.id} className="rounded-xl border border-line bg-white p-4 shadow-card"><div className="flex items-center gap-3"><Avatar name={m.name} size={44} /><div className="min-w-0"><p className="truncate font-semibold text-navy">{m.name}</p><p className="truncate text-[13px] text-muted">{m.role}</p></div></div><div className="mt-3.5 flex items-center justify-between border-t border-line pt-3 text-[13px] text-muted"><span>{num(m.allocation, 0)}% allocated</span>{m.phone && <a href={`tel:${m.phone}`} className="flex items-center gap-1 font-semibold text-info"><Phone className="size-3.5" />Call</a>}</div></div>)}{!p.team.length && <Card className="col-span-full"><Empty title="No team members yet" /></Card>}</div><RecordTable res={resourceMap.project_members} id="ws.members" lockProject={p.id} /></div> }
function Procurement({ id }: { id: number }) { const { canRes } = useAuth(), opts = [['purchase_orders', 'Orders'], ['purchase_requisitions', 'Requisitions'], ['rfqs', 'RFQs'], ['grns', 'Goods receipts']].filter(([k]) => canRes(k)), [k, setK] = useState(opts[0][0]); return <><div className="mb-3"><Segmented label="Records" value={k} onChange={setK} options={opts.map(([key, label]) => ({ key, label }))} /></div><RecordTable key={k} res={resourceMap[k]} id={`ws.${k}`} lockProject={id} /></> }
function Finance({ p }: { p: any }) {
  const { canRes } = useAuth(), cum = p.months.reduce((a: any[], m: any) => [...a, { month: m.month, billed: (a.at(-1)?.billed ?? 0) + m.revenue, cost: (a.at(-1)?.cost ?? 0) + m.expense }], [])
  return <div className="space-y-4"><Figures className="!mb-0" items={[{ label: 'Contract value', value: inr(p.contract_value) }, { label: 'Budget', value: inr(p.budget) }, { label: 'Cost to date', value: inr(p.cost) }, { label: 'Billed', value: inr(p.billed) }, { label: 'Received', value: inr(p.received) }]} /><div className="grid gap-4 xl:grid-cols-2"><Card title="Budget vs actual" sub="By cost head"><HBars data={p.heads} x="head" format="money" series={[{ key: 'budget', label: 'Budget', color: '#B9C5D2' }, { key: 'actual', label: 'Actual' }]} /></Card><Card title="Cumulative billing and cost"><Columns data={cum.slice(-14)} x="month" labelFormat={monthLabel} format="money" height={286} series={[{ key: 'billed', label: 'Billed' }, { key: 'cost', label: 'Cost' }]} /></Card></div>{canRes('client_invoices') && <RecordTable res={resourceMap.client_invoices} id="ws.invoices" lockProject={p.id} />}</div>
}
function Reports({ id, start }: { id: number; start: string }) {
  const q = useQuery({ queryKey: ['reports'], queryFn: () => api.get<any[]>('/analytics/reports') }), [key, setKey] = useState(''), list = (q.data ?? []).filter((r) => ['project-performance', 'budget-actual', 'project-profitability', 'material-consumption', 'purchase', 'labour', 'site-progress', 'safety', 'boq'].includes(r.key)), cur = key || list[0]?.key
  return <Load q={q}>{() => <div className="grid items-start gap-4 lg:grid-cols-[250px_1fr]"><Card pad={false} title="Reports"><ul className="border-t border-line p-2">{list.map((r) => <li key={r.key}><button type="button" aria-pressed={cur === r.key} onClick={() => setKey(r.key)} className={cx('w-full rounded-lg px-3 py-2 text-left text-sm font-medium', cur === r.key ? 'bg-navy text-white' : 'hover:bg-paper')}>{r.title}</button></li>)}</ul></Card>{cur && <ReportTable k={cur} project={id} from={start} to={addDays(new Date().toISOString().slice(0, 10), 0)} />}</div>}</Load>
}
