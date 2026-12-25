import type { AdHooks, Platform } from './types.ts'

const SDK_URL = 'https://game-cdn.poki.com/scripts/v2/poki-sdk.js'
/** Startup waits this long for the SDK, then goes on without portal features. */
const INIT_TIMEOUT_MS = 6000

/** The part of the Poki SDK v2 the game uses (sdk.poki.com/html5). */
export interface PokiSdk {
  init(): Promise<unknown>
  gameLoadingFinished(): void
  gameplayStart(): void
  gameplayStop(): void
  commercialBreak(onStart?: () => void): Promise<unknown>
  rewardedBreak(onStart?: () => void): Promise<boolean>
}

declare global {
  interface Window {
    PokiSDK?: PokiSdk
  }
}

function loadSdk(): Promise<PokiSdk | null> {
  // Already on the page (Poki's inspector, a test double): use it.
  if (window.PokiSDK) return Promise.resolve(window.PokiSDK)
  return new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = SDK_URL
    script.onload = () => resolve(window.PokiSDK ?? null)
    script.onerror = () => reject(new Error('Poki SDK failed to load'))
    document.head.append(script)
  })
}

function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const expired = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`Poki SDK not ready after ${ms} ms`)), ms)
  })
  return Promise.race([work, expired]).finally(() => clearTimeout(timer))
}

export interface PokiOptions {
  /** Loads the SDK; tests pass a fake portal. */
  loadSdk?: () => Promise<PokiSdk | null>
  initTimeoutMs?: number
}

/**
 * Poki SDK v2. Poki decides when a commercial break really shows an ad, so the game offers one before
 * every next order. gameplayStart/Stop never repeat the same call twice in a row.
 */
export function pokiPlatform(options: PokiOptions = {}): Platform {
  const { initTimeoutMs = INIT_TIMEOUT_MS } = options
  const load = options.loadSdk ?? loadSdk
  let sdk: PokiSdk | null = null
  /** Poki asks games to keep running after a failed init; the signals still go out, only ads stay off. */
  let ads = false
  let playing = false
  let loaded = false

  /** Runs one break; audio comes back exactly once, and only if the break muted it. */
  const breakWith = async <T>(run: (sdk: PokiSdk, onStart: () => void) => Promise<T>, hooks: AdHooks, fallback: T): Promise<T> => {
    if (!sdk || !ads) return fallback
    let begun = false
    const onStart = () => {
      if (begun) return
      begun = true
      hooks.started()
    }
    try {
      return await run(sdk, onStart)
    } catch {
      return fallback
    } finally {
      if (begun) hooks.ended()
    }
  }

  return {
    name: 'poki',
    get adsEnabled() {
      return ads
    },
    async init() {
      try {
        const found = await withTimeout(load(), initTimeoutMs)
        if (!found) return
        sdk = found
        try {
          await withTimeout(found.init(), initTimeoutMs)
          ads = true
        } catch {
          ads = false
        }
      } catch {
        // Blocked (ad blockers), offline or too slow: the game runs exactly like the local build.
        sdk = null
      }
    },
    locale: () => null,
    device: () => null,
    forcedMute: () => false,
    onForcedMuteChange: () => {},
    loadingStart: () => {},
    loadingStop: () => {
      if (loaded) return
      loaded = true
      sdk?.gameLoadingFinished()
    },
    gameplayStart: () => {
      if (playing) return
      playing = true
      sdk?.gameplayStart()
    },
    gameplayStop: () => {
      if (!playing) return
      playing = false
      sdk?.gameplayStop()
    },
    happytime: () => {},
    async midgame(hooks) {
      await breakWith((s, onStart) => s.commercialBreak(onStart), hooks, undefined)
    },
    rewarded: (hooks) => breakWith((s, onStart) => s.rewardedBreak(onStart).then((r) => r === true), hooks, false),
  }
}
