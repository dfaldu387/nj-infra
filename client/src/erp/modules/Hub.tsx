import { useQuery } from '@tanstack/react-query'
import { ArrowUpRight } from 'lucide-react'
import { Link } from 'react-router'
import { resourceMap, type NavItem, type NavModule } from '@shared'
import { api } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { num } from '@/lib/format'
import { Card, MoreLink, Status } from '@/ui/core'
import { Icon } from '@/ui/icon'
import { PageHeader } from '../layout/PageHeader'
import { needsCompany, useNavAccess } from '../layout/Sidebar'
import { statusTone } from '../records/cell'

/** Record types whose status mix best summarises a module. */
function pickKeys(mod: NavModule, counts: any) { return [...new Set(mod.items.map((i) => i.res).filter(Boolean) as string[])].filter((k) => counts[k]?.total && Object.keys(counts[k].statuses).length > 1).sort((a, b) => Object.keys(counts[b].statuses).length - Object.keys(counts[a].statuses).length).slice(0, 3) }

/** Landing page for a module: key figures, status summary and every screen in it. */
export default function Hub({ mod }: { mod: NavModule }) {
  const allowed = useNavAccess(), { canRes, groupView } = useAuth(), { data: counts } = useQuery({ queryKey: ['module', mod.key], queryFn: () => api.get(`/analytics/module/${mod.key}`) }), items = mod.items.filter((i) => allowed(mod.key, i) && !(groupView && needsCompany(i))), sections = [...new Set(items.map((i) => i.section ?? 'Screens'))]
  const n = (i: NavItem) => { const c = i.res && counts?.[i.res]; if (!c) return null; const f = i.filter ?? {}; if (Object.keys(f).some((k) => k !== 'status')) return null; return f.status ? f.status.split('|').reduce((a, s) => a + (c.statuses[s] ?? 0), 0) : c.total }
  const screen = (k: string) => items.find((i) => i.res === k)?.slug
  return <><PageHeader title={mod.label} desc={mod.desc} trail={[{ label: mod.short }]} />
    {counts && pickKeys(mod, counts).length > 0 && <div className="mb-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">{pickKeys(mod, counts).map((k) => { const c = counts[k], r = resourceMap[k], tone = { good: 'bg-good', warn: 'bg-amber', bad: 'bg-bad', info: 'bg-info', neutral: 'bg-[#B9C5D2]' }; return <Card key={k} title={r.label} action={screen(k) && canRes(k) && <MoreLink to={`/erp/business/${mod.key}/${screen(k)}`}>Open</MoreLink>}><p className="tnum font-display text-3xl font-extrabold text-navy">{num(c.total)}</p><div className="mt-3.5 flex h-2.5 gap-0.5 overflow-hidden rounded">{Object.entries(c.statuses).map(([s, v]: any) => <span key={s} title={`${s}: ${v}`} className={tone[statusTone(r, s)]} style={{ width: `${(v / c.total) * 100}%` }} />)}</div><ul className="mt-3.5 grid grid-cols-2 gap-x-4 gap-y-1.5">{Object.entries(c.statuses).slice(0, 6).map(([s, v]: any) => <li key={s} className="flex items-center justify-between gap-2"><Status value={s} tone={statusTone(r, s)} /><span className="tnum text-sm font-semibold text-navy">{v}</span></li>)}</ul></Card> })}</div>}
    <div className="overflow-hidden rounded-xl border border-line bg-white shadow-card">{sections.map((s, i) => <section key={s} className={i ? 'border-t border-line' : ''}><div className="grid md:grid-cols-[190px_1fr]"><div className="flex items-start gap-2.5 bg-paper/60 px-5 py-5 md:border-r md:border-line">{i === 0 && <Icon name={mod.icon} className="size-5 text-amber-deep" />}<h2 className="text-sm font-bold">{s}</h2></div><ul className="grid sm:grid-cols-2 2xl:grid-cols-3">{items.filter((x) => (x.section ?? 'Screens') === s).map((x) => { const c = n(x); return <li key={x.slug}><Link to={`/erp/business/${mod.key}/${x.slug}`} className="group flex h-full items-start gap-3 px-5 py-4 transition hover:bg-paper"><span className="min-w-0 flex-1"><span className="flex items-center gap-1.5 text-sm font-semibold text-navy">{x.label}<ArrowUpRight className="size-3.5 text-faint opacity-0 transition group-hover:opacity-100" /></span><span className="mt-0.5 block text-[13px] text-muted">{x.desc}</span></span>{c !== null && <span className="tnum rounded-md bg-concrete/60 px-2 py-0.5 text-[13px] font-semibold text-steel">{num(c)}</span>}</Link></li> })}</ul></div></section>)}</div></>
}
