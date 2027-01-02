import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, Search, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { api } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { ago } from '@/lib/format'
import { Avatar, Button, Card, Drawer, Empty, Load, Pill, Select, Status, useFeedback } from '@/ui/core'
import { PageHeader } from '../../layout/PageHeader'

interface Data { users: any[]; roles: { id: number; name: string; scope: string }[]; companies: { id: number; short_name: string; color: string; status: string }[] }
export default function Access() {
  const q = useQuery({ queryKey: ['access'], queryFn: () => api.get<Data>('/group/access') }), [term, setTerm] = useState(''), [co, setCo] = useState(''), [sel, setSel] = useState<any>(null), { user } = useAuth()
  return (
    <>
      <PageHeader title="Company access" desc="Who can open which company, and with which role" trail={[{ label: 'Company access' }]} />
      <Load q={q}>{(d) => {
        const name = (id: number) => d.companies.find((c) => c.id === id)?.short_name ?? 'Unknown', role = (id: number) => d.roles.find((r) => r.id === id)?.name ?? 'Unknown'
        const rows = d.users.filter((u) => `${u.name} ${u.email} ${u.role}`.toLowerCase().includes(term.toLowerCase()) && (!co || (co === 'group' ? u.scope === 'Group' : u.company_id === +co || u.access.some((a: any) => a.company_id === +co))))
        return <Card pad={false}>
          <div className="flex flex-wrap gap-3 p-4"><label className="relative w-full sm:w-72"><Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint" /><input type="search" className="field pl-9" aria-label="Search accounts" placeholder="Name, email or role" value={term} onChange={(e) => setTerm(e.target.value)} /></label><Select label="Company" value={co} onChange={setCo}><option value="">All accounts</option><option value="group">Group accounts</option>{d.companies.map((c) => <option key={c.id} value={c.id}>{c.short_name}</option>)}</Select></div>
          {rows.length ? <ul className="divide-y divide-line border-t border-line">{rows.map((u) => <li key={u.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 px-5 py-3.5"><Avatar name={u.name} /><div className="min-w-0 flex-1 basis-52"><p className="text-sm font-bold text-navy">{u.name}{u.id === user!.id && <span className="font-normal text-muted"> (you)</span>}</p><p className="truncate text-[13px] text-muted">{u.email}</p><p className="text-xs text-muted">{u.last_login ? `Last sign-in ${ago(u.last_login)}` : 'Never signed in'}</p></div>
            <div className="flex flex-1 basis-72 flex-wrap gap-1.5">{u.scope === 'Group' ? <Pill tone="info">All companies: {u.role}</Pill> : <><Pill tone="info">{name(u.company_id)}: {u.role}</Pill>{u.access.map((a: any) => <Pill key={a.company_id}>{name(a.company_id)}: {role(a.role_id)}</Pill>)}</>}</div>
            {u.status !== 'Active' && <Status value={u.status} />}{u.scope !== 'Group' && <Button size="sm" variant="outline" onClick={() => setSel(u)}>Manage access</Button>}</li>)}</ul> : <Empty title="No matching accounts" action={<Button variant="outline" onClick={() => { setTerm(''); setCo('') }}>Clear search</Button>} />}
        </Card>
      }}</Load>
      {sel && q.data && <AccessForm key={sel.id} u={sel} d={q.data} onClose={() => setSel(null)} />}
    </>
  )
}
function AccessForm({ u, d, onClose }: { u: any; d: Data; onClose: () => void }) {
  const [rows, setRows] = useState<{ company_id: number; role_id: number }[]>(u.access), [busy, setBusy] = useState(false), qc = useQueryClient(), { toast } = useFeedback()
  const home = d.companies.find((c) => c.id === u.company_id), free = d.companies.filter((c) => c.id !== u.company_id && !rows.some((r) => r.company_id === c.id)), roles = d.roles.filter((r) => r.scope !== 'Group')
  const save = async () => { setBusy(true); try { await api.put(`/group/access/${u.id}`, rows); await qc.invalidateQueries(); toast(`Access saved for ${u.name}`); onClose() } catch (e) { toast((e as Error).message, 'bad') } finally { setBusy(false) } }
  return (
    <Drawer title={`Access for ${u.name}`} sub={u.email} onClose={onClose} footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={save}>Save access</Button></>}>
      <div className="p-6"><h3 className="text-sm font-bold">Home company</h3><p className="mt-2 flex items-center justify-between gap-3 rounded-lg bg-paper px-4 py-3 text-sm"><span className="font-semibold text-navy">{home?.short_name ?? 'None'}</span><span className="text-muted">{u.role}</span></p><p className="mt-1.5 text-[13px] text-muted">Change the home role under User Management in that company.</p>
      <h3 className="mt-7 text-sm font-bold">Additional companies</h3>
      <ul className="mt-2 space-y-2">{rows.map((r, i) => <li key={r.company_id} className="flex items-center gap-2 rounded-lg border border-line p-2 pl-4"><span className="min-w-0 flex-1 truncate text-sm font-semibold text-navy">{d.companies.find((c) => c.id === r.company_id)?.short_name}</span><select aria-label="Role" className="field w-44" value={r.role_id} onChange={(e) => setRows(rows.map((x, k) => (k === i ? { ...x, role_id: +e.target.value } : x)))}>{roles.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select><Button size="icon" variant="ghost" aria-label="Remove access" onClick={() => setRows(rows.filter((_, k) => k !== i))}><Trash2 className="size-4 text-bad" /></Button></li>)}</ul>
      {!rows.length && <p className="mt-2 rounded-lg border border-dashed border-line px-4 py-5 text-center text-sm text-muted">This account can open only its home company.</p>}
      {free.length > 0 && <div className="mt-3 flex flex-wrap gap-2">{free.map((c) => <Button key={c.id} size="sm" variant="outline" onClick={() => setRows([...rows, { company_id: c.id, role_id: roles.find((r) => r.id === u.role_id)?.id ?? roles[0].id }])}><Plus className="size-4" />{c.short_name}</Button>)}</div>}</div>
    </Drawer>
  )
}
