import { VOUCHER_TYPES, resourceMap, type VoucherType } from '@shared'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Ban, Plus, Printer, Save, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { api } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { date as showDate, isoToday } from '@/lib/format'
import { Button, Card, Empty, Load, Modal, Status, cx, useFeedback } from '@/ui/core'
import { Page, type PageProps } from '../../kit'
import { History } from '../../records/RecordDetail'
import { RecordForm } from '../../records/RecordForm'
import { AmountInput } from './AmountInput'
import { BillBox, type BillLine } from './BillBox'
import { EntryButtons } from './EntryButtons'
import { LedgerPicker } from './LedgerPicker'
import { amt0, drcr, entryUrl, ledgerUrl, paise, useLedgers, useVoucherKeys, type LedgerRow } from './lib'

interface Row { k: number; dr: boolean; key: string; amount: number | null; /** Typed by the person; other rows are worked out. */ typed: boolean; bills: BillLine[] | null; billsTyped: boolean }
interface Form { id: number; code: string; type: VoucherType; date: string; reference: string; narration: string; rows: Row[]; rate: number; status: string; source: string | null; source_id: number | null }
let serial = 0
const row = (dr: boolean, key = '', x: Partial<Row> = {}): Row => ({ k: ++serial, dr, key, amount: null, typed: false, bills: null, billsTyped: false, ...x })
const money = (l?: LedgerRow) => l?.kind === 'Cash' || l?.kind === 'Bank'
const isParty = (key: string) => key[0] === 'c' || key[0] === 'v'
const rateStore = 'nj-gst-rate'
const SOURCES: Record<string, [string, string]> = { client_invoices: ['customer invoice', 'invoices'], purchase_bills: ['purchase bill', 'purchase-invoices'], vendor_payments: ['supplier payment', 'vendor-payments'], expenses: ['expense', 'expenses'], incomes: ['income entry', 'income'] }

/** The lines each voucher type opens with. */
function starting(type: VoucherType, ledgers: LedgerRow[]): Row[] {
  const code = (c: string) => ledgers.find((l) => l.of === 'account' && l.code === c)?.key ?? '', bank = ledgers.find((l) => l.kind === 'Bank' && l.usable)?.key ?? ''
  switch (type) {
    case 'Payment': return [row(true), row(false, bank)]
    case 'Receipt': return [row(false), row(true, bank)]
    case 'Sales': return [row(true), row(false, code('4000')), row(false, code('2100'))]
    case 'Purchase': return [row(false), row(true, code('5000')), row(true, code('1200'))]
    default: return [row(true), row(false)]
  }
}
/** Fills what follows from the typed amounts: GST from the rate, then the balancing line. */
function work(f: Form, of: Map<string, LedgerRow>): Row[] {
  const trade = f.type === 'Sales' || f.type === 'Purchase', tax = trade ? of.get(f.rows.find((r) => of.get(r.key)?.code === (f.type === 'Sales' ? '2100' : '1200') && of.get(r.key)?.of === 'account')?.key ?? '')?.key : undefined
  const base = f.rows.reduce((a, r) => { const l = of.get(r.key); return r.typed && r.dr === (f.type === 'Purchase') && l && ['Income', 'Expense', 'Asset'].includes(l.nature) && l.key !== tax ? a + (r.amount ?? 0) : a }, 0)
  const rows = f.rows.map((r) => (r.typed ? r : { ...r, amount: tax && r.key === tax ? Math.round((base * Math.round(f.rate * 100)) / 10000) || null : null }))
  const open = rows.filter((r) => !r.typed && r.key && r.key !== tax), last = trade ? open[0] : open.at(-1)
  if (!last) return rows
  const diff = rows.reduce((a, r) => a + (r.dr ? 1 : -1) * (r.amount ?? 0), 0), need = last.dr ? -diff : diff
  return rows.map((r) => (r === last ? { ...r, amount: need > 0 ? need : null } : r))
}
/** Which ledgers fit a line, the likeliest first. */
const ranker = (type: VoucherType, dr: boolean) => (l: LedgerRow): number | null => {
  if (!l.usable) return null
  const cash = money(l)
  if (type === 'Contra') return cash ? 0 : null
  if (type === 'Journal') return cash ? null : 0
  if (type === 'Payment') return dr ? (l.of === 'vendor' ? 0 : l.nature === 'Expense' ? 1 : cash ? 5 : 2) : cash ? 0 : l.code === '2110' ? 1 : 3
  if (type === 'Receipt') return dr ? (cash ? 0 : 3) : l.of === 'customer' ? 0 : l.nature === 'Income' ? 1 : cash ? 5 : 2
  if (type === 'Sales') return dr ? (l.of === 'customer' ? 0 : cash ? 1 : 3) : l.nature === 'Income' ? 0 : l.kind === 'Tax' ? 1 : 3
  return dr ? (l.nature === 'Expense' ? 0 : l.kind === 'Tax' ? 1 : 3) : l.of === 'vendor' ? 0 : cash ? 1 : 3
}

export default function VoucherEntry(props: PageProps) {
  const [sp] = useSearchParams(), id = Number(sp.get('id')) || 0, ledgers = useLedgers()
  const q = useQuery({ queryKey: ['voucher', id], queryFn: () => api.get(`/accounting/vouchers/${id}`), enabled: id > 0 })
  const asked = VOUCHER_TYPES.find((t) => t === sp.get('type')) ?? 'Payment', party = sp.get('party') ?? '', bill = sp.get('bill') ?? ''
  return <Load q={ledgers}>{(all) => id ? <Load q={q}>{(v) => <Voucher key={`${id}-${v.updated_at}`} {...props} ledgers={all} saved={v} type={v.type} />}</Load> : <Voucher key={`new-${asked}-${party}-${bill}`} {...props} ledgers={all} type={asked} party={party} bill={bill} />}</Load>
}

function Voucher({ item, module, ledgers, saved, type, party, bill }: PageProps & { ledgers: LedgerRow[]; saved?: any; type: VoucherType; party?: string; bill?: string }) {
  const of = useMemo(() => new Map(ledgers.map((l) => [l.key, l])), [ledgers]), nav = useNavigate(), qc = useQueryClient(), { toast, confirm } = useFeedback(), { can } = useAuth(), box = useRef<HTMLDivElement>(null)
  const fresh = useCallback((date: string, rate: number, withParty = false): Form => {
    const rows = starting(type, ledgers)
    if (withParty && party && of.has(party)) rows[0] = { ...rows[0], key: party }
    return { id: 0, code: '', type, date, reference: '', narration: '', rows, rate, status: 'Posted', source: null, source_id: null }
  }, [type, ledgers, party, of])
  const [f, setF] = useState<Form>(() => saved
    ? { id: saved.id, code: saved.code, type: saved.type, date: saved.voucher_date, reference: saved.reference ?? '', narration: saved.narration ?? '', rate: 0, status: saved.status, source: saved.source, source_id: saved.source_id, rows: saved.lines.map((l: any) => row(l.debit > 0, l.customer_id ? `c${l.customer_id}` : l.vendor_id ? `v${l.vendor_id}` : `a${l.account_id}`, { amount: paise(l.debit || l.credit), typed: true, billsTyped: true, bills: l.bills.filter((b: any) => b.ref).map((b: any) => ({ kind: b.kind, ref: b.ref, due_date: b.due_date ?? undefined, amount: paise(b.amount) })) })) }
    : fresh(isoToday(), Number(localStorage.getItem(rateStore) ?? 18), true))
  const [dirty, setDirty] = useState(false), [busy, setBusy] = useState(false), [last, setLast] = useState<{ id: number; code: string } | null>(null), [err, setErr] = useState<Record<string, string>>({}), [create, setCreate] = useState<{ res: string; k: number; name: string } | null>(null), [cancelling, setCancelling] = useState(false)
  const may = saved ? saved.may.edit && !saved.source && saved.status !== 'Cancelled' : can('finance', 'create')
  const rows = useMemo(() => (saved && !dirty ? f.rows : work(f, of)), [f, of, saved, dirty]), sum = (dr: boolean) => rows.reduce((a, r) => a + (r.dr === dr ? r.amount ?? 0 : 0), 0), dr = sum(true), cr = sum(false), diff = dr - cr
  const change = (x: Partial<Form>) => { setF((o) => ({ ...o, ...x })); setDirty(true); setErr({}) }
  const setRow = (k: number, x: Partial<Row>) => { setF((o) => ({ ...o, rows: o.rows.map((r) => (r.k === k ? { ...r, ...x } : r)) })); setDirty(true); setErr({}) }
  // Bill details filled in by the screen itself do not count as an edit.
  const setBills = (k: number, bills: BillLine[], billsTyped: boolean) => { setF((o) => ({ ...o, rows: o.rows.map((r) => (r.k === k ? { ...r, bills, billsTyped } : r)) })); if (billsTyped) setDirty(true) }

  // "Receive" on one bill opens with that bill and its pending amount.
  const wanted = useQuery({ queryKey: ['party-bills', party?.[0] === 'v' ? 'payable' : 'receivable', Number(party?.slice(1)), 0], queryFn: () => api.get<any[]>(`/accounting/bills/${party![0] === 'v' ? 'payable' : 'receivable'}/${party!.slice(1)}`), enabled: !saved && !!party && !!bill }), placed = useRef(false)
  useEffect(() => { const b = wanted.data?.find((x) => x.number === bill); if (!b || placed.current) return; placed.current = true; const amount = paise(b.outstanding); setRow(f.rows[0].k, { amount, typed: true, bills: [{ kind: 'Against', ref: bill!, amount }], billsTyped: true }) }, [wanted.data]) // eslint-disable-line react-hooks/exhaustive-deps

  // The party is already chosen when coming from a bill, so start at the amount.
  useEffect(() => { if (!saved && party) box.current?.querySelector<HTMLElement>('[data-row] [inputmode=decimal]')?.focus() }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const fields = () => [...(box.current?.querySelectorAll<HTMLElement>('[data-f]:not(:disabled)') ?? [])]
  const next = (from: Element | null) => { const all = fields(), i = all.indexOf(from as HTMLElement); all[i + 1]?.focus() }
  const focusRow = (k: number) => requestAnimationFrame(() => box.current?.querySelector<HTMLElement>(`[data-row="${k}"] [role=combobox]`)?.focus())
  const addRow = () => { const r = row(diff < 0); setF((o) => ({ ...o, rows: [...o.rows, r] })); setDirty(true); focusRow(r.k) }
  /** After an amount: on to the next line, a new line while the two sides differ, or the narration. */
  const afterAmount = (r: Row, el: Element) => {
    const filled = rows.filter((x) => x.key), i = rows.findIndex((x) => x.k === r.k), follow = rows.slice(i + 1).find((x) => !x.key || x.amount === null)
    if (rows[i].key && isParty(rows[i].key) && (of.get(r.key)?.of === 'customer') === r.dr && (type === 'Sales' || type === 'Purchase')) return next(el)
    if (follow) return focusRow(follow.k)
    if (diff && filled.length === rows.length) return addRow()
    requestAnimationFrame(() => box.current?.querySelector<HTMLElement>('[name=narration]')?.focus())
  }
  const onKey = (e: React.KeyboardEvent) => {
    const el = e.target as HTMLElement
    if (e.key !== 'Enter' || e.defaultPrevented || el.tagName === 'BUTTON' || el.tagName === 'A' || !el.hasAttribute('data-f')) return
    e.preventDefault(); next(el)
  }

  const save = async (status: 'Posted' | 'Draft') => {
    if (busy || !may) return
    const used = rows.filter((r) => r.key || r.amount), bad: Record<string, string> = {}
    used.forEach((r) => { if (!r.key) bad[`${r.k}.account`] = 'Choose a ledger'; else if (!r.amount) bad[`${r.k}.amount`] = 'Enter an amount' })
    if (used.length < 2) return toast('Enter at least one debit and one credit.', 'bad')
    if (Object.keys(bad).length) { setErr(bad); return toast(Object.values(bad)[0], 'bad') }
    if (diff) return toast(`Debit and credit differ by ₹${amt0(Math.abs(diff) / 100)}.`, 'bad')
    if (used.some((r) => isParty(r.key) && r.bills === null)) return toast('Pending bills are still loading. Try again in a moment.', 'bad')
    setBusy(true)
    try {
      const body = { type: f.type, date: f.date, reference: f.reference, narration: f.narration, status, lines: used.map((r) => ({ account_id: r.key[0] === 'a' ? +r.key.slice(1) : null, customer_id: r.key[0] === 'c' ? +r.key.slice(1) : null, vendor_id: r.key[0] === 'v' ? +r.key.slice(1) : null, debit: r.dr ? r.amount! / 100 : 0, credit: r.dr ? 0 : r.amount! / 100, bills: isParty(r.key) ? r.bills!.filter((b) => b.amount).map((b) => ({ ...b, amount: b.amount / 100 })) : [] })) }
      const r = f.id ? await api.put<{ id: number; code: string }>(`/accounting/vouchers/${f.id}`, body) : await api.post<{ id: number; code: string }>('/accounting/vouchers', body)
      toast(status === 'Draft' ? `${r.code} kept as a draft. It is not in the books yet.` : `${f.type} ${r.code} saved`)
      setDirty(false)
      if (!f.id) {
        // Ready for the next entry of the same kind, on the same date.
        setLast(r); setF(fresh(f.date, f.rate)); setErr({})
        if (party) nav(entryUrl({ type }), { replace: true }); else requestAnimationFrame(() => box.current?.querySelector<HTMLElement>('[role=combobox]')?.focus())
      }
      await qc.invalidateQueries()
    } catch (e) {
      const x = e as Error & { fields?: Record<string, string> }, out: Record<string, string> = {}
      for (const [k, m] of Object.entries(x.fields ?? {})) { const l = /^lines\.(\d+)\.(\w+)/.exec(k); out[l ? `${used[+l[1]]?.k}.${l[2]}` : k] = m }
      setErr(out); toast(x.fields && x.message.startsWith('Some fields') ? Object.values(x.fields)[0] ?? x.message : x.message, 'bad')
    } finally { setBusy(false) }
  }
  const go = async (t: VoucherType) => {
    if (t === type && !saved) return
    if (dirty && !(await confirm({ title: 'Leave this entry?', body: 'What you typed has not been saved.', confirm: 'Leave', danger: true }))) return
    nav(entryUrl({ type: t }))
  }
  useVoucherKeys((t) => void go(t), can('finance', 'create'))
  const saveRef = useRef(save); saveRef.current = save
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (document.querySelector('[data-overlay]')) return
      if (e.key === 'F2') { e.preventDefault(); box.current?.querySelector<HTMLElement>('[name=date]')?.focus() }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); void saveRef.current('Posted') }
    }
    const away = (e: BeforeUnloadEvent) => { if (dirty) e.preventDefault() }
    document.addEventListener('keydown', key); window.addEventListener('beforeunload', away)
    return () => { document.removeEventListener('keydown', key); window.removeEventListener('beforeunload', away) }
  }, [dirty])

  if (!saved && !can('finance', 'create')) return <Page item={item} module={module}><Card><Empty title="Your role can view entries but not add them">Open the Day Book to see what has been entered.</Empty></Card></Page>
  const src = f.source ? SOURCES[f.source] : null, trade = type === 'Sales' || type === 'Purchase', ro = !may
  return (
    <Page item={{ ...item, label: saved ? `${f.type} ${f.code}` : item.label, desc: saved ? `Dated ${showDate(f.date)}` : item.desc }} module={module} badge={saved && <Status value={f.status} tone={f.status === 'Posted' ? 'good' : f.status === 'Draft' ? 'warn' : 'bad'} />}
      actions={saved && <><Button variant="outline" onClick={() => print()}><Printer className="size-4" />Print</Button>{saved.may.cancel && !saved.source && f.status !== 'Cancelled' && <Button variant="outline" onClick={() => setCancelling(true)}><Ban className="size-4 text-bad" />Cancel voucher</Button>}</>}>
      <div ref={box} onKeyDown={onKey} className="space-y-3">
        {can('finance', 'create') && <EntryButtons value={type} onPick={(t) => void go(t)} />}
        {src && <p className="rounded-lg bg-info-soft px-4 py-2.5 text-sm text-info">This voucher was made from a {src[0]}. <Link className="font-semibold underline" to={`/erp/business/finance/${src[1]}?id=${f.source_id}`}>Open the {src[0]}</Link> to change it, and this entry follows.</p>}
        {f.status === 'Cancelled' && <p className="rounded-lg bg-bad-soft px-4 py-2.5 text-sm text-bad">Cancelled. It keeps its number and lines for the record, but is not counted in any total.</p>}
        {f.status === 'Draft' && saved && <p className="rounded-lg bg-warn-soft px-4 py-2.5 text-sm text-warn">Draft. It is not in the books until you save and post it.</p>}
        <section className="print-area rounded-xl border border-line bg-white shadow-card">
          <div className="grid gap-3 border-b border-line px-4 py-3.5 sm:grid-cols-2 lg:grid-cols-[11rem_16rem_9rem_1fr] lg:px-5">
            <label className="block"><span className="mb-1 block text-[13px] font-semibold text-muted">Date <span className="font-normal">(F2)</span></span><input data-f name="date" type="date" required className="field font-semibold" aria-invalid={!!err.date} disabled={ro} value={f.date} onChange={(e) => e.target.value && change({ date: e.target.value })} /></label>
            <label className="block"><span className="mb-1 block text-[13px] font-semibold text-muted">{type === 'Purchase' ? 'Supplier bill no.' : type === 'Sales' ? 'Bill no.' : 'Reference'}</span><input data-f name="reference" className="field" maxLength={100} disabled={ro} placeholder={type === 'Sales' ? 'Blank uses the voucher no.' : 'Cheque, UTR or bill no.'} value={f.reference} onChange={(e) => change({ reference: e.target.value })} /></label>
            {trade && !saved ? <label className="block"><span className="mb-1 block text-[13px] font-semibold text-muted">GST %</span><select data-f className="field tnum" value={f.rate} onChange={(e) => { localStorage.setItem(rateStore, e.target.value); change({ rate: Number(e.target.value) }) }}>{[0, 0.25, 3, 5, 12, 18, 28, 40].map((r) => <option key={r} value={r}>{r}%</option>)}</select></label> : <span className="max-lg:hidden" />}
            <div className="flex items-end justify-end text-right"><div><p className="font-display text-xl font-extrabold text-navy">{f.type}</p><p className="text-[13px] text-muted">{f.code || (last ? <>Last saved: <Link className="font-semibold text-info hover:underline" to={entryUrl({ id: last.id })}>{last.code}</Link></> : 'Number is given on saving')}</p></div></div>
          </div>

          <div role="table" aria-label="Entries">
            <div role="row" className="hidden grid-cols-[4.5rem_1fr_11rem_11rem_2.25rem] gap-3 bg-paper px-5 py-2 text-[13px] font-semibold text-muted md:grid"><span role="columnheader">Dr / Cr</span><span role="columnheader">Particulars</span><span role="columnheader" className="text-right">Debit</span><span role="columnheader" className="text-right">Credit</span><span /></div>
            {rows.map((r, i) => {
              const l = of.get(r.key), n = i + 1, e1 = err[`${r.k}.account`], e2 = err[`${r.k}.amount`] ?? err[`${r.k}.debit`] ?? err[`${r.k}.credit`] ?? err[`${r.k}.bills`]
              const field = <div><AmountInput field={!ro} disabled={ro} label={`Line ${n} ${r.dr ? 'debit' : 'credit'}`} invalid={!!e2} auto={!r.typed && !!r.amount} value={r.amount} onChange={(v) => setRow(r.k, { amount: v, typed: v !== null })} /></div>
              return (
                <div key={r.k} role="row" data-row={r.k} className="grid grid-cols-[4.5rem_1fr_2.25rem] items-start gap-x-3 gap-y-2 border-t border-line px-4 py-2.5 md:grid-cols-[4.5rem_1fr_11rem_11rem_2.25rem] md:px-5"
                  onKeyDown={(e) => { const el = e.target as HTMLElement; if (e.key === 'Enter' && el.getAttribute('inputmode') === 'decimal' && el.hasAttribute('data-f')) { e.preventDefault(); e.stopPropagation(); afterAmount(r, el) } }}>
                  <button type="button" disabled={ro} aria-label={`Line ${n} is ${r.dr ? 'debit' : 'credit'}. Press D or C to change`} title="Press D for debit, C for credit" className={cx('h-9.5 rounded-lg border border-line text-sm font-bold', r.dr ? 'bg-brand-soft text-brand-deep' : 'bg-amber-soft text-amber-deep')}
                    onClick={() => setRow(r.k, { dr: !r.dr, bills: null, billsTyped: false })} onKeyDown={(e) => { const k = e.key.toLowerCase(); if (k === 'd' || k === 'c') { e.preventDefault(); setRow(r.k, { dr: k === 'd', bills: null, billsTyped: false }); focusRow(r.k) } }}>{r.dr ? 'Dr' : 'Cr'}</button>
                  <div className="min-w-0">
                    <LedgerPicker field label={`Line ${n} ledger`} autoFocus={!saved && !party && i === 0} disabled={ro} invalid={!!e1} value={r.key} rank={ranker(f.type, r.dr)} onPick={(x) => setRow(r.k, { key: x.key, bills: null, billsTyped: false })} onCreate={(res, name) => setCreate({ res, k: r.k, name })}
                      onDone={() => requestAnimationFrame(() => { const el = box.current?.querySelector<HTMLElement>(`[data-row="${r.k}"] [role=combobox]`); if (trade && i === 0 && !r.typed && rows[1]) return box.current?.querySelector<HTMLElement>(`[data-row="${rows[1].k}"] [inputmode=decimal]`)?.focus(); next(el ?? null) })} />
                    {l && <p className="mt-1 text-[13px] text-muted">Balance <Link tabIndex={-1} to={ledgerUrl(l.key)} className="tnum font-semibold text-steel hover:underline">{drcr(l.balance)}</Link></p>}
                  </div>
                  <div className="max-md:col-span-2 max-md:col-start-1 md:contents">{r.dr ? <>{field}<span className="max-md:hidden" /></> : <><span className="max-md:hidden" />{field}</>}</div>
                  <span className="max-md:col-start-3 max-md:row-start-1">{!ro && rows.length > 2 && <button type="button" tabIndex={-1} aria-label={`Remove line ${n}`} onClick={() => change({ rows: f.rows.filter((x) => x.k !== r.k) })} className="flex size-9 items-center justify-center rounded-lg text-faint hover:bg-paper hover:text-bad"><X className="size-4" /></button>}</span>
                  {(e1 || e2) && <p role="alert" className="text-[13px] font-semibold text-bad max-md:col-span-3 md:col-span-4 md:col-start-2">{e1 ?? e2}</p>}
                  {l && isParty(r.key) && !!r.amount && <div className="col-span-3 md:col-span-3 md:col-start-2"><BillBox key={r.key + r.dr} ledger={l} debit={r.dr} amount={r.amount} bills={r.bills} manual={r.billsTyped} onChange={(b, m) => setBills(r.k, b, m)} date={f.date} reference={f.reference} raises={trade} voucher={f.id} readOnly={ro} /></div>}
                </div>)
            })}
          </div>
          {!ro && <div className="border-t border-line px-4 py-2 md:px-5"><Button size="sm" variant="ghost" onClick={addRow}><Plus className="size-4" />Add line</Button></div>}
          <div className="grid grid-cols-2 gap-3 border-t-2 border-line bg-paper/70 px-4 py-3 font-bold text-navy md:grid-cols-[4.5rem_1fr_11rem_11rem_2.25rem] md:px-5">
            <span className={cx('self-center text-sm max-md:col-span-2 md:col-span-2', diff ? 'text-bad' : 'text-muted')}>{diff ? `Difference ₹${amt0(Math.abs(diff) / 100)} ${diff > 0 ? 'on the credit side' : 'on the debit side'}` : dr ? 'Debit and credit are equal' : 'Total'}</span>
            <span className="tnum text-right max-md:text-left" aria-label="Total debit">{amt0(dr / 100)}</span><span className="tnum text-right" aria-label="Total credit">{amt0(cr / 100)}</span>
          </div>
          <div className="border-t border-line px-4 py-3.5 md:px-5"><label className="block"><span className="mb-1 block text-[13px] font-semibold text-muted">Narration</span><input data-f name="narration" className="field" maxLength={1000} disabled={ro} placeholder="What this entry is for" value={f.narration} onChange={(e) => change({ narration: e.target.value })} /></label></div>
        </section>
        {!ro && <div className="no-print flex flex-wrap items-center gap-2.5"><Button data-f loading={busy} disabled={saved && f.status === 'Posted' && !dirty} onClick={() => void save('Posted')}><Save className="size-4" />{saved ? f.status === 'Draft' ? 'Post to the books' : 'Save changes' : 'Save entry'}<kbd className="ml-1 rounded bg-white/20 px-1.5 font-sans text-xs max-sm:hidden">Ctrl S</kbd></Button>{f.status !== 'Posted' || !saved ? <Button variant="outline" disabled={busy} onClick={() => void save('Draft')}>Keep as draft</Button> : null}<p className="ml-auto text-[13px] text-muted max-lg:hidden">Enter moves to the next field. D or C on the first box changes the side. Blue amounts are worked out for you.</p></div>}
        {saved && <Card title="Who changed this" className="no-print"><History items={saved.history} /></Card>}
      </div>
      {create && <RecordForm res={resourceMap[create.res]} preset={{ name: create.name }} onClose={() => setCreate(null)} onSaved={async (rid) => { const k = create.k; setCreate(null); await qc.invalidateQueries({ queryKey: ['ledgers'] }); setRow(k, { key: `${create.res === 'customers' ? 'c' : create.res === 'vendors' ? 'v' : 'a'}${rid}`, bills: null, billsTyped: false }) }} />}
      {cancelling && <CancelVoucher v={saved} onClose={() => setCancelling(false)} />}
    </Page>
  )
}
function CancelVoucher({ v, onClose }: { v: any; onClose: () => void }) {
  const [reason, setReason] = useState(''), [busy, setBusy] = useState(false), qc = useQueryClient(), { toast } = useFeedback()
  const go = async () => { setBusy(true); try { await api.post(`/accounting/vouchers/${v.id}/cancel`, { reason }); await qc.invalidateQueries(); toast(`${v.code} cancelled`); onClose() } catch (e) { toast((e as Error).message, 'bad') } finally { setBusy(false) } }
  return <Modal title={`Cancel ${v.code}?`} sub="It leaves every total, but its number, lines and this reason stay on record." onClose={onClose} footer={<><Button variant="outline" onClick={onClose}>Keep it</Button><Button variant="danger" loading={busy} disabled={reason.trim().length < 3} onClick={go}>Cancel voucher</Button></>}><label className="block"><span className="mb-1.5 block text-sm font-semibold text-navy">Reason</span><input data-autofocus className="field" value={reason} onChange={(e) => setReason(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && reason.trim().length >= 3 && void go()} /></label></Modal>
}
