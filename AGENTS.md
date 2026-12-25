# Ruffo (prototype)

Use the user's development rules. Standalone TypeScript + Vite + three.js HTML5 2.5D platformer for Poki and CrazyGames, no backend, accounts or database. Hero: Ruffo, a grumpy flightless blue bird with a huge flat bill ("Big beak. Bigger ego."). Prototype goal: one coast level where just running and jumping is fun. State: docs/STATUS.md.

## Structure

- `src/game/logic/run.ts`: pure deterministic rules (fixed 1/60 s step): run, variable jump, coyote time, jump buffer, one wing flap in the air, solid boxes, shells, sea and checkpoints, goal, stars. No DOM, no time, no randomness.
- `src/game/logic/bot.ts`: beam search over input plans; the tests prove every level can be finished without a splash.
- `src/content/levels.ts`: hand-made levels (coast 1-1).
- `src/render/world.ts`: three.js coast (quays, posts, sea shader, islands, lighthouse, shells, goal flag) and Ruffo: the rigged Meshy model from `public/models/ruffo.glb` (clips run, jump, idle), a primitive stand-in until it exists. Reads the run, never changes it.
- `src/ui/app.ts`: HUD, pause and win cards, touch buttons (◀ ▶ jump) on touch screens, keys on desktop (arrows/A D, Space/W/↑, Esc/P).
- `src/audio.ts`: synthesised stand-in sounds; stops while hidden.
- `src/platform/`: local, CrazyGames and Poki adapters (copied from Ring the Bells). SDK calls stay here.
- `src/styles/tokens.css`: the only source of colours, type, spacing and motion.

Run npm run lint, npm run typecheck, npm test and npm run build before handoff.
