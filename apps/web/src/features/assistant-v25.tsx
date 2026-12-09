import { useState } from 'react'
import { ArrowRight, Bot, ShieldCheck } from 'lucide-react'
import { Badge, Button, Panel, SectionTitle } from '../components/ui'
import { api } from '../lib/client'

type AssistantLink = {
  label: string
  route: string
}

type AssistantQueryResult = {
  answer: string
  mode: 'RULE_BASED' | 'AI_PROVIDER'
  fallbackReason?: string
  period: {
    days: number
    from: string
    to: string
  }
  asOf: string
  missingData: string[]
  links: AssistantLink[]
  readOnly: true
}

const QUICK_QUESTIONS = [
  'Tồn kho sắp hết và lô sắp hết hạn?',
  'Tình hình công lương hiện tại?',
  'Sản xuất và giá vốn kỳ này?',
]

export function AssistantV25Card({ token, go }: { token?: string; go: (page: string) => void }) {
  const [question, setQuestion] = useState('')
  const [periodDays, setPeriodDays] = useState<7 | 14 | 30>(7)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState<AssistantQueryResult | null>(null)

  const submitQuery = async (text?: string) => {
    const q = (text ?? question).trim()
    if (!q) {
      setError('Vui lòng nhập câu hỏi cần tra cứu.')
      return
    }
    setLoading(true)
    setError('')
    try {
      const res = await api<{ data: AssistantQueryResult }>('assistant-query', token, {
        method: 'POST',
        body: { question: q, periodDays },
      })
      setResult(res.data)
      if (text) setQuestion(text)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể truy vấn trợ lý điều hành.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <Panel className="assistant-v25-panel">
      <SectionTitle
        title="Trợ lý điều hành (chỉ đọc)"
        sub="Tổng hợp nhanh tồn kho, giá vốn và công lương — không tự sửa dữ liệu"
        action={
          <Badge status="ENOUGH">
            <ShieldCheck size={14} /> Chỉ đọc
          </Badge>
        }
      />

      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '10px' }}>
        {([7, 14, 30] as const).map((d) => (
          <Button
            key={d}
            type="button"
            variant={periodDays === d ? 'primary' : 'secondary'}
            onClick={() => setPeriodDays(d)}
            style={{ minHeight: '44px' }}
          >
            {d} ngày
          </Button>
        ))}
      </div>

      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '10px' }}>
        {QUICK_QUESTIONS.map((item) => (
          <button
            key={item}
            type="button"
            className="text-button"
            style={{
              minHeight: '44px',
              padding: '8px 12px',
              borderRadius: '10px',
              border: '1px solid rgba(24, 39, 32, 0.12)',
              background: '#fdfcf9',
            }}
            onClick={() => void submitQuery(item)}
            disabled={loading}
          >
            <Bot size={15} /> {item}
          </button>
        ))}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault()
          void submitQuery()
        }}
        style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}
      >
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Hỏi nhanh tình hình kho, lô, giá vốn hoặc kỳ lương..."
          aria-label="Câu hỏi trợ lý điều hành"
          style={{
            flex: '1 1 220px',
            minHeight: '44px',
            padding: '10px 12px',
            borderRadius: '10px',
            border: '1px solid rgba(24, 39, 32, 0.18)',
            background: '#fdfcf9',
            color: '#182720',
          }}
        />
        <Button type="submit" disabled={loading} style={{ minHeight: '44px' }}>
          {loading ? 'Đang tổng hợp...' : 'Tra cứu'}
        </Button>
      </form>

      {error && (
        <p role="alert" style={{ color: '#9f2d20', marginTop: '10px', marginBottom: 0 }}>
          {error}
        </p>
      )}

      {result && (
        <div
          style={{
            marginTop: '12px',
            padding: '12px',
            borderRadius: '12px',
            background: '#f5f1e8',
            border: '1px solid rgba(24, 39, 32, 0.1)',
          }}
        >
          <p style={{ margin: '0 0 8px 0', color: '#182720', lineHeight: 1.5 }}>{result.answer}</p>
          <p style={{ margin: '0 0 8px 0', fontSize: '12px', color: '#55645b' }}>
            Kỳ: {result.period.from} → {result.period.to} · Chế độ:{' '}
            {result.mode === 'AI_PROVIDER' ? 'AI tổng hợp' : 'Quy tắc nội bộ'}
            {result.fallbackReason ? ` (${result.fallbackReason})` : ''}
          </p>
          {result.missingData.length > 0 && (
            <p style={{ margin: '0 0 8px 0', fontSize: '13px', color: '#8a5300' }}>
              Cảnh báo thiếu dữ liệu: {result.missingData.join('; ')}
            </p>
          )}
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            {result.links.map((link) => (
              <button
                key={link.route}
                type="button"
                className="text-button"
                style={{ minHeight: '44px' }}
                onClick={() => go(link.route)}
              >
                {link.label} <ArrowRight size={14} />
              </button>
            ))}
          </div>
        </div>
      )}
    </Panel>
  )
}
