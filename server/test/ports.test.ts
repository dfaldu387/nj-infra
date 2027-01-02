import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { after, before, test } from 'node:test'
import express from 'express'
import { original } from '../src/lib/original'

const first = createServer((req, res) => { let b = ''; req.on('data', (d) => (b += d)); req.on('end', () => { res.setHeader('set-cookie', 'nj_session=old; Path=/'); res.end(`original ${req.method} ${req.url} ${b}`) }) })
const port = (s: typeof first) => (s.address() as AddressInfo).port
let shared: typeof first, url = ''
before(async () => {
  await new Promise<void>((ok) => first.listen(0, ok))
  const app = express(); app.use(original(`http://localhost:${port(first)}`)); app.use((req, res) => void res.send(`group ${req.path}`))
  shared = await new Promise((ok) => { const s = app.listen(0, () => ok(s)) }); url = `http://localhost:${port(shared)}`
})
after(() => { for (const s of [shared, first]) { s.closeAllConnections(); s.close() } })

test('one port serves the group ERP under /erp/business and the original app everywhere else', async () => {
  const get = async (p: string, o?: RequestInit) => (await fetch(url + p, o)).text()
  for (const p of ['/erp/business', '/erp/business/login', '/erp/business/api/auth/me']) assert.equal(await get(p), `group ${p}`)
  for (const p of ['/', '/erp', '/erp/login', '/erp/businesses', '/api/auth/me?x=1']) assert.equal(await get(p), `original GET ${p} `)
  assert.equal(await get('/api/x', { method: 'POST', body: 'hello' }), 'original POST /api/x hello')
  assert.match((await fetch(url + '/')).headers.get('set-cookie')!, /nj_session=old/)
})
test('a stopped original app gives a clear message and leaves the group ERP working', async () => {
  first.closeAllConnections(); await new Promise((ok) => first.close(ok))
  const r = await fetch(url + '/erp/login'); assert.equal(r.status, 502); assert.match(await r.text(), /original N J INFRA app is not running/)
  assert.equal((await fetch(url + '/erp/business')).status, 200)
})
