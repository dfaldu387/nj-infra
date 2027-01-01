import { useQuery } from '@tanstack/react-query'
import { Check, ChevronsUpDown, ImagePlus, Search, Upload } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { api } from '@/lib/api'
import { Button, Modal, Skeleton, cx, useFeedback } from '@/ui/core'

export interface Option { id: number; label: string; code?: string; unit?: string; standard_rate?: number; gst_pct?: number; project_id?: number }
export const useLookup = (resource?: string, enabled = true) => useQuery({ queryKey: ['lookup', resource], queryFn: () => api.get<Option[]>(`/records/lookup/${resource}`), enabled: !!resource && enabled, staleTime: 30_000 })

/** Searchable single-select for linked records. */
export function RefInput({ resource, value, onChange, id, invalid, placeholder = 'Select', filter, compact, disabled, label }: { resource: string; value: number | null | undefined; onChange: (v: number | null, o?: Option) => void; id?: string; invalid?: boolean; placeholder?: string; filter?: (o: Option) => boolean; compact?: boolean; disabled?: boolean; label?: string }) {
  const { data = [], isLoading } = useLookup(resource), [open, setOpen] = useState(false), [term, setTerm] = useState(''), [hi, setHi] = useState(0), box = useRef<HTMLDivElement>(null), list = useId()
  const all = filter ? data.filter(filter) : data, cur = data.find((o) => o.id === Number(value)), hits = all.filter((o) => (o.label + ' ' + (o.code ?? '')).toLowerCase().includes(term.toLowerCase())).slice(0, 60)
  useEffect(() => { if (!open) return; const d = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }; document.addEventListener('mousedown', d); return () => document.removeEventListener('mousedown', d) }, [open])
  const pick = (o: Option | null) => { onChange(o?.id ?? null, o ?? undefined); setOpen(false); setTerm('') }
  return (
    <div ref={box} className="relative">
      <input id={id} role="combobox" aria-label={label} aria-expanded={open} aria-controls={list} aria-autocomplete="list" aria-invalid={invalid} autoComplete="off" disabled={disabled} className={cx('field pr-8', compact && 'h-9 py-1.5')} placeholder={isLoading ? 'Loading' : cur?.label ?? placeholder} value={open ? term : cur?.label ?? ''} onFocus={() => { setOpen(true); setHi(0) }} onClick={() => setOpen(true)}
        onChange={(e) => { setTerm(e.target.value); setOpen(true); setHi(0) }} onBlur={(e) => { if (!box.current?.contains(e.relatedTarget as Node)) setOpen(false) }}
        onKeyDown={(e) => { if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setHi(Math.min(hits.length - 1, hi + 1)) } else if (e.key === 'ArrowUp') { e.preventDefault(); setHi(Math.max(0, hi - 1)) } else if (e.key === 'Enter' && open) { e.preventDefault(); if (hits[hi]) pick(hits[hi]) } else if (e.key === 'Escape' && open) { e.stopPropagation(); setOpen(false) } else if (e.key === 'Backspace' && !term && cur) pick(null) }} />
      <ChevronsUpDown className="pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 text-faint" />
      {open && <ul id={list} role="listbox" className="absolute z-20 mt-1 max-h-60 w-full min-w-56 overflow-y-auto rounded-lg border border-line bg-white p-1 shadow-lift">{hits.map((o, i) => <li key={o.id} role="option" aria-selected={o.id === cur?.id} onMouseDown={(e) => { e.preventDefault(); pick(o) }} onMouseEnter={() => setHi(i)} className={cx('flex cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-sm', i === hi && 'bg-paper')}><span className="min-w-0 flex-1 truncate">{o.label}</span>{o.id === cur?.id && <Check className="size-4 text-good" />}</li>)}{!hits.length && <li className="px-2.5 py-3 text-sm text-muted">{isLoading ? 'Loading' : 'No match'}</li>}</ul>}
    </div>
  )
}

export function ImageInput({ value, onChange, invalid, id }: { value?: string | null; onChange: (v: string | null) => void; invalid?: boolean; id?: string }) {
  const [open, setOpen] = useState(false)
  return (
    <div className={cx('flex items-center gap-3 rounded-lg border bg-white p-2', invalid ? 'border-bad' : 'border-line')}>
      {value ? <img src={value} alt="" className="h-14 w-20 rounded object-cover" /> : <span className="flex h-14 w-20 items-center justify-center rounded bg-paper text-faint"><ImagePlus className="size-5" /></span>}
      <Button id={id} variant="outline" size="sm" onClick={() => setOpen(true)}>{value ? 'Change' : 'Choose image'}</Button>{value && <Button variant="ghost" size="sm" onClick={() => onChange(null)}>Remove</Button>}
      {open && <ImagePicker onClose={() => setOpen(false)} onPick={(p) => { onChange(p); setOpen(false) }} />}
    </div>
  )
}
export interface MediaItem { id?: number; path: string; alt?: string; stock?: boolean; uploaded_by?: string }
export const useMedia = () => useQuery({ queryKey: ['media'], queryFn: () => api.get<MediaItem[]>('/files/media') })
export function UploadButton({ onDone, accept = 'image/jpeg,image/png,image/webp' }: { onDone: (path: string) => void; accept?: string }) {
  const ref = useRef<HTMLInputElement>(null), [busy, setBusy] = useState(false), { toast } = useFeedback()
  return <><input ref={ref} type="file" accept={accept} className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; setBusy(true); try { const fd = new FormData(); fd.append('file', f); onDone((await api.post<{ path: string }>('/files/media', fd)).path); toast('Image uploaded') } catch (x) { toast((x as Error).message, 'bad') } finally { setBusy(false) } }} /><Button variant="outline" size="sm" loading={busy} onClick={() => ref.current?.click()}><Upload className="size-4" />Upload image</Button></>
}
function ImagePicker({ onPick, onClose }: { onPick: (p: string) => void; onClose: () => void }) {
  const { data, isLoading } = useMedia(), [q, setQ] = useState('')
  return (
    <Modal wide title="Image library" sub="Bundled stock photography and your uploads" onClose={onClose}>
      <div className="mb-4 flex flex-wrap gap-3"><label className="relative flex-1"><Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint" /><input className="field pl-9" placeholder="Search images" aria-label="Search images" value={q} onChange={(e) => setQ(e.target.value)} /></label><UploadButton onDone={onPick} /></div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{isLoading && Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-24" />)}{data?.filter((m) => (m.alt ?? m.path).toLowerCase().includes(q.toLowerCase())).map((m) => <button key={m.path} type="button" onClick={() => onPick(m.path)} className="group overflow-hidden rounded-lg border border-line text-left hover:border-steel"><img src={m.path} alt={m.alt ?? ''} loading="lazy" className="h-24 w-full object-cover transition group-hover:scale-105" /><span className="block truncate px-2 py-1.5 text-xs text-muted">{m.alt ?? 'Image'}</span></button>)}</div>
    </Modal>
  )
}
