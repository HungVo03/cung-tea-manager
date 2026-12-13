import { describe, expect, it, vi } from 'vitest'
import { createApi } from '../apps/api/src/api'
import { coordinated } from '../apps/api/src/repository'
import { seed } from '../apps/api/src/seed'
import { GoogleClient } from '../apps/api/src/infrastructure/google'
import { auditV4Database } from '../apps/api/src/v4-migration'

describe('employee permanent deletion', () => {
  it('requires the owner and matching version, then removes employee-owned history', async () => {
    const now = new Date('2026-12-08T03:00:00Z')
    let state = seed(now)
    const employee = state.Employees.find((row) => row.id === 'employee-1')
    if (!employee) throw new Error('Missing test employee')
    const meta = { id: 'stock-test', version: 1, createdAt: now.toISOString(), updatedAt: now.toISOString() }
    const shift = state.Shifts[0]
    const ingredient = state.Ingredients[0]
    if (!shift || !ingredient) throw new Error('Missing stock fixture')
    state.StockReports.push({
      ...meta,
      shiftId: shift.id,
      employeeId: employee.id,
      date: shift.date,
      reviewedBy: employee.id,
    })
    state.StockReportDetails.push({
      ...meta,
      id: 'line-test',
      reportId: meta.id,
      ingredientId: ingredient.id,
      quantity: 3,
      good: true,
      note: '',
      status: 'ENOUGH',
      reviewedBy: employee.id,
    })
    state.InventoryDocuments.push({
      ...meta,
      id: 'doc-test',
      docType: 'WASTE',
      status: 'PENDING_REVIEW',
      docDate: shift.date,
      actorId: employee.id,
      note: '',
      lines: [{ ingredientId: ingredient.id, reviewedBy: employee.id }],
    })
    state.InventoryMovements.push({
      ...meta,
      id: 'movement-test',
      txId: 'tx-test',
      itemId: ingredient.id,
      movementType: 'ADJUSTMENT',
      qtyBefore: 2,
      qtyDelta: 1,
      qtyAfter: 3,
      unit: 'g',
      unitCost: null,
      totalCost: null,
      costStatus: 'UNKNOWN',
      actorId: employee.id,
      reason: '',
      documentId: 'doc-test',
    })
    const unrelatedAttendance = state.Attendance.filter((row) => row.employeeId !== employee.id)
    const repository = coordinated(
      async () => state,
      async (next) => {
        state = next
      },
    )
    const app = createApi({ repository, mode: 'demo', clock: () => now })
    const call = (actor: string, id: string, version: number) =>
      app.request(`/api/v1/account-delete/${id}`, {
        method: 'POST',
        headers: { Authorization: `Bearer demo-${actor}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ version }),
      })
    expect((await call('manager', employee.id, employee.version)).status).toBe(403)
    expect((await call('owner', 'owner', 1)).status).toBe(400)
    expect((await call('owner', employee.id, employee.version + 1)).status).toBe(409)
    expect(state.Employees.some((row) => row.id === employee.id)).toBe(true)
    expect((await call('owner', employee.id, employee.version)).status).toBe(200)
    expect(state.Employees.some((row) => row.id === employee.id)).toBe(false)
    for (const table of [
      'Devices',
      'ShiftRegistrations',
      'Attendance',
      'AttendanceRequests',
      'SalaryRates',
      'PayrollDetails',
      'PayrollTransactions',
      'ChecklistResults',
      'Notifications',
      'Operations',
    ] as const)
      expect(
        state[table].some((row) => row.employeeId === employee.id),
        table,
      ).toBe(false)
    expect(state.Attendance).toEqual(unrelatedAttendance)
    expect(state.StockReports.find((row) => row.id === 'stock-test')).toMatchObject({ employeeId: 'system' })
    expect(state.StockReports.find((row) => row.id === 'stock-test')).not.toHaveProperty('reviewedBy')
    expect(state.StockReportDetails.find((row) => row.id === 'line-test')).toMatchObject({
      reportId: 'stock-test',
    })
    expect(state.StockReportDetails.find((row) => row.id === 'line-test')).not.toHaveProperty('reviewedBy')
    expect(state.InventoryDocuments.find((row) => row.id === 'doc-test')).toMatchObject({
      actorId: 'system',
      lines: [{ ingredientId: ingredient.id }],
    })
    expect(state.InventoryMovements.find((row) => row.id === 'movement-test')).toMatchObject({
      actorId: 'system',
      qtyAfter: 3,
    })
    expect(
      auditV4Database(state).fkMismatches.filter((message) =>
        message.includes('StockReports.employeeId=system'),
      ),
    ).toEqual([])
    expect(
      (await app.request('/api/v1/workspace', { headers: { Authorization: 'Bearer demo-employee-1' } }))
        .status,
    ).toBe(403)
  })

  it('does not commit deletion if removing the Firebase account fails', async () => {
    let state = seed()
    const owner = state.Employees.find((row) => row.id === 'owner')
    const employee = state.Employees.find((row) => row.id === 'employee-1')
    if (!owner || !employee) throw new Error('Missing test employee')
    owner.uid = 'owner-uid'
    employee.uid = 'employee-uid'
    employee.avatarUrl = '/api/v1/uploads/private-avatar'
    const remove = vi.fn(async () => {})
    const removeEmployeeIdentity = vi.fn(async () => {
      throw new Error('Firebase unavailable')
    })
    const repository = coordinated(
      async () => state,
      async (next) => {
        state = next
      },
    )
    const app = createApi({
      repository,
      mode: 'production',
      identity: { apiKey: 'test' },
      verify: async (token) => token,
      removeEmployeeIdentity,
      uploads: { save: async () => '', load: async () => null, remove },
    })
    const response = await app.request(`/api/v1/account-delete/${employee.id}`, {
      method: 'POST',
      headers: { Authorization: 'Bearer owner-uid', 'Content-Type': 'application/json' },
      body: JSON.stringify({ version: employee.version }),
    })
    expect(response.status).toBe(503)
    expect(removeEmployeeIdentity).toHaveBeenCalledWith('employee-uid')
    expect(remove).not.toHaveBeenCalled()
    expect(state.Employees.some((row) => row.id === employee.id)).toBe(true)
  })

  it('deletes Firebase identities and accepts an already deleted account for retry', async () => {
    const google = new GoogleClient({
      SHEETS_ID: 's',
      GOOGLE_CLIENT_EMAIL: 'mock',
      GOOGLE_PRIVATE_KEY: 'mock',
    })
    const request = vi
      .spyOn(google, 'request')
      .mockResolvedValueOnce(Response.json({}))
      .mockResolvedValueOnce(Response.json({ error: { message: 'USER_NOT_FOUND' } }, { status: 400 }))
      .mockResolvedValueOnce(Response.json({ error: { message: 'PERMISSION_DENIED' } }, { status: 403 }))
    await google.removeEmployeeIdentity('project', 'user-1')
    expect(request).toHaveBeenCalledWith(
      'https://identitytoolkit.googleapis.com/v1/projects/project/accounts:delete',
      expect.objectContaining({ method: 'POST', body: JSON.stringify({ localId: 'user-1' }) }),
    )
    await expect(google.removeEmployeeIdentity('project', 'user-1')).resolves.toBeUndefined()
    await expect(google.removeEmployeeIdentity('project', 'user-1')).rejects.toThrow()
  })

  it('removes private uploaded images and preserves images used by other employees', async () => {
    let state = seed()
    const employee = state.Employees.find((row) => row.id === 'employee-1')
    const owner = state.Employees.find((row) => row.id === 'owner')
    if (!employee || !owner) throw new Error('Missing test employee')
    employee.avatarUrl = '/api/v1/uploads/private-avatar'
    const shift = state.Shifts[0]
    const item = state.ChecklistItems[0]
    if (!shift || !item) throw new Error('Missing checklist fixture')
    const metadata = { version: 1, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }
    state.ChecklistResults.push({
      ...metadata,
      id: 'target-photo',
      shiftId: shift.id,
      itemId: item.id,
      employeeId: employee.id,
      status: 'DONE',
      note: '',
      evidenceUrl: '/api/v1/uploads/shared-photo',
    })
    state.ChecklistResults.push({
      ...metadata,
      id: 'owner-photo',
      shiftId: shift.id,
      itemId: item.id,
      employeeId: owner.id,
      status: 'DONE',
      note: '',
      evidenceUrl: '/api/v1/uploads/shared-photo',
    })
    const remove = vi.fn(async () => {})
    const repository = coordinated(
      async () => state,
      async (next) => {
        state = next
      },
    )
    const app = createApi({
      repository,
      mode: 'demo',
      uploads: { save: async () => '', load: async () => null, remove },
    })
    const response = await app.request(`/api/v1/account-delete/${employee.id}`, {
      method: 'POST',
      headers: { Authorization: 'Bearer demo-owner', 'Content-Type': 'application/json' },
      body: JSON.stringify({ version: employee.version }),
    })
    expect(response.status).toBe(200)
    expect(remove).toHaveBeenCalledExactlyOnceWith('private-avatar')
    expect(state.ChecklistResults.some((row) => row.id === 'owner-photo')).toBe(true)
  })
})
