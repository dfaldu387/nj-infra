import { INDUSTRIES, type CompanyRef } from '@shared'
import { Check, ChevronsUpDown, LayoutGrid, Plus, Search } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '@/lib/auth'
import { switchCompany } from '@/lib/company'
import { Menu, cx } from '@/ui/core'

export const industryLabel = (k: string) => INDUSTRIES[k]?.label ?? k
const initials = (s: string) => s.replace(/[^A-Za-z0-9 ]/g, '').split(' ').filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase()

/** Company logo, or its initials on the company colour. */
export function CompanyBadge({ c, size = 36, className }: { c: { short_name: string; color: string; logo?: string | null }; size?: number; className?: string }) {
  const box = { width: size, height: size }
  return c.logo
    ? <img src={c.logo} alt="" style={box} className={cx('shrink-0 rounded-lg border border-line bg-white object-contain', className)} />
    : <span aria-hidden style={{ ...box, background: c.color, fontSize: size * 0.36 }} className={cx('flex shrink-0 items-center justify-center rounded-lg font-display font-extrabold text-white', className)}>{initials(c.short_name)}</span>
}
const GroupBadge = ({ size = 36 }: { size?: number }) => <span aria-hidden style={{ width: size, height: size }} className="flex shrink-0 items-center justify-center rounded-lg bg-navy text-amber"><LayoutGrid style={{ width: size * 0.5, height: size * 0.5 }} /></span>

const ITEM = 'flex w-full items-center gap-3 rounded-lg px-2.5 py-2.5 text-left transition hover:bg-paper'
export function CompanySwitcher() {
  const { user, groupView, canGroup } = useAuth(), [term, setTerm] = useState('')
  const list = user!.companies, cur = user!.company, hits = list.filter((c) => `${c.name} ${c.short_name} ${industryLabel(c.industry)} ${c.city ?? ''}`.toLowerCase().includes(term.toLowerCase()))
  const face = <>{cur ? <CompanyBadge c={cur} size={32} /> : <GroupBadge size={32} />}<span className="min-w-0 text-left leading-tight max-sm:hidden"><span className="block truncate text-sm font-bold text-navy">{cur?.short_name ?? 'All companies'}</span><span className="block truncate text-xs text-muted">{cur ? industryLabel(cur.industry) : 'Group View'}</span></span></>
  // One company and no group access: nothing to switch, so show where you are instead of a menu.
  if (list.length < 2 && !canGroup) return <span className="flex h-11 max-w-60 items-center gap-2.5 px-1">{face}</span>
  return (
    <Menu label={`Switch company. Open now: ${cur?.short_name ?? 'all companies'}`} align="start" width={Math.min(372, innerWidth - 16)} trigger={({ open }) => <span className={cx('flex h-11 max-w-64 items-center gap-2.5 rounded-xl border px-1.5 pr-2.5 transition', open ? 'border-brand ring-3 ring-brand/15' : 'border-line hover:border-faint hover:bg-paper')}>{face}<ChevronsUpDown className="size-4 shrink-0 text-faint" /></span>}>
      {(close) => (
        <div>
          {canGroup && <><button type="button" aria-current={groupView || undefined} className={cx(ITEM, groupView && 'bg-brand-soft')} onClick={() => (groupView ? close() : switchCompany('group'))}><GroupBadge size={40} /><span className="min-w-0 flex-1 leading-snug"><span className="block text-sm font-bold text-navy">All Companies – Group View</span><span className="block truncate text-[13px] text-muted">Compare {list.length} {list.length === 1 ? 'company' : 'companies'} side by side</span></span>{groupView && <Check className="size-4.5 shrink-0 text-brand" />}</button><div className="mx-2 my-1.5 border-t border-line" /></>}
          {list.length > 6 && <label className="relative mx-1 mb-1.5 block"><Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint" /><input type="search" className="field pl-9" aria-label="Find a company" placeholder="Find a company" value={term} onChange={(e) => setTerm(e.target.value)} /></label>}
          <div className="max-h-[46vh] overflow-y-auto">
            {hits.map((c) => <CompanyRow key={c.id} c={c} on={cur?.id === c.id} showRole={user!.scope !== 'Group'} onPick={() => (cur?.id === c.id ? close() : switchCompany(c.id))} />)}
            {!hits.length && <p className="px-3 py-6 text-center text-sm text-muted">{term ? 'No company matches.' : 'No active company yet.'}</p>}
          </div>
          {user!.groupAdmin && <><div className="mx-2 my-1.5 border-t border-line" /><Link to="/erp/business/group/companies?new=1" onClick={close} className={cx(ITEM, 'text-sm font-semibold text-brand')}><span className="flex size-10 items-center justify-center rounded-lg border border-dashed border-brand/50"><Plus className="size-4.5" /></span>Add Company</Link></>}
        </div>)}
    </Menu>
  )
}
function CompanyRow({ c, on, onPick, showRole }: { c: CompanyRef; on: boolean; onPick: () => void; showRole: boolean }) {
  return <button type="button" aria-current={on || undefined} className={cx(ITEM, on && 'bg-brand-soft')} onClick={onPick}><CompanyBadge c={c} size={40} /><span className="min-w-0 flex-1 leading-snug"><span className="block truncate text-sm font-bold text-navy">{c.short_name}</span><span className="block truncate text-[13px] text-muted">{industryLabel(c.industry)}</span><span className="block truncate text-xs text-muted"><span className="mr-1 inline-block size-1.5 rounded-full bg-good align-middle" />Active, {c.branches} {c.branches === 1 ? 'branch' : 'branches'}{c.city ? `, ${c.city}` : ''}{showRole ? `. You: ${c.role}` : ''}</span></span>{on && <Check className="size-4.5 shrink-0 text-brand" />}</button>
}
/** Shown when a screen works on one company's books and none is open. */
export function ChooseCompany({ title }: { title: string }) {
  const { user } = useAuth()
  return <section className="mx-auto max-w-xl py-12"><h1 className="text-2xl font-extrabold tracking-tight">Choose a company for {title}</h1><p className="mt-2 text-muted">This screen works on one company at a time, so records and balances are never mixed. It opens right after you choose.</p><div className="mt-6 divide-y divide-line overflow-hidden rounded-xl border border-line bg-white p-1.5 shadow-card">{user!.companies.map((c) => <CompanyRow key={c.id} c={c} on={false} showRole={user!.scope !== 'Group'} onPick={() => switchCompany(c.id, location.pathname + location.search)} />)}</div></section>
}
