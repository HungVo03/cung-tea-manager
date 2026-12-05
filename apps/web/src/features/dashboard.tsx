import { useState } from 'react'
import {
  Activity,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  CalendarPlus,
  ClipboardCheck,
  Clock3,
  Coffee,
  PackageOpen,
  Users,
  Wallet,
} from 'lucide-react'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useQuery } from '@tanstack/react-query'
import type { Dashboard, Workspace } from '../../../../packages/contracts/src/index'
import { Badge, Button, Empty, Meter, Panel, SectionTitle } from '../components/ui'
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
      tone: 'mint',
      hint: 'Đang làm / phân ca hôm nay',
      arrow: ArrowUpRight,
    },
    {
      label: 'Đi muộn hôm nay',
      value: summary.late,
      unit: 'người',
      icon: Clock3,
      tone: 'peach',
      hint: 'Theo dữ liệu chấm công',
      arrow: ArrowDownRight,
    },
    {
      label: 'Ca thiếu người',
      value: summary.understaffed,
      unit: 'ca',
      icon: CalendarDays,
      tone: 'sand',
      hint: 'Trong lịch làm hôm nay',
      arrow: ArrowUpRight,
    },
    {
      label: 'Lương dự kiến',
      value: money(summary.todayPayroll),
      unit: '',
      icon: Wallet,
      tone: 'lavender',
      hint: `${number(summary.todayHours)} giờ công hôm nay`,
      arrow: ArrowUpRight,
    },
  ]
  const chart =
    k?.chart.map((item, index, list) => ({
      ...item,
      label: shortDate(item.date),
      show: index === 0 || index === list.length - 1 || index % Math.ceil(list.length / 7) === 0,
    })) ?? []
  const metricPage = ['shifts', 'shifts', 'shifts', 'shifts/payroll']
  return (
    <div className="dashboard">
      <section className="hero">
        <div className="hero-content">
          <div className="hero-kicker">
            <Coffee size={14} /> CỬA HÀNG CƯNG TEA
          </div>
          <h2>Xin chào, {data.me.name.split(' ')[0]}!</h2>
          <p>Theo dõi ca làm, đội ngũ và công việc tại cửa hàng.</p>
          <Button variant="secondary" onClick={() => go('shifts')}>
            <CalendarDays size={16} /> Xem lịch làm việc <ArrowRight size={16} />
          </Button>
        </div>
      </section>
      <div className="metrics">
        {metrics.map(({ label, value, unit, icon: Icon, tone, hint, arrow: Arrow }, index) => (
          <button type="button" className="metric panel" key={label} onClick={() => go(metricPage[index])}>
            <div className="metric-top">
              <span className={`metric-icon ${tone}`}>
                <Icon size={19} />
              </span>
              <Arrow size={16} className="metric-arrow" />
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
        <div className="actions">
          <Button variant="secondary" onClick={() => go('shifts')}>
            Ca thiếu người: {summary.understaffed}
          </Button>
          <Button variant="secondary" onClick={() => go('shifts')}>
            Chấm công bất thường: {summary.attendanceAnomalies ?? summary.late}
          </Button>
          <Button variant="secondary" onClick={() => go('work')}>
            Công việc quá hạn: {summary.overdueTasks}
          </Button>
          <Button variant="secondary" onClick={() => go('work/stock')}>
            Nguyên liệu cảnh báo: {summary.warnings}
          </Button>
          <Button variant="secondary" onClick={() => go('work/stock')}>
            Chưa gửi báo cáo: {summary.missingStockReports}
          </Button>
          <Button variant="secondary" onClick={() => go('shifts/requests')}>
            Yêu cầu giờ công: {summary.pendingRequests}
          </Button>
          <Button variant="secondary" onClick={() => go('shifts')}>
            Yêu cầu hủy ca: {summary.pendingCancellations ?? 0}
          </Button>
          <Button variant="secondary" onClick={() => go('shifts/payroll')}>
            Kỳ lương chờ xác nhận: {summary.pendingPayroll}
          </Button>
        </div>
      </Panel>
      <div className="overview-grid">
        <Panel className="chart-panel">
          <SectionTitle
            title="Hoạt động cửa hàng"
            sub="Giờ công đã ghi nhận"
            action={
              <select
                aria-label="Khoảng thời gian biểu đồ"
                value={days}
                onChange={(e) => setDays(Number(e.target.value))}
              >
                <option value="7">7 ngày qua</option>
                <option value="14">14 ngày qua</option>
                <option value="30">30 ngày qua</option>
              </select>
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
              <AreaChart data={chart} margin={{ top: 13, right: 12, left: -13, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke="#e8ede6" strokeDasharray="4 4" />
                <XAxis
                  dataKey="label"
                  tickLine={false}
                  axisLine={false}
                  tick={{ fontSize: 10, fill: '#6b7972' }}
                  minTickGap={15}
                  tickMargin={10}
                />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  tick={{ fontSize: 10, fill: '#6b7972' }}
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
                  stroke="#376951"
                  strokeWidth={2.5}
                  fill="#e1ede1"
                  dot={false}
                  activeDot={{ r: 5 }}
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
          {summary.stockBreakdown && (
            <div className="stock-pills">
              <Badge status="ENOUGH">Đủ: {summary.stockBreakdown.enough}</Badge>
              <Badge status="LOW">Sắp hết: {summary.stockBreakdown.low}</Badge>
              <Badge status="OUT">Hết: {summary.stockBreakdown.out}</Badge>
              <Badge status="BAD">Chất lượng có vấn đề: {summary.stockBreakdown.bad}</Badge>
            </div>
          )}
          <div className="alert-list">
            {alerts.length ? (
              alerts.slice(0, 3).map((item) => {
                const ingredient = data.ingredients.find((x) => x.id === item.ingredientId)
                return (
                  <div className="alert-row" key={item.id}>
                    <span className={`alert-icon ${item.status === 'OUT' ? 'out' : ''}`}>
                      <PackageOpen size={17} />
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
              <Button variant="secondary" onClick={generate}>
                <CalendarPlus size={16} /> Tạo lịch
              </Button>
            }
          />
          <div className="schedule-rows">
            {today.length ? (
              today.map((s) => (
                <button type="button" className="schedule-row" key={s.id} onClick={() => go('shifts')}>
                  <span className="schedule-icon">
                    <Clock3 size={17} />
                  </span>
                  <div>
                    <strong>{s.name}</strong>
                    <small>
                      {time(s.startsAt)} – {time(s.endsAt)}
                    </small>
                  </div>
                  <span className="staff-count">
                    <Users size={15} /> {s.registered}/{s.capacity}
                  </span>
                  <Badge status={s.registered < s.capacity ? 'LOW' : 'ENOUGH'}>
                    {s.registered < s.capacity ? 'Thiếu người' : 'Đủ người'}
                  </Badge>
                </button>
              ))
            ) : (
              <Empty>Chưa có lịch hôm nay.</Empty>
            )}
          </div>
        </Panel>
        <Panel className="check-panel">
          <SectionTitle
            title="Tiến độ checklist"
            sub="Công việc vận hành hôm nay"
            action={
              <span className="metric-icon mint">
                <ClipboardCheck size={18} />
              </span>
            }
          />
          <div className="check-rate">
            <strong>{summary.progress}%</strong>
            <span>
              {summary.tasksDone}/{summary.tasksTotal} công việc hoàn thành
            </span>
          </div>
          <Meter value={summary.progress} />
          <p className="pending">
            <Activity size={16} /> {summary.pending} công việc chưa hoàn thành
          </p>
          <button type="button" className="text-button" onClick={() => go('work')}>
            Xem công việc <ArrowRight size={15} />
          </button>
        </Panel>
      </div>
    </div>
  )
}
