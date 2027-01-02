import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync } from 'node:fs'
import { open, unlink } from 'node:fs/promises'
import path from 'node:path'
import { Router } from 'express'
import multer from 'multer'
import { can, resourceMap } from '@shared'
import { keepScope, requireAuth, requireCompany, requirePermission } from '../auth/auth'
import { db } from '../db/client'
import { env, repoRoot } from '../env'
import { bad, forbidden, notFound } from '../lib/http'
import { getRecord } from '../records/service'
import { audit, getSetting } from './audit'

export const mediaDir = path.join(env.uploadDir, 'media'), docDir = path.join(env.uploadDir, 'documents'), resumeDir = path.join(env.uploadDir, 'resumes')
for (const dir of [mediaDir, docDir, resumeDir]) mkdirSync(dir, { recursive: true })

const IMAGES = ['.jpg', '.jpeg', '.png', '.webp']
const DOCS = [...IMAGES, '.pdf', '.doc', '.docx', '.xls', '.xlsx', '.csv', '.dwg', '.dxf', '.txt', '.zip']
const store = (dir: string, allowed: string[], mb: number) => multer({
  limits: { fileSize: mb * 1024 * 1024, files: 1 },
  storage: multer.diskStorage({ destination: dir, filename: (_r, f, cb) => cb(null, randomUUID() + path.extname(f.originalname).toLowerCase()) }),
  fileFilter: (_r, f, cb) => (allowed.includes(path.extname(f.originalname).toLowerCase()) ? cb(null, true) : cb(bad(`This file type is not accepted. Use ${allowed.map((x) => x.slice(1)).join(', ')}.`))),
})
export const resumeUpload = store(resumeDir, ['.pdf', '.doc', '.docx'], 5)

/** Checks the file's leading bytes so a renamed file is not served as an image. */
async function isImage(file: string) {
  const fh = await open(file); const b = Buffer.alloc(12)
  try { await fh.read(b, 0, 12, 0) } finally { await fh.close() }
  return b.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])) || b.subarray(0, 4).toString('latin1') === '\x89PNG' || (b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP')
}

export const filesRouter = Router()
filesRouter.use(requireAuth)

/** Image library: bundled photography plus anything uploaded through the CMS. */
filesRouter.get('/media', async (_req, res) => {
  const bundled = [path.join(repoRoot, 'client/public/images'), path.join(repoRoot, 'client/dist/images')].find(existsSync)
  const stock = bundled ? readdirSync(bundled).filter((f) => IMAGES.includes(path.extname(f))).map((f) => ({ path: `/images/${f}`, alt: f.replace(/[-_]/g, ' ').replace(/\.\w+$/, ''), stock: true })) : []
  res.json([...(await db.query('SELECT id, path, alt, uploaded_by, created_at FROM media ORDER BY id DESC')), ...stock])
})
filesRouter.post('/media', requireCompany, (req, _res, next) => { if (!['website', 'hr'].some((m) => can(req.user.permissions, m, 'create'))) throw forbidden(); next() }, store(mediaDir, IMAGES, 12).single('file'), keepScope, async (req, res) => {
  if (!req.file) throw bad('Choose an image to upload.')
  if (!(await isImage(req.file.path))) { await unlink(req.file.path); throw bad('This file is not a valid image.') }
  const p = `/media/${req.file.filename}`
  await db.query('INSERT INTO media (path, alt, uploaded_by) VALUES ($1,$2,$3)', [p, req.file.originalname.slice(0, 120), req.user.name])
  await audit(db, { user: req.user, action: 'create', resource: 'media', summary: `Uploaded image ${req.file.originalname.slice(0, 120)}`, ip: req.ip })
  res.status(201).json({ path: p })
})
filesRouter.delete('/media/:id', requirePermission('website', 'delete'), async (req, res) => {
  const [m] = await db.query('DELETE FROM media WHERE id = $1 RETURNING path', [Number(req.params.id) || 0])
  if (!m) throw notFound()
  await unlink(path.join(mediaDir, path.basename(m.path))).catch(() => {})
  await audit(db, { user: req.user, action: 'delete', resource: 'media', summary: `Deleted image ${m.path}`, ip: req.ip })
  res.json({ ok: true })
})

filesRouter.post('/documents/:id/file', requireCompany, store(docDir, DOCS, 25).single('file'), keepScope, async (req, res) => {
  const doc = await getRecord(db, resourceMap.documents, req.user, Number(req.params.id) || 0).catch(async (e) => { if (req.file) await unlink(req.file.path); throw e })
  if (!req.file) throw bad('Choose a file to upload.')
  const mayEdit = can(req.user.permissions, 'documents', 'edit') || (can(req.user.permissions, 'documents', 'create') && !doc.file_path)
  const max = Number((await getSetting(db, 'documents')).max_mb) || 25
  if (!mayEdit || req.file.size > max * 1024 * 1024) { await unlink(req.file.path); throw mayEdit ? bad(`Files are limited to ${max} MB in Document Settings.`) : forbidden() }
  const f = req.file
  await db.tx(async (q) => {
    const [{ v }] = await q.query('SELECT coalesce(max(version),0)+1 AS v FROM document_versions WHERE document_id = $1', [doc.id])
    await q.query('INSERT INTO document_versions (document_id, version, file_name, file_path, file_size, note, uploaded_by) VALUES ($1,$2,$3,$4,$5,$6,$7)', [doc.id, v, f.originalname.slice(0, 200), f.filename, f.size, String(req.body.note ?? '').slice(0, 300) || null, req.user.name])
    await q.query('UPDATE documents SET file_name=$2, file_path=$3, file_size=$4, version=$5, updated_at=now() WHERE id=$1', [doc.id, f.originalname.slice(0, 200), f.filename, f.size, v])
    await audit(q, { user: req.user, action: 'update', resource: 'documents', recordId: doc.id, summary: `Uploaded version ${v} of ${doc.name}`, ip: req.ip })
  })
  res.status(201).json({ ok: true })
})
filesRouter.get('/documents/:id/versions', async (req, res) => {
  const doc = await getRecord(db, resourceMap.documents, req.user, Number(req.params.id) || 0)
  res.json(await db.query('SELECT id, version, file_name, file_size, note, uploaded_by, created_at, file_path IS NOT NULL AS available FROM document_versions WHERE document_id = $1 ORDER BY version DESC', [doc.id]))
})
filesRouter.get('/documents/:id/versions/:version/download', async (req, res) => {
  const doc = await getRecord(db, resourceMap.documents, req.user, Number(req.params.id) || 0)
  const [v] = await db.query('SELECT file_name, file_path FROM document_versions WHERE document_id = $1 AND version = $2', [doc.id, Number(req.params.version) || 0])
  if (!v?.file_path) throw notFound('No file is attached to this sample record.')
  res.download(path.join(docDir, path.basename(v.file_path)), v.file_name)
})
filesRouter.get('/resumes/:id', requirePermission('hr'), async (req, res) => {
  const [a] = await db.query('SELECT name, resume_path FROM job_applications WHERE id = $1', [Number(req.params.id) || 0])
  if (!a?.resume_path) throw notFound('No resume was attached.')
  res.download(path.join(resumeDir, path.basename(a.resume_path)), `${a.name}${path.extname(a.resume_path)}`)
})
