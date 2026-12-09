import { useState, type KeyboardEvent, type PointerEvent } from 'react'
import { Area, AreaChart, CartesianGrid, ReferenceDot, ResponsiveContainer, XAxis, YAxis } from 'recharts'
import type { Dashboard } from '../../../../packages/contracts/src/index'
import { date, number, shortDate } from '../lib/client'
import { Badge } from '../components/ui'

const axisWidth = 38
const chartRight = 14

export function ReportHoursChart({ report, previous }: { report: Dashboard; previous?: Dashboard }) {
  const [index, setIndex] = useState<number>()
  const last = report.chart.length - 1
  const selected = index === undefined ? undefined : report.chart[index]
  const change =
    previous && previous.hours > 0
      ? Math.round((100 * (report.hours - previous.hours)) / previous.hours)
      : undefined
  const selectAt = (event: PointerEvent<HTMLDivElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect()
    const width = Math.max(1, bounds.width - axisWidth - chartRight)
    const position = (event.clientX - bounds.left - axisWidth) / width
    setIndex(Math.min(last, Math.max(0, Math.round(position * last))))
  }
  const selectWithKeyboard = (event: KeyboardEvent<HTMLDivElement>) => {
    const current = index ?? 0
    const targets: Record<string, number | undefined> = {
      Home: 0,
      End: last,
      ArrowLeft: Math.max(0, current - 1),
      ArrowRight: Math.min(last, current + 1),
      ArrowUp: Math.min(last, current + 1),
      ArrowDown: Math.max(0, current - 1),
    }
    const next = targets[event.key]
    if (next === undefined) return
    event.preventDefault()
    setIndex(next)
  }
  if (last < 0) return null

  return (
    <div className="admin-chart-section">
      <div className="chart-summary">
        <strong>
          {number(selected?.hours ?? report.hours)} <span>giờ</span>
        </strong>
        <span>{selected ? date(selected.date) : 'Tổng kỳ đang xem'}</span>
        {change !== undefined && (
          <Badge status={change < 0 ? 'LOW' : 'ENOUGH'}>
            {change > 0 ? '+' : ''}
            {change}% so với kỳ trước
          </Badge>
        )}
      </div>
      <div
        className="chart admin-report-chart"
        role="slider"
        tabIndex={0}
        aria-label="Xem giờ công theo ngày"
        aria-valuemin={0}
        aria-valuemax={last}
        aria-valuenow={index ?? 0}
        aria-valuetext={
          selected ? `${date(selected.date)} · ${number(selected.hours)} giờ` : 'Tổng kỳ đang xem'
        }
        onPointerDown={selectAt}
        onPointerMove={selectAt}
        onKeyDown={selectWithKeyboard}
        onPointerLeave={(event) => {
          if (event.pointerType === 'mouse') setIndex(undefined)
        }}
      >
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <AreaChart
            data={report.chart}
            accessibilityLayer={false}
            margin={{ top: 12, right: chartRight, left: 0, bottom: 0 }}
          >
            <CartesianGrid vertical={false} stroke="#e2dcd0" strokeDasharray="4 4" />
            <XAxis
              dataKey="date"
              tickFormatter={shortDate}
              axisLine={false}
              tickLine={false}
              minTickGap={18}
              tick={{ fontSize: 12, fill: '#55645b' }}
            />
            <YAxis
              width={axisWidth}
              axisLine={false}
              tickLine={false}
              tickCount={5}
              tick={{ fontSize: 12, fill: '#55645b' }}
            />
            <Area
              type="monotone"
              dataKey="hours"
              name="Giờ công"
              isAnimationActive={false}
              stroke="#1d4d3a"
              strokeWidth={2}
              fill="#d5e9dc"
              dot={last === 0}
            />
            {selected && (
              <ReferenceDot x={selected.date} y={selected.hours} r={4} fill="#14452f" stroke="#fff" />
            )}
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}
