import { navModules, type NavItem } from '@shared'
import { ArrowDown, ArrowUp, Download, FileDown, FileSpreadsheet, FileText, Printer, Search } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { exportCsv, exportExcel, exportPdf, type Column } from '@/lib/export'
import { date, financialYears, inr, inrFull, isoToday, num } from '@/lib/format'
import { useAuth } from '@/lib/auth'
import { Empty, Menu, MenuItem, Progress, Select, Status, cx, useFeedback } from '@/ui/core'
import { PageHeader } from './layout/PageHeader'

export interface PageProps { item: NavItem; module: string }
type Row = Record<string, any>

/** Standard frame for a bespoke screen: breadcrumb, title and actions. */
export function Page({ item, module, actions, children, badge }: PageProps & { actions?: ReactNode; children: ReactNode; badge?: ReactNode }) {
  const mod = navModules.find((m) => m.key === module)!
  return <><PageHeader title={item.label} desc={item.desc} badge={badge} trail={[{ label: mod.short, to: `/erp/business/${module}` }, { label: item.label }]} actions={actions} />{children}</>
}
/** One panel of headline figures separated by hairlines. */
export function Figures({ items, className }: { items: { label: string; value: ReactNode; note?: ReactNode; tone?: 'bad' | 'good' | 'warn' }[]; className?: string }) {
  return <dl className={cx('mb-4 grid grid-cols-2 overflow-hidden rounded-xl border border-line bg-line shadow-card gap-px', items.length >= 5 ? 'md:grid-cols-3 xl:grid-cols-5' : items.length === 3 ? 'md:grid-cols-3' : 'md:grid-cols-4', className)}>{items.map((i) => <div key={i.label} className="bg-white px-5 py-4 last:odd:col-span-2 md:last:odd:col-span-1"><dt className="text-[13.5px] text-muted">{i.label}</dt><dd className={cx('tnum mt-1.5 font-display text-2xl leading-none font-extrabold tracking-tight', i.tone === 'bad' ? 'text-bad' : i.tone === 'good' ? 'text-good' : 'text-navy')}>{i.value}</dd>{i.note && <dd className="mt-1.5 text-[13px] text-muted">{i.note}</dd>}</div>)}</dl>
}
export function ExportMenu({ title, cols, rows, sub, module = 'reports' }: { title: string; cols: Column[]; rows: Row[]; sub?: string; module?: string }) {
  const { can } = useAuth(), { toast } = useFeedback()
  if (!can(module, 'export')) return null
  const run = async (fn: () => unknown) => { try { await fn(); toast(`${rows.length} rows exported`) } catch (e) { toast((e as Error).message, 'bad') } }
  return <Menu label="Export" width={200} trigger={() => <span className="flex h-10 items-center gap-2 rounded-lg border border-line bg-white px-3.5 text-sm font-semibold hover:bg-paper"><Download className="size-4" />Export</span>}>{(close) => <><MenuItem icon={<FileSpreadsheet />} onClick={() => { close(); void run(() => exportExcel(title, cols, rows)) }}>Excel (.xlsx)</MenuItem><MenuItem icon={<FileText />} onClick={() => { close(); void run(() => exportCsv(title, cols, rows)) }}>CSV</MenuItem><MenuItem icon={<FileDown />} onClick={() => { close(); void run(() => exportPdf(title, cols, rows, sub)) }}>PDF</MenuItem><MenuItem icon={<Printer />} onClick={() => { close(); setTimeout(() => print(), 50) }}>Print</MenuItem></>}</Menu>
}
const R = (t?: string) => ['money', 'number'].includes(t ?? '')
function value(c: Column, r: Row): ReactNode {
  const v = r[c.key]; if (v === null || v === undefined || v === '') return <span className="text-faint">–</span>
  switch (c.type) { case 'money': return <span title={inrFull(v)}>{Math.abs(v) >= 1e5 ? inr(v) : inrFull(Math.round(v))}</span>; case 'number': return num(v); case 'percent': return <span className="flex min-w-28 items-center gap-2.5"><Progress value={v} className="h-1.5 flex-1" tone={v > 100 ? 'bad' : 'navy'} /><span className="w-10 text-right font-semibold">{num(v, 0)}%</span></span>; case 'date': return <span className="whitespace-nowrap">{date(v)}</span>; case 'status': return <Status value={v} />; default: return v }
}
/** Sortable, searchable table for computed data that is already in memory. */
export function DataGrid({ cols, rows, onRow, totals, search = true, render, empty, max = 25, tools, bare }: { cols: Column[]; rows: Row[]; onRow?: (r: Row) => void; totals?: string[]; search?: boolean; render?: Record<string, (r: Row) => ReactNode>; empty?: string; max?: number; tools?: ReactNode; bare?: boolean }) {
  const [q, setQ] = useState(''), [s, setS] = useState<{ k: string; d: 1 | -1 } | null>(null), [n, setN] = useState(max)
  const out = useMemo(() => { const t = q.toLowerCase(); const f = t ? rows.filter((r) => cols.some((c) => String(r[c.key] ?? '').toLowerCase().includes(t))) : rows; return s ? [...f].sort((a, b) => { const x = a[s.k], y = b[s.k]; return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x ?? '').localeCompare(String(y ?? ''))) * s.d }) : f }, [rows, q, s, cols])
  return (
    <div className={cx(!bare && 'overflow-hidden rounded-xl border border-line bg-white shadow-card')}>
      {(search || tools) && <div className="no-print flex flex-wrap items-center gap-2.5 px-4 py-3">{search && <label className="relative w-full sm:w-64"><Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint" /><input type="search" className="field h-9 pl-9" placeholder="Search" aria-label="Search rows" value={q} onChange={(e) => setQ(e.target.value)} /></label>}{tools}</div>}
      {out.length ? <div className="print-area overflow-x-auto border-t border-line"><table className="w-full text-sm"><thead><tr className="bg-paper/80 text-left text-[13px] text-muted">{cols.map((c) => <th key={c.key} aria-sort={s?.k === c.key ? (s.d > 0 ? 'ascending' : 'descending') : undefined} className={cx('px-4', R(c.type) && 'text-right')}><button type="button" className="inline-flex items-center gap-1 py-2.5 font-semibold whitespace-nowrap hover:text-navy" onClick={() => setS(s?.k !== c.key ? { k: c.key, d: 1 } : s.d === 1 ? { k: c.key, d: -1 } : null)}>{c.label}{s?.k === c.key && (s.d > 0 ? <ArrowUp className="size-3.5" /> : <ArrowDown className="size-3.5" />)}</button></th>)}</tr></thead>
        <tbody>{out.slice(0, n).map((r, i) => <tr key={r.id ?? i} onClick={onRow && (() => onRow(r))} onKeyDown={onRow && ((e) => e.key === 'Enter' && onRow(r))} tabIndex={onRow ? 0 : undefined} className={cx('border-t border-line', onRow && 'cursor-pointer hover:bg-paper/70')}>{cols.map((c, j) => <td key={c.key} className={cx('px-4 py-2.5', R(c.type) && 'tnum text-right whitespace-nowrap', c.type === 'percent' && 'tnum', j === 0 && 'font-semibold text-navy')}>{render?.[c.key] ? render[c.key](r) : value(c, r)}</td>)}</tr>)}</tbody>
        {totals && <tfoot><tr className="border-t-2 border-line bg-paper/60 font-bold text-navy">{cols.map((c, j) => <td key={c.key} className={cx('px-4 py-2.5', R(c.type) && 'tnum text-right whitespace-nowrap')}>{totals.includes(c.key) ? c.type === 'money' ? inr(out.reduce((a, r) => a + (r[c.key] ?? 0), 0)) : num(out.reduce((a, r) => a + (r[c.key] ?? 0), 0)) : j === 0 ? 'Total' : ''}</td>)}</tr></tfoot>}</table></div> : <Empty title={q ? 'No matching rows' : empty ?? 'No data for this selection'} />}
      {out.length > n && <button type="button" className="no-print w-full border-t border-line py-3 text-sm font-semibold text-info hover:bg-paper" onClick={() => setN(n + 100)}>Show more ({out.length - n} remaining)</button>}
    </div>
  )
}
/** Financial year selector with optional custom dates. */
export function useRange(start?: { from: string; to: string }) {
  const fys = useMemo(() => financialYears(), []), cap = (d: string) => (d > isoToday() ? isoToday() : d)
  const [r, setR] = useState(start ?? { from: fys[0].from, to: cap(fys[0].to) }), cur = fys.findIndex((f) => f.from === r.from && cap(f.to) === r.to)
  return { ...r, set: setR, control: <div className="no-print flex flex-wrap items-center gap-2"><Select label="Financial year" value={cur} onChange={(v) => +v >= 0 && setR({ from: fys[+v].from, to: cap(fys[+v].to) })}>{cur < 0 && <option value={-1}>Custom</option>}{fys.map((f, i) => <option key={f.name} value={i}>{f.name}</option>)}</Select><input type="date" aria-label="From date" className="field h-10 w-38" value={r.from} max={r.to} onChange={(e) => e.target.value && setR({ ...r, from: e.target.value })} /><input type="date" aria-label="To date" className="field h-10 w-38" value={r.to} min={r.from} onChange={(e) => e.target.value && setR({ ...r, to: e.target.value })} /></div> }
}
export const sumOf = (rows: Row[], k: string) => rows.reduce((a, r) => a + (Number(r[k]) || 0), 0)
export const Demo = ({ children }: { children: ReactNode }) => <p className="mb-4 rounded-xl border border-dashed border-amber bg-amber-soft px-4 py-3 text-sm text-amber-deep"><b>Demonstration.</b> {children}</p>
