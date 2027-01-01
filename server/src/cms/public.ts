import { unlink } from 'node:fs/promises'
import { Router } from 'express'
import { fieldSchema, resourceMap, type Field } from '@shared'
import { z } from 'zod'
import { db, type Queryable } from '../db/client'
import { env } from '../env'
import { nextCode } from '../lib/codes'
import { bad, rateLimit } from '../lib/http'
import { getSetting, notify } from '../system/audit'
import { resumeUpload } from '../system/files'

/** Everything the public website needs. Only published content leaves here. */
export const publicRouter = Router()
const pub = (table: string, order: string) => db.query(`SELECT * FROM ${table} WHERE status = 'Published' ORDER BY ${order}`)
const strip = (rows: any[]) => rows.map(({ created_by: _a, created_at: _b, updated_at: _c, status: _d, ...x }) => x)

publicRouter.get('/site', async (_req, res) => {
  const [company, contact, banners, services, projects, testimonials, clients, posts, seo, content, jobs] = await Promise.all([
    getSetting(db, 'company'), getSetting(db, 'contact'), pub('cms_banners', 'position, id'), pub('cms_services', 'position, id'), pub('cms_projects', 'position, id'), pub('cms_testimonials', 'id'), pub('cms_clients', 'id'), pub('cms_posts', 'published_on DESC, id DESC'),
    db.query('SELECT page, title, description, keywords, og_image FROM cms_seo'), db.query('SELECT block_key, value FROM cms_content'),
    db.query(`SELECT j.id, j.title, d.name AS department, j.location, j.employment_type, j.experience, j.vacancies, j.description, j.requirements FROM job_openings j LEFT JOIN departments d ON d.id = j.department_id WHERE j.status = 'Open' AND j.show_on_website ORDER BY j.id`),
  ])
  res.json({ company, contact, banners: strip(banners), services: strip(services), projects: strip(projects), testimonials: strip(testimonials), clients: strip(clients), posts: strip(posts), seo, content: Object.fromEntries(content.map((c) => [c.block_key, c.value])), jobs, demo: env.demo })
})

const limiter = rateLimit(15, 15 * 60_000)
const pick = (key: string, names: string[]) => z.object(Object.fromEntries(names.map((n) => [n, fieldSchema(resourceMap[key].fields.find((f) => f.key === n) as Field)])))
const enquirySchema = pick('enquiries', ['name', 'company', 'email', 'phone', 'type', 'service', 'location', 'budget', 'message']).refine((x: any) => x.email || x.phone, { path: ['email'], message: 'Enter an email or phone number so we can reply' })

async function insert(q: Queryable, table: string, data: Record<string, unknown>) {
  const code = await nextCode(q, table, resourceMap[table].prefix!), all: Record<string, unknown> = { code, ...data }, keys = Object.keys(all)
  const [r] = await q.query(`INSERT INTO ${table} (${keys.join(', ')}) VALUES (${keys.map((_, i) => `$${i + 1}`).join(',')}) RETURNING id, code`, keys.map((k) => all[k]))
  return r
}

publicRouter.post('/enquiry', limiter, async (req, res) => {
  // Honeypot: real visitors never see this field.
  if (req.body?.website) return void res.status(201).json({ reference: 'RECEIVED' })
  const data = enquirySchema.parse(req.body) as Record<string, any>
  const row = await db.tx(async (q) => {
    const r = await insert(q, 'enquiries', { ...data, source: 'Website', status: 'New' })
    const s = await getSetting(q, 'notifications')
    if (s.enquiries !== false) await notify(q, { kind: 'enquiry', title: `New ${String(data.type).toLowerCase()} enquiry from ${data.name}`, body: String(data.message).slice(0, 140), link: `/erp/crm/enquiries?id=${r.id}`, module: 'crm' })
    return r
  })
  res.status(201).json({ reference: row.code })
})
publicRouter.post('/apply', limiter, resumeUpload.single('resume'), async (req, res) => {
  try {
    if (req.body?.website) return void res.status(201).json({ reference: 'RECEIVED' })
    const data = pick('job_applications', ['name', 'job_id', 'email', 'phone', 'experience', 'current_company', 'cover_note']).parse(req.body) as Record<string, any>
    if (data.job_id && !(await db.query(`SELECT 1 FROM job_openings WHERE id = $1 AND status = 'Open' AND show_on_website`, [data.job_id])).length) throw bad('This position is no longer open.')
    const row = await db.tx(async (q) => {
      const r = await insert(q, 'job_applications', { ...data, resume_path: req.file?.filename ?? null, status: 'New' })
      await notify(q, { kind: 'enquiry', title: `New job application from ${data.name}`, link: `/erp/hr/applications?id=${r.id}`, module: 'hr' })
      return r
    })
    res.status(201).json({ reference: row.code })
  } catch (e) { if (req.file) await unlink(req.file.path).catch(() => {}); throw e }
})
