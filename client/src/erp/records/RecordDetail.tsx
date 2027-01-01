import { navModules, resourceGrant, resourceMap, type Resource } from '@shared'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowUpRight, Check, Download, FileDown, Link2, Pencil, Send, Trash2, Upload, UserCheck, X } from 'lucide-react'
import { useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { api } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { recordPdf } from '@/lib/export'
import { ago, dateTime } from '@/lib/format'
import { Avatar, Button, Drawer, ErrorState, Skeleton, Status, Tabs, cx, useFeedback } from '@/ui/core'
import { LineTable, Totals } from './LineItems'
import { RecordForm } from './RecordForm'
import { Cell, statusTone } from './cell'

export interface Detail { row: Record<string, any>; lines: Record<string, any>[]; approvals: any[]; history: any[]; related: { resource: string; field: string; label: string; count: number }[] }
export const useRecord = (key: string, id: number) => useQuery({ queryKey: ['record', key, id], queryFn: () => api.get<Detail>(`/records/r/${key}/${id}`), enabled: id > 0 })

/** First screen in the navigation that shows this resource unfiltered. */
export function screenFor(resource: string) { for (const m of navModules) for (const i of m.items) if (i.res === resource && !i.filter) return `/erp/${m.key}/${i.slug}`; for (const m of navModules) for (const i of m.items) if (i.res === resource) return `/erp/${m.key}/${i.slug}`; return null }

/** Actions shared by the drawer and full-page record views. */
export function useRecordActions(res: Resource, onDeleted?: () => void) {
  const qc = useQueryClient(), { toast, confirm } = useFeedback(), { canRes } = useAuth()
  const run = async (fn: () => Promise<unknown>, done: string) => { try { await fn(); await qc.invalidateQueries(); toast(done); return true } catch (e) { toast((e as Error).message, 'bad'); return false } }
  return {
    canEdit: !res.system && canRes(res.key, 'edit'), canDelete: !res.system && canRes(res.key, 'delete'), canCreate: !res.system && canRes(res.key, 'create'),
    submittable: (row: any) => !!res.approval && canRes(res.key, 'create') && (row.status === res.approval.rejected || res.fields.find((f) => f.type === 'status')!.options!.indexOf(row.status) < res.fields.find((f) => f.type === 'status')!.options!.indexOf(res.approval.pending)),
    submit: (row: any) => run(async () => { const r = await api.post<{ approver: string }>(`/records/r/${res.key}/${row.id}/submit`); toast(`Sent to ${r.approver} for approval`, 'info') }, 'Submitted for approval'),
    convert: (row: any) => run(() => api.post(`/records/leads/${row.id}/convert`), 'Lead won and customer created'),
    remove: async (row: any) => { if (!(await confirm({ title: `Delete ${row.code ?? res.singular.toLowerCase()}?`, body: <>“{row[res.title] ?? row.code}” will be removed permanently. Records that are in use cannot be deleted.</>, confirm: 'Delete', danger: true }))) return; await run(async () => { await api.del(`/records/r/${res.key}/${row.id}`); onDeleted?.(); await new Promise((r) => setTimeout(r, 0)); qc.removeQueries({ queryKey: ['record', res.key, row.id] }) }, `${res.singular} deleted`) },
  }
}
const DOCS = new Set(['purchase_orders', 'quotations', 'ra_bills', 'client_invoices', 'boqs', 'work_orders', 'rfqs', 'purchase_requisitions', 'payment_certificates', 'estimates'])
export const hasPdf = (r: Resource) => DOCS.has(r.key)

export function Approval({ approvals }: { approvals: any[] }) {
  const a = approvals[0]; if (!a) return null
  return <section className="rounded-xl border border-line p-4"><div className="mb-3 flex items-center justify-between"><h3 className="text-sm font-bold">Approval</h3><Status value={a.status} /></div><ApprovalSteps a={a} /></section>
}
export function ApprovalSteps({ a }: { a: any }) {
  const acted = (l: number) => a.actions.find((x: any) => x.level === l && x.action !== 'Submitted')
  return <ol className="space-y-3">{[{ role: a.requested_by_name ?? 'Requester', lvl: 0 }, ...a.levels.map((l: any, i: number) => ({ role: l.role, lvl: i + 1 }))].map(({ role, lvl }) => { const x = lvl ? acted(lvl) : { action: 'Submitted', actor_name: role, created_at: a.created_at }, now = a.status === 'Pending' && a.level === lvl; return <li key={lvl} className="flex gap-3 text-sm"><span className={cx('mt-0.5 flex size-5.5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold', x ? (x.action === 'Rejected' ? 'bg-bad text-white' : 'bg-good text-white') : now ? 'bg-amber text-navy' : 'bg-concrete text-muted')}>{x ? x.action === 'Rejected' ? <X className="size-3" /> : <Check className="size-3" /> : lvl}</span><div className="min-w-0"><p className="font-semibold text-navy">{lvl ? role : 'Submitted'}{now && <span className="ml-2 font-normal text-warn">Waiting for decision</span>}</p>{x && <p className="text-[13px] text-muted">{lvl ? `${x.action} by ${x.actor_name}` : x.actor_name}, {dateTime(x.created_at)}</p>}{x?.comment && <p className="mt-1 rounded-lg bg-paper px-3 py-2 text-[13px]">{x.comment}</p>}</div></li> })}</ol>
}
export function History({ items }: { items: any[] }) {
  if (!items.length) return <p className="py-8 text-center text-sm text-muted">No changes recorded since the sample data was loaded.</p>
  return <ol className="space-y-4">{items.map((h) => <li key={h.id} className="flex gap-3"><Avatar name={h.user_name ?? 'System'} size={30} /><div className="min-w-0 flex-1 text-sm"><p><span className="font-semibold text-navy">{h.user_name}</span> <span className="text-muted">{h.summary?.charAt(0).toLowerCase() + h.summary?.slice(1)}</span></p>{h.changes && <ul className="mt-1.5 space-y-1 rounded-lg bg-paper px-3 py-2 text-[13px]">{Object.entries(h.changes).map(([k, c]: any) => <li key={k}><span className="font-medium">{k}</span>{c.from !== undefined && <>: <span className="text-muted line-through">{String(c.from ?? 'empty').slice(0, 60)}</span> to <span>{String(c.to ?? 'empty').slice(0, 60)}</span></>}</li>)}</ul>}<p className="mt-1 text-[13px] text-faint">{ago(h.created_at)}</p></div></li>)}</ol>
}
export function Related({ items, id }: { items: Detail['related']; id: number }) {
  if (!items.length) return <p className="py-8 text-center text-sm text-muted">No linked records.</p>
  return <ul className="divide-y divide-line rounded-xl border border-line">{items.map((r) => { const to = screenFor(r.resource); return <li key={r.resource + r.field}><Link to={to ? `${to}?f_${r.field}=${id}` : '#'} className="flex items-center gap-3 px-4 py-3 text-sm hover:bg-paper"><Link2 className="size-4 text-faint" /><span className="font-semibold text-navy">{r.label}</span><span className="text-muted">{resourceMap[r.resource].fields.find((f) => f.key === r.field)?.label}</span><span className="tnum ml-auto font-semibold">{r.count}</span><ArrowUpRight className="size-4 text-faint" /></Link></li> })}</ul>
}

function Versions({ id, canUpload }: { id: number; canUpload: boolean }) {
  const qc = useQueryClient(), { toast } = useFeedback(), file = useRef<HTMLInputElement>(null), [busy, setBusy] = useState(false)
  const { data = [] } = useQuery({ queryKey: ['versions', id], queryFn: () => api.get<any[]>(`/files/documents/${id}/versions`) })
  const up = async (f: File) => { setBusy(true); try { const fd = new FormData(); fd.append('file', f); await api.post(`/files/documents/${id}/file`, fd); await qc.invalidateQueries(); toast('New version uploaded') } catch (e) { toast((e as Error).message, 'bad') } finally { setBusy(false) } }
  return <section className="rounded-xl border border-line p-4"><div className="mb-3 flex items-center justify-between"><h3 className="text-sm font-bold">Versions</h3>{canUpload && <><input ref={file} type="file" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void up(f) }} /><Button size="sm" variant="outline" loading={busy} onClick={() => file.current?.click()}><Upload className="size-4" />Upload new version</Button></>}</div><ul className="divide-y divide-line">{data.map((v) => <li key={v.id} className="flex items-center gap-3 py-2.5 text-sm"><span className="tnum rounded-md bg-paper px-2 py-1 text-xs font-bold text-navy">v{v.version}</span><div className="min-w-0 flex-1"><p className="truncate font-medium">{v.file_name ?? v.note}</p><p className="text-[13px] text-muted">{v.uploaded_by}, {ago(v.created_at)}{v.file_size ? `, ${(v.file_size / 1024).toFixed(0)} KB` : ''}</p></div>{v.available ? <a className="rounded-lg p-2 text-muted hover:bg-paper hover:text-navy" href={`/api/files/documents/${id}/versions/${v.version}/download`} aria-label={`Download version ${v.version}`}><Download className="size-4" /></a> : <span className="text-xs text-faint">No file</span>}</li>)}</ul></section>
}

export function RecordDetail({ res, id, onClose }: { res: Resource; id: number; onClose: () => void }) {
  const q = useRecord(res.key, id), act = useRecordActions(res, onClose), { user } = useAuth(), nav = useNavigate()
  const [tab, setTab] = useState<'details' | 'items' | 'related' | 'activity'>('details'), [edit, setEdit] = useState(false), [busy, setBusy] = useState(false)
  if (q.error) return <Drawer title={res.singular} onClose={onClose}><ErrorState error={q.error} /></Drawer>
  const d = q.data, row = d?.row
  if (edit && d) return <RecordForm res={res} row={row} lines={d.lines} onClose={() => setEdit(false)} onSaved={() => setEdit(false)} />
  const shown = res.fields.filter((f) => f.key !== 'code' && f.type !== 'status' && f.key !== res.title && f.type !== 'password' && !['file_path', 'resume_path'].includes(f.key) && row && f.key in row)
  const groups = [...new Set(shown.map((f) => f.group ?? ''))]
  const go = async (fn: () => Promise<unknown>) => { setBusy(true); await fn(); setBusy(false) }
  return (
    <Drawer wide={!!res.lines} onClose={onClose} title={row ? row[res.title] ?? row.code ?? res.singular : <Skeleton className="h-6 w-56" />} sub={row && <span className="flex flex-wrap items-center gap-2.5">{row.code && <span className="font-semibold">{row.code}</span>}<span>{res.singular}</span>{row.status && <Status value={row.status} tone={statusTone(res, row.status)} />}</span>}
      actions={row && <>{hasPdf(res) && <Button variant="outline" size="sm" onClick={() => void recordPdf(res, row, d!.lines)}><FileDown className="size-4" /><span className="max-sm:hidden">PDF</span></Button>}{act.canDelete && <Button variant="ghost" size="icon" aria-label="Delete" onClick={() => void act.remove(row)}><Trash2 className="size-4.5" /></Button>}</>}
      footer={row && (act.canEdit || act.submittable(row)) ? <>{res.key === 'projects' && <Button variant="outline" className="mr-auto" onClick={() => nav(`/erp/projects/p/${id}`)}>Open project workspace</Button>}{act.canEdit && <Button variant="outline" onClick={() => setEdit(true)}><Pencil className="size-4" />Edit</Button>}{res.key === 'leads' && !['Won', 'Lost'].includes(row.status) && act.canEdit && <Button loading={busy} onClick={() => go(() => act.convert(row))}><UserCheck className="size-4" />Mark won and create customer</Button>}{act.submittable(row) && <Button loading={busy} onClick={() => go(() => act.submit(row))}><Send className="size-4" />Submit for approval</Button>}</> : undefined}>
      {!row || !d ? <div className="space-y-4 p-6"><Skeleton className="h-10" /><Skeleton className="h-48" /><Skeleton className="h-32" /></div> : <>
        <Tabs className="sticky top-0 z-10 bg-white px-4" value={tab} onChange={setTab} tabs={[{ key: 'details', label: 'Details' }, ...(res.lines ? [{ key: 'items' as const, label: res.key === 'checklists' ? 'Check points' : 'Line items', count: d.lines.length }] : []), ...(d.related.length ? [{ key: 'related' as const, label: 'Related', count: d.related.length }] : []), { key: 'activity', label: 'Activity' }]} />
        <div className="space-y-6 px-6 py-6">
          {tab === 'details' && <>{groups.map((g) => <section key={g}>{g && <h3 className="mb-3 border-b border-line pb-2 text-sm font-bold">{g}</h3>}<dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">{shown.filter((f) => (f.group ?? '') === g).map((f) => <div key={f.key} className={cx(['textarea', 'image'].includes(f.type) && 'sm:col-span-2')}><dt className="text-[13px] text-muted">{f.label}</dt><dd className="mt-1 text-sm font-medium text-ink"><Cell f={f} row={row} res={res} full /></dd></div>)}</dl></section>)}
            {res.key === 'job_applications' && row.resume_path && <a href={`/api/files/resumes/${id}`} className="inline-flex items-center gap-2 text-sm font-semibold text-info hover:underline"><Download className="size-4" />Download resume</a>}
            {res.key === 'documents' && <Versions id={id} canUpload={!!user?.permissions.documents?.some((a) => a === 'edit' || (a === 'create' && !row.file_path))} />}
            <Approval approvals={d.approvals} /></>}
          {tab === 'items' && res.lines && <><LineTable cfg={res.lines} lines={d.lines} /><Totals cfg={res.lines} lines={d.lines} /></>}
          {tab === 'related' && <Related items={d.related} id={id} />}
          {tab === 'activity' && <History items={d.history} />}
        </div></>}
    </Drawer>
  )
}
