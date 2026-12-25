import type { Platform } from './types.ts'

/** Plain web build: no portal, no ads. */
export function localPlatform(): Platform {
  return {
    name: 'local',
    adsEnabled: false,
    init: async () => {},
    locale: () => null,
    device: () => null,
    forcedMute: () => false,
    onForcedMuteChange: () => {},
    loadingStart: () => {},
    loadingStop: () => {},
    gameplayStart: () => {},
    gameplayStop: () => {},
    happytime: () => {},
    midgame: async () => {},
    rewarded: async () => false,
  }
}
