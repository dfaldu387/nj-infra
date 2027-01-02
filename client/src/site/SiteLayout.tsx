import { ArrowUpRight, Mail, MapPin, Menu, MessageCircle, Phone, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router'
import { ErrorState, cx } from '@/ui/core'
import { Logo, LogoMark } from '@/ui/logo'
import { addressOf, useSite, type Site } from './data'

const NAV = [['/about', 'About'], ['/services', 'Services'], ['/projects', 'Projects'], ['/expertise', 'Expertise'], ['/quality-safety', 'Quality & Safety'], ['/careers', 'Careers'], ['/news', 'News']]

export default function SiteLayout() {
  const q = useSite(), { pathname } = useLocation(), [solid, setSolid] = useState(false), [open, setOpen] = useState(false)
  useEffect(() => { setOpen(false); scrollTo({ top: 0, behavior: 'instant' }) }, [pathname])
  useEffect(() => { const f = () => setSolid(scrollY > 40); f(); addEventListener('scroll', f, { passive: true }); return () => removeEventListener('scroll', f) }, [])
  useEffect(() => { document.body.style.overflow = open ? 'hidden' : ''; const k = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false); document.addEventListener('keydown', k); return () => { document.body.style.overflow = ''; document.removeEventListener('keydown', k) } }, [open])
  if (q.error) return <div className="flex min-h-dvh items-center justify-center"><ErrorState error={q.error} retry={() => void q.refetch()} /></div>
  if (!q.data) return <div className="flex min-h-dvh items-center justify-center bg-navy"><div className="animate-pulse"><LogoMark size={64} /></div></div>
  const site = q.data
  return (
    <div className="bg-white text-base">
      <a href="#content" className="sr-only z-[100] bg-amber px-4 py-2 font-semibold text-navy focus:not-sr-only focus:fixed focus:top-3 focus:left-3">Skip to content</a>
      <header className={cx('fixed inset-x-0 top-0 z-50 transition-colors duration-300', solid || open || pathname === '/contact' ? 'bg-navy shadow-lift' : 'bg-gradient-to-b from-navy-deep/70 to-transparent')}>
        <div className="wrap flex h-20 items-center gap-8"><Link to="/" aria-label="N J INFRA home"><Logo /></Link>
          <nav aria-label="Main" className="ml-auto hidden items-center gap-6 xl:flex">{NAV.map(([to, l]) => <NavLink key={to} to={to} className={({ isActive }) => cx('relative py-2 text-[15px] font-medium text-white transition after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:origin-left after:bg-amber after:transition-transform', isActive ? 'after:scale-x-100' : 'after:scale-x-0 hover:after:scale-x-100')}>{l}</NavLink>)}</nav>
          <Link to="/contact" className="hidden h-11 items-center bg-amber px-5 text-[15px] font-semibold text-navy transition hover:bg-white sm:flex max-xl:ml-auto">Contact us</Link>
          <button type="button" aria-label={open ? 'Close menu' : 'Open menu'} aria-expanded={open} onClick={() => setOpen(!open)} className="flex size-11 items-center justify-center text-white max-sm:ml-auto xl:hidden">{open ? <X /> : <Menu />}</button></div>
      </header>
      {open && <nav aria-label="Mobile" className="texture-board fixed inset-0 z-40 flex flex-col overflow-y-auto bg-navy px-5 pt-28 pb-8 animate-fade xl:hidden">{[['/', 'Home'], ...NAV, ['/contact', 'Contact']].map(([to, l], i) => <NavLink key={to} end={to === '/'} to={to} onClick={() => setOpen(false)} style={{ animationDelay: `${i * 35}ms` }} className={({ isActive }) => cx('border-b border-white/10 py-3.5 font-display text-2xl font-bold animate-rise', isActive ? 'text-amber' : 'text-white')}>{l}</NavLink>)}<Link to="/erp/business" className="mt-8 flex items-center gap-2 font-semibold text-white/80">ERP login<ArrowUpRight className="size-4" /></Link></nav>}
      <main id="content" key={pathname} className="animate-page"><Outlet context={site} /></main>
      <Footer site={site} />
      {site.contact.whatsapp_enabled && site.contact.whatsapp && <a href={`https://wa.me/${String(site.contact.whatsapp).replace(/\D/g, '')}?text=${encodeURIComponent(site.contact.whatsapp_message ?? '')}`} target="_blank" rel="noreferrer" aria-label="Chat on WhatsApp" className="fixed right-5 bottom-5 z-40 flex size-14 items-center justify-center rounded-full bg-[#1f9d55] text-white shadow-pop transition hover:scale-105"><MessageCircle className="size-7" /></a>}
    </div>
  )
}
function Footer({ site }: { site: Site }) {
  const c = site.contact, co = site.company, social = ([['linkedin', 'LinkedIn'], ['instagram', 'Instagram'], ['facebook', 'Facebook'], ['youtube', 'YouTube']] as const).filter(([k]) => c[k]), head = 'mb-4 text-[15px] font-bold !text-white', li = 'text-[15px] text-white/70 transition hover:text-white'
  return <footer className="texture-board bg-navy-deep text-white"><div className="wrap grid gap-x-10 gap-y-12 py-16 sm:grid-cols-2 lg:grid-cols-[1.5fr_1fr_1fr_0.8fr_1.2fr]">
    <div><Logo /><p className="mt-6 max-w-xs text-[15px] leading-relaxed text-white/70">{co.about || 'Construction and infrastructure company based in Rajkot, Gujarat.'}</p>{social.length > 0 && <div className="mt-6 flex flex-wrap gap-4">{social.map(([k, l]) => <a key={k} href={c[k]} target="_blank" rel="noreferrer" className="text-sm font-semibold text-amber hover:text-white">{l}</a>)}</div>}</div>
    <nav aria-label="Services"><h2 className={head}>Services</h2><ul className="space-y-2.5">{site.services.slice(0, 7).map((s) => <li key={s.id}><Link className={li} to={`/services/${s.slug}`}>{s.name}</Link></li>)}</ul></nav>
    <nav aria-label="Projects"><h2 className={head}>Projects</h2><ul className="space-y-2.5">{site.projects.slice(0, 5).map((p) => <li key={p.id}><Link className={li} to={`/projects/${p.slug}`}>{p.name}</Link></li>)}</ul></nav>
    <nav aria-label="Company"><h2 className={head}>Company</h2><ul className="space-y-2.5">{[['/', 'Home'], ...NAV.filter(([t]) => !['/services', '/projects'].includes(t)), ['/contact', 'Contact']].map(([to, l]) => <li key={to}><Link className={li} to={to}>{l}</Link></li>)}</ul></nav>
    <div><h2 className={head}>Contact</h2><ul className="space-y-3.5 text-[15px] text-white/70"><li className="flex gap-3"><MapPin className="mt-0.5 size-4.5 shrink-0 text-amber" />{addressOf(co)}</li>{c.phone && <li className="flex gap-3"><Phone className="mt-0.5 size-4.5 shrink-0 text-amber" /><a className="hover:text-white" href={`tel:${c.phone}`}>{c.phone}</a></li>}{c.email && <li className="flex gap-3"><Mail className="mt-0.5 size-4.5 shrink-0 text-amber" /><a className="break-all hover:text-white" href={`mailto:${c.email}`}>{c.email}</a></li>}</ul></div>
  </div><div className="border-t border-white/10"><div className="wrap flex flex-wrap items-center justify-between gap-3 py-6 text-sm text-white/60"><p>© {new Date().getFullYear()} {co.name ?? 'N J INFRA PVT. LTD.'} {site.demo && 'Project examples and photographs are samples.'}</p><Link to="/erp/business" className="flex items-center gap-1.5 font-semibold text-white/80 hover:text-amber">ERP login<ArrowUpRight className="size-4" /></Link></div></div></footer>
}
