import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { navModules, resources } from '@shared'
import { reports } from '../src/analytics/reports'
import { boot } from './helpers'

let t: Awaited<ReturnType<typeof boot>>, sa: any
before(async () => { t = await boot(); sa = await t.as('Super Admin') })
after(() => t.stop())

test('every resource lists, searches, sorts on every column and has sample data', async () => {
  const empty: string[] = []
  for (const r of resources) {
    const x = await sa('GET', `/records/r/${r.key}?q=a`); assert.equal(x.status, 200, `${r.key}: ${x.data.error}`)
    for (const f of r.fields.filter((f) => f.col)) { const s = await sa('GET', `/records/r/${r.key}?sort=${f.key}&dir=desc&size=1`); assert.equal(s.status, 200, `${r.key}.${f.key}`); if (f === r.fields.find((f) => f.col) && !s.data.total) empty.push(r.key) }
  }
  assert.deepEqual(empty, [])
})
test('every navigation view returns records', async () => {
  const empty: string[] = []
  for (const m of navModules) for (const i of m.items) if (i.res) { const qs = new URLSearchParams(Object.entries(i.filter ?? {}).map(([k, v]) => [`f_${k}`, v])); const r = await sa('GET', `/records/r/${i.res}?${qs}`); assert.equal(r.status, 200); if (!r.data.total) empty.push(`${m.key}/${i.slug}`) }
  assert.deepEqual(empty, [])
})
test('every report and analytics endpoint responds', async () => {
  for (const k of Object.keys(reports)) { const r = await sa('GET', `/analytics/reports/${k}?from=2000-01-01`); assert.equal(r.status, 200, `${k}: ${r.data.error}`); assert.ok(r.data.rows.length, k) }
  for (const u of ['dashboard', 'dashboard?project=1', 'portfolio', 'cost-heads', 'project/1', 'stock', 'stock-ledger?material=1', 'vendor-ledger/1', 'site-workforce', 'site-timeline', 'safety', 'ledger?account=2', 'aging/receivable', 'aging/payable', 'statement', 'cash-flow', 'finance-overview', 'progress-billing', 'search?q=road', ...navModules.map((m) => `module/${m.key}`)]) assert.equal((await sa('GET', `/analytics/${u}`)).status, 200, u)
})
