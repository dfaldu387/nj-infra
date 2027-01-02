import { computeLine, fieldOf, type Field, type Resource } from '@shared'
import { date, display } from './format'

export interface Column { key: string; label: string; type?: string }
type Row = Record<string, any>
const NUMERIC = ['money', 'number', 'percent']
const save = (blob: Blob, name: string) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000) }
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
/** The built-in PDF fonts have no rupee glyph. */
const pdfText = (s: string) => s.replaceAll('₹', 'Rs. ').replaceAll('−', '-').replaceAll('–', '-').replace(/[“”]/g, '"').replaceAll('’', "'")
const raw = (c: Column, r: Row) => (c.type === 'ref' ? r[c.key + '__label'] : r[c.key])

export async function exportExcel(title: string, cols: Column[], rows: Row[]) {
  const { default: write } = await import('write-excel-file/browser')
  const head = cols.map((c) => ({ value: c.label, fontWeight: 'bold' as const, backgroundColor: '#142A43', textColor: '#FFFFFF' }))
  const body = rows.map((r) => cols.map((c) => { const v = raw(c, r); return v == null || v === '' ? null : NUMERIC.includes(c.type ?? '') ? { value: Number(v), type: Number, format: '#,##0.##' } : { value: String(c.type === 'bool' ? (v ? 'Yes' : 'No') : v), type: String } }))
  await write([head, ...body] as any, { columns: cols.map((c) => ({ width: Math.min(44, Math.max(12, c.label.length + 2, ...rows.slice(0, 60).map((r) => String(raw(c, r) ?? '').length + 1))) })), sheet: title.replace(/[\\/?*[\]:]/g, ' ').slice(0, 30) } as any).toFile(`${slug(title)}.xlsx`)
}
export function exportCsv(title: string, cols: Column[], rows: Row[]) {
  // A leading apostrophe stops spreadsheet apps from running text as a formula.
  const esc = (v: unknown, num: boolean) => { let s = String(v ?? ''); if (!num && /^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s }
  save(new Blob(['\ufeff' + [cols.map((c) => c.label).join(','), ...rows.map((r) => cols.map((c) => esc(raw(c, r), NUMERIC.includes(c.type ?? ''))).join(','))].join('\n')], { type: 'text/csv' }), `${slug(title)}.csv`)
}
let issuer = { name: '', place: '' }
/** Documents carry the name of the company that is open. */
export const setDocumentCompany = (name: string, place: string) => { issuer = { name, place } }
async function pdf(landscape: boolean) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')])
  const doc = new jsPDF({ orientation: landscape ? 'landscape' : 'portrait', unit: 'pt', format: 'a4' }), w = doc.internal.pageSize.getWidth()
  doc.setFillColor(20, 42, 67).rect(0, 0, w, 64, 'F'); doc.setFillColor(242, 155, 56).rect(0, 64, w, 3, 'F')
  doc.setTextColor(255).setFont('helvetica', 'bold').setFontSize(15).text(pdfText(issuer.name), 40, 30); doc.setFont('helvetica', 'normal').setFontSize(9).setTextColor(200, 210, 220).text(pdfText(issuer.place), 40, 46)
  return { doc, autoTable, w }
}
const foot = (doc: any) => { const n = doc.getNumberOfPages(), w = doc.internal.pageSize.getWidth(), h = doc.internal.pageSize.getHeight(); for (let i = 1; i <= n; i++) doc.setPage(i).setFontSize(8).setTextColor(120).text('Generated from sample data for demonstration', 40, h - 20).text(`Page ${i} of ${n}`, w - 40, h - 20, { align: 'right' }) }

export async function exportPdf(title: string, cols: Column[], rows: Row[], sub = '') {
  const { doc, autoTable, w } = await pdf(cols.length > 5)
  doc.setTextColor(255).setFont('helvetica', 'bold').setFontSize(12).text(pdfText(title), w - 40, 30, { align: 'right' }); doc.setFont('helvetica', 'normal').setFontSize(9).setTextColor(200, 210, 220).text(pdfText(sub || date(new Date().toISOString())), w - 40, 46, { align: 'right' })
  autoTable(doc, { startY: 84, margin: { left: 40, right: 40, bottom: 40 }, head: [cols.map((c) => c.label)], body: rows.map((r) => cols.map((c) => pdfText(display(c as Field, r)))), styles: { fontSize: 8, cellPadding: 5, textColor: [38, 52, 69] }, headStyles: { fillColor: [35, 59, 82], textColor: 255 }, alternateRowStyles: { fillColor: [245, 247, 250] }, columnStyles: Object.fromEntries(cols.map((c, i) => [i, { halign: NUMERIC.includes(c.type ?? '') ? 'right' : 'left' }])) as any })
  foot(doc); doc.save(`${slug(title)}.pdf`)
}
/** Formal document (PO, quotation, RA bill, BOQ ...) for one record. */
export async function recordPdf(res: Resource, row: Row, lines: Row[]) {
  const { doc, autoTable, w } = await pdf(false)
  doc.setTextColor(255).setFont('helvetica', 'bold').setFontSize(13).text(res.singular.toUpperCase(), w - 40, 30, { align: 'right' }); doc.setFont('helvetica', 'normal').setFontSize(10).text(row.code ?? '', w - 40, 47, { align: 'right' })
  const info = res.fields.filter((f) => f.key !== 'code' && !['money', 'textarea', 'image', 'bool'].includes(f.type) && row[f.key] != null && row[f.key] !== '')
  const cells: string[][] = []; for (let i = 0; i < info.length; i += 2) cells.push([info[i], info[i + 1]].flatMap((f) => (f ? [f.label, pdfText(display(f, row))] : ['', ''])))
  autoTable(doc, { startY: 84, margin: { left: 40, right: 40 }, body: cells, theme: 'plain', styles: { fontSize: 9, cellPadding: 4, textColor: [38, 52, 69] }, columnStyles: { 0: { textColor: [110, 125, 142], cellWidth: 82 }, 2: { textColor: [110, 125, 142], cellWidth: 82 } } })
  let y = (doc as any).lastAutoTable.finalY + 14
  if (res.lines && lines.length) {
    const cols = res.lines.fields.filter((f) => f.type !== 'ref' && f.key !== 'section')
    autoTable(doc, { startY: y, margin: { left: 40, right: 40, bottom: 40 }, head: [['#', ...cols.map((c) => c.label)]], body: lines.map((l, i) => [String(i + 1), ...cols.map((c) => pdfText(display(c, l)).replace('Rs. ', ''))]), styles: { fontSize: 8, cellPadding: 5, textColor: [38, 52, 69] }, headStyles: { fillColor: [16, 36, 58], textColor: 255 }, columnStyles: Object.fromEntries(cols.map((c, i) => [i + 1, { halign: NUMERIC.includes(c.type) ? 'right' : 'left' }])) as any })
    y = (doc as any).lastAutoTable.finalY + 10
  }
  const money = res.fields.filter((f) => f.type === 'money' && row[f.key] != null)
  if (money.length) { autoTable(doc, { startY: y, margin: { left: w - 260, right: 40 }, body: money.map((f) => [f.label, pdfText(display(f, row))]), theme: 'plain', styles: { fontSize: 9.5, cellPadding: 4, textColor: [38, 52, 69] }, columnStyles: { 1: { halign: 'right', fontStyle: 'bold' } } }); y = (doc as any).lastAutoTable.finalY + 16 }
  const terms = fieldOf(res, 'terms') && row.terms
  if (terms) autoTable(doc, { startY: y, margin: { left: 40, right: 40, bottom: 40 }, head: [['Terms & Conditions']], body: [[pdfText(terms)]], theme: 'plain', styles: { fontSize: 8.5, textColor: [38, 52, 69] } })
  foot(doc); doc.save(`${row.code ?? slug(res.singular)}.pdf`)
}

/** Reads line items from .xlsx or .csv, matching columns by header name. */
export async function importLines(file: File, fields: Field[]): Promise<{ lines: Row[]; skipped: number }> {
  let grid: unknown[][]
  if (/\.csv$/i.test(file.name)) grid = parseCsv(await file.text())
  else if (/\.xlsx$/i.test(file.name)) grid = (await (await import('read-excel-file/browser')).readSheet(file)) as unknown[][]
  else throw new Error('Choose an .xlsx or .csv file.')
  const norm = (s: unknown) => String(s ?? '').toLowerCase().replace(/[^a-z0-9%]/g, '')
  const alias: Record<string, string[]> = { item_no: ['itemno', 'itemnumber', 'item', 'srno', 'sno'], description: ['description', 'particulars', 'itemdescription', 'workdescription'], unit: ['unit', 'uom'], qty: ['quantity', 'qty'], rate: ['rate', 'unitrate', 'estrate'], tax_pct: ['gst%', 'gst', 'tax', 'tax%'], section: ['section', 'head', 'category'] }
  const use = fields.filter((f) => !f.readOnly && f.type !== 'ref')
  const hr = grid.findIndex((r) => r.some((c) => alias.description.includes(norm(c))))
  if (hr < 0) throw new Error('No “Description” column was found. Include a header row: Item No., Description, Unit, Quantity, Rate, GST %.')
  const pos = Object.fromEntries(use.map((f) => [f.key, grid[hr].findIndex((c) => (alias[f.key] ?? [norm(f.label)]).includes(norm(c)))]))
  let skipped = 0; const lines: Row[] = []
  for (const r of grid.slice(hr + 1)) {
    if (!r.some((c) => c !== null && c !== '')) continue
    const l: Row = {}
    for (const f of use) { const v = pos[f.key] >= 0 ? r[pos[f.key]] : undefined; l[f.key] = v ?? f.default ?? ''; if (NUMERIC.includes(f.type)) l[f.key] = Number(String(l[f.key]).replace(/[,₹\s]/g, '')) || 0; else if (f.options) l[f.key] = f.options.find((o) => norm(o) === norm(l[f.key])) ?? f.default ?? f.options[0]; else l[f.key] = String(l[f.key]) }
    if (!l.description || !(l.qty > 0)) { skipped++; continue }
    if ('item_no' in l && !l.item_no) l.item_no = String(lines.length + 1)
    lines.push(computeLine(l))
  }
  if (!lines.length) throw new Error('No usable rows were found. Each row needs a description and a quantity above zero.')
  return { lines, skipped }
}
function parseCsv(text: string) {
  const rows: string[][] = [[]]; let cell = '', q = false
  for (let i = 0; i < text.length; i++) { const c = text[i]; if (q) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++ } else if (c === '"') q = false; else cell += c } else if (c === '"') q = true; else if (c === ',') { rows.at(-1)!.push(cell); cell = '' } else if (c === '\n') { rows.at(-1)!.push(cell.replace(/\r$/, '')); cell = ''; rows.push([]) } else cell += c }
  rows.at(-1)!.push(cell); return rows
}
