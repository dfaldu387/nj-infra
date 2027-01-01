import { useQuery, useQueryClient } from '@tanstack/react-query'
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { can, resourceGrant, type Action, type PermissionMap } from '@shared'
import { api } from './api'

export interface User { id: number; name: string; email: string; role: string; employee_id: number | null; permissions: PermissionMap }
interface Auth { user: User | null; loading: boolean; demo: boolean; can: (module: string, action?: Action) => boolean; canRes: (resource: string, action?: Action) => boolean; refresh: () => Promise<unknown>; signOut: () => Promise<void> }
const Ctx = createContext<Auth>(null!)
export const useAuth = () => useContext(Ctx)

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient()
  const { data, isLoading } = useQuery({ queryKey: ['me'], queryFn: () => api.get<{ user: User | null; demo: boolean }>('/auth/me'), staleTime: 60_000, refetchOnWindowFocus: true })
  const user = data?.user ?? null
  useEffect(() => {
    const out = () => qc.setQueryData(['me'], (d: any) => ({ ...d, user: null }))
    window.addEventListener('nj:signed-out', out)
    return () => window.removeEventListener('nj:signed-out', out)
  }, [qc])
  const value = useMemo<Auth>(() => ({
    user, loading: isLoading, demo: !!data?.demo,
    can: (m, a = 'view') => !!user && can(user.permissions, m, a),
    canRes: (r, a = 'view') => !!user && !!resourceGrant(user.permissions, r, a),
    refresh: () => qc.invalidateQueries({ queryKey: ['me'] }),
    signOut: async () => {
      await api.post('/auth/logout')
      // A full page load drops everything the last person had open: records, chosen project and return page.
      window.location.replace('/erp/login')
    },
  }), [user, isLoading, data?.demo, qc])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

/** Project chosen in the top bar; every list, chart and report follows it. */
const ProjectCtx = createContext<{ project: number; setProject: (n: number) => void }>({ project: 0, setProject: () => {} })
export const useProject = () => useContext(ProjectCtx)
export function ProjectProvider({ children }: { children: ReactNode }) {
  const [project, setProject] = useState(0)
  return <ProjectCtx.Provider value={useMemo(() => ({ project, setProject }), [project])}>{children}</ProjectCtx.Provider>
}
