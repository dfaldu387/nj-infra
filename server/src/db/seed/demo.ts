import { ROLES, resourceMap, type CompanyRef } from '@shared'
import { decide, submitForApproval } from '../../approvals/service'
import type { SessionUser } from '../../auth/auth'
import { addDays, today } from '../../lib/http'
import { notify } from '../../system/audit'
import type { Queryable } from '../client'
import { seedBooks } from './demo-books'
import { seedOffice, seedPeople } from './demo-people'
import { PROFILES } from './demo-profiles'
import { ins, rng } from './util'

const mail = (name: string, domain: string) => `${name.toLowerCase().replaceAll(' ', '.')}@demo.${domain}.example`

/** Loads one company's sample data. Runs inside that company's own context, so every row belongs to it. */
export async function seedBusiness(q: Queryable, industry: string, passwordHash: string) {
  const p = PROFILES[industry], R = rng(p.seed), t = today(), day = (n: number) => addDays(t, n)
  const map = async (tb: string) => Object.fromEntries((await q.query(`SELECT id, name AS k FROM ${tb}`)).map((r) => [r.k, r.id])) as Record<string, number>
  const [dep, des, vc, role] = [await map('departments'), await map('designations'), await map('vendor_categories'), await map('roles')]
  const [{ id: head }] = await q.query('SELECT id FROM branches WHERE is_head_office')
  const [second] = await ins(q, 'branches', [{ name: p.branch[0], city: p.branch[1], state: 'Gujarat', address: `${p.branch[1]}, Gujarat (sample)`, status: 'Active' }])

  // ───────────── People and sign-ins
  const ids = await ins(q, 'employees', p.people.map(([name, d, ds, salary], i) => ({ name, email: mail(name, p.domain), phone: `+91 90000 ${p.phone}${String(100 + i * 7)}`, department_id: dep[d], designation_id: des[ds], branch_id: ds === 'Sales Executive' ? second : head, joined_on: day(i === p.people.length - 1 ? -40 : -R.int(150, 1900)), salary, status: 'Active' })))
  const emp = Object.fromEntries(p.people.map((x, i) => [x[0], ids[i]])), lead: Record<string, number> = {}
  p.people.forEach(([, d], i) => (lead[d] ??= ids[i]))
  for (const [i, [, d]] of p.people.entries()) if (i) await q.query('UPDATE employees SET manager_id = $2 WHERE id = $1', [ids[i], lead[d] === ids[i] ? ids[0] : lead[d]])
  for (const [d, id] of Object.entries(lead)) await q.query('UPDATE departments SET head_id = $2, branch_id = $3 WHERE id = $1', [dep[d], id, head])
  const logins = Object.entries(p.logins)
  const userIds = await ins(q, 'users', logins.map(([r, name]) => ({ name, email: `${r.toLowerCase().replaceAll(' ', '.')}@demo.${p.domain}.example`, role_id: role[r], employee_id: emp[name], status: 'Active', password_hash: passwordHash })))

  // ───────────── Customers, suppliers and books
  const cust = await ins(q, 'customers', p.customers.map(([name, type, city, credit_days], i) => ({ name: `${name} (Sample)`, type, city, credit_days, contact_person: ['Bhavin Lodha', 'Farida Merchant', 'Chetan Rupani', 'Lata Solanki', 'Omkar Jhala', 'Reema Vora'][i], phone: `+91 90000 ${p.phone}${500 + i}`, email: `buyer${i + 1}@customer-${p.domain}.example`, status: 'Active' })))
  const ven = await ins(q, 'vendors', p.vendors.map(([name, type, cat, rating], i) => ({ name: `${name} (Sample)`, type, category_id: vc[cat], city: ['Rajkot', 'Gondal', 'Ahmedabad', 'Morbi', 'Rajkot', 'Surat'][i], rating, contact_person: ['Nilesh Doshi', 'Salma Kazi', 'Viral Parekh', 'Hansa Ben', 'Dinesh Rao', 'Umesh Raval'][i], phone: `+91 90000 ${p.phone}${700 + i}`, email: `orders${i + 1}@vendor-${p.domain}.example`, msme: i % 2 === 0, tds_section: type === 'Supplier' ? '194Q' : '194C', bank_name: 'Sample Bank', bank_account: `XXXXXXXX${4100 + i * 13}`, status: 'Active' })))
  const payments = await seedBooks({ q, R, t, p, cust, ven, employee: ids[6] })
  const leaves = await seedPeople({ q, R, t, p, ids })
  await seedOffice({ q, R, t, p, ids })

  // Real submissions, so the approval inbox opens with live requests.
  const as = (r: string): SessionUser => { const i = logins.findIndex(([x]) => x === r); return { id: userIds[i], name: logins[i][1], email: '', role: r, role_id: role[r], employee_id: null, permissions: ROLES[0].permissions, scope: 'Company', groupAdmin: false, company: {} as CompanyRef, companies: [] } }
  const drafts = (await q.query(`SELECT id FROM expenses WHERE status = 'Draft' ORDER BY id`)).map((x) => x.id as number)
  await submitForApproval(q, resourceMap.vendor_payments, payments[0], as('Accountant'))
  for (const id of leaves.slice(0, 2)) await submitForApproval(q, resourceMap.leaves, id, as('Company Admin'))
  const { id: first } = await submitForApproval(q, resourceMap.expenses, drafts[0], as('Company Admin')); await submitForApproval(q, resourceMap.expenses, drafts[1], as('Accountant'))
  if (industry === 'food') await decide(q, first, 'Approved', 'Bills checked.', as('Accounts Manager'))
  for (const d of await q.query(`SELECT id, name, expires_on FROM documents WHERE expires_on BETWEEN current_date AND current_date + 30 ORDER BY expires_on`)) await notify(q, { kind: 'expiry', title: `${d.name} expires soon`, body: `Valid until ${d.expires_on}.`, link: `/erp/business/documents/all?id=${d.id}`, tone: 'warning', module: 'documents' })
  await q.query(`INSERT INTO audit_logs (user_name, action, resource, summary) VALUES ('System', 'create', 'system', 'Sample data loaded')`)
}

/** Group accounts, plus one HR Manager who works across all three companies. */
export async function seedGroupUsers(q: Queryable, companies: number[], passwordHash: string) {
  const role = Object.fromEntries((await q.query('SELECT id, name FROM roles')).map((r) => [r.name, r.id]))
  await q.query(`INSERT INTO users (company_id, name, email, role_id, status, password_hash) SELECT NULL, x.name, x.email, x.role_id, 'Active', $1 FROM jsonb_to_recordset($2::jsonb) AS x(name text, email text, role_id int)`, [passwordHash, JSON.stringify([['Group Owner', 'Nirav Jadeja'], ['Group Master Admin', 'Hardik Pansuriya'], ['Group Finance Head', 'Meenal Kotecha']].map(([r, name]) => ({ name, email: `${r.toLowerCase().replaceAll(' ', '.')}@demo.njgroup.example`, role_id: role[r] })))])
  for (const c of companies) await q.query(`INSERT INTO user_access (user_id, company_id, role_id) SELECT id, $1, role_id FROM users WHERE email = 'hr.manager@demo.njinfra.example'`, [c])
}

/** Enquiries from the public website, for the company that owns it. */
export const seedEnquiries = (q: Queryable) => ins(q, 'enquiries', [{ name: 'Harsh Agrawal', company: 'Sunrise Textiles (Sample)', email: 'harsh@example.com', phone: '+91 90000 40101', type: 'Project', message: 'We are planning a processing unit and would like to discuss the scope.', source: 'Website', status: 'In Review' }, { name: 'Meghna Soni', email: 'meghna@example.com', phone: '+91 90000 40102', type: 'General', message: 'Please share your company profile.', source: 'Website', status: 'New' }])
