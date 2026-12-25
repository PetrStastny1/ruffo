/** What the game needs from a portal. SDK calls stay behind this interface. */
export interface Platform {
  readonly name: 'local' | 'crazygames' | 'poki'
  /** Rewarded and midgame ads exist (CrazyGames Full Launch, Poki once its SDK is up). */
  readonly adsEnabled: boolean
  init(): Promise<void>
  /** BCP 47 locale from the portal, or null to use the browser's. */
  locale(): string | null
  /** Device type reported by the portal; null when unknown. */
  device(): 'desktop' | 'tablet' | 'mobile' | null
  /** The portal asks the game to stay silent (overrides the game's own sound settings). */
  forcedMute(): boolean
  onForcedMuteChange(listener: (muted: boolean) => void): void
  loadingStart(): void
  loadingStop(): void
  gameplayStart(): void
  gameplayStop(): void
  /** A moment of joy worth celebrating (three stars, a new room). */
  happytime(): void
  /** Between runs. Resolves when the ad is over or did not play. */
  midgame(hooks: AdHooks): Promise<void>
  /** Resolves true only when the player watched to the end. */
  rewarded(hooks: AdHooks): Promise<boolean>
}

export interface AdHooks {
  /** Called when an ad actually starts: mute audio and pause. */
  started: () => void
  /** Called when the ad is over or failed: restore audio. */
  ended: () => void
}
