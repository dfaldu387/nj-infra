import { createApp } from './app'
import { connect } from './db/client'
import { isInitialised, setup } from './db/setup'
import { env } from './env'

const db = await connect()
const ready = await isInitialised(db).catch(async (e) => { console.error((e as Error).message); await db.close(); process.exit(1) })
if (!ready) {
  // The embedded demo database is disposable. A real server is never migrated implicitly.
  if (db.kind === 'server') { console.error('The database has no N J GROUP schema yet. Review server/db/schema.sql, then run: npm run db:setup'); process.exit(1) }
  await setup(db)
}
const server = createApp().listen(env.port, async (error?: Error & { code?: string }) => {
  if (!error) return console.log(`N J GROUP server ready on http://localhost:${env.port} (${db.kind} PostgreSQL${env.demo ? ', demo mode' : ''})`)
  console.error(error.code === 'EADDRINUSE' ? `Port ${env.port} is already used by another program. Set a different PORT in .env.` : error)
  await db.close(); process.exit(1)
})
const stop = () => server.close(async () => { await db.close(); process.exit(0) })
process.on('SIGINT', stop); process.on('SIGTERM', stop)
