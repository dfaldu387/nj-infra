import { zodResolver } from '@hookform/resolvers/zod'
import { computeRecord, fieldOf, objectSchema, writableFields, type Field, type Resource } from '@shared'
import { useQueryClient } from '@tanstack/react-query'
import { useMemo, useState, type ReactNode } from 'react'
import { Controller, useForm, type Control, type FieldErrors, type UseFormRegister } from 'react-hook-form'
import { ApiError, api } from '@/lib/api'
import { useAuth, useProject } from '@/lib/auth'
import { display, isoToday } from '@/lib/format'
import { Button, Drawer, cx, useFeedback } from '@/ui/core'
import { LinesEditor, blankLine } from './LineItems'
import { ImageInput, RefInput } from './inputs'

type Row = Record<string, any>

/** One labelled control. Shared by record forms and settings forms. */
export function FieldInput({ f, register, control, errors, idPrefix = 'f' }: { f: Field; register: UseFormRegister<any>; control: Control<any>; errors: FieldErrors; idPrefix?: string }) {
  const id = `${idPrefix}-${f.key}`, err = errors[f.key]?.message as string | undefined, help = err ?? f.help
  const common = { id, 'aria-invalid': !!err, 'aria-describedby': help ? `${id}-h` : undefined, placeholder: f.placeholder }
  let input: ReactNode
  if (f.type === 'bool') return <div className="flex items-start gap-3 rounded-lg border border-line px-3.5 py-3"><input type="checkbox" id={id} className="mt-0.5 size-4.5 accent-[#10243A]" {...register(f.key)} /><label htmlFor={id} className="text-sm font-medium">{f.label}{f.help && <span className="mt-0.5 block text-[13px] font-normal text-muted">{f.help}</span>}</label></div>
  if (f.type === 'ref') input = <Controller name={f.key} control={control} render={({ field }) => <RefInput id={id} resource={f.ref!} value={field.value} onChange={(v) => field.onChange(v)} invalid={!!err} placeholder={`Select ${f.label.toLowerCase()}`} />} />
  else if (f.type === 'image') input = <Controller name={f.key} control={control} render={({ field }) => <ImageInput id={id} value={field.value} onChange={field.onChange} invalid={!!err} />} />
  else if (f.options) input = <select {...common} className="field" {...register(f.key)}>{!f.required && <option value="">None</option>}{f.required && f.default === undefined && <option value="">Select</option>}{f.options.map((o) => <option key={o}>{o}</option>)}</select>
  else if (f.type === 'textarea') input = <textarea rows={f.key === 'body' || f.key === 'gallery' ? 7 : 3} {...common} className="field" {...register(f.key)} />
  else if (f.type === 'money') input = <span className="relative block"><span className="absolute top-1/2 left-3 -translate-y-1/2 text-sm text-muted">₹</span><input type="number" step="any" {...common} className="field tnum pl-7" {...register(f.key)} /></span>
  else input = <input type={{ number: 'number', percent: 'number', date: 'date', email: 'email', phone: 'tel', password: 'password' }[f.type as string] ?? 'text'} step="any" autoComplete={f.type === 'password' ? 'new-password' : 'off'} {...common} className={cx('field', ['number', 'percent'].includes(f.type) && 'tnum')} {...register(f.key)} />
  return <div className={cx((f.type === 'textarea' || f.type === 'image') && 'sm:col-span-2')}><label htmlFor={id} className="mb-1.5 block text-sm font-semibold text-navy">{f.label}{f.required && <span className="text-bad" aria-hidden> *</span>}{f.type === 'percent' && !/%/.test(f.label) && <span className="font-normal text-muted"> (%)</span>}</label>{input}{help && <p id={`${id}-h`} className={cx('mt-1 text-[13px]', err ? 'text-bad' : 'text-muted')}>{help}</p>}</div>
}

const draftKey = (res: Resource) => `nj-draft-${res.key}`
const readDraft = (res: Resource): Row | null => { try { return JSON.parse(localStorage.getItem(draftKey(res)) ?? 'null') } catch { return null } }

export function RecordForm({ res, row, lines: initialLines, preset, onClose, onSaved }: { res: Resource; row?: Row; lines?: Row[]; preset?: Row; onClose: () => void; onSaved: (id: number) => void }) {
  const qc = useQueryClient(), { toast, confirm } = useFeedback(), { user } = useAuth(), { project } = useProject()
  const fields = useMemo(() => writableFields(res.fields).filter((f) => !f.sensitive || f.sensitive.some((m) => user?.permissions[m])), [res, user])
  const schema = useMemo(() => objectSchema(fields), [fields])
  const draft = useMemo(() => (row ? null : readDraft(res)), [res, row])
  const base = useMemo(() => Object.fromEntries(fields.map((f) => [f.key, row ? row[f.key] ?? (f.type === 'ref' ? null : '') : preset?.[f.key] ?? (f.key === 'project_id' && project ? project : undefined) ?? f.default ?? (f.type === 'ref' ? null : f.type === 'date' && f.required && f.key === res.dateField ? isoToday() : '')])), [fields, row, preset, project, res.dateField])
  const { register, control, handleSubmit, formState: { errors, isSubmitting, isDirty }, setError, watch, reset, getValues } = useForm<any>({ resolver: zodResolver(schema as any), defaultValues: { ...base, ...draft?.values } })
  const [lines, setLines] = useState<Row[]>(initialLines?.length ? initialLines : draft?.lines ?? (res.lines ? [blankLine(res.lines)] : [])), [touched, setTouched] = useState(false), [restored, setRestored] = useState(!!draft), [lineErr, setLineErr] = useState<Record<string, string>>({})
  const derived = computeRecord(res.key, watch()), shown = Object.entries(derived).filter(([k]) => !res.lines || !['net_payable', 'selling_value'].includes(k))
  const groups = [...new Set(fields.map((f) => f.group ?? ''))]
  // Approval states are reached by submitting, so the form offers only the states a person may pick.
  const optionsFor = (f: Field): Field => { const a = res.approval; if (!a || f.type !== 'status') return f; const i = f.options!.indexOf(a.pending), approved = row && f.options!.indexOf(row.status) >= f.options!.indexOf(a.approved) && row.status !== a.rejected; return { ...f, options: f.options!.filter((o, k) => o === row?.status || (approved ? k > f.options!.indexOf(a.approved) && o !== a.rejected : k < i)) } }

  const save = handleSubmit(async (values: Row) => {
    const body: Row = { ...values }
    if (res.lines) {
      const clean = lines.filter((l) => res.lines!.fields.some((f) => !f.readOnly && f.default === undefined && l[f.key])), probs: Record<string, string> = {}
      const ls = objectSchema(res.lines.fields)
      clean.forEach((l, i) => { const r = ls.safeParse(l); if (!r.success) for (const e of r.error.issues) probs[`${i}.${String(e.path[0])}`] = e.message })
      setLineErr(probs); setLines(clean.length ? clean : [blankLine(res.lines)])
      if (Object.keys(probs).length) return toast('Some line items need attention.', 'bad')
      body.lines = clean
    }
    try {
      const id = row ? (await api.patch(`/records/r/${res.key}/${row.id}`, body), row.id) : (await api.post<{ id: number }>(`/records/r/${res.key}`, body)).id
      localStorage.removeItem(draftKey(res)); await qc.invalidateQueries(); toast(row ? `${res.singular} updated` : `${res.singular} created`); onSaved(id)
    } catch (e) {
      const x = e as ApiError; let placed = false
      for (const [k, m] of Object.entries(x.fields ?? {})) if (fieldOf(res, k)) { setError(k, { message: m }, { shouldFocus: !placed }); placed = true }
      toast(x.message, 'bad')
    }
  }, () => toast('Check the highlighted fields.', 'bad'))
  const leave = async () => { if ((isDirty || touched) && !(await confirm({ title: 'Discard changes?', body: 'What you entered has not been saved.', confirm: 'Discard', danger: true }))) return; onClose() }
  const saveDraft = () => { localStorage.setItem(draftKey(res), JSON.stringify({ values: { ...getValues(), password: undefined }, lines })); toast('Draft kept on this device'); onClose() }
  return (
    <Drawer wide={!!res.lines} title={row ? `Edit ${res.singular.toLowerCase()}` : `New ${res.singular.toLowerCase()}`} sub={row?.code ?? 'Fields marked * are required'} onClose={leave}
      footer={<>{!row && <Button variant="ghost" className="mr-auto" onClick={saveDraft}>Keep as draft</Button>}<Button variant="outline" onClick={leave}>Cancel</Button><Button loading={isSubmitting} onClick={save}>{row ? 'Save changes' : `Create ${res.singular.toLowerCase()}`}</Button></>}>
      <form onSubmit={save} noValidate className="space-y-7 px-6 py-6">
        {restored && <p className="flex items-center justify-between gap-3 rounded-lg bg-info-soft px-4 py-2.5 text-sm text-info">Your saved draft was restored.<button type="button" className="font-semibold underline" onClick={() => { localStorage.removeItem(draftKey(res)); reset(base); setLines(res.lines ? [blankLine(res.lines)] : []); setRestored(false) }}>Start fresh</button></p>}
        {groups.map((g) => <fieldset key={g}>{g && <legend className="mb-3.5 w-full border-b border-line pb-2 font-display text-sm font-bold text-navy">{g}</legend>}<div className="grid gap-x-5 gap-y-4.5 sm:grid-cols-2">{fields.filter((f) => (f.group ?? '') === g).map((f) => <FieldInput key={f.key} f={optionsFor(f)} {...{ register, control, errors }} />)}</div></fieldset>)}
        {shown.length > 0 && !res.lines && <dl className="flex flex-wrap gap-x-10 gap-y-2 rounded-lg bg-paper px-4 py-3">{shown.map(([k, v]) => { const f = fieldOf(res, k)!; return <div key={k}><dt className="text-[13px] text-muted">{f.label}</dt><dd className="tnum font-display text-lg font-bold text-navy">{display(f, { [k]: v })}</dd></div> })}</dl>}
        {res.lines && <LinesEditor cfg={res.lines} title={res.key === 'checklists' ? 'Check points' : 'Line items'} lines={lines} errors={lineErr} onChange={(l) => { setLines(l); setTouched(true) }} />}
        <button type="submit" className="hidden" aria-hidden tabIndex={-1} />
      </form>
    </Drawer>
  )
}
