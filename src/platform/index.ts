import { crazyGamesPlatform } from './crazygames.ts'
import { localPlatform } from './local.ts'
import { pokiPlatform } from './poki.ts'
import type { Platform } from './types.ts'

/** Chosen at build time: VITE_PLATFORM=crazygames|poki, VITE_CG_LAUNCH=full enables CrazyGames ads. */
export function createPlatform(): Platform {
  if (import.meta.env.VITE_PLATFORM === 'crazygames') return crazyGamesPlatform(import.meta.env.VITE_CG_LAUNCH === 'full')
  if (import.meta.env.VITE_PLATFORM === 'poki') return pokiPlatform()
  return localPlatform()
}

export type { AdHooks, Platform } from './types.ts'
