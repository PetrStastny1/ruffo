# Ruffo (prototype)

Use the user's development rules. Standalone TypeScript + Vite + three.js HTML5 2.5D platformer for Poki and CrazyGames, no backend, accounts or database. Hero: Ruffo, a grumpy flightless blue bird with a huge flat bill ("Big beak. Bigger ego."). Prototype: ten coast levels in a row; the finished game needs at least 100. State: docs/STATUS.md.

## Structure

- `src/game/logic/run.ts`: pure deterministic rules (fixed 1/60 s step): run, variable jump, coyote time, jump buffer, one wing flap in the air, the bill (peck lunge), crabs and gulls (stomp or peck them; touching hurts), 3 hearts (the sea costs one too; none left ends the level), crates (peck to break, may hide a shell), solid boxes, rafts and rotten planks (solid from above only), sail drums, sea urchins, shells, sea and checkpoints, goal, stars. No DOM, no time, no randomness.
- `src/game/logic/bot.ts`: beam search over input plans; the tests prove every level can be finished without a hit or a splash, also without the flap. It uses the bill only on things to hit, never to clear a gap. `shellWorth` makes a run worth watching.
- `src/content/levels.ts`: the levels in order, written left to right with the builder in `track.ts`. `looks.ts`: time of day, weather and the part of the backdrop per level, and level names.
- `src/render/world.ts`: the scene: light, sea shader, shells, finish, camera, and Ruffo: the rigged Meshy model from `public/models/ruffo.glb` (clips run, jump, idle), a primitive stand-in until it exists. Reads the run, never changes it.
- `src/render/coast.ts`: lays any level's quays and piers out of the Blender kit (deterministic per level id), plus arches, barrels, plants, rocks, buoys and foam. Decoration stands behind the walkway only.
- `src/render/gadgets.ts`: rafts, rotten planks, sail drums and urchins from the same kit. `src/render/backdrop.ts`: the painted coast, recoloured per look, with stars, moon and lit windows at night.
- `tools/film.ts` + `tools/film-sound.py`: films the levels as the bot plays them (dev server on port 43761, game clock stepped by hand), then adds the game's sounds. Do not edit `src/` while it films: the dev server reloads the page.
- `tools/blender/coast_kit.py` (`tools/blender/build.sh`): the kit's pieces, vertex-coloured, no textures → `public/models/coast-kit.glb`. Never edit the GLB by hand. Meshy is for characters and things inside the track only.
- `src/render/face.ts`: Ruffo's grimaces, a face rig (eyes, lids, brows, comic signs) on the model's head bone.
- `src/render/actors.ts`: crabs, gulls (Meshy models) and crates, knock-out and smash effects.
- `src/ui/app.ts`: HUD (level, shells, hearts), pause card with a plain level picker, `?level=N`, pause and win cards, touch buttons (◀ ▶, bill, jump) on touch screens, keys on desktop (arrows/A D, Space/W/↑ jump, X/J/K/Shift bill, Esc/P). Rendering is interpolated between rule ticks.
- `src/audio.ts`: Ruffo's Suno sounds, voice and music plus CC0 impacts from `public/audio/` (see THIRD_PARTY_NOTICES.md), synthesised stand-ins; stops while hidden.
- `src/platform/`: local, CrazyGames and Poki adapters (copied from Ring the Bells). SDK calls stay here.
- `src/styles/tokens.css`: the only source of colours, type, spacing and motion.

Run npm run lint, npm run typecheck, npm test and npm run build before handoff.
