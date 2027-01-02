import { CORE_MODULES, ROLES } from '@shared'
import { hashPassword } from '../auth/auth'
import { env } from '../env'
import type { Database, Queryable, Row } from './client'
import { buildSchema } from './ddl'
import { seedBusiness, seedEnquiries, seedGroupUsers } from './seed/demo'
import { seedWebsite } from './seed/website'
import { seedMasters } from './seed/masters'
import { enterCompany, leaveCompany, type Exec } from './tenant'

export async function isInitialised(db: Database) {
  const [x] = await db.query(`SELECT to_regclass('public.users') IS NOT NULL AS ok, to_regclass('public.companies') IS NOT NULL AS multi`)
  // Databases from before companies existed have no owner on any record, so they cannot be opened safely.
  if (x.ok && !x.multi) throw new Error('This database was made by the single-company version and was left unchanged.' + (db.kind === 'embedded' ? ' For the demonstration, run: npm run db:reset (your current data is kept as a backup).' : ' Point DATABASE_URL at a new, empty database.'))
  return x.ok as boolean
}

/** Companies named in the brief. Only names are real; registrations stay blank for the client to fill in. */
const COMPANIES = [
  { code: 'NJI', name: 'N. J. INFRA PRIVATE LIMITED', short_name: 'N.J. Infra', industry: 'construction', color: '#1F4E79', is_website: true },
  { code: 'SNK', name: 'SNACKEAT FOODS PRIVATE LIMITED', short_name: 'Snackeat Foods', industry: 'food', color: '#B4540A', is_website: false },
  { code: 'NJF', name: 'NJ FURNITURE PRIVATE LIMITED', short_name: 'NJ Furniture', industry: 'furniture', color: '#0F766E', is_website: false },
]
async function addCompany(q: Exec, group: number, c: (typeof COMPANIES)[number]) {
  const cols: Row = { ...c, group_id: group, city: 'Rajkot', state: 'Gujarat' }, keys = Object.keys(cols)
  const [{ id }] = await q.query<{ id: number }>(`INSERT INTO companies (${keys.join(', ')}) VALUES (${keys.map((_, i) => `$${i + 1}`).join(',')}) RETURNING id`, keys.map((k) => cols[k]))
  // Accounts, HR and what they need. The website editor is switched on per company when it is wanted.
  await q.query('INSERT INTO company_modules (company_id, module) SELECT $1, unnest($2::text[])', [id, [...CORE_MODULES]])
  await enterCompany(q, id); await seedMasters(q, { ...c, city: 'Rajkot', state: 'Gujarat' })
  return id
}

async function seedRoles(q: Queryable) {
  for (const r of ROLES) {
    const [{ id }] = await q.query('INSERT INTO roles (name, description, scope, is_system) VALUES ($1,$2,$3,true) RETURNING id', [r.name, r.description, r.scope ?? 'Company'])
    for (const [m, actions] of Object.entries(r.permissions)) for (const a of actions ?? []) await q.query('INSERT INTO role_permissions VALUES ($1,$2,$3)', [id, m, a])
  }
}

/** Creates the schema on an empty database and loads masters, website content and (optionally) demo data. */
export async function setup(db: Database) {
  if (await isInitialised(db)) throw new Error('This database is already initialised. Nothing was changed.')
  if (env.demo && env.demoPassword.length < 10) throw new Error('Set DEMO_PASSWORD (at least 10 characters) in .env before loading demo data.')
  if (!env.demo && (!env.adminEmail || env.adminPassword.length < 10)) throw new Error('Set ADMIN_EMAIL and ADMIN_PASSWORD (at least 10 characters) in .env to create the first Group Master Admin.')
  console.log('Creating schema and loading data ...')
  await db.exec('BEGIN;' + buildSchema() + 'COMMIT;')
  await db.tx(async (q) => {
    await seedRoles(q)
    const [{ id: group }] = await q.query<{ id: number }>(`INSERT INTO groups (name, tagline) VALUES ('N J GROUP', 'One Group. Multiple Businesses. Complete Control.') RETURNING id`)
    const hash = env.demo ? await hashPassword(env.demoPassword) : ''
    const ids: number[] = []
    for (const c of COMPANIES) {
      ids.push(await addCompany(q, group, c))
      if (c.is_website) await seedWebsite(q)
      if (env.demo) await seedBusiness(q, c.industry, hash)
      if (env.demo && c.is_website) await seedEnquiries(q)
      await leaveCompany(q)
    }
    if (env.demo) await seedGroupUsers(q, ids.slice(1), hash)
    if (!env.demo) await q.query(`INSERT INTO users (name, email, role_id, status, password_hash) SELECT 'Group Master Admin', $1, id, 'Active', $2 FROM roles WHERE name = 'Group Master Admin'`, [env.adminEmail, await hashPassword(env.adminPassword)])
  })
  console.log('Database ready.')
}
