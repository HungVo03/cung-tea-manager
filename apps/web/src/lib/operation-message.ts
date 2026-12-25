type Method = 'POST' | 'PATCH' | 'DELETE'
type Shift = { id: string; name: string; date: string }

const labels: Record<string, string> = {
  me: 'thông tin cá nhân',
  employees: 'nhân viên',
  roles: 'phân quyền',
  'shift-templates': 'mẫu ca',
  shifts: 'ca làm',
  'shift-registrations': 'đăng ký ca',
  'attendance-events': 'chấm công',
  'attendance-approvals': 'giờ công',
  'attendance-requests': 'giải trình giờ công',
  'salary-rates': 'mức lương',
  'payroll-periods': 'kỳ lương',
  'payroll-advances': 'tạm ứng lương',
  'payroll-confirm': 'kỳ lương',
  'payroll-supplements': 'điều chỉnh lương',
  'payroll-payments': 'thanh toán lương',
  'payslip-disputes': 'đối soát phiếu lương',
  checklists: 'mẫu checklist',
  'checklist-results': 'công việc checklist',
  ingredients: 'nguyên liệu',
  'catalog-create': 'mặt hàng',
  'inventory-adjustments': 'tồn kho',
  'inventory-reversals': 'giao dịch kho',
  'inventory-receipts': 'phiếu nhập kho',
  'inventory-receipt-confirm': 'phiếu nhập kho',
  'inventory-batches': 'lô hàng',
  'production-orders': 'mẻ sản xuất',
  'inventory-waste': 'hao hụt kho',
  recipes: 'công thức',
  'stock-reports': 'báo cáo kiểm kê',
  'stock-report-reviews': 'báo cáo kiểm kê',
  'stock-count-config': 'danh sách kiểm kê',
  'stock-count-templates': 'mẫu kiểm kê',
  'stock-batches': 'nguyên liệu',
  notifications: 'thông báo',
  devices: 'thiết bị',
  settings: 'thiết lập',
  jobs: 'quy tắc tự động',
  restore: 'dữ liệu',
  'demo-reset': 'dữ liệu demo',
  sessions: 'phiên đăng nhập',
}

export function operationMessage(path: string, method: Method, body: unknown, shifts: Shift[] = []) {
  const [resource, id] = path.split('/')
  const payload = body && typeof body === 'object' ? (body as Record<string, unknown>) : {}
  if (resource === 'attendance-requests' && method === 'POST') {
    const shift = shifts.find((item) => item.id === payload.shiftId)
    const date = shift?.date.split('-').reverse().slice(0, 2).join('/')
    return {
      title: 'Gửi giải trình thành công!',
      message: shift
        ? `Yêu cầu giải trình ${shift.name.toLocaleLowerCase('vi')} ${date} đã được gửi đến quản lý.`
        : 'Yêu cầu giải trình giờ công đã được gửi đến quản lý.',
    }
  }
  if (resource === 'notifications' && payload.kind) {
    return {
      title: 'Đã gửi nhắc nhở!',
      message:
        payload.kind === 'checklist'
          ? 'Đã gửi thông báo nhắc làm checklist cho nhân viên trong ca.'
          : 'Đã gửi thông báo nhắc kiểm kê cho nhân viên trong ca.',
    }
  }
  if (resource === 'notifications' && method === 'PATCH')
    return {
      title: 'Đã cập nhật thông báo',
      message: id === 'all' ? 'Đã đánh dấu tất cả thông báo là đã đọc.' : 'Đã đánh dấu thông báo là đã đọc.',
    }
  const label =
    resource === 'checklists' &&
    ((typeof payload.daily === 'boolean' && payload.daily) || (id?.startsWith('daily-') ?? false))
      ? 'việc riêng ngày'
      : (labels[resource] ?? 'thông tin')
  if (
    method === 'PATCH' &&
    ['shift-registrations', 'attendance-requests', 'checklist-results', 'stock-report-reviews'].includes(
      resource,
    )
  ) {
    if (payload.status === 'APPROVED' || payload.status === 'DONE')
      return { title: 'Duyệt thành công!', message: `Đã duyệt ${label}.` }
    if (payload.status === 'REJECTED') return { title: 'Đã từ chối', message: `Đã từ chối ${label}.` }
    if (payload.status === 'REWORK')
      return { title: 'Đã yêu cầu làm lại', message: 'Đã yêu cầu nhân viên làm lại công việc checklist.' }
  }
  const verb = method === 'DELETE' ? 'Đã xóa' : method === 'PATCH' || id ? 'Đã cập nhật' : 'Đã lưu'
  return { title: `${verb} thành công!`, message: `${verb} ${label}.` }
}
