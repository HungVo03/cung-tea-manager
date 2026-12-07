import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { date, number } from '../lib/client'

export type DashboardChartPoint = {
  date: string
  hours: number
  label: string
}

export function DashboardHoursChart({ chart, days }: { chart: DashboardChartPoint[]; days: number }) {
  return (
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
          <YAxis tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: '#6c7a72' }} tickCount={5} />
          <Tooltip
            labelFormatter={(_, payload) => (payload[0]?.payload?.date ? date(payload[0].payload.date) : '')}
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
  )
}
