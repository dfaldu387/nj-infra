import { request as httpRequest } from 'node:http'
import { request as httpsRequest } from 'node:https'
import type { RequestHandler } from 'express'

/** Where the group ERP lives. Its screens and its API are both under this path, so another app can share the port. */
export const BASE = '/erp/business'
export const isOurs = (path: string) => path === BASE || path.startsWith(BASE + '/')

/** Passes every other address to the original N J INFRA app, so both open on one port. */
export function original(target: string): RequestHandler {
  const to = new URL(target), send = to.protocol === 'https:' ? httpsRequest : httpRequest
  return (req, res, next) => {
    if (isOurs(req.path)) return next()
    const up = send({ hostname: to.hostname, port: to.port, method: req.method, path: req.originalUrl, headers: req.headers }, (r) => {
      res.writeHead(r.statusCode ?? 502, r.headers); r.pipe(res); r.on('error', () => res.destroy())
    })
    up.on('error', () => {
      if (res.headersSent) return void res.destroy()
      const text = 'The original N J INFRA app is not running. Start it, then refresh this page.'
      if (req.path.startsWith('/api/')) res.status(502).json({ error: text })
      else res.status(502).type('html').send(`<!doctype html><meta charset="utf-8"><title>Not running</title><body style="font:16px system-ui;padding:3rem;color:#263445"><h1>${text}</h1><p><a href="${BASE}">Open the N J GROUP ERP</a></p>`)
    })
    res.on('close', () => up.destroy())
    req.pipe(up)
  }
}
