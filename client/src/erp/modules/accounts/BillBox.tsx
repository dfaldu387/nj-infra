import { useQuery } from '@tanstack/react-query'
import { Plus, X } from 'lucide-react'
import { useEffect } from 'react'
import { api } from '@/lib/api'
import { addDays, daysUntil, shortDate } from '@/lib/format'
import { Pill, cx } from '@/ui/core'
import { AmountInput } from './AmountInput'
import { amt0, paise, type Bill, type LedgerRow } from './lib'

export interface BillLine { kind: 'New' | 'Against'; ref: string; due_date?: string; amount: number }
interface Props {
  ledger: LedgerRow; debit: boolean; amount: number
  /** Null while the pending bills are still loading. */
  bills: BillLine[] | null; manual: boolean
  onChange: (b: BillLine[], manual: boolean) => void
  date: string; reference: string; raises: boolean; voucher: number; readOnly?: boolean
}
/** Bill-wise details under a party line: raises a bill, or settles the pending ones oldest first. */
export function BillBox(p: Props) {
  const grows = (p.ledger.of === 'customer') === p.debit
  return <div className="rounded-lg border border-line bg-paper/70 px-3 py-2.5 text-sm">{grows ? <NewBills {...p} /> : <Pending {...p} />}</div>
}
const left = (amount: number, bills: BillLine[]) => amount - bills.reduce((a, b) => a + b.amount, 0)
function OnAccount({ value, over }: { value: number; over: string }) {
  if (!value) return null
  return <p className={cx('mt-2 text-[13px]', value < 0 ? 'font-semibold text-bad' : 'text-muted')}>{value < 0 ? `${over} by ₹${amt0(-value / 100)}` : <>On account, without a bill: <b className="tnum text-ink">₹{amt0(value / 100)}</b></>}</p>
}

function NewBills({ ledger, amount, bills, manual, onChange, date, reference, raises, readOnly }: Props) {
  // A sale or purchase raises one bill by itself. In other vouchers the amount stays on account unless a bill is added.
  const due = addDays(date, ledger.credit_days ?? 30)
  useEffect(() => {
    if (manual || readOnly) return
    const next: BillLine[] = raises && amount ? [{ kind: 'New', ref: reference, due_date: due, amount }] : []
    if (JSON.stringify(next) !== JSON.stringify(bills)) onChange(next, false)
  }, [manual, readOnly, raises, amount, reference, due]) // eslint-disable-line react-hooks/exhaustive-deps
  const list = bills ?? [], set = (i: number, x: Partial<BillLine>) => onChange(list.map((b, k) => (k === i ? { ...b, ...x } : b)), true)
  return (
    <div>
      <div className="flex items-center justify-between gap-3"><p className="text-[13px] font-semibold text-muted">{list.length ? 'New bill' : 'On account'}</p>{!readOnly && <button type="button" tabIndex={-1} className="flex items-center gap-1 text-[13px] font-semibold text-info hover:underline" onClick={() => onChange([...list, { kind: 'New', ref: '', due_date: due, amount: Math.max(0, left(amount, list)) }], true)}><Plus className="size-3.5" />{list.length ? 'Split into another bill' : 'Add a bill'}</button>}</div>
      {list.map((b, i) => <div key={i} className="mt-2 grid grid-cols-2 items-center gap-2 sm:grid-cols-[1fr_10rem_10rem_2rem]">
        <input data-f={readOnly ? undefined : ''} aria-label="Bill number" className="field h-9" placeholder="Bill no. (blank: voucher no.)" maxLength={100} disabled={readOnly} value={b.ref} onChange={(e) => set(i, { ref: e.target.value })} />
        <input data-f={readOnly ? undefined : ''} type="date" aria-label="Due date" title="Due date" className="field h-9" disabled={readOnly} value={b.due_date ?? ''} onChange={(e) => e.target.value && set(i, { due_date: e.target.value })} />
        <AmountInput label="Bill amount" className="h-9" disabled={readOnly || list.length === 1} value={b.amount} onChange={(v) => set(i, { amount: v ?? 0 })} />
        {!readOnly && <button type="button" tabIndex={-1} aria-label="Remove this bill" className="justify-self-start rounded p-1 text-faint hover:text-bad" onClick={() => onChange(list.filter((_, k) => k !== i), true)}><X className="size-4" /></button>}
      </div>)}
      {list.length > 0 && <OnAccount value={left(amount, list)} over="The bills are more than the entry" />}
    </div>
  )
}

function Pending({ ledger, amount, bills, manual, onChange, voucher, readOnly }: Props) {
  const side = ledger.of === 'customer' ? 'receivable' : 'payable'
  const q = useQuery({ queryKey: ['party-bills', side, ledger.id, voucher], queryFn: () => api.get<Bill[]>(`/accounting/bills/${side}/${ledger.id}`, { except: voucher || '' }), enabled: !readOnly })
  const open = (q.data ?? []).filter((b) => b.number && b.outstanding > 0)
  useEffect(() => {
    if (!q.data || manual || readOnly) return
    let rest = amount
    const next = open.flatMap((b) => { const use = Math.min(rest, paise(b.outstanding)); rest -= use; return use > 0 ? [{ kind: 'Against' as const, ref: b.number!, amount: use }] : [] })
    if (JSON.stringify(next) !== JSON.stringify(bills)) onChange(next, false)
  }, [q.data, amount, manual, readOnly]) // eslint-disable-line react-hooks/exhaustive-deps
  const list = bills ?? [], of = (ref: string) => list.find((b) => b.ref === ref)?.amount ?? null
  if (readOnly) return <div><p className="text-[13px] font-semibold text-muted">Settled against</p><ul className="mt-1 space-y-1">{list.map((b) => <li key={b.ref} className="flex justify-between"><span className="font-semibold text-navy">{b.ref}</span><span className="tnum">{amt0(b.amount / 100)}</span></li>)}</ul><OnAccount value={left(amount, list)} over="The bills are more than the entry" /></div>
  if (q.error) return <p className="text-bad">{(q.error as Error).message}</p>
  if (!q.data) return <p className="text-muted">Loading pending bills</p>
  if (!open.length) return <p className="text-muted">No pending bills. This amount stays on account.</p>
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-[13px] font-semibold text-muted">Against pending bills{!manual && ', oldest first'}</p><span className="flex gap-3">{manual && <button type="button" tabIndex={-1} className="text-[13px] font-semibold text-info hover:underline" onClick={() => onChange(list, false)}>Oldest first</button>}{list.length > 0 && <button type="button" tabIndex={-1} className="text-[13px] font-semibold text-info hover:underline" onClick={() => onChange([], true)}>Keep on account</button>}</span></div>
      <div className="mt-1.5 max-h-64 overflow-auto"><table className="w-full text-[13.5px]"><thead className="text-left text-xs text-muted"><tr><th className="py-1 pr-3 font-semibold">Bill</th><th className="pr-3 font-semibold">Due</th><th className="pr-3 text-right font-semibold">Pending</th><th className="w-36 text-right font-semibold">This entry</th></tr></thead>
        <tbody>{open.map((b) => { const late = b.due_date ? -daysUntil(b.due_date) : 0, v = of(b.number!); return <tr key={b.number} className="border-t border-line"><td className="py-1 pr-3 font-semibold whitespace-nowrap text-navy">{b.number}</td><td className="pr-3 whitespace-nowrap">{shortDate(b.due_date)}{late > 0 && <Pill tone="bad" className="ml-2">{late} days late</Pill>}</td><td className="tnum pr-3 text-right">{amt0(b.outstanding)}</td><td className="py-1"><AmountInput label={`Settle ${b.number}`} className="h-8" invalid={!!v && v > paise(b.outstanding)} value={v} onChange={(x) => onChange([...list.filter((l) => l.ref !== b.number), ...(x ? [{ kind: 'Against' as const, ref: b.number!, amount: x }] : [])], true)} /></td></tr> })}</tbody></table></div>
      <OnAccount value={left(amount, list)} over="More is settled than entered" />
    </div>
  )
}
