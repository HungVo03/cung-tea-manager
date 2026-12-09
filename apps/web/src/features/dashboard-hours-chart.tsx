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
              <stop offset="0%" stopColor="#1d4d3a" stopOpacity={0.22} />
              <stop offset="100%" stopColor="#1d4d3a" stopOpacity={0.01} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="#e2dcd0" strokeDasharray="4 4" />
          <XAxis
            dataKey="label"
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 12, fill: '#55645b' }}
            minTickGap={16}
            tickMargin={8}
          />
          <YAxis tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: '#55645b' }} tickCount={5} />
          <Tooltip
            contentStyle={{
              background: '#fdfcf9',
              border: '1px solid rgba(24, 44, 34, 0.18)',
              borderRadius: '12px',
              boxShadow: '0 10px 26px -10px rgba(24, 56, 44, 0.12)',
              fontSize: '12px',
            }}
            labelFormatter={(_, payload) => (payload[0]?.payload?.date ? date(payload[0].payload.date) : '')}
            formatter={(x) => [`${number(Number(x))} giờ`, 'Giờ công']}
          />
          <Area
            type="monotone"
            dataKey="hours"
            isAnimationActive={false}
            stroke="#1d4d3a"
            strokeWidth={2.2}
            fill="url(#cungTeaArea)"
            dot={false}
            activeDot={{ r: 5, fill: '#1d4d3a', stroke: '#fdfcf9', strokeWidth: 2 }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}
