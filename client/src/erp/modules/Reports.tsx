import { useQuery } from '@tanstack/react-query'
import { ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { navModules } from '@shared'
import { api } from '@/lib/api'
import { useProject } from '@/lib/auth'
import { date, monthLabel } from '@/lib/format'
import { Card, Load, cx } from '@/ui/core'
import { Columns, HBars } from '@/ui/charts'
import { DataGrid, ExportMenu, Page, useRange, type PageProps } from '../kit'

export function ReportTable({ k, project, from, to }: { k: string; project: number; from: string; to: string }) {
  const q = useQuery({ queryKey: ['report', k, project, from, to], queryFn: () => api.get(`/analytics/reports/${k}`, { project: project || '', from, to }) })
  return <Load q={q}>{(r) => { const c = r.chart, series = c?.y.map((key: string, i: number) => ({ key, label: c.labels[i] })), isMonth = c?.x === 'month', P = { data: isMonth ? r.rows : r.rows.slice(0, 10), x: c?.x, series, format: c?.money ? 'money' as const : 'number' as const, labelFormat: isMonth ? monthLabel : undefined }; return <div className="min-w-0 space-y-4 animate-fade"><Card title={r.title} sub={`${r.desc}. ${date(from)} to ${date(to)}`} action={<ExportMenu title={r.title} cols={r.cols} rows={r.rows} sub={`${date(from)} to ${date(to)}`} />}>{c && r.rows.length > 0 && (isMonth ? <Columns {...P} /> : <HBars {...P} />)}{!c && <p className="text-sm text-muted">{r.rows.length} rows</p>}</Card><DataGrid rows={r.rows} cols={r.cols} totals={r.cols.filter((x: any) => x.type === 'money' && !['rate', 'standard_rate'].includes(x.key)).map((x: any) => x.key)} render={isMonth ? { month: (x) => monthLabel(x.month) } : undefined} /></div> }}</Load>
}
export default function Reports({ item, module }: PageProps) {
  const { project } = useProject(), range = useRange(), [sp, setSp] = useSearchParams(), q = useQuery({ queryKey: ['reports'], queryFn: () => api.get<any[]>('/analytics/reports') }), [pick, setPick] = useState('')
  const list = (q.data ?? []).filter((r) => !item.param || r.group === item.param), key = sp.get('report') ?? pick, cur = list.find((r) => r.key === key)?.key ?? list[0]?.key, groups = [...new Set(list.map((r) => r.group as string))]
  return <Page item={item} module={module} actions={range.control}><Load q={q}>{() => <div className="grid items-start gap-4 lg:grid-cols-[270px_minmax(0,1fr)]"><Card pad={false} className="no-print lg:sticky lg:top-20"><nav aria-label="Reports" className="max-h-[75vh] overflow-y-auto p-2.5">{groups.map((g) => <div key={g} className="mb-2">{groups.length > 1 && <p className="px-3 pt-2 pb-1 text-[13px] font-semibold text-muted">{navModules.find((m) => m.key === g)?.short ?? g}</p>}{list.filter((r) => r.group === g).map((r) => <button key={r.key} type="button" aria-current={cur === r.key} onClick={() => { setPick(r.key); setSp({}, { replace: true }) }} className={cx('flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm font-medium', cur === r.key ? 'bg-navy text-white' : 'hover:bg-paper')}>{r.title}<ChevronRight className="size-4 opacity-50" /></button>)}</div>)}</nav></Card>{cur && <ReportTable k={cur} project={project} from={range.from} to={range.to} />}</div>}</Load></Page>
}
