import { DefaultLoadingManager } from 'three'

// The loading picture in index.html: the bar follows the models and pictures as they arrive.

const box = document.getElementById('boot')
const set = (k: number): void => { box?.style.setProperty('--k', k.toFixed(3)) }

export const boot = {
  start(): void {
    // The script itself was the first third (until now the bar crept on its own).
    box?.classList.add('counting')
    let best = 0.34
    set(best)
    // More files turn up while the first ones load, so the share may drop; the bar never goes back.
    DefaultLoadingManager.onProgress = (_, loaded, total) => { best = Math.max(best, 0.34 + 0.6 * Math.min(1, loaded / Math.max(total, 14))); set(best) }
  },
  done(): void {
    DefaultLoadingManager.onProgress = () => {}
    set(1)
    box?.classList.add('open')
    setTimeout(() => box?.remove(), 600)
  },
}
