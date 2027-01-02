import { AGE_BUCKETS, ageBucket } from '@shared'
import { useQuery } from '@tanstack/react-query'
import { BookOpen, ChevronRight, Phone, Search } from 'lucide-react'
import { Fragment, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { api } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { date, isoToday } from '@/lib/format'
import { Button, Empty, Load, Pill, Segmented, cx } from '@/ui/core'
import { ExportMenu, Page, type PageProps } from '../../kit'
import { amt, amt0, entryUrl, ledgerUrl, total, useVoucherKeys, type Bill, type Side } from './lib'

export interface Party { id: number; party: string; phone: string | null; bills: Bill[]; billed: number; onAccount: number; total: number; overdue: number; worst: number; age: number[] }
/** Bills grouped by party, the largest first. */
export function byParty(bills: Bill[]): Party[] {
  const m = new Map<number, Bill[]>()
  for (const b of bills) m.set(b.party_id, [...(m.get(b.party_id) ?? []), b])
  return [...m.values()].map((bs) => {
    const real = bs.filter((b) => b.number !== null)
    return { id: bs[0].party_id, party: bs[0].party, phone: bs[0].phone, bills: bs, billed: total(real, 'outstanding'), onAccount: total(bs.filter((b) => b.number === null), 'outstanding'), total: total(bs, 'outstanding'), overdue: total(real.filter((b) => b.overdue_days > 0), 'outstanding'), worst: Math.max(0, ...real.map((b) => b.overdue_days)), age: AGE_BUCKETS.map((a) => total(real.filter((b) => ageBucket(b.overdue_days) === a), 'outstanding')) }
  }).sort((a, b) => b.total - a.total)
}
const th = 'px-2 py-2 font-semibold whitespace-nowrap', num = 'tnum px-2 text-right whitespace-nowrap'

/** Who owes us, or whom we owe, with every pending bill. Worked out from posted vouchers only. */
export function Outstanding({ item, module }: PageProps) {
  const side = item.param as Side, rec = side === 'receivable', [sp] = useSearchParams(), nav = useNavigate(), { can } = useAuth()
  const [on, setOn] = useState(isoToday()), [late, setLate] = useState(false), [view, setView] = useState<'party' | 'bill'>('party'), [term, setTerm] = useState(''), [shown, setShown] = useState<Set<number>>(() => new Set([Number(sp.get('party'))].filter(Boolean)))
  const q = useQuery({ queryKey: ['outstanding', on], queryFn: () => api.get<{ receivable: Bill[]; payable: Bill[] }>('/accounting/outstanding', { on }) })
  useVoucherKeys((t) => nav(entryUrl({ type: t })), can('finance', 'create'))
  const all = useMemo(() => byParty(q.data?.[side] ?? []), [q.data, side]), t = term.trim().toLowerCase()
  const rows = all.filter((p) => (!late || p.overdue > 0) && (!t || p.party.toLowerCase().includes(t) || p.bills.some((b) => b.number?.toLowerCase().includes(t)))).sort((a, b) => Number(b.id === Number(sp.get('party'))) - Number(a.id === Number(sp.get('party'))))
  const bills = rows.flatMap((p) => p.bills.filter((b) => b.number !== null && (!late || b.overdue_days > 0) && (!t || p.party.toLowerCase().includes(t) || b.number.toLowerCase().includes(t)))).sort((a, b) => b.overdue_days - a.overdue_days || String(a.due_date).localeCompare(String(b.due_date)))
  const pay = can('finance', 'create'), verb = rec ? 'Receive' : 'Pay', type = rec ? 'Receipt' as const : 'Payment' as const, k = rec ? 'c' : 'v', who = rec ? 'Customer' : 'Supplier'
  const toggle = (id: number) => { const s = new Set(shown); if (s.has(id)) s.delete(id); else s.add(id); setShown(s) }
  const billCols = [{ key: 'party', label: who }, { key: 'number', label: 'Bill no.' }, { key: 'doc_date', label: 'Bill date', type: 'date' }, { key: 'due_date', label: 'Due date', type: 'date' }, { key: 'amount', label: 'Bill amount', type: 'money' }, { key: 'outstanding', label: 'Pending', type: 'money' }, { key: 'overdue_days', label: 'Days overdue', type: 'number' }]
  const partyCols = [{ key: 'party', label: who }, { key: 'phone', label: 'Phone' }, ...AGE_BUCKETS.map((a, i) => ({ key: `a${i}`, label: a, type: 'money' })), { key: 'onAccount', label: 'On account', type: 'money' }, { key: 'total', label: 'Total', type: 'money' }]
  return (
    <Page item={item} module={module} actions={<Link to={`/erp/business/finance/${rec ? 'payable' : 'receivable'}`} className="text-sm font-semibold text-info hover:underline">See {rec ? 'payable' : 'receivable'} outstanding</Link>}>
      <Load q={q}>{() => <>
        <dl className="mb-3 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line bg-line shadow-card lg:grid-cols-4">{([[rec ? 'Total to receive' : 'Total to pay', total(all, 'total'), `${all.length} ${rec ? 'customers' : 'suppliers'}`, ''], ['Overdue', total(all, 'overdue'), `${all.filter((p) => p.overdue > 0).length} of ${all.length} ${rec ? 'customers' : 'suppliers'}`, 'text-bad'], ['Not due yet', total(all.map((p) => ({ v: p.age[0] })), 'v'), 'Within credit days', ''], ['On account', total(all, 'onAccount'), rec ? 'Received without a bill' : 'Paid without a bill', '']] as const).map(([l, v, n, c]) => <div key={l} className="bg-white px-3.5 py-3.5 sm:px-5"><dt className="text-[13.5px] text-muted">{l}</dt><dd className={cx('tnum mt-1 font-display text-[15px] font-extrabold sm:text-xl text-navy', v ? c : '')}>₹{amt0(l === 'On account' ? Math.abs(v) : v)}</dd><dd className="text-[13px] text-muted">{n}</dd></div>)}</dl>
        <section className="overflow-hidden rounded-xl border border-line bg-white shadow-card">
          <div className="no-print flex flex-wrap items-center gap-2.5 border-b border-line px-4 py-3">
            <Segmented label="View" value={view} onChange={setView} options={[{ key: 'party', label: `By ${who.toLowerCase()}` }, { key: 'bill', label: 'Bill by bill' }]} />
            <label className="relative w-full sm:w-56"><Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint" /><input type="search" className="field pl-9" placeholder="Name or bill number" aria-label="Search outstanding" value={term} onChange={(e) => setTerm(e.target.value)} /></label>
            <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" className="size-4 accent-brand" checked={late} onChange={(e) => setLate(e.target.checked)} />Overdue only</label>
            <label className="flex items-center gap-2 text-sm text-muted">As on<input type="date" className="field w-38" value={on} onChange={(e) => e.target.value && setOn(e.target.value)} /></label>
            <div className="ml-auto flex items-center gap-2.5">{view === 'party' && rows.length > 0 && <Button size="sm" variant="ghost" onClick={() => setShown(shown.size ? new Set() : new Set(rows.map((p) => p.id)))}>{shown.size ? 'Close all' : 'Open all'}</Button>}<ExportMenu module="finance" title={item.label} cols={view === 'bill' ? billCols : partyCols} rows={view === 'bill' ? bills : rows.map((p) => ({ ...p, ...Object.fromEntries(p.age.map((v, i) => [`a${i}`, v])) }))} sub={`As on ${date(on)}`} /></div>
          </div>
          <div className="print-area overflow-x-auto"><p className="hidden px-5 pt-4 font-bold text-navy print:block">{item.label}, as on {date(on)}</p>
            {!rows.length || (view === 'bill' && !bills.length) ? <Empty title={all.length ? 'Nothing matches' : rec ? 'Nobody owes you anything' : 'Nothing is owed'} /> : view === 'bill' ? (
              <table className="w-full min-w-[860px] text-sm"><thead className="bg-paper text-left text-[13px] text-muted"><tr><th className={cx(th, 'pl-5')}>{who}</th><th className={th}>Bill no.</th><th className={th}>Bill date</th><th className={th}>Due date</th><th className={cx(th, 'text-right')}>Bill amount</th><th className={cx(th, 'text-right')}>Pending</th><th className={th}>Overdue</th><th className="no-print w-24" /></tr></thead><tbody>{bills.map((b) => <tr key={b.party_id + b.number!} className="border-t border-line hover:bg-paper/60"><td className="py-2 pr-3 pl-5 font-semibold text-navy">{b.party}</td><BillCells b={b} /><td className="no-print pr-4 text-right">{pay && <Button size="sm" variant="outline" to={entryUrl({ type, party: k + b.party_id, bill: b.number! })}>{verb}</Button>}</td></tr>)}</tbody><tfoot><tr className="border-t-2 border-line bg-paper/70 font-bold text-navy"><td className="py-2.5 pl-5" colSpan={5}>Total of {bills.length} bills</td><td className={num}>{amt(total(bills, 'outstanding'))}</td><td colSpan={2} /></tr></tfoot></table>
            ) : (
              <table className="w-full min-w-[1040px] text-sm"><thead className="bg-paper text-left text-[13px] text-muted"><tr><th className={cx(th, 'pl-5')}>{who}</th>{AGE_BUCKETS.map((a) => <th key={a} className={cx(th, 'text-right')}>{a}</th>)}<th className={cx(th, 'text-right')}>On account</th><th className={cx(th, 'text-right')}>Total</th><th className="no-print w-24" /></tr></thead>
                <tbody>{rows.map((p) => { const op = shown.has(p.id); return <Fragment key={p.id}><tr className={cx('cursor-pointer border-t border-line hover:bg-amber-soft/50', op && 'bg-paper/60')} onClick={(e) => { if (!(e.target as HTMLElement).closest('a,button')) toggle(p.id) }}><td className="min-w-58 py-2 pr-2 pl-3"><button type="button" aria-expanded={op} onClick={() => toggle(p.id)} className="flex items-center gap-1.5 rounded px-2 text-left font-semibold text-navy hover:underline"><ChevronRight className={cx('no-print size-4 shrink-0 text-faint transition-transform', op && 'rotate-90')} />{p.party}</button><span className="ml-7.5 flex gap-3 text-[13px]">{p.worst > 0 && <span className="text-bad">{p.worst} days late</span>}<Link className="no-print inline-flex items-center gap-1 text-info hover:underline" to={ledgerUrl(k + p.id)}><BookOpen className="size-3.5" />Ledger</Link></span></td>{p.age.map((v, i) => <td key={i} className={cx(num, i > 0 && v && (i > 2 ? 'font-semibold text-bad' : 'text-warn'))}>{amt(v)}</td>)}<td className={cx(num, 'text-muted')}>{p.onAccount ? amt0(p.onAccount) : ''}</td><td className={cx(num, 'font-bold text-navy')}>{amt0(p.total)}</td><td className="no-print pr-4 text-right whitespace-nowrap">{pay && <Button size="sm" variant="outline" to={entryUrl({ type, party: k + p.id })}>{verb}</Button>}</td></tr>
                  {op && <tr className="bg-paper/60"><td colSpan={9} className="px-4 pb-4 md:pl-11"><div className="overflow-x-auto rounded-lg border border-line bg-white">{p.phone && <p className="flex items-center gap-2 border-b border-line px-3 py-2 text-[13px]"><Phone className="size-3.5 text-faint" /><a className="font-semibold text-info hover:underline" href={`tel:${p.phone}`}>{p.phone}</a></p>}<table className="w-full text-[13.5px]"><thead className="text-left text-xs text-muted"><tr><th className={th}>Bill no.</th><th className={th}>Bill date</th><th className={th}>Due date</th><th className={cx(th, 'text-right')}>Bill amount</th><th className={cx(th, 'text-right')}>Pending</th><th className={th}>Overdue</th><th /></tr></thead><tbody>{p.bills.map((b) => b.number === null ? <tr key="on" className="border-t border-line text-muted"><td className="px-3 py-1.5" colSpan={4}>On account, not yet set against a bill</td><td className={num}>{amt0(b.outstanding)}</td><td colSpan={2} /></tr> : <tr key={b.number} className="border-t border-line"><BillCells b={b} /><td className="no-print py-1 pr-3 text-right">{pay && <Link className="font-semibold text-info hover:underline" to={entryUrl({ type, party: k + p.id, bill: b.number })}>{verb}</Link>}</td></tr>)}</tbody></table></div></td></tr>}</Fragment> })}</tbody>
                <tfoot><tr className="border-t-2 border-line bg-paper/70 font-bold text-navy"><td className="py-2.5 pl-5">Total</td>{AGE_BUCKETS.map((a, i) => <td key={a} className={num}>{amt(total(rows.map((p) => ({ v: p.age[i] })), 'v'))}</td>)}<td className={num}>{total(rows, 'onAccount') ? amt0(total(rows, 'onAccount')) : ''}</td><td className={num}>{amt0(total(rows, 'total'))}</td><td className="no-print" /></tr></tfoot></table>)}
          </div>
        </section>
        <p className="mt-3 text-[13px] text-muted">Every posted sale, purchase, receipt and payment updates this page at once. Drafts and cancelled vouchers are left out.</p>
      </>}</Load>
    </Page>
  )
}
const BillCells = ({ b }: { b: Bill }) => <><td className="px-3 py-1.5 whitespace-nowrap">{b.voucher_id ? <Link className="font-semibold text-info hover:underline" to={entryUrl({ id: b.voucher_id })}>{b.number}</Link> : <span className="font-semibold">{b.number}</span>}</td><td className="px-3 whitespace-nowrap">{date(b.doc_date)}</td><td className="px-3 whitespace-nowrap">{date(b.due_date)}</td><td className={num}>{amt(b.amount)}</td><td className={cx(num, 'font-semibold text-navy')}>{amt0(b.outstanding)}</td><td className="px-3">{b.overdue_days > 0 ? <Pill tone={b.overdue_days > 60 ? 'bad' : 'warn'}>{b.overdue_days} days</Pill> : <span className="text-[13px] text-muted">Not due</span>}</td></>
