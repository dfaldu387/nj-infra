import type { NextFunction, Request, Response } from 'express'
import { ZodError } from 'zod'

export class HttpError extends Error {
  constructor(public status: number, message: string, public fields?: Record<string, string>) { super(message) }
}
export const bad = (m: string, fields?: Record<string, string>) => new HttpError(400, m, fields)
export const forbidden = (m = 'You do not have permission to do this.') => new HttpError(403, m)
export const notFound = (m = 'Record not found.') => new HttpError(404, m)

export function errorHandler(err: any, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof HttpError) return void res.status(err.status).json({ error: err.message, fields: err.fields })
  if (err instanceof ZodError) {
    const fields = Object.fromEntries(err.issues.map((i) => [i.path.join('.'), i.message]))
    return void res.status(400).json({ error: 'Some fields need attention.', fields })
  }
  if (err?.code === '42501') return void res.status(409).json({ error: 'Choose a company first. Records are added and changed inside one company.' })
  if (err?.code === '23503' && /is not present/.test(err.detail ?? '')) return void res.status(400).json({ error: 'A selected record does not exist in this company.' })
  if (err?.code === '23503' || err?.code === '23001') return void res.status(409).json({ error: 'This record is used by other records, so it cannot be deleted. Mark it inactive instead.' })
  if (err?.code === '23505') return void res.status(409).json({ error: 'A record with the same unique value already exists.' })
  if (err?.code === '23502') return void res.status(400).json({ error: 'A required value is missing.' })
  if (err?.code === '22003') return void res.status(400).json({ error: 'A number is larger than this field can store.' })
  if (err?.code === 'LIMIT_FILE_SIZE') return void res.status(413).json({ error: 'The file is larger than 25 MB.' })
  if (err?.type === 'entity.parse.failed') return void res.status(400).json({ error: 'The request body is not valid JSON.' })
  console.error(err)
  res.status(500).json({ error: 'Something went wrong on the server. Please try again.' })
}

/** Small fixed-window limiter for login and public forms. Single process only. */
export function rateLimit(max: number, windowMs: number) {
  const hits = new Map<string, { n: number; reset: number }>()
  return (req: Request, _res: Response, next: NextFunction) => {
    const now = Date.now(), key = req.ip ?? 'unknown'
    if (hits.size > 5000) for (const [k, v] of hits) if (v.reset < now) hits.delete(k)
    const h = hits.get(key)
    if (!h || h.reset < now) hits.set(key, { n: 1, reset: now + windowMs })
    else if (++h.n > max) throw new HttpError(429, 'Too many attempts. Please wait a few minutes and try again.')
    next()
  }
}
export const today = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10) }
export const addDays = (iso: string, n: number) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
/** Indian financial year (April to March) containing a date. */
export const fyOf = (iso: string) => { const y = +iso.slice(0, 4), s = +iso.slice(5, 7) >= 4 ? y : y - 1; return { name: `${s}-${String(s + 1).slice(2)}`, from: `${s}-04-01`, to: `${s + 1}-03-31` } }
