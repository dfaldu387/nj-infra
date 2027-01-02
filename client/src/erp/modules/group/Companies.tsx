import { CORE_MODULES, GSTIN, INDUSTRIES, OPTIONAL_MODULES, PAN, navModules } from '@shared'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowRight, Check, Pencil, Plus, Upload } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { useSearchParams } from 'react-router'
import { api, type ApiError } from '@/lib/api'
import { switchCompany } from '@/lib/company'
import { num } from '@/lib/format'
import { Button, Card, Drawer, Load, Status, cx, useFeedback } from '@/ui/core'
import { CompanyBadge, industryLabel } from '../../layout/CompanySwitcher'
import { PageHeader } from '../../layout/PageHeader'

const COLORS = ['#1F4E79', '#B4540A', '#0F766E', '#6D4AAE', '#A83A5B', '#3F6212', '#374151', '#1D4ED8']
const modLabel = (k: string) => navModules.find((m) => m.key === k)?.short ?? k
const blank = { name: '', short_name: '', code: '', industry: 'trading', color: COLORS[3], logo: null, status: 'Active', gstin: '', pan: '', cin: '', address: '', city: '', state: 'Gujarat', modules: [] as string[] }

export default function Companies() {
  const [sp, setSp] = useSearchParams(), [edit, setEdit] = useState<any>(null), q = useQuery({ queryKey: ['companies'], queryFn: () => api.get<any[]>('/group/companies') })
  useEffect(() => { if (sp.get('new')) { setEdit({ ...blank }); setSp({}, { replace: true }) } }, [sp, setSp])
  return (
    <>
      <PageHeader title="Companies" desc="Each company keeps its own books, people, numbering and modules" trail={[{ label: 'Companies' }]} actions={<Button onClick={() => setEdit({ ...blank })}><Plus className="size-4" />Add company</Button>} />
      <Load q={q}>{(rows) => <div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">{rows.map((c) => (
        <Card key={c.id} className={cx(c.status !== 'Active' && 'opacity-75')}>
          <div className="flex items-start gap-4"><CompanyBadge c={c} size={52} /><div className="min-w-0 flex-1"><h2 className="text-base font-extrabold">{c.name}</h2><p className="text-[13px] text-muted">{industryLabel(c.industry)}{c.city ? `, ${c.city}` : ''}</p></div><Status value={c.status} /></div>
          <dl className="mt-5 grid grid-cols-4 gap-3 border-y border-line py-3.5 text-center">{[['People', c.employees], ['Users', c.users], ['Branches', c.branches], ['Vouchers', c.vouchers]].map(([l, v]) => <div key={l}><dd className="tnum font-display text-lg font-extrabold text-navy">{num(v)}</dd><dt className="text-xs text-muted">{l}</dt></div>)}</dl>
          <dl className="mt-3.5 space-y-1 text-[13px]">{[['GSTIN', c.gstin], ['PAN', c.pan], ['Code', c.code]].map(([l, v]) => <div key={l} className="flex justify-between gap-4"><dt className="text-muted">{l}</dt><dd className={v ? 'font-semibold text-navy' : 'text-muted'}>{v ?? 'Not entered'}</dd></div>)}</dl>
          <p className="mt-3.5 text-[13px] text-muted">{c.modules.filter((m: string) => (OPTIONAL_MODULES as string[]).includes(m)).map(modLabel).join(', ') || 'Accounts and HR'}</p>
          <div className="mt-5 flex gap-2.5"><Button variant="outline" onClick={() => setEdit({ ...c, gstin: c.gstin ?? '', pan: c.pan ?? '', cin: c.cin ?? '', address: c.address ?? '', city: c.city ?? '', state: c.state ?? '' })}><Pencil className="size-4" />Edit</Button>{c.status === 'Active' && <Button variant="ghost" onClick={() => switchCompany(c.id)}>Open company<ArrowRight className="size-4" /></Button>}</div>
        </Card>))}</div>}</Load>
      {edit && <CompanyForm value={edit} onClose={() => setEdit(null)} />}
    </>
  )
}

/** Shrinks the chosen picture in the browser, so a logo stays a few kilobytes. */
async function readLogo(f: File) {
  const img = await createImageBitmap(f), s = Math.min(1, 160 / Math.max(img.width, img.height)), cv = document.createElement('canvas')
  cv.width = Math.max(1, Math.round(img.width * s)); cv.height = Math.max(1, Math.round(img.height * s)); cv.getContext('2d')!.drawImage(img, 0, 0, cv.width, cv.height)
  return cv.toDataURL('image/png')
}
function CompanyForm({ value, onClose }: { value: any; onClose: () => void }) {
  const [v, setV] = useState(value), [err, setErr] = useState<Record<string, string>>({}), [busy, setBusy] = useState(false), qc = useQueryClient(), { toast, confirm } = useFeedback(), file = useRef<HTMLInputElement>(null), isNew = !value.id
  const set = (k: string, x: unknown) => { setV((o: any) => ({ ...o, [k]: x })); setErr((e) => ({ ...e, [k]: '' })) }
  const save = async (e: FormEvent) => {
    e.preventDefault()
    const found: Record<string, string> = {}
    if (v.name.trim().length < 3) found.name = 'Enter the registered name'
    if (v.short_name.trim().length < 2) found.short_name = 'Enter a short name'
    if (!/^[A-Z0-9]{2,8}$/i.test(v.code.trim())) found.code = 'Use 2 to 8 letters or digits'
    if (v.gstin && !new RegExp(GSTIN.re).test(v.gstin.trim().toUpperCase())) found.gstin = GSTIN.message
    if (v.pan && !new RegExp(PAN.re).test(v.pan.trim().toUpperCase())) found.pan = PAN.message
    if (Object.keys(found).length) { setErr(found); return toast('Check the highlighted fields.', 'bad') }
    if (!isNew && value.status === 'Active' && v.status === 'Inactive' && !(await confirm({ title: `Deactivate ${value.short_name}?`, body: 'Nobody will be able to open this company until it is active again. Its records are kept.', confirm: 'Deactivate', danger: true }))) return
    setBusy(true)
    try {
      const body = Object.fromEntries(Object.keys(blank).map((k) => [k, v[k]]))
      if (isNew) await api.post('/group/companies', body); else await api.patch(`/group/companies/${value.id}`, body)
      await qc.invalidateQueries(); toast(isNew ? `${v.short_name} is ready to use` : 'Company saved'); onClose()
    } catch (x) { setErr((x as ApiError).fields ?? {}); toast((x as Error).message, 'bad') } finally { setBusy(false) }
  }
  const text = (k: string, label: string, x: { req?: boolean; ph?: string; wide?: boolean; upper?: boolean } = {}) => <F key={k} id={k} label={label} err={err[k]} req={x.req} wide={x.wide}><input id={`c-${k}`} className="field" placeholder={x.ph} aria-invalid={!!err[k]} value={v[k]} onChange={(e) => set(k, x.upper ? e.target.value.toUpperCase() : e.target.value)} /></F>
  return (
    <Drawer wide title={isNew ? 'Add company' : `Edit ${value.short_name}`} sub={isNew ? 'It starts with its own chart of accounts, tax rates, financial years and approval levels' : undefined} onClose={onClose} footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button type="submit" form="company-form" loading={busy}>{isNew ? 'Create company' : 'Save company'}</Button></>}>
      <form id="company-form" noValidate onSubmit={save} className="space-y-7 p-6">
        <section className="grid gap-4 sm:grid-cols-2"><h3 className="text-sm font-bold sm:col-span-2">Identity</h3>
          {text('name', 'Registered name', { req: true, wide: true, ph: 'Example Private Limited' })}{text('short_name', 'Short name', { req: true, ph: 'Shown in menus' })}{text('code', 'Company code', { req: true, ph: 'EXM', upper: true })}
          <div className="sm:col-span-2"><span className="mb-1.5 block text-sm font-semibold text-navy">Logo and colour</span><div className="flex flex-wrap items-center gap-3"><CompanyBadge c={{ ...v, short_name: v.short_name || 'New' }} size={48} /><input ref={file} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" aria-label="Logo file" tabIndex={-1} onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; try { set('logo', await readLogo(f)) } catch { toast('This picture could not be read. Use a PNG, JPG or WebP file.', 'bad') } }} /><Button size="sm" variant="outline" onClick={() => file.current?.click()}><Upload className="size-4" />{v.logo ? 'Replace logo' : 'Upload logo'}</Button>{v.logo && <Button size="sm" variant="ghost" onClick={() => set('logo', null)}>Remove</Button>}<span className="flex gap-1.5">{COLORS.map((c) => <button key={c} type="button" aria-label={`Colour ${c}`} aria-pressed={v.color === c} onClick={() => set('color', c)} style={{ background: c }} className="flex size-7 items-center justify-center rounded-md text-white">{v.color === c && <Check className="size-4" />}</button>)}</span></div>{err.logo && <p className="mt-1 text-[13px] text-bad">{err.logo}</p>}</div>
          {!isNew && <F id="status" label="Status"><select id="c-status" className="field" value={v.status} onChange={(e) => set('status', e.target.value)}><option>Active</option><option>Inactive</option></select></F>}
        </section>
        <section className="grid gap-4 sm:grid-cols-2"><h3 className="text-sm font-bold sm:col-span-2">Registrations and address</h3>{text('gstin', 'GSTIN', { upper: true, ph: '24ABCDE1234F1Z5' })}{text('pan', 'PAN', { upper: true, ph: 'ABCDE1234F' })}{text('cin', 'CIN', { wide: true, upper: true })}{text('address', 'Registered address', { wide: true })}{text('city', 'City')}{text('state', 'State')}</section>
        <section><h3 className="text-sm font-bold">Business type and modules</h3><select aria-label="Business type" className="field mt-3 max-w-sm" value={v.industry} onChange={(e) => set('industry', e.target.value)}>{Object.entries(INDUSTRIES).map(([k, i]) => <option key={k} value={k}>{i.label}</option>)}</select>
          <p className="mt-2 text-[13px] text-muted">Accounts and HR are in every company. Records are kept when an extra module is turned off.</p>
          <div className="mt-4 grid gap-2 sm:grid-cols-2">{OPTIONAL_MODULES.map((m) => { const on = v.modules.includes(m); return <label key={m} className={cx('flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2.5 text-sm font-medium transition', on ? 'border-brand bg-brand-soft text-navy' : 'border-line hover:bg-paper')}><input type="checkbox" className="size-4.5 accent-brand" checked={on} onChange={() => set('modules', on ? v.modules.filter((x: string) => x !== m) : [...v.modules, m])} />{navModules.find((n) => n.key === m)?.label ?? m}</label> })}</div>
          <p className="mt-3 text-[13px] text-muted">Always on: {CORE_MODULES.filter((m) => m !== 'dashboard').map(modLabel).join(', ')}.</p></section>
      </form>
    </Drawer>
  )
}
const F = ({ id, label, err, req, wide, children }: { id: string; label: string; err?: string; req?: boolean; wide?: boolean; children: ReactNode }) => <div className={wide ? 'sm:col-span-2' : undefined}><label htmlFor={`c-${id}`} className="mb-1.5 block text-sm font-semibold text-navy">{label}{req && <span className="text-bad"> *</span>}</label>{children}{err && <p role="alert" className="mt-1 text-[13px] text-bad">{err}</p>}</div>
