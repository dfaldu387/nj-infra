import { computeLine, type LineConfig } from '@shared'
import { Download, FileUp, Plus, Trash2 } from 'lucide-react'
import { Fragment, useRef, useState } from 'react'
import { exportExcel, importLines } from '@/lib/export'
import { display, inrFull, num } from '@/lib/format'
import { Button, cx, useFeedback } from '@/ui/core'
import { RefInput, useLookup } from './inputs'

type Row = Record<string, any>
const right = (t: string) => ['money', 'number', 'percent'].includes(t)
export const sumLines = (lines: Row[]) => { const net = lines.reduce((a, l) => a + (l.amount ?? 0), 0), gross = lines.reduce((a, l) => a + (l.total ?? l.amount ?? 0), 0); return { net, tax: gross - net, gross } }

export function Totals({ cfg, lines }: { cfg: LineConfig; lines: Row[] }) {
  if (!cfg.totals) return null
  const t = sumLines(lines)
  return <dl className="ml-auto w-full max-w-xs space-y-1.5 text-sm">{cfg.totals.gross ? <><div className="flex justify-between"><dt className="text-muted">Taxable value</dt><dd className="tnum font-medium">{inrFull(t.net)}</dd></div><div className="flex justify-between"><dt className="text-muted">GST</dt><dd className="tnum font-medium">{inrFull(t.tax)}</dd></div></> : null}<div className="flex justify-between border-t border-line pt-2 font-display text-base font-bold text-navy"><dt>Total</dt><dd className="tnum">{inrFull(cfg.totals.gross ? t.gross : t.net)}</dd></div></dl>
}

/** Read-only item table, grouped by section where the document has sections. */
export function LineTable({ cfg, lines, dense }: { cfg: LineConfig; lines: Row[]; dense?: boolean }) {
  const mats = useLookup('materials', cfg.fields.some((f) => f.ref === 'materials')), grouped = cfg.fields.some((f) => f.key === 'section') || cfg.fields.some((f) => f.key === 'head'), gk = cfg.fields.some((f) => f.key === 'section') ? 'section' : 'head'
  const cols = cfg.fields.filter((f) => !(grouped && f.key === gk) && !(f.ref === 'materials')); void mats
  const groups = grouped ? [...new Set(lines.map((l) => l[gk]))] : [null]
  if (!lines.length) return <p className="py-8 text-center text-sm text-muted">No items have been added.</p>
  return (
    <div className="overflow-x-auto rounded-lg border border-line">
      <table className="w-full min-w-[640px] text-sm">
        <thead><tr className="bg-navy text-left text-[13px] text-white">{cols.map((f) => <th key={f.key} className={cx('px-3 py-2.5 font-semibold whitespace-nowrap', right(f.type) && 'text-right')}>{f.label}</th>)}</tr></thead>
        <tbody>{groups.map((g) => { const ls = grouped ? lines.filter((l) => l[gk] === g) : lines; return <Fragment key={String(g)}>{grouped && <tr className="border-t border-line bg-paper"><td colSpan={cols.length - 1} className="px-3 py-2 font-display font-bold text-navy">{g || 'General'}</td><td className="tnum px-3 py-2 text-right font-bold text-navy">{inrFull(ls.reduce((a, l) => a + (l.total ?? l.amount ?? 0), 0))}</td></tr>}{ls.map((l, i) => <tr key={l.id ?? i} className="border-t border-line hover:bg-paper/60">{cols.map((f) => <td key={f.key} className={cx('px-3 align-top', dense ? 'py-2' : 'py-2.5', right(f.type) && 'tnum text-right whitespace-nowrap', f.key === 'description' && 'min-w-56', f.key === 'total' && 'font-semibold text-navy')}>{f.type === 'number' ? num(l[f.key], 3) : display(f, l) || '–'}</td>)}</tr>)}</Fragment> })}</tbody>
      </table>
    </div>
  )
}

export const blankLine = (cfg: LineConfig, prev?: Row): Row => ({ ...Object.fromEntries(cfg.fields.filter((f) => !f.readOnly).map((f) => [f.key, f.default ?? (f.type === 'ref' ? null : '')])), ...(prev?.section ? { section: prev.section } : {}) })

/** Spreadsheet-style editor with live totals and Excel/CSV import. */
export function LinesEditor({ cfg, lines, onChange, title, errors }: { cfg: LineConfig; lines: Row[]; onChange: (l: Row[]) => void; title: string; errors?: Record<string, string> }) {
  const file = useRef<HTMLInputElement>(null), { toast, confirm } = useFeedback(), [busy, setBusy] = useState(false)
  const set = (i: number, patch: Row) => onChange(lines.map((l, k) => (k === i ? computeLine({ ...l, ...patch }) : l)))
  const load = async (f: File) => {
    setBusy(true)
    try {
      const { lines: got, skipped } = await importLines(f, cfg.fields)
      const replace = lines.some((l) => l.description) && (await confirm({ title: 'Replace current items?', body: `${got.length} items were read from ${f.name}. Replace the ${lines.length} existing items, or cancel to add them below.`, confirm: 'Replace' }))
      onChange(replace ? got : [...lines.filter((l) => l.description), ...got]); toast(`${got.length} items imported${skipped ? `, ${skipped} rows skipped` : ''}`)
    } catch (e) { toast((e as Error).message, 'bad') } finally { setBusy(false) }
  }
  const template = () => exportExcel(`${title} template`, cfg.fields.filter((f) => !f.readOnly && f.type !== 'ref'), lines.some((l) => l.description) ? lines : [{ item_no: '1.1', section: 'Earthwork', description: 'Example item', unit: 'Cum', qty: 10, rate: 250, tax_pct: 18 }])
  const has = (k: string) => cfg.fields.some((f) => f.key === k)
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2"><h3 className="mr-auto text-sm font-bold">{title}</h3>{has('qty') && <><input ref={file} type="file" accept=".xlsx,.csv" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void load(f) }} /><Button variant="ghost" size="sm" onClick={template}><Download className="size-4" />Template</Button><Button variant="outline" size="sm" loading={busy} onClick={() => file.current?.click()}><FileUp className="size-4" />Import Excel or CSV</Button></>}</div>
      <div className="overflow-x-auto rounded-lg border border-line">
        <table className="w-full text-sm" style={{ minWidth: cfg.fields.length * 105 }}>
          <thead><tr className="bg-paper text-left text-[13px] text-muted">{cfg.fields.map((f) => <th key={f.key} className={cx('px-2 py-2 font-semibold whitespace-nowrap', right(f.type) && 'text-right')}>{f.label}{f.required && <span className="text-bad"> *</span>}</th>)}<th className="w-10"><span className="sr-only">Remove</span></th></tr></thead>
          <tbody>{lines.map((l, i) => <tr key={i} className="border-t border-line align-top">{cfg.fields.map((f) => { const err = errors?.[`${i}.${f.key}`], common = { 'aria-label': `${f.label}, item ${i + 1}`, 'aria-invalid': !!err, title: err, className: cx('field h-9 px-2 py-1.5', right(f.type) && 'tnum text-right') }; return <td key={f.key} className={cx('p-1.5', f.key === 'description' ? 'min-w-60' : f.type === 'ref' ? 'min-w-48' : f.readOnly ? 'min-w-28' : 'min-w-22')}>{f.readOnly ? <span className="tnum block px-1 py-2 text-right font-medium">{num(l[f.key] ?? 0)}</span> : f.type === 'ref' ? <RefInput compact label={common['aria-label']} resource={f.ref!} value={l[f.key]} onChange={(v, o) => set(i, { [f.key]: v, ...(o?.unit ? { description: l.description || o.label, unit: o.unit, rate: l.rate || o.standard_rate, ...(has('tax_pct') ? { tax_pct: o.gst_pct } : {}) } : {}) })} /> : f.options ? <select {...common} value={l[f.key] ?? ''} onChange={(e) => set(i, { [f.key]: e.target.value })}>{f.options.map((o) => <option key={o}>{o}</option>)}</select> : <input {...common} type={right(f.type) ? 'number' : 'text'} step="any" value={l[f.key] ?? ''} onChange={(e) => set(i, { [f.key]: e.target.value })} />}</td> })}<td className="p-1.5"><Button variant="ghost" size="icon" aria-label={`Remove item ${i + 1}`} onClick={() => onChange(lines.filter((_, k) => k !== i))}><Trash2 className="size-4" /></Button></td></tr>)}</tbody>
        </table>
      </div>
      <div className="mt-3 flex flex-wrap items-start justify-between gap-4"><Button variant="outline" size="sm" onClick={() => onChange([...lines, blankLine(cfg, lines.at(-1))])}><Plus className="size-4" />Add item</Button><Totals cfg={cfg} lines={lines} /></div>
    </div>
  )
}
