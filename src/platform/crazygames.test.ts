import assert from 'node:assert/strict'
import { test } from 'node:test'
import { crazyGamesPlatform, type CrazySdk } from './crazygames.ts'
import type { AdHooks } from './types.ts'

type AdCallbacks = Parameters<CrazySdk['ad']['requestAd']>[1]

/** A stand-in for the CrazyGames portal: `onAd` decides what an ad request does. */
function fakeSdk(onAd: (callbacks: AdCallbacks) => void, init: () => Promise<void> = async () => {}) {
  const calls: string[] = []
  let settingsListener: ((settings: { muteAudio?: boolean }) => void) | null = null
  const sdk: CrazySdk = {
    init,
    environment: 'crazygames',
    game: {
      gameplayStart: () => void calls.push('gameplayStart'),
      gameplayStop: () => void calls.push('gameplayStop'),
      loadingStart: () => void calls.push('loadingStart'),
      loadingStop: () => void calls.push('loadingStop'),
      happytime: () => void calls.push('happytime'),
      settings: { muteAudio: false },
      addSettingsChangeListener: (listener) => {
        settingsListener = listener
      },
    },
    ad: {
      requestAd: (type, callbacks) => {
        calls.push(`ad:${type}`)
        onAd(callbacks)
      },
    },
    user: { systemInfo: { locale: 'cs-CZ', device: { type: 'mobile' } } },
  }
  return { sdk, calls, changeSettings: (settings: { muteAudio?: boolean }) => settingsListener?.(settings) }
}

function recordingHooks(): AdHooks & { log: string[] } {
  const log: string[] = []
  return { log, started: () => void log.push('started'), ended: () => void log.push('ended') }
}

test('a ready SDK gives the portal features', async () => {
  const { sdk, calls, changeSettings } = fakeSdk(() => {})
  const platform = crazyGamesPlatform(true, { loadSdk: async () => sdk })
  await platform.init()
  assert.equal(platform.locale(), 'cs-CZ')
  assert.equal(platform.device(), 'mobile')
  const muted: boolean[] = []
  platform.onForcedMuteChange((m) => muted.push(m))
  changeSettings({ muteAudio: true })
  assert.deepEqual(muted, [true])
  platform.gameplayStart()
  platform.gameplayStart()
  platform.gameplayStop()
  platform.gameplayStop()
  assert.deepEqual(calls, ['gameplayStart', 'gameplayStop'], 'start and stop never repeat')
})

test('an SDK init that never finishes does not block startup', async () => {
  const { sdk, calls } = fakeSdk(() => {}, () => new Promise<void>(() => {}))
  const platform = crazyGamesPlatform(true, { loadSdk: async () => sdk, initTimeoutMs: 20 })
  await platform.init()
  assert.equal(platform.locale(), null, 'no portal features')
  assert.equal(await platform.rewarded(recordingHooks()), false)
  platform.gameplayStart()
  assert.deepEqual(calls, [], 'the late SDK is never called')
})

test('an SDK script that never loads does not block startup', async () => {
  const platform = crazyGamesPlatform(true, { loadSdk: () => new Promise<CrazySdk | null>(() => {}), initTimeoutMs: 20 })
  await platform.init()
  assert.equal(platform.device(), null)
})

test('a blocked SDK leaves the game like the local build', async () => {
  const platform = crazyGamesPlatform(true, { loadSdk: () => Promise.reject(new Error('blocked')) })
  await platform.init()
  assert.equal(platform.forcedMute(), false)
  assert.equal(await platform.rewarded(recordingHooks()), false)
})

test('a rewarded ad pays only when finished, and restores audio once', async () => {
  const { sdk } = fakeSdk((callbacks) => {
    callbacks.adStarted()
    callbacks.adFinished()
    callbacks.adError('late error')
  })
  const platform = crazyGamesPlatform(true, { loadSdk: async () => sdk })
  await platform.init()
  const hooks = recordingHooks()
  assert.equal(await platform.rewarded(hooks), true)
  assert.deepEqual(hooks.log, ['started', 'ended'])
})

test('an ad error resolves as not watched', async () => {
  const { sdk } = fakeSdk((callbacks) => callbacks.adError('no fill'))
  const platform = crazyGamesPlatform(true, { loadSdk: async () => sdk })
  await platform.init()
  const hooks = recordingHooks()
  assert.equal(await platform.rewarded(hooks), false)
  assert.deepEqual(hooks.log, [], 'audio was never muted, so nothing to restore')
})

test('an SDK that throws synchronously from an ad request fails the ad instead of rejecting', async () => {
  const { sdk } = fakeSdk(() => {
    throw new Error('adblock')
  })
  const platform = crazyGamesPlatform(true, { loadSdk: async () => sdk, now: () => 10 * 60_000 })
  await platform.init()
  const hooks = recordingHooks()
  assert.equal(await platform.rewarded(hooks), false)
  assert.deepEqual(hooks.log, [])

  const started = fakeSdk((callbacks) => {
    callbacks.adStarted()
    throw new Error('player crashed')
  })
  const afterStart = crazyGamesPlatform(true, { loadSdk: async () => started.sdk })
  await afterStart.init()
  const restored = recordingHooks()
  assert.equal(await afterStart.rewarded(restored), false)
  assert.deepEqual(restored.log, ['started', 'ended'], 'audio comes back after a throw mid-ad')
})

test('a throwing midgame resolves so the next run can start', async () => {
  let clock = 0
  const { sdk, calls } = fakeSdk(() => {
    throw new Error('adblock')
  })
  const platform = crazyGamesPlatform(true, { loadSdk: async () => sdk, now: () => clock })
  await platform.init()
  clock = 2 * 60_000
  await platform.midgame(recordingHooks())
  assert.deepEqual(calls, [], 'no midgame in the first minutes')
  clock = 4 * 60_000
  await assert.doesNotReject(platform.midgame(recordingHooks()))
  assert.deepEqual(calls, ['ad:midgame'])
})

test('Basic Launch never requests ads', async () => {
  const { sdk, calls } = fakeSdk((callbacks) => callbacks.adFinished())
  const platform = crazyGamesPlatform(false, { loadSdk: async () => sdk, now: () => 10 * 60_000 })
  await platform.init()
  assert.equal(platform.adsEnabled, false)
  assert.equal(await platform.rewarded(recordingHooks()), false)
  await platform.midgame(recordingHooks())
  assert.deepEqual(calls, [])
})
