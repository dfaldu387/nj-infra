import { navModules, resourceMap, statusField, type Field, type NavItem, type Resource } from '@shared'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, Columns3, Download, Eye, FileDown, FileSpreadsheet, FileText, MoreHorizontal, Pencil, Plus, Printer, Search, Send, SlidersHorizontal, Trash2, X } from 'lucide-react'
import { useDeferredValue, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { api } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { exportCsv, exportExcel, exportPdf, recordPdf } from '@/lib/export'
import { inr } from '@/lib/format'
import { Button, Empty, Select, ErrorState, Menu, MenuItem, Skeleton, cx, useFeedback } from '@/ui/core'
import { PageHeader } from '../layout/PageHeader'
import { RecordDetail, hasPdf, useRecordActions } from './RecordDetail'
import { RecordForm } from './RecordForm'
import { RefInput } from './inputs'
import { Cell, statusTone } from './cell'

interface List { rows: Record<string, any>[]; total: number; sums: Record<string, number>; statusCounts: Record<string, number>; page: number; size: number }
/** Records that have a screen of their own. */
const fullPage: Record<string, string> = { vouchers: '/erp/business/finance/entry?id=' }

export function RecordPage({ item, module }: { item: NavItem; module: string }) {
  const res = resourceMap[item.res!], mod = navModules.find((m) => m.key === module)!
  return <RecordTable key={module + item.slug} res={res} filter={item.filter} cols={item.cols} id={`${module}.${item.slug}`} header={(actions) => <PageHeader title={item.label} desc={item.desc} trail={[{ label: mod.short, to: `/erp/business/${module}` }, { label: item.label }]} actions={actions} />} />
}

/** Searchable, filterable, sortable table with row actions, export and record editing for any resource. */
export function RecordTable({ res, filter = {}, cols: preset, id, header }: { res: Resource; filter?: Record<string, string>; cols?: string[]; id: string; header?: (actions: ReactNode) => ReactNode }) {
  const [sp, setSp] = useSearchParams(), { canRes, user, groupView } = useAuth(), { toast } = useFeedback(), nav = useNavigate()
  const act = useRecordActions(res, () => open(0))
  const [term, setTerm] = useState(sp.get('q') ?? ''), q = useDeferredValue(term)
  const [sort, setSort] = useState<{ key: string; dir: 'asc' | 'desc' } | null>(null), [page, setPage] = useState(1), [size, setSize] = useState(15)
  const [filters, setFilters] = useState<Record<string, string>>(() => Object.fromEntries([...sp].filter(([k]) => k.startsWith('f_')))), [range, setRange] = useState({ from: '', to: '' }), [showFilters, setShowFilters] = useState(false)
  const [form, setForm] = useState<{ row?: any; lines?: any[] } | null>(null), [view, setView] = useState(Number(sp.get('id')) || 0), [busy, setBusy] = useState(false)
  // Other screens link here with ?id=, ?new=1 or ?f_...; consume them, then keep the address clean.
  useEffect(() => {
    const rid = Number(sp.get('id')), isNew = sp.get('new'), fs = [...sp].filter(([k]) => k.startsWith('f_')), qq = sp.get('q')
    if (!rid && !isNew && !fs.length && !qq) return
    if (rid) { if (fullPage[res.key]) return void nav(fullPage[res.key] + rid, { replace: true }); setView(rid) } if (isNew && canRes(res.key, 'create')) setForm({}); if (fs.length) { setFilters(Object.fromEntries(fs)); setPage(1) } if (qq) setTerm(qq)
    setSp((p) => { const n = new URLSearchParams(p); for (const k of [...n.keys()]) if (['id', 'new', 'q'].includes(k) || k.startsWith('f_')) n.delete(k); return n }, { replace: true })
  }, [sp]) // eslint-disable-line react-hooks/exhaustive-deps

  const visible = useMemo(() => res.fields.filter((f) => !f.virtual && !['file_path', 'resume_path'].includes(f.key) && !(f.sensitive && !f.sensitive.some((m) => user?.permissions[m]))), [res, user])
  const defaults = useMemo(() => (preset ?? visible.filter((f) => f.col).map((f) => f.key)).filter((k) => !(k in filter)), [preset, visible, filter])
  const store = `nj-cols-${id}`, spans = groupView && res.key !== 'roles', [co, setCo] = useState('')
  const [keys, setKeys] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem(store) ?? 'null') ?? defaults } catch { return defaults } })
  const cols = visible.filter((f) => keys.includes(f.key)), chooseCols = (k: string[]) => { setKeys(k); localStorage.setItem(store, JSON.stringify(k)) }
  const status = statusField(res), fixed = Object.fromEntries(Object.entries(filter).map(([k, v]) => [`f_${k}`, v]))
  const params = { company_id: spans ? co : '', ...filters, ...fixed, q, sort: sort?.key, dir: sort?.dir, ...range }
  const query = useQuery({ queryKey: ['list', res.key, params, page, size], queryFn: () => api.get<List>(`/records/r/${res.key}`, { ...params, page, size }), placeholderData: keepPreviousData })
  useEffect(() => setPage(1), [q, size, co])
  const outCols = spans ? [{ key: 'company_id__label', label: 'Company', type: 'text' } as Field, ...cols] : cols
  const data = query.data, pages = Math.max(1, Math.ceil((data?.total ?? 0) / size)), active = Object.entries(filters).filter(([k, v]) => v && k !== 'f_status')
  const open = (rid: number) => { if (rid && fullPage[res.key]) return nav(fullPage[res.key] + rid); setView(rid) }
  const setF = (k: string, v: string) => { setFilters((f) => ({ ...f, [k]: v })); setPage(1) }
  const doSort = (f: Field) => { setSort((s) => (s?.key !== f.key ? { key: f.key, dir: 'asc' } : s.dir === 'asc' ? { key: f.key, dir: 'desc' } : null)); setPage(1) }
  const exportAs = async (kind: 'xlsx' | 'csv' | 'pdf', close: () => void) => {
    close(); setBusy(true)
    try { const all = await api.get<List>(`/records/r/${res.key}`, { ...params, size: 5000, export: 1 }); await { xlsx: exportExcel, csv: async (...a: Parameters<typeof exportCsv>) => exportCsv(...a), pdf: exportPdf }[kind](res.label, outCols, all.rows); toast(`${all.rows.length} records exported`) } catch (e) { toast((e as Error).message, 'bad') } finally { setBusy(false) }
  }
  const edit = async (rid: number) => { try { const d = await api.get(`/records/r/${res.key}/${rid}`); setForm({ row: d.row, lines: d.lines }) } catch (e) { toast((e as Error).message, 'bad') } }
  const filterFields = visible.filter((f) => ['select', 'ref', 'bool'].includes(f.type) && !(f.key in filter) && !['users', 'vouchers'].includes(f.ref ?? ''))
  const sums = Object.entries(data?.sums ?? {}).filter(([k, v]) => v && keys.includes(k)).slice(0, 3)
  const createBtn = res.key === 'vouchers' ? canRes('vouchers', 'create') && <Button to="/erp/business/finance/entry"><Plus className="size-4" />New voucher</Button> : act.canCreate && <Button onClick={() => setForm({})}><Plus className="size-4" />New {res.singular.toLowerCase()}</Button>
  const exportBtn = canRes(res.key, 'export') && <Menu label="Export" width={200} trigger={() => <span className="flex h-10 items-center gap-2 rounded-lg border border-line bg-white px-3.5 text-sm font-semibold hover:bg-paper"><Download className="size-4" /><span className="max-sm:hidden">{busy ? 'Exporting' : 'Export'}</span></span>}>{(close) => <><MenuItem icon={<FileSpreadsheet />} onClick={() => void exportAs('xlsx', close)}>Excel (.xlsx)</MenuItem><MenuItem icon={<FileText />} onClick={() => void exportAs('csv', close)}>CSV</MenuItem><MenuItem icon={<FileDown />} onClick={() => void exportAs('pdf', close)}>PDF</MenuItem><MenuItem icon={<Printer />} onClick={() => { close(); setTimeout(() => print(), 50) }}>Print this page</MenuItem></>}</Menu>
  const actions = <>{groupView && !['users', 'roles'].includes(res.key) && <span className="text-[13px] text-muted">Open a company to add or change records</span>}{exportBtn}{createBtn}</>

  return (
    <div>
      {header ? header(actions) : <div className="mb-4 flex flex-wrap justify-end gap-2.5">{actions}</div>}
      <div className="overflow-hidden rounded-xl border border-line bg-white shadow-card">
        {status && !filter.status && data && Object.keys(data.statusCounts).length > 1 && <div className="no-print flex gap-1 overflow-x-auto border-b border-line px-3 pt-2" role="group" aria-label="Filter by status">{['', ...status.options!.filter((o) => data.statusCounts[o])].map((s) => { const on = (filters.f_status ?? '') === s; return <button key={s} type="button" aria-pressed={on} onClick={() => setF('f_status', s)} className={cx('relative flex items-center gap-2 px-3 py-2.5 text-[13.5px] font-semibold whitespace-nowrap', on ? 'text-navy after:absolute after:inset-x-2 after:bottom-0 after:h-0.5 after:bg-amber' : 'text-muted hover:text-navy')}>{s || 'All'}<span className="tnum rounded-full bg-concrete/70 px-1.5 py-px text-xs">{s ? data.statusCounts[s] : Object.values(data.statusCounts).reduce((a, b) => a + b, 0)}</span></button> })}</div>}
        <div className="no-print flex flex-wrap items-center gap-2.5 px-4 py-3">
          <label className="relative min-w-48 flex-1 sm:max-w-xs"><Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint" /><input type="search" className="field pl-9" placeholder={`Search ${res.label.toLowerCase()}`} aria-label={`Search ${res.label}`} value={term} onChange={(e) => setTerm(e.target.value)} /></label>
          {spans && <Select label="Company" value={co} onChange={setCo}><option value="">All companies</option>{user!.companies.map((c) => <option key={c.id} value={c.id}>{c.short_name}</option>)}</Select>}
          {(filterFields.length > 0 || res.dateField) && <Button variant="outline" onClick={() => setShowFilters(!showFilters)} aria-expanded={showFilters}><SlidersHorizontal className="size-4" />Filters{active.length + (range.from || range.to ? 1 : 0) > 0 && <span className="tnum rounded-full bg-amber px-1.5 text-xs text-navy">{active.length + (range.from || range.to ? 1 : 0)}</span>}</Button>}
          {sums.length > 0 && <dl className="ml-auto hidden items-center gap-5 xl:flex">{sums.map(([k, v]) => <div key={k} className="text-right"><dt className="text-xs text-muted">{visible.find((f) => f.key === k)?.label}</dt><dd className="tnum text-sm font-bold text-navy">{inr(v)}</dd></div>)}</dl>}
          <div className={cx(!sums.length && 'ml-auto')}><Menu label="Choose columns" width={250} trigger={() => <span className="flex size-10 items-center justify-center rounded-lg border border-line bg-white hover:bg-paper"><Columns3 className="size-4" /></span>}>{() => <div className="p-1"><div className="flex items-center justify-between px-2 pb-1.5"><p className="text-[13px] font-bold text-navy">Columns</p><button type="button" className="text-[13px] font-semibold text-info" onClick={() => chooseCols(defaults)}>Reset</button></div>{visible.map((f) => <label key={f.key} className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm hover:bg-paper"><input type="checkbox" className="size-4 accent-brand" checked={keys.includes(f.key)} disabled={keys.length === 1 && keys.includes(f.key)} onChange={(e) => chooseCols(e.target.checked ? [...keys, f.key] : keys.filter((k) => k !== f.key))} />{f.label}</label>)}</div>}</Menu></div>
        </div>
        {showFilters && <div className="no-print grid gap-3 border-t border-line bg-paper/60 px-4 py-4 animate-fade sm:grid-cols-2 lg:grid-cols-4">{filterFields.map((f) => <div key={f.key}><span className="mb-1 block text-[13px] font-semibold text-muted">{f.label}</span>{f.type === 'ref' ? <RefInput compact label={f.label} resource={f.ref!} value={Number(filters[`f_${f.key}`]) || null} placeholder="Any" onChange={(v) => setF(`f_${f.key}`, v ? String(v) : '')} /> : <select aria-label={f.label} className="field h-9 py-1.5" value={filters[`f_${f.key}`] ?? ''} onChange={(e) => setF(`f_${f.key}`, e.target.value)}><option value="">Any</option>{f.type === 'bool' ? <><option value="true">Yes</option><option value="false">No</option></> : f.options!.map((o) => <option key={o}>{o}</option>)}</select>}</div>)}{res.dateField && <div className="sm:col-span-2"><span className="mb-1 block text-[13px] font-semibold text-muted">{visible.find((f) => f.key === res.dateField)?.label} between</span><div className="flex items-center gap-2"><input type="date" aria-label="From date" className="field h-9 py-1.5" value={range.from} onChange={(e) => { setRange({ ...range, from: e.target.value }); setPage(1) }} /><input type="date" aria-label="To date" className="field h-9 py-1.5" value={range.to} onChange={(e) => { setRange({ ...range, to: e.target.value }); setPage(1) }} /></div></div>}<div className="flex items-end"><Button variant="ghost" size="sm" onClick={() => { setFilters({}); setRange({ from: '', to: '' }); setPage(1) }}><X className="size-4" />Clear filters</Button></div></div>}
        {query.error ? <ErrorState error={query.error} retry={() => query.refetch()} /> : !data ? <div className="space-y-2.5 p-4">{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-11" />)}</div> : !data.rows.length ? <Empty title={term || active.length || filters.f_status ? 'No matching records' : `No ${res.label.toLowerCase()} yet`} action={term || active.length || filters.f_status ? <Button variant="outline" onClick={() => { setTerm(''); setFilters({}); setRange({ from: '', to: '' }) }}>Clear search and filters</Button> : createBtn}></Empty> : (
          <div className={cx('print-area overflow-x-auto border-t border-line transition-opacity', query.isPlaceholderData && 'opacity-60')}>
            <table className="w-full text-sm">
              <thead><tr className="bg-paper/80 text-left text-[13px] text-muted">{spans && <th className="px-4 py-2.5 font-semibold">Company</th>}{cols.map((f) => { const on = sort?.key === f.key, R = ['money', 'number'].includes(f.type); return <th key={f.key} aria-sort={on ? (sort!.dir === 'asc' ? 'ascending' : 'descending') : undefined} className={cx('px-4 py-0', R && 'text-right')}><button type="button" onClick={() => doSort(f)} className={cx('group inline-flex items-center gap-1.5 py-2.5 font-semibold whitespace-nowrap hover:text-navy', on && 'text-navy')}>{f.label}{on ? sort!.dir === 'asc' ? <ArrowUp className="size-3.5" /> : <ArrowDown className="size-3.5" /> : <ArrowUpDown className="size-3.5 opacity-0 transition group-hover:opacity-60" />}</button></th> })}<th className="no-print w-12"><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>{data.rows.map((r) => <tr key={r.id} className="group cursor-pointer border-t border-line transition hover:bg-paper/70" onClick={(e) => { if (!(e.target as HTMLElement).closest('a,button,input')) open(r.id) }}>{spans && <td className="px-4 py-3 text-[13px] whitespace-nowrap text-muted">{r.company_id__label ?? 'Group'}</td>}{cols.map((f, i) => <td key={f.key} className={cx('px-4 py-3 align-middle', ['money', 'number'].includes(f.type) && 'text-right', f.key === res.title && 'min-w-48 font-semibold text-navy')}>{i === 0 ? <button type="button" className="text-left hover:underline" onClick={() => open(r.id)}><Cell f={f} row={r} res={res} /></button> : <Cell f={f} row={r} res={res} />}</td>)}<td className="no-print px-2 text-right"><Menu label={`Actions for ${r.code ?? r[res.title] ?? r.id}`} trigger={() => <span className="flex size-8 items-center justify-center rounded-lg text-faint hover:bg-concrete hover:text-navy"><MoreHorizontal className="size-4.5" /></span>}>{(close) => <><MenuItem icon={<Eye />} onClick={() => { close(); open(r.id) }}>View details</MenuItem>{act.canEdit && <MenuItem icon={<Pencil />} onClick={() => { close(); void edit(r.id) }}>Edit</MenuItem>}{act.submittable(r) && <MenuItem icon={<Send />} onClick={() => { close(); void act.submit(r) }}>Submit for approval</MenuItem>}{hasPdf(res) && <MenuItem icon={<FileDown />} onClick={async () => { close(); const d = await api.get(`/records/r/${res.key}/${r.id}`); void recordPdf(res, d.row, d.lines) }}>Download PDF</MenuItem>}{act.canDelete && <MenuItem danger icon={<Trash2 />} onClick={() => { close(); void act.remove(r) }}>Delete</MenuItem>}</>}</Menu></td></tr>)}</tbody>
            </table>
          </div>)}
        {data && data.total > 0 && <div className="no-print flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-2.5 text-[13px] text-muted"><span className="tnum">{(page - 1) * size + 1} to {Math.min(page * size, data.total)} of {data.total.toLocaleString('en-IN')}</span><div className="flex items-center gap-3"><label className="flex items-center gap-2">Rows<select className="rounded-md border border-line bg-white px-1.5 py-1" value={size} onChange={(e) => setSize(Number(e.target.value))}>{[15, 30, 50, 100].map((s) => <option key={s}>{s}</option>)}</select></label><Button variant="outline" size="icon" aria-label="Previous page" disabled={page <= 1} onClick={() => setPage(page - 1)}><ChevronLeft className="size-4" /></Button><span className="tnum">Page {page} of {pages}</span><Button variant="outline" size="icon" aria-label="Next page" disabled={page >= pages} onClick={() => setPage(page + 1)}><ChevronRight className="size-4" /></Button></div></div>}
      </div>
      {form && <RecordForm res={res} row={form.row} lines={form.lines} preset={{ ...Object.fromEntries(Object.entries(filters).filter(([, v]) => v).map(([k, v]) => [k.slice(2), /^\d+$/.test(v) ? Number(v) : v])), ...filter, ...(filter.status && res.approval ? { status: undefined } : {}) }} onClose={() => setForm(null)} onSaved={(rid) => { const isNew = !form.row; setForm(null); if (isNew) setView(rid) }} />}
      {view > 0 && !form && <RecordDetail res={res} id={view} onClose={() => setView(0)} />}
    </div>
  )
}
export { statusTone }
