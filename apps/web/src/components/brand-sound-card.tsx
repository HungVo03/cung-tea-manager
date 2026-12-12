import { useEffect, useRef, useState } from 'react'
import { Volume2 } from 'lucide-react'
import {
  BRAND_SOUND_SPEC,
  SOUND_CHANGE_EVENT,
  isBrandSoundEnabled,
  playBrandSound,
  setBrandSoundEnabled,
} from '../lib/brand-sound'
import { SwitchControl } from './lucian'
import { Button } from './ui'

export function useBrandSoundSetting() {
  const [enabled, setEnabled] = useState(() => isBrandSoundEnabled())

  useEffect(() => {
    const sync = () => setEnabled(isBrandSoundEnabled())
    window.addEventListener(SOUND_CHANGE_EVENT, sync)
    window.addEventListener('storage', sync)
    return () => {
      window.removeEventListener(SOUND_CHANGE_EVENT, sync)
      window.removeEventListener('storage', sync)
    }
  }, [])

  const toggle = (next: boolean) => {
    setBrandSoundEnabled(next)
    setEnabled(next)
  }

  return { enabled, toggle }
}

export function BrandSoundPreviewCard() {
  const { enabled, toggle } = useBrandSoundSetting()
  const [playing, setPlaying] = useState(false)
  const timerRef = useRef<number | undefined>(undefined)

  useEffect(() => () => window.clearTimeout(timerRef.current), [])

  const preview = async () => {
    window.clearTimeout(timerRef.current)
    const ok = await playBrandSound({ force: true })
    if (!ok) return
    setPlaying(true)
    timerRef.current = window.setTimeout(() => setPlaying(false), BRAND_SOUND_SPEC.durationMs)
  }

  return (
    <div className="brand-sound-card">
      <div className="brand-sound-head">
        <div>
          <strong>Âm thanh thương hiệu · {BRAND_SOUND_SPEC.name}</strong>
          <small>Phát khi ứng dụng đang mở. Thông báo khi ứng dụng đóng dùng âm thanh của điện thoại.</small>
        </div>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          className={playing ? 'is-playing' : undefined}
          onClick={() => void preview()}
        >
          <Volume2 size={15} aria-hidden="true" />
          <span>Nghe thử</span>
          <span className={`brand-sound-bars ${playing ? 'is-playing' : ''}`} aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
          </span>
        </Button>
      </div>
      <div className="brand-sound-switch">
        <SwitchControl
          label="Phát âm thanh khi ứng dụng đang mở"
          checked={enabled}
          onChange={(next) => toggle(next)}
        />
      </div>
    </div>
  )
}
