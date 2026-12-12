import { type Tables, permissions } from '../../../packages/contracts/src/index.ts'
import {
  addDays,
  attendanceTotals,
  calculatePayroll,
  classify,
  empty,
  localInstant,
  metadata,
  monthlyPayrollBounds,
  shiftBounds,
  vietnamDay,
} from './domain.ts'

export function seed(clock = new Date()): Tables {
  const db = empty()
  const today = vietnamDay(clock)
  const now = clock.toISOString()
  const record = (id: string) => metadata(id, now)
  db.Settings.push({
    ...record('store'),
    name: 'Cưng Tea',
    address: 'Quận 3, TP. Hồ Chí Minh',
    lateGrace: 5,
    registrationDays: 7,
    checkoutReminder: true,
    autoSchedule: true,
    gpsEnabled: false,
    networkEnabled: false,
    latitude: 10.78,
    longitude: 106.69,
    radius: 50,
    allowedIps: [],
    lateCancelHours: 2,
    openTime: '08:00',
    closeTime: '22:00',
  })
  db.Roles.push(
    ...(['OWNER', 'MANAGER', 'EMPLOYEE'] as const).map((code, index) => ({
      ...record(code),
      code,
      name: ['Chủ quán', 'Quản lý', 'Nhân viên'][index],
    })),
  )
  db.Permissions.push(
    ...permissions.map((key) => ({
      ...record(`manager_${key}`),
      role: 'MANAGER' as const,
      key,
      enabled: key !== 'settings' && key !== 'settings.roles' && key !== 'settings.backup',
    })),
  )
  const employees = [
    'Linh Nguyễn',
    'Hà Trần',
    'Phúc Lê',
    'An Nguyễn',
    'Minh Trần',
    'Vy Lê',
    'Lan Phạm',
    'Tuấn Vũ',
    'Ngọc Đỗ',
    'Bảo Hồ',
    'Hân Võ',
    'Quân Mai',
    'Hương Phan',
    'Khánh Vũ',
    'My Lương',
  ]
  const ids = ['owner', 'manager', 'manager-2', ...Array.from({ length: 12 }, (_, i) => `employee-${i + 1}`)]
  employees.forEach((name, i) => {
    const id = ids[i]
    db.Employees.push({
      ...record(id),
      code: `NV${String(i + 1).padStart(3, '0')}`,
      name,
      email: `${id}@cungtea.example`,
      phone: '',
      role: i === 0 ? 'OWNER' : i < 3 ? 'MANAGER' : 'EMPLOYEE',
      active: true,
    })
    db.SalaryRates.push({
      ...record(`rate_${id}`),
      employeeId: id,
      effective: addDays(today, -60),
      hourly: i < 3 ? 38000 : 24000 + (i % 4) * 2000,
    })
  })
  const blocks = [
    ['Ca sáng', '08:00', '12:00'],
    ['Ca chiều', '12:00', '17:00'],
    ['Ca tối', '17:00', '22:00'],
  ]
  const tasks = [
    ['Vệ sinh quầy pha chế', 'Kiểm tra dụng cụ', 'Lau bàn ghế'],
    ['Vệ sinh máy móc', 'Vệ sinh khu vực khách', 'Kiểm tra dụng cụ'],
    ['Đổ rác', 'Vệ sinh quầy pha chế', 'Kiểm tra công việc cuối ca'],
  ]
  blocks.forEach(([name, start, end], i) => {
    db.ShiftTemplates.push({ ...record(`template-${i}`), name, start, end, capacity: 4, active: true })
    db.ChecklistTemplates.push({
      ...record(`check-${i}`),
      templateId: `template-${i}`,
      name: `Vệ sinh ${name.toLowerCase()}`,
      active: true,
    })
    tasks[i].forEach((task, j) => {
      db.ChecklistItems.push({
        ...record(`item-${i}-${j}`),
        checklistId: `check-${i}`,
        name: task,
        active: true,
        order: j + 1,
      })
    })
  })
  const ingredients = [
    'Trân châu đen',
    'Sữa tươi',
    'Bột matcha',
    'Trà ô long',
    'Trà đen',
    'Trà lài',
    'Sữa đặc',
    'Đường nâu',
    'Đường trắng',
    'Kem béo',
    'Thạch dừa',
    'Thạch cà phê',
    'Pudding trứng',
    'Dâu tây',
    'Chanh vàng',
    'Siro đào',
    'Siro vải',
    'Hạt chia',
    'Bột cacao',
    'Trân châu trắng',
  ]
  ingredients.forEach((name, i) => {
    db.Ingredients.push({
      ...record(`ingredient-${i}`),
      name,
      group: i >= 10 ? 'Topping & trái cây' : i >= 3 && i <= 5 ? 'Trà' : 'Pha chế',
      unit: i === 1 ? 'lít' : 'kg',
      minimum: (i % 3) + 1,
      active: true,
      order: i + 1,
    })
  })
  for (let offset = -14; offset <= 14; offset++) {
    const date = addDays(today, offset)
    db.ShiftTemplates.forEach((t, i) => {
      const id = `${date}-${i}`
      const shift = {
        ...record(id),
        templateId: t.id,
        name: t.name,
        date,
        ...shiftBounds(date, t.start, t.end),
        capacity: t.capacity,
        opensAt: localInstant(addDays(date, -14), '00:00'),
        closesAt: localInstant(date, t.start),
      }
      db.Shifts.push(shift)
      const headcount =
        offset < 0 ? 2 + ((offset + 14 + i) % 3) : offset === 0 ? [3, 2, 4][i] : offset === 1 ? 2 : 1
      for (let j = 0; j < headcount; j++) {
        const employeeId =
          offset === 0 && i === 0 && j === 0 ? 'employee-1' : ids[3 + ((i * 4 + j + Math.abs(offset)) % 12)]
        if (db.ShiftRegistrations.some((r) => r.shiftId === id && r.employeeId === employeeId)) continue
        db.ShiftRegistrations.push({
          ...record(`reg_${id}_${j}`),
          employeeId,
          shiftId: id,
          status: 'CONFIRMED',
        })
        if (offset < 0 || (offset === 0 && j < headcount - 1 && employeeId !== 'employee-1')) {
          const delay = j === 0 && (offset + i) % 3 === 0 ? 13 : 0
          const inAt = new Date(Date.parse(shift.startsAt) + delay * 60000).toISOString()
          const outAt = offset === 0 ? null : shift.endsAt
          db.Attendance.push({
            ...record(`att_${id}_${j}`),
            employeeId,
            shiftId: id,
            inAt,
            outAt,
            breakMinutes: 0,
            ...attendanceTotals(shift, inAt, outAt, 0, 5),
          })
        }
      }
      if (offset < 0 || (offset === 0 && i < 2)) {
        const employeeId = db.ShiftRegistrations.find((r) => r.shiftId === id)?.employeeId ?? 'employee-1'
        tasks[i].forEach((_, j) => {
          if (offset < 0 || j === 0)
            db.ChecklistResults.push({
              ...record(`result_${id}_${j}`),
              shiftId: id,
              itemId: `item-${i}-${j}`,
              employeeId,
              status: 'DONE',
              note: '',
            })
        })
        if ((offset < 0 && i === 0) || (offset === 0 && i === 1)) {
          const reportId = `report_${id}`
          db.StockReports.push({ ...record(reportId), shiftId: id, employeeId, date })
          db.Ingredients.forEach((item, j) => {
            const quantity = j === 0 ? 0 : j < 3 ? item.minimum : 9
            db.StockReportDetails.push({
              ...record(`${reportId}_${j}`),
              reportId,
              ingredientId: item.id,
              quantity,
              good: true,
              note: '',
              status: classify(quantity, item.minimum, true),
              quantityStatus: classify(quantity, item.minimum, true) as 'ENOUGH' | 'LOW' | 'OUT',
            })
          })
        }
      }
    })
  }
  for (const [index, entry] of db.Attendance.filter((x) => x.outAt && x.late > 0)
    .slice(-3)
    .entries()) {
    if (!entry.outAt) continue
    db.AttendanceRequests.push({
      ...record(`request-${index}`),
      employeeId: entry.employeeId,
      attendanceId: entry.id,
      inAt: new Date(Date.parse(entry.inAt) - 13 * 60000).toISOString(),
      outAt: entry.outAt,
      breakMinutes: 0,
      reason: 'Cần cập nhật lại giờ vào ca',
      status: 'PENDING',
    })
  }
  const currentMonth = monthlyPayrollBounds(today)
  const previousMonth = monthlyPayrollBounds(addDays(currentMonth.from, -1))
  db.PayrollPeriods.push(
    {
      ...record('pay-previous'),
      name: 'Kỳ lương đã thanh toán',
      ...previousMonth,
      status: 'PAID',
    },
    {
      ...record('pay-current'),
      name: `Tháng ${currentMonth.from.slice(5, 7)}/${currentMonth.from.slice(0, 4)}`,
      ...currentMonth,
      status: 'ESTIMATED',
    },
  )
  db.PayrollDetails.push(...calculatePayroll(db, db.PayrollPeriods[0]))
  for (const employeeId of ids) {
    db.Notifications.push({
      ...record(`welcome_${employeeId}`),
      employeeId,
      title: 'Lịch làm tuần này đã mở',
      body: 'Kiểm tra lịch và đăng ký ca phù hợp.',
      page: 'shifts',
      read: false,
    })
    if (employeeId.startsWith('manager') || employeeId === 'owner')
      db.Notifications.push({
        ...record(`stock_${employeeId}`),
        employeeId,
        title: 'Nguyên liệu cần bổ sung',
        body: 'Trân châu đen đã hết. Sữa tươi và bột matcha sắp hết.',
        page: 'work',
        read: false,
      })
  }
  return db
}
