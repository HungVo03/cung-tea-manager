import { describe, expect, it } from 'vitest'
import { createApi } from '../apps/api/src/api'
import { coordinated } from '../apps/api/src/repository'
import { seed } from '../apps/api/src/seed'
import { stockTemplateOpensAt } from '../packages/contracts/src/index'
import {
  decodeV4SheetRow,
  encodeV4SheetRow,
  encodeV4SettingsRow,
  upgradeHeaders,
  v25Sheets,
} from '../apps/api/src/infrastructure/google'

describe('T126 mẫu kiểm kê', () => {
  it('chỉ chủ quán cấu hình; chặn trước giờ và lưu báo cáo riêng cho mỗi mẫu', async () => {
    let now = new Date('2026-12-09T03:00:00.000Z') // 10:00 tại Việt Nam
    let db = seed(now)
    const shift = db.Shifts[0]
    shift.date = '2026-12-09'
    shift.startsAt = '2026-12-09T01:00:00.000Z'
    shift.endsAt = '2026-12-09T12:00:00.000Z'
    db.StockReports = db.StockReports.filter((report) => report.shiftId !== shift.id)
    if (
      !db.ShiftRegistrations.some(
        (r) => r.shiftId === shift.id && r.employeeId === 'employee-1' && r.status === 'CONFIRMED',
      )
    ) {
      db.ShiftRegistrations.push({
        id: 't126-reg',
        version: 1,
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
        shiftId: shift.id,
        employeeId: 'employee-1',
        status: 'CONFIRMED',
      })
    }
    const repo = coordinated(
      async () => db,
      async (next) => {
        db = next
      },
    )
    const app = createApi({ repository: repo, mode: 'demo', clock: () => now })
    const ingredients = db.Ingredients.filter((x) => x.active).slice(0, 2)
    const templates = [
      { id: 'opening', name: 'Kiểm đầu ca', openTime: '09:00', ingredientIds: [ingredients[0].id] },
      { id: 'closing', name: 'Kiểm cuối ca', openTime: '17:00', ingredientIds: [ingredients[1].id] },
    ]
    const config = (actor: string) =>
      app.request('/api/v1/stock-count-templates', {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${actor}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ version: db.Settings[0].version, templates }),
      })
    expect((await config('demo-employee-1')).status).toBe(403)
    expect((await config('demo-owner')).status).toBe(200)
    const staffWorkspace = (await (
      await app.request('/api/v1/workspace', { headers: { Authorization: 'Bearer demo-employee-1' } })
    ).json()) as { data: { stockCountTemplates: unknown } }
    expect(staffWorkspace.data.stockCountTemplates).toEqual(templates)
    const missingTemplate = await app.request('/api/v1/stock-reports', {
      method: 'POST',
      headers: { Authorization: 'Bearer demo-employee-1', 'Content-Type': 'application/json' },
      body: JSON.stringify({ shiftId: shift.id, reportStatus: 'DRAFT', items: [] }),
    })
    expect(missingTemplate.status).toBe(400)
    const send = (templateId: string, ingredientId: string, status = 'SUBMITTED') =>
      app.request('/api/v1/stock-reports', {
        method: 'POST',
        headers: { Authorization: 'Bearer demo-employee-1', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shiftId: shift.id,
          templateId,
          reportStatus: status,
          items: [{ ingredientId, quantity: 10, good: true, note: '' }],
        }),
      })
    expect((await send('closing', ingredients[1].id, 'DRAFT')).status).toBe(409)
    expect((await send('opening', ingredients[1].id)).status).toBe(409)
    expect((await send('opening', ingredients[0].id, 'DRAFT')).status).toBe(200)
    const blockedDelete = await app.request('/api/v1/stock-count-templates', {
      method: 'PATCH',
      headers: { Authorization: 'Bearer demo-owner', 'Content-Type': 'application/json' },
      body: JSON.stringify({ version: db.Settings[0].version, templates: [templates[1]] }),
    })
    expect(blockedDelete.status).toBe(409)
    expect((await send('opening', ingredients[0].id)).status).toBe(200)
    now = new Date('2026-12-09T10:00:00.000Z') // 17:00
    expect((await send('closing', ingredients[1].id)).status).toBe(200)
    const reports = db.StockReports.filter((r) => r.shiftId === shift.id && r.employeeId === 'employee-1')
    expect(reports.map((r) => r.templateId).sort()).toEqual(['closing', 'opening'])
    expect(db.InventoryMovements).toHaveLength(0)
    expect((await send('closing', ingredients[1].id)).status).toBe(409)
    const blockedPending = await app.request('/api/v1/stock-count-templates', {
      method: 'PATCH',
      headers: { Authorization: 'Bearer demo-owner', 'Content-Type': 'application/json' },
      body: JSON.stringify({ version: db.Settings[0].version, templates: [templates[1]] }),
    })
    expect(blockedPending.status).toBe(409)
    const opening = db.StockReports.find(
      (report) => report.shiftId === shift.id && report.templateId === 'opening',
    )
    if (!opening) throw new Error('Thiếu báo cáo đầu ca')
    const openingDetails = db.StockReportDetails.filter((detail) => detail.reportId === opening.id)
    const review = await app.request(`/api/v1/stock-report-reviews/${opening.id}`, {
      method: 'POST',
      headers: { Authorization: 'Bearer demo-owner', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        version: opening.version,
        action: 'APPROVE',
        lines: openingDetails.map((line) => ({
          id: line.id,
          quantity: line.quantity,
          itemVersion: db.Ingredients.find((item) => item.id === line.ingredientId)?.version,
        })),
      }),
    })
    expect(review.status).toBe(200)
    const removed = await app.request('/api/v1/stock-count-templates', {
      method: 'PATCH',
      headers: { Authorization: 'Bearer demo-owner', 'Content-Type': 'application/json' },
      body: JSON.stringify({ version: db.Settings[0].version, templates: [templates[1]] }),
    })
    expect(removed.status).toBe(200)
    const historicalItem = db.Ingredients.find((item) => item.id === ingredients[0].id)
    if (!historicalItem) throw new Error('Thiếu mặt hàng')
    historicalItem.active = false
    historicalItem.staffCountEnabled = false
    historicalItem.averageUnitCost = 12345
    const history = (await (
      await app.request('/api/v1/workspace', { headers: { Authorization: 'Bearer demo-employee-1' } })
    ).json()) as {
      data: {
        ingredients: Array<{ id: string; averageUnitCost?: number }>
        reports: Array<{ templateName?: string }>
      }
    }
    expect(history.data.ingredients.find((item) => item.id === ingredients[0].id)).toMatchObject({
      id: ingredients[0].id,
    })
    expect(
      history.data.ingredients.find((item) => item.id === ingredients[0].id)?.averageUnitCost,
    ).toBeUndefined()
    expect(history.data.reports.some((report) => report.templateName === 'Kiểm đầu ca')).toBe(true)
  })

  it('tính giờ mẫu sau nửa đêm cho ca qua đêm theo giờ Việt Nam', () => {
    const shift = {
      date: '2026-12-09',
      startsAt: '2026-12-09T15:00:00.000Z',
      endsAt: '2026-12-09T20:00:00.000Z',
    }
    expect(stockTemplateOpensAt({ openTime: '01:00' }, shift)).toBe('2026-12-09T18:00:00.000Z')
    expect(stockTemplateOpensAt({ openTime: '09:00' }, shift)).toBe('2026-12-09T02:00:00.000Z')
  })

  it('giữ tên và mã mẫu khi lưu báo cáo, có thể nâng cấp schema cũ', () => {
    const db = seed(new Date('2026-12-09T03:00:00Z'))
    const report = { ...db.StockReports[0], templateId: 'opening', templateName: 'Kiểm đầu ca' }
    const sheet = v25Sheets.find((entry) => entry.title === 'StockReports')
    if (!sheet) throw new Error('Thiếu bảng báo cáo')
    const previous = sheet.headers.filter((header) => header !== 'templateId' && header !== 'templateName')
    expect(upgradeHeaders(sheet, previous)).toEqual(sheet.headers)
    expect(
      decodeV4SheetRow(
        'StockReports',
        encodeV4SheetRow('StockReports', report, sheet.headers),
        sheet.headers,
      ),
    ).toMatchObject(report)
    const templates = [
      { id: 'opening', name: 'Kiểm đầu ca', openTime: '09:00', ingredientIds: [db.Ingredients[0].id] },
    ]
    expect(
      encodeV4SettingsRow(['key', 'value', 'valueType', 'meaning'], 'stockCountTemplates', templates, ''),
    ).toEqual(['stockCountTemplates', JSON.stringify(templates), 'json-string', ''])
  })
})
