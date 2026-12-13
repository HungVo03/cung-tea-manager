import { describe, expect, it } from 'vitest'
import { createApi } from '../apps/api/src/api'
import { coordinated } from '../apps/api/src/repository'
import { seed } from '../apps/api/src/seed'

describe('T126 mẫu kiểm kê', () => {
  it('chỉ chủ quán cấu hình; chặn trước giờ và lưu báo cáo riêng cho mỗi mẫu', async () => {
    let now = new Date('2026-12-09T03:00:00.000Z') // 10:00 tại Việt Nam
    let db = seed(now)
    const shift = db.Shifts[0]
    db.StockReports = db.StockReports.filter((report) => report.shiftId !== shift.id)
    if (!db.ShiftRegistrations.some((r) => r.shiftId === shift.id && r.employeeId === 'employee-1' && r.status === 'CONFIRMED')) {
      db.ShiftRegistrations.push({ id: 't126-reg', version: 1, createdAt: now.toISOString(), updatedAt: now.toISOString(), shiftId: shift.id, employeeId: 'employee-1', status: 'CONFIRMED' })
    }
    const repo = coordinated(async () => db, async (next) => { db = next })
    const app = createApi({ repository: repo, mode: 'demo', clock: () => now })
    const ingredients = db.Ingredients.filter((x) => x.active).slice(0, 2)
    const templates = [
      { id: 'opening', name: 'Kiểm đầu ca', openTime: '09:00', ingredientIds: [ingredients[0].id] },
      { id: 'closing', name: 'Kiểm cuối ca', openTime: '17:00', ingredientIds: [ingredients[1].id] },
    ]
    const config = (actor: string) => app.request('/api/v1/stock-count-templates', { method: 'PATCH', headers: { Authorization: `Bearer ${actor}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ version: db.Settings[0].version, templates }) })
    expect((await config('demo-employee-1')).status).toBe(403)
    expect((await config('demo-owner')).status).toBe(200)
    const send = (templateId: string, ingredientId: string, status = 'SUBMITTED') => app.request('/api/v1/stock-reports', { method: 'POST', headers: { Authorization: 'Bearer demo-employee-1', 'Content-Type': 'application/json' }, body: JSON.stringify({ shiftId: shift.id, templateId, reportStatus: status, items: [{ ingredientId, quantity: 10, good: true, note: '' }] }) })
    expect((await send('closing', ingredients[1].id, 'DRAFT')).status).toBe(409)
    expect((await send('opening', ingredients[1].id)).status).toBe(409)
    expect((await send('opening', ingredients[0].id)).status).toBe(200)
    now = new Date('2026-12-09T10:00:00.000Z') // 17:00
    expect((await send('closing', ingredients[1].id)).status).toBe(200)
    const reports = db.StockReports.filter((r) => r.shiftId === shift.id && r.employeeId === 'employee-1')
    expect(reports.map((r) => r.templateId).sort()).toEqual(['closing', 'opening'])
    expect(db.InventoryMovements).toHaveLength(0)
    expect((await send('closing', ingredients[1].id)).status).toBe(409)
  })
})
