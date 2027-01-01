import { existsSync } from 'node:fs'
import path from 'node:path'
import express from 'express'
import helmet from 'helmet'
import { analyticsRouter } from './analytics/routes'
import { approvalsRouter } from './approvals/routes'
import { authRouter, csrfGuard } from './auth/auth'
import { htmlPage, robots, sitemap } from './cms/pages'
import { publicRouter } from './cms/public'
import { env, repoRoot } from './env'
import { HttpError, errorHandler } from './lib/http'
import { recordsRouter } from './records/routes'
import { filesRouter, mediaDir } from './system/files'
import { systemRouter } from './system/routes'

export function createApp() {
  const app = express()
  app.disable('x-powered-by')
  app.use(helmet({
    contentSecurityPolicy: env.production ? { directives: { defaultSrc: ["'self'"], imgSrc: ["'self'", 'data:', 'blob:'], styleSrc: ["'self'", "'unsafe-inline'"], scriptSrc: ["'self'"], workerSrc: ["'self'", 'blob:'], fontSrc: ["'self'", 'data:'], upgradeInsecureRequests: env.secureCookies ? [] : null } } : false,
    strictTransportSecurity: env.secureCookies,
  }))
  app.use('/media', express.static(mediaDir, { maxAge: '7d', index: false }))

  const api = express.Router()
  api.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next() })
  api.use(express.json({ limit: '2mb' }), csrfGuard)
  api.get('/health', (_req, res) => void res.json({ ok: true }))
  api.use('/auth', authRouter)
  api.use('/public', publicRouter)
  api.use('/approvals', approvalsRouter)
  api.use('/analytics', analyticsRouter)
  api.use('/files', filesRouter)
  api.use('/system', systemRouter)
  api.use('/records', recordsRouter)
  api.use(() => { throw new HttpError(404, 'Unknown API endpoint.') })
  app.use('/api', api)

  app.get('/robots.txt', robots)
  app.get('/sitemap.xml', sitemap)
  const dist = path.join(repoRoot, 'client/dist')
  if (existsSync(dist)) {
    app.use('/assets', express.static(path.join(dist, 'assets'), { immutable: true, maxAge: '1y' }), (_req, res) => void res.status(404).type('text').send('Not found'))
    app.use(express.static(dist, { maxAge: '1h', index: false }))
    app.get('/{*path}', htmlPage(path.join(dist, 'index.html')))
  }
  app.use(errorHandler)
  return app
}
