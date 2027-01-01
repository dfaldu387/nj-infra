import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { resourceMap } from '@shared'
import { api } from '@/lib/api'
import { useProject } from '@/lib/auth'
import { ago, date, daysUntil, inr } from '@/lib/format'
import { Button, Card, Empty, Load, Modal, Pill, Segmented, Status, cx, useFeedback } from '@/ui/core'
import { Page, type PageProps } from '../kit'
import { ApprovalSteps, screenFor } from '../records/RecordDetail'

/** Approve and reject buttons with a comment dialog. */
export function Decide({ a, compact }: { a: any; compact?: boolean }) {
  const qc = useQueryClient(), { toast } = useFeedback(), [act, setAct] = useState<'Approved' | 'Rejected' | null>(null), [comment, setComment] = useState(''), [busy, setBusy] = useState(false)
  const send = async () => { setBusy(true); try { await api.post(`/approvals/${a.id}/decide`, { action: act, comment: comment.trim() || undefined }); setAct(null); await qc.invalidateQueries(); toast(act === 'Approved' ? 'Approved' : 'Rejected and returned to the requester') } catch (e) { toast((e as Error).message, 'bad') } finally { setBusy(false) } }
  return <><span className="flex shrink-0 gap-1.5">{compact ? <><Button size="icon" variant="outline" aria-label={`Reject ${a.title}`} onClick={() => setAct('Rejected')}><X className="size-4 text-bad" /></Button><Button size="icon" variant="outline" aria-label={`Approve ${a.title}`} onClick={() => setAct('Approved')}><Check className="size-4 text-good" /></Button></> : <><Button variant="outline" onClick={() => setAct('Rejected')}><X className="size-4" />Reject</Button><Button onClick={() => setAct('Approved')}><Check className="size-4" />Approve</Button></>}</span>
    {act && <Modal title={act === 'Approved' ? 'Approve request' : 'Reject request'} sub={`${a.type}${a.amount ? `, ${inr(a.amount)}` : ''}`} onClose={() => setAct(null)} footer={<><Button variant="outline" onClick={() => setAct(null)}>Cancel</Button><Button variant={act === 'Rejected' ? 'danger' : 'primary'} loading={busy} disabled={act === 'Rejected' && !comment.trim()} onClick={send}>{act === 'Approved' ? 'Approve' : 'Reject'}</Button></>}><p className="font-semibold text-navy">{a.title}</p><label htmlFor="dc" className="mt-4 mb-1.5 block text-sm font-semibold text-navy">Comment{act === 'Rejected' ? <span className="text-bad"> *</span> : <span className="font-normal text-muted"> (optional)</span>}</label><textarea id="dc" rows={3} className="field" placeholder={act === 'Rejected' ? 'Tell the requester what needs to change' : 'Add a note for the record'} value={comment} onChange={(e) => setComment(e.target.value)} /></Modal>}</>
}

export default function Approvals({ item, module }: PageProps) {
  const fixed = item.param?.startsWith('status:') ? item.param.slice(7) : undefined, type = item.param?.startsWith('status:') ? '' : item.param ?? ''
  const { project } = useProject(), [sp] = useSearchParams(), [st, setSt] = useState(fixed ?? 'Pending'), [sel, setSel] = useState(Number(sp.get('id')) || 0), [kind, setKind] = useState('')
  const status = fixed ?? st, q = useQuery({ queryKey: ['approvals', status, type, project], queryFn: () => api.get('/approvals', { status, type, project: project || '' }) })
  const all: any[] = q.data?.rows ?? [], rows = all.filter((a) => !kind || a.type === kind), kinds = [...new Set(all.map((a) => a.type as string))], cur = rows.find((a) => a.id === sel) ?? rows[0]
  useEffect(() => { const i = Number(sp.get('id')); if (i) setSel(i) }, [sp])
  return (
    <Page item={item} module={module} actions={fixed === undefined && <Segmented label="Status" value={st} onChange={setSt} options={['Pending', 'Approved', 'Rejected', ''].map((k) => ({ key: k, label: `${k || 'All'} ${k && q.data ? q.data.counts[k] ?? 0 : ''}` }))} />}>
      <Load q={q}>{() => !all.length ? <Card><Empty title={status === 'Pending' ? 'Nothing is waiting for a decision' : 'No requests here yet'}>Requests appear when someone submits a record for approval.</Empty></Card> : (
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
          <Card pad={false} className="overflow-hidden">
            {kinds.length > 1 && <div className="flex gap-1.5 overflow-x-auto border-b border-line p-3">{['', ...kinds].map((k) => <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)} className={cx('rounded-full px-3 py-1 text-[13px] font-semibold whitespace-nowrap', kind === k ? 'bg-navy text-white' : 'bg-paper text-muted hover:text-navy')}>{k || 'All types'}</button>)}</div>}
            <ul className="max-h-[68vh] divide-y divide-line overflow-y-auto">{rows.map((a) => { const late = a.status === 'Pending' && daysUntil(a.due_on) < 0; return <li key={a.id}><button type="button" aria-current={cur?.id === a.id} onClick={() => setSel(a.id)} className={cx('flex w-full items-start gap-3 border-l-3 px-4 py-3.5 text-left hover:bg-paper', cur?.id === a.id ? 'border-l-amber bg-paper' : 'border-l-transparent')}><span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-navy">{a.title}</span><span className="mt-0.5 block truncate text-[13px] text-muted">{a.type}{a.project_name ? `, ${a.project_name}` : ''}</span><span className="mt-0.5 block text-[13px] text-faint">{a.requested_by_name ?? 'Requester'}, {ago(a.created_at)}</span></span><span className="text-right"><span className="tnum block text-sm font-bold text-navy">{a.amount ? inr(a.amount) : ''}</span><span className="mt-1.5 block">{a.status !== 'Pending' ? <Status value={a.status} /> : late ? <Pill tone="bad">Overdue</Pill> : a.mine ? <Pill tone="warn">Your turn</Pill> : <Pill>Level {a.level} of {a.levels.length}</Pill>}</span></span></button></li> })}</ul>
          </Card>
          {cur && <Card key={cur.id} className="animate-fade lg:sticky lg:top-20" title={cur.title} sub={cur.type} action={<Status value={cur.status} />}>
            <dl className="grid grid-cols-2 gap-4 border-b border-line pb-5 text-sm">{[['Value', cur.amount ? inr(cur.amount) : 'Not applicable'], ['Project', cur.project_name ?? 'Company'], ['Requested by', cur.requested_by_name ?? 'Requester'], ['Decision due', date(cur.due_on)]].map(([l, v]) => <div key={l}><dt className="text-[13px] text-muted">{l}</dt><dd className="mt-0.5 font-semibold text-navy">{v}</dd></div>)}</dl>
            <h3 className="my-4 text-sm font-bold">Approval path</h3><ApprovalSteps a={cur} />
            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">{resourceMap[cur.resource] && screenFor(cur.resource) ? <Link className="text-sm font-semibold text-info hover:underline" to={`${screenFor(cur.resource)}?id=${cur.record_id}`}>Open the full record</Link> : <span />}{cur.mine ? <Decide a={cur} /> : cur.status === 'Pending' && <span className="text-[13px] text-muted">Waiting for {cur.levels[cur.level - 1]?.role}</span>}</div>
          </Card>}
        </div>)}</Load>
    </Page>
  )
}
