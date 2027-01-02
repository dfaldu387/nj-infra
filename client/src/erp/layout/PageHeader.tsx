import { ChevronRight } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { useAuth } from '@/lib/auth'

export function PageHeader({ title, desc, trail = [], actions, badge }: { title: string; desc?: ReactNode; trail?: { label: string; to?: string }[]; actions?: ReactNode; badge?: ReactNode }) {
  const { user, group } = useAuth()
  return (
    <header className="mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
      <title>{`${title} | ${user?.company?.short_name ?? group?.name ?? 'N J GROUP'} ERP`}</title>
      <div className="min-w-0">
        <nav aria-label="Breadcrumb" className="mb-1.5"><ol className="flex flex-wrap items-center gap-1 text-[13px] text-muted"><li><Link to="/erp/business" className="hover:text-navy">Dashboard</Link></li>{trail.map((t) => <li key={t.label} className="flex items-center gap-1"><ChevronRight className="size-3.5 text-faint" />{t.to ? <Link to={t.to} className="hover:text-navy">{t.label}</Link> : <span aria-current="page" className="font-medium text-ink">{t.label}</span>}</li>)}</ol></nav>
        <div className="flex flex-wrap items-center gap-3"><h1 className="text-2xl leading-tight font-extrabold tracking-tight">{title}</h1>{badge}</div>
        {desc && <p className="mt-1 text-sm text-muted">{desc}</p>}
      </div>
      {actions && <div className="no-print flex flex-wrap items-center gap-2.5">{actions}</div>}
    </header>
  )
}
