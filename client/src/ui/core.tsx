import { AlertTriangle, Check, CheckCircle2, ChevronDown, CircleAlert, Inbox, Info, Loader2, X } from 'lucide-react'
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router'

export const cx = (...c: (string | number | false | null | undefined)[]) => c.filter(Boolean).join(' ')

// ───────────── Buttons
const BTN = {
  primary: 'bg-brand text-white hover:bg-brand-deep shadow-card',
  accent: 'bg-amber text-navy hover:bg-[#ffb057] shadow-card',
  outline: 'border border-line bg-white text-ink hover:border-faint hover:bg-paper',
  ghost: 'text-muted hover:bg-concrete/60 hover:text-navy',
  danger: 'bg-bad text-white hover:bg-[#9d2b2b]',
}
type BtnProps = { variant?: keyof typeof BTN; size?: 'sm' | 'md' | 'icon'; loading?: boolean; to?: string } & ButtonHTMLAttributes<HTMLButtonElement>
const btnClass = (variant: keyof typeof BTN, size: string, className?: string) => cx('inline-flex items-center justify-center gap-2 rounded-lg font-semibold whitespace-nowrap transition active:translate-y-px disabled:opacity-50 disabled:active:translate-y-0', size === 'icon' ? 'size-9 shrink-0' : size === 'sm' ? 'h-8 px-3 text-[13px]' : 'h-10 px-4 text-sm', BTN[variant], className)
export function Button({ variant = 'primary', size = 'md', loading, to, className, children, type = 'button', disabled, ...p }: BtnProps) {
  if (to) return <Link to={to} className={btnClass(variant, size, className)} aria-label={p['aria-label']}>{children}</Link>
  return <button type={type} className={btnClass(variant, size, className)} disabled={disabled || loading} {...p}>{loading && <Loader2 className="size-4 animate-spin" />}{children}</button>
}

// ───────────── Status
type Tone = 'good' | 'warn' | 'bad' | 'info' | 'neutral'
const GOOD = /^(Active|Approved|Completed|Paid|Passed|Pass|Done|Won|Awarded|Received|Accepted|Achieved|Closed|Valid|Adequate|Filed|Certified|Verified|Complied|Resolved|Fulfilled|Cleared|Released|Published|Available|Present|Posted|Current|Inspected|Joined|Credited|Delivered|Processed|Sent|Converted|Selected|Deployed|In Use)$/
const WARN = /^(Pending|Pending Approval|On Hold|Under Review|Negotiation|Partially Paid|Partially Received|Low|Expiring|Review|Awaited|Scheduled|Investigating|Under Correction|Actions Pending|Passed with Remarks|Notice Period|On Leave|Half Day|Under Maintenance|Under Repair|In Workshop|Mobilising|Submitted|Ready to Submit|Arranged|In Transit|Checked|Partially Released|Shortlisted|Medium|Major|Queued \(demo\))$/
const BAD = /^(Delayed|Overdue|Rejected|Failed|Fail|Lost|Blocked|Breakdown|Blacklisted|Expired|Reorder|Critical|High|Cancelled|Missed|Suspended|Terminated|Absent|Declined|Unpaid|Open|Reported)$/
export const toneOf = (s: string, good?: RegExp): Tone => (good?.test(s) || GOOD.test(s) ? 'good' : WARN.test(s) ? 'warn' : BAD.test(s) ? 'bad' : /^(New|In Progress|Planning|Planned|Invited|Issued|Contacted|Qualified|Proposal|Upcoming|To Do|Ordered|Running|Under Preparation|Interview|Screening)$/.test(s) ? 'info' : 'neutral')
const TONE: Record<Tone, string> = { good: 'bg-good-soft text-good', warn: 'bg-warn-soft text-warn', bad: 'bg-bad-soft text-bad', info: 'bg-info-soft text-info', neutral: 'bg-concrete/70 text-muted' }
const DOT: Record<Tone, string> = { good: 'bg-good', warn: 'bg-amber', bad: 'bg-bad', info: 'bg-info', neutral: 'bg-faint' }
export function Status({ value, tone, className }: { value?: string | null; tone?: Tone; className?: string }) {
  if (!value) return <span className="text-faint">–</span>
  const t = tone ?? toneOf(value)
  return <span className={cx('inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap', TONE[t], className)}><span className={cx('size-1.5 rounded-full', DOT[t])} />{value}</span>
}
export const Pill = ({ children, tone = 'neutral', className }: { children: ReactNode; tone?: Tone; className?: string }) => <span className={cx('inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-semibold', TONE[tone], className)}>{children}</span>
export const SampleTag = ({ children = 'Sample data', className }: { children?: ReactNode; className?: string }) => <span className={cx('inline-flex items-center rounded-md border border-dashed border-amber/70 bg-amber-soft px-2 py-0.5 text-xs font-semibold text-amber-deep', className)}>{children}</span>

// ───────────── Surfaces
export function Card({ title, sub, action, children, className, pad = true }: { title?: ReactNode; sub?: ReactNode; action?: ReactNode; children?: ReactNode; className?: string; pad?: boolean }) {
  return (
    <section className={cx('flex min-w-0 flex-col rounded-xl border border-line bg-white shadow-card', className)}>
      {title && <header className="flex flex-wrap items-start justify-between gap-3 px-5 pt-4.5 pb-3"><div className="min-w-0"><h2 className="text-[15px] font-bold">{title}</h2>{sub && <p className="mt-0.5 text-[13px] text-muted">{sub}</p>}</div>{action}</header>}
      <div className={cx('min-w-0 flex-1', pad && (title ? 'px-5 pb-5' : 'p-5'))}>{children}</div>
    </section>
  )
}
export const MoreLink = ({ to, children = 'View all' }: { to: string; children?: ReactNode }) => <Link to={to} className="shrink-0 rounded text-[13px] font-semibold text-info hover:underline">{children}</Link>

export function Progress({ value, plan, tone = 'navy', className }: { value: number; plan?: number; tone?: 'navy' | 'good' | 'bad' | 'amber'; className?: string }) {
  const v = Math.max(0, Math.min(100, value))
  return (
    <div className={cx('relative h-2 rounded-full bg-concrete', className)} role="progressbar" aria-valuenow={Math.round(v)} aria-valuemin={0} aria-valuemax={100}>
      <div className={cx('h-full rounded-full transition-[width] duration-700', { navy: 'bg-steel', good: 'bg-good', bad: 'bg-bad', amber: 'bg-amber' }[tone])} style={{ width: `${v}%` }} />
      {plan !== undefined && plan > 0 && <span className="absolute -top-1 h-4 w-0.5 rounded bg-amber" style={{ left: `calc(${Math.min(100, plan)}% - 1px)` }} title={`Planned ${plan}%`} />}
    </div>
  )
}
const HUES = ['bg-steel', 'bg-[#2f6db5]', 'bg-[#0f7a6b]', 'bg-[#7248b3]', 'bg-[#a85b08]', 'bg-[#a83a5b]']
export function Avatar({ name, size = 36 }: { name: string; size?: number }) {
  const h = [...name].reduce((a, c) => a + c.charCodeAt(0), 0) % HUES.length
  return <span className={cx('inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white', HUES[h])} style={{ width: size, height: size, fontSize: size * 0.36 }} aria-hidden>{name.split(' ').map((x) => x[0]).slice(0, 2).join('')}</span>
}

// ───────────── States
export const Skeleton = ({ className }: { className?: string }) => <div className={cx('animate-pulse rounded-lg bg-concrete/80', className)} />
export function Empty({ title = 'Nothing here yet', children, action, icon }: { title?: string; children?: ReactNode; action?: ReactNode; icon?: ReactNode }) {
  return <div className="flex flex-col items-center px-6 py-14 text-center"><span className="mb-4 flex size-12 items-center justify-center rounded-xl bg-paper text-faint">{icon ?? <Inbox className="size-6" />}</span><p className="font-display text-base font-bold text-navy">{title}</p>{children && <p className="mt-1 max-w-sm text-sm text-muted">{children}</p>}{action && <div className="mt-5">{action}</div>}</div>
}
export function ErrorState({ error, retry }: { error: unknown; retry?: () => void }) {
  return <div className="flex flex-col items-center px-6 py-14 text-center" role="alert"><CircleAlert className="mb-3 size-8 text-bad" /><p className="font-display font-bold text-navy">This could not be loaded</p><p className="mt-1 max-w-sm text-sm text-muted">{(error as Error)?.message}</p>{retry && <Button variant="outline" size="sm" className="mt-4" onClick={retry}>Try again</Button>}</div>
}
/** Loading, error and content for one query. */
export function Load<T>({ q, children, skeleton }: { q: { data?: T; error: unknown; isLoading: boolean; refetch: () => unknown }; children: (d: T) => ReactNode; skeleton?: ReactNode }) {
  if (q.data !== undefined) return <>{children(q.data)}</>
  if (q.error) return <ErrorState error={q.error} retry={() => q.refetch()} />
  return <>{skeleton ?? <div className="grid gap-4 md:grid-cols-3"><Skeleton className="h-28" /><Skeleton className="h-28" /><Skeleton className="h-28" /><Skeleton className="h-72 md:col-span-3" /></div>}</>
}

// ───────────── Overlays
function useOverlay(onClose: () => void) {
  const ref = useRef<HTMLDivElement>(null), close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null, el = ref.current!
    const focusables = () => [...el.querySelectorAll<HTMLElement>('a[href],button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex="0"]')].filter((x) => x.offsetParent)
    ;(el.querySelector<HTMLElement>('[autofocus],[data-autofocus]') ?? el).focus()
    const key = (e: KeyboardEvent) => {
      const open = document.querySelectorAll('[data-overlay]')
      if (open[open.length - 1] !== el) return
      if (e.key === 'Escape') { e.stopPropagation(); close.current() }
      if (e.key === 'Tab') { const f = focusables(); if (!f.length) return; const a = document.activeElement; if (e.shiftKey && (a === f[0] || a === el)) { e.preventDefault(); f[f.length - 1].focus() } else if (!e.shiftKey && a === f[f.length - 1]) { e.preventDefault(); f[0].focus() } }
    }
    document.addEventListener('keydown', key); document.body.style.overflow = 'hidden'
    return () => { document.removeEventListener('keydown', key); if (document.querySelectorAll('[data-overlay]').length <= 1) document.body.style.overflow = ''; before?.focus?.() }
  }, [])
  return ref
}
interface OverlayProps { title: ReactNode; sub?: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean; actions?: ReactNode }
export function Modal({ title, sub, onClose, children, footer, wide }: OverlayProps) {
  const ref = useOverlay(onClose), id = useId()
  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-navy-deep/55 p-0 animate-fade sm:items-center sm:p-6" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} data-overlay tabIndex={-1} role="dialog" aria-modal aria-labelledby={id} className={cx('flex max-h-[92dvh] w-full flex-col rounded-t-2xl bg-white shadow-pop outline-none animate-rise sm:rounded-2xl', wide ? 'max-w-4xl' : 'max-w-lg')}>
        <header className="flex items-start justify-between gap-4 border-b border-line px-6 py-4"><div><h2 id={id} className="text-lg font-bold">{title}</h2>{sub && <p className="mt-0.5 text-sm text-muted">{sub}</p>}</div><Button variant="ghost" size="icon" onClick={onClose} aria-label="Close"><X className="size-5" /></Button></header>
        <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>
        {footer && <footer className="flex flex-wrap justify-end gap-2.5 border-t border-line px-6 py-4">{footer}</footer>}
      </div>
    </div>, document.body)
}
export function Drawer({ title, sub, onClose, children, footer, wide, actions }: OverlayProps) {
  const ref = useOverlay(onClose), id = useId()
  return createPortal(
    <div className="fixed inset-0 z-[60] flex justify-end bg-navy-deep/45 animate-fade" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} data-overlay tabIndex={-1} role="dialog" aria-modal aria-labelledby={id} className={cx('flex h-full w-full flex-col bg-white shadow-pop outline-none animate-slide', wide ? 'max-w-[980px]' : 'max-w-[680px]')}>
        <header className="flex items-start justify-between gap-4 border-b border-line px-6 py-4"><div className="min-w-0"><h2 id={id} className="text-lg leading-snug font-bold">{title}</h2>{sub && <div className="mt-1 text-sm text-muted">{sub}</div>}</div><div className="flex items-center gap-1.5">{actions}<Button variant="ghost" size="icon" onClick={onClose} aria-label="Close"><X className="size-5" /></Button></div></header>
        <div className="flex-1 overflow-y-auto">{children}</div>
        {footer && <footer className="flex flex-wrap justify-end gap-2.5 border-t border-line bg-white px-6 py-4">{footer}</footer>}
      </div>
    </div>, document.body)
}

/** Dropdown anchored to its trigger, rendered in a portal so tables never clip it. */
export function Menu({ trigger, children, align = 'end', width = 220, label }: { trigger: (p: { open: boolean }) => ReactNode; children: (close: () => void) => ReactNode; align?: 'start' | 'end'; width?: number; label: string }) {
  const [pos, setPos] = useState<{ top: number; left: number; up: boolean } | null>(null), btn = useRef<HTMLButtonElement>(null), pop = useRef<HTMLDivElement>(null)
  const close = useCallback(() => setPos(null), [])
  const toggle = () => {
    if (pos) return close()
    const r = btn.current!.getBoundingClientRect(), up = r.bottom + 300 > innerHeight && r.top > 320
    setPos({ top: up ? r.top - 6 : r.bottom + 6, left: Math.max(8, Math.min(innerWidth - width - 8, align === 'end' ? r.right - width : r.left)), up })
  }
  useEffect(() => {
    if (!pos) return
    pop.current?.querySelector<HTMLElement>('input,button,a')?.focus()
    const down = (e: MouseEvent) => { if (!pop.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node)) close() }
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); close(); btn.current?.focus() }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { const xs = [...pop.current!.querySelectorAll<HTMLElement>('button,a')], i = xs.indexOf(document.activeElement as HTMLElement); e.preventDefault(); xs[(i + (e.key === 'ArrowDown' ? 1 : -1) + xs.length) % xs.length]?.focus() }
    }
    const scroll = (e: Event) => { if (!pop.current?.contains(e.target as Node)) close() }
    document.addEventListener('mousedown', down); document.addEventListener('keydown', key, true); window.addEventListener('scroll', scroll, true); window.addEventListener('resize', close)
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key, true); window.removeEventListener('scroll', scroll, true); window.removeEventListener('resize', close) }
  }, [pos, close])
  return (
    <>
      <button ref={btn} type="button" onClick={toggle} aria-haspopup="menu" aria-expanded={!!pos} aria-label={label} className="rounded-lg">{trigger({ open: !!pos })}</button>
      {pos && createPortal(<div ref={pop} className={cx('fixed z-[80] max-h-[420px] overflow-y-auto rounded-xl border border-line bg-white p-1.5 shadow-pop animate-fade', pos.up && '-translate-y-full')} style={{ top: pos.top, left: pos.left, width }}>{children(close)}</div>, document.body)}
    </>
  )
}
export function MenuItem({ icon, children, onClick, to, danger, active }: { icon?: ReactNode; children: ReactNode; onClick?: () => void; to?: string; danger?: boolean; active?: boolean }) {
  const c = cx('flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium transition [&_svg]:size-4 [&_svg]:shrink-0', danger ? 'text-bad hover:bg-bad-soft' : 'text-ink hover:bg-paper', active && 'bg-paper text-navy')
  const body = <>{icon}<span className="min-w-0 flex-1 truncate">{children}</span>{active && <Check className="text-good" />}</>
  return to ? <Link to={to} className={c} onClick={onClick}>{body}</Link> : <button type="button" className={c} onClick={onClick}>{body}</button>
}

// ───────────── Tabs
export function Tabs<T extends string>({ tabs, value, onChange, className }: { tabs: { key: T; label: ReactNode; count?: number }[]; value: T; onChange: (k: T) => void; className?: string }) {
  return (
    <div role="tablist" className={cx('flex gap-1 overflow-x-auto border-b border-line', className)}>
      {tabs.map((t) => <button key={t.key} role="tab" type="button" aria-selected={value === t.key} onClick={() => onChange(t.key)} className={cx('relative flex items-center gap-2 px-3.5 py-3 text-sm font-semibold whitespace-nowrap transition', value === t.key ? 'text-navy after:absolute after:inset-x-2 after:bottom-0 after:h-0.5 after:rounded after:bg-amber' : 'text-muted hover:text-navy')}>{t.label}{t.count !== undefined && <span className={cx('tnum rounded-full px-2 py-0.5 text-xs', value === t.key ? 'bg-navy text-white' : 'bg-concrete text-muted')}>{t.count}</span>}</button>)}
    </div>
  )
}
export function Segmented<T extends string>({ options, value, onChange, label }: { options: { key: T; label: ReactNode }[]; value: T; onChange: (k: T) => void; label: string }) {
  return <div role="group" aria-label={label} className="inline-flex max-w-full overflow-x-auto rounded-lg border border-line bg-white p-0.5">{options.map((o) => <button key={o.key} type="button" aria-pressed={value === o.key} onClick={() => onChange(o.key)} className={cx('flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[13px] font-semibold whitespace-nowrap transition', value === o.key ? 'bg-navy text-white' : 'text-muted hover:text-navy')}>{o.label}</button>)}</div>
}
export function Select({ value, onChange, children, label, className }: { value: string | number; onChange: (v: string) => void; children: ReactNode; label: string; className?: string }) {
  return <span className={cx('relative inline-block', className)}><select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className="field h-10 appearance-none truncate pr-9 font-medium">{children}</select><ChevronDown className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-faint" /></span>
}

// ───────────── Toasts and confirmation
type ToastTone = 'good' | 'bad' | 'info'
interface ConfirmOpts { title: string; body?: ReactNode; confirm?: string; danger?: boolean }
const Feedback = createContext<{ toast: (m: string, tone?: ToastTone) => void; confirm: (o: ConfirmOpts) => Promise<boolean> }>(null!)
export const useFeedback = () => useContext(Feedback)
export function FeedbackProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<{ id: number; m: string; tone: ToastTone }[]>([]), [ask, setAsk] = useState<(ConfirmOpts & { done: (v: boolean) => void }) | null>(null), n = useRef(0)
  const toast = useCallback((m: string, tone: ToastTone = 'good') => { const id = ++n.current; setToasts((t) => [...t.slice(-3), { id, m, tone }]); setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), tone === 'bad' ? 7000 : 4200) }, [])
  const confirm = useCallback((o: ConfirmOpts) => new Promise<boolean>((done) => setAsk({ ...o, done })), [])
  const end = (v: boolean) => { ask?.done(v); setAsk(null) }
  return (
    <Feedback.Provider value={{ toast, confirm }}>
      {children}
      {ask && <Modal title={ask.title} onClose={() => end(false)} footer={<><Button variant="outline" onClick={() => end(false)}>Cancel</Button><Button variant={ask.danger ? 'danger' : 'primary'} onClick={() => end(true)} data-autofocus>{ask.confirm ?? 'Confirm'}</Button></>}><div className="flex gap-3.5 text-sm text-ink">{ask.danger && <AlertTriangle className="mt-0.5 size-5 shrink-0 text-bad" />}<div>{ask.body}</div></div></Modal>}
      {createPortal(<div aria-live="polite" className="no-print pointer-events-none fixed inset-x-4 bottom-5 z-[90] flex flex-col items-center gap-2 sm:inset-x-auto sm:right-6 sm:items-end">{toasts.map((t) => <div key={t.id} className="pointer-events-auto flex max-w-sm items-start gap-3 rounded-xl bg-navy px-4 py-3 text-sm font-medium text-white shadow-pop animate-rise">{t.tone === 'good' ? <CheckCircle2 className="size-5 shrink-0 text-[#5fd3a0]" /> : t.tone === 'bad' ? <CircleAlert className="size-5 shrink-0 text-[#ff9b94]" /> : <Info className="size-5 shrink-0 text-amber" />}<span className="pt-px">{t.m}</span></div>)}</div>, document.body)}
    </Feedback.Provider>
  )
}
