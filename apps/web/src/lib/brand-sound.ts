export const SOUND_STORAGE_KEY = 'cung-tea-sound-enabled'

export const BRAND_SOUND_SPEC = {
  name: 'Cưng Chime & Boba Pop',
  durationMs: 1200,
  targetLufs: -14,
  pop: {
    startHz: 420,
    peakHz: 580,
    endHz: 380,
    attackMs: 6,
    decayMs: 75,
    releaseMs: 30,
  },
  chimeNotes: [
    { note: 'C6', hz: 1046.5, offsetMs: 90 },
    { note: 'E6', hz: 1318.5, offsetMs: 145 },
    { note: 'G6', hz: 1568.0, offsetMs: 200 },
  ],
  reverbTailSec: 1.1,
} as const

type AudioParamLike = {
  value: number
  setValueAtTime: (value: number, startTime: number) => void
  linearRampToValueAtTime: (value: number, endTime: number) => void
  exponentialRampToValueAtTime: (value: number, endTime: number) => void
}

type AudioNodeLike = {
  connect: (destination: unknown) => void
}

export type AudioContextLike = {
  currentTime: number
  sampleRate: number
  state: string
  destination: unknown
  resume: () => Promise<void>
  createGain: () => AudioNodeLike & { gain: AudioParamLike }
  createDynamicsCompressor?: () => AudioNodeLike & {
    threshold: AudioParamLike
    knee: AudioParamLike
    ratio: AudioParamLike
    attack: AudioParamLike
    release: AudioParamLike
  }
  createConvolver?: () => AudioNodeLike & { buffer: unknown }
  createBuffer?: (
    numberOfChannels: number,
    length: number,
    sampleRate: number,
  ) => {
    getChannelData: (channel: number) => Float32Array
  }
  createOscillator: () => AudioNodeLike & {
    type: string
    frequency: AudioParamLike
    start: (when?: number) => void
    stop: (when?: number) => void
  }
}

let sharedContext: AudioContextLike | null = null
let lastPlayedAtMs = -Infinity
const SOUND_COOLDOWN_MS = 2500

export function resetBrandSoundCooldown() {
  lastPlayedAtMs = -Infinity
}

export function isBrandSoundEnabled(): boolean {
  try {
    if (typeof localStorage === 'undefined') return true
    return localStorage.getItem(SOUND_STORAGE_KEY) !== 'off'
  } catch {
    return true
  }
}

export const SOUND_CHANGE_EVENT = 'cung-tea-sound-change'

export function setBrandSoundEnabled(enabled: boolean): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(SOUND_STORAGE_KEY, enabled ? 'on' : 'off')
    }
    if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
      window.dispatchEvent(new CustomEvent(SOUND_CHANGE_EVENT, { detail: enabled }))
    }
  } catch {
    // Ignore storage restriction
  }
}

function defaultAudioContext(): AudioContextLike | null {
  if (typeof window === 'undefined') return null
  if (sharedContext && sharedContext.state !== 'closed') return sharedContext
  const win = window as Window & {
    AudioContext?: new () => AudioContextLike
    webkitAudioContext?: new () => AudioContextLike
  }
  const Ctor = win.AudioContext ?? win.webkitAudioContext
  if (!Ctor) return null
  try {
    sharedContext = new Ctor()
    return sharedContext
  } catch {
    return null
  }
}

function buildReverbImpulse(ctx: AudioContextLike, durationSec: number): unknown {
  if (!ctx.createBuffer) return null
  const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec))
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate)
  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel)
    for (let i = 0; i < length; i++) {
      const decay = (1 - i / length) ** 2.8
      const seed = Math.sin((i + 1) * (channel === 0 ? 12.9898 : 78.233)) * 43758.5453
      const white = (seed - Math.floor(seed)) * 2 - 1
      data[i] = white * decay * 0.45
    }
  }
  return buffer
}

export async function playBrandSound(options?: {
  force?: boolean
  nowMs?: number
  createContext?: () => AudioContextLike | null
}): Promise<boolean> {
  const force = options?.force ?? false
  if (!force && !isBrandSoundEnabled()) return false

  const nowMs = options?.nowMs ?? Date.now()
  if (!force && nowMs - lastPlayedAtMs < SOUND_COOLDOWN_MS) return false

  const ctx = options?.createContext ? options.createContext() : defaultAudioContext()
  if (!ctx) return false

  try {
    if (ctx.state === 'suspended') {
      await ctx.resume()
    }
  } catch {
    return false
  }

  lastPlayedAtMs = nowMs

  const t0 = ctx.currentTime + 0.01
  const masterGain = ctx.createGain()
  masterGain.gain.setValueAtTime(0.85, t0)

  if (ctx.createDynamicsCompressor) {
    const limiter = ctx.createDynamicsCompressor()
    limiter.threshold.setValueAtTime(-16, t0)
    limiter.knee.setValueAtTime(12, t0)
    limiter.ratio.setValueAtTime(3.5, t0)
    limiter.attack.setValueAtTime(0.005, t0)
    limiter.release.setValueAtTime(0.18, t0)
    masterGain.connect(limiter)
    limiter.connect(ctx.destination)
  } else {
    masterGain.connect(ctx.destination)
  }

  let reverbInput: AudioNodeLike | null = null
  if (ctx.createConvolver && ctx.createBuffer) {
    const impulse = buildReverbImpulse(ctx, BRAND_SOUND_SPEC.reverbTailSec)
    if (impulse) {
      const convolver = ctx.createConvolver()
      convolver.buffer = impulse
      const wetGain = ctx.createGain()
      wetGain.gain.setValueAtTime(0.22, t0)
      convolver.connect(wetGain)
      wetGain.connect(masterGain)
      reverbInput = convolver
    }
  }

  // Pha 1: Boba Pop (420 -> 580 -> 380 Hz, 110ms)
  const pop = ctx.createOscillator()
  const popGain = ctx.createGain()
  pop.type = 'sine'
  pop.frequency.setValueAtTime(BRAND_SOUND_SPEC.pop.startHz, t0)
  pop.frequency.exponentialRampToValueAtTime(BRAND_SOUND_SPEC.pop.peakHz, t0 + 0.028)
  pop.frequency.exponentialRampToValueAtTime(BRAND_SOUND_SPEC.pop.endHz, t0 + 0.095)

  popGain.gain.setValueAtTime(0.0001, t0)
  popGain.gain.linearRampToValueAtTime(0.24, t0 + BRAND_SOUND_SPEC.pop.attackMs / 1000)
  popGain.gain.exponentialRampToValueAtTime(0.05, t0 + 0.081)
  popGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.111)

  pop.connect(popGain)
  popGain.connect(masterGain)
  pop.start(t0)
  pop.stop(t0 + 0.12)

  // Pha 2: Cưng Chime (C6 - E6 - G6 glass bell with soft harmonic & ~1.2s tail)
  for (const item of BRAND_SOUND_SPEC.chimeNotes) {
    const start = t0 + item.offsetMs / 1000
    const end = t0 + BRAND_SOUND_SPEC.durationMs / 1000

    const osc = ctx.createOscillator()
    const oscGain = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(item.hz, start)

    oscGain.gain.setValueAtTime(0.0001, start)
    oscGain.gain.linearRampToValueAtTime(0.16, start + 0.012)
    oscGain.gain.exponentialRampToValueAtTime(0.02, start + 0.35)
    oscGain.gain.exponentialRampToValueAtTime(0.0001, end)

    osc.connect(oscGain)
    oscGain.connect(masterGain)
    if (reverbInput) oscGain.connect(reverbInput)
    osc.start(start)
    osc.stop(end + 0.02)

    const shimmer = ctx.createOscillator()
    const shimmerGain = ctx.createGain()
    shimmer.type = 'triangle'
    shimmer.frequency.setValueAtTime(item.hz * 2, start)
    shimmerGain.gain.setValueAtTime(0.0001, start)
    shimmerGain.gain.linearRampToValueAtTime(0.025, start + 0.008)
    shimmerGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.28)
    shimmer.connect(shimmerGain)
    shimmerGain.connect(masterGain)
    shimmer.start(start)
    shimmer.stop(start + 0.3)
  }

  return true
}
