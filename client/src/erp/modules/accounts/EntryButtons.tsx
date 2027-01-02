import { VOUCHER_KEYS, VOUCHER_TYPES, type VoucherType } from '@shared'
import { cx } from '@/ui/core'

/** The voucher types with their keys. */
export function EntryButtons({ value, onPick, disabled, large }: { value?: VoucherType; onPick: (t: VoucherType) => void; disabled?: boolean; large?: boolean }) {
  return (
    <div role="group" aria-label="Voucher type" className={cx('no-print grid grid-cols-3 gap-2', large ? 'sm:grid-cols-6' : 'sm:flex sm:flex-wrap')}>
      {VOUCHER_TYPES.map((t) => {
        const on = t === value
        return (
          <button key={t} type="button" aria-pressed={on} aria-keyshortcuts={VOUCHER_KEYS[t]} disabled={disabled} onClick={() => onPick(t)}
            className={cx('flex items-center justify-between gap-2.5 rounded-lg border px-3 font-semibold transition disabled:opacity-60', large ? 'h-14 text-[15px]' : 'h-10 text-sm', on ? 'border-navy bg-navy text-white' : 'border-line bg-white text-navy hover:border-brand hover:bg-brand-soft')}>
            {t}<kbd className={cx('rounded px-1.5 py-0.5 font-sans text-xs max-sm:hidden', on ? 'bg-white/15 text-white' : 'bg-paper text-muted')}>{VOUCHER_KEYS[t]}</kbd>
          </button>
        )
      })}
    </div>
  )
}
