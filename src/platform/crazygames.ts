import type { AdHooks, Platform } from './types.ts'

const SDK_URL = 'https://sdk.crazygames.com/crazygames-sdk-v3.js'
const MIDGAME_GAP_MS = 3 * 60_000
/** Startup waits this long for the SDK, then goes on without portal features. */
const INIT_TIMEOUT_MS = 6000

interface AdCallbacks {
  adStarted: () => void
  adFinished: () => void
  adError: (error: unknown) => void
}

export interface CrazySdk {
  init(): Promise<void>
  environment: 'uninitialized' | 'local' | 'crazygames' | 'disabled'
  game: {
    gameplayStart(): void
    gameplayStop(): void
    loadingStart(): void
    loadingStop(): void
    happytime(): void
    settings: { muteAudio?: boolean }
    addSettingsChangeListener(listener: (settings: { muteAudio?: boolean }) => void): void
  }
  ad: { requestAd(type: 'midgame' | 'rewarded', callbacks: AdCallbacks): void }
  user: { systemInfo?: { locale?: string; countryCode?: string; device?: { type?: string } } }
}

declare global {
  interface Window {
    CrazyGames?: { SDK: CrazySdk }
  }
}

function loadSdk(): Promise<CrazySdk | null> {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = SDK_URL
    script.onload = () => resolve(window.CrazyGames?.SDK ?? null)
    script.onerror = () => reject(new Error('CrazyGames SDK failed to load'))
    document.head.append(script)
  })
}

function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const expired = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`CrazyGames SDK not ready after ${ms} ms`)), ms)
  })
  return Promise.race([work, expired]).finally(() => clearTimeout(timer))
}

export interface CrazyGamesOptions {
  /** Loads the SDK; tests pass a fake portal. */
  loadSdk?: () => Promise<CrazySdk | null>
  initTimeoutMs?: number
  now?: () => number
}

/**
 * CrazyGames SDK v3. Basic Launch has no ads, so `fullLaunch` false keeps the ad calls out entirely.
 * gameplayStart/Stop never repeat the same call twice in a row.
 */
export function crazyGamesPlatform(fullLaunch: boolean, options: CrazyGamesOptions = {}): Platform {
  const { initTimeoutMs = INIT_TIMEOUT_MS, now = Date.now } = options
  const load = options.loadSdk ?? loadSdk
  let sdk: CrazySdk | null = null
  let playing = false
  let lastMidgame = 0
  const muteListeners: ((muted: boolean) => void)[] = []

  const usable = () => sdk !== null && (sdk.environment === 'crazygames' || sdk.environment === 'local')

  const request = (type: 'midgame' | 'rewarded', hooks: AdHooks) =>
    new Promise<boolean>((resolve) => {
      if (!usable() || !sdk) {
        resolve(false)
        return
      }
      let begun = false
      let settled = false
      // The first terminal callback decides; audio comes back exactly once, and only if the ad muted it.
      const settle = (watched: boolean) => {
        if (settled) return
        settled = true
        if (begun) hooks.ended()
        resolve(watched)
      }
      try {
        sdk.ad.requestAd(type, {
          adStarted: () => {
            if (settled || begun) return
            begun = true
            hooks.started()
          },
          adFinished: () => settle(true),
          adError: () => settle(false),
        })
      } catch {
        // An SDK that throws instead of calling adError: the ad failed, the player goes on without the reward.
        settle(false)
      }
    })

  return {
    name: 'crazygames',
    adsEnabled: fullLaunch,
    async init() {
      lastMidgame = now()
      try {
        const ready = await withTimeout(
          load().then(async (found) => {
            await found?.init()
            return found
          }),
          initTimeoutMs,
        )
        ready?.game.addSettingsChangeListener((settings) => {
          for (const listener of muteListeners) listener(settings.muteAudio === true)
        })
        sdk = ready
      } catch {
        // Blocked, offline or too slow: the game runs exactly like the local build. A late SDK is never adopted.
        sdk = null
      }
    },
    locale: () => (usable() ? (sdk?.user.systemInfo?.locale ?? null) : null),
    device: () => {
      const type = usable() ? sdk?.user.systemInfo?.device?.type : undefined
      return type === 'desktop' || type === 'tablet' || type === 'mobile' ? type : null
    },
    forcedMute: () => (usable() ? sdk?.game.settings.muteAudio === true : false),
    onForcedMuteChange: (listener) => {
      muteListeners.push(listener)
    },
    loadingStart: () => {
      if (usable()) sdk?.game.loadingStart()
    },
    loadingStop: () => {
      if (usable()) sdk?.game.loadingStop()
    },
    gameplayStart: () => {
      if (playing || !usable()) return
      playing = true
      sdk?.game.gameplayStart()
    },
    gameplayStop: () => {
      if (!playing || !usable()) return
      playing = false
      sdk?.game.gameplayStop()
    },
    happytime: () => {
      if (usable()) sdk?.game.happytime()
    },
    async midgame(hooks) {
      // CrazyGames caps midgames itself; the gap also keeps the first minutes ad-free.
      if (!fullLaunch || now() - lastMidgame < MIDGAME_GAP_MS) return
      lastMidgame = now()
      await request('midgame', hooks)
    },
    rewarded: (hooks) => (fullLaunch ? request('rewarded', hooks) : Promise.resolve(false)),
  }
}
