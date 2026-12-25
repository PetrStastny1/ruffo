# Ruffo (prototype)

Use the user's development rules. Standalone TypeScript + Vite + three.js HTML5 2.5D platformer for Poki and CrazyGames, no backend, accounts or database. Hero: Ruffo, a grumpy flightless blue bird with a huge flat bill ("Big beak. Bigger ego."). Prototype goal: one coast level where just running and jumping is fun. State: docs/STATUS.md.

## Structure

- `src/game/logic/run.ts`: pure deterministic rules (fixed 1/60 s step): run, variable jump, coyote time, jump buffer, one wing flap in the air, the bill (peck lunge), crabs and gulls (stomp or peck them; touching hurts), 3 hearts (the sea costs one too; none left ends the level), crates (peck to break, may hide a shell), solid boxes, shells, sea and checkpoints, goal, stars. No DOM, no time, no randomness.
- `src/game/logic/bot.ts`: beam search over input plans; the tests prove every level can be finished without a splash.
- `src/content/levels.ts`: hand-made levels (coast 1-1).
- `src/render/world.ts`: three.js coast (quays, posts, sea shader, islands, lighthouse, shells, goal flag) and Ruffo: the rigged Meshy model from `public/models/ruffo.glb` (clips run, jump, idle), a primitive stand-in until it exists. Reads the run, never changes it.
- `src/render/face.ts`: Ruffo's grimaces, a face rig (eyes, lids, brows, comic signs) on the model's head bone.
- `src/render/actors.ts`: crabs, gulls (Meshy models) and crates, knock-out and smash effects.
- `src/ui/app.ts`: HUD (shells, hearts), pause and win cards, touch buttons (◀ ▶, bill, jump) on touch screens, keys on desktop (arrows/A D, Space/W/↑ jump, X/J/K/Shift bill, Esc/P). Rendering is interpolated between rule ticks.
- `src/audio.ts`: Ruffo's Suno sounds, voice and music plus CC0 impacts from `public/audio/` (see THIRD_PARTY_NOTICES.md), synthesised stand-ins; stops while hidden.
- `src/platform/`: local, CrazyGames and Poki adapters (copied from Ring the Bells). SDK calls stay here.
- `src/styles/tokens.css`: the only source of colours, type, spacing and motion.

Run npm run lint, npm run typecheck, npm test and npm run build before handoff.
