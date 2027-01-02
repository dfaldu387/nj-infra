import { useQuery } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router'
import { api } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { shortDate } from '@/lib/format'
import { Card, Load, MoreLink, Status, cx } from '@/ui/core'
import type { NavModule } from '@shared'
import { PageHeader } from '../../layout/PageHeader'
import { useNavAccess } from '../../layout/Sidebar'
import { EntryButtons } from './EntryButtons'
import { byParty } from './Outstanding'
import { amt, drcr, entryUrl, ledgerUrl, total, useVoucherKeys, type Bill, type LedgerRow, type Side } from './lib'

export interface HomeData { receivable: Bill[]; payable: Bill[]; money: LedgerRow[]; recent: any[]; drafts: number; totals: Record<Side, number> }
export const useAccountsHome = (enabled = true) => useQuery({ queryKey: ['accounts-home'], queryFn: () => api.get<HomeData>('/accounting/home'), enabled })

/** What the accounts module opens on: entry first, then outstanding. No charts. */
export default function Gateway({ mod }: { mod: NavModule }) {
  const { can } = useAuth(), nav = useNavigate(), q = useAccountsHome(), allowed = useNavAccess(), sections = [...new Set(mod.items.map((i) => i.section!))].filter((s) => s !== 'Outstanding')
  useVoucherKeys((t) => nav(entryUrl({ type: t })), can('finance', 'create'))
  return (
    <>
      <PageHeader title={mod.label} desc={mod.desc} trail={[{ label: mod.short }]} />
      {can('finance', 'create') && <section className="mb-4 rounded-xl border border-line bg-white p-4 shadow-card"><div className="mb-3 flex flex-wrap items-baseline justify-between gap-2"><h2 className="text-[15px] font-bold">New entry</h2><p className="text-[13px] text-muted max-md:hidden">Press the key from any accounts page</p></div><EntryButtons large onPick={(t) => nav(entryUrl({ type: t }))} /></section>}
      <Load q={q}>{(d) => <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-4">
          <div className="grid gap-4 lg:grid-cols-2"><OutstandingCard side="receivable" bills={d.receivable} /><OutstandingCard side="payable" bills={d.payable} /></div>
          <RecentEntries rows={d.recent} drafts={d.drafts} />
        </div>
        <div className="space-y-4">
          <MoneyCard rows={d.money} />
          <Card title="Books and records" pad={false}><div className="border-t border-line px-5 py-4">{sections.map((s) => { const xs = mod.items.filter((i) => i.section === s && allowed(mod.key, i)); return xs.length > 0 && <div key={s} className="mb-3.5 last:mb-0"><p className="mb-1 text-[13px] font-semibold text-muted">{s}</p><ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">{xs.map((i) => <li key={i.slug}><Link className="font-semibold text-navy hover:text-info hover:underline" to={`/erp/business/${mod.key}/${i.slug}`}>{i.label}</Link></li>)}</ul></div> })}</div></Card>
        </div>
      </div>}</Load>
    </>
  )
}
/** Whole rupees: the summary cards leave paise to the bill-by-bill page. */
const rupees = (v: number) => Math.round(v).toLocaleString('en-IN')
/** Total, overdue and the parties to chase first. */
export function OutstandingCard({ side, bills, max = 7 }: { side: Side; bills: Bill[]; max?: number }) {
  const { can } = useAuth(), rec = side === 'receivable', ps = byParty(bills), late = ps.filter((p) => p.overdue > 0).sort((a, b) => b.overdue - a.overdue), rows = [...late, ...ps.filter((p) => !p.overdue && p.total > 0)].slice(0, max), k = rec ? 'c' : 'v'
  return (
    <Card pad={false} title={rec ? 'Receivable: who owes us' : 'Payable: whom we owe'} action={<MoreLink to={`/erp/business/finance/${side}`}>Bill by bill</MoreLink>}>
      <dl className="grid grid-cols-2 gap-px border-y border-line bg-line"><div className="bg-white px-5 py-3"><dt className="text-[13px] text-muted">Total</dt><dd className="tnum font-display text-lg font-extrabold text-navy">₹{rupees(total(ps, 'total'))}</dd></div><div className="bg-white px-5 py-3"><dt className="text-[13px] text-muted">Overdue</dt><dd className={cx('tnum font-display text-lg font-extrabold', late.length ? 'text-bad' : 'text-good')}>₹{rupees(total(ps, 'overdue'))}</dd></div></dl>
      <table className="w-full text-sm"><thead className="sr-only"><tr><th>Party</th><th>Pending</th><th>Action</th></tr></thead><tbody>{rows.map((p) => <tr key={p.id} className="border-b border-line last:border-0"><td className="py-2 pr-2 pl-5"><Link to={`/erp/business/finance/${side}?party=${p.id}`} className="block leading-snug font-semibold text-navy hover:underline">{p.party}</Link><span className={cx('text-[13px]', p.overdue ? 'text-bad' : 'text-muted')}>{!p.overdue ? 'Not due' : p.overdue >= p.total ? `${p.worst} days overdue` : `₹${rupees(p.overdue)} overdue, ${p.worst} days`}</span></td><td className="tnum px-1 text-right font-semibold whitespace-nowrap">{rupees(p.total)}</td>{can('finance', 'create') && <td className="w-px py-1 pr-5 pl-3 text-right"><Link className="inline-block py-1.5 font-semibold text-info hover:underline" to={entryUrl({ type: rec ? 'Receipt' : 'Payment', party: k + p.id })}>{rec ? 'Receive' : 'Pay'}</Link></td>}</tr>)}{!rows.length && <tr><td className="px-5 py-10 text-center text-muted">{rec ? 'Nobody owes you anything.' : 'Nothing is owed.'}</td></tr>}</tbody></table>
    </Card>
  )
}
export function RecentEntries({ rows, drafts }: { rows: any[]; drafts: number }) {
  const nav = useNavigate()
  return <Card pad={false} title="Latest entries" sub={drafts ? <Link className="font-semibold text-warn hover:underline" to="/erp/business/finance/vouchers?f_status=Draft">{drafts === 1 ? '1 draft is waiting to be posted' : `${drafts} drafts are waiting to be posted`}</Link> : undefined} action={<MoreLink to="/erp/business/finance/day-book">Day book</MoreLink>}><div className="overflow-x-auto border-t border-line"><table className="w-full min-w-[560px] text-sm"><thead className="bg-paper text-left text-[13px] text-muted"><tr><th className="py-2 pl-5 font-semibold">Date</th><th className="px-3 font-semibold">Particulars</th><th className="px-3 font-semibold">Type</th><th className="px-3 font-semibold">Voucher no.</th><th className="pr-5 text-right font-semibold">Amount</th></tr></thead><tbody>{rows.map((r) => <tr key={r.id} tabIndex={0} onClick={() => nav(entryUrl({ id: r.id }))} onKeyDown={(e) => e.key === 'Enter' && nav(entryUrl({ id: r.id }))} className="cursor-pointer border-t border-line hover:bg-amber-soft/60 focus:bg-amber-soft/60"><td className="py-2 pl-5 whitespace-nowrap">{shortDate(r.voucher_date)}</td><td className="px-3 font-semibold text-navy">{r.party}{r.status !== 'Posted' && <Status value={r.status} tone={r.status === 'Draft' ? 'warn' : 'bad'} className="ml-2" />}</td><td className="px-3">{r.type}</td><td className="px-3 whitespace-nowrap">{r.code}</td><td className="tnum pr-5 text-right font-semibold whitespace-nowrap">{amt(r.amount)}</td></tr>)}{!rows.length && <tr><td colSpan={5} className="py-10 text-center text-muted">No entries yet.</td></tr>}</tbody></table></div></Card>
}
export const MoneyCard = ({ rows }: { rows: LedgerRow[] }) => <Card pad={false} title="Cash and bank"><ul className="border-t border-line">{rows.filter((r) => r.usable || r.balance).map((r) => <li key={r.key} className="border-b border-line"><Link to={ledgerUrl(r.key)} className="flex justify-between gap-3 px-5 py-2.5 text-sm hover:bg-paper"><span className="truncate font-semibold text-navy">{r.label}</span><span className={cx('tnum shrink-0', r.balance < 0 && 'font-semibold text-bad')}>{drcr(r.balance)}</span></Link></li>)}<li className="flex justify-between bg-paper/70 px-5 py-2.5 text-sm font-bold text-navy"><span>Total</span><span className="tnum">{drcr(total(rows, 'balance'))}</span></li></ul></Card>
