import { useState } from 'react'
import {
  Activity,
  CheckCircle2,
  Plus,
  ArrowRight,
  CalendarPlus,
  Check,
  Clock3,
  PackageOpen,
  Users,
} from 'lucide-react'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useQuery } from '@tanstack/react-query'
import type { Dashboard, ShiftView } from '../../../../packages/contracts/src/index'
import { ProgressRing, SegmentedTabs } from '../components/lucian'
import { Badge, Button, Dialog, Empty, Panel, SectionTitle } from '../components/ui'
import { api, can, date, money, number, shortDate, time } from '../lib/client'
import { AttendanceList, CancellationRequests, Requests, ShiftAssignment, type PageProps } from './operations'
import { attendanceNeedsReview, compactAmount, ShiftTeam } from './admin-mobile-ui'

export function DashboardPage({
  data,
  token,
  go,
  generate,
  save,
  flash,
}: PageProps & {
  go: (page: string) => void
  generate: () => void
}) {
  const [days, setDays] = useState(7)
  const [quick, setQuick] = useState<'assignment' | 'requests' | 'attendance'>()
  const [assignment, setAssignment] = useState<ShiftView>()
  const { data: filtered } = useQuery({
    queryKey: ['dashboard', token, days],
    queryFn: () => api<Dashboard>(`dashboard?days=${days}`, token),
    enabled: days !== 7,
  })
  const k = days === 7 ? data.dashboard : filtered
  const summary = data.dashboard
  if (!summary)
    return (
      <Panel>
        <Empty>Bạn chưa có quyền xem báo cáo tổng quan.</Empty>
      </Panel>
    )
  const today = data.shifts.filter((s) => s.date === data.today)
  const recentReportIds = new Set(data.reports.filter((x) => x.date === data.today).map((x) => x.id))
  const alerts = data.stock.filter((s) => recentReportIds.has(s.reportId) && s.status !== 'ENOUGH')
  const canPayroll = can(data, 'payroll')
  const canWork = can(data, 'work')
  const canAttendance = can(data, 'attendance')
  const canAssignShift = can(data, 'shifts.assign')
  const canEditShift = can(data, 'shifts.edit')
  const running = today.find((shift) => shift.startsAt <= data.now && data.now < shift.endsAt)
  const shortages = today.filter((shift) => shift.endsAt > data.now && shift.registered < shift.capacity)
  const openSlots = shortages.reduce((count, shift) => count + shift.capacity - shift.registered, 0)
  const attendanceCount = canAttendance
    ? data.attendance.filter(
        (entry) => attendanceNeedsReview(data, entry) && today.some((shift) => shift.id === entry.shiftId),
      ).length
    : 0
  const requestCount =
    (canAttendance ? summary.pendingRequests : 0) + (canAssignShift ? (summary.pendingCancellations ?? 0) : 0)
  const actionItems = [
    {
      icon: CalendarPlus,
      actionIcon: CalendarPlus,
      count: openSlots,
      label: `${shortages.length} ca cần bổ sung`,
      description: `Còn ${openSlots} vị trí · ${shortages.map((s) => s.name).join(' · ')}`,
      action: 'Điều phối ca',
      shortAction: 'Điều phối',
      click: () => setQuick('assignment'),
    },
    {
      icon: Clock3,
      actionIcon: Check,
      count: requestCount,
      label: `${requestCount} yêu cầu đang chờ`,
      description: 'Hủy ca và điều chỉnh giờ công',
      action: 'Duyệt ngay',
      click: () => setQuick('requests'),
    },
    {
      icon: PackageOpen,
      actionIcon: ArrowRight,
      count: canWork ? alerts.length + summary.missingStockReports : 0,
      label: alerts.length ? `${alerts.length} nguyên liệu cần kiểm tra` : 'Báo cáo nguyên liệu còn thiếu',
      description: `${alerts.length} cảnh báo · ${summary.missingStockReports} ca chưa báo cáo`,
      action: 'Kiểm tra',
      click: () => go('work/stock'),
    },
    {
      icon: Clock3,
      count: attendanceCount,
      label: `${attendanceCount} lượt chấm công cần kiểm tra`,
      description: 'Đi muộn, về sớm hoặc thiếu giờ ra',
      action: 'Xem chấm công',
      click: () => setQuick('attendance'),
    },
    {
      icon: CheckCircle2,
      count: canWork ? summary.overdueTasks : 0,
      label: `${summary.overdueTasks} công việc quá hạn`,
      description: 'Checklist theo ca',
      action: 'Xem checklist',
      click: () => go('work'),
    },
    {
      icon: Clock3,
      count: canPayroll ? summary.pendingPayroll : 0,
      label: `${summary.pendingPayroll} kỳ lương chờ xác nhận`,
      description: 'Tiền lương',
      action: 'Xem kỳ lương',
      click: () => go('shifts/payroll'),
    },
  ].filter((item) => item.count > 0)
  const periodLabels = ['7 ngày', '14 ngày', '30 ngày']
  const periodLabel = days === 30 ? '30 ngày' : days === 14 ? '14 ngày' : '7 ngày'

  const chart =
    k?.chart.map((item, index, list) => ({
      ...item,
      label: shortDate(item.date),
      show: index === 0 || index === list.length - 1 || index % Math.ceil(list.length / 7) === 0,
    })) ?? []

  const stockTotal = summary.stockBreakdown
    ? summary.stockBreakdown.enough +
      summary.stockBreakdown.low +
      summary.stockBreakdown.out +
      summary.stockBreakdown.bad
    : 0

  return (
    <div className="dashboard">
      <section className="admin-overview-hero" aria-label="Tình hình ca làm">
        <div className="admin-live-card">
          <div className="admin-v5-hero-heading">
            <p>Chào {data.me.name}</p>
            <h1>Tổng quan</h1>
            <p>
              {date(data.today, { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' })}
              {' · '}
              {data.settings?.name ?? 'Cưng Tea'}
            </p>
          </div>
          <div className="admin-metrics">
            <button
              type="button"
              onClick={() =>
                go(canAttendance && can(data, 'employees') ? 'employees/working' : 'shifts/attendance')
              }
            >
              <strong>
                <i aria-hidden="true" />
                {summary.working}/{summary.scheduledToday ?? summary.working}
              </strong>
              <span>Đang trong ca</span>
            </button>
            <button type="button" onClick={() => setQuick('assignment')}>
              <strong className="admin-metric-alert admin-v5-desktop">{openSlots}</strong>
              <span className="admin-v5-desktop">Vị trí thiếu</span>
              <strong className="admin-v5-only">{shortages.length}</strong>
              <span className="admin-v5-only">Ca thiếu người</span>
            </button>
            <button
              type="button"
              className="admin-v5-desktop"
              onClick={() => go(canPayroll ? 'shifts/payroll' : 'shifts/attendance')}
            >
              <strong title={canPayroll ? money(summary.todayPayroll) : undefined}>
                {canPayroll ? compactAmount(summary.todayPayroll) : number(summary.todayHours)}
              </strong>
              <span>{canPayroll ? 'Chi phí ca' : 'Giờ công'}</span>
            </button>
            <button
              type="button"
              className="admin-v5-only"
              disabled={!canAttendance && !canAssignShift}
              onClick={() => setQuick('requests')}
            >
              <strong>{requestCount}</strong>
              <span>Yêu cầu mới</span>
            </button>
          </div>
          <div className="admin-hero-footer">
            <span>
              {data.settings?.name ?? 'Cưng Tea'} ·{' '}
              {running ? `${running.name} đang chạy` : 'Chưa có ca đang chạy'}
            </span>
            {canEditShift && (
              <Button variant="secondary" size="sm" onClick={generate}>
                <Plus size={16} /> Tạo lịch
              </Button>
            )}
          </div>
        </div>
      </section>
      <section className="admin-queue">
        <SectionTitle
          title="Cần xử lý"
          action={
            requestCount > 0 && (
              <span className="admin-v5-desktop">
                <Badge status="PENDING">{requestCount} mục cần duyệt</Badge>
              </span>
            )
          }
        />
        {actionItems.length ? (
          actionItems.map(({ icon: Icon, actionIcon: ActionIcon, ...item }) => (
            <div className="admin-queue-row" key={item.label}>
              <Icon className="admin-v5-only" size={18} aria-hidden="true" />
              <div>
                <strong>{item.label}</strong>
                <small>{item.description}</small>
              </div>
              <Button
                variant={item.action === 'Duyệt ngay' ? 'primary' : 'secondary'}
                size="sm"
                aria-label={item.action}
                onClick={item.click}
              >
                {ActionIcon && <ActionIcon size={18} className="admin-v5-only" aria-hidden="true" />}
                {item.shortAction ?? item.action}
              </Button>
            </div>
          ))
        ) : (
          <div className="admin-all-clear">
            <CheckCircle2 size={20} /> Quán đang vận hành ổn định · Không có việc tồn đọng
          </div>
        )}
      </section>
      {(canEditShift || canAttendance) && (
        <section className="admin-v5-quick">
          <SectionTitle title="Thao tác nhanh" />
          <div>
            {canEditShift && <Button onClick={generate}>Tạo lịch</Button>}
            {canAttendance && (
              <Button variant="secondary" onClick={() => go('shifts/attendance')}>
                Chấm công{attendanceCount > 0 ? ` · ${attendanceCount}` : ''}
              </Button>
            )}
          </div>
        </section>
      )}
      {quick === 'assignment' && (
        <Dialog
          title="Điều phối ca"
          className="admin-quick-sheet"
          onClose={() => {
            setAssignment(undefined)
            setQuick(undefined)
          }}
        >
          {assignment ? (
            <ShiftAssignment
              data={data}
              save={save}
              shift={assignment}
              close={() => setAssignment(undefined)}
              quick
            />
          ) : shortages.length ? (
            shortages.map((shift) => (
              <div className="list-row" key={shift.id}>
                <div>
                  <strong>{shift.name}</strong>
                  <small>
                    {time(shift.startsAt)} – {time(shift.endsAt)} · Thiếu {shift.capacity - shift.registered}{' '}
                    vị trí
                  </small>
                </div>
                {canAssignShift && (
                  <Button size="sm" onClick={() => setAssignment(shift)}>
                    Điều phối
                  </Button>
                )}
              </div>
            ))
          ) : (
            <Empty>Không còn ca thiếu người hôm nay.</Empty>
          )}
        </Dialog>
      )}
      {quick === 'attendance' && (
        <Dialog
          title="Chấm công cần kiểm tra"
          className="admin-quick-sheet"
          onClose={() => setQuick(undefined)}
        >
          <AttendanceList {...{ data, token, save, flash }} onlyToday />
        </Dialog>
      )}
      {quick === 'requests' && (
        <Dialog
          title="Yêu cầu ca chờ duyệt"
          className="admin-quick-sheet"
          onClose={() => setQuick(undefined)}
        >
          <div className="stack">
            {canAssignShift && <CancellationRequests data={data} save={save} />}
            {canAttendance && <Requests {...{ data, token, save, flash }} pendingOnly />}
          </div>
        </Dialog>
      )}

      <Panel className="schedule-panel admin-current-shifts">
        <SectionTitle
          title="Ca làm hôm nay"
          sub={date(data.today, { weekday: 'long', day: 'numeric', month: 'numeric' })}
          action={
            <Button variant="ghost" size="sm" onClick={() => go('shifts')}>
              Lịch tuần <ArrowRight size={15} />
            </Button>
          }
        />
        <div className="schedule-rows">
          {today.length ? (
            today.map((s) => {
              const pct = Math.min(100, Math.round((s.registered / Math.max(1, s.capacity)) * 100))
              const understaffed = s.registered < s.capacity
              return (
                <div className="schedule-row" key={s.id}>
                  <span className="schedule-icon">
                    <Clock3 size={17} strokeWidth={1.75} />
                  </span>
                  <div>
                    <strong>{s.name}</strong>
                    <small className="tabular">
                      {time(s.startsAt)} – {time(s.endsAt)}
                    </small>
                    <div className={`fill-bar ${understaffed ? 'warn' : ''}`}>
                      <i style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                  <div className="schedule-row-meta">
                    <span className="staff-count">
                      <Users size={14} strokeWidth={1.75} /> {s.registered}/{s.capacity}
                    </span>
                    <Badge status={understaffed ? 'LOW' : 'ENOUGH'}>
                      {understaffed ? 'Thiếu người' : 'Đủ người'}
                    </Badge>
                    <ShiftTeam
                      data={data}
                      shift={s}
                      assign={
                        canAssignShift && s.endsAt > data.now
                          ? () => {
                              setAssignment(s)
                              setQuick('assignment')
                            }
                          : undefined
                      }
                    />
                  </div>
                </div>
              )
            })
          ) : (
            <Empty>Chưa có lịch hôm nay.</Empty>
          )}
        </div>
      </Panel>

      <div className="overview-grid">
        <Panel className="chart-panel">
          <SectionTitle
            title="Hoạt động cửa hàng"
            sub="Giờ công đã ghi nhận"
            action={
              <SegmentedTabs
                compact
                useTabRole
                ariaLabel="Khoảng thời gian biểu đồ"
                tabs={periodLabels}
                current={periodLabel}
                onChange={(label) => setDays(label === '30 ngày' ? 30 : label === '14 ngày' ? 14 : 7)}
              />
            }
          />
          <div className="chart-summary">
            <strong>
              {number(k?.hours ?? 0)} <span>giờ</span>
            </strong>
            <span className="chart-legend">
              <i /> Giờ công
            </span>
          </div>
          <div className="chart" role="img" aria-label={`Biểu đồ giờ công trong ${days} ngày`}>
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <AreaChart data={chart} margin={{ top: 12, right: 12, left: -12, bottom: 0 }}>
                <defs>
                  <linearGradient id="cungTeaArea" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#214e3c" stopOpacity={0.22} />
                    <stop offset="100%" stopColor="#214e3c" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} stroke="#e7e2d6" strokeDasharray="4 4" />
                <XAxis
                  dataKey="label"
                  tickLine={false}
                  axisLine={false}
                  tick={{ fontSize: 12, fill: '#6c7a72' }}
                  minTickGap={16}
                  tickMargin={8}
                />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  tick={{ fontSize: 12, fill: '#6c7a72' }}
                  tickCount={5}
                />
                <Tooltip
                  labelFormatter={(_, payload) =>
                    payload[0]?.payload?.date ? date(payload[0].payload.date) : ''
                  }
                  formatter={(x) => [`${number(Number(x))} giờ`, 'Giờ công']}
                />
                <Area
                  type="monotone"
                  dataKey="hours"
                  isAnimationActive={false}
                  stroke="#214e3c"
                  strokeWidth={2.2}
                  fill="url(#cungTeaArea)"
                  dot={false}
                  activeDot={{ r: 5, fill: '#214e3c', stroke: '#fdfbf7', strokeWidth: 2 }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel className="activity-panel">
          <SectionTitle
            title="Cảnh báo nguyên liệu"
            sub="Tình trạng trong ngày"
            action={<span className="count-pill">{summary.warnings}</span>}
          />
          {summary.stockBreakdown && stockTotal > 0 && (
            <div className="stock-bar" aria-hidden="true">
              {summary.stockBreakdown.enough > 0 && (
                <span className="seg-enough" style={{ flex: summary.stockBreakdown.enough }} />
              )}
              {summary.stockBreakdown.low > 0 && (
                <span className="seg-low" style={{ flex: summary.stockBreakdown.low }} />
              )}
              {summary.stockBreakdown.out > 0 && (
                <span className="seg-out" style={{ flex: summary.stockBreakdown.out }} />
              )}
              {summary.stockBreakdown.bad > 0 && (
                <span className="seg-bad" style={{ flex: summary.stockBreakdown.bad }} />
              )}
            </div>
          )}
          {summary.stockBreakdown && (
            <div className="stock-pills">
              <Badge status="ENOUGH">Đủ: {summary.stockBreakdown.enough}</Badge>
              <Badge status="LOW">Sắp hết: {summary.stockBreakdown.low}</Badge>
              <Badge status="OUT">Hết: {summary.stockBreakdown.out}</Badge>
              <Badge status="BAD">Có vấn đề: {summary.stockBreakdown.bad}</Badge>
            </div>
          )}
          <div className="alert-list">
            {alerts.length ? (
              alerts.slice(0, 3).map((item) => {
                const ingredient = data.ingredients.find((x) => x.id === item.ingredientId)
                return (
                  <div className="alert-row" key={item.id}>
                    <span className={`alert-icon ${item.status === 'OUT' ? 'out' : ''}`}>
                      <PackageOpen size={17} strokeWidth={1.75} />
                    </span>
                    <div>
                      <strong>{ingredient?.name}</strong>
                      <small>
                        {number(item.quantity)} {ingredient?.unit} còn lại
                      </small>
                    </div>
                    <Badge status={item.status} />
                  </div>
                )
              })
            ) : (
              <Empty>Nguyên liệu đang ổn định.</Empty>
            )}
          </div>
          {canWork && (
            <button type="button" className="text-button" onClick={() => go('work/stock')}>
              Xem báo cáo nguyên liệu <ArrowRight size={15} />
            </button>
          )}
        </Panel>

        <Panel className="check-panel">
          <SectionTitle
            title="Tiến độ checklist"
            sub="Công việc vận hành hôm nay"
            action={<ProgressRing done={summary.tasksDone} total={summary.tasksTotal} />}
          />
          <div className="check-rate">
            <strong>{summary.progress}%</strong>
            <span>
              {summary.tasksDone}/{summary.tasksTotal} công việc hoàn thành
            </span>
          </div>
          <p className="pending">
            <Activity size={16} strokeWidth={1.75} /> {summary.pending} công việc chưa hoàn thành
          </p>
          {canWork && (
            <button type="button" className="text-button" onClick={() => go('work')}>
              Xem công việc <ArrowRight size={15} />
            </button>
          )}
        </Panel>
      </div>
    </div>
  )
}
