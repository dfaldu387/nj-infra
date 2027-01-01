import { CheckCircle2, Paperclip } from 'lucide-react'
import { useRef, useState, type FormEvent, type ReactNode } from 'react'
import { ApiError, api } from '@/lib/api'
import { Button, cx } from '@/ui/core'
import type { Site } from './data'

const input = 'w-full border-0 border-b-2 border-line bg-transparent px-0 py-2.5 text-base text-ink outline-none transition placeholder:text-faint focus:border-amber aria-invalid:border-bad'
function F({ id, label, required, error, children, wide }: { id: string; label: string; required?: boolean; error?: string; children: ReactNode; wide?: boolean }) { return <div className={cx(wide && 'sm:col-span-2')}><label htmlFor={id} className="text-sm font-semibold text-navy">{label}{required && <span className="text-bad"> *</span>}</label>{children}{error && <p id={`${id}-e`} className="mt-1 text-sm text-bad">{error}</p>}</div> }
const Trap = () => <div aria-hidden className="absolute -left-[9999px]"><label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
function Done({ title, children, again }: { title: string; children: ReactNode; again: () => void }) { return <div role="status" className="py-10 animate-rise"><CheckCircle2 className="size-14 text-good" /><h3 className="mt-5 text-3xl font-extrabold tracking-tight">{title}</h3><div className="mt-3 max-w-md text-muted">{children}</div><Button className="mt-7" variant="outline" onClick={again}>Send another</Button></div> }

function useForm(url: string, multipart?: boolean) {
  const [err, setErr] = useState<Record<string, string>>({}), [fail, setFail] = useState(''), [busy, setBusy] = useState(false), [ref, setRef] = useState('')
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); const f = e.currentTarget, fd = new FormData(f); setBusy(true); setFail('')
    if (multipart && !(fd.get('resume') as File)?.size) fd.delete('resume')
    try { const r = await api.post<{ reference: string }>(url, multipart ? fd : Object.fromEntries(fd)); setErr({}); setRef(r.reference) } catch (x) { const a = x as ApiError; setErr(a.fields ?? {}); setFail(a.message); const k = Object.keys(a.fields ?? {})[0]; if (k) (f.elements.namedItem(k) as HTMLElement)?.focus() } finally { setBusy(false) }
  }
  const p = (name: string) => ({ id: `q-${name}`, name, className: input, 'aria-invalid': !!err[name], 'aria-describedby': err[name] ? `q-${name}-e` : undefined })
  return { err, fail, busy, ref, setRef, submit, p }
}
export function EnquiryForm({ site, type = 'General', service }: { site: Site; type?: string; service?: string }) {
  const { err, fail, busy, ref, setRef, submit, p } = useForm('/public/enquiry'), [kind, setKind] = useState(type), project = kind === 'Project'
  if (ref) return <Done title="Thank you. We have your enquiry." again={() => setRef('')}>Your reference is <b className="text-navy">{ref}</b>. Our team will reply using the details you gave.</Done>
  return <form onSubmit={submit} noValidate className="relative grid gap-x-8 gap-y-6 sm:grid-cols-2"><Trap />
    <fieldset className="sm:col-span-2"><legend className="mb-2.5 text-sm font-semibold text-navy">What is this about?</legend><div className="flex flex-wrap gap-2">{[['Project', 'A new project'], ['General', 'General question'], ['Vendor Registration', 'Vendor registration']].map(([v, l]) => <label key={v} className={cx('cursor-pointer border px-4 py-2.5 text-[15px] font-semibold transition has-focus-visible:outline-2 has-focus-visible:outline-amber', kind === v ? 'border-navy bg-navy text-white' : 'border-line text-navy hover:border-navy')}><input type="radio" name="type" value={v} checked={kind === v} onChange={() => setKind(v)} className="sr-only" />{l}</label>)}</div></fieldset>
    <F id="q-name" label="Your name" required error={err.name}><input {...p('name')} autoComplete="name" /></F><F id="q-company" label="Company" error={err.company}><input {...p('company')} autoComplete="organization" /></F>
    <F id="q-email" label="Email" error={err.email}><input type="email" {...p('email')} autoComplete="email" /></F><F id="q-phone" label="Phone" error={err.phone}><input type="tel" {...p('phone')} autoComplete="tel" /></F>
    {project && <><F id="q-service" label="Service needed" error={err.service}><select {...p('service')} defaultValue={service ?? ''}><option value="">Select a service</option>{site.services.map((s) => <option key={s.id}>{s.name}</option>)}</select></F><F id="q-location" label="Project location" error={err.location}><input {...p('location')} placeholder="City or district" /></F><F id="q-budget" label="Approximate budget" error={err.budget} wide><select {...p('budget')} defaultValue=""><option value="">Select a range</option>{[['Under 1 Cr', 'Under ₹1 crore'], ['1 - 5 Cr', '₹1 to 5 crore'], ['5 - 25 Cr', '₹5 to 25 crore'], ['25 - 100 Cr', '₹25 to 100 crore'], ['Above 100 Cr', 'Above ₹100 crore'], ['Not decided', 'Not decided yet']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></F></>}
    <F id="q-message" label={project ? 'Tell us about the project' : 'Your message'} required error={err.message} wide><textarea rows={4} {...p('message')} placeholder={project ? 'Type of building, size, timeline and current stage' : undefined} /></F>
    {fail && <p role="alert" className="bg-bad-soft px-4 py-3 text-bad sm:col-span-2">{fail}</p>}<div className="sm:col-span-2"><button disabled={busy} className="h-13 bg-amber px-8 font-semibold text-navy transition hover:bg-navy hover:text-white disabled:opacity-60">{busy ? 'Sending' : 'Send enquiry'}</button><p className="mt-3 text-sm text-muted">Add an email or phone number so we can reply. We use your details only for this enquiry.</p></div></form>
}
export function ApplyForm({ jobId, jobTitle }: { jobId?: number; jobTitle: string }) {
  const { err, fail, busy, ref, setRef, submit, p } = useForm('/public/apply', true), file = useRef<HTMLInputElement>(null), [name, setName] = useState('')
  if (ref) return <Done title="Application received" again={() => setRef('')}>Your reference is <b className="text-navy">{ref}</b>. Our HR team will contact you if your profile fits the role.</Done>
  return <form onSubmit={submit} noValidate className="relative grid gap-x-8 gap-y-6 sm:grid-cols-2"><Trap />{jobId && <input type="hidden" name="job_id" value={jobId} />}<p className="sm:col-span-2">Applying for <b className="text-navy">{jobTitle}</b></p>
    <F id="q-name" label="Full name" required error={err.name}><input {...p('name')} autoComplete="name" /></F><F id="q-email" label="Email" required error={err.email}><input type="email" {...p('email')} autoComplete="email" /></F><F id="q-phone" label="Phone" required error={err.phone}><input type="tel" {...p('phone')} autoComplete="tel" /></F><F id="q-experience" label="Experience" error={err.experience}><input {...p('experience')} placeholder="For example, 4 years" /></F><F id="q-current_company" label="Current company" error={err.current_company} wide><input {...p('current_company')} /></F><F id="q-cover_note" label="Why this role?" error={err.cover_note} wide><textarea rows={3} {...p('cover_note')} /></F>
    <div className="sm:col-span-2"><input ref={file} type="file" name="resume" id="q-resume" accept=".pdf,.doc,.docx" className="sr-only" onChange={(e) => setName(e.target.files?.[0]?.name ?? '')} /><label htmlFor="q-resume" className="flex cursor-pointer items-center gap-3 border-2 border-dashed border-line px-5 py-4 text-[15px] hover:border-navy"><Paperclip className="size-5 text-amber-deep" />{name || 'Attach your resume (PDF or Word, up to 5 MB)'}</label>{err.resume && <p className="mt-1 text-sm text-bad">{err.resume}</p>}</div>
    {fail && <p role="alert" className="bg-bad-soft px-4 py-3 text-bad sm:col-span-2">{fail}</p>}<button disabled={busy} className="h-13 justify-self-start bg-amber px-8 font-semibold text-navy transition hover:bg-navy hover:text-white disabled:opacity-60">{busy ? 'Sending' : 'Submit application'}</button></form>
}
