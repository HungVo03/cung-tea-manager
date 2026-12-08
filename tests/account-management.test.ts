import { describe, expect, it } from 'vitest'
import { createApi } from '../apps/api/src/api'
import { coordinated } from '../apps/api/src/repository'
import { seed } from '../apps/api/src/seed'

describe('account deactivation', () => {
  it('only allows the owner to deactivate another account while retaining history', async () => {
    const now = new Date('2026-12-08T03:00:00Z')
    let state = seed(now)
    const repository = coordinated(
      async () => state,
      async (next) => {
        state = next
      },
    )
    const app = createApi({ repository, mode: 'demo', clock: () => now })
    const target = state.Employees.find((employee) => employee.id === 'employee-1')
    if (!target) throw new Error('Missing test employee')
    const historyCount = state.Attendance.length
    const call = (actor: string, id: string, version: number) =>
      app.request(`/api/v1/account-deactivate/${id}`, {
        method: 'POST',
        headers: { Authorization: `Bearer demo-${actor}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ version }),
      })
    expect((await call('manager', target.id, target.version)).status).toBe(403)
    expect((await call('owner', 'owner', 1)).status).toBe(400)
    expect((await call('owner', target.id, target.version)).status).toBe(200)
    expect(state.Employees.find((employee) => employee.id === target.id)).toMatchObject({
      active: false,
      employmentStatus: 'LEFT',
      sessionRevokedAt: now.toISOString(),
    })
    expect(state.Attendance).toHaveLength(historyCount)
    const denied = await app.request('/api/v1/workspace', {
      headers: { Authorization: 'Bearer demo-employee-1' },
    })
    expect(denied.status).toBe(403)
  })
})
