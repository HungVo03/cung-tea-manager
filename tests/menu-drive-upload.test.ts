import { describe, expect, it, vi } from 'vitest'
import { createApi } from '../apps/api/src/api'
import { coordinated } from '../apps/api/src/repository'
import { seed } from '../apps/api/src/seed'

describe('menu image uploads', () => {
  it('permits only the owner and passes the menu purpose to storage', async () => {
    const db = seed()
    const save = vi.fn(async () => 'menu-drive-photo123')
    const app = createApi({ repository: coordinated(async () => db, async () => {}), mode: 'demo', uploads: { save, load: async () => null } })
    const upload = (role: string) => app.request('/api/v1/uploads', {
      method: 'POST', headers: { Authorization: `Bearer demo-${role}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ filename: 'menu.jpg', contentType: 'image/jpeg', data: 'AQID', purpose: 'menu' }),
    })
    expect((await upload('employee-1')).status).toBe(403)
    expect(save).not.toHaveBeenCalled()
    expect((await upload('owner')).status).toBe(200)
    expect(save).toHaveBeenCalledWith('menu.jpg', 'image/jpeg', new Uint8Array([1, 2, 3]), 'menu')
  })
})
