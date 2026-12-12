import type { Tables } from '../../../../packages/contracts/src/index.ts'

/** Store private checklist images in R2. */
export function r2Uploads(bucket: R2Bucket) {
  return {
    save: async (_filename: string, contentType: string, bytes: Uint8Array) => {
      const id = `r2-${crypto.randomUUID()}`
      await bucket.put(`uploads/${id}`, bytes, { httpMetadata: { contentType } })
      return id
    },
    load: async (id: string) => {
      const object = await bucket.get(`uploads/${id}`)
      if (!object) return null
      return {
        bytes: new Uint8Array(await object.arrayBuffer()),
        contentType: object.httpMetadata?.contentType ?? 'application/octet-stream',
      }
    },
    remove: async (id: string) => {
      await bucket.delete(`uploads/${id}`)
    },
  }
}

/** Write one dated backup without device tokens. */
export async function backupToR2(bucket: R2Bucket, db: Tables, day: string) {
  await bucket.put(`backups/cung-tea-${day}.json`, JSON.stringify({ ...db, Devices: [] }), {
    httpMetadata: { contentType: 'application/json' },
  })
}
