import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { boot } from './helpers'

let t: Awaited<ReturnType<typeof boot>>, sa: any, pm: any, se: any, hr: any, acc: any, adm: any, emp: any, store: any
before(async () => { t = await boot(); [sa, pm, se, hr, acc, adm, emp, store] = await Promise.all(['Super Admin', 'Project Manager', 'Site Engineer', 'HR Manager', 'Accounts Manager', 'Admin', 'Employee', 'Store Manager'].map((r) => t.as(r))) })
after(() => t.stop())

test('authentication', async () => {
  assert.equal((await t.anon('GET', '/records/r/projects')).status, 401)
  assert.equal((await t.anon('POST', '/auth/login', { email: 'director@demo.njinfra.example', password: 'wrong' })).status, 401)
  const ok = await t.anon('POST', '/auth/login', { email: 'DIRECTOR@demo.njinfra.example', password: 'test-password-123', remember: true })
  assert.equal(ok.status, 200)
  const c = t.client(ok.cookie)
  assert.equal((await c('GET', '/auth/me')).data.user.role, 'Director')
  assert.equal((await c('POST', '/auth/logout')).status, 200)
  assert.equal((await c('GET', '/auth/me')).data.user, null)
})
test('state changes without the app header are blocked', async () => {
  assert.equal((await sa('POST', '/records/r/leads', { title: 'x' }, { 'x-requested-with': '' })).status, 403)
})
test('password hashes never leave the server', async () => {
  const r = await sa('GET', '/records/r/users'); assert.ok(r.data.rows.length); assert.ok(!JSON.stringify(r.data).includes('scrypt'))
  const b = await sa('GET', '/system/backup'); assert.equal(b.status, 200); assert.ok(!JSON.stringify(b.data).includes('scrypt'))
  assert.equal((await adm('GET', '/system/backup')).status, 403)
})
test('module permissions are enforced per role', async () => {
  assert.equal((await se('GET', '/records/r/vouchers')).status, 403)
  assert.equal((await emp('GET', '/records/r/projects')).status, 403)
  assert.equal((await se('GET', '/analytics/finance-overview')).status, 403)
  assert.equal((await hr('GET', '/records/r/users')).status, 403)
  assert.equal((await hr('POST', '/records/r/users', { name: 'x', email: 'x@y.com', role_id: 1, password: 'abcdefghijkl', status: 'Active' })).status, 403)
  assert.equal((await se('DELETE', '/records/r/dprs/1')).status, 403)
})
test('sensitive fields need the right module', async () => {
  const p = await se('GET', '/records/r/projects/1'); assert.equal(p.status, 200); assert.equal(p.data.row.contract_value, undefined)
  assert.ok((await pm('GET', '/records/r/projects/1')).data.row.contract_value > 0)
  const d = await se('GET', '/analytics/dashboard'); assert.equal(d.data.finance, false); assert.equal(d.data.projects[0].cost, undefined)
  const e = await pm('GET', '/records/r/employees'); assert.equal(e.data.rows[0].salary, undefined)
  assert.ok((await hr('GET', '/records/r/employees')).data.rows[0].salary > 0)
  assert.equal((await pm('GET', '/records/r/employees?f_salary=450000')).status, 400)
})
test('view filters scope shared tables', async () => {
  const docs = (await sa('GET', '/records/r/documents?size=100')).data.rows
  const secret = docs.find((d: any) => d.access === 'Confidential')
  assert.equal((await se('GET', `/records/r/documents/${secret.id}`)).status, 404)
  // Purchase Manager reaches fuel logs through no module at all.
  const v = (await se('GET', '/records/r/expenses?size=100')); assert.equal(v.status, 200); assert.ok(v.data.rows.every((x: any) => x.category === 'Site Overheads'))
  assert.equal((await se('POST', '/records/r/expenses', { expense_date: '2026-12-01', description: 'x', category: 'Travel', amount: 5, paid_by: 'Bank', status: 'Draft' })).status, 403)
})
test('Super Admin accounts are protected from Admin', async () => {
  const role = (n: string) => t.db.query('SELECT id FROM roles WHERE name=$1', [n]).then((r) => r[0].id)
  const body = { name: 'New', email: 'new@demo.example', role_id: await role('Super Admin'), password: 'long-password-1', status: 'Active' }
  assert.equal((await adm('POST', '/records/r/users', body)).status, 403)
  assert.equal((await adm('PATCH', '/records/r/users/1', { password: 'long-password-1' })).status, 403)
  assert.equal((await adm('DELETE', '/records/r/users/1')).status, 403)
  assert.equal((await adm('PUT', `/system/permissions/${await role('Admin')}`, {})).status, 400)
  const ok = await adm('POST', '/records/r/users', { ...body, role_id: await role('Employee') }); assert.equal(ok.status, 201)
  assert.equal((await t.anon('POST', '/auth/login', { email: body.email, password: body.password })).status, 200)
})
test('unknown keys and injection attempts are rejected', async () => {
  assert.equal((await sa('GET', '/records/r/__proto__')).status, 404)
  assert.equal((await sa('GET', '/records/r/sessions')).status, 404)
  assert.equal((await sa('GET', '/records/r/leads?f_id;drop=1')).status, 400)
  const r = await sa('GET', `/records/r/leads?sort=title;drop&q=${encodeURIComponent("'; DROP TABLE leads; --")}`); assert.equal(r.status, 200); assert.equal(r.data.total, 0)
  assert.equal((await sa('GET', '/records/r/leads')).data.total, 16)
})
test('public forms validate input and never echo drafts', async () => {
  const bad = await t.anon('POST', '/public/enquiry', { name: 'A', message: 'hi' }); assert.equal(bad.status, 400); assert.ok(bad.data.fields.email)
  const ok = await t.anon('POST', '/public/enquiry', { name: 'Test', email: 'a@b.com', type: 'Project', message: 'Hello', status: 'Closed', source: 'Phone' }); assert.equal(ok.status, 201)
  const [row] = await t.db.query('SELECT status, source FROM enquiries WHERE code=$1', [ok.data.reference]); assert.deepEqual(row, { status: 'New', source: 'Website' })
  await t.db.query(`UPDATE cms_posts SET status='Draft' WHERE id=1`)
  assert.equal((await t.anon('GET', '/public/site')).data.posts.length, 3)
})
test('uploads check type and content', async () => {
  const f = new FormData(); f.append('file', new Blob(['<script>']), 'x.png'); assert.equal((await sa('POST', '/files/media', f)).status, 400)
  const g = new FormData(); g.append('file', new Blob(['x']), 'x.html'); assert.equal((await sa('POST', '/files/media', g)).status, 400)
  const h = new FormData(); h.append('file', new Blob(['hello']), 'a.txt'); assert.equal((await sa('POST', '/files/documents/1/file', h)).status, 201)
  const v = (await sa('GET', '/files/documents/1/versions')).data; assert.equal(v[0].version, 4)
  assert.equal((await sa('GET', '/files/documents/1/versions/4/download')).data, 'hello')
  void store; void acc
})
