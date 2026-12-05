import { useState } from 'react'
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  CalendarPlus,
  Clock3,
  Coffee,
  PackageOpen,
  Users,
  Wallet,
} from 'lucide-react'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useQuery } from '@tanstack/react-query'
import type { Dashboard, Workspace } from '../../../../packages/contracts/src/index'
import { ProgressRing, SegmentedTabs } from '../components/lucian'
import { Badge, Button, Empty, Panel, SectionTitle } from '../components/ui'
import { api, date, money, number, shortDate, time } from '../lib/client'

export function DashboardPage({
  data,
  token,
  go,
  generate,
}: {
  data: Workspace
  token: string
  go: (page: string) => void
  generate: () => void
}) {
  const [days, setDays] = useState(7)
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
  const metrics = [
    {
      label: 'Đang làm việc',
      value: `${summary.working}/${summary.scheduledToday ?? summary.working}`,
      unit: 'người',
      icon: Users,
      tone: 'accent',
      hint: 'Đang làm / phân ca hôm nay',
      page: 'shifts',
    },
    {
      label: 'Đi muộn hôm nay',
      value: summary.late,
      unit: 'người',
      icon: Clock3,
      tone: summary.late > 0 ? 'alert' : 'neutral',
      hint: 'Theo dữ liệu chấm công',
      page: 'shifts',
    },
    {
      label: 'Ca thiếu người',
      value: summary.understaffed,
      unit: 'ca',
      icon: CalendarDays,
      tone: summary.understaffed > 0 ? 'alert' : 'neutral',
      hint: 'Trong lịch làm hôm nay',
      page: 'shifts',
    },
    {
      label: 'Lương dự kiến',
      value: money(summary.todayPayroll),
      unit: '',
      icon: Wallet,
      tone: 'neutral',
      hint: `${number(summary.todayHours)} giờ công hôm nay`,
      page: 'shifts/payroll',
    },
  ]

  const actionItems = [
    { label: 'Ca thiếu người', count: summary.understaffed, target: 'shifts' },
    { label: 'Chấm công bất thường', count: summary.attendanceAnomalies ?? summary.late, target: 'shifts' },
    { label: 'Công việc quá hạn', count: summary.overdueTasks, target: 'work' },
    { label: 'Nguyên liệu cảnh báo', count: summary.warnings, target: 'work/stock' },
    { label: 'Chưa gửi báo cáo', count: summary.missingStockReports, target: 'work/stock' },
    { label: 'Yêu cầu giờ công', count: summary.pendingRequests, target: 'shifts/requests' },
    { label: 'Yêu cầu hủy ca', count: summary.pendingCancellations ?? 0, target: 'shifts' },
    { label: 'Kỳ lương chờ xác nhận', count: summary.pendingPayroll, target: 'shifts/payroll' },
  ].sort((a, b) => Number(b.count > 0) - Number(a.count > 0) || b.count - a.count)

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
      <section className="hero-compact">
        <div className="hero-compact-copy">
          <div className="hero-compact-meta">
            <Coffee size={15} strokeWidth={1.75} />
            <span>{date(data.today, { weekday: 'long', day: '2-digit', month: '2-digit' })}</span>
          </div>
          <h2>{data.settings?.name ?? 'Cưng Tea'}</h2>
          <p>Theo dõi ca làm, đội ngũ và công việc trong ngày</p>
        </div>
        <Button variant="secondary" onClick={() => go('shifts')}>
          <CalendarDays size={16} strokeWidth={1.75} /> Xem lịch làm việc <ArrowRight size={15} />
        </Button>
      </section>

      <div className="metrics">
        {metrics.map(({ label, value, unit, icon: Icon, tone, hint, page }) => (
          <button type="button" className="metric panel" key={label} onClick={() => go(page)}>
            <div className="metric-top">
              <span
                className={`metric-icon ${tone === 'alert' ? 'alert' : tone === 'accent' ? 'accent' : ''}`}
              >
                <Icon size={18} strokeWidth={1.75} />
              </span>
              <ArrowUpRight size={16} className="metric-arrow" strokeWidth={1.75} />
            </div>
            <div className="metric-label">{label}</div>
            <div className="metric-value">
              {value} {unit && <small>{unit}</small>}
            </div>
            <div className="metric-hint">{hint}</div>
          </button>
        ))}
      </div>

      <Panel>
        <SectionTitle
          title="Trung tâm xử lý"
          sub={`Báo cáo nguyên liệu: ${summary.stockReports}/${summary.shiftCount} ca`}
        />
        <div className="action-queue-grid">
          {actionItems.map((item) => (
            <button
              type="button"
              key={item.label}
              className={`action-tile ${item.count > 0 ? 'urgent' : ''}`}
              onClick={() => go(item.target)}
            >
              <span>{item.label}</span>
              <span className="action-tile-count">{item.count}</span>
            </button>
          ))}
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
          <button type="button" className="text-button" onClick={() => go('work/stock')}>
            Xem báo cáo nguyên liệu <ArrowRight size={15} />
          </button>
        </Panel>

        <Panel className="schedule-panel">
          <SectionTitle
            title="Ca làm hôm nay"
            sub={date(data.today, { weekday: 'long', day: 'numeric', month: 'numeric' })}
            action={
              <Button variant="secondary" size="sm" onClick={generate}>
                <CalendarPlus size={15} strokeWidth={1.75} /> Tạo lịch
              </Button>
            }
          />
          <div className="schedule-rows">
            {today.length ? (
              today.map((s) => {
                const pct = Math.min(100, Math.round((s.registered / Math.max(1, s.capacity)) * 100))
                const understaffed = s.registered < s.capacity
                return (
                  <button type="button" className="schedule-row" key={s.id} onClick={() => go('shifts')}>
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
                    </div>
                  </button>
                )
              })
            ) : (
              <Empty>Chưa có lịch hôm nay.</Empty>
            )}
          </div>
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
          <button type="button" className="text-button" onClick={() => go('work')}>
            Xem công việc <ArrowRight size={15} />
          </button>
        </Panel>
      </div>
    </div>
  )
}
