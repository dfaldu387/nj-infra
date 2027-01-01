import { Router } from 'express'
import { resourceGrant, resourceMap, type Action } from '@shared'
import { requireAuth } from '../auth/auth'
import { submitForApproval } from '../approvals/service'
import { db } from '../db/client'
import { forbidden, notFound } from '../lib/http'
import { audit } from '../system/audit'
import { getResource } from './query'
import { createRecord, deleteRecord, getLines, getRecord, listRecords, lookup, updateRecord } from './service'

export const recordsRouter = Router()
recordsRouter.use(requireAuth)
const idOf = (v: unknown) => { const n = Number(v); if (!Number.isInteger(n) || n < 1 || n > 2147483647) throw notFound(); return n }

recordsRouter.get('/lookup/:key', async (req, res) => res.json(await lookup(db, req.params.key, String(req.query.q ?? ''))))

recordsRouter.get('/r/:key', async (req, res) => {
  const resource = getResource(req.params.key)
  // Large pages are exports, which need their own permission.
  const exporting = req.query.export === '1' || Number(req.query.size) > 500
  res.json(await listRecords(db, resource, req.user, req.query as any, exporting ? 'export' : 'view'))
  if (req.query.export === '1') await audit(db, { user: req.user, action: 'export', resource: resource.key, summary: `Exported ${resource.label}`, ip: req.ip })
})
recordsRouter.get('/r/:key/:id', async (req, res) => {
  const resource = getResource(req.params.key), id = idOf(req.params.id)
  const row = await getRecord(db, resource, req.user, id)
  const [lines, approvals, history] = await Promise.all([
    getLines(db, resource, id),
    resource.approval ? db.query(`SELECT a.*, (SELECT coalesce(json_agg(x ORDER BY x.id), '[]') FROM approval_actions x WHERE x.approval_id = a.id) AS actions FROM approvals a WHERE a.resource = $1 AND a.record_id = $2 ORDER BY a.id DESC LIMIT 5`, [resource.key, id]) : [],
    db.query('SELECT id, user_name, action, summary, changes, created_at FROM audit_logs WHERE resource = $1 AND record_id = $2 ORDER BY id DESC LIMIT 20', [resource.key, id]),
  ])
  // Child records that point at this one, for the "Related" panel.
  const related = await Promise.all(Object.values(resourceMap).flatMap((child) => child.fields
    .filter((f) => f.type === 'ref' && f.ref === resource.key && resourceGrant(req.user.permissions, child.key, 'view') === true)
    .map(async (f) => ({ resource: child.key, field: f.key, label: child.label, count: (await db.query(`SELECT count(*)::int AS n FROM ${child.key} WHERE ${f.key} = $1`, [id]))[0].n as number }))))
  res.json({ row, lines, approvals, history, related: related.filter((x) => x.count > 0).sort((a, b) => b.count - a.count).slice(0, 12) })
})
recordsRouter.post('/r/:key', async (req, res) => {
  const resource = getResource(req.params.key)
  const id = await db.tx((q) => createRecord(q, resource, req.user, req.body ?? {}, req.ip))
  res.status(201).json({ id })
})
recordsRouter.patch('/r/:key/:id', async (req, res) => {
  const resource = getResource(req.params.key)
  await db.tx((q) => updateRecord(q, resource, req.user, idOf(req.params.id), req.body ?? {}, req.ip))
  res.json({ ok: true })
})
recordsRouter.delete('/r/:key/:id', async (req, res) => {
  const resource = getResource(req.params.key)
  await db.tx((q) => deleteRecord(q, resource, req.user, idOf(req.params.id), req.ip))
  res.json({ ok: true })
})
recordsRouter.post('/r/:key/:id/submit', async (req, res) => {
  const resource = getResource(req.params.key), need: Action = 'create'
  if (!resourceGrant(req.user.permissions, resource.key, need)) throw forbidden()
  res.json(await db.tx((q) => submitForApproval(q, resource, idOf(req.params.id), req.user, req.ip)))
})
recordsRouter.post('/leads/:id/convert', async (req, res) => {
  const leads = getResource('leads'), customers = getResource('customers'), id = idOf(req.params.id)
  const customerId = await db.tx(async (q) => {
    const lead = await getRecord(q, leads, req.user, id, 'edit')
    let cid = lead.customer_id as number | null
    if (!cid) cid = (await q.query(`SELECT id FROM customers WHERE lower(name) = lower($1)`, [lead.company]))[0]?.id ?? (await createRecord(q, customers, req.user, { name: lead.company, type: 'Private', contact_person: lead.contact_person, phone: lead.phone, email: lead.email, credit_days: 30, status: 'Active' }, req.ip))
    await updateRecord(q, leads, req.user, id, { status: 'Won', probability: 100 }, req.ip)
    await q.query('UPDATE leads SET customer_id = $2 WHERE id = $1', [id, cid])
    return cid
  })
  res.json({ customerId })
})
