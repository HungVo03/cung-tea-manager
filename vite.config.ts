import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises'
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
  const uploadDir = resolve('.data/uploads')
  const api = createApi({
    repository: repo,
    mode: 'demo',
    uploads: {
      save: async (_filename, contentType, bytes) => {
        await mkdir(uploadDir, { recursive: true })
        const ext = contentType === 'image/png' ? 'png' : contentType === 'image/webp' ? 'webp' : 'jpg'
        const id = `${crypto.randomUUID()}.${ext}`
        await writeFile(resolve(uploadDir, id), bytes)
        return id
      },
      load: async (id) => {
        try {
          const bytes = await readFile(resolve(uploadDir, id))
          const contentType = id.endsWith('.png')
            ? 'image/png'
            : id.endsWith('.webp')
              ? 'image/webp'
              : 'image/jpeg'
          return { bytes: new Uint8Array(bytes), contentType }
        } catch {
          return null
        }
      },
      remove: async (id) => {
        try {
          await unlink(resolve(uploadDir, id))
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
        }
      },
    },
  })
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
