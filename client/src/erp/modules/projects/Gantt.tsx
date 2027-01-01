import { useQuery } from '@tanstack/react-query'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'
import { resourceMap } from '@shared'
import { api } from '@/lib/api'
import { useProject } from '@/lib/auth'
import { addDays, date, daysUntil, isoToday, monthLabel, num } from '@/lib/format'
import { Card, Empty, Load, Segmented, cx } from '@/ui/core'
import { Page, type PageProps } from '../../kit'
import { RecordDetail } from '../../records/RecordDetail'

const ms = (d: string) => Date.parse(d.slice(0, 10))
function months(from: string, to: string) { const out: string[] = []; let [y, m] = [+from.slice(0, 4), +from.slice(5, 7)]; while (`${y}-${String(m).padStart(2, '0')}` <= to.slice(0, 7)) { out.push(`${y}-${String(m).padStart(2, '0')}-01`); if (++m > 12) { m = 1; y++ } } return out }

/** Company-level timeline used on the dashboard. */
export function MiniTimeline({ projects }: { projects: any[] }) {
  const ps = projects.filter((p) => p.start_date && p.end_date).sort((a, b) => a.start_date.localeCompare(b.start_date)); if (!ps.length) return <Empty />
  const a = ps.reduce((m, p) => (p.start_date < m ? p.start_date : m), ps[0].start_date), b = ps.reduce((m, p) => (p.end_date > m ? p.end_date : m), ps[0].end_date), from = ms(a.slice(0, 7) + '-01'), span = ms(addDays(b, 20)) - from, x = (d: string) => ((ms(d) - from) / span) * 100
  const mm = months(a, b), step = Math.ceil(mm.length / 12), now = x(isoToday())
  return (
    <div className="overflow-x-auto"><div className="min-w-[760px]">
      <div className="ml-56 relative h-6 text-xs text-muted">{mm.filter((m, i) => i % step === 0 && Math.abs(x(m) - now) > 5).map((m) => <span key={m} className="absolute -translate-x-1/2 whitespace-nowrap first:translate-x-0" style={{ left: `${x(m)}%` }}>{monthLabel(m)}</span>)}</div>
      <div className="relative"><div className="absolute inset-y-0 right-0 left-56">{mm.filter((_, i) => i % step === 0).map((m) => <span key={m} className="absolute inset-y-0 w-px bg-line" style={{ left: `${x(m)}%` }} />)}<span className="absolute -top-1 bottom-0 z-10 w-0.5 bg-amber" style={{ left: `${now}%` }}><span className="absolute -top-5 left-1/2 -translate-x-1/2 rounded bg-amber px-1.5 text-[11px] font-bold text-navy">Today</span></span></div>
        {ps.map((p) => <Link key={p.id} to={`/erp/projects/p/${p.id}`} className="group flex items-center py-1.5"><span className="w-56 shrink-0 truncate pr-4 text-sm font-medium text-navy group-hover:underline">{p.name}</span><span className="relative h-5 flex-1"><span title={`${date(p.start_date)} to ${date(p.end_date)}, ${num(p.progress, 0)}% complete`} className={cx('absolute inset-y-0 overflow-hidden rounded', p.behind ? 'bg-bad-soft' : p.progress >= 100 ? 'bg-good-soft' : 'bg-[#cfdbe8]')} style={{ left: `${x(p.start_date)}%`, width: `${x(p.end_date) - x(p.start_date)}%` }}><span className={cx('block h-full', p.behind ? 'bg-bad' : p.progress >= 100 ? 'bg-good' : 'bg-steel')} style={{ width: `${Math.min(100, p.progress)}%` }} /></span></span></Link>)}</div>
      <ul className="mt-3 flex flex-wrap gap-4 text-[13px] text-muted">{[['bg-steel', 'On track'], ['bg-bad', 'Behind schedule'], ['bg-good', 'Completed']].map(([c, l]) => <li key={l} className="flex items-center gap-1.5"><span className={cx('size-2.5 rounded-sm', c)} />{l}</li>)}</ul>
    </div></div>
  )
}

export const useTasks = (project = 0) => useQuery({ queryKey: ['list', 'tasks', 'all', project], queryFn: () => api.get('/records/r/tasks', { size: 500, project: project || '', sort: 'start_date', dir: 'asc' }) })

export function GanttChart({ tasks }: { tasks: any[] }) {
  const box = useRef<HTMLDivElement>(null), [scale, setScale] = useState<'week' | 'month'>('month'), [open, setOpen] = useState(0), px = scale === 'week' ? 14 : 4.2
  const ts = tasks.filter((t) => t.start_date && t.end_date), groups = useMemo(() => Object.entries(ts.reduce((a: Record<string, any[]>, t) => ((a[t.project_id__label ?? 'Project'] ??= []).push(t), a), {})), [ts])
  // Open the chart around today instead of at the first task.
  useEffect(() => { const el = box.current, line = el?.querySelector<HTMLElement>('[data-today]'); if (el && line) el.scrollLeft = Math.max(0, line.offsetLeft - el.clientWidth * 0.6) }, [scale, ts.length])
  if (!ts.length) return <Card><Empty title="No scheduled tasks">Add tasks with start and end dates to see the schedule.</Empty></Card>
  const a = ts.reduce((m, t) => (t.start_date < m ? t.start_date : m), ts[0].start_date), b = ts.reduce((m, t) => (t.end_date > m ? t.end_date : m), ts[0].end_date), from = ms(a.slice(0, 7) + '-01'), d = (x: string) => ((ms(x) - from) / 864e5) * px, mm = months(a, b), width = d(addDays(mm.at(-1)!, 31))
  return (
    <Card pad={false} title="Schedule" sub={`${ts.length} tasks across ${groups.length} ${groups.length === 1 ? 'project' : 'projects'}`} action={<Segmented label="Scale" value={scale} onChange={setScale} options={[{ key: 'month', label: 'Months' }, { key: 'week', label: 'Weeks' }]} />}>
      <div ref={box} className="max-h-[70vh] overflow-auto border-t border-line"><div className="relative" style={{ width: width + 300 }}>
        <div className="sticky top-0 z-20 flex h-9 border-b border-line bg-white text-[13px] font-semibold text-muted"><span className="sticky left-0 z-10 flex w-[300px] max-sm:w-[170px] shrink-0 items-center border-r border-line bg-white px-4">Task</span><span className="relative flex-1">{mm.map((m) => <span key={m} className="absolute top-2 border-l border-line pl-2" style={{ left: d(m) }}>{monthLabel(m)}</span>)}</span></div>
        {groups.map(([g, list]) => <div key={g}><div className="flex h-9 border-b border-line bg-paper"><span className="sticky left-0 z-10 flex w-[300px] max-sm:w-[170px] shrink-0 items-center truncate border-r border-line bg-paper px-4 font-display text-[13.5px] font-bold text-navy">{g}</span></div>{list.map((t) => { const late = t.status !== 'Done' && daysUntil(t.end_date) < 0; return <div key={t.id} className="flex h-9 border-b border-line/60 hover:bg-paper/50"><button type="button" onClick={() => setOpen(t.id)} className="sticky left-0 z-10 flex w-[300px] max-sm:w-[170px] shrink-0 items-center gap-2 border-r border-line bg-white px-4 text-left text-[13.5px]"><span className="tnum w-8 shrink-0 text-faint">{t.wbs}</span><span className="truncate hover:underline">{t.name}</span></button><span className="relative flex-1">{mm.map((m) => <span key={m} className="absolute inset-y-0 w-px bg-line/60" style={{ left: d(m) }} />)}<button type="button" onClick={() => setOpen(t.id)} title={`${t.name}: ${date(t.start_date)} to ${date(t.end_date)}, ${num(t.progress, 0)}%`} aria-label={`${t.name}, ${num(t.progress, 0)}% complete`} className={cx('absolute top-2 h-5 overflow-hidden rounded', late ? 'bg-bad-soft' : t.status === 'Done' ? 'bg-good-soft' : 'bg-[#cfdbe8]')} style={{ left: d(t.start_date), width: Math.max(8, d(t.end_date) - d(t.start_date)) }}><span className={cx('block h-full', late ? 'bg-bad' : t.status === 'Done' ? 'bg-good' : 'bg-steel')} style={{ width: `${t.progress ?? 0}%` }} /></button></span></div> })}</div>)}
        <span data-today className="pointer-events-none absolute top-9 bottom-0 z-[5] w-0.5 bg-amber ml-[300px] max-sm:ml-[170px]" style={{ left: d(isoToday()) }} />
      </div></div>
      <div className="flex flex-wrap gap-4 border-t border-line px-5 py-3 text-[13px] text-muted">{[['bg-steel', 'In progress'], ['bg-bad', 'Past finish date'], ['bg-good', 'Done'], ['bg-amber', 'Today']].map(([c, l]) => <span key={l} className="flex items-center gap-1.5"><span className={cx('size-2.5 rounded-sm', c)} />{l}</span>)}</div>
      {open > 0 && <RecordDetail res={resourceMap.tasks} id={open} onClose={() => setOpen(0)} />}
    </Card>
  )
}
export default function Gantt({ item, module }: PageProps) {
  const { project } = useProject(), q = useTasks(project)
  return <Page item={item} module={module}><Load q={q}>{(d) => <GanttChart tasks={d.rows} />}</Load></Page>
}
