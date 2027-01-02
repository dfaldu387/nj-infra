import { VOUCHER_TYPES } from '@shared'
import { useQuery } from '@tanstack/react-query'
import { ChevronRight, Plus } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { api } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { date, isoToday, monthLabel } from '@/lib/format'
import { Button, Empty, Load, Segmented, Select, Status, cx } from '@/ui/core'
import { ExportMenu, Page, useRange, type PageProps } from '../../kit'
import { EntryButtons } from './EntryButtons'
import { LedgerPicker } from './LedgerPicker'
import { amt, drcr, entryUrl, ledgerUrl, total, useLedgers, useVoucherKeys } from './lib'

const th = 'px-3 py-2 font-semibold whitespace-nowrap', num = 'tnum px-3 text-right whitespace-nowrap'
/** The white sheet every book is printed on. */
const Sheet = ({ children, tools }: { children: ReactNode; tools?: ReactNode }) => <section className="overflow-hidden rounded-xl border border-line bg-white shadow-card">{tools && <div className="no-print flex flex-wrap items-center gap-2.5 border-b border-line px-4 py-3">{tools}</div>}<div className="print-area overflow-x-auto">{children}</div></section>
const open = (e: React.KeyboardEvent, go: () => void) => { if (e.key === 'Enter') { e.preventDefault(); go() } }

/** Every voucher in order. Opens on the current month. */
export function DayBook({ item, module }: PageProps) {
  const range = useRange({ from: isoToday().slice(0, 8) + '01', to: isoToday() }), [type, setType] = useState(''), nav = useNavigate(), { can } = useAuth()
  const q = useQuery({ queryKey: ['day-book', range.from, range.to, type], queryFn: () => api.get<any[]>('/accounting/day-book', { from: range.from, to: range.to, type }) })
  useVoucherKeys((t) => nav(entryUrl({ type: t })), can('finance', 'create'))
  const span = range.from === range.to && range.to === isoToday() ? 'today' : range.from === isoToday().slice(0, 8) + '01' ? 'month' : ''
  const cols = [{ key: 'voucher_date', label: 'Date', type: 'date' }, { key: 'party', label: 'Particulars' }, { key: 'type', label: 'Voucher type' }, { key: 'code', label: 'Voucher no.' }, { key: 'reference', label: 'Reference' }, { key: 'narration', label: 'Narration' }, { key: 'amount', label: 'Amount', type: 'money' }, { key: 'status', label: 'Status' }]
  return (
    <Page item={item} module={module} actions={<>{range.control}</>}>
      {can('finance', 'create') && <div className="mb-3"><EntryButtons onPick={(t) => nav(entryUrl({ type: t }))} /></div>}
      <Load q={q}>{(rows) => {
        const posted = rows.filter((r) => r.status === 'Posted'), left = rows.length - posted.length
        return <Sheet tools={<><Segmented label="Period" value={span} onChange={(k) => range.set({ from: k === 'today' ? isoToday() : isoToday().slice(0, 8) + '01', to: isoToday() })} options={[{ key: 'today', label: 'Today' }, { key: 'month', label: 'This month' }]} /><Select label="Voucher type" value={type} onChange={setType}><option value="">All types</option>{VOUCHER_TYPES.map((t) => <option key={t}>{t}</option>)}</Select><span className="text-[13px] text-muted">{rows.length} vouchers{left ? `, ${left} draft or cancelled and not in the total` : ''}</span><div className="ml-auto"><ExportMenu module="finance" title="Day book" cols={cols} rows={rows} sub={`${date(range.from)} to ${date(range.to)}`} /></div></>}>
          {rows.length ? <table className="w-full min-w-[820px] text-sm"><thead className="bg-paper text-left text-[13px] text-muted"><tr><th className={cx(th, 'pl-5')}>Date</th><th className={th}>Particulars</th><th className={th}>Type</th><th className={th}>Voucher no.</th><th className={th}>Narration</th><th className={cx(th, 'pr-5 text-right')}>Amount</th></tr></thead>
            <tbody>{rows.map((r, i) => <tr key={r.id} tabIndex={0} onClick={() => nav(entryUrl({ id: r.id }))} onKeyDown={(e) => open(e, () => nav(entryUrl({ id: r.id })))} className={cx('cursor-pointer border-t border-line hover:bg-amber-soft/60 focus:bg-amber-soft/60', r.status === 'Cancelled' && 'text-muted line-through')}><td className="py-2 pr-3 pl-5 whitespace-nowrap">{rows[i - 1]?.voucher_date === r.voucher_date ? '' : date(r.voucher_date)}</td><td className="px-3 font-semibold text-navy">{r.party}{r.status !== 'Posted' && <Status value={r.status} tone={r.status === 'Draft' ? 'warn' : 'bad'} className="ml-2" />}</td><td className="px-3">{r.type}</td><td className="px-3 whitespace-nowrap">{r.code}</td><td className="px-3 text-muted"><span className="line-clamp-1 max-w-80">{r.narration}</span></td><td className={cx(num, 'pr-5 font-semibold')}>{amt(r.amount)}</td></tr>)}</tbody>
            <tfoot><tr className="border-t-2 border-line bg-paper/70 font-bold text-navy"><td className="py-2.5 pl-5" colSpan={5}>Total of posted vouchers</td><td className={cx(num, 'pr-5')}>{amt(total(posted, 'amount')) || '0.00'}</td></tr></tfoot></table> : <Empty title="No vouchers in this period" />}
        </Sheet>
      }}</Load>
    </Page>
  )
}

/** One ledger: account, customer or supplier. `param` limits it to cash or bank books. */
export function Ledger({ item, module }: PageProps) {
  const [sp, setSp] = useSearchParams(), start = sp.get('from') && sp.get('to') ? { from: sp.get('from')!, to: sp.get('to')! } : undefined, range = useRange(start), ledgers = useLedgers(), nav = useNavigate(), { can } = useAuth(), [view, setView] = useState<'entries' | 'months'>('entries')
  const fits = ledgers.data?.filter((l) => !item.param || l.kind === item.param) ?? [], key = sp.get('key') ?? (item.param ? fits[0]?.key : '') ?? '', cur = ledgers.data?.find((l) => l.key === key)
  const q = useQuery({ queryKey: ['ledger', key, range.from, range.to], queryFn: () => api.get<{ opening: number; rows: any[]; closing: number }>('/accounting/ledger', { key, from: range.from, to: range.to }), enabled: !!key })
  const rank = useMemo(() => (item.param ? (l: any) => (l.kind === item.param ? 0 : null) : undefined), [item.param])
  const choose = (k: string) => setSp({ key: k }, { replace: true }), party = cur && cur.of !== 'account'
  useVoucherKeys((t) => nav(entryUrl({ type: t })), can('finance', 'create'))
  const cols = [{ key: 'voucher_date', label: 'Date', type: 'date' }, { key: 'particulars', label: 'Particulars' }, { key: 'type', label: 'Voucher type' }, { key: 'code', label: 'Voucher no.' }, { key: 'reference', label: 'Reference' }, { key: 'narration', label: 'Narration' }, { key: 'debit', label: 'Debit', type: 'money' }, { key: 'credit', label: 'Credit', type: 'money' }, { key: 'bal', label: 'Balance' }]
  return (
    <Page item={item} module={module} actions={range.control}>
      <div className="no-print mb-3 flex flex-wrap items-center gap-3"><div className="w-full sm:w-96"><LedgerPicker label="Ledger" value={key} rank={rank} onPick={(l) => choose(l.key)} placeholder={item.param ? `Choose a ${item.param.toLowerCase()} account` : 'Type an account, customer or supplier'} autoFocus={!key && !item.param} /></div>{cur && <span className="text-sm text-muted">{cur.grp}{party && <> · <Link className="font-semibold text-info hover:underline" to={`/erp/business/finance/${cur.of === 'customer' ? 'receivable' : 'payable'}?party=${cur.id}`}>Pending bills</Link></>}</span>}</div>
      {!key ? ledgers.data && <Sheet><Empty title="Choose a ledger">{item.param && !fits.length ? `There is no ${item.param.toLowerCase()} account yet.` : 'Type part of a name above to see every entry and the running balance.'}</Empty></Sheet> : <Load q={q}>{(d) => {
        const debit = total(d.rows, 'debit'), credit = total(d.rows, 'credit'), months = [...new Set(d.rows.map((r) => r.voucher_date.slice(0, 7) as string))].map((m) => { const xs = d.rows.filter((r) => r.voucher_date.startsWith(m)); return { m, debit: total(xs, 'debit'), credit: total(xs, 'credit'), closing: xs.at(-1).balance } })
        const openMonth = (m: string) => { const end = new Date(Date.UTC(+m.slice(0, 4), +m.slice(5), 0)).toISOString().slice(0, 10), f = `${m}-01`; range.set({ from: f > range.from ? f : range.from, to: end < range.to ? end : range.to }); setView('entries') }
        return <Sheet tools={<><Segmented label="View" value={view} onChange={setView} options={[{ key: 'entries', label: 'Entries' }, { key: 'months', label: 'Month by month' }]} /><div className="ml-auto flex items-center gap-2.5">{party && can('finance', 'create') && <Button size="sm" variant="outline" to={entryUrl({ type: cur.of === 'customer' ? 'Receipt' : 'Payment', party: key })}><Plus className="size-4" />{cur.of === 'customer' ? 'Receive' : 'Pay'}</Button>}<ExportMenu module="finance" title={`Ledger ${cur?.label ?? ''}`} cols={cols} rows={d.rows.map((r) => ({ ...r, bal: drcr(r.balance) }))} sub={`${date(range.from)} to ${date(range.to)}. Opening ${drcr(d.opening)}, closing ${drcr(d.closing)}`} /></div></>}>
          <p className="hidden px-5 pt-4 font-bold text-navy print:block">{cur?.label}, {date(range.from)} to {date(range.to)}</p>
          {view === 'months' ? <table className="w-full min-w-[560px] text-sm"><thead className="bg-paper text-left text-[13px] text-muted"><tr><th className={cx(th, 'pl-5')}>Month</th><th className={cx(th, 'text-right')}>Debit</th><th className={cx(th, 'text-right')}>Credit</th><th className={cx(th, 'pr-5 text-right')}>Closing balance</th></tr></thead><tbody><tr className="border-t border-line text-muted"><td className="py-2 pl-5" colSpan={3}>Opening balance</td><td className={cx(num, 'pr-5')}>{drcr(d.opening)}</td></tr>{months.map((m) => <tr key={m.m} tabIndex={0} onClick={() => openMonth(m.m)} onKeyDown={(e) => open(e, () => openMonth(m.m))} className="cursor-pointer border-t border-line hover:bg-amber-soft/60 focus:bg-amber-soft/60"><td className="py-2 pl-5 font-semibold text-navy">{monthLabel(m.m)}</td><td className={num}>{amt(m.debit)}</td><td className={num}>{amt(m.credit)}</td><td className={cx(num, 'pr-5 font-semibold')}>{drcr(m.closing)}</td></tr>)}</tbody><Foot span={1} d={debit} c={credit} closing={d.closing} /></table>
            : <table className="w-full min-w-[860px] text-sm"><thead className="bg-paper text-left text-[13px] text-muted"><tr><th className={cx(th, 'pl-5')}>Date</th><th className={th}>Particulars</th><th className={th}>Type</th><th className={th}>Voucher no.</th><th className={cx(th, 'text-right')}>Debit</th><th className={cx(th, 'text-right')}>Credit</th><th className={cx(th, 'pr-5 text-right')}>Balance</th></tr></thead>
              <tbody><tr className="border-t border-line text-muted"><td className="py-2 pl-5 whitespace-nowrap">{date(range.from)}</td><td className="px-3" colSpan={5}>Opening balance</td><td className={cx(num, 'pr-5')}>{drcr(d.opening)}</td></tr>{d.rows.map((r) => <tr key={r.id} tabIndex={0} onClick={() => nav(entryUrl({ id: r.voucher_id }))} onKeyDown={(e) => open(e, () => nav(entryUrl({ id: r.voucher_id })))} className="cursor-pointer border-t border-line hover:bg-amber-soft/60 focus:bg-amber-soft/60"><td className="py-2 pr-3 pl-5 whitespace-nowrap">{date(r.voucher_date)}</td><td className="px-3"><span className="font-semibold text-navy">{r.particulars}</span>{r.narration && <span className="line-clamp-1 max-w-md text-[13px] text-muted">{r.narration}</span>}</td><td className="px-3">{r.type}</td><td className="px-3 whitespace-nowrap">{r.code}</td><td className={num}>{amt(r.debit)}</td><td className={num}>{amt(r.credit)}</td><td className={cx(num, 'pr-5 font-semibold')}>{drcr(r.balance)}</td></tr>)}{!d.rows.length && <tr className="border-t border-line"><td colSpan={7} className="py-10 text-center text-muted">No entries in this period</td></tr>}</tbody><Foot span={4} d={debit} c={credit} closing={d.closing} /></table>}
        </Sheet>
      }}</Load>}
    </Page>
  )
}
const Foot = ({ span, d, c, closing }: { span: number; d: number; c: number; closing: number }) => <tfoot><tr className="border-t-2 border-line bg-paper/70 font-bold text-navy"><td className="py-2.5 pl-5" colSpan={span}>Total and closing balance</td><td className={num}>{amt(d) || '0.00'}</td><td className={num}>{amt(c) || '0.00'}</td><td className={cx(num, 'pr-5')}>{drcr(closing)}</td></tr></tfoot>

interface Line { key: string; code: string; name: string; grp: string; nature: string; parties: 'customer' | 'vendor' | null; opening: number; debit: number; credit: number; closing: number }
/** Group, then ledger, then party, then voucher. */
export function TrialBalance({ item, module }: PageProps) {
  const range = useRange(), [shut, setShut] = useState<Set<string> | 'all'>('all'), [zero, setZero] = useState(false)
  const q = useQuery({ queryKey: ['trial-balance', range.from, range.to], queryFn: () => api.get<Line[]>('/accounting/trial-balance', { from: range.from, to: range.to }) })
  return (
    <Page item={item} module={module} actions={range.control}>
      <Load q={q}>{(all) => {
        const rows = all.filter((r) => zero || r.opening || r.debit || r.credit || r.closing), groups = [...new Set(rows.map((r) => r.grp))], isOpen = (g: string) => shut !== 'all' && !shut.has(g), toggle = (g: string) => { const s = shut === 'all' ? new Set(groups) : new Set(shut); if (s.has(g)) s.delete(g); else s.add(g); setShut(s) }
        const dr = total(rows.filter((r) => r.closing > 0), 'closing'), cr = -total(rows.filter((r) => r.closing < 0), 'closing'), off = Math.round((dr - cr) * 100)
        const cols = [{ key: 'grp', label: 'Group' }, { key: 'name', label: 'Ledger' }, { key: 'open', label: 'Opening' }, { key: 'debit', label: 'Debit', type: 'money' }, { key: 'credit', label: 'Credit', type: 'money' }, { key: 'cdr', label: 'Closing debit', type: 'money' }, { key: 'ccr', label: 'Closing credit', type: 'money' }]
        return <Sheet tools={<><Button size="sm" variant="outline" onClick={() => setShut(shut !== 'all' && !shut.size ? 'all' : new Set())}>{shut !== 'all' && !shut.size ? 'Show groups only' : 'Show all ledgers'}</Button><label className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-brand" checked={zero} onChange={(e) => setZero(e.target.checked)} />Include unused ledgers</label><div className="ml-auto"><ExportMenu module="finance" title="Trial balance" cols={cols} rows={rows.map((r) => ({ ...r, open: drcr(r.opening), cdr: r.closing > 0 ? r.closing : null, ccr: r.closing < 0 ? -r.closing : null }))} sub={`${date(range.from)} to ${date(range.to)}`} /></div></>}>
          <table className="w-full min-w-[820px] text-sm"><thead className="bg-paper text-left text-[13px] text-muted"><tr><th className={cx(th, 'pl-5')}>Particulars</th><th className={cx(th, 'text-right')}>Opening</th><th className={cx(th, 'text-right')}>Debit</th><th className={cx(th, 'text-right')}>Credit</th><th className={cx(th, 'text-right')}>Closing Dr</th><th className={cx(th, 'pr-5 text-right')}>Closing Cr</th></tr></thead>
            {groups.map((g) => { const xs = rows.filter((r) => r.grp === g), on = isOpen(g); return <tbody key={g}><tr className="border-t border-line bg-white font-bold text-navy"><td className="py-2 pl-3"><button type="button" aria-expanded={on} onClick={() => toggle(g)} className="flex items-center gap-1.5 rounded px-2 py-0.5 text-left hover:underline"><ChevronRight className={cx('no-print size-4 text-faint transition-transform', on && 'rotate-90')} />{g}</button></td><Figures6 r={{ opening: total(xs, 'opening'), debit: total(xs, 'debit'), credit: total(xs, 'credit'), closing: total(xs, 'closing') }} /></tr>{on && xs.map((r) => <LedgerLine key={r.key} r={r} range={range} />)}</tbody> })}
            <tfoot><tr className="border-t-2 border-line bg-paper/70 font-bold text-navy"><td className="py-2.5 pl-5" colSpan={2}>Total</td><td className={num}>{amt(total(rows, 'debit'))}</td><td className={num}>{amt(total(rows, 'credit'))}</td><td className={num}>{amt(dr)}</td><td className={cx(num, 'pr-5')}>{amt(cr)}</td></tr></tfoot></table>
          <p className={cx('border-t border-line px-5 py-3 text-[13px]', off ? 'font-semibold text-bad' : 'text-muted')}>{off ? `Debit and credit differ by ₹${amt(off / 100)}.` : 'Debit and credit agree. Open a group to see its ledgers, and a ledger to see its vouchers.'}</p>
        </Sheet>
      }}</Load>
    </Page>
  )
}
const Figures6 = ({ r }: { r: Pick<Line, 'opening' | 'debit' | 'credit' | 'closing'> }) => <><td className={num}>{r.opening ? drcr(r.opening) : ''}</td><td className={num}>{amt(r.debit)}</td><td className={num}>{amt(r.credit)}</td><td className={num}>{r.closing > 0 ? amt(r.closing) : ''}</td><td className={cx(num, 'pr-5')}>{r.closing < 0 ? amt(r.closing) : ''}</td></>
function LedgerLine({ r, range }: { r: Line; range: { from: string; to: string } }) {
  const nav = useNavigate(), [on, setOn] = useState(false), q = useQuery({ queryKey: ['party-balances', r.parties, range.from, range.to], queryFn: () => api.get<Line[]>(`/accounting/party-balances/${r.parties}`, { from: range.from, to: range.to }), enabled: on && !!r.parties })
  const go = () => (r.parties ? setOn(!on) : nav(r.key === 'pl' ? '/erp/business/finance/profit-loss' : ledgerUrl(r.key, range)))
  return <><tr tabIndex={0} aria-expanded={r.parties ? on : undefined} onClick={go} onKeyDown={(e) => open(e, go)} className="cursor-pointer border-t border-line/70 hover:bg-amber-soft/60 focus:bg-amber-soft/60"><td className="py-1.5 pr-3 pl-11 text-navy">{r.name}{r.parties && <span className="ml-2 text-[13px] text-info">{on ? 'Hide' : 'Show'} {r.parties === 'customer' ? 'customers' : 'suppliers'}</span>}</td><Figures6 r={r} /></tr>
    {on && (q.data ?? []).filter((p) => p.opening || p.debit || p.credit || p.closing).map((p) => <tr key={p.key} tabIndex={0} onClick={() => nav(ledgerUrl(p.key, range))} onKeyDown={(e) => open(e, () => nav(ledgerUrl(p.key, range)))} className="cursor-pointer border-t border-line/50 bg-paper/40 text-[13.5px] hover:bg-amber-soft/60 focus:bg-amber-soft/60"><td className="py-1.5 pr-3 pl-16">{p.name}</td><Figures6 r={p} /></tr>)}</>
}
