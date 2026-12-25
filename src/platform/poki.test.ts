import assert from 'node:assert/strict'
import { test } from 'node:test'
import { pokiPlatform, type PokiSdk } from './poki.ts'
import type { AdHooks } from './types.ts'

/** A stand-in for the Poki portal: `ad` decides what a break does with its start callback. */
function fakeSdk(ad: (onStart?: () => void) => Promise<boolean>, init: () => Promise<unknown> = async () => {}) {
  const calls: string[] = []
  const sdk: PokiSdk = {
    init,
    gameLoadingFinished: () => void calls.push('loaded'),
    gameplayStart: () => void calls.push('start'),
    gameplayStop: () => void calls.push('stop'),
    commercialBreak: (onStart) => {
      calls.push('commercial')
      return ad(onStart)
    },
    rewardedBreak: (onStart) => {
      calls.push('rewarded')
      return ad(onStart)
    },
  }
  return { sdk, calls }
}

function recordingHooks(): AdHooks & { log: string[] } {
  const log: string[] = []
  return { log, started: () => void log.push('started'), ended: () => void log.push('ended') }
}

test('Poki: loading and gameplay signals go out once each, in order', async () => {
  const { sdk, calls } = fakeSdk(async () => false)
  const p = pokiPlatform({ loadSdk: async () => sdk })
  await p.init()
  p.loadingStart()
  p.loadingStop()
  p.loadingStop()
  p.gameplayStart()
  p.gameplayStart()
  p.gameplayStop()
  p.gameplayStop()
  assert.deepEqual(calls, ['loaded', 'start', 'stop'])
  assert.equal(p.adsEnabled, true)
})

test('Poki: a watched rewarded break pays and mutes the game only while the ad plays', async () => {
  const { sdk } = fakeSdk(async (onStart) => {
    onStart?.()
    return true
  })
  const p = pokiPlatform({ loadSdk: async () => sdk })
  await p.init()
  const hooks = recordingHooks()
  assert.equal(await p.rewarded(hooks), true)
  assert.deepEqual(hooks.log, ['started', 'ended'])
})

test('Poki: a break that never starts leaves the sound alone; a failing break pays nothing', async () => {
  const quiet = fakeSdk(async () => false)
  const p = pokiPlatform({ loadSdk: async () => quiet.sdk })
  await p.init()
  const hooks = recordingHooks()
  await p.midgame(hooks)
  assert.equal(await p.rewarded(hooks), false)
  assert.deepEqual(hooks.log, [])
  assert.deepEqual(quiet.calls, ['commercial', 'rewarded'])

  const broken = fakeSdk(async (onStart) => {
    onStart?.()
    throw new Error('ad error')
  })
  const q = pokiPlatform({ loadSdk: async () => broken.sdk })
  await q.init()
  const h2 = recordingHooks()
  assert.equal(await q.rewarded(h2), false)
  assert.deepEqual(h2.log, ['started', 'ended'])
})

test('Poki: a blocked SDK or a failed init leaves the game running without ads', async () => {
  const blocked = pokiPlatform({ loadSdk: async () => Promise.reject(new Error('blocked')) })
  await blocked.init()
  blocked.gameplayStart()
  assert.equal(blocked.adsEnabled, false)
  assert.equal(await blocked.rewarded(recordingHooks()), false)

  const { sdk, calls } = fakeSdk(async () => true, async () => Promise.reject(new Error('no ads')))
  const p = pokiPlatform({ loadSdk: async () => sdk })
  await p.init()
  assert.equal(p.adsEnabled, false)
  p.loadingStop()
  p.gameplayStart()
  await p.midgame(recordingHooks())
  assert.deepEqual(calls, ['loaded', 'start'])
})
