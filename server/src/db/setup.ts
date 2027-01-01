import { ROLES } from '@shared'
import { hashPassword } from '../auth/auth'
import { env } from '../env'
import type { Database, Queryable } from './client'
import { buildSchema } from './ddl'
import { seedDemo } from './seed/demo'
import { seedWebsite } from './seed/website'
import { seedMasters } from './seed/masters'

export async function isInitialised(db: Database) {
  return (await db.query(`SELECT to_regclass('public.users') IS NOT NULL AS ok`))[0].ok as boolean
}

async function seedRoles(q: Queryable) {
  for (const r of ROLES) {
    const [{ id }] = await q.query('INSERT INTO roles (name, description, is_system) VALUES ($1,$2,true) RETURNING id', [r.name, r.description])
    for (const [m, actions] of Object.entries(r.permissions)) for (const a of actions ?? []) await q.query('INSERT INTO role_permissions VALUES ($1,$2,$3)', [id, m, a])
  }
}

/** Creates the schema on an empty database and loads masters, website content and (optionally) demo data. */
export async function setup(db: Database) {
  if (await isInitialised(db)) throw new Error('This database is already initialised. Nothing was changed.')
  if (env.demo && env.demoPassword.length < 10) throw new Error('Set DEMO_PASSWORD (at least 10 characters) in .env before loading demo data.')
  if (!env.demo && (!env.adminEmail || env.adminPassword.length < 10)) throw new Error('Set ADMIN_EMAIL and ADMIN_PASSWORD (at least 10 characters) in .env to create the first Super Admin.')
  console.log('Creating schema and loading data ...')
  await db.exec('BEGIN;' + buildSchema() + 'COMMIT;')
  await db.tx(async (q) => {
    await seedRoles(q)
    await seedMasters(q)
    await seedWebsite(q)
    if (env.demo) await seedDemo(q, await hashPassword(env.demoPassword))
    else await q.query(`INSERT INTO users (name, email, role_id, status, password_hash) SELECT 'Super Admin', $1, id, 'Active', $2 FROM roles WHERE name = 'Super Admin'`, [env.adminEmail, await hashPassword(env.adminPassword)])
  })
  console.log('Database ready.')
}
