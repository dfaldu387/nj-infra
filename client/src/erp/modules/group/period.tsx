import { useMemo, useState } from 'react'
import { financialYears, isoToday } from '@/lib/format'
import { Segmented, Select } from '@/ui/core'

type Period = 'month' | 'quarter' | 'year'
/** Financial year with a month, quarter or full-year window that ends today or at year end. */
export function usePeriod() {
  const fys = useMemo(() => financialYears(), []), [fy, setFy] = useState(0), [period, setPeriod] = useState<Period>('year')
  const range = useMemo(() => {
    const end = fys[fy].to < isoToday() ? fys[fy].to : isoToday(); if (period === 'year') return { from: fys[fy].from, to: end }
    const m = +end.slice(5, 7), s = period === 'month' ? m : m - ((m - 1) % 3); return { from: `${end.slice(0, 4)}-${String(s).padStart(2, '0')}-01`, to: end }
  }, [fys, fy, period])
  return { fys, fy, setFy, period, setPeriod, range }
}
export function PeriodPicker({ fys, fy, setFy, period, setPeriod }: ReturnType<typeof usePeriod>) {
  return <div className="no-print flex flex-wrap items-center gap-2.5"><Segmented label="Period" value={period} onChange={setPeriod} options={[{ key: 'month', label: 'Month' }, { key: 'quarter', label: 'Quarter' }, { key: 'year', label: 'Year' }]} /><Select label="Financial year" value={fy} onChange={(v) => setFy(+v)}>{fys.map((f, i) => <option key={f.name} value={i}>{f.name}</option>)}</Select></div>
}
