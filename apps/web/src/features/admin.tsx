import { lazy, Suspense, useEffect, useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  Bell,
  BarChart3,
  Database,
  Settings2,
  UsersRound,
  ReceiptText,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Download,
  HardDrive,
  Info,
  LocateFixed,
  LogOut,
  PackagePlus,
  Pencil,
  Plus,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Wifi,
} from 'lucide-react'
import {
  checklistApplies,
  checklistDue,
  defaultAutomationRules,
  isDailyChecklist,
  type AutomationRule,
  type Dashboard,
  type Tables,
} from '../../../../packages/contracts/src/index'
import { permissionParent, type permissions } from '../../../../packages/contracts/src/permissions'
import { BrandSoundPreviewCard } from '../components/brand-sound-card'
import { SegmentedTabs, SwitchControl } from '../components/lucian'
import { Badge, Button, Dialog, Empty, Field, Panel, SectionTitle, Tabs, values } from '../components/ui'
import { KhoV25Section } from './inventory-v25'
import {
  addDays,
  api,
  can,
  date,
  download,
  money,
  number,
  staffName,
  time,
  uploadImage,
  type Right,
} from '../lib/client'
import type { PushConfig } from '../lib/push'
import { FormActions, StockReports, useForm, type PageProps } from './operations'
import { Profile, usePushDevice } from './profile'

const ReportHoursChart = lazy(() =>
  import('./report-hours-chart').then((m) => ({ default: m.ReportHoursChart })),
)

export { Profile }
const rightLabels: Record<(typeof permissions)[number], string> = {
  employees: 'Nhân viên',
  shifts: 'Ca làm',
  attendance: 'Chấm công',
  payroll: 'Tiền lương',
  work: 'Công việc',
  settings: 'Cấu hình và tự động hóa',
  reports: 'Báo cáo',
  'employees.create': 'Thêm nhân viên',
  'employees.edit': 'Sửa nhân viên',
  'employees.lock': 'Khóa nhân viên',
  'shifts.edit': 'Tạo và sửa ca',
  'shifts.assign': 'Điều phối nhân viên',
  'attendance.approve': 'Duyệt điều chỉnh chấm công',
  'payroll.edit': 'Thiết lập lương',
  'payroll.confirm': 'Xác nhận và thanh toán lương',
  'work.edit': 'Thiết lập checklist',
  'work.review': 'Kiểm tra checklist',
  'ingredients.edit': 'Thiết lập nguyên liệu',
  'settings.roles': 'Phân quyền',
  'settings.backup': 'Sao lưu dữ liệu',
}
const permissionGroupList: { title: string; keys: (typeof permissions)[number][] }[] = [
  { title: 'Nhân viên', keys: ['employees', 'employees.create', 'employees.edit', 'employees.lock'] },
  { title: 'Ca làm', keys: ['shifts', 'shifts.edit', 'shifts.assign'] },
  { title: 'Chấm công', keys: ['attendance', 'attendance.approve'] },
  { title: 'Tiền lương', keys: ['payroll', 'payroll.edit', 'payroll.confirm'] },
  { title: 'Checklist & Nguyên liệu', keys: ['work', 'work.edit', 'work.review', 'ingredients.edit'] },
  { title: 'Báo cáo', keys: ['reports'] },
  { title: 'Hệ thống & Bảo mật', keys: ['settings', 'settings.roles', 'settings.backup'] },
]

export function Work(props: PageProps & { initialTab?: string }) {
  const { data, save } = props
  const legacyStock = props.initialTab === 'Báo cáo nguyên liệu'
  const [tab, setTab] = useState(legacyStock ? 'Nguyên liệu' : 'Checklist')
  const [catalog, setCatalog] = useState<'Mẫu checklist' | 'Danh mục nguyên liệu'>()
  const [bulkBusy, setBulkBusy] = useState(false)
  const [remindingShift, setRemindingShift] = useState('')
  const [edit, setEdit] = useState<Tables['Ingredients'][number] | 'new'>()
  const [template, setTemplate] = useState<Tables['ChecklistTemplates'][number] | 'new'>()
  const [templateCopy, setTemplateCopy] = useState<Tables['ChecklistTemplates'][number]>()
  const [itemDrafts, setItemDrafts] = useState<
    {
      uid: string
      name: string
      dueTime: string
      instructions?: string
      requiresReview: boolean
      requiresPhoto: boolean
    }[]
  >([])
  const [templateShiftFilter, setTemplateShiftFilter] = useState<string>('ALL')
  const [expandedTemplates, setExpandedTemplates] = useState<Record<string, boolean>>({})
  const [deleteTemplate, setDeleteTemplate] = useState<Tables['ChecklistTemplates'][number]>()
  const [deleteIngredient, setDeleteIngredient] = useState<Tables['Ingredients'][number]>()
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [templateError, setTemplateError] = useState('')
  const [reworkNotes, setReworkNotes] = useState<Record<string, string>>({})
  const [collapsedShifts, setCollapsedShifts] = useState<Record<string, boolean>>({})
  const [dailyTask, setDailyTask] = useState<Tables['ChecklistTemplates'][number] | 'new'>()
  const [dailyDate, setDailyDate] = useState(data.today)
  const [dailyShiftTemplateId, setDailyShiftTemplateId] = useState('')
  const [dailyName, setDailyName] = useState('')
  const [dailyAssignedEmployeeId, setDailyAssignedEmployeeId] = useState('')
  const [dailyDueTime, setDailyDueTime] = useState('')
  const [dailyInstructions, setDailyInstructions] = useState('')
  const [dailyRequiresReview, setDailyRequiresReview] = useState(false)
  const [dailyRequiresPhoto, setDailyRequiresPhoto] = useState(false)
  const [dailyError, setDailyError] = useState('')
  const [dailyBusy, setDailyBusy] = useState(false)
  const ingredient = edit === 'new' ? undefined : edit
  const current = template === 'new' ? undefined : template
  const formTemplate = current ?? templateCopy
  const newDraftUid = () => crypto.randomUUID()
  const close = () => {
    setEdit(undefined)
    setTemplate(undefined)
    setTemplateCopy(undefined)
    setTemplateError('')
    setDailyTask(undefined)
    setDailyError('')
  }
  const openDailyTask = (
    value: Tables['ChecklistTemplates'][number] | 'new',
    preferredTemplateId?: string,
  ) => {
    setDailyError('')
    if (value === 'new') {
      const targetDate = day
      const dayShifts = data.shifts.filter((x) => x.date === targetDate)
      const fallbackTemplateId =
        preferredTemplateId ??
        dayShifts[0]?.templateId ??
        data.templates.find((t) => t.active)?.id ??
        data.templates[0]?.id ??
        ''
      setDailyDate(targetDate)
      setDailyShiftTemplateId(fallbackTemplateId)
      setDailyName('')
      setDailyAssignedEmployeeId('')
      setDailyDueTime('')
      setDailyInstructions('')
      setDailyRequiresReview(false)
      setDailyRequiresPhoto(false)
      setDailyTask('new')
      return
    }
    const existingItem =
      data.items.find((x) => x.checklistId === value.id && x.active) ??
      data.items.find((x) => x.checklistId === value.id)
    setDailyDate(value.applyFrom ?? day)
    setDailyShiftTemplateId(value.templateId)
    setDailyName(existingItem?.name ?? value.name)
    setDailyAssignedEmployeeId(value.assignedEmployeeId ?? '')
    setDailyDueTime(existingItem?.dueTime ?? '')
    setDailyInstructions(existingItem?.instructions ?? '')
    setDailyRequiresReview(existingItem?.requiresReview ?? value.requiresReview ?? false)
    setDailyRequiresPhoto(existingItem?.requiresPhoto ?? value.requiresPhoto ?? false)
    setDailyTask(value)
  }
  const openTemplate = (value: Tables['ChecklistTemplates'][number] | 'new', copy = false) => {
    setTemplateError('')
    setTemplateCopy(copy && value !== 'new' ? value : undefined)
    if (value === 'new') {
      setItemDrafts([
        { uid: newDraftUid(), name: '', dueTime: '', requiresReview: false, requiresPhoto: false },
      ])
    } else {
      const existing = data.items
        .filter((x) => x.checklistId === value.id && x.active)
        .sort((a, b) => (a.order ?? 99999) - (b.order ?? 99999))
        .map((x) => ({
          uid: x.id,
          name: x.name,
          dueTime: x.dueTime ?? '',
          instructions: x.instructions,
          requiresReview: x.requiresReview ?? value.requiresReview ?? false,
          requiresPhoto: x.requiresPhoto ?? value.requiresPhoto ?? false,
        }))
      setItemDrafts(
        existing.length
          ? existing
          : [{ uid: newDraftUid(), name: '', dueTime: '', requiresReview: false, requiresPhoto: false }],
      )
    }
    setTemplate(copy ? 'new' : value)
  }
  const { busy, submit } = useForm(save, close)
  const [day, setDay] = useState(data.today)
  const shifts = data.shifts.filter((x) => x.date === day)
  const canEditWork = can(data, 'work.edit')
  const canReviewWork = can(data, 'work.review')
  const canEditIngredients = can(data, 'ingredients.edit')
  const canRestock = canEditIngredients || canEditWork

  const [batchOpen, setBatchOpen] = useState(false)
  const [batchMode, setBatchMode] = useState<'add' | 'set'>('add')
  const [batchFilter, setBatchFilter] = useState<'alerts' | 'all'>('alerts')
  const [batchSearch, setBatchSearch] = useState('')
  const [batchQuantities, setBatchQuantities] = useState<Record<string, string>>({})
  const [batchNote, setBatchNote] = useState('')
  const [batchBusy, setBatchBusy] = useState(false)

  const activeIngredients = data.ingredients.filter((i) => i.active)
  const latestStockByIngredient = new Map<string, Tables['StockReportDetails'][number]>()
  for (const detail of [...data.stock].sort(
    (a, b) => a.updatedAt.localeCompare(b.updatedAt) || a.createdAt.localeCompare(b.createdAt),
  )) {
    latestStockByIngredient.set(detail.ingredientId, detail)
  }
  const stockSummary = activeIngredients.reduce(
    (acc, ing) => {
      const snap = latestStockByIngredient.get(ing.id)
      const status = snap?.status ?? 'ENOUGH'
      if (status === 'OUT') acc.out += 1
      else if (status === 'LOW') acc.low += 1
      else if (status === 'BAD') acc.bad += 1
      else acc.enough += 1
      return acc
    },
    { out: 0, low: 0, bad: 0, enough: 0 },
  )
  const stockAlertTotal = stockSummary.out + stockSummary.low + stockSummary.bad

  const openBatchDialog = (onlyAlerts = stockAlertTotal > 0) => {
    setBatchMode('add')
    setBatchFilter(onlyAlerts && stockAlertTotal > 0 ? 'alerts' : 'all')
    setBatchSearch('')
    setBatchQuantities({})
    setBatchNote('')
    setBatchOpen(true)
  }
  const eligible = data.results.filter((r) => {
    if (r.status !== 'REVIEW' || r.note?.trim() || r.evidenceUrl) return false
    const shift = shifts.find((x) => x.id === r.shiftId)
    const item = data.items.find((x) => x.id === r.itemId && x.active)
    const checklist =
      item &&
      data.checklists.find((x) => x.id === item.checklistId && x.active && x.templateId === shift?.templateId)
    return !!(item && checklist && !(item.requiresPhoto ?? checklist.requiresPhoto))
  })
  const approveAll = async () => {
    setBulkBusy(true)
    try {
      for (const row of eligible) {
        await save(`checklist-results/${row.id}`, { version: row.version, status: 'DONE' }, 'PATCH')
      }
    } finally {
      setBulkBusy(false)
    }
  }
  const dayTasks = shifts.flatMap((shift) =>
    data.items
      .filter(
        (item) =>
          item.active && data.checklists.some((c) => c.id === item.checklistId && checklistApplies(c, shift)),
      )
      .map((item) => ({
        shift,
        item,
        result: data.results.find((r) => r.shiftId === shift.id && r.itemId === item.id),
      })),
  )
  const dayDone = dayTasks.filter(({ result }) => result?.status === 'DONE').length
  const dayReview = dayTasks.filter(({ result }) => result?.status === 'REVIEW').length
  const dayOverdue = dayTasks.filter(
    ({ shift, item, result }) =>
      item.dueTime &&
      checklistDue(shift, item.dueTime) <= data.now &&
      !['DONE', 'REVIEW'].includes(result?.status ?? ''),
  ).length
  const dayPercent = dayTasks.length ? Math.round((dayDone / dayTasks.length) * 100) : 0
  const activeChecklists = data.checklists.filter((c) => c.active && !isDailyChecklist(c))
  const archivedChecklists = data.checklists.filter((c) => !c.active && !isDailyChecklist(c))
  const shiftTemplateIds = new Set(shifts.map((s) => s.templateId))
  const unscheduledDaily = data.checklists.filter(
    (c) =>
      c.active &&
      isDailyChecklist(c) &&
      c.applyFrom === day &&
      c.applyTo === day &&
      !shiftTemplateIds.has(c.templateId),
  )
  const totalActiveChecklistItems = activeChecklists.reduce(
    (sum, c) => sum + data.items.filter((i) => i.active && i.checklistId === c.id).length,
    0,
  )
  const filteredChecklists =
    templateShiftFilter === 'ARCHIVED'
      ? archivedChecklists
      : activeChecklists.filter((c) => templateShiftFilter === 'ALL' || c.templateId === templateShiftFilter)
  return (
    <div className="stack">
      <div className="admin-work-tabs">
        {legacyStock ? (
          <Tabs tabs={['Checklist', 'Nguyên liệu']} current={tab} onChange={setTab} />
        ) : (
          <Tabs
            tabs={canEditWork ? ['Theo dõi ca', 'Danh sách mẫu'] : ['Theo dõi ca']}
            current={catalog === 'Mẫu checklist' ? 'Danh sách mẫu' : 'Theo dõi ca'}
            onChange={(next) => setCatalog(next === 'Danh sách mẫu' ? 'Mẫu checklist' : undefined)}
          />
        )}
        {legacyStock && tab === 'Checklist' && canEditWork && (
          <Button variant="secondary" size="sm" onClick={() => setCatalog('Mẫu checklist')}>
            Mẫu checklist
          </Button>
        )}
        {tab === 'Nguyên liệu' && (canRestock || canEditIngredients) && (
          <div className="actions">
            {canRestock && (
              <Button size="sm" onClick={() => openBatchDialog()}>
                <PackagePlus size={15} aria-hidden="true" /> Nhập mẻ mới
              </Button>
            )}
            {canEditIngredients && (
              <Button variant="secondary" size="sm" onClick={() => setCatalog('Danh mục nguyên liệu')}>
                Danh mục
              </Button>
            )}
          </div>
        )}
      </div>
      {tab === 'Checklist' && catalog !== 'Mẫu checklist' && (
        <div className="work-monitor tab-motion">
          <Panel className="work-progress">
            <SectionTitle
              title="Tiến độ checklist hôm nay"
              action={
                <div className="work-progress-controls">
                  <div className="work-day-nav">
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label="Ngày trước"
                      onClick={() => setDay(addDays(day, -1))}
                    >
                      <ChevronLeft size={16} />
                    </Button>
                    <input
                      type="date"
                      aria-label="Ngày checklist"
                      value={day}
                      onChange={(e) => setDay(e.target.value)}
                    />
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label="Ngày sau"
                      onClick={() => setDay(addDays(day, 1))}
                    >
                      <ChevronRight size={16} />
                    </Button>
                    {day !== data.today && (
                      <Button variant="secondary" size="sm" onClick={() => setDay(data.today)}>
                        Hôm nay
                      </Button>
                    )}
                  </div>
                  {canEditWork && data.templates.length > 0 && (
                    <Button size="sm" onClick={() => openDailyTask('new')}>
                      <Plus size={15} /> Thêm việc riêng ngày
                    </Button>
                  )}
                </div>
              }
            />
            <div className="work-progress-metrics">
              <div>
                <strong>{dayTasks.length}</strong>
                <span>Tổng việc</span>
              </div>
              <div className="done">
                <strong>{dayDone}</strong>
                <span>Đã xong</span>
              </div>
              <div className="review">
                <strong>{dayReview}</strong>
                <span>Chờ duyệt</span>
              </div>
              <div className="overdue">
                <strong>{dayOverdue}</strong>
                <span>Quá hạn</span>
              </div>
            </div>
            <div className="work-progress-total">
              Tổng hoàn thành: {dayDone}/{dayTasks.length} việc ({dayPercent}%)
            </div>
            <div className="fill-bar">
              <i style={{ width: `${dayPercent}%` }} />
            </div>
            {canReviewWork && eligible.length > 0 && (
              <Button disabled={bulkBusy} onClick={() => void approveAll()}>
                Duyệt tất cả ({eligible.length})
              </Button>
            )}
          </Panel>
          {!shifts.length && (
            <Panel>
              <Empty />
            </Panel>
          )}
          {shifts.map((s) => {
            const shiftTasks = data.items
              .filter(
                (i) =>
                  i.active && data.checklists.some((c) => c.id === i.checklistId && checklistApplies(c, s)),
              )
              .sort((a, b) => (a.order ?? 99999) - (b.order ?? 99999))
            const shiftDone = shiftTasks.filter((i) =>
              data.results.some((r) => r.shiftId === s.id && r.itemId === i.id && r.status === 'DONE'),
            ).length
            const pct = shiftTasks.length ? Math.round((shiftDone / shiftTasks.length) * 100) : 0
            const open = !collapsedShifts[s.id]
            const overdue = shiftTasks.filter(
              (item) =>
                item.dueTime &&
                checklistDue(s, item.dueTime) <= data.now &&
                !data.results.some(
                  (result) =>
                    result.shiftId === s.id &&
                    result.itemId === item.id &&
                    ['DONE', 'REVIEW'].includes(result.status),
                ),
            ).length
            const counts = data.reports.filter(
              (report) => report.shiftId === s.id && report.reportStatus !== 'DRAFT',
            )
            return (
              <div className="shift-day work-shift-card" key={s.id}>
                <button
                  type="button"
                  className="shift-accordion-trigger"
                  aria-expanded={open}
                  onClick={() => setCollapsedShifts((prev) => ({ ...prev, [s.id]: open }))}
                >
                  <div className="shift-accordion-head">
                    <h3>
                      <ClipboardList size={17} strokeWidth={1.75} /> {s.name} · {time(s.startsAt)} –{' '}
                      {time(s.endsAt)}
                    </h3>
                    <span className="staff-count">
                      {shiftDone}/{shiftTasks.length} hoàn thành ({pct}%)
                      <ChevronDown size={16} className={`accordion-chevron ${open ? 'open' : ''}`} />
                    </span>
                  </div>
                  <small>
                    {s.team?.join(', ') || 'Chưa xếp người'} · {overdue} quá hạn · {counts.length} báo cáo
                    kiểm kê
                  </small>
                  <div className="fill-bar">
                    <i style={{ width: `${pct}%` }} />
                  </div>
                </button>
                <div className={`accordion-body ${open ? 'open' : ''}`} aria-hidden={!open}>
                  <div className="accordion-inner">
                    <div className="list">
                      {shiftTasks.map((i) => {
                        const r = data.results.find((r) => r.shiftId === s.id && r.itemId === i.id)
                        const tpl = data.checklists.find((c) => c.id === i.checklistId)
                        const isDaily = tpl ? isDailyChecklist(tpl) : false
                        const displayStatus =
                          r?.status ??
                          (s.endsAt <= data.now
                            ? 'BACKLOG'
                            : i.dueTime && checklistDue(s, i.dueTime) <= data.now
                              ? 'OVERDUE'
                              : 'PENDING')
                        return (
                          <div className="list-row" key={i.id}>
                            <div>
                              <div className="work-task-title">
                                <strong>{i.name}</strong>
                                {isDaily && <span className="daily-tag">Riêng ngày</span>}
                              </div>
                              {tpl?.assignedEmployeeId && (
                                <small>Giao: {staffName(data, tpl.assignedEmployeeId)}</small>
                              )}
                              {i.instructions && <small>{i.instructions}</small>}
                              {i.dueTime && (
                                <small>
                                  Hạn {i.dueTime}
                                  {r?.status !== 'DONE' && checklistDue(s, i.dueTime) <= data.now
                                    ? ' · Quá hạn'
                                    : ''}
                                </small>
                              )}
                              {r && (
                                <small>
                                  {staffName(data, r.employeeId)} · {time(r.updatedAt)}{' '}
                                  {r.note && `· ${r.note}`}
                                </small>
                              )}
                              {r?.evidenceUrl && (
                                <a href={r.evidenceUrl} target="_blank" rel="noreferrer">
                                  <img
                                    src={r.evidenceUrl}
                                    alt="Minh chứng"
                                    className="evidence-thumb"
                                    decoding="async"
                                  />
                                </a>
                              )}
                            </div>
                            <div className="work-task-status">
                              <Badge status={displayStatus}>
                                {displayStatus === 'PENDING' ? 'Chưa thực hiện' : undefined}
                              </Badge>
                              {canEditWork && isDaily && tpl && (
                                <div className="work-task-actions">
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    aria-label={`Sửa ${i.name}`}
                                    onClick={() => openDailyTask(tpl)}
                                  >
                                    <Pencil size={14} /> Sửa
                                  </Button>
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    aria-label={`Xóa ${i.name}`}
                                    onClick={() => setDeleteTemplate(tpl)}
                                  >
                                    <Trash2 size={14} /> Xóa
                                  </Button>
                                </div>
                              )}
                            </div>
                            {r?.status === 'REVIEW' && canReviewWork && (
                              <div className="actions">
                                <input
                                  type="text"
                                  placeholder="Ghi chú làm lại (tùy chọn)"
                                  value={reworkNotes[r.id] ?? ''}
                                  onChange={(e) =>
                                    setReworkNotes((prev) => ({ ...prev, [r.id]: e.target.value }))
                                  }
                                />
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  onClick={() =>
                                    void save(
                                      `checklist-results/${r.id}`,
                                      {
                                        version: r.version,
                                        status: 'REWORK',
                                        note: reworkNotes[r.id]?.trim() || undefined,
                                      },
                                      'PATCH',
                                    )
                                  }
                                >
                                  Yêu cầu làm lại
                                </Button>
                                <Button
                                  size="sm"
                                  onClick={() =>
                                    void save(
                                      `checklist-results/${r.id}`,
                                      { version: r.version, status: 'DONE' },
                                      'PATCH',
                                    )
                                  }
                                >
                                  Duyệt công việc
                                </Button>
                              </div>
                            )}
                          </div>
                        )
                      })}
                    </div>
                    {(((canReviewWork || canEditWork) && shiftTasks.length > 0) || canEditWork) && (
                      <div className="work-shift-actions">
                        {(canReviewWork || canEditWork) && shiftTasks.length > 0 && (
                          <Button
                            variant="secondary"
                            size="sm"
                            disabled={!!remindingShift}
                            onClick={() => {
                              setRemindingShift(s.id)
                              void save('notifications', { kind: 'checklist', shiftId: s.id }).finally(() =>
                                setRemindingShift(''),
                              )
                            }}
                          >
                            <Bell size={16} />{' '}
                            {remindingShift === s.id ? 'Đang gửi...' : 'Nhắc nhân viên làm checklist'}
                          </Button>
                        )}
                        {canEditWork && (
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => openDailyTask('new', s.templateId)}
                          >
                            <Plus size={15} /> Thêm việc cho ca này
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )
          })}
          {unscheduledDaily.length > 0 && (
            <Panel className="stack-sm">
              <SectionTitle
                title={`Việc riêng ngày ${date(day)} (chờ tạo ca)`}
                sub="Sẽ tự hiển thị cho nhân viên khi ca làm tương ứng được tạo."
              />
              <div className="list">
                {unscheduledDaily.map((tpl) => {
                  const taskItem =
                    data.items.find((x) => x.checklistId === tpl.id && x.active) ??
                    data.items.find((x) => x.checklistId === tpl.id)
                  const shiftTpl = data.templates.find((t) => t.id === tpl.templateId)
                  const taskName = taskItem?.name ?? tpl.name
                  return (
                    <div className="list-row" key={tpl.id}>
                      <div>
                        <div className="work-task-title">
                          <strong>{taskName}</strong>
                          <span className="daily-tag">Riêng ngày</span>
                        </div>
                        <small>
                          {shiftTpl?.name ?? 'Ca làm'}
                          {tpl.assignedEmployeeId
                            ? ` · Giao: ${staffName(data, tpl.assignedEmployeeId)}`
                            : ''}
                          {taskItem?.dueTime ? ` · Hạn ${taskItem.dueTime}` : ''}
                        </small>
                        {taskItem?.instructions && <small>{taskItem.instructions}</small>}
                      </div>
                      {canEditWork && (
                        <div className="work-task-actions">
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label={`Sửa ${taskName}`}
                            onClick={() => openDailyTask(tpl)}
                          >
                            <Pencil size={14} /> Sửa
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label={`Xóa ${taskName}`}
                            onClick={() => setDeleteTemplate(tpl)}
                          >
                            <Trash2 size={14} /> Xóa
                          </Button>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            </Panel>
          )}
        </div>
      )}
      {catalog === 'Mẫu checklist' && (
        <Panel className="stack-sm">
          <SectionTitle
            title="Quản lý mẫu checklist"
            sub={`${activeChecklists.length} mẫu đang áp dụng · ${totalActiveChecklistItems} công việc`}
            action={
              canEditWork && (
                <Button onClick={() => openTemplate('new')}>
                  <Plus size={16} /> Thêm mẫu
                </Button>
              )
            }
          />
          <div className="stock-group-chips">
            <button
              type="button"
              className={`filter-chip ${templateShiftFilter === 'ALL' ? 'active' : ''}`}
              onClick={() => setTemplateShiftFilter('ALL')}
            >
              Tất cả ({activeChecklists.length})
            </button>
            {data.templates.map((t) => (
              <button
                type="button"
                key={t.id}
                className={`filter-chip ${templateShiftFilter === t.id ? 'active' : ''}`}
                onClick={() => setTemplateShiftFilter(t.id)}
              >
                {t.name}
              </button>
            ))}
            {archivedChecklists.length > 0 && (
              <button
                type="button"
                className={`filter-chip ${templateShiftFilter === 'ARCHIVED' ? 'active' : ''}`}
                onClick={() => setTemplateShiftFilter('ARCHIVED')}
              >
                Đã xóa ({archivedChecklists.length})
              </button>
            )}
          </div>
          {!filteredChecklists.length && (
            <Empty>
              {templateShiftFilter === 'ARCHIVED'
                ? 'Không có mẫu checklist đã xóa.'
                : 'Chưa có mẫu checklist nào phù hợp.'}
            </Empty>
          )}
          <div className="checklist-manage-list">
            {filteredChecklists.map((c) => {
              const shiftTemplate = data.templates.find((t) => t.id === c.templateId)
              const tasks = data.items
                .filter((i) => i.active && i.checklistId === c.id)
                .sort((a, b) => (a.order ?? 99999) - (b.order ?? 99999))
              const open = Boolean(expandedTemplates[c.id])
              return (
                <article className={`checklist-manage-card ${!c.active ? 'archived' : ''}`} key={c.id}>
                  <button
                    type="button"
                    className="checklist-manage-trigger"
                    aria-expanded={open}
                    onClick={() => setExpandedTemplates((prev) => ({ ...prev, [c.id]: !prev[c.id] }))}
                  >
                    <div className="checklist-manage-summary">
                      <div className="checklist-manage-title-row">
                        <strong>{c.name}</strong>
                        {shiftTemplate && <Badge status="PENDING">{shiftTemplate.name}</Badge>}
                        {!c.active && <Badge status="CANCELLED">Đã xóa</Badge>}
                      </div>
                      <small className="checklist-manage-meta">
                        {tasks.length} công việc
                        {c.requiresReview ? ' · Cần kiểm tra' : ''}
                        {c.requiresPhoto ? ' · Cần ảnh' : ''}
                      </small>
                    </div>
                    <ChevronDown size={18} className={`accordion-chevron ${open ? 'open' : ''}`} />
                  </button>
                  <div className={`accordion-body ${open ? 'open' : ''}`} aria-hidden={!open}>
                    <div className="accordion-inner">
                      <div className="checklist-manage-items">
                        {tasks.map((task, idx) => (
                          <div className="checklist-manage-item" key={task.id}>
                            <span>
                              {idx + 1}. {task.name}
                            </span>
                            <small>
                              {task.dueTime ? `Hạn ${task.dueTime}` : ''}
                              {task.dueTime && (task.requiresReview || task.requiresPhoto) ? ' · ' : ''}
                              {task.requiresReview ? 'Kiểm tra' : ''}
                              {task.requiresReview && task.requiresPhoto ? ' · ' : ''}
                              {task.requiresPhoto ? 'Ảnh' : ''}
                            </small>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                  {canEditWork && (
                    <div className="checklist-manage-actions">
                      {c.active ? (
                        <>
                          <Button variant="secondary" size="sm" onClick={() => openTemplate(c)}>
                            <Pencil size={15} /> Sửa
                          </Button>
                          <Button variant="secondary" size="sm" onClick={() => openTemplate(c, true)}>
                            Nhân bản
                          </Button>
                          <Button
                            variant="danger"
                            size="sm"
                            aria-label={`Xóa ${c.name}`}
                            onClick={() => setDeleteTemplate(c)}
                          >
                            <Trash2 size={15} /> Xóa
                          </Button>
                        </>
                      ) : (
                        <Button
                          variant="secondary"
                          size="sm"
                          aria-label={`Khôi phục ${c.name}`}
                          onClick={() =>
                            void save(`checklists/${c.id}`, { version: c.version, active: true }, 'PATCH')
                          }
                        >
                          <RotateCcw size={15} /> Khôi phục
                        </Button>
                      )}
                    </div>
                  )}
                </article>
              )
            })}
          </div>
        </Panel>
      )}
      {catalog === 'Danh mục nguyên liệu' && (
        <Dialog title="Danh mục nguyên liệu" onClose={() => setCatalog(undefined)}>
          <SectionTitle
            title="Quản lý danh mục"
            sub={`${data.ingredients.filter((i) => i.active).length} mặt hàng đang theo dõi`}
            action={
              canEditIngredients && (
                <Button onClick={() => setEdit('new')}>
                  <Plus size={16} /> Thêm nguyên liệu
                </Button>
              )
            }
          />
          <div className="table-wrap">
            <table className="responsive-table">
              <thead>
                <tr>
                  <th>Nguyên liệu</th>
                  <th>Nhóm</th>
                  <th>Đơn vị</th>
                  <th>Ngưỡng tối thiểu</th>
                  <th>Trạng thái</th>
                  {canEditIngredients && <th>Thao tác</th>}
                </tr>
              </thead>
              <tbody>
                {data.ingredients.map((i) => (
                  <tr key={i.id}>
                    <td data-label="Nguyên liệu">
                      <strong>{i.name}</strong>
                    </td>
                    <td data-label="Nhóm">{i.group}</td>
                    <td data-label="Đơn vị">{i.unit}</td>
                    <td data-label="Ngưỡng tối thiểu" className="tabular">
                      {i.minimum}
                    </td>
                    <td data-label="Trạng thái">
                      <Badge status={i.active ? 'ENOUGH' : 'CANCELLED'}>
                        {i.active ? 'Đang theo dõi' : 'Đã ngừng'}
                      </Badge>
                    </td>
                    {canEditIngredients && (
                      <td className="table-actions-cell">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setEdit(i)}
                          aria-label={`Sửa ${i.name}`}
                        >
                          <Pencil size={15} /> Sửa
                        </Button>
                        {i.active ? (
                          <Button
                            variant="danger"
                            size="sm"
                            onClick={() => setDeleteIngredient(i)}
                            aria-label={`Xóa ${i.name}`}
                          >
                            <Trash2 size={15} /> Xóa
                          </Button>
                        ) : (
                          <>
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() =>
                                void save(
                                  `ingredients/${i.id}`,
                                  {
                                    name: i.name,
                                    group: i.group,
                                    unit: i.unit,
                                    minimum: i.minimum,
                                    order: i.order,
                                    active: true,
                                    version: i.version,
                                  },
                                  'PATCH',
                                )
                              }
                              aria-label={`Khôi phục ${i.name}`}
                            >
                              <RotateCcw size={15} /> Khôi phục
                            </Button>
                            <Button
                              variant="danger"
                              size="sm"
                              onClick={() => setDeleteIngredient(i)}
                              aria-label={`Xóa ${i.name}`}
                            >
                              <Trash2 size={15} /> Xóa
                            </Button>
                          </>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Dialog>
      )}
      {tab === 'Nguyên liệu' && (
        <div className="stack tab-motion">
          <KhoV25Section
            data={data}
            save={save}
            onEditItem={canEditIngredients ? (item) => setEdit(item) : undefined}
          />
          <div className="stock-health-strip">
            <div className="stock-health-counts tabular">
              <span>Kho hiện tại:</span>
              {stockSummary.out > 0 && <Badge status="OUT">{stockSummary.out} hết</Badge>}
              {stockSummary.low > 0 && <Badge status="LOW">{stockSummary.low} sắp hết</Badge>}
              {stockSummary.bad > 0 && <Badge status="BAD">{stockSummary.bad} lỗi</Badge>}
              <Badge status="ENOUGH">{stockSummary.enough} đủ</Badge>
            </div>
            {canRestock && stockAlertTotal > 0 && (
              <Button size="sm" variant="secondary" onClick={() => openBatchDialog(true)}>
                Bổ sung ngay ({stockAlertTotal})
              </Button>
            )}
          </div>
          <StockReports data={data} />
        </div>
      )}
      {batchOpen && (
        <Dialog title="Nhập mẻ nguyên liệu mới" onClose={() => !batchBusy && setBatchOpen(false)}>
          <form
            className="stock-batch-form"
            onSubmit={async (e) => {
              e.preventDefault()
              const items = activeIngredients
                .map((ing) => {
                  const raw = batchQuantities[ing.id]?.trim()
                  if (!raw) return null
                  const qty = Number(raw)
                  if (!Number.isFinite(qty) || qty < 0) return null
                  if (batchMode === 'add' && qty <= 0) return null
                  return { ingredientId: ing.id, quantity: qty, note: '' }
                })
                .filter((x): x is { ingredientId: string; quantity: number; note: string } => x !== null)
              if (!items.length) return
              setBatchBusy(true)
              try {
                const ok = await save(
                  'stock-batches',
                  { mode: batchMode, items, batchNote: batchNote.trim() },
                  'POST',
                )
                if (ok) setBatchOpen(false)
              } finally {
                setBatchBusy(false)
              }
            }}
          >
            <div className="stock-batch-toolbar">
              <SegmentedTabs
                compact
                ariaLabel="Chế độ cập nhật kho"
                tabs={['Cộng thêm mẻ mới', 'Đặt lại tồn thực tế']}
                current={batchMode === 'add' ? 'Cộng thêm mẻ mới' : 'Đặt lại tồn thực tế'}
                onChange={(label) => setBatchMode(label === 'Cộng thêm mẻ mới' ? 'add' : 'set')}
              />
              <div className="stock-group-chips">
                {stockAlertTotal > 0 && (
                  <button
                    type="button"
                    className={`filter-chip ${batchFilter === 'alerts' ? 'active' : ''}`}
                    onClick={() => setBatchFilter('alerts')}
                  >
                    Cần bổ sung ({stockAlertTotal})
                  </button>
                )}
                <button
                  type="button"
                  className={`filter-chip ${batchFilter === 'all' ? 'active' : ''}`}
                  onClick={() => setBatchFilter('all')}
                >
                  Tất cả ({activeIngredients.length})
                </button>
              </div>
              <Field label="Tìm nguyên liệu">
                <input
                  type="search"
                  value={batchSearch}
                  placeholder="Nhập tên hoặc nhóm nguyên liệu"
                  onChange={(e) => setBatchSearch(e.target.value)}
                />
              </Field>
            </div>
            <div className="stock-batch-list">
              {(() => {
                const rank = (status?: string) =>
                  status === 'OUT' ? 0 : status === 'LOW' ? 1 : status === 'BAD' ? 2 : 3
                const q = batchSearch.trim().toLowerCase()
                const visible = [...activeIngredients]
                  .sort((a, b) => {
                    const sa = latestStockByIngredient.get(a.id)?.status
                    const sb = latestStockByIngredient.get(b.id)?.status
                    return rank(sa) - rank(sb)
                  })
                  .filter((ing) => {
                    const status = latestStockByIngredient.get(ing.id)?.status
                    if (batchFilter === 'alerts' && (!status || status === 'ENOUGH')) return false
                    if (q && !ing.name.toLowerCase().includes(q) && !ing.group.toLowerCase().includes(q))
                      return false
                    return true
                  })
                if (!visible.length) return <Empty>Không có nguyên liệu phù hợp.</Empty>
                return visible.map((ing) => {
                  const snap = latestStockByIngredient.get(ing.id)
                  const currentQty = snap?.quantity ?? 0
                  const currentStatus = snap?.status ?? 'ENOUGH'
                  const raw = batchQuantities[ing.id] ?? ''
                  const parsed = raw.trim() === '' ? undefined : Number(raw)
                  const validQty =
                    parsed !== undefined &&
                    Number.isFinite(parsed) &&
                    parsed >= 0 &&
                    (batchMode === 'set' || parsed > 0)
                  const nextQty = validQty
                    ? batchMode === 'add'
                      ? Number((currentQty + parsed).toFixed(3))
                      : parsed
                    : undefined
                  const nextStatus =
                    nextQty !== undefined
                      ? nextQty <= 0
                        ? 'OUT'
                        : nextQty < ing.minimum
                          ? 'LOW'
                          : 'ENOUGH'
                      : undefined
                  const neededToMin = Math.max(1, Number((ing.minimum - currentQty).toFixed(2)))
                  return (
                    <div className="stock-batch-row" key={ing.id}>
                      <div className="stock-batch-row-head">
                        <div>
                          <strong>{ing.name}</strong>
                          <small className="tabular">
                            {ing.group} · Tồn: {currentQty} / Tối thiểu: {ing.minimum} {ing.unit}
                          </small>
                        </div>
                        <Badge status={currentStatus} />
                      </div>
                      <div className="stock-batch-controls">
                        <input
                          type="number"
                          min={0}
                          step="any"
                          inputMode="decimal"
                          aria-label={`Số lượng ${ing.name}`}
                          placeholder={batchMode === 'add' ? `+ Thêm (${ing.unit})` : `Tồn mới (${ing.unit})`}
                          value={raw}
                          onChange={(e) =>
                            setBatchQuantities((prev) => ({ ...prev, [ing.id]: e.target.value }))
                          }
                        />
                        <div className="stock-batch-quick">
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            onClick={() =>
                              setBatchQuantities((prev) => ({
                                ...prev,
                                [ing.id]: String(Number(((Number(prev[ing.id] || 0) || 0) + 1).toFixed(2))),
                              }))
                            }
                          >
                            +1
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            onClick={() =>
                              setBatchQuantities((prev) => ({
                                ...prev,
                                [ing.id]: String(Number(((Number(prev[ing.id] || 0) || 0) + 5).toFixed(2))),
                              }))
                            }
                          >
                            +5
                          </Button>
                          {batchMode === 'add' && currentQty < ing.minimum && (
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              onClick={() =>
                                setBatchQuantities((prev) => ({ ...prev, [ing.id]: String(neededToMin) }))
                              }
                            >
                              Đủ ngưỡng
                            </Button>
                          )}
                        </div>
                      </div>
                      {nextStatus && nextQty !== undefined && (
                        <div className="stock-batch-preview tabular">
                          <span>
                            Sau cập nhật:{' '}
                            <strong>
                              {nextQty} {ing.unit}
                            </strong>
                          </span>
                          <Badge status={nextStatus} />
                        </div>
                      )}
                    </div>
                  )
                })
              })()}
            </div>
            <Field label="Ghi chú mẻ (tùy chọn)">
              <input
                value={batchNote}
                maxLength={200}
                placeholder="VD: Nấu mẻ trân châu chiều"
                onChange={(e) => setBatchNote(e.target.value)}
              />
            </Field>
            {(() => {
              const selectedCount = activeIngredients.filter((ing) => {
                const raw = batchQuantities[ing.id]?.trim()
                if (!raw) return false
                const qty = Number(raw)
                return Number.isFinite(qty) && qty >= 0 && (batchMode === 'set' || qty > 0)
              }).length
              return (
                <FormActions
                  busy={batchBusy}
                  disabled={selectedCount === 0}
                  close={() => setBatchOpen(false)}
                  label={selectedCount > 0 ? `Lưu mẻ mới (${selectedCount})` : 'Lưu mẻ mới'}
                />
              )
            })()}
          </form>
        </Dialog>
      )}
      {edit && (
        <Dialog title={ingredient ? 'Sửa nguyên liệu' : 'Thêm nguyên liệu'} onClose={close}>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              const v = values(e)
              submit(
                `ingredients${ingredient ? `/${ingredient.id}` : ''}`,
                {
                  name: v.name,
                  group: v.group,
                  unit: v.unit,
                  minimum: Number(v.minimum),
                  order: v.order ? Number(v.order) : undefined,
                  active: v.active === 'on',
                  version: ingredient?.version,
                },
                ingredient ? 'PATCH' : 'POST',
              )
            }}
          >
            <Field label="Tên nguyên liệu">
              <input name="name" required defaultValue={ingredient?.name} />
            </Field>
            <Field label="Nhóm">
              <input name="group" required defaultValue={ingredient?.group} />
            </Field>
            <div className="form-grid">
              <Field label="Đơn vị">
                <input name="unit" required defaultValue={ingredient?.unit} />
              </Field>
              <Field label="Ngưỡng tối thiểu">
                <input
                  type="number"
                  min={0}
                  step="any"
                  name="minimum"
                  required
                  defaultValue={ingredient?.minimum ?? 1}
                />
              </Field>
            </div>
            <Field label="Thứ tự kiểm tra">
              <input type="number" min={0} max={99999} name="order" defaultValue={ingredient?.order} />
            </Field>
            <label className="checkbox">
              <input type="checkbox" name="active" defaultChecked={ingredient?.active ?? true} /> Theo dõi
              nguyên liệu
            </label>
            <FormActions busy={busy} close={close} />
          </form>
        </Dialog>
      )}
      {template && (
        <Dialog
          title={current ? 'Sửa mẫu checklist' : 'Thêm mẫu checklist'}
          onClose={close}
          className="checklist-template-dialog"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault()
              const v = values(e)
              const configs = itemDrafts
                .map((row) => ({
                  name: row.name.trim(),
                  dueTime: row.dueTime || undefined,
                  instructions: row.instructions?.trim() || undefined,
                  requiresReview: row.requiresReview,
                  requiresPhoto: row.requiresPhoto,
                }))
                .filter((row) => row.name.length > 0)
              if (!configs.length) {
                setTemplateError('Cần ít nhất một công việc không để trống.')
                return
              }
              setTemplateError('')
              submit(
                `checklists${current ? `/${current.id}` : ''}`,
                {
                  name: v.name,
                  templateId: v.shift,
                  applyFrom: v.applyFrom || undefined,
                  applyTo: v.applyTo || undefined,
                  assignedEmployeeId: v.assignedEmployeeId || undefined,
                  requiresReview: v.requiresReview === 'on',
                  requiresPhoto: v.requiresPhoto === 'on',
                  items: configs.map((row) => row.name),
                  itemConfigs: configs,
                  version: current?.version,
                },
                current ? 'PATCH' : 'POST',
              )
            }}
          >
            <p className="checklist-template-subtitle">Cấu hình thông tin chung và đầu việc theo ca</p>
            <h3 className="checklist-section-label">Thông tin chung</h3>
            <Field label="Tên mẫu">
              <input
                name="name"
                required
                defaultValue={templateCopy ? `Bản sao ${templateCopy.name}`.slice(0, 150) : current?.name}
              />
            </Field>
            <div className="checklist-template-grid">
              <Field label="Mẫu ca">
                <select
                  name="shift"
                  defaultValue={
                    formTemplate?.templateId ??
                    data.templates.find((t) => t.active)?.id ??
                    data.templates[0]?.id
                  }
                >
                  {data.templates.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Giao cho">
                <select name="assignedEmployeeId" defaultValue={formTemplate?.assignedEmployeeId ?? ''}>
                  <option value="">Cả ca</option>
                  {data.employees
                    .filter((employee) => employee.active && employee.role !== 'OWNER')
                    .map((employee) => (
                      <option key={employee.id} value={employee.id}>
                        {employee.name}
                      </option>
                    ))}
                </select>
              </Field>
            </div>
            <div className="v25-field-grid">
              <Field label="Áp dụng từ ngày">
                <input type="date" name="applyFrom" defaultValue={formTemplate?.applyFrom} />
              </Field>
              <Field label="Áp dụng đến ngày">
                <input type="date" name="applyTo" defaultValue={formTemplate?.applyTo} />
              </Field>
            </div>
            <h3 className="checklist-section-label">Quy tắc mặc định</h3>
            <div className="checklist-default-rules">
              <label className="checkbox">
                <input
                  type="checkbox"
                  name="requiresReview"
                  defaultChecked={formTemplate?.requiresReview ?? false}
                />{' '}
                Yêu cầu quản lý kiểm tra công việc
              </label>
              <label className="checkbox">
                <input
                  type="checkbox"
                  name="requiresPhoto"
                  defaultChecked={formTemplate?.requiresPhoto ?? false}
                />{' '}
                Yêu cầu ảnh minh chứng mặc định
              </label>
            </div>
            <div className="checklist-editor-head">
              <strong>Danh sách công việc ({itemDrafts.length})</strong>
            </div>
            {templateError && <p className="field-error">{templateError}</p>}
            <div className="checklist-editor">
              {itemDrafts.map((row, idx) => (
                <div className="checklist-editor-row" key={row.uid}>
                  <div className="checklist-editor-top">
                    <span className="checklist-item-number">{idx + 1}</span>
                    <input
                      type="text"
                      required
                      placeholder={`Công việc ${idx + 1}`}
                      value={row.name}
                      onChange={(e) => {
                        setTemplateError('')
                        setItemDrafts((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, name: e.target.value } : x)),
                        )
                      }}
                    />
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={idx === 0}
                      aria-label="Lên"
                      onClick={() =>
                        setItemDrafts((prev) => {
                          const copy = [...prev]
                          ;[copy[idx - 1], copy[idx]] = [copy[idx], copy[idx - 1]]
                          return copy
                        })
                      }
                    >
                      ↑
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={idx === itemDrafts.length - 1}
                      aria-label="Xuống"
                      onClick={() =>
                        setItemDrafts((prev) => {
                          const copy = [...prev]
                          ;[copy[idx + 1], copy[idx]] = [copy[idx], copy[idx + 1]]
                          return copy
                        })
                      }
                    >
                      ↓
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={itemDrafts.length <= 1}
                      aria-label="Xóa công việc"
                      onClick={() => setItemDrafts((prev) => prev.filter((_, i) => i !== idx))}
                    >
                      <Trash2 size={17} />
                    </Button>
                  </div>
                  <Field label={`Hướng dẫn công việc ${idx + 1}`}>
                    <textarea
                      placeholder={`Hướng dẫn công việc ${idx + 1} (tùy chọn)...`}
                      value={row.instructions ?? ''}
                      maxLength={1000}
                      onChange={(e) => {
                        const instructions = e.target.value
                        setItemDrafts((previous) =>
                          previous.map((entry, i) => (i === idx ? { ...entry, instructions } : entry)),
                        )
                      }}
                    />
                  </Field>
                  <div className="checklist-editor-opts">
                    <Field label="Hạn">
                      <input
                        type="time"
                        value={row.dueTime}
                        onChange={(e) =>
                          setItemDrafts((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, dueTime: e.target.value } : x)),
                          )
                        }
                      />
                    </Field>
                    <label className="checkbox">
                      <input
                        type="checkbox"
                        checked={row.requiresReview}
                        onChange={(e) =>
                          setItemDrafts((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, requiresReview: e.target.checked } : x)),
                          )
                        }
                      />{' '}
                      Cần kiểm tra
                    </label>
                    <label className="checkbox">
                      <input
                        type="checkbox"
                        checked={row.requiresPhoto}
                        onChange={(e) =>
                          setItemDrafts((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, requiresPhoto: e.target.checked } : x)),
                          )
                        }
                      />{' '}
                      Cần ảnh
                    </label>
                  </div>
                </div>
              ))}
              <Button
                variant="secondary"
                onClick={() =>
                  setItemDrafts((prev) => [
                    ...prev,
                    {
                      uid: newDraftUid(),
                      name: '',
                      dueTime: '',
                      requiresReview: false,
                      requiresPhoto: false,
                    },
                  ])
                }
              >
                <Plus size={15} /> Thêm công việc
              </Button>
            </div>
            <FormActions busy={busy} close={close} />
          </form>
        </Dialog>
      )}
      {dailyTask && (
        <Dialog
          title={dailyTask === 'new' ? 'Thêm việc riêng ngày' : 'Sửa việc riêng ngày'}
          onClose={() => !dailyBusy && setDailyTask(undefined)}
          className="checklist-daily-dialog"
        >
          {(() => {
            const targetDayShifts = data.shifts.filter((x) => x.date === dailyDate)
            const shiftOptions = targetDayShifts.length
              ? targetDayShifts.map((s) => ({
                  templateId: s.templateId,
                  label: `${s.name} (${time(s.startsAt)} – ${time(s.endsAt)})`,
                  team: s.team ?? [],
                }))
              : (data.templates.some((t) => t.active)
                  ? data.templates.filter((t) => t.active)
                  : data.templates
                ).map((t) => ({
                  templateId: t.id,
                  label: `${t.name} (${t.start} – ${t.end})`,
                  team: [] as string[],
                }))
            const selectedShiftOption = shiftOptions.find((opt) => opt.templateId === dailyShiftTemplateId)
            const teamNames = new Set(selectedShiftOption?.team ?? [])
            return (
              <form
                onSubmit={async (e) => {
                  e.preventDefault()
                  const trimmedName = dailyName.trim()
                  if (!trimmedName) {
                    setDailyError('Vui lòng nhập tên công việc.')
                    return
                  }
                  if (!dailyDate) {
                    setDailyError('Vui lòng chọn ngày áp dụng.')
                    return
                  }
                  const targets =
                    dailyTask === 'new' && dailyShiftTemplateId === 'ALL'
                      ? Array.from(new Set(shiftOptions.map((opt) => opt.templateId)))
                      : [dailyShiftTemplateId]
                  if (!targets.length || !targets[0]) {
                    setDailyError('Vui lòng chọn ca áp dụng.')
                    return
                  }
                  setDailyError('')
                  setDailyBusy(true)
                  try {
                    const editing = dailyTask !== 'new' ? dailyTask : undefined
                    let allOk = true
                    for (const tplId of targets) {
                      const ok = await save(
                        `checklists${editing ? `/${editing.id}` : ''}`,
                        {
                          name: trimmedName,
                          templateId: tplId,
                          daily: true,
                          applyFrom: dailyDate,
                          applyTo: dailyDate,
                          assignedEmployeeId: dailyAssignedEmployeeId || undefined,
                          requiresReview: dailyRequiresReview,
                          requiresPhoto: dailyRequiresPhoto,
                          items: [trimmedName],
                          itemConfigs: [
                            {
                              name: trimmedName,
                              dueTime: dailyDueTime || undefined,
                              instructions: dailyInstructions.trim() || undefined,
                              requiresReview: dailyRequiresReview,
                              requiresPhoto: dailyRequiresPhoto,
                            },
                          ],
                          version: editing?.version,
                        },
                        editing ? 'PATCH' : 'POST',
                      )
                      if (!ok) {
                        allOk = false
                        break
                      }
                    }
                    if (allOk) {
                      if (dailyDate !== day) setDay(dailyDate)
                      setDailyTask(undefined)
                    }
                  } finally {
                    setDailyBusy(false)
                  }
                }}
              >
                <p className="checklist-template-subtitle">
                  Chỉ áp dụng cho ngày đã chọn, không thêm vào mẫu checklist chung.
                </p>
                {dailyError && <p className="field-error">{dailyError}</p>}
                <Field label="Tên công việc">
                  <input
                    required
                    maxLength={150}
                    placeholder="VD: Vệ sinh máy xay đá, lau lại tủ bánh"
                    value={dailyName}
                    onChange={(e) => {
                      setDailyError('')
                      setDailyName(e.target.value)
                    }}
                  />
                </Field>
                <div className="checklist-template-grid">
                  <Field label="Ngày áp dụng">
                    <input
                      type="date"
                      required
                      value={dailyDate}
                      onChange={(e) => setDailyDate(e.target.value)}
                    />
                  </Field>
                  <Field label="Ca áp dụng">
                    <select
                      value={dailyShiftTemplateId}
                      onChange={(e) => setDailyShiftTemplateId(e.target.value)}
                    >
                      {dailyTask === 'new' && shiftOptions.length > 1 && (
                        <option value="ALL">Tất cả ca trong ngày ({shiftOptions.length} ca)</option>
                      )}
                      {shiftOptions.map((opt) => (
                        <option key={opt.templateId} value={opt.templateId}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </Field>
                </div>
                {!targetDayShifts.length && (
                  <p className="muted">
                    Ngày {date(dailyDate)} chưa có ca trong lịch. Công việc sẽ tự hiển thị khi ca được tạo.
                  </p>
                )}
                <div className="checklist-template-grid">
                  <Field label="Giao cho">
                    <select
                      value={dailyAssignedEmployeeId}
                      onChange={(e) => setDailyAssignedEmployeeId(e.target.value)}
                    >
                      <option value="">Cả ca</option>
                      {data.employees
                        .filter((employee) => employee.active && employee.role !== 'OWNER')
                        .map((employee) => (
                          <option key={employee.id} value={employee.id}>
                            {employee.name}
                            {teamNames.has(employee.name) ? ' (Trong ca)' : ''}
                          </option>
                        ))}
                    </select>
                  </Field>
                  <Field label="Hạn hoàn thành (tùy chọn)">
                    <input
                      type="time"
                      value={dailyDueTime}
                      onChange={(e) => setDailyDueTime(e.target.value)}
                    />
                  </Field>
                </div>
                <Field label="Hướng dẫn (tùy chọn)">
                  <textarea
                    maxLength={1000}
                    placeholder="Ghi chú cách thực hiện cho nhân viên..."
                    value={dailyInstructions}
                    onChange={(e) => setDailyInstructions(e.target.value)}
                  />
                </Field>
                <div className="checklist-default-rules">
                  <label className="checkbox">
                    <input
                      type="checkbox"
                      checked={dailyRequiresReview}
                      onChange={(e) => setDailyRequiresReview(e.target.checked)}
                    />{' '}
                    Yêu cầu quản lý kiểm tra
                  </label>
                  <label className="checkbox">
                    <input
                      type="checkbox"
                      checked={dailyRequiresPhoto}
                      onChange={(e) => setDailyRequiresPhoto(e.target.checked)}
                    />{' '}
                    Yêu cầu ảnh minh chứng
                  </label>
                </div>
                <FormActions busy={dailyBusy} close={() => setDailyTask(undefined)} />
              </form>
            )
          })()}
        </Dialog>
      )}
      {deleteTemplate && (
        <Dialog
          title={isDailyChecklist(deleteTemplate) ? 'Xóa việc riêng ngày' : 'Xóa mẫu checklist'}
          onClose={() => !deleteBusy && setDeleteTemplate(undefined)}
        >
          <p className="muted">
            {isDailyChecklist(deleteTemplate) ? (
              <>
                Bạn có chắc muốn xóa việc riêng ngày <strong>{deleteTemplate.name}</strong> (
                {deleteTemplate.applyFrom ? date(deleteTemplate.applyFrom) : day} ·{' '}
                {data.templates.find((t) => t.id === deleteTemplate.templateId)?.name ?? 'Ca làm'})? Mẫu
                checklist chung vẫn được giữ nguyên.
              </>
            ) : (
              <>
                Bạn có chắc muốn xóa mẫu <strong>{deleteTemplate.name}</strong> (
                {data.templates.find((t) => t.id === deleteTemplate.templateId)?.name ?? 'Ca làm'} ·{' '}
                {data.items.filter((i) => i.active && i.checklistId === deleteTemplate.id).length} công việc)?
                Lịch sử kết quả checklist của các ca trước vẫn được giữ nguyên và bạn có thể khôi phục lại từ
                mục Đã xóa.
              </>
            )}
          </p>
          <div className="form-actions">
            <Button variant="secondary" disabled={deleteBusy} onClick={() => setDeleteTemplate(undefined)}>
              Hủy
            </Button>
            <Button
              variant="danger"
              disabled={deleteBusy}
              onClick={() => {
                setDeleteBusy(true)
                void save(
                  `checklists/${deleteTemplate.id}`,
                  {
                    version: deleteTemplate.version,
                    ...(isDailyChecklist(deleteTemplate) ? { daily: true } : {}),
                  },
                  'DELETE',
                )
                  .then((ok) => {
                    if (ok) setDeleteTemplate(undefined)
                  })
                  .finally(() => setDeleteBusy(false))
              }}
            >
              {deleteBusy ? 'Đang xóa…' : 'Xác nhận xóa'}
            </Button>
          </div>
        </Dialog>
      )}
      {deleteIngredient && (
        <Dialog title="Xóa nguyên liệu" onClose={() => !deleteBusy && setDeleteIngredient(undefined)}>
          <div className="stack-sm">
            <p className="muted">
              Chọn thao tác cho nguyên liệu <strong>{deleteIngredient.name}</strong>:
            </p>
            <div className="delete-choice-list">
              <div className="delete-choice-card">
                <div className="delete-choice-body">
                  <strong>1. Ngưng hoạt động</strong>
                  <p className="muted">
                    Chỉ dừng theo dõi nguyên liệu, giữ nguyên toàn bộ dữ liệu báo cáo và lịch sử trong DB (không xóa data).
                  </p>
                </div>
                <Button
                  variant="secondary"
                  disabled={deleteBusy || !deleteIngredient.active}
                  onClick={() => {
                    setDeleteBusy(true)
                    void save(
                      `ingredients/${deleteIngredient.id}`,
                      {
                        name: deleteIngredient.name,
                        group: deleteIngredient.group,
                        unit: deleteIngredient.unit,
                        minimum: deleteIngredient.minimum,
                        ...(deleteIngredient.order !== undefined ? { order: deleteIngredient.order } : {}),
                        active: false,
                        version: deleteIngredient.version,
                      },
                      'PATCH',
                    )
                      .then((ok) => {
                        if (ok) setDeleteIngredient(undefined)
                      })
                      .finally(() => setDeleteBusy(false))
                  }}
                >
                  {!deleteIngredient.active
                    ? 'Đã ngưng hoạt động'
                    : deleteBusy
                      ? 'Đang cập nhật…'
                      : 'Ngưng hoạt động'}
                </Button>
              </div>
              <div className="delete-choice-card delete-choice-danger">
                <div className="delete-choice-body">
                  <strong>2. Xóa khỏi DB</strong>
                  <p className="muted">
                    Xóa hẳn nguyên liệu và dữ liệu liên quan khỏi cơ sở dữ liệu. Thao tác này không thể hoàn tác.
                  </p>
                </div>
                <Button
                  variant="danger"
                  disabled={deleteBusy}
                  onClick={() => {
                    setDeleteBusy(true)
                    void save(`ingredients/${deleteIngredient.id}`, { version: deleteIngredient.version }, 'DELETE')
                      .then((ok) => {
                        if (ok) setDeleteIngredient(undefined)
                      })
                      .finally(() => setDeleteBusy(false))
                  }}
                >
                  {deleteBusy ? 'Đang xóa…' : 'Xóa khỏi DB'}
                </Button>
              </div>
            </div>
            <div className="form-actions">
              <Button variant="secondary" disabled={deleteBusy} onClick={() => setDeleteIngredient(undefined)}>
                Hủy
              </Button>
            </div>
          </div>
        </Dialog>
      )}
    </div>
  )
}
const automationTriggerLabels: Record<AutomationRule['trigger'], string> = {
  BEFORE_SHIFT_START: 'Trước giờ vào ca',
  AFTER_SHIFT_START_MISSED_CHECKIN: 'Sau giờ vào ca (chưa chấm công)',
  AFTER_SHIFT_START_STOCK: 'Sau giờ vào ca (chưa báo cáo nguyên liệu)',
  BEFORE_SHIFT_END_CHECKLIST: 'Trước giờ kết thúc ca (còn checklist)',
  CHECKLIST_OVERDUE: 'Công việc checklist quá hạn',
  AFTER_SHIFT_END_CHECKOUT: 'Sau giờ kết thúc ca (chưa chấm công ra)',
  SHIFT_UNDERSTAFFED: 'Ca sắp tới còn thiếu người',
  DAILY_TIME: 'Theo giờ cố định hằng ngày',
}

const automationTargetLabels: Record<AutomationRule['target'], string> = {
  SHIFT_STAFF: 'Nhân viên trong ca',
  MANAGERS: 'Quản lý & Chủ quán',
  SHIFT_AND_MANAGERS: 'Nhân viên ca & Quản lý',
  ALL_STAFF: 'Toàn bộ nhân viên',
}

const minuteTriggers = new Set<AutomationRule['trigger']>([
  'BEFORE_SHIFT_START',
  'AFTER_SHIFT_START_MISSED_CHECKIN',
  'AFTER_SHIFT_START_STOCK',
  'BEFORE_SHIFT_END_CHECKLIST',
  'AFTER_SHIFT_END_CHECKOUT',
])

function describeAutomationRule(rule: AutomationRule) {
  if (rule.trigger === 'DAILY_TIME') return `Hằng ngày lúc ${rule.timeOfDay ?? '08:00'}`
  if (minuteTriggers.has(rule.trigger)) {
    const mins = rule.offsetMinutes ?? 0
    return `${automationTriggerLabels[rule.trigger]} · ${mins} phút`
  }
  return automationTriggerLabels[rule.trigger]
}

const automationPresets: Array<Omit<AutomationRule, 'id' | 'enabled'>> = [
  {
    name: 'Nhắc vào ca',
    trigger: 'BEFORE_SHIFT_START',
    offsetMinutes: 30,
    target: 'SHIFT_STAFF',
    title: 'Sắp đến giờ vào ca',
    body: '',
  },
  {
    name: 'Nhắc báo cáo nguyên liệu',
    trigger: 'AFTER_SHIFT_START_STOCK',
    offsetMinutes: 15,
    target: 'SHIFT_STAFF',
    title: 'Cần báo cáo nguyên liệu',
    body: '',
  },
  {
    name: 'Nhắc checklist cuối ca',
    trigger: 'BEFORE_SHIFT_END_CHECKLIST',
    offsetMinutes: 30,
    target: 'SHIFT_STAFF',
    title: 'Còn công việc cần hoàn thành',
    body: '',
  },
  {
    name: 'Nhắc chấm công ra',
    trigger: 'AFTER_SHIFT_END_CHECKOUT',
    offsetMinutes: 0,
    target: 'SHIFT_STAFF',
    title: 'Đã đến giờ chấm công ra',
    body: '',
  },
  {
    name: 'Báo ca thiếu người',
    trigger: 'SHIFT_UNDERSTAFFED',
    target: 'MANAGERS',
    title: 'Ca thiếu nhân viên',
    body: '',
  },
  {
    name: 'Nhắc kiểm tra đầu ngày',
    trigger: 'DAILY_TIME',
    timeOfDay: '08:00',
    target: 'ALL_STAFF',
    title: 'Nhắc việc đầu ngày',
    body: 'Kiểm tra lịch ca và công việc hôm nay.',
  },
]

function AutomationRuleDialog({
  editing,
  busy,
  onSave,
  onClose,
}: {
  editing?: AutomationRule
  busy: boolean
  onSave: (rule: AutomationRule) => void
  onClose: () => void
}) {
  const [name, setName] = useState(editing?.name ?? '')
  const [trigger, setTrigger] = useState<AutomationRule['trigger']>(editing?.trigger ?? 'DAILY_TIME')
  const [offsetMinutes, setOffsetMinutes] = useState(String(editing?.offsetMinutes ?? 15))
  const [timeOfDay, setTimeOfDay] = useState(editing?.timeOfDay ?? '08:00')
  const [target, setTarget] = useState<AutomationRule['target']>(editing?.target ?? 'ALL_STAFF')
  const [title, setTitle] = useState(editing?.title ?? '')
  const [body, setBody] = useState(editing?.body ?? '')

  const applyPreset = (preset: Omit<AutomationRule, 'id' | 'enabled'>) => {
    setName(preset.name)
    setTrigger(preset.trigger)
    setOffsetMinutes(String(preset.offsetMinutes ?? 15))
    setTimeOfDay(preset.timeOfDay ?? '08:00')
    setTarget(preset.target)
    setTitle(preset.title)
    setBody(preset.body)
  }

  return (
    <Dialog title={editing ? 'Sửa thông báo tự động' : 'Thêm thông báo tự động'} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          onSave({
            id: editing?.id ?? `rule-${Date.now()}`,
            name: name.trim(),
            enabled: editing?.enabled ?? true,
            trigger,
            ...(minuteTriggers.has(trigger)
              ? { offsetMinutes: Math.max(0, Math.min(240, Number(offsetMinutes) || 0)) }
              : {}),
            ...(trigger === 'DAILY_TIME' ? { timeOfDay: timeOfDay || '08:00' } : {}),
            target,
            title: title.trim(),
            body: body.trim(),
          })
        }}
      >
        {!editing && (
          <div className="stack-xs">
            <small className="muted">Mẫu nhanh</small>
            <div className="chip-row">
              {automationPresets.map((preset) => (
                <Button key={preset.name} variant="secondary" size="sm" onClick={() => applyPreset(preset)}>
                  {preset.name}
                </Button>
              ))}
            </div>
          </div>
        )}
        <Field label="Tên thông báo">
          <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={150} />
        </Field>
        <Field label="Điều kiện chạy">
          <select value={trigger} onChange={(e) => setTrigger(e.target.value as AutomationRule['trigger'])}>
            {Object.entries(automationTriggerLabels).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </Field>
        {trigger === 'DAILY_TIME' && (
          <Field label="Giờ gửi hằng ngày">
            <input type="time" value={timeOfDay} onChange={(e) => setTimeOfDay(e.target.value)} required />
          </Field>
        )}
        {minuteTriggers.has(trigger) && (
          <Field label="Số phút so với mốc ca">
            <input
              type="number"
              min={0}
              max={240}
              value={offsetMinutes}
              onChange={(e) => setOffsetMinutes(e.target.value)}
              required
            />
          </Field>
        )}
        <Field label="Người nhận">
          <select value={target} onChange={(e) => setTarget(e.target.value as AutomationRule['target'])}>
            {Object.entries(automationTargetLabels).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Tiêu đề thông báo">
          <input value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={150} />
        </Field>
        <Field label="Nội dung (tùy chọn)">
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            maxLength={1000}
            placeholder="Để trống để tự điền tên ca và ngày"
          />
        </Field>
        <FormActions busy={busy} close={onClose} label="Lưu thông báo" />
      </form>
    </Dialog>
  )
}

export function More(
  props: PageProps & {
    identity?: { apiKey: string; push?: PushConfig }
    onLogout: () => void
    go: (page: string) => void
    initialTab?: string
  },
) {
  const { data, save, token, flash, identity, onLogout, initialTab, go } = props
  const pushDevice = usePushDevice(token, identity?.push, flash)
  const canReports = can(data, 'reports')
  const canPayroll = can(data, 'payroll')
  const canBackup = can(data, 'settings.backup')
  const canRoles = can(data, 'settings.roles')
  const settings = data.settings
  const owner = data.me.role === 'OWNER'
  const availableTabs = [
    ...(canReports ? ['Báo cáo'] : []),
    ...(settings ? ['Cấu hình', 'Tự động hóa', 'Gửi thông báo'] : []),
    ...(canBackup ? ['Dữ liệu'] : []),
    ...(canRoles ? ['Bảo mật'] : []),
    'Tài khoản',
    'Hệ thống',
  ]
  const [tab, setTab] = useState(initialTab && availableTabs.includes(initialTab) ? initialTab : '')
  const activeTab = availableTabs.includes(tab) ? tab : ''
  const groups = [
    { name: 'Quy tắc & Tự động hóa', pages: ['Cấu hình', 'Tự động hóa', 'Gửi thông báo'] },
    { name: 'Dữ liệu & Hệ thống', pages: ['Dữ liệu', 'Hệ thống'] },
    { name: 'Bảo mật & Tài khoản', pages: ['Bảo mật', 'Tài khoản'] },
  ].map((group) => ({ ...group, pages: group.pages.filter((page) => availableTabs.includes(page)) }))
  const activeGroup = groups.find((group) => group.pages.includes(activeTab))
  const [days, setDays] = useState(7)
  const [employee, setEmployee] = useState('')
  const [reportShift, setReportShift] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [dialog, setDialog] = useState<'reset' | 'restore'>()
  const editableRoles = data.roles.filter(
    (r) => r.code !== 'OWNER' && r.code !== 'EMPLOYEE' && (owner || r.code !== data.me.role),
  )
  const [selectedRole, setSelectedRole] = useState(editableRoles[0]?.code ?? 'MANAGER')
  const roleEffectiveRights = (role: string) => {
    const enabled = (key: Right) => data.permissions.find((x) => x.role === role && x.key === key)?.enabled
    const next = new Set<Right>()
    for (const group of permissionGroupList) {
      for (const p of group.keys) {
        const parent = permissionParent[p as keyof typeof permissionParent] as Right | undefined
        const ok = parent ? enabled(parent) === true && (enabled(p) ?? true) : enabled(p) === true
        if (ok) next.add(p)
      }
    }
    return next
  }
  const [checkedRights, setCheckedRights] = useState<Set<Right>>(() => roleEffectiveRights(selectedRole))
  useEffect(() => {
    setCheckedRights(roleEffectiveRights(selectedRole))
  }, [selectedRole, data.permissions])
  const toggleRight = (p: Right, checked: boolean) => {
    setCheckedRights((prev) => {
      const next = new Set(prev)
      if (checked) {
        next.add(p)
        const parent = permissionParent[p as keyof typeof permissionParent] as Right | undefined
        if (parent && can(data, parent)) next.add(parent)
      } else {
        next.delete(p)
        for (const [child, parent] of Object.entries(permissionParent)) {
          if (parent === p) next.delete(child as Right)
        }
      }
      return next
    })
  }
  const [file, setFile] = useState<File>()
  const [logoUrl, setLogoUrl] = useState(settings?.logoUrl ?? '')
  const [logoBusy, setLogoBusy] = useState(false)
  const [settingsBusy, setSettingsBusy] = useState(false)
  const [ruleDialog, setRuleDialog] = useState<{ open: boolean; editing?: AutomationRule }>({ open: false })
  const [latitudeInput, setLatitudeInput] = useState(() => String(settings?.latitude ?? ''))
  const [longitudeInput, setLongitudeInput] = useState(() => String(settings?.longitude ?? ''))
  const [allowedIpsInput, setAllowedIpsInput] = useState(() => settings?.allowedIps.join(', ') ?? '')
  const [geoBusy, setGeoBusy] = useState(false)
  const [geoStatus, setGeoStatus] = useState('')
  const [ipBusy, setIpBusy] = useState(false)
  const [ipStatus, setIpStatus] = useState('')
  useEffect(() => {
    setLatitudeInput(String(settings?.latitude ?? ''))
    setLongitudeInput(String(settings?.longitude ?? ''))
    setAllowedIpsInput(settings?.allowedIps.join(', ') ?? '')
    setGeoStatus('')
    setIpStatus('')
  }, [settings?.version, settings?.latitude, settings?.longitude, settings?.allowedIps])
  const close = () => {
    setDialog(undefined)
    setFile(undefined)
  }
  const { busy, submit } = useForm(save, close)
  const query = new URLSearchParams()
  if (dateFrom && dateTo) {
    query.set('from', dateFrom)
    query.set('to', dateTo)
  } else query.set('days', String(days))
  if (employee) query.set('employee', employee)
  if (reportShift) query.set('shiftId', reportShift)
  const validRange =
    (!dateFrom && !dateTo) ||
    (!!dateFrom &&
      !!dateTo &&
      dateFrom <= dateTo &&
      Date.parse(dateTo) - Date.parse(dateFrom) < 90 * 86400000)
  const report = useQuery({
    queryKey: ['report', token, query.toString()],
    queryFn: () => api<Dashboard>(`dashboard?${query}`, token),
    enabled: tab === 'Báo cáo' && !!data.dashboard && validRange,
  })
  const priorQuery = new URLSearchParams(query)
  priorQuery.delete('days')
  const start = report.data?.chart[0]?.date
  if (start && report.data) {
    priorQuery.set('from', addDays(start, -report.data.chart.length))
    priorQuery.set('to', addDays(start, -1))
  }
  const priorReport = useQuery({
    queryKey: ['report', token, priorQuery.toString()],
    queryFn: () => api<Dashboard>(`dashboard?${priorQuery}`, token),
    enabled: !!start && activeTab === 'Báo cáo' && validRange && !reportShift,
  })
  const exportFile = (kind: string) => void download(kind, token).catch((e) => flash(e.message, true))
  const captureLocation = () => {
    if (typeof window !== 'undefined' && !window.isSecureContext) {
      flash('Cần truy cập qua HTTPS để trình duyệt cho phép lấy vị trí GPS.', true)
      return
    }
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      flash('Trình duyệt không hỗ trợ định vị.', true)
      return
    }
    setGeoBusy(true)
    setGeoStatus('')
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setLatitudeInput(String(Number(coords.latitude.toFixed(6))))
        setLongitudeInput(String(Number(coords.longitude.toFixed(6))))
        setGeoStatus(
          `Đã lấy tọa độ hiện tại (sai số ~${Math.round(coords.accuracy)} m). Nhớ bấm Lưu thay đổi.`,
        )
        setGeoBusy(false)
      },
      (err) => {
        const msg =
          err.code === 1
            ? 'Bạn chưa cấp quyền vị trí cho trình duyệt.'
            : err.code === 2
              ? 'Không thể xác định vị trí GPS hiện tại.'
              : err.code === 3
                ? 'Hết thời gian chờ lấy vị trí GPS. Hãy thử lại.'
                : 'Không thể lấy vị trí hiện tại.'
        flash(msg, true)
        setGeoBusy(false)
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 },
    )
  }
  const detectNetworkIp = async () => {
    setIpBusy(true)
    setIpStatus('')
    try {
      const res = await api<{ clientIp?: string; suggestedIp?: string }>('me', token)
      const suggested = res.suggestedIp?.trim()
      if (!suggested) {
        flash('Không phát hiện được địa chỉ IP hiện tại.', true)
        return
      }
      const existing = allowedIpsInput
        .split(/[\n,]+/)
        .map((x) => x.trim())
        .filter(Boolean)
      const exists = existing.some((x) => x.toLowerCase() === suggested.toLowerCase())
      if (!exists) setAllowedIpsInput([...existing, suggested].join(', '))
      const note =
        res.clientIp && res.clientIp !== suggested
          ? `IP hiện tại: ${res.clientIp} (đã gợi ý dải WiFi IPv6 ${suggested}).`
          : `IP hiện tại: ${suggested}.`
      setIpStatus(exists ? `${note} Đã có trong danh sách.` : `${note} Đã thêm, nhớ bấm Lưu thay đổi.`)
    } catch (err) {
      flash((err as Error).message, true)
    } finally {
      setIpBusy(false)
    }
  }
  const updateSettings = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const v = values(e)
    const allowedIps = String(v.allowedIps ?? '')
      .split(/[\n,]+/)
      .map((x) => x.trim())
      .filter(Boolean)
    if (v.networkEnabled === 'on' && allowedIps.length === 0) {
      flash('Cần nhập ít nhất một địa chỉ IP của mạng cửa hàng khi bật giới hạn mạng.', true)
      return
    }
    setSettingsBusy(true)
    void save(
      'settings',
      {
        ...settings,
        name: v.name,
        address: v.address,
        lateGrace: Number(v.lateGrace),
        registrationDays: Number(v.registrationDays),
        autoSchedule: v.autoSchedule === 'on',
        checkoutReminder: v.checkoutReminder === 'on',
        gpsEnabled: v.gpsEnabled === 'on',
        networkEnabled: v.networkEnabled === 'on',
        staffWasteEnabled: v.staffWasteEnabled === 'on',
        latitude: Number(v.latitude),
        longitude: Number(v.longitude),
        radius: Number(v.radius),
        gpsAccuracy: Number(v.gpsAccuracy),
        lateCancelHours: v.lateCancelHours ? Number(v.lateCancelHours) : undefined,
        contactPhone: String(v.contactPhone ?? ''),
        logoUrl: logoUrl || undefined,
        openTime: v.openTime ? String(v.openTime) : undefined,
        closeTime: v.closeTime ? String(v.closeTime) : undefined,
        shiftReminderMinutes: v.shiftReminderMinutes ? Number(v.shiftReminderMinutes) : undefined,
        stockReminderMinutes: v.stockReminderMinutes ? Number(v.stockReminderMinutes) : undefined,
        checklistReminderMinutes: v.checklistReminderMinutes ? Number(v.checklistReminderMinutes) : undefined,
        checkInEarlyMinutes: v.checkInEarlyMinutes ? Number(v.checkInEarlyMinutes) : undefined,
        allowedIps,
      },
      'PATCH',
    ).finally(() => setSettingsBusy(false))
  }
  return (
    <div className={activeTab === 'Cấu hình' ? 'stack admin-v5-settings-page' : 'stack'}>
      {activeTab ? (
        <div className="admin-more-header">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => (initialTab === 'Cấu hình' ? go('more') : setTab(''))}
          >
            Về Thêm
          </Button>
          {activeGroup && activeGroup.pages.length > 1 && (
            <Tabs tabs={activeGroup.pages} current={activeTab} onChange={setTab} />
          )}
        </div>
      ) : (
        <div className="admin-more-hub">
          <div className="admin-hub-profile">
            <span className="admin-hub-avatar" aria-hidden="true">{data.me.name.split(/\s+/).filter(Boolean).slice(-2).map((part) => part[0]).join('').toUpperCase()}</span>
            <span className="admin-hub-profile-copy"><strong>{data.me.name}</strong>
            <small>
              {data.roles.find((role) => role.code === data.me.role)?.name ?? data.me.role} ·{' '}
              {settings?.name ?? 'Cưng Tea'}
            </small></span>
          </div>
          <div className="admin-hub-shortcuts">
            {can(data, 'employees') && (
              <Button variant="secondary" onClick={() => go('employees')}>
                <UsersRound size={20} />
                <span>
                  <strong>Nhân viên</strong>
                  <small>Danh sách &amp; ca</small>
                </span>
              </Button>
            )}
            {canPayroll && (
              <Button variant="secondary" onClick={() => go('shifts/payroll')}>
                <ReceiptText size={20} />
                <span>
                  <strong>Tiền lương</strong>
                  <small>Tính lương &amp; ca</small>
                </span>
              </Button>
            )}
          </div>
          <button
            type="button"
            className="admin-hub-link admin-push-link"
            role="switch"
            aria-checked={Boolean(pushDevice.currentDevice)}
            disabled={
              !identity?.push ||
              pushDevice.pushBusy ||
              pushDevice.devices.isPending
            }
            onClick={() => void pushDevice.togglePush(pushDevice.currentDevice)}
          >
            <span className="admin-push-icon" aria-hidden="true">
              <Bell size={20} />
            </span>
            <span className="admin-push-copy">
              <strong>{pushDevice.currentDevice ? 'Đã bật thông báo' : 'Bật thông báo'}</strong>
              <small>
                {!identity?.push
                  ? 'Thông báo đẩy chưa khả dụng'
                  : pushDevice.pushBusy
                    ? 'Đang bật trên thiết bị này…'
                    : pushDevice.currentDevice
                      ? 'Thiết bị này đang nhận thông báo'
                      : pushDevice.needsHomeScreen
                        ? 'Thêm ứng dụng vào màn hình chính để nhận tin'
                        : 'Nhận tin trên thiết bị này khi đóng ứng dụng'}
              </small>
            </span>
            <span className={`admin-push-switch${pushDevice.currentDevice ? ' is-on' : ''}`} aria-hidden="true"><span /></span>
          </button>
          {canReports && (
            <button type="button" className="admin-report-preview" onClick={() => setTab('Báo cáo')}>
              <span className="admin-hub-icon" aria-hidden="true"><BarChart3 size={21} /></span>
              <span className="admin-hub-copy"><strong>Báo cáo tổng hợp</strong>
              {data.dashboard && (
                <span>
                  {number(data.dashboard.hours)} giờ công · {data.dashboard.stockReports} ca gửi báo cáo hôm
                  nay
                </span>
              )}</span><ChevronRight size={20} aria-hidden="true" />
            </button>
          )}
          {groups
            .filter((group) => group.pages.length > 0)
            .map((group) => (
              <button
                type="button"
                key={group.name}
                className="admin-hub-link"
                onClick={() => (group.pages[0] === 'Cấu hình' ? go('more/settings') : setTab(group.pages[0]))}
              >
                <span className="admin-hub-icon" aria-hidden="true">{group.name === 'Quy tắc & Tự động hóa' ? <Settings2 size={21} /> : group.name === 'Dữ liệu & Hệ thống' ? <Database size={21} /> : <ShieldCheck size={21} />}</span>
                <span className="admin-hub-copy">
                  <strong>{group.name}</strong>
                  {group.pages.length > 1 && <small>{group.pages.join(' · ')}</small>}
                </span>
                <ChevronRight size={20} aria-hidden="true" />
              </button>
            ))}
        </div>
      )}
      {activeTab === 'Báo cáo' && canReports && (
        <Panel className="admin-report-panel">
          <SectionTitle title="Báo cáo tổng hợp" sub="Giờ công, chi phí và tình trạng vận hành." />
          <div className="toolbar">
            <Field label="Khoảng thời gian">
              <select value={days} onChange={(e) => setDays(Number(e.target.value))}>
                <option value={1}>Hôm nay</option>
                <option value={7}>7 ngày qua</option>
                <option value={30}>30 ngày qua</option>
              </select>
            </Field>
            <Field label="Từ ngày">
              <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
            </Field>
            <Field label="Đến ngày">
              <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
            </Field>
            <Field label="Ca làm">
              <select value={reportShift} onChange={(e) => setReportShift(e.target.value)}>
                <option value="">Tất cả</option>
                {data.shifts.map((s) => (
                  <option key={s.id} value={s.id}>
                    {date(s.date)} · {s.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Nhân viên">
              <select value={employee} onChange={(e) => setEmployee(e.target.value)}>
                <option value="">Tất cả</option>
                {data.employees.map((e) => (
                  <option value={e.id} key={e.id}>
                    {e.name}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          {!validRange && <p className="muted">Chọn đủ hai ngày, theo thứ tự và tối đa 90 ngày.</p>}
          {report.data && validRange ? (
            <>
              <div className="pay-summary">
                <div>
                  <small>Giờ công đã ghi nhận</small>
                  <strong>{number(report.data.hours)} giờ</strong>
                </div>
                {canPayroll && (
                  <div>
                    <small>Lương cơ bản ước tính</small>
                    <strong>{money(report.data.payroll)}</strong>
                  </div>
                )}
              </div>
              <Suspense fallback={<div className="chart-skeleton" aria-hidden="true" />}>
                <ReportHoursChart
                  key={query.toString()}
                  report={report.data}
                  previous={reportShift ? undefined : priorReport.data}
                />
              </Suspense>
              {report.data.analytics && (
                <div className="analytics-grid">
                  <div className="analytics-card">
                    <h3>Nhân viên</h3>
                    <small className="tabular">
                      Tổng: {report.data.analytics.employees.total} · Hoạt động:{' '}
                      {report.data.analytics.employees.active} · Khóa:{' '}
                      {report.data.analytics.employees.locked} · Nghỉ: {report.data.analytics.employees.left}
                    </small>
                  </div>
                  <div className="analytics-card">
                    <h3>Ca làm</h3>
                    <small className="tabular">
                      Tổng ca: {report.data.analytics.shifts.total} · Đủ người:{' '}
                      {report.data.analytics.shifts.staffed} · Thiếu:{' '}
                      {report.data.analytics.shifts.understaffed} ({report.data.analytics.shifts.fillRate}%)
                    </small>
                    <div className="fill-bar">
                      <i style={{ width: `${report.data.analytics.shifts.fillRate}%` }} />
                    </div>
                  </div>
                  <div className="analytics-card">
                    <h3>Chấm công</h3>
                    <small className="tabular">
                      Lượt: {report.data.analytics.attendance.total} ·{' '}
                      {number(report.data.analytics.attendance.hours)} giờ · Muộn:{' '}
                      {report.data.analytics.attendance.late} · Sớm: {report.data.analytics.attendance.early}
                    </small>
                  </div>
                  {canPayroll && (
                    <div className="analytics-card">
                      <h3>Tiền lương</h3>
                      <small className="tabular">
                        Tổng chi phí: {money(report.data.analytics.payroll.total)}
                      </small>
                    </div>
                  )}
                  <div className="analytics-card">
                    <h3>Vệ sinh & Vận hành</h3>
                    <small className="tabular">
                      Hoàn thành: {report.data.analytics.checklist.done}/
                      {report.data.analytics.checklist.total} ({report.data.analytics.checklist.rate}%) · Quá
                      hạn: {report.data.analytics.checklist.overdue} · Tồn đọng:{' '}
                      {report.data.analytics.checklist.backlog}
                    </small>
                    <div className="fill-bar">
                      <i style={{ width: `${report.data.analytics.checklist.rate}%` }} />
                    </div>
                  </div>
                  <div className="analytics-card">
                    <h3>Nguyên liệu</h3>
                    <small className="tabular">
                      Báo cáo: {report.data.analytics.stock.reports} · Đủ:{' '}
                      {report.data.analytics.stock.enough} · Sắp hết: {report.data.analytics.stock.low} · Hết:{' '}
                      {report.data.analytics.stock.out} · Lỗi: {report.data.analytics.stock.bad}
                    </small>
                    {report.data.analytics.stock.enough +
                      report.data.analytics.stock.low +
                      report.data.analytics.stock.out +
                      report.data.analytics.stock.bad >
                      0 && (
                      <div className="stock-bar" aria-hidden="true" style={{ marginBottom: 0 }}>
                        {report.data.analytics.stock.enough > 0 && (
                          <span className="seg-enough" style={{ flex: report.data.analytics.stock.enough }} />
                        )}
                        {report.data.analytics.stock.low > 0 && (
                          <span className="seg-low" style={{ flex: report.data.analytics.stock.low }} />
                        )}
                        {report.data.analytics.stock.out > 0 && (
                          <span className="seg-out" style={{ flex: report.data.analytics.stock.out }} />
                        )}
                        {report.data.analytics.stock.bad > 0 && (
                          <span className="seg-bad" style={{ flex: report.data.analytics.stock.bad }} />
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}
              {canPayroll && report.data.analytics && report.data.analytics.payroll.byEmployee.length > 0 && (
                <div className="table-wrap">
                  <table className="responsive-table">
                    <thead>
                      <tr>
                        <th>Nhân viên</th>
                        <th>Số ca</th>
                        <th>Giờ công</th>
                        <th>Lương ước tính</th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.data.analytics.payroll.byEmployee.map((row) => (
                        <tr key={row.employeeId}>
                          <td data-label="Nhân viên">
                            <strong>{row.name}</strong>
                          </td>
                          <td data-label="Số ca" className="tabular">
                            {row.shifts}
                          </td>
                          <td data-label="Giờ công" className="tabular">
                            {number(row.hours)} giờ
                          </td>
                          <td data-label="Lương ước tính" className="tabular">
                            {money(row.pay)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <div className="actions">
                <Button variant="secondary" onClick={() => exportFile(`attendance?${query}`)}>
                  <Download size={16} /> Excel giờ công
                </Button>
                {canPayroll && (
                  <Button variant="secondary" onClick={() => exportFile(`payroll?${query}`)}>
                    <Download size={16} /> Excel tiền lương
                  </Button>
                )}
                <Button variant="secondary" onClick={() => exportFile(`checklist?${query}`)}>
                  <Download size={16} /> Excel checklist
                </Button>
                <Button variant="secondary" onClick={() => exportFile(`stock?${query}`)}>
                  <Download size={16} /> Excel nguyên liệu
                </Button>
                <Button onClick={() => exportFile(`summary?${query}`)}>
                  <Download size={16} /> Excel tổng hợp
                </Button>
              </div>
            </>
          ) : (
            <Empty
              action={
                report.isError ? (
                  <Button variant="secondary" onClick={() => void report.refetch()}>
                    Thử lại
                  </Button>
                ) : undefined
              }
            >
              {report.isError
                ? 'Không thể tải báo cáo.'
                : report.isFetching
                  ? 'Đang tải báo cáo…'
                  : 'Chưa được cấp quyền xem báo cáo.'}
            </Empty>
          )}
        </Panel>
      )}
      {activeTab === 'Cấu hình' && settings && (
        <Panel className="admin-v5-settings">
          <header className="admin-v5-settings-heading">
            <h1>Cấu hình</h1>
            <p>Điều chỉnh quy tắc cửa hàng</p>
          </header>
          <p className="admin-v5-settings-note">
            <Info size={18} aria-hidden="true" /> Các thay đổi có hiệu lực sau khi lưu
          </p>
          <form className="settings-form" key={settings.version} onSubmit={updateSettings}>
            <section className="settings-section">
              <h3>Kho và hao hụt</h3>
              <label className="v25-check">
                <input type="checkbox" name="staffWasteEnabled" defaultChecked={settings.staffWasteEnabled} />{' '}
                Cho nhân viên gửi báo cáo hao hụt
              </label>
            </section>
            <section className="settings-section">
              <h3>Thông tin cửa hàng</h3>
              <Field label="Tên cửa hàng">
                <input name="name" defaultValue={settings.name} required />
              </Field>
              <small>Tên hiển thị trong hệ thống</small>
            </section>
            <section className="settings-section">
              <h3>Chấm công & lịch</h3>
              <div className="form-grid">
                <Field label="Giờ mở cửa">
                  <input type="time" name="openTime" defaultValue={settings.openTime ?? '08:00'} />
                </Field>
                <Field label="Giờ đóng cửa">
                  <input type="time" name="closeTime" defaultValue={settings.closeTime ?? '22:00'} />
                </Field>
              </div>
              <Field label="Dung sai đi muộn (phút)">
                <span className="admin-v5-unit">
                  <input
                    type="number"
                    min={0}
                    max={120}
                    name="lateGrace"
                    defaultValue={settings.lateGrace}
                    aria-describedby="late-grace-hint"
                    required
                  />
                  <span aria-hidden="true">phút</span>
                </span>
              </Field>
              <small id="late-grace-hint">Từ 0 đến 120 phút.</small>
            </section>
            <div className="settings-section">
              <h3>Liên hệ & nhận diện</h3>
              <div className="form-grid">
                <Field label="Địa chỉ">
                  <input name="address" defaultValue={settings.address} />
                </Field>
                <Field label="Số điện thoại liên hệ">
                  <input name="contactPhone" type="tel" defaultValue={settings.contactPhone ?? ''} />
                </Field>
                <Field label="Logo cửa hàng">
                  <div className="actions">
                    <input
                      name="logoUrl"
                      type="url"
                      value={logoUrl}
                      onChange={(e) => setLogoUrl(e.target.value)}
                      placeholder="https://... hoặc tải ảnh"
                    />
                    <label className="btn btn-secondary">
                      {logoBusy ? 'Đang tải…' : 'Tải logo'}
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        hidden
                        onChange={(e) => {
                          const f = e.target.files?.[0]
                          if (!f) return
                          setLogoBusy(true)
                          void uploadImage(f, token)
                            .then((url) => setLogoUrl(url))
                            .catch((err) => flash((err as Error).message, true))
                            .finally(() => setLogoBusy(false))
                        }}
                      />
                    </label>
                  </div>
                </Field>
              </div>
            </div>
            <div className="settings-section">
              <h3>Quy tắc ca & nhắc việc</h3>
              <div className="form-grid">
                <Field label="Hủy ca cần duyệt trước giờ ca (giờ)">
                  <input
                    type="number"
                    min={1}
                    max={168}
                    name="lateCancelHours"
                    defaultValue={settings.lateCancelHours ?? 2}
                  />
                </Field>
                <Field label="Mở đăng ký trước (ngày)">
                  <input
                    type="number"
                    min={1}
                    max={60}
                    name="registrationDays"
                    defaultValue={settings.registrationDays}
                  />
                </Field>
                <Field label="Nhắc vào ca trước (phút)">
                  <input
                    type="number"
                    min={0}
                    max={240}
                    name="shiftReminderMinutes"
                    defaultValue={settings.shiftReminderMinutes ?? 30}
                  />
                </Field>
                <Field label="Nhắc báo cáo nguyên liệu sau vào ca (phút)">
                  <input
                    type="number"
                    min={0}
                    max={240}
                    name="stockReminderMinutes"
                    defaultValue={settings.stockReminderMinutes ?? 15}
                  />
                </Field>
                <Field label="Nhắc checklist trước kết thúc ca (phút)">
                  <input
                    type="number"
                    min={0}
                    max={240}
                    name="checklistReminderMinutes"
                    defaultValue={settings.checklistReminderMinutes ?? 30}
                  />
                </Field>
                <Field label="Cho phép check-in sớm trước ca (phút)">
                  <input
                    type="number"
                    min={0}
                    max={240}
                    name="checkInEarlyMinutes"
                    defaultValue={settings.checkInEarlyMinutes ?? 60}
                  />
                </Field>
              </div>
              <SwitchControl
                label="Tự tạo lịch tuần"
                name="autoSchedule"
                defaultChecked={settings.autoSchedule}
              />
              <SwitchControl
                label="Nhắc chấm công ra"
                name="checkoutReminder"
                defaultChecked={settings.checkoutReminder}
              />
            </div>
            <div className="settings-section">
              <h3>Vị trí GPS & mạng cửa hàng</h3>
              <SwitchControl
                label="Xác minh vị trí khi chấm công"
                name="gpsEnabled"
                defaultChecked={settings.gpsEnabled}
              />
              <div className="form-grid">
                <Field label="Vĩ độ">
                  <input
                    type="number"
                    step="any"
                    min={-90}
                    max={90}
                    name="latitude"
                    value={latitudeInput}
                    onChange={(e) => setLatitudeInput(e.target.value)}
                  />
                </Field>
                <Field label="Kinh độ">
                  <input
                    type="number"
                    step="any"
                    min={-180}
                    max={180}
                    name="longitude"
                    value={longitudeInput}
                    onChange={(e) => setLongitudeInput(e.target.value)}
                  />
                </Field>
                <Field label="Độ sai lệch GPS tối đa (m)">
                  <input
                    type="number"
                    min={1}
                    max={10000}
                    name="gpsAccuracy"
                    defaultValue={settings.gpsAccuracy ?? settings.radius}
                    required
                  />
                </Field>
                <Field label="Bán kính cho phép (m)">
                  <input type="number" min={1} max={10000} name="radius" defaultValue={settings.radius} />
                </Field>
              </div>
              <div className="actions">
                <Button variant="secondary" size="sm" disabled={geoBusy} onClick={captureLocation}>
                  <LocateFixed size={15} /> {geoBusy ? 'Đang lấy vị trí…' : 'Lấy vị trí hiện tại'}
                </Button>
              </div>
              {geoStatus && <small>{geoStatus}</small>}
              <SwitchControl
                label="Chỉ cho phép mạng cửa hàng"
                name="networkEnabled"
                defaultChecked={settings.networkEnabled}
              />
              <Field label="Địa chỉ IP công cộng (IPv4, IPv6 hoặc CIDR), ngăn cách bằng dấu phẩy">
                <input
                  name="allowedIps"
                  value={allowedIpsInput}
                  onChange={(e) => setAllowedIpsInput(e.target.value)}
                  placeholder="VD: 113.161.72.10, 2402:800:6105:abcd::/64"
                />
              </Field>
              <div className="actions">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={ipBusy}
                  onClick={() => void detectNetworkIp()}
                >
                  <Wifi size={15} /> {ipBusy ? 'Đang kiểm tra IP…' : 'Thêm IP mạng hiện tại'}
                </Button>
              </div>
              {ipStatus && <small>{ipStatus}</small>}
            </div>
            <div className="admin-v5-settings-save">
              <Button type="submit" disabled={settingsBusy || logoBusy}>
                {settingsBusy ? 'Đang lưu…' : 'Lưu thay đổi'}
              </Button>
            </div>
          </form>
        </Panel>
      )}
      {activeTab === 'Tự động hóa' &&
        settings &&
        (() => {
          const rules = settings.automationRules ?? defaultAutomationRules(settings)
          const enabledRulesCount = rules.filter((r) => r.enabled).length
          const saveAutomationPatch = async (patch: Partial<Tables['Settings'][number]>) => {
            setSettingsBusy(true)
            try {
              return await save(
                'settings',
                {
                  ...settings,
                  ...patch,
                  version: settings.version,
                },
                'PATCH',
              )
            } finally {
              setSettingsBusy(false)
            }
          }
          const saveRules = (nextRules: AutomationRule[]) =>
            saveAutomationPatch({ automationRules: nextRules })
          return (
            <Panel>
              <SectionTitle
                title="Tự động hóa cửa hàng"
                sub="Chỉ các dòng đang bật mới chạy tự động hoặc khi bấm Chạy tác vụ ngay."
                action={<Button onClick={() => void save('jobs', {})}>Chạy tác vụ ngay</Button>}
              />
              <div className="automation-section">
                <div className="automation-section-head">
                  <h3>Tác vụ cốt lõi</h3>
                  <small className="muted">2 việc nền tảng của lịch làm</small>
                </div>
                <div className="automation-list">
                  <div className="automation-row">
                    <SwitchControl
                      label={
                        <span className="automation-rule-label">
                          <strong>Tạo lịch tuần mới</strong>
                          <small>Tự sinh ca cuốn chiếu 21 ngày theo mẫu ca đang bật</small>
                        </span>
                      }
                      checked={settings.autoSchedule}
                      disabled={settingsBusy}
                      onChange={(autoSchedule) => void saveAutomationPatch({ autoSchedule })}
                    />
                  </div>
                  <div className="automation-row">
                    <SwitchControl
                      label={
                        <span className="automation-rule-label">
                          <strong>Thông báo mở đăng ký</strong>
                          <small>Báo nhân viên phù hợp khi ca làm bước vào khung mở đăng ký</small>
                        </span>
                      }
                      checked={settings.registrationNotifyEnabled ?? true}
                      disabled={settingsBusy}
                      onChange={(registrationNotifyEnabled) =>
                        void saveAutomationPatch({ registrationNotifyEnabled })
                      }
                    />
                  </div>
                </div>
              </div>
              <div className="automation-section">
                <div className="automation-section-head">
                  <div>
                    <h3>Thông báo tự động khác</h3>
                    <small className="muted">
                      {enabledRulesCount}/{rules.length} đang bật · chỉ các dòng bật mới chạy
                    </small>
                  </div>
                  <Button variant="secondary" size="sm" onClick={() => setRuleDialog({ open: true })}>
                    <Plus size={16} /> Thêm thông báo
                  </Button>
                </div>
                {rules.length ? (
                  <div className="automation-list">
                    {rules.map((rule) => (
                      <div className="automation-row" key={rule.id}>
                        <SwitchControl
                          label={
                            <span className="automation-rule-label">
                              <strong>{rule.name}</strong>
                              <small>
                                {describeAutomationRule(rule)} · {automationTargetLabels[rule.target]}
                              </small>
                            </span>
                          }
                          checked={rule.enabled}
                          disabled={settingsBusy}
                          onChange={(enabled) =>
                            void saveRules(rules.map((x) => (x.id === rule.id ? { ...x, enabled } : x)))
                          }
                        />
                        <div className="automation-row-actions">
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label={`Sửa ${rule.name}`}
                            disabled={settingsBusy}
                            onClick={() => setRuleDialog({ open: true, editing: rule })}
                          >
                            <Pencil size={15} />
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label={`Xóa ${rule.name}`}
                            disabled={settingsBusy}
                            onClick={() => void saveRules(rules.filter((x) => x.id !== rule.id))}
                          >
                            <Trash2 size={15} />
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <Empty title="Chưa có thông báo tự động">Chỉ các tác vụ cốt lõi đang bật sẽ chạy.</Empty>
                )}
              </div>
              {ruleDialog.open && (
                <AutomationRuleDialog
                  editing={ruleDialog.editing}
                  busy={settingsBusy}
                  onClose={() => setRuleDialog({ open: false })}
                  onSave={(nextRule) => {
                    const nextRules = ruleDialog.editing
                      ? rules.map((x) => (x.id === ruleDialog.editing?.id ? nextRule : x))
                      : [...rules, nextRule]
                    void saveRules(nextRules).then((ok) => {
                      if (ok) setRuleDialog({ open: false })
                    })
                  }}
                />
              )}
            </Panel>
          )
        })()}
      {activeTab === 'Gửi thông báo' && settings && (
        <Panel>
          <SectionTitle title="Gửi thông báo toàn cửa hàng" action={<Bell size={20} />} />
          <BrandSoundPreviewCard />
          <form
            className="settings-form"
            onSubmit={(e) => {
              e.preventDefault()
              const form = e.currentTarget
              const v = values(e)
              void save('notifications', { title: v.title, body: v.body }).then((ok) => {
                if (ok) form.reset()
              })
            }}
          >
            <Field label="Tiêu đề">
              <input name="title" required maxLength={150} />
            </Field>
            <Field label="Nội dung">
              <textarea name="body" required maxLength={1000} />
            </Field>
            <Button type="submit">Gửi thông báo</Button>
          </form>
        </Panel>
      )}
      {activeTab === 'Dữ liệu' && canBackup && (
        <Panel>
          <SectionTitle
            title="Dữ liệu và sao lưu"
            sub="Tải xuống bản sao đầy đủ của cửa hàng."
            action={<HardDrive size={21} />}
          />
          <div className="actions">
            <Button onClick={() => exportFile('backup')}>
              <Download size={16} /> Tải bản sao lưu
            </Button>
            {owner && (
              <Button variant="secondary" onClick={() => setDialog('restore')}>
                Khôi phục từ tệp
              </Button>
            )}
            {owner && data.mode === 'demo' && (
              <Button variant="danger" onClick={() => setDialog('reset')}>
                Khôi phục dữ liệu mẫu
              </Button>
            )}
          </div>
        </Panel>
      )}
      {activeTab === 'Bảo mật' && canRoles && (
        <>
          <Panel>
            <SectionTitle title="Phân quyền quản lý" action={<ShieldCheck size={20} />} />
            <form
              className="settings-form settings-section"
              onSubmit={(e) => {
                e.preventDefault()
                const v = values(e)
                void save('roles', { code: v.code, name: v.name, permissions: [] })
              }}
            >
              <h3>Tạo chức vụ mới</h3>
              <div className="form-grid">
                <Field label="Mã chức vụ (chữ in hoa, không dấu)">
                  <input name="code" pattern="[A-Z][A-Z0-9_]{1,39}" required />
                </Field>
                <Field label="Tên chức vụ">
                  <input name="name" required />
                </Field>
              </div>
              <Button type="submit">Thêm chức vụ</Button>
            </form>
            <div className="settings-form settings-section">
              <h3>Quyền theo chức vụ</h3>
              {!editableRoles.length ? (
                <Empty>Chưa có chức vụ nào để phân quyền.</Empty>
              ) : (
                <>
                  <Field label="Chức vụ">
                    <select value={selectedRole} onChange={(e) => setSelectedRole(e.target.value)}>
                      {editableRoles.map((r) => (
                        <option key={r.code} value={r.code}>
                          {r.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <form
                    key={selectedRole}
                    onSubmit={(e) => {
                      e.preventDefault()
                      void save(`roles/${selectedRole}`, { permissions: [...checkedRights] }, 'PATCH')
                    }}
                  >
                    <div className="perm-groups">
                      {permissionGroupList.map((group) => (
                        <fieldset className="perm-group" key={group.title}>
                          <legend>{group.title}</legend>
                          {group.keys.map((p) => (
                            <SwitchControl
                              key={p}
                              label={rightLabels[p]}
                              name="rights"
                              value={p}
                              disabled={!can(data, p)}
                              checked={checkedRights.has(p)}
                              onChange={(checked) => toggleRight(p, checked)}
                            />
                          ))}
                        </fieldset>
                      ))}
                    </div>
                    <Button type="submit">Lưu quyền</Button>
                  </form>
                </>
              )}
            </div>
          </Panel>
          {owner && (
            <Panel>
              <SectionTitle title="Nhật ký thay đổi" />
              {data.audit.length ? (
                <div className="list">
                  {data.audit.slice(0, 20).map((a) => (
                    <div className="list-row" key={a.id}>
                      <div>
                        <strong>{a.action}</strong>
                        <small>{a.detail}</small>
                      </div>
                      <span>
                        {date(a.createdAt)} {time(a.createdAt)}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <Empty />
              )}
            </Panel>
          )}
        </>
      )}
      {activeTab === 'Tài khoản' && (
        <Profile
          data={data}
          save={save}
          token={token}
          identity={identity}
          flash={flash}
          onLogout={onLogout}
        />
      )}
      {activeTab === 'Hệ thống' && (
        <Panel>
          <SectionTitle title="Thông tin hệ thống" />
          <dl className="definition">
            <dt>Phiên bản</dt>
            <dd>2.0.0</dd>
            <dt>Môi trường</dt>
            <dd>{data.mode === 'demo' ? 'DEMO' : 'Chính thức'}</dd>
            <dt>Múi giờ</dt>
            <dd>Việt Nam (UTC+7)</dd>
          </dl>
          <Button variant="secondary" onClick={onLogout}>
            <LogOut size={16} /> Đăng xuất
          </Button>
        </Panel>
      )}
      {dialog && (
        <Dialog
          title={dialog === 'reset' ? 'Khôi phục dữ liệu mẫu' : 'Khôi phục bản sao lưu'}
          onClose={close}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (dialog === 'reset') {
                submit('demo-reset', {})
                return
              }
              if (file)
                void file
                  .text()
                  .then((text) => submit('restore', JSON.parse(text)))
                  .catch(() => flash('Tệp sao lưu không hợp lệ.', true))
            }}
          >
            <p>Dữ liệu hiện tại sẽ được thay thế khi bạn xác nhận.</p>
            {dialog === 'restore' && (
              <Field label="Chọn bản sao lưu JSON">
                <input
                  type="file"
                  accept=".json,application/json"
                  required
                  onChange={(e) => setFile(e.target.files?.[0])}
                />
              </Field>
            )}
            <FormActions busy={busy} close={close} label="Xác nhận khôi phục" />
          </form>
        </Dialog>
      )}
    </div>
  )
}
