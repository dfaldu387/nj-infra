import { useQuery, useQueryClient } from '@tanstack/react-query'
import { createContext, useContext, useEffect, useMemo, type ReactNode } from 'react'
import { GROUP_RESOURCES, can, resourceGrant, type Action, type CompanyRef, type PermissionMap } from '@shared'
import { api } from './api'
import { forgetCompany, rememberCompany } from './company'
import { setDocumentCompany } from './export'

export interface User { id: number; name: string; email: string; role: string; employee_id: number | null; permissions: PermissionMap; scope: 'Group' | 'Company'; groupAdmin: boolean; company: CompanyRef | null; companies: CompanyRef[] }
interface Auth { user: User | null; group?: { name: string; tagline: string | null }; /** All companies at once, read-only. */ groupView: boolean; canGroup: boolean; loading: boolean; demo: boolean; can: (module: string, action?: Action) => boolean; canRes: (resource: string, action?: Action) => boolean; refresh: () => Promise<unknown>; signOut: () => Promise<void> }
const Ctx = createContext<Auth>(null!)
export const useAuth = () => useContext(Ctx)

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient()
  const { data, isLoading } = useQuery({ queryKey: ['me'], queryFn: async () => {
    const d = await api.get<{ user: User | null; demo: boolean; group?: { name: string; tagline: string | null } }>('/auth/me')
    // The server decides what is open; keep this tab in step with it.
    if (d.user) { rememberCompany(d.user.company ? String(d.user.company.id) : 'group'); setDocumentCompany(d.user.company?.name ?? d.group?.name ?? '', d.user.company?.city ?? '') }
    return d
  }, staleTime: 60_000, refetchOnWindowFocus: true })
  const user = data?.user ?? null
  useEffect(() => {
    const out = () => qc.setQueryData(['me'], (d: any) => ({ ...d, user: null }))
    window.addEventListener('nj:signed-out', out)
    return () => window.removeEventListener('nj:signed-out', out)
  }, [qc])
  const value = useMemo<Auth>(() => ({
    user, loading: isLoading, demo: !!data?.demo, group: data?.group, groupView: !!user && !user.company, canGroup: !!user && (user.scope === 'Group' || user.companies.length > 1),
    can: (m, a = 'view') => !!user && can(user.permissions, m, a),
    canRes: (r, a = 'view') => !!user && (!!user.company || ['view', 'export'].includes(a) || GROUP_RESOURCES.has(r)) && !!resourceGrant(user.permissions, r, a),
    refresh: () => qc.invalidateQueries({ queryKey: ['me'] }),
    signOut: async () => {
      await api.post('/auth/logout')
      forgetCompany()
      // A full page load drops everything the last person had open: records and return page.
      window.location.replace('/erp/business/login')
    },
  }), [user, isLoading, data?.demo, data?.group, qc])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
