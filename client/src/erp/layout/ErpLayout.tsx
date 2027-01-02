import { Suspense, useEffect, useState } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router'
import { useAuth } from '@/lib/auth'
import { Skeleton, cx } from '@/ui/core'
import { LogoMark } from '@/ui/logo'
import { Sidebar } from './Sidebar'
import { Topbar } from './Topbar'

export const PageSkeleton = () => <div className="space-y-5"><Skeleton className="h-12 w-72" /><div className="grid gap-4 md:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-24" />)}</div><Skeleton className="h-96" /></div>

export default function ErpLayout() {
  const { user, loading } = useAuth(), { pathname, search } = useLocation()
  const [collapsed, setCol] = useState(() => localStorage.getItem('nj-sidebar') === '1'), [drawer, setDrawer] = useState(false)
  const setCollapsed = (v: boolean) => { setCol(v); localStorage.setItem('nj-sidebar', v ? '1' : '0') }
  useEffect(() => { setDrawer(false); scrollTo({ top: 0, behavior: 'instant' }) }, [pathname])
  if (loading) return <div className="flex h-dvh items-center justify-center bg-navy"><div className="animate-pulse"><LogoMark size={64} /></div></div>
  if (!user) return <Navigate to="/erp/business/login" replace state={{ from: pathname + search }} />
  return (
    <div className="min-h-dvh">
      <a href="#main" className="sr-only z-[100] rounded bg-amber px-4 py-2 font-semibold text-navy focus:not-sr-only focus:fixed focus:top-3 focus:left-3">Skip to content</a>
      <aside className={cx('no-print fixed inset-y-0 left-0 z-50 hidden transition-[width] duration-200 lg:block', collapsed ? 'w-[68px]' : 'w-[264px]')}><Sidebar collapsed={collapsed} setCollapsed={setCollapsed} /></aside>
      {drawer && <div className="fixed inset-0 z-[55] bg-navy-deep/60 animate-fade lg:hidden" onClick={() => setDrawer(false)}><div className="h-full w-[284px] max-w-[86vw]" onClick={(e) => e.stopPropagation()}><Sidebar mobile collapsed={false} setCollapsed={() => {}} onNavigate={() => setDrawer(false)} /></div></div>}
      <div className={cx('transition-[padding] duration-200 print:!pl-0', collapsed ? 'lg:pl-[68px]' : 'lg:pl-[264px]')}>
        <Topbar onMenu={() => setDrawer(true)} />
        <main id="main" className="mx-auto max-w-[1640px] px-4 py-6 md:px-6 lg:px-8"><Suspense fallback={<PageSkeleton />}><div key={pathname} className="animate-page"><Outlet /></div></Suspense></main>
      </div>
    </div>
  )
}
