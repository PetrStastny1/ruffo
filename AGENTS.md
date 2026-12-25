# Ruffo (prototype)

Use the user's development rules. Standalone TypeScript + Vite + three.js HTML5 2.5D platformer for Poki and CrazyGames, no backend, accounts or database. Hero: Ruffo, a grumpy flightless blue bird with a huge flat bill ("Big beak. Bigger ego."). Prototype: ten coast levels in a row; the finished game needs at least 100. State: docs/STATUS.md.

## Structure

- `src/game/logic/run.ts`: pure deterministic rules (fixed 1/60 s step): run, variable jump, coyote time, jump buffer, one wing flap in the air, the bill (peck lunge), crabs and gulls (stomp or peck them; touching hurts), 3 hearts (the sea costs one too; none left ends the level), crates (peck to break, may hide a shell), solid boxes, rafts and rotten planks (solid from above only), sail drums, sea urchins, shells, sea and checkpoints, goal, star bits, second chance (`revive`). No DOM, no time, no randomness.
- `src/game/logic/bot.ts`: beam search over input plans; the tests prove every level can be finished without a hit or a splash, also without the flap. It uses the bill only on things to hit, never to clear a gap. `shellWorth` makes a run worth watching.
- `src/game/logic/rewards.ts`: pure rules of what a finished level is worth: shell bank, star bits (finished 1, every shell 2, stayed dry 4), open levels, the 13 accessories and their prices, the statue's stages, the daily chest. `src/game/storage.ts`: the versioned save (`ruffo/save`), checked field by field. Rewards never change Ruffo's own look or colours, only what he wears (Petr's rule).
- `src/content/levels.ts`: the levels in order, written left to right with the builder in `track.ts`. `looks.ts`: time of day, weather and the part of the backdrop per level (level names are in the texts, `name_<id>`).
- `src/render/world.ts`: the scene: light, sea shader, shells, finish, camera, and Ruffo: the rigged Meshy model from `public/models/ruffo.glb` (clips run, jump, idle), a primitive stand-in until it exists. Reads the run, never changes it.
- `src/render/coast.ts`: lays any level's quays and piers out of the Blender kit (deterministic per level id), plus arches, barrels, plants, rocks, buoys and foam. Decoration stands behind the walkway only.
- `src/render/gadgets.ts`: rafts, rotten planks, sail drums and urchins from the same kit. `src/render/backdrop.ts`: the painted coast, recoloured per look, with stars, moon and lit windows at night.
- `src/render/accessories.ts`: hangs hats, glasses and neckwear on the model's bones (`public/models/accessories.glb` from `tools/blender/accessories.py`). `statue.ts`: Ruffo's statue on the home quay. `thumbs.ts`: pictures of the accessories, drawn once in the browser.
- `tools/film.ts` + `tools/film-sound.py`: films the levels as the bot plays them (dev server on port 43761, game clock stepped by hand), then adds the game's sounds. Do not edit `src/` while it films: the dev server reloads the page.
- `tools/blender/coast_kit.py` (`tools/blender/build.sh`): the kit's pieces, vertex-coloured, no textures → `public/models/coast-kit.glb`. Never edit the GLB by hand. Meshy is for characters and things inside the track only.
- `src/render/face.ts`: Ruffo's grimaces, a face rig (eyes, lids, brows, comic signs) on his skull. In the Meshy rig the head and bill hang on the NECK bone and the head bone moves only the crest, so everything on the head goes into `skullOf(model)`, never onto the head bone. The eyes painted on the model are taken out of its texture by `tools/ruffo-eyes.py`; run it again after a new export. After a change here look at him from all sides in idle, run and jump.
- `src/render/wings.ts`: his wings, a little spread in the air and two calm beats for the second jump. Meshy's jump clip is a crouch and a run, so in the air `world.ts` holds single poses of it (`AIR`) instead of playing it. Anything added to a bone after the mixer has to be taken back before it (`release()`), or it adds up while the clip stands still.
- `src/render/actors.ts`: crabs, gulls (Meshy models) and crates, knock-out and smash effects.
- `src/ui/app.ts`: clock, input, HUD (level, shells, hearts), touch buttons (◀ ▶, bill, jump) on touch screens, keys on desktop (arrows/A D, Space/W/↑ jump, X/J/K/Shift bill, Esc/P), and the way from home into a level and back; `?level=N` opens a level directly. Rendering is interpolated between rule ticks.
- `src/ui/screens.ts`: title, level map, shop, daily chest, settings, pause, result and out-of-hearts cards. They leave part of the screen free and tell the world which (`frame()` → `world.lookAt`), so the camera shows Ruffo or the statue there on any screen shape. `icons.ts`: Lucide lines and the game's own pictures.
- `src/i18n/en.json`, `cs.json`: every player-facing text. English is the default.
- `src/audio.ts`: Ruffo's Suno sounds, voice and music plus CC0 impacts from `public/audio/` (see THIRD_PARTY_NOTICES.md), synthesised stand-ins; stops while hidden.
- `src/platform/`: local, CrazyGames and Poki adapters (copied from Ring the Bells). SDK calls stay here.
- `src/styles/tokens.css`: the only source of colours, type, spacing and motion.

`e2e/rewards.spec.ts` plays the reward loop in Chrome (`?platform=poki` in development runs the Poki adapter against a fake SDK).

Run npm run lint, npm run typecheck, npm test, npm run build and npm run test:e2e before handoff. E2E port comes from `E2E_PORT` (default 43763). Stop your own `vite` dev server first: Vite refuses a second dev process for the project.
