import { Plus } from 'lucide-react'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { useAuth } from '@/lib/auth'
import { cx } from '@/ui/core'
import { drcr, useLedgers, type LedgerRow } from './lib'

interface Props {
  value: string
  onPick: (l: LedgerRow) => void
  /** Called after Enter has chosen or confirmed a ledger, to move on. */
  onDone?: () => void
  /** Lower comes first; null hides the ledger. */
  rank?: (l: LedgerRow) => number | null
  onCreate?: (resource: 'customers' | 'vendors' | 'accounts', name: string) => void
  label: string; invalid?: boolean; disabled?: boolean; autoFocus?: boolean; field?: boolean; placeholder?: string
}
/** Type a few letters and press Enter, as in Tally's list of ledgers. The balance is shown beside every name. */
export function LedgerPicker({ value, onPick, onDone, rank, onCreate, label, invalid, disabled, autoFocus, field, placeholder = 'Type a ledger name' }: Props) {
  const { data = [], isLoading } = useLedgers(), { canRes } = useAuth(), [open, setOpen] = useState(false), [term, setTerm] = useState(''), [hi, setHi] = useState(0), list = useId(), ul = useRef<HTMLUListElement>(null)
  const cur = data.find((l) => l.key === value)
  const hits = useMemo(() => {
    if (!open) return []
    const t = term.trim().toLowerCase()
    return data.flatMap((l) => { const r = rank ? rank(l) : 0; if (r === null) return []; const name = l.label.toLowerCase(), at = t ? (name.startsWith(t) ? 0 : name.includes(' ' + t) ? 1 : name.includes(t) || l.code?.toLowerCase().includes(t) ? 2 : -1) : 0; return at < 0 ? [] : [{ l, s: (t ? at * 10 : 0) + r }] }).sort((a, b) => a.s - b.s).slice(0, 80).map((x) => x.l)
  }, [data, term, open, rank])
  // Braces matter: some browsers return a promise here, which React would take for a clean-up function.
  useEffect(() => { ul.current?.children[hi]?.scrollIntoView({ block: 'nearest' }) }, [hi])
  const pick = (l: LedgerRow) => { onPick(l); setOpen(false); setTerm('') }
  const create = ([['customers', 'customer'], ['vendors', 'supplier'], ['accounts', 'ledger']] as const).filter(([r]) => onCreate && canRes(r, 'create'))
  return (
    <div className="relative">
      <input role="combobox" aria-label={label} aria-expanded={open} aria-controls={list} aria-autocomplete="list" aria-activedescendant={open && hits[hi] ? `${list}-${hi}` : undefined} aria-invalid={invalid} autoComplete="off" spellCheck={false} autoFocus={autoFocus} disabled={disabled} data-f={field ? '' : undefined}
        className="field font-semibold text-navy placeholder:font-normal" placeholder={isLoading ? 'Loading ledgers' : cur?.label ?? placeholder} value={open ? term : cur?.label ?? ''}
        onFocus={() => { setOpen(true); setHi(0) }} onClick={() => setOpen(true)} onBlur={() => { setOpen(false); setTerm('') }} onChange={(e) => { setTerm(e.target.value); setOpen(true); setHi(0) }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setHi(Math.min(hits.length - 1, hi + 1)) }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setHi(Math.max(0, hi - 1)) }
          else if (e.key === 'Escape' && open) { e.stopPropagation(); setOpen(false); setTerm('') }
          else if (e.key === 'Enter') {
            e.preventDefault(); e.stopPropagation()
            // Enter on an untouched field keeps the ledger that is already there.
            if (open && term && !hits[hi]) return
            if (open && hits[hi] && (term || !cur || hi > 0)) pick(hits[hi]); else setOpen(false)
            if (cur || hits[hi]) onDone?.()
          } else if (e.key === 'Tab' && open && term && hits[hi]) pick(hits[hi])
        }} />
      {open && !disabled && (
        <div className={cx('absolute z-30 mt-1 w-full overflow-hidden sm:min-w-104', field && 'max-sm:-left-[5.25rem] max-sm:w-[calc(100vw-4.1rem)]', 'rounded-lg border border-line bg-white shadow-pop')}>
          <ul ref={ul} id={list} role="listbox" className="max-h-72 overflow-y-auto p-1">
            {hits.map((l, i) => <li key={l.key} id={`${list}-${i}`} role="option" aria-selected={l.key === value} onMouseDown={(e) => { e.preventDefault(); pick(l); onDone?.() }} onMouseEnter={() => setHi(i)} className={cx('flex cursor-pointer items-baseline gap-3 rounded-md px-2.5 py-1.5 text-sm', i === hi && 'bg-amber-soft')}><span className="min-w-0 flex-1 truncate font-medium text-navy">{l.label}<span className="ml-2 font-normal text-muted">{l.grp}</span></span><span className="tnum shrink-0 text-[13px] text-muted">{drcr(l.balance)}</span></li>)}
            {!hits.length && <li className="px-2.5 py-3 text-sm text-muted">{isLoading ? 'Loading' : 'No ledger matches'}</li>}
          </ul>
          {create.length > 0 && <div className="flex flex-wrap gap-1 border-t border-line bg-paper/60 p-1.5">{create.map(([r, name]) => <button key={r} type="button" tabIndex={-1} onMouseDown={(e) => { e.preventDefault(); setOpen(false); onCreate!(r, term.trim()); setTerm('') }} className="flex items-center gap-1 rounded-md px-2 py-1 text-[13px] font-semibold text-info hover:bg-white"><Plus className="size-3.5" />New {name}</button>)}</div>}
        </div>)}
    </div>
  )
}
