import { computeRecord, resourceMap } from '@shared'
import type { Queryable, Row } from '../client'

const counters = new Map<string, number>()
/** Bulk insert with document numbers and derived values filled in. Returns ids in order. */
export async function ins(q: Queryable, table: string, rows: Row[]): Promise<number[]> {
  const res = resourceMap[table], ids: number[] = []
  const full = rows.map((r) => {
    const x = { ...r }
    if (res?.prefix && !x.code) { const n = (counters.get(table) ?? 0) + 1; counters.set(table, n); x.code = `${res.prefix}-${String(n).padStart(4, '0')}` }
    return res ? { ...x, ...computeRecord(table, x) } : x
  })
  for (let i = 0; i < full.length; i += 150) {
    const chunk = full.slice(i, i + 150), keys = [...new Set(chunk.flatMap((r) => Object.keys(r)))], params: unknown[] = []
    // DEFAULT lets the column default apply when a row omits the key.
    const values = chunk.map((r) => '(' + keys.map((k) => (r[k] === undefined ? 'DEFAULT' : `$${params.push(r[k])}`)).join(',') + ')')
    ids.push(...(await q.query<{ id: number }>(`INSERT INTO ${table} (${keys.join(',')}) VALUES ${values.join(',')} RETURNING id`, params)).map((r) => r.id))
  }
  return ids
}
export const resetCounters = () => counters.clear()
/** Deterministic random numbers so every demo database looks the same. */
export function rng(seed: number) {
  let a = seed
  const next = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
  return { next, int: (lo: number, hi: number) => lo + Math.floor(next() * (hi - lo + 1)), of: <T>(xs: T[]) => xs[Math.floor(next() * xs.length)], near: (v: number, spread: number) => v * (1 - spread + next() * 2 * spread) }
}
/** Table literal: first argument names the columns, the rest are rows. */
export const table = (cols: string, rows: unknown[][]): Row[] => { const k = cols.split(' '); return rows.map((r) => Object.fromEntries(r.map((v, i) => [k[i], v]))) }
