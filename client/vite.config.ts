import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

const at = (p: string) => fileURLToPath(new URL(p, import.meta.url))
// The API port comes from the same .env file the server reads.
const api = `http://localhost:${loadEnv('', at('..'), 'PORT').PORT || 4100}`
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@shared': at('../shared/src/index.ts'), '@': at('./src') } },
  server: { port: 5180, strictPort: true, fs: { allow: [at('..')] }, proxy: { '/erp/business/api': api, '/media': api } },
  build: { assetsDir: 'erp/business/assets', chunkSizeWarningLimit: 700 },
})
