import { existsSync, mkdirSync, renameSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { env, serverRoot } from '../env'
import { connect, lock } from './client'
import { buildSchema } from './ddl'
import { isInitialised, setup } from './setup'

const cmd = process.argv[2]

/** Loads the sample data into an empty database. With reset, the embedded database is first moved aside. */
async function seed(reset: boolean) {
  if (!env.demo) throw new Error('Sample data is only for demonstrations. Set DEMO_MODE=true in .env first.')
  if (env.demoPassword.length < 10) throw new Error('Set DEMO_PASSWORD (at least 10 characters) in .env first.')
  if (reset) {
    if (env.databaseUrl) throw new Error('Reset works only on the embedded database. DATABASE_URL is set, so nothing was changed. Point it at a new, empty database and run: npm run db:seed')
    lock(env.dataDir)
    const stamp = new Date().toISOString().slice(0, 19).replace(/\D/g, '')
    for (const dir of [env.dataDir, env.uploadDir]) if (existsSync(dir)) {
      const to = path.join(path.dirname(env.dataDir), `.data-backup-${stamp}${dir === env.uploadDir ? '-uploads' : ''}`)
      renameSync(dir, to); console.log(`Kept the old copy in ${to}`)
    }
  }
  const db = await connect()
  try {
    if (await isInitialised(db)) throw new Error('This database already has data, so nothing was changed.' + (env.databaseUrl ? '' : ' To start again with fresh sample data, run: npm run db:reset'))
    await setup(db)
    const [n] = await db.query('SELECT (SELECT count(*) FROM companies) AS companies, (SELECT count(*) FROM employees) AS employees, (SELECT count(*) FROM users) AS users')
    console.log(`Sample data loaded: ${n.companies} companies, ${n.employees} employees, ${n.users} sign-in accounts.`)
  } finally { await db.close() }
}

if (cmd === 'schema') {
  const file = path.join(serverRoot, 'db/schema.sql')
  mkdirSync(path.dirname(file), { recursive: true }); writeFileSync(file, buildSchema()); console.log(`Wrote ${file}`)
} else if (cmd === 'setup') {
  const db = await connect()
  try { await setup(db) } catch (e) { console.error((e as Error).message); process.exitCode = 1 } finally { await db.close() }
} else if (cmd === 'seed' || cmd === 'reset') {
  await seed(cmd === 'reset').catch((e) => { console.error((e as Error).message); process.exitCode = 1 })
} else { console.error('Usage: cli.ts schema | setup | seed | reset'); process.exitCode = 1 }
