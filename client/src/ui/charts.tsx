import { Table2 } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { inr, num } from '@/lib/format'
import { cx } from './core'

/** Fixed categorical order, validated for colour-vision separation on white. */
export const SERIES = ['#2563EB', '#E08A1E', '#0F9D8A', '#8457C4', '#C74B6F']
const GRID = '#E9EEF3', AXIS = { fontSize: 12, fill: '#5B6B7E' }
export interface SeriesDef { key: string; label: string; color?: string }
type Row = Record<string, any>
type Fmt = 'money' | 'number' | 'percent'
const fmt = (f: Fmt) => (v: any) => (f === 'money' ? inr(Number(v)) : f === 'percent' ? `${num(Number(v), 1)}%` : num(Number(v), 1))
const axis = (f: Fmt) => (v: any) => (f === 'money' ? (Number(v) === 0 ? '0' : inr(Number(v), 1)) : f === 'percent' ? `${v}%` : num(Number(v), 0))

function Tip({ active, payload, label, format, labelFormat }: any) {
  if (!active || !payload?.length) return null
  return <div className="rounded-lg border border-line bg-white px-3 py-2.5 text-[13px] shadow-lift"><p className="mb-1.5 font-semibold text-navy">{labelFormat ? labelFormat(label) : label}</p>{payload.map((p: any) => <p key={p.dataKey} className="flex items-center gap-2 leading-6"><span className="h-0.5 w-3 rounded" style={{ background: p.payload.fill && payload.length === 1 ? p.payload.fill : p.color }} /><span className="text-muted">{p.name}</span><span className="tnum ml-auto pl-5 font-semibold text-ink">{format(p.value)}</span></p>)}</div>
}
export const Legend = ({ items }: { items: SeriesDef[] }) => <ul className="flex flex-wrap gap-x-4 gap-y-1">{items.map((s, i) => <li key={s.key} className="flex items-center gap-1.5 text-[13px] text-muted"><span className="size-2.5 rounded-sm" style={{ background: s.color ?? SERIES[i] }} />{s.label}</li>)}</ul>

/** Chart frame with a legend and a table view of the same data. */
function Frame({ series, data, x, format, height, children, labelFormat, legend = true }: { series: SeriesDef[]; data: Row[]; x: string; format: Fmt; height: number; children: ReactNode; labelFormat?: (v: string) => string; legend?: boolean }) {
  const [table, setTable] = useState(false)
  if (!data.length) return <div className="flex items-center justify-center text-sm text-muted" style={{ height }}>No data for this period</div>
  return (
    <figure>
      <div className="mb-3 flex items-start justify-between gap-3">{legend && series.length > 1 ? <Legend items={series} /> : <span />}<button type="button" onClick={() => setTable(!table)} aria-pressed={table} className="no-print flex shrink-0 items-center gap-1.5 rounded-md px-1.5 py-0.5 text-xs font-semibold text-muted hover:bg-paper hover:text-navy"><Table2 className="size-3.5" />{table ? 'Chart' : 'Table'}</button></div>
      {table ? <div className="overflow-auto" style={{ height }}><table className="w-full text-[13px]"><thead className="sticky top-0 bg-white text-left text-muted"><tr><th className="py-1.5 pr-3 font-semibold">{' '}</th>{series.map((s) => <th key={s.key} className="py-1.5 pl-3 text-right font-semibold">{s.label}</th>)}</tr></thead><tbody>{data.map((d, i) => <tr key={i} className="border-t border-line"><td className="py-1.5 pr-3">{labelFormat ? labelFormat(d[x]) : d[x]}</td>{series.map((s) => <td key={s.key} className="tnum py-1.5 pl-3 text-right font-medium">{fmt(format)(d[s.key] ?? 0)}</td>)}</tr>)}</tbody></table></div> : <div style={{ height }}><ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 400, height }}>{children as any}</ResponsiveContainer></div>}
    </figure>
  )
}
interface ChartProps { data: Row[]; x: string; series: SeriesDef[]; format?: Fmt; height?: number; labelFormat?: (v: string) => string; stacked?: boolean }
const color = (s: SeriesDef, i: number) => s.color ?? SERIES[i]

export function Columns({ data, x, series, format = 'number', height = 250, labelFormat, stacked }: ChartProps) {
  return <Frame {...{ series, data, x, format, height, labelFormat }}><BarChart data={data} barGap={2} margin={{ top: 6, right: 4, left: 0, bottom: 0 }}><CartesianGrid vertical={false} stroke={GRID} /><XAxis dataKey={x} tickFormatter={labelFormat} tick={AXIS} tickLine={false} axisLine={{ stroke: '#CFD8E2' }} minTickGap={6} /><YAxis tickFormatter={axis(format)} tick={AXIS} tickLine={false} axisLine={false} width={format === 'money' ? 62 : 36} allowDecimals={format === 'money'} /><Tooltip cursor={{ fill: '#142a430a' }} content={<Tip format={fmt(format)} labelFormat={labelFormat} />} />{series.map((s, i) => <Bar key={s.key} dataKey={s.key} name={s.label} fill={color(s, i)} stackId={stacked ? 'a' : undefined} maxBarSize={stacked ? 24 : 18} radius={stacked && i < series.length - 1 ? 0 : [4, 4, 0, 0]} stroke={stacked ? '#fff' : undefined} strokeWidth={stacked ? 1.5 : 0} animationDuration={600} />)}</BarChart></Frame>
}
/** Horizontal bars for named items; one hue, because length carries the value. */
export function HBars({ data, x, series, format = 'number', height, labelFormat, colorBy }: ChartProps & { colorBy?: (d: Row) => string }) {
  const h = height ?? Math.max(120, data.length * (series.length > 1 ? 46 : 36) + 10)
  return <Frame {...{ series, data, x, format, height: h, labelFormat }}><BarChart data={data} layout="vertical" barGap={2} margin={{ top: 0, right: 24, left: 0, bottom: 0 }}><CartesianGrid horizontal={false} stroke={GRID} /><XAxis type="number" allowDecimals={format !== 'number'} tickFormatter={axis(format)} tick={AXIS} tickLine={false} axisLine={false} /><YAxis type="category" dataKey={x} tick={AXIS} tickLine={false} axisLine={{ stroke: '#CFD8E2' }} width={132} tickFormatter={(v: string) => { const s = labelFormat ? labelFormat(v) : String(v); return s.length > 20 ? s.slice(0, 19) + '…' : s }} interval={0} /><Tooltip cursor={{ fill: '#142a430a' }} content={<Tip format={fmt(format)} />} />{series.map((s, i) => <Bar key={s.key} dataKey={s.key} name={s.label} fill={color(s, i)} maxBarSize={16} radius={[0, 4, 4, 0]} animationDuration={600}>{colorBy && data.map((d, j) => <Cell key={j} fill={colorBy(d)} />)}</Bar>)}</BarChart></Frame>
}
export function Lines({ data, x, series, format = 'number', height = 250, labelFormat }: ChartProps) {
  return <Frame {...{ series, data, x, format, height, labelFormat }}><LineChart data={data} margin={{ top: 8, right: 10, left: 0, bottom: 0 }}><CartesianGrid vertical={false} stroke={GRID} /><XAxis dataKey={x} tickFormatter={labelFormat} tick={AXIS} tickLine={false} axisLine={{ stroke: '#CFD8E2' }} minTickGap={12} /><YAxis tickFormatter={axis(format)} tick={AXIS} tickLine={false} axisLine={false} width={format === 'money' ? 62 : 36} /><Tooltip cursor={{ stroke: '#8594A5' }} content={<Tip format={fmt(format)} labelFormat={labelFormat} />} />{series.map((s, i) => <Line key={s.key} dataKey={s.key} name={s.label} stroke={color(s, i)} strokeWidth={2} dot={false} activeDot={{ r: 5, stroke: '#fff', strokeWidth: 2 }} type="monotone" animationDuration={700} />)}</LineChart></Frame>
}
export function Areas({ data, x, series, format = 'number', height = 250, labelFormat }: ChartProps) {
  return <Frame {...{ series, data, x, format, height, labelFormat }}><AreaChart data={data} margin={{ top: 8, right: 10, left: 0, bottom: 0 }}><CartesianGrid vertical={false} stroke={GRID} /><XAxis dataKey={x} tickFormatter={labelFormat} tick={AXIS} tickLine={false} axisLine={{ stroke: '#CFD8E2' }} minTickGap={12} /><YAxis tickFormatter={axis(format)} tick={AXIS} tickLine={false} axisLine={false} width={format === 'money' ? 62 : 36} /><Tooltip cursor={{ stroke: '#8594A5' }} content={<Tip format={fmt(format)} labelFormat={labelFormat} />} />{series.map((s, i) => <Area key={s.key} dataKey={s.key} name={s.label} stroke={color(s, i)} fill={color(s, i)} fillOpacity={0.1} strokeWidth={2} activeDot={{ r: 5, stroke: '#fff', strokeWidth: 2 }} type="monotone" animationDuration={700} />)}</AreaChart></Frame>
}
/** Part-to-whole as one segmented bar with a labelled key. */
export function Share({ items, format = 'number' }: { items: { label: string; value: number; color?: string }[]; format?: Fmt }) {
  const xs = items.filter((i) => i.value > 0), total = xs.reduce((a, i) => a + i.value, 0)
  if (!total) return <p className="py-8 text-center text-sm text-muted">No data yet</p>
  return <div><div className="flex h-3.5 gap-0.5 overflow-hidden rounded">{xs.map((i, k) => <span key={i.label} style={{ width: `${(i.value / total) * 100}%`, background: i.color ?? SERIES[k % 5] }} title={`${i.label}: ${fmt(format)(i.value)}`} />)}</div><ul className="mt-4 space-y-2">{xs.map((i, k) => <li key={i.label} className="flex items-center gap-2.5 text-sm"><span className="size-2.5 rounded-sm" style={{ background: i.color ?? SERIES[k % 5] }} /><span className="truncate text-ink">{i.label}</span><span className="tnum ml-auto font-semibold text-navy">{fmt(format)(i.value)}</span><span className="tnum w-11 text-right text-[13px] text-muted">{Math.round((i.value / total) * 100)}%</span></li>)}</ul></div>
}
/** Circular progress for one headline percentage. */
export function Ring({ value, size = 120, label, className }: { value: number; size?: number; label?: string; className?: string }) {
  const r = size / 2 - 7, c = 2 * Math.PI * r
  return <div className={cx('relative inline-flex items-center justify-center', className)} style={{ width: size, height: size }}><svg width={size} height={size} className="-rotate-90" aria-hidden><circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="currentColor" strokeOpacity={0.14} strokeWidth={9} /><circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#F2A541" strokeWidth={9} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - Math.min(100, value) / 100)} className="transition-[stroke-dashoffset] duration-700" /></svg><span className="absolute text-center"><span className="block font-display text-2xl font-extrabold">{Math.round(value)}%</span>{label && <span className="block text-xs opacity-70">{label}</span>}</span></div>
}
