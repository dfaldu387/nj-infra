import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, ArrowRight, Eye, EyeOff, MailCheck } from 'lucide-react'
import { useState, type FormEvent, type ReactNode } from 'react'
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router'
import { api } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { forgetCompany } from '@/lib/company'
import { Avatar, Button, SampleTag, cx } from '@/ui/core'
import { Logo } from '@/ui/logo'

function Shell({ children, title }: { children: ReactNode; title: string }) {
  const { group } = useAuth(), name = group?.name ?? 'N J GROUP', lines = (group?.tagline ?? '').split(/(?<=\.)\s+/).filter(Boolean)
  return (
    <div className="grid min-h-dvh bg-white lg:grid-cols-[1.1fr_1fr]">
      <title>{`${title} | ${name} ERP`}</title>
      <div className="relative hidden bg-navy lg:block">
        <div className="sticky top-0 flex h-dvh flex-col justify-between overflow-hidden p-12 text-white xl:p-16">
          <img src="/images/crane-sky.jpg" alt="" className="absolute inset-0 h-full w-full object-cover opacity-35 animate-drift" /><div className="absolute inset-0 bg-gradient-to-tr from-navy via-navy/85 to-navy/30" />
          <div className="relative"><Logo name={name} sub="UNIFIED BUSINESS MANAGEMENT ERP" /></div>
          <div className="relative"><h2 className="font-display text-[clamp(2.6rem,4.3vw,4.4rem)] leading-[1.02] font-extrabold tracking-[-0.035em] text-white">{lines.map((l, i) => <span key={l} className={cx('block', i === lines.length - 1 && 'text-amber')}>{l}</span>)}</h2><p className="mt-7 max-w-md text-base text-white/75">People and accounts for every company in the group. Each company keeps its own books.</p></div>
        </div>
      </div>
      <div className="flex flex-col px-6 py-8 sm:px-12"><div className="flex items-center justify-between"><span className="lg:hidden"><Logo onDark={false} name={name} sub="BUSINESS MANAGEMENT" /></span><a href="/" className="ml-auto flex items-center gap-1.5 text-sm font-medium text-muted hover:text-navy"><ArrowLeft className="size-4" />Website</a></div><div className="m-auto w-full max-w-[460px] py-10">{children}</div></div>
    </div>
  )
}
function PasswordInput({ id, value, onChange, auto, invalid }: { id: string; value: string; onChange: (v: string) => void; auto: string; invalid?: boolean }) {
  const [show, setShow] = useState(false)
  return <span className="relative block"><input id={id} type={show ? 'text' : 'password'} autoComplete={auto} required aria-invalid={invalid} className="field h-11 pr-11" value={value} onChange={(e) => onChange(e.target.value)} /><button type="button" aria-label={show ? 'Hide password' : 'Show password'} onClick={() => setShow(!show)} className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-2 text-faint hover:text-navy">{show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}</button></span>
}
const ErrorLine = ({ children }: { children: ReactNode }) => (children ? <p role="alert" className="rounded-lg bg-bad-soft px-3.5 py-2.5 text-sm font-medium text-bad">{children}</p> : null)

export function Login() {
  const { user, refresh, demo } = useAuth(), loc = useLocation(), nav = useNavigate()
  const [email, setEmail] = useState(''), [password, setPassword] = useState(''), [remember, setRemember] = useState(false), [error, setError] = useState(''), [busy, setBusy] = useState('')
  const roles = useQuery({ queryKey: ['demo-roles'], queryFn: () => api.get<{ id: number; role: string; name: string; company: string | null }[]>('/auth/demo-roles'), enabled: demo })
  const [team, setTeam] = useState(''), teams = [...new Set((roles.data ?? []).map((r) => r.company ?? 'Group'))], shown = (roles.data ?? []).filter((r) => (r.company ?? 'Group') === (team || teams[0]))
  const to = (loc.state as { from?: string } | null)?.from ?? '/erp/business'
  if (user) return <Navigate to={to} replace />
  const enter = async (key: string, fn: () => Promise<unknown>) => { setBusy(key); setError(''); try { await fn(); forgetCompany(); await refresh(); nav(to, { replace: true }) } catch (e) { setError((e as Error).message) } finally { setBusy('') } }
  return (
    <Shell title="Sign in">
      <h1 className="text-3xl font-extrabold tracking-tight">Sign in</h1><p className="mt-2 text-muted">Use your work account. You will see only the companies you have access to.</p>
      <form className="mt-8 space-y-5" onSubmit={(e: FormEvent) => { e.preventDefault(); void enter('form', () => api.post('/auth/login', { email, password, remember })) }}>
        <ErrorLine>{error}</ErrorLine>
        <div><label htmlFor="email" className="mb-1.5 block text-sm font-semibold text-navy">Email</label><input id="email" type="email" autoComplete="username" required className="field h-11" placeholder="you@company.com" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
        <div><div className="mb-1.5 flex justify-between"><label htmlFor="password" className="text-sm font-semibold text-navy">Password</label><Link to="/erp/business/forgot-password" className="text-sm font-semibold text-info hover:underline">Forgot password?</Link></div><PasswordInput id="password" auto="current-password" value={password} onChange={setPassword} /></div>
        <label className="flex items-center gap-2.5 text-sm"><input type="checkbox" className="size-4.5 accent-brand" checked={remember} onChange={(e) => setRemember(e.target.checked)} />Keep me signed in for 30 days</label>
        <Button type="submit" className="h-11 w-full" loading={busy === 'form'}>Sign in<ArrowRight className="size-4" /></Button>
      </form>
      {demo && !!roles.data?.length && <section className="mt-9 border-t border-line pt-6"><div className="flex items-center justify-between"><h2 className="text-sm font-bold">Explore as a role</h2><SampleTag>Demo only</SampleTag></div><p className="mt-1 text-[13px] text-muted">One click, no password. Each role sees only what it is allowed to.</p><div className="mt-4 flex gap-1 overflow-x-auto rounded-lg bg-paper p-1" role="group" aria-label="Company">{teams.map((x) => <button key={x} type="button" aria-pressed={x === (team || teams[0])} onClick={() => setTeam(x)} className={cx('flex-1 rounded-md px-2.5 py-1.5 text-[13px] font-semibold whitespace-nowrap', x === (team || teams[0]) ? 'bg-white text-navy shadow-card' : 'text-muted hover:text-navy')}>{x}</button>)}</div><div className="mt-3 grid grid-cols-2 gap-2">{shown.map((r) => <button key={r.id} type="button" disabled={!!busy} onClick={() => void enter(`u${r.id}`, () => api.post('/auth/demo-login', { user: r.id }))} className="flex items-center gap-2.5 rounded-lg border border-line px-2.5 py-2 text-left transition hover:border-brand hover:bg-brand-soft disabled:opacity-60"><Avatar name={r.name} size={28} /><span className="min-w-0 leading-tight"><span className="block truncate text-[13px] font-semibold text-navy">{busy === `u${r.id}` ? 'Signing in' : r.role}</span><span className="block truncate text-xs text-muted">{r.name}</span></span></button>)}</div></section>}
    </Shell>
  )
}
export function ForgotPassword() {
  const [email, setEmail] = useState(''), [sent, setSent] = useState(false), [error, setError] = useState(''), [busy, setBusy] = useState(false), { demo } = useAuth()
  if (sent) return <Shell title="Check your email"><MailCheck className="size-10 text-good" /><h1 className="mt-4 text-3xl font-extrabold">Check your email</h1><p className="mt-3 text-muted">If {email} belongs to an active account, a reset link valid for one hour has been created.</p>{demo && <p className="mt-4 rounded-lg border border-dashed border-amber bg-amber-soft px-4 py-3 text-sm text-amber-deep">Demonstration: no mail server is connected. The reset link is printed in the server console.</p>}<Button to="/erp/business/login" variant="outline" className="mt-6">Back to sign in</Button></Shell>
  return <Shell title="Forgot password"><h1 className="text-3xl font-extrabold">Reset your password</h1><p className="mt-2 text-muted">Enter your work email and we will send a reset link.</p><form className="mt-8 space-y-5" onSubmit={async (e) => { e.preventDefault(); setBusy(true); setError(''); try { await api.post('/auth/forgot', { email }); setSent(true) } catch (x) { setError((x as Error).message) } finally { setBusy(false) } }}><ErrorLine>{error}</ErrorLine><div><label htmlFor="email" className="mb-1.5 block text-sm font-semibold text-navy">Email</label><input id="email" type="email" required className="field h-11" value={email} onChange={(e) => setEmail(e.target.value)} /></div><Button type="submit" className="h-11 w-full" loading={busy}>Send reset link</Button></form><Link to="/erp/business/login" className="mt-6 inline-block text-sm font-semibold text-info hover:underline">Back to sign in</Link></Shell>
}
export function ResetPassword() {
  const [sp] = useSearchParams(), [a, setA] = useState(''), [b, setB] = useState(''), [error, setError] = useState(''), [done, setDone] = useState(false), [busy, setBusy] = useState(false)
  if (done) return <Shell title="Password changed"><h1 className="text-3xl font-extrabold">Password changed</h1><p className="mt-2 text-muted">You can now sign in with your new password.</p><Button to="/erp/business/login" className="mt-6">Go to sign in</Button></Shell>
  return <Shell title="New password"><h1 className="text-3xl font-extrabold">Choose a new password</h1><p className="mt-2 text-muted">Use at least 10 characters.</p><form className="mt-8 space-y-5" onSubmit={async (e) => { e.preventDefault(); if (a !== b) return setError('The two passwords do not match.'); setBusy(true); setError(''); try { await api.post('/auth/reset', { token: sp.get('token') ?? '', password: a }); setDone(true) } catch (x) { setError((x as Error).message) } finally { setBusy(false) } }}><ErrorLine>{error}</ErrorLine><div><label htmlFor="p1" className="mb-1.5 block text-sm font-semibold text-navy">New password</label><PasswordInput id="p1" auto="new-password" value={a} onChange={setA} /></div><div><label htmlFor="p2" className="mb-1.5 block text-sm font-semibold text-navy">Repeat password</label><PasswordInput id="p2" auto="new-password" value={b} onChange={setB} /></div><Button type="submit" className="h-11 w-full" loading={busy}>Save password</Button></form></Shell>
}
