import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
/** Works from both server/src (tsx) and server/dist (bundle). */
export const serverRoot = path.resolve(here, '..')
export const repoRoot = path.resolve(serverRoot, '..')
const envFile = path.join(repoRoot, '.env')
if (existsSync(envFile)) process.loadEnvFile(envFile)

export const env = {
  port: Number(process.env.PORT || 4100),
  /** Address of the original N J INFRA app. When set, it is served on this port too, everywhere outside /erp/business. */
  originalUrl: process.env.ORIGINAL_APP_URL || '',
  production: process.env.NODE_ENV === 'production',
  databaseUrl: process.env.DATABASE_URL || '',
  dataDir: process.env.PGLITE_DIR || path.join(serverRoot, '.data'),
  uploadDir: process.env.UPLOAD_DIR || path.join(serverRoot, 'uploads'),
  demo: process.env.DEMO_MODE === 'true',
  demoPassword: process.env.DEMO_PASSWORD || '',
  adminEmail: process.env.ADMIN_EMAIL || '',
  adminPassword: process.env.ADMIN_PASSWORD || '',
  /** Set when served over HTTPS so session cookies are marked Secure. */
  secureCookies: process.env.SECURE_COOKIES === 'true',
}
