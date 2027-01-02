import { readFile } from 'node:fs/promises'
import type { RequestHandler } from 'express'
import { db } from '../db/client'
import { asWebsite } from './public'
import { getSetting } from '../system/audit'

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
const origin = (req: Parameters<RequestHandler>[0]) => `${req.protocol}://${req.get('host')}`
const DETAIL: Record<string, { table: string; title: string; text: string }> = { services: { table: 'cms_services', title: 'name', text: 'summary' }, projects: { table: 'cms_projects', title: 'name', text: 'overview' }, news: { table: 'cms_posts', title: 'title', text: 'excerpt' } }

/** Serves the app shell with the title, description and share tags of the requested page. */
export function htmlPage(indexFile: string): RequestHandler {
  return (req, res) => asWebsite(async () => {
    // Read per request, so a new client build is picked up without a restart.
    const html = await readFile(indexFile, 'utf8')
    const path = req.path.replace(/\/+$/, '') || '/', erp = path === '/erp' || path.startsWith('/erp/')
    let status = 200, title = 'N J GROUP ERP', description = 'Group business management ERP', image = ''
    if (!erp) {
      const [, section, slug, extra] = path.split('/'), d = Object.hasOwn(DETAIL, section ?? '') ? DETAIL[section] : undefined
      const [row] = slug && d && !extra ? await db.query(`SELECT ${d.title} AS title, ${d.text} AS description, image AS og_image FROM ${d.table} WHERE slug = $1 AND status = 'Published'`, [slug]) : await db.query('SELECT title, description, og_image FROM cms_seo WHERE page = $1', [path])
      const name = (await getSetting(db, 'company')).name ?? 'N J INFRA PVT. LTD.'
      if (!row) status = 404
      title = row ? (slug ? `${row.title} | ${name}` : row.title) : `Page not found | ${name}`; description = String(row?.description ?? '').slice(0, 160); image = row?.og_image ?? '/images/cranes-dusk.jpg'
    }
    const url = origin(req) + path, seo = `<title>${esc(title)}</title><meta name="description" content="${esc(description)}" />` + (erp || status === 404 ? '<meta name="robots" content="noindex" />' : `<link rel="canonical" href="${esc(url)}" /><meta property="og:type" content="website" /><meta property="og:title" content="${esc(title)}" /><meta property="og:description" content="${esc(description)}" /><meta property="og:url" content="${esc(url)}" /><meta property="og:image" content="${esc(origin(req) + image)}" /><meta name="twitter:card" content="summary_large_image" />`)
    res.status(status).set('Cache-Control', 'no-cache').type('html').send(html.replace(/<!--seo-->[\s\S]*<!--\/seo-->/, () => seo))
  })
}
export const robots: RequestHandler = (req, res) => void res.type('text').send(`User-agent: *\nDisallow: /erp\nDisallow: /api\nSitemap: ${origin(req)}/sitemap.xml\n`)
export const sitemap: RequestHandler = (req, res) => asWebsite(async () => {
  const pages = (await db.query('SELECT page FROM cms_seo ORDER BY id')).map((p) => p.page as string)
  for (const [k, d] of Object.entries(DETAIL)) for (const r of await db.query(`SELECT slug FROM ${d.table} WHERE status = 'Published' ORDER BY id`)) pages.push(`/${k}/${r.slug}`)
  res.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${pages.map((p) => `<url><loc>${esc(origin(req) + p)}</loc></url>`).join('')}</urlset>`)
})
