import { navModules, type NavItem } from '@shared'
import { Building2, ChevronRight, KeyRound, LayoutDashboard, PanelLeftClose, PanelLeftOpen } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, NavLink, useLocation } from 'react-router'
import { useAuth } from '@/lib/auth'
import { cx } from '@/ui/core'
import { Icon } from '@/ui/icon'
import { Logo, LogoMark } from '@/ui/logo'

/** Screens that stay safe across companies: they list records with their company, or manage shared roles. */
const GROUP_PAGES = new Set(['approvals', 'permissions', 'audit', 'notifications'])
export const needsCompany = (i: NavItem) => !i.res && !GROUP_PAGES.has(i.page!)
/** Whether the signed-in role may open a navigation entry. */
export function useNavAccess() {
  const { can, canRes } = useAuth()
  return (module: string, i: NavItem) => can(module) && (i.res ? canRes(i.res) : i.page === 'permissions' || i.page === 'audit' || i.page === 'backup' ? can('settings') : i.page === 'cms-content' ? can('website'): i.page === 'reports' ? can('reports') && (!i.param || can(i.param)) : i.page === 'approvals' ? can('approvals') : i.page === 'finance-charts' ? can('finance') : true)
}

export function Sidebar({ collapsed, setCollapsed, onNavigate, mobile }: { collapsed: boolean; setCollapsed: (v: boolean) => void; onNavigate?: () => void; mobile?: boolean }) {
  const { pathname } = useLocation(), { can, user, group, groupView } = useAuth(), access = useNavAccess(), allowed = (m: string, i: NavItem) => access(m, i) && !(groupView && needsCompany(i))
  const [, , , mod, slug] = pathname.split('/'), [open, setOpen] = useState(mod ?? '')
  useEffect(() => setOpen(mod ?? ''), [mod])
  const mini = collapsed && !mobile, row = 'flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-[14px] font-medium transition'
  return (
    <div className="flex h-full flex-col bg-navy text-white">
      <div className={cx('flex h-16 shrink-0 items-center border-b border-white/8', mini ? 'justify-center' : 'px-4')}><Link to="/erp/business" onClick={onNavigate} aria-label="Dashboard">{mini ? <LogoMark /> : <Logo name={group?.name ?? 'N J GROUP'} sub="BUSINESS MANAGEMENT" />}</Link></div>
      <nav aria-label="ERP modules" className="flex-1 overflow-y-auto px-2.5 py-3 [scrollbar-color:#3c5670_transparent]">
        <NavLink end to="/erp/business" onClick={onNavigate} title={mini ? 'Dashboard' : undefined} className={({ isActive }) => cx(row, mini && 'justify-center', isActive ? 'bg-amber text-navy' : 'text-white/75 hover:bg-white/8 hover:text-white')}><LayoutDashboard className="size-4.5 shrink-0" />{!mini && 'Dashboard'}</NavLink>
        {user!.groupAdmin && <div className="my-2 border-y border-white/10 py-2">{!mini && <p className="px-3 pt-1 pb-1.5 text-xs font-semibold text-white/50">Group console</p>}{([['companies', 'Companies', Building2], ['access', 'Company access', KeyRound]] as const).map(([k, l, I]) => <NavLink key={k} to={`/erp/business/group/${k}`} onClick={onNavigate} title={mini ? l : undefined} className={({ isActive }) => cx(row, mini && 'justify-center', isActive ? 'bg-white/10 text-white' : 'text-white/75 hover:bg-white/8 hover:text-white')}><I className="size-4.5 shrink-0" />{!mini && l}</NavLink>)}</div>}
        <ul className="mt-1 space-y-0.5">
          {navModules.filter((m) => can(m.key) && m.items.some((i) => allowed(m.key, i))).map((m) => {
            const active = mod === m.key, expanded = open === m.key && !mini, items = m.items.filter((i) => allowed(m.key, i)); let section = ''
            return (
              <li key={m.key}>
                <div className={cx('flex items-center rounded-lg transition', active ? 'bg-white/10' : 'hover:bg-white/8')}>
                  <Link to={`/erp/business/${m.key}`} onClick={() => { setOpen(m.key); onNavigate?.() }} title={mini ? m.label : undefined} aria-current={active && !slug ? 'page' : undefined} className={cx(row, 'min-w-0 flex-1 !pr-0 !text-[13.5px]', mini && 'justify-center', active ? 'text-white' : 'text-white/75')}><Icon name={m.icon} className={cx('size-4.5 shrink-0', active && 'text-amber')} />{!mini && <span className="truncate">{m.label.length > 23 ? m.short : m.label}</span>}</Link>
                  {!mini && <button type="button" aria-label={`${expanded ? 'Collapse' : 'Expand'} ${m.label}`} aria-expanded={expanded} onClick={() => setOpen(expanded ? '' : m.key)} className="mr-0.5 rounded p-1 text-white/50 hover:text-white"><ChevronRight className={cx('size-4 transition-transform', expanded && 'rotate-90')} /></button>}
                </div>
                {expanded && <ul className="my-1 ml-[21px] border-l border-white/12 pl-2.5 animate-fade">{items.map((i) => { const head = i.section && i.section !== section ? (section = i.section) : null; return <li key={i.slug}>{head && <p className="px-3 pt-3 pb-1 text-xs font-semibold text-white/40">{head}</p>}<NavLink to={`/erp/business/${m.key}/${i.slug}`} onClick={onNavigate} className={({ isActive }) => cx('relative block truncate rounded-md px-3 py-1.5 text-[13.5px] transition', isActive ? 'bg-white/10 font-semibold text-white before:absolute before:top-1.5 before:bottom-1.5 before:-left-[11.5px] before:w-0.5 before:bg-amber' : 'text-white/65 hover:text-white')}>{i.label}</NavLink></li> })}</ul>}
              </li>
            )
          })}
        </ul>
      </nav>
      {!mobile && <button type="button" onClick={() => setCollapsed(!collapsed)} className={cx('flex h-11 shrink-0 items-center gap-3 border-t border-white/8 px-5 text-[13px] font-medium text-white/60 hover:text-white', mini && 'justify-center px-0')} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}>{collapsed ? <PanelLeftOpen className="size-4.5" /> : <><PanelLeftClose className="size-4.5" />Collapse</>}</button>}
    </div>
  )
}
