import './styles/app.css'
import { createPlatform } from './platform/index.ts'
import { App } from './ui/app.ts'
import { boot } from './ui/boot.ts'

boot.start()
const platform = createPlatform()
// The portal SDK first; a missing or blocked SDK must not stop the game.
platform
  .init()
  .catch(() => {})
  .finally(() => {
    platform.loadingStart()
    // The app reports the end of the loading itself, once there is something to play.
    new App(document.getElementById('app')!, platform)
  })
