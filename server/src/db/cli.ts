import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { serverRoot } from '../env'
import { connect } from './client'
import { buildSchema } from './ddl'
import { setup } from './setup'

const cmd = process.argv[2]
if (cmd === 'schema') {
  const file = path.join(serverRoot, 'db/schema.sql')
  mkdirSync(path.dirname(file), { recursive: true }); writeFileSync(file, buildSchema()); console.log(`Wrote ${file}`)
} else if (cmd === 'setup') {
  const db = await connect()
  try { await setup(db) } catch (e) { console.error((e as Error).message); process.exitCode = 1 } finally { await db.close() }
} else { console.error('Usage: cli.ts schema | setup'); process.exitCode = 1 }
