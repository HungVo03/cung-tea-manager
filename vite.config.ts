import { resolve } from 'node:path'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { getRequestListener } from '@hono/node-server'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
import { defineConfig, type Plugin } from 'vite'
import { createApi } from './apps/api/src/api'
import { fileRepository } from './apps/api/src/demo'

function demoApi(): Plugin {
  const repo = fileRepository(process.env.DEMO_DATA_FILE ?? resolve('.data/demo.json'))
  const api = createApi({ repository: repo, mode: 'demo' })
  const listener = getRequestListener(api.fetch)
  const middleware = (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    if (req.url?.startsWith('/api/')) {
      req.headers['x-forwarded-host'] = req.headers.host
      void listener(req, res)
    } else next()
  }
  return {
    name: 'cung-tea-demo-api',
    configureServer(server) {
      server.middlewares.use(middleware)
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware)
    },
  }
}
const previewHost = process.env.CUNG_TEA_PREVIEW_HOST
const allowedHosts = previewHost ? [previewHost] : []

export default defineConfig({
  root: 'apps/web',
  plugins: [react(), tailwind(), demoApi()],
  server: { allowedHosts, fs: { allow: ['../..'] } },
  preview: { allowedHosts },
  build: { outDir: '../../dist', emptyOutDir: true },
})
