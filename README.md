# Owambe 🍛🎉

**Deliver the jollof. Dodge the aunties. Don't spill.**

A 3D party game that runs in your browser, on desktop or phone, with nothing to install. You're at a big Nigerian owambe (party) carrying a wobbly plate of jollof rice through a crowd of dancers to whichever table is waiting for food. Aunties in giant gele will stop you for a chat. Snacks make the plate heavier and wobblier. Turn too sharply and the whole party gasps as your rice hits the floor.

▶ **Play:** https://ogdaiz.github.io/owambe/

<!-- Add a 10-second GIF of gameplay here: it is the single most important thing in this README. -->

## How to play

| | Desktop | Phone |
|---|---|---|
| Move | `WASD` / arrow keys | drag on the left side of the screen |
| Tiptoe (steady plate) | hold `Shift` | push the stick only part way |
| Spray money | `Space` (on the dance floor) | 💸 button |

- Grab a plate at the **buffet**, follow the golden beam to the right table.
- Every snack you pick up adds points **and** makes the plate wobblier.
- Deliveries in a row without spilling build a **streak multiplier**.
- Spray money on the dance floor for bonus points, but flicking notes rocks the plate.
- An aunty who catches you holds you for a few seconds, then hugs you goodbye. The hug wobbles the plate too.

90 seconds per round. Share your score straight to X when the party ends.

## What's under the hood

Built with **Three.js + TypeScript + Vite**. There are no image, model or audio files: everything is generated in code, so the whole game, fonts included, is about 200 KB gzipped.

- **Wobble physics.** The plate is a 2D damped spring driven by the player's acceleration. Starting, stopping and turning push the food off-centre; snacks raise the gain and lower the damping. It's sub-stepped so it behaves the same at 30 fps and 144 fps. Tuning lives in [`src/config.ts`](src/config.ts).
- **Crowd rendering on cheap hardware.** Every Ankara print and colour is packed into **one runtime texture atlas**, and each guest is baked into 3 meshes that share one material. The static scenery (tables, chairs, flowers, stage) is merged per material. That took the frame from ~765 draw calls to ~257. Blob shadows for the whole crowd are a single `InstancedMesh`.
- **Auto quality.** The game measures the frame rate for the first couple of seconds and turns off bloom and lowers resolution on weak GPUs. Phones get the light path straight away. Add `?lite` to the URL to force it.
- **Procedural art.** Ankara wax-print patterns, the dance floor, the banner and the floor tiles are all drawn on `<canvas>` at startup.
- **Procedural music.** An afrobeats/amapiano-style loop (log drum, shakers, chord stabs, bells) is synthesised live with the Web Audio API and scheduled ahead of time so it never drifts. Sound effects, including the crowd's "Ehhhn!" when you spill, are synthesised the same way.
- **Simple AI.** Aunties wander, spot you, chase you, hold you, then cool down. Dancers drift around the floor and make room for you.

```
src/
  main.ts       renderer, camera, game loop, auto-quality
  game.ts       rules: player, plate, aunties, snacks, scoring
  world.ts      the venue: tables, stage, buffet, lights, static baking
  person.ts     guests: texture atlas, baked meshes, dance animations
  plate.ts      the jollof plate and its spring physics
  audio.ts      Web Audio music + sound effects
  effects.ts    flying money, spilled rice, food debris
  input.ts      keyboard + touch joystick
  ui.ts         HUD, toasts, menus, share link
  config.ts     every gameplay number in one place
```

## Run it locally

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # production build in dist/
npm run typecheck
```

## Deploy

Every push to `main` builds the game and publishes it to GitHub Pages through [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml). In the repo settings, set **Pages → Source** to **GitHub Actions** once.

## Ideas / contributing

PRs are welcome. Some ideas: a second venue (wedding reception), a waiter rival who steals your table, local leaderboards, and a "money rain" combo when the DJ drops the beat.

## License

MIT
