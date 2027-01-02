import { Router } from 'express'
import { z } from 'zod'
import { can } from '@shared'
import { range } from '../analytics/queries'
import { requireAuth, requireCompany, requirePermission } from '../auth/auth'
import { db } from '../db/client'
import { bad, notFound, today } from '../lib/http'
import { audit } from '../system/audit'
import { dayBook, ledger, ledgers, openBills, partyBalances, partyBills, trialBalance } from './queries'
import { assertMay, cancelVoucher, saveVoucher } from './vouchers'

export const accountingRouter = Router()
const r = accountingRouter
// Books always belong to one open company.
r.use(requireAuth, requireCompany, requirePermission('finance'))
const idOf = (v: unknown) => { const n = Number(v); if (!Number.isInteger(n) || n < 1 || n > 2147483647) throw notFound('Voucher not found.'); return n }
const day = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) ? v : today())
const sum = (rows: any[], k: string) => Math.round(rows.reduce((a, x) => a + Number(x[k]) * 100, 0)) / 100

r.get('/ledgers', async (_req, res) => void res.json(await ledgers(db, today())))
r.get('/ledger', async (req, res) => { const { from, to } = range(req.query); res.json(await ledger(db, String(req.query.key ?? ''), from, to)) })
r.get('/day-book', async (req, res) => { const { from, to } = range(req.query); res.json(await dayBook(db, from, to, String(req.query.type ?? ''))) })
r.get('/trial-balance', async (req, res) => { const { from, to } = range(req.query); res.json(await trialBalance(db, from, to)) })
r.get('/party-balances/:of', async (req, res) => { const { from, to } = range(req.query); res.json(await partyBalances(db, req.params.of === 'vendor' ? 'vendor' : 'customer', from, to)) })
r.get('/outstanding', async (req, res) => { const on = day(req.query.on); const [receivable, payable] = await Promise.all([openBills(db, 'receivable', on), openBills(db, 'payable', on)]); res.json({ on, receivable, payable }) })
r.get('/bills/:side/:party', async (req, res) => void res.json(await partyBills(db, req.params.side === 'payable' ? 'payable' : 'receivable', idOf(req.params.party), Number(req.query.except) || 0)))

/** What the accounts page opens with: who owes what, balances and the latest entries. No charts. */
r.get('/home', async (_req, res) => {
  const on = today(), [receivable, payable, all, recent, drafts] = await Promise.all([openBills(db, 'receivable', on), openBills(db, 'payable', on), ledgers(db, on), db.query(`SELECT id, code, voucher_date, type, party, amount, status FROM vouchers ORDER BY id DESC LIMIT 12`), db.query(`SELECT count(*)::int AS n FROM vouchers WHERE status = 'Draft'`)])
  res.json({ on, receivable, payable, money: all.filter((a) => ['Cash', 'Bank'].includes(a.kind)), recent, drafts: drafts[0].n, totals: { receivable: sum(receivable, 'outstanding'), payable: sum(payable, 'outstanding') } })
})

r.get('/vouchers/:id', async (req, res) => {
  const id = idOf(req.params.id), [v] = await db.query('SELECT * FROM vouchers WHERE id = $1', [id])
  if (!v) throw notFound('Voucher not found.')
  const [lines, bills, history] = await Promise.all([
    db.query(`SELECT l.*, coalesce(c.name, n.name, a.name) AS name, a.kind FROM voucher_lines l JOIN accounts a ON a.id = l.account_id LEFT JOIN customers c ON c.id = l.customer_id LEFT JOIN vendors n ON n.id = l.vendor_id WHERE l.voucher_id = $1 ORDER BY l.position`, [id]),
    db.query('SELECT line_id, kind, ref, due_date, abs(amount) AS amount FROM bill_refs WHERE voucher_id = $1 ORDER BY id', [id]),
    db.query(`SELECT id, user_name, action, summary, changes, created_at FROM audit_logs WHERE resource = 'vouchers' AND record_id = $1 ORDER BY id DESC LIMIT 30`, [id]),
  ])
  res.json({ ...v, lines: lines.map((l) => ({ ...l, bills: bills.filter((b) => b.line_id === l.id) })), history, may: { edit: can(req.user.permissions, 'finance', 'edit'), cancel: can(req.user.permissions, 'finance', 'delete') } })
})
r.post('/vouchers', async (req, res) => { assertMay(req.user, 'create'); res.status(201).json(await db.tx((q) => saveVoucher(q, req.user, req.body, { ip: req.ip }))) })
r.put('/vouchers/:id', async (req, res) => { assertMay(req.user, 'edit'); res.json(await db.tx((q) => saveVoucher(q, req.user, req.body, { id: idOf(req.params.id), ip: req.ip }))) })
r.post('/vouchers/:id/cancel', async (req, res) => {
  assertMay(req.user, 'delete')
  const { reason } = z.object({ reason: z.string().trim().min(3, 'Say why this voucher is cancelled').max(300) }).parse(req.body)
  await db.tx((q) => cancelVoucher(q, req.user, idOf(req.params.id), reason, { ip: req.ip }))
  res.json({ ok: true })
})
r.post('/reconcile', async (req, res) => {
  assertMay(req.user, 'edit')
  const { ids, reconciled } = z.object({ ids: z.array(z.number().int()).min(1).max(500), reconciled: z.boolean() }).parse(req.body)
  await db.tx(async (q) => {
    const done = await q.query(`UPDATE voucher_lines l SET reconciled = $2 FROM accounts a WHERE a.id = l.account_id AND a.kind = 'Bank' AND l.id = ANY($1::int[]) RETURNING l.id`, [ids, reconciled])
    if (done.length !== new Set(ids).size) throw bad('Some of these bank entries have changed. Reload the page and try again.')
    await audit(q, { user: req.user, action: 'update', resource: 'vouchers', summary: `${reconciled ? 'Reconciled' : 'Un-reconciled'} ${done.length} bank entries`, ip: req.ip })
  })
  res.json({ ok: true })
})
