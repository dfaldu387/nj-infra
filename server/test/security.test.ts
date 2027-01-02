import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { boot } from './helpers'

let t: Awaited<ReturnType<typeof boot>>, sa: any, hr: any, adm: any, emp: any, clerk: any
before(async () => { t = await boot(); [sa, hr, adm, emp, clerk] = await Promise.all(['Group Master Admin', 'HR Manager', 'Company Admin', 'Employee', 'Accountant'].map((r) => t.as(r))) })
after(() => t.stop())

test('authentication', async () => {
  assert.equal((await t.anon('GET', '/records/r/customers')).status, 401)
  assert.equal((await t.anon('POST', '/auth/login', { email: 'company.director@demo.njinfra.example', password: 'wrong' })).status, 401)
  const ok = await t.anon('POST', '/auth/login', { email: 'COMPANY.DIRECTOR@demo.njinfra.example', password: 'test-password-123', remember: true })
  assert.equal(ok.status, 200)
  const c = t.client(ok.cookie)
  assert.equal((await c('GET', '/auth/me')).data.user.role, 'Company Director')
  assert.equal((await c('POST', '/auth/logout')).status, 200)
  assert.equal((await c('GET', '/auth/me')).data.user, null)
})
test('state changes without the app header are blocked', async () => {
  assert.equal((await sa('POST', '/records/r/customers', { name: 'x' }, { 'x-requested-with': '' })).status, 403)
})
test('password hashes never leave the server', async () => {
  const r = await sa('GET', '/records/r/users'); assert.ok(r.data.rows.length); assert.ok(!JSON.stringify(r.data).includes('scrypt'))
  const b = await sa('GET', '/system/backup'); assert.equal(b.status, 200); assert.ok(!JSON.stringify(b.data).includes('scrypt'))
  assert.equal((await adm('GET', '/system/backup')).status, 403)
})
test('module permissions are enforced per role', async () => {
  assert.equal((await hr('GET', '/records/r/vouchers')).status, 403)
  assert.equal((await emp('GET', '/records/r/customers')).status, 403)
  assert.equal((await emp('GET', '/analytics/finance-overview')).status, 403)
  assert.equal((await hr('GET', '/records/r/users')).status, 403)
  assert.equal((await hr('POST', '/records/r/users', { name: 'x', email: 'x@y.com', role_id: 1, password: 'abcdefghijkl', status: 'Active' })).status, 403)
  assert.equal((await clerk('DELETE', '/records/r/customers/1')).status, 403)
})
test('sensitive fields need the right module', async () => {
  assert.equal((await emp('GET', '/records/r/employees')).status, 403)
  assert.ok((await hr('GET', '/records/r/employees')).data.rows[0].salary > 0)
  // A role that may open the employee list without HR or accounts never receives pay.
  const [role] = await t.db.query(`INSERT INTO roles (name, scope) VALUES ('Front Desk', 'Company') RETURNING id`); await t.db.query(`INSERT INTO role_permissions VALUES ($1, 'organization', 'view')`, [role.id])
  await t.db.query(`UPDATE users SET role_id = $1 WHERE email = 'employee@demo.njinfra.example'`, [role.id])
  const r = await emp('GET', '/records/r/employees'); assert.equal(r.status, 200, JSON.stringify(r.data)); assert.equal(r.data.rows[0].salary, undefined)
  assert.equal((await emp('GET', '/records/r/employees?f_salary=450000')).status, 400)
  await t.db.query(`UPDATE users SET role_id = (SELECT id FROM roles WHERE name = 'Employee') WHERE email = 'employee@demo.njinfra.example'`)
})
test('confidential documents are limited to senior roles', async () => {
  const docs = (await sa('GET', '/records/r/documents?size=100')).data.rows, secret = docs.find((d: any) => d.access === 'Confidential')
  assert.equal((await clerk('GET', `/records/r/documents/${secret.id}`)).status, 404)
  for (const role of ['Site Engineer', 'Store Manager']) { const own = (await (await t.as(role))('GET', '/records/r/documents?size=100')).data.rows; assert.ok(own.length && own.every((d: any) => d.access === 'All'), role) }
})
test('group accounts are protected from company administration', async () => {
  const role = (n: string) => t.db.query('SELECT id FROM roles WHERE name=$1', [n]).then((r) => r[0].id)
  const [owner] = await t.db.query(`SELECT id FROM users WHERE email = 'group.owner@demo.njgroup.example'`)
  const body = { name: 'New', email: 'new@demo.example', role_id: await role('Group Master Admin'), password: 'long-password-1', status: 'Active' }
  assert.equal((await adm('POST', '/records/r/users', body)).status, 403)
  assert.equal((await adm('PATCH', `/records/r/users/${owner.id}`, { password: 'long-password-1' })).status, 404)
  assert.equal((await adm('DELETE', `/records/r/users/${owner.id}`)).status, 404)
  assert.equal((await adm('PUT', `/system/permissions/${await role('Employee')}`, {})).status, 403)
  const ok = await adm('POST', '/records/r/users', { ...body, role_id: await role('Employee') }); assert.equal(ok.status, 201)
  assert.equal((await t.anon('POST', '/auth/login', { email: body.email, password: body.password })).status, 200)
})
test('unknown keys and injection attempts are rejected', async () => {
  assert.equal((await sa('GET', '/records/r/__proto__')).status, 404)
  assert.equal((await sa('GET', '/records/r/sessions')).status, 404)
  assert.equal((await sa('GET', '/records/r/customers?f_id;drop=1')).status, 400)
  const r = await sa('GET', `/records/r/customers?sort=title;drop&q=${encodeURIComponent("'; DROP TABLE customers; --")}`); assert.equal(r.status, 200); assert.equal(r.data.total, 0)
  assert.equal((await sa('GET', '/records/r/customers')).data.total, 6)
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
  const v = (await sa('GET', '/files/documents/1/versions')).data; const top = v[0].version; assert.ok(top > 1)
  assert.equal((await sa('GET', `/files/documents/1/versions/${v[0].version}/download`)).data, 'hello')
})

test('operational roles can sign in but never reach the books or HR records', async () => {
  for (const role of ['Project Manager', 'Site Engineer', 'Sales Manager', 'Purchase Manager', 'Store Manager']) {
    const u = await t.as(role); assert.equal((await u('GET', '/group/company')).status, 200, role); assert.equal((await u('GET', '/records/r/documents')).status, 200, role); assert.equal((await u('GET', '/approvals')).data.rows.length, 0, `${role} sees only own requests`)
    for (const url of ['/accounting/outstanding', '/accounting/ledgers', '/records/r/vouchers', '/records/r/customers', '/records/r/payroll']) assert.equal((await u('GET', url)).status, 403, `${role} ${url}`)
  }
})
