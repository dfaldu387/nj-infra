import type { Resource } from '@shared'
import { POSTING_DOCUMENTS, removeDocument, syncDocument } from '../accounting/vouchers'
import type { SessionUser } from '../auth/auth'
import type { Queryable, Row } from '../db/client'

/** Invoices, bills, payments, expenses and other income keep their own voucher in step with every change. */
export async function afterCreate(q: Queryable, res: Resource, row: Row, user: SessionUser, ip?: string) {
  if (POSTING_DOCUMENTS.has(res.key)) await syncDocument(q, user, res.key, row, null, ip)
}
export async function afterUpdate(q: Queryable, res: Resource, prev: Row, row: Row, user: SessionUser, ip?: string) {
  if (POSTING_DOCUMENTS.has(res.key)) await syncDocument(q, user, res.key, row, prev, ip)
}
export async function beforeDelete(q: Queryable, res: Resource, id: number, user: SessionUser, ip?: string) {
  if (POSTING_DOCUMENTS.has(res.key)) await removeDocument(q, user, res.key, id, ip)
}
