import './styles/app.css'
import { createPlatform } from './platform/index.ts'
import { App } from './ui/app.ts'

const platform = createPlatform()
// The portal SDK first; a missing or blocked SDK must not stop the game.
platform
  .init()
  .catch(() => {})
  .finally(() => {
    platform.loadingStart()
    new App(document.getElementById('app')!, platform)
    platform.loadingStop()
  })
