import type { Field, Resource } from '@shared'
import { daysUntil, date, display, inr, inrFull, num } from '@/lib/format'
import { Pill, Progress, Status, cx, toneOf } from '@/ui/core'

/** In these resources an open record is the healthy state. */
const OPEN_IS_GOOD = new Set(['job_openings', 'financial_years'])
export const statusTone = (res: Resource | undefined, v: string) => (res && OPEN_IS_GOOD.has(res.key) ? toneOf(v, /^Open$/) : toneOf(v))

export function Cell({ f, row, res, full }: { f: Field; row: Record<string, any>; res?: Resource; full?: boolean }) {
  const v = row[f.key]
  if (v === null || v === undefined || v === '') return <span className="text-faint">–</span>
  switch (f.type) {
    case 'status': return <Status value={v} tone={statusTone(res, v)} />
    case 'money': return <span className="tnum" title={inrFull(v)}>{full ? inrFull(v) : inr(v)}</span>
    case 'number': return <span className="tnum">{f.key === 'rating' ? `${num(v, 1)} / 5` : num(v, 3)}</span>
    case 'percent': return ['progress', 'utilization', 'planned_progress'].includes(f.key) ? <span className="flex min-w-28 items-center gap-2.5"><Progress value={v} className="h-1.5 flex-1" /><span className="tnum w-9 text-right text-[13px] font-semibold">{num(v, 0)}%</span></span> : <span className="tnum">{num(v, 1)}%</span>
    case 'date': {
      const d = daysUntil(v)
      if (/expir|valid_until/.test(f.key) && d <= 30) return <span className="inline-flex items-center gap-2 whitespace-nowrap">{date(v)}<Pill tone={d < 0 ? 'bad' : 'warn'}>{d < 0 ? 'Expired' : `${d} days`}</Pill></span>
      return <span className="tnum whitespace-nowrap">{date(v)}</span>
    }
    case 'bool': return v ? <Pill tone="good">Yes</Pill> : <span className="text-muted">No</span>
    case 'image': return <img src={v} alt="" loading="lazy" className={cx('rounded object-cover', full ? 'h-40 w-full max-w-sm' : 'h-9 w-14')} />
    case 'code': return <span className="font-semibold whitespace-nowrap text-navy">{v}</span>
    case 'select': return /severity|priority/.test(f.key) ? <Pill tone={v === 'Critical' || v === 'High' || v === 'Major' ? 'bad' : v === 'Medium' ? 'warn' : 'neutral'}>{v}</Pill> : <span className="whitespace-nowrap">{v}</span>
    case 'email': return full ? <a className="text-info hover:underline" href={`mailto:${v}`}>{v}</a> : <>{v}</>
    case 'phone': return full ? <a className="text-info hover:underline" href={`tel:${v}`}>{v}</a> : <span className="whitespace-nowrap">{v}</span>
    default: return <span className={full ? 'whitespace-pre-line' : 'line-clamp-2'}>{display(f, row)}</span>
  }
}
