import { Component, type ReactNode } from 'react'

// After an update, a tab that was already open asks for files that no longer exist. One reload picks up the new version.
const KEY = 'nj-reloaded-at'
let reloading = false
window.addEventListener('vite:preloadError', () => {
  if (Date.now() - Number(sessionStorage.getItem(KEY) ?? 0) < 20_000) return
  sessionStorage.setItem(KEY, String(Date.now()))
  reloading = true
  location.reload()
})

/** Last line of defence: a failed screen offers a reload and never a blank page. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }
  static getDerivedStateFromError(error: Error) { return { error } }
  componentDidCatch(error: Error) { console.error(error) }
  render() {
    if (!this.state.error) return this.props.children
    if (reloading) return <p role="status" className="flex min-h-dvh items-center justify-center text-muted">Loading the latest version</p>
    return <div className="flex min-h-dvh flex-col items-center justify-center gap-4 p-6 text-center"><h1 className="text-2xl font-extrabold">This screen stopped working</h1><p className="text-muted">Reload the page to continue. Saved records are not affected.</p><button type="button" className="rounded-lg bg-navy px-5 py-2.5 font-semibold text-white" onClick={() => location.reload()}>Reload</button><p className="max-w-xl text-[13px] break-words text-muted">Details for support: {this.state.error.message}</p></div>
  }
}
