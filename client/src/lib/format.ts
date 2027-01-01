import type { Field } from '@shared'

const trim = (n: number, d = 2) => n.toLocaleString('en-IN', { maximumFractionDigits: d, minimumFractionDigits: 0 })
/** ₹ 86.4 Cr, ₹ 12.5 L, ₹ 4,250 */
export function inr(v: number | null | undefined, digits?: number) {
  if (v == null || Number.isNaN(Number(v))) return '–'
  const n = Number(v), a = Math.abs(n), sign = n < 0 ? '−' : ''
  if (a >= 1e7) return `${sign}₹${trim(a / 1e7, digits ?? (a >= 1e9 ? 1 : 2))} Cr`
  if (a >= 1e5) return `${sign}₹${trim(a / 1e5, digits ?? 2)} L`
  return `${sign}₹${trim(a, 0)}`
}
export const inrFull = (v: number | null | undefined) => (v == null ? '–' : `${v < 0 ? '−' : ''}₹${Math.abs(v).toLocaleString('en-IN', { maximumFractionDigits: 2, minimumFractionDigits: Number.isInteger(v) ? 0 : 2 })}`)
export const num = (v: number | null | undefined, d = 2) => (v == null ? '–' : Number(v).toLocaleString('en-IN', { maximumFractionDigits: d }))
export const pct = (v: number | null | undefined, d = 1) => (v == null ? '–' : `${Number(v).toLocaleString('en-IN', { maximumFractionDigits: d })}%`)
const parse = (v: string) => new Date(v.length === 10 ? v + 'T00:00:00' : v)
export const date = (v: string | null | undefined) => (v ? parse(v).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '–')
export const shortDate = (v: string | null | undefined) => (v ? parse(v).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '–')
export const dateTime = (v: string) => parse(v).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })
export const monthLabel = (v: string) => parse(v.slice(0, 7) + '-01').toLocaleDateString('en-IN', { month: 'short', year: '2-digit' })
export function ago(v: string) {
  const s = (Date.now() - parse(v).getTime()) / 1000
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`
  const d = Math.floor(s / 86400)
  return d === 1 ? 'yesterday' : d < 30 ? `${d} days ago` : date(v)
}
export const isoToday = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10) }
export const addDays = (iso: string, n: number) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
export const daysUntil = (iso: string) => Math.round((Date.parse(iso) - Date.parse(isoToday())) / 864e5)
/** Financial years ending with the current one. */
export function financialYears(count = 3) {
  const t = isoToday(), y = +t.slice(0, 4) - (t.slice(5) < '04-01' ? 1 : 0)
  return Array.from({ length: count }, (_, i) => ({ name: `FY ${y - i}-${String(y - i + 1).slice(2)}`, from: `${y - i}-04-01`, to: `${y - i + 1}-03-31` }))
}
/** Plain-text value for exports and detail views. */
export function display(f: Field, row: Record<string, any>): string {
  const v = row[f.key]
  if (v === null || v === undefined || v === '') return ''
  switch (f.type) {
    case 'money': return inrFull(v)
    case 'percent': return pct(v)
    case 'number': return num(v, 3)
    case 'date': return date(v)
    case 'bool': return v ? 'Yes' : 'No'
    case 'ref': return row[`${f.key}__label`] ?? `#${v}`
    default: return String(v)
  }
}
