import { describe, expect, it, vi } from 'vitest'
import { r2Uploads, backupToR2 } from '../apps/api/src/infrastructure/r2'
import { seed } from '../apps/api/src/seed'

describe('R2 production storage', () => {
  it('stores and retrieves image bytes and metadata', async () => {
    const objects = new Map<string, { bytes: Uint8Array; contentType: string }>()
    const bucket = {
      put: vi.fn(async (key: string, bytes: Uint8Array, opts: { httpMetadata: { contentType: string } }) => {
        objects.set(key, { bytes, contentType: opts.httpMetadata.contentType })
      }),
      get: vi.fn(async (key: string) => {
        const value = objects.get(key)
        return value
          ? { arrayBuffer: async () => value.bytes, httpMetadata: { contentType: value.contentType } }
          : null
      }),
      delete: vi.fn(async (key: string) => {
        objects.delete(key)
      }),
    } as unknown as R2Bucket
    const uploads = r2Uploads(bucket)
    const id = await uploads.save('example.png', 'image/png', new Uint8Array([1, 2, 3]))
    expect(id).toMatch(/^r2-/)
    expect(await uploads.load(id)).toEqual({ bytes: new Uint8Array([1, 2, 3]), contentType: 'image/png' })
    expect(await uploads.load('r2-missing')).toBeNull()
    await uploads.remove(id)
    expect(await uploads.load(id)).toBeNull()
  })
  it('backs up the database without device tokens', async () => {
    const put = vi.fn().mockResolvedValue(undefined)
    const db = seed()
    db.Devices = [
      {
        id: 'x',
        employeeId: 'x',
        label: 'x',
        token: 'secret',
        active: true,
        version: 1,
        createdAt: '',
        updatedAt: '',
      },
    ]
    await backupToR2({ put } as unknown as R2Bucket, db, '2026-12-07')
    expect(put.mock.calls[0][0]).toBe('backups/cung-tea-2026-12-07.json')
    const payload = JSON.parse(put.mock.calls[0][1] as string)
    expect(payload.Devices).toEqual([])
    expect(payload.Employees).toEqual(db.Employees)
  })
})
