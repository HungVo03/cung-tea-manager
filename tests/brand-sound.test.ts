import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  BRAND_SOUND_SPEC,
  SOUND_STORAGE_KEY,
  isBrandSoundEnabled,
  playBrandSound,
  resetBrandSoundCooldown,
  setBrandSoundEnabled,
} from '../apps/web/src/lib/brand-sound'

function createFakeAudioContext() {
  const oscillators: Array<{
    type: string
    freqValues: number[]
    startedAt: number[]
    stoppedAt: number[]
  }> = []

  const makeParam = (initial = 0) => ({
    value: initial,
    setValueAtTime: vi.fn((v: number) => v),
    linearRampToValueAtTime: vi.fn((v: number) => v),
    exponentialRampToValueAtTime: vi.fn((v: number) => v),
  })

  const ctx = {
    currentTime: 10,
    sampleRate: 44100,
    state: 'running' as const,
    destination: { kind: 'destination' },
    resume: vi.fn(async () => undefined),
    createGain: vi.fn(() => ({
      gain: makeParam(1),
      connect: vi.fn(),
    })),
    createDynamicsCompressor: vi.fn(() => ({
      threshold: makeParam(-16),
      knee: makeParam(12),
      ratio: makeParam(3.5),
      attack: makeParam(0.005),
      release: makeParam(0.18),
      connect: vi.fn(),
    })),
    createConvolver: vi.fn(() => ({
      buffer: null as unknown,
      connect: vi.fn(),
    })),
    createBuffer: vi.fn((channels: number, length: number, sampleRate: number) => ({
      numberOfChannels: channels,
      length,
      sampleRate,
      getChannelData: () => new Float32Array(length),
    })),
    createOscillator: vi.fn(() => {
      const record = {
        type: 'sine',
        freqValues: [] as number[],
        startedAt: [] as number[],
        stoppedAt: [] as number[],
      }
      oscillators.push(record)
      return {
        get type() {
          return record.type
        },
        set type(v: string) {
          record.type = v
        },
        frequency: {
          value: 440,
          setValueAtTime: vi.fn((v: number) => {
            record.freqValues.push(v)
          }),
          linearRampToValueAtTime: vi.fn((v: number) => {
            record.freqValues.push(v)
          }),
          exponentialRampToValueAtTime: vi.fn((v: number) => {
            record.freqValues.push(v)
          }),
        },
        connect: vi.fn(),
        start: vi.fn((t = 0) => {
          record.startedAt.push(t)
        }),
        stop: vi.fn((t = 0) => {
          record.stoppedAt.push(t)
        }),
      }
    }),
  }

  return { ctx, oscillators }
}

describe('Brand Sound Cưng Chime & Boba Pop', () => {
  const storage = new Map<string, string>()

  beforeEach(() => {
    storage.clear()
    resetBrandSoundCooldown()
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => storage.get(k) ?? null,
      setItem: (k: string, v: string) => {
        storage.set(k, v)
      },
      removeItem: (k: string) => {
        storage.delete(k)
      },
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('định nghĩa đúng thông số Boba Pop 400–600 Hz và hợp âm C6–E6–G6 1.2s (-14 LUFS)', () => {
    expect(BRAND_SOUND_SPEC.name).toBe('Cưng Chime & Boba Pop')
    expect(BRAND_SOUND_SPEC.durationMs).toBe(1200)
    expect(BRAND_SOUND_SPEC.targetLufs).toBe(-14)
    expect(BRAND_SOUND_SPEC.pop.startHz).toBeGreaterThanOrEqual(400)
    expect(BRAND_SOUND_SPEC.pop.peakHz).toBeLessThanOrEqual(600)
    expect(BRAND_SOUND_SPEC.chimeNotes.map((n) => n.note)).toEqual(['C6', 'E6', 'G6'])
  })

  it('lưu và đọc trạng thái bật/tắt âm thanh trong localStorage', () => {
    expect(isBrandSoundEnabled()).toBe(true)
    setBrandSoundEnabled(false)
    expect(storage.get(SOUND_STORAGE_KEY)).toBe('off')
    expect(isBrandSoundEnabled()).toBe(false)
    setBrandSoundEnabled(true)
    expect(storage.get(SOUND_STORAGE_KEY)).toBe('on')
    expect(isBrandSoundEnabled()).toBe(true)
  })

  it('phát đủ Boba Pop + 3 nốt chuông C6–E6–G6 qua Web Audio API và tôn trọng tắt/cooldown', async () => {
    const { ctx, oscillators } = createFakeAudioContext()

    setBrandSoundEnabled(false)
    const mutedPlay = await playBrandSound({ createContext: () => ctx })
    expect(mutedPlay).toBe(false)
    expect(oscillators).toHaveLength(0)

    // force: true vẫn nghe thử được kể cả khi đang tắt tự động
    const forcedPlay = await playBrandSound({ force: true, createContext: () => ctx })
    expect(forcedPlay).toBe(true)
    expect(oscillators.length).toBeGreaterThanOrEqual(4)
    expect(oscillators[0].freqValues).toContain(BRAND_SOUND_SPEC.pop.startHz)
    expect(oscillators[0].freqValues).toContain(BRAND_SOUND_SPEC.pop.peakHz)
    const allFreqs = oscillators.flatMap((o) => o.freqValues)
    for (const note of BRAND_SOUND_SPEC.chimeNotes) {
      expect(allFreqs).toContain(note.hz)
    }

    // Bật lại tự động: lần 1 phát, lần 2 trong cooldown bị bỏ qua
    setBrandSoundEnabled(true)
    resetBrandSoundCooldown()
    const countBefore = oscillators.length
    expect(await playBrandSound({ createContext: () => ctx, nowMs: 10_000 })).toBe(true)
    expect(oscillators.length).toBeGreaterThan(countBefore)
    const countAfterFirst = oscillators.length
    expect(await playBrandSound({ createContext: () => ctx, nowMs: 10_500 })).toBe(false)
    expect(oscillators.length).toBe(countAfterFirst)

    // Không có AudioContext trả về false an toàn
    expect(await playBrandSound({ force: true, createContext: () => null })).toBe(false)
  })
})
