import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef, type ReactNode } from 'react'
import { Link } from 'react-router'
import { ArrowRight } from 'lucide-react'
import { api } from '@/lib/api'
import { SampleTag, cx } from '@/ui/core'

export interface SiteProject { id: number; name: string; slug: string; category: string; location: string; stage: string; image: string; gallery: string | null; overview: string; challenge: string | null; approach: string | null; area: string | null; client_label: string | null; featured: boolean; is_sample: boolean }
export interface SiteService { id: number; name: string; slug: string; icon: string; image: string; summary: string; details: string | null; scope: string | null }
export interface Site { company: Record<string, any>; contact: Record<string, any>; banners: { id: number; headline: string; subtext: string; image: string; cta_label: string; cta_link: string }[]; services: SiteService[]; projects: SiteProject[]; testimonials: { id: number; author: string; role: string; company: string; quote: string; is_sample: boolean }[]; clients: { id: number; name: string; logo: string | null }[]; posts: { id: number; title: string; slug: string; category: string; image: string; excerpt: string; body: string; published_on: string; author: string }[]; seo: { page: string; title: string; description: string; keywords: string | null }[]; content: Record<string, string>; jobs: { id: number; title: string; department: string; location: string; employment_type: string; experience: string; vacancies: number; description: string; requirements: string }[]; demo: boolean }
export const useSite = () => useQuery({ queryKey: ['site'], queryFn: () => api.get<Site>('/public/site'), staleTime: 60_000 })
export const addressOf = (c: Record<string, any>) => c.address || [c.city ?? 'Rajkot', c.state ?? 'Gujarat'].filter(Boolean).join(', ')
export const lines = (s?: string | null) => (s ?? '').split('\n').map((x) => x.trim()).filter(Boolean)

/** Title and description from the CMS, with a fallback for detail pages. */
export function Seo({ site, page, title, description }: { site: Site; page?: string; title?: string; description?: string }) {
  const s = site.seo.find((x) => x.page === page), t = title ? `${title} | ${site.company.name ?? 'N J INFRA PVT. LTD.'}` : s?.title ?? 'N J INFRA PVT. LTD.', d = description ?? s?.description
  useEffect(() => { document.title = t; if (d) document.querySelector('meta[name="description"]')?.setAttribute('content', d) }, [t, d])
  return null
}
export function Reveal({ children, className, delay = 0, as: As = 'div' }: { children: ReactNode; className?: string; delay?: number; as?: 'div' | 'li' | 'section' }) {
  const ref = useRef<any>(null)
  useEffect(() => { const el = ref.current as HTMLElement | null; if (!el) return; const o = new IntersectionObserver(([e]) => { if (e.isIntersecting) { el.classList.add('in'); o.disconnect() } }, { threshold: 0.08, rootMargin: '0px 0px -6% 0px' }); o.observe(el); return () => o.disconnect() }, [])
  return <As ref={ref} className={cx('reveal', className)} style={{ '--d': `${delay}ms` } as any}>{children}</As>
}
export function Cta({ to, children, tone = 'amber', className }: { to: string; children: ReactNode; tone?: 'amber' | 'light' | 'navy' | 'line'; className?: string }) {
  return <Link to={to} className={cx('group inline-flex h-13 items-center gap-3 px-6 text-[15px] font-semibold transition', { amber: 'bg-amber text-navy hover:bg-white', light: 'border border-white/50 text-white hover:border-white hover:bg-white hover:text-navy', navy: 'bg-navy text-white hover:bg-steel', line: 'border border-navy/25 text-navy hover:border-navy hover:bg-navy hover:text-white' }[tone], className)}>{children}<ArrowRight className="size-4.5 transition-transform group-hover:translate-x-1" /></Link>
}
export function PageHero({ title, intro, image, crumb }: { title: string; intro?: string; image: string; crumb?: ReactNode }) {
  return <section className="relative flex min-h-[58vh] items-end overflow-hidden bg-navy text-white"><img src={image} alt="" fetchPriority="high" className="absolute inset-0 h-full w-full object-cover animate-drift" /><div className="absolute inset-0 bg-gradient-to-t from-navy-deep via-navy-deep/60 to-navy-deep/35" /><div className="wrap relative pt-36 pb-14 md:pb-20">{crumb && <div className="mb-5 text-sm text-white/75">{crumb}</div>}<h1 className="display-lg max-w-4xl !text-white">{title}</h1>{intro && <p className="mt-5 max-w-2xl text-lg leading-relaxed text-white/85">{intro}</p>}</div></section>
}
export function ProjectCard({ p, className, big }: { p: SiteProject; className?: string; big?: boolean }) {
  return <Link to={`/projects/${p.slug}`} className={cx('group relative block overflow-hidden bg-navy', className)}><img src={p.image} alt={p.name} loading="lazy" className="absolute inset-0 h-full w-full object-cover transition duration-700 ease-out group-hover:scale-105" /><div className="absolute inset-0 bg-gradient-to-t from-navy-deep/95 via-navy-deep/25 to-transparent" /><div className="absolute top-5 right-5 left-5 flex items-start justify-between gap-3"><span className={cx('px-2.5 py-1 text-[13px] font-semibold', p.stage === 'Completed' ? 'bg-white text-navy' : p.stage === 'Planning' ? 'bg-steel text-white' : 'bg-amber text-navy')}>{p.stage}</span>{p.is_sample && <SampleTag>Sample project</SampleTag>}</div><div className="absolute inset-x-0 bottom-0 p-6 text-white md:p-7"><p className="text-sm text-white/75">{p.category}, {p.location}</p><h3 className={cx('mt-1.5 font-extrabold tracking-tight !text-white', big ? 'text-2xl md:text-4xl' : 'text-xl md:text-2xl')}>{p.name}</h3><span className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-amber">View project<ArrowRight className="size-4 transition-transform group-hover:translate-x-1" /></span></div></Link>
}
export function CtaBand({ site }: { site: Site }) {
  return <section className="relative overflow-hidden bg-navy"><img src="/images/crane-sky.jpg" alt="" loading="lazy" className="absolute inset-y-0 right-0 h-full w-full object-cover opacity-45 lg:w-1/2 lg:opacity-100" /><div className="absolute inset-0 bg-navy/55 lg:bg-gradient-to-r lg:from-navy lg:via-navy lg:via-50% lg:to-transparent" /><div className="wrap relative py-20 md:py-28"><Reveal className="max-w-2xl"><h2 className="display-lg !text-white">{site.content['home.cta.title'] ?? 'Have an Infrastructure Project in Mind?'}</h2><p className="mt-5 max-w-xl text-lg text-white/80">{site.content['home.cta.body']}</p><div className="mt-9 flex flex-wrap gap-3"><Cta to="/contact?type=Project">Start a project enquiry</Cta><Cta to="/projects" tone="light">See our projects</Cta></div></Reveal></div></section>
}
