import { VOUCHER_KEYS } from '@shared'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Bell, FilePlus2, Globe, LogOut, Menu as MenuIcon, Plus, Search, Settings, UserRound, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { api } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { ago } from '@/lib/format'
import { Avatar, Button, Menu, MenuItem, SampleTag, cx, useFeedback } from '@/ui/core'
import { CompanySwitcher } from './CompanySwitcher'

/** Label, the record it creates and where: addresses without a query open the form on that list. */
const QUICK: [string, string, string][] = [...(['Payment', 'Receipt', 'Journal', 'Contra'] as const).map((t): [string, string, string] => [`${t} (${VOUCHER_KEYS[t]})`, 'finance', `/erp/business/finance/entry?type=${t}`]), ['Customer invoice', 'client_invoices', '/erp/business/finance/invoices'], ['Purchase bill', 'purchase_bills', '/erp/business/finance/purchase-invoices'], ['Expense', 'expenses', '/erp/business/finance/expenses'], ['Employee', 'employees', '/erp/business/hr/employees'], ['Leave request', 'leaves', '/erp/business/hr/leave']]
export const TONE_DOT: Record<string, string> = { info: 'bg-info', good: 'bg-good', warning: 'bg-amber', critical: 'bg-bad' }
export const useNotifications = (kind = '') => useQuery({ queryKey: ['notifications', kind], queryFn: () => api.get<{ rows: any[]; unread: number }>('/system/notifications', { kind }), refetchInterval: 60_000 })
export function useMarkRead() { const qc = useQueryClient(); return async (ids?: number[]) => { await api.post('/system/notifications/read', { ids }); await qc.invalidateQueries({ queryKey: ['notifications'] }) } }

export function GlobalSearch({ onClose }: { onClose: () => void }) {
  const [q, setQ] = useState(''), [hi, setHi] = useState(0), nav = useNavigate(), input = useRef<HTMLInputElement>(null)
  const { data = [], isFetching } = useQuery({ queryKey: ['search', q], queryFn: () => api.get<any[]>('/analytics/search', { q }), enabled: q.trim().length > 1, placeholderData: (p) => p })
  useEffect(() => { input.current?.focus() }, []); const hits = q.trim().length > 1 ? data : [], go = (x: any) => { nav(x.link); onClose() }
  return (
    <div className="fixed inset-0 z-[75] bg-navy-deep/55 p-4 pt-[12vh] animate-fade" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal aria-label="Search" className="mx-auto max-w-xl overflow-hidden rounded-2xl bg-white shadow-pop animate-rise">
        <div className="flex items-center gap-3 border-b border-line px-5"><Search className="size-5 text-faint" /><input ref={input} className="h-14 flex-1 bg-transparent text-base outline-none" placeholder="Search customers, suppliers, invoices, people" aria-label="Search everything" value={q} onChange={(e) => { setQ(e.target.value); setHi(0) }} onKeyDown={(e) => { if (e.key === 'Escape') onClose(); if (e.key === 'ArrowDown') { e.preventDefault(); setHi(Math.min(hits.length - 1, hi + 1)) } if (e.key === 'ArrowUp') { e.preventDefault(); setHi(Math.max(0, hi - 1)) } if (e.key === 'Enter' && hits[hi]) go(hits[hi]) }} /><Button variant="ghost" size="icon" onClick={onClose} aria-label="Close search"><X className="size-4" /></Button></div>
        <ul className="max-h-[50vh] overflow-y-auto p-2">{hits.map((x, i) => <li key={x.type + x.id}><button type="button" onMouseEnter={() => setHi(i)} onClick={() => go(x)} className={cx('flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm', i === hi && 'bg-paper')}><span className="min-w-0 flex-1 truncate font-medium text-navy">{x.label}</span>{x.company && <span className="text-[13px] text-muted">{x.company}</span>}{x.code && <span className="text-[13px] text-muted">{x.code}</span>}<span className="w-28 text-right text-[13px] text-faint">{x.type}</span></button></li>)}{!hits.length && <li className="px-3 py-8 text-center text-sm text-muted">{q.trim().length < 2 ? 'Type at least two characters' : isFetching ? 'Searching' : 'No records match your search'}</li>}</ul>
      </div>
    </div>
  )
}

export function Topbar({ onMenu }: { onMenu: () => void }) {
  const { user, signOut, can, canRes, groupView } = useAuth(), nav = useNavigate(), { pathname } = useLocation(), { toast } = useFeedback()
  const notes = useNotifications(), mark = useMarkRead(), [search, setSearch] = useState(false)
  useEffect(() => { const k = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setSearch(true) } }; document.addEventListener('keydown', k); return () => document.removeEventListener('keydown', k) }, [])
  useEffect(() => setSearch(false), [pathname])
  const quick = QUICK.filter(([, r]) => (r === 'finance' ? !groupView && can(r, 'create') : canRes(r, 'create'))), iconBtn = 'relative flex size-10 items-center justify-center rounded-lg text-muted transition hover:bg-concrete/60 hover:text-navy'
  return (
    <header className="no-print sticky top-0 z-40 flex h-16 items-center gap-2 border-b border-line bg-white/95 px-3 backdrop-blur md:gap-3 md:px-6">
      <button type="button" onClick={onMenu} className={cx(iconBtn, 'lg:hidden')} aria-label="Open menu"><MenuIcon className="size-5" /></button>
      <CompanySwitcher />
      <button type="button" onClick={() => setSearch(true)} className="flex h-10 items-center gap-2.5 rounded-lg border border-line bg-paper px-3 text-sm text-muted transition hover:border-faint max-md:border-0 max-md:bg-transparent md:max-xl:border-0 md:max-xl:bg-transparent xl:w-60 2xl:w-72" aria-label="Search"><Search className="size-4" /><span className="max-xl:hidden">Search</span><kbd className="ml-auto rounded border border-line bg-white px-1.5 text-xs text-muted max-xl:hidden">Ctrl K</kbd></button>
      <SampleTag className="ml-auto max-xl:hidden" />
      <div className="flex items-center gap-0.5 max-xl:ml-auto md:gap-1">
        {quick.length > 0 && <Menu label="Quick actions" width={250} trigger={() => <span className="flex h-10 items-center gap-1.5 rounded-lg bg-brand px-3 text-sm font-semibold text-white hover:bg-brand-deep"><Plus className="size-4" /><span className="max-md:hidden">Create</span></span>}>{(close) => quick.map(([l, , to]) => <MenuItem key={l} icon={<FilePlus2 />} onClick={() => { close(); nav(to.includes('?') ? to : `${to}?new=1`) }}>{l}</MenuItem>)}</Menu>}
        <Menu label={`Notifications, ${notes.data?.unread ?? 0} unread`} width={Math.min(390, innerWidth - 16)} trigger={() => <span className={iconBtn}><Bell className="size-5" />{!!notes.data?.unread && <span className="tnum absolute top-1 right-1 flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-bad px-1 text-[11px] font-bold text-white">{notes.data.unread}</span>}</span>}>{(close) => <div><div className="flex items-center justify-between px-3 py-2"><p className="font-display font-bold text-navy">Notifications</p>{!!notes.data?.unread && <button type="button" className="text-[13px] font-semibold text-info" onClick={() => void mark()}>Mark all read</button>}</div>{notes.data?.rows.slice(0, 7).map((n) => <button key={n.id} type="button" onClick={() => { void mark([n.id]); close(); if (n.link) nav(n.link) }} className={cx('flex w-full gap-3 rounded-lg px-3 py-2.5 text-left hover:bg-paper', n.read && 'opacity-60')}><span className={cx('mt-1.5 size-2 shrink-0 rounded-full', TONE_DOT[n.tone])} /><span className="min-w-0"><span className="block text-sm font-semibold text-navy">{n.title}</span>{n.body && <span className="block truncate text-[13px] text-muted">{n.body}</span>}<span className="text-xs text-faint">{ago(n.created_at)}</span></span></button>)}{!notes.data?.rows.length && <p className="px-3 py-8 text-center text-sm text-muted">You are all caught up.</p>}{can('communication') && <MenuItem to="/erp/business/communication/inbox" onClick={close}><span className="font-semibold text-info">See all notifications</span></MenuItem>}</div>}</Menu>
        {can('settings') && <Link to="/erp/business/settings" className={cx(iconBtn, 'max-md:hidden')} aria-label="Settings"><Settings className="size-5" /></Link>}
        <Menu label="Account" width={250} trigger={() => <span className="flex items-center gap-2.5 rounded-lg p-1 hover:bg-concrete/60"><Avatar name={user!.name} /><span className="text-left leading-tight max-xl:hidden"><span className="block text-sm font-semibold text-navy">{user!.name}</span><span className="block text-xs text-muted">{user!.role}</span></span></span>}>{(close) => <><div className="border-b border-line px-3 pt-2 pb-3"><p className="text-sm font-semibold text-navy">{user!.name}</p><p className="truncate text-[13px] text-muted">{user!.email}</p></div><div className="pt-1"><MenuItem icon={<UserRound />} to="/erp/business/profile" onClick={close}>My profile</MenuItem><MenuItem icon={<Globe />} onClick={() => window.location.assign('/')}>View website</MenuItem><MenuItem icon={<LogOut />} danger onClick={async () => { close(); try { await signOut() } catch (e) { toast((e as Error).message, 'bad') } }}>Sign out</MenuItem></div></>}</Menu>
      </div>
      {search && <GlobalSearch onClose={() => setSearch(false)} />}
    </header>
  )
}
