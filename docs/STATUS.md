# Status

## 2026-12-25
- Ruffo turnaround (front/side/back) → Meshy Image to 3D (multi-view, Meshy 7.5, low-poly on) → remesh 10k triangles → humanoid rig with clips Běhání (run), Chůze (walk), Nečinný (idle), Skok Běh (running jump). Model lives in Petr's Meshy workspace; not yet downloaded.
- Prototype: deterministic platformer rules with tests and a bot that proves coast 1-1; three.js coast scene; touch and keyboard controls; Ruffo stand-in.
- Next: download the rigged GLB into public/models/ruffo.glb, tune feel (jump arc, camera), real sounds, enemies (crabs, gulls), the bill as an action.
- Art pass: rigged Meshy Ruffo in the game (meshopt + WebP, 394 KB); painted coast backdrop (two Meshy Nano Banana Pro images blended, `public/backdrop-coast.webp`) on a parallax plane, the 3D sea fades into it; Meshy props via Meshy Agent (grassy sandstone block, wooden pier, bougainvillea pot, golden shell), simplified to a few thousand triangles each (`public/models/props/`, sources in /home/claude/assets-src/ruffo); image-based light.
- Meshy credits: general 7 left, Agent 167 left (25. 12.).
- Enemies and the bill: crabs (scuttle on quays) and gulls (glide over gaps) from Meshy Agent concepts → 3D; stomp from above or peck with the bill; a touch costs a heart (3). Crates break under the bill, two hide shells. Bot proves the level with no hit and no splash, also without the flap. Smooth render interpolation; the camera drops ahead when falling. 
- Meshy Agent credits left: 79 (25. 12. afternoon).
- Hearts and game over (Petr, 25 Dec): the sea also costs a heart (back to the last checkpoint, hearts never refill); the last heart ends the level ("Out of hearts" → Try again from the start, shells reset).
- Ruffo's own sound (Suno): music "Island Hopper", bill peck, wing flap, shell, crab stomp, splash, and his voice (two hurt squawks, an idle grumble, a smug victory laugh). One voice line at a time.
- Grimaces: the Meshy model has no face shapes, so a face rig rides on the head bone (src/render/face.ts): eyeballs, blue lids and brows over the painted eyes, moods grumpy (rest), angry, shock, hurt, smug, pleased, laugh, focus, dizzy, with comic signs (vein, sweat drop, notes, circling stars). Hurt → hurt face + vein, stomp → smug, shell → pleased, peck → focus, sea → shock, goal → laugh, game over → dizzy; standing still 6 s → temper + grumble.

