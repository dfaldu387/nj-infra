import { useState } from 'react'
import { cx } from '@/ui/core'

const show = (p: number | null) => (p === null ? '' : (p / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }))
/** Money field. The value is whole paise; text is parsed digit by digit, never through a fraction. */
export function AmountInput({ value, onChange, label, invalid, disabled, field, auto, className }: { value: number | null; onChange: (p: number | null) => void; label: string; invalid?: boolean; disabled?: boolean; field?: boolean; auto?: boolean; className?: string }) {
  const [text, setText] = useState<string | null>(null)
  return <input inputMode="decimal" autoComplete="off" aria-label={label} aria-invalid={invalid} disabled={disabled} data-f={field ? '' : undefined} className={cx('field tnum text-right font-semibold', auto && 'text-brand', className)} value={text ?? show(value)}
    onFocus={(e) => { const el = e.currentTarget; setText(value === null ? '' : show(value).replaceAll(',', '').replace(/\.00$/, '')); requestAnimationFrame(() => el.select()) }} onBlur={() => setText(null)}
    onChange={(e) => {
      const t = e.target.value.replace(/[,\s₹]/g, ''), m = /^(\d{0,13})(?:\.(\d{0,2}))?$/.exec(t)
      if (!m) return
      setText(t); onChange(t === '' || t === '.' ? null : Number(m[1] || 0) * 100 + Number((m[2] ?? '').padEnd(2, '0')))
    }} />
}
