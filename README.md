# SKYFIRE ACES

Arcade flight combat, browser-based, Three.js + TypeScript + Vite.
This is a **scaffold**: a clean, typed, working vertical slice (fly,
shoot, dogfight, HUD, radar, three control schemes including a
webcam gesture mode) meant as a foundation for further build-out —
see `PROJECT_SPEC.md` for the full design doc and roadmap, written
to be handed to an agentic coding tool.

## Quick start

```bash
npm install
npm run dev       # http://localhost:5173
```

Other scripts:

```bash
npm run build      # typecheck + production build to dist/
npm run typecheck  # tsc --noEmit only
npm run preview    # serve the production build locally
```

Verified as of this scaffold: `npm install`, `npm run typecheck`,
and `npm run build` all pass clean. It has **not** been visually
playtested in a real browser — see "Known gaps" in `PROJECT_SPEC.md`
before assuming the flight feel or sign conventions are correct.

## World streaming & finding enemies

Terrain generates in a disc of chunks around the player and unloads
(disposed, not just hidden) once it's left behind — the world has no
fixed size and memory stays bounded no matter how far you fly. The
ocean and clouds recenter/recycle near the player the same way.
Enemies outside your current view get an arrow pinned to the screen
edge pointing toward them, with a distance readout, plus a "NEAREST
BANDIT" callout — you should never be guessing which way to turn.

## Controls

| Action | Keyboard | Mouse scheme | Webcam scheme |
|---|---|---|---|
| Pitch | W/S or ↑/↓ | + vertical cursor offset | + hand up/down |
| Steer left/right | A/D or ←/→ | A/D or ←/→ | A/D or ←/→ |
| Afterburner (boost) | Shift | Shift | Shift |
| Fire gun | Space | Left click / Space | quick hand jab / Space |
| Fire missile | M | Right click / M | hold hand still ~1s / M |
| Camera view | C | C | C |
| Pause | Esc | Esc | Esc |

Throttle is a fixed cruise speed with Shift as the only speed
control (afterburner boost) — one less axis to learn. Roll also
self-levels toward wings-level when the stick is centered, so a
light tap doesn't turn into an uncontrolled spin.

## Project layout

```
src/
  core/        engine bootstrap, config, clock, asset loader
  ecs/         minimal entity-component-system (World, components, System)
  world/       terrain, ocean, sky, clouds (procedural, no external assets)
  aircraft/    flight model, procedural jet mesh, flight system
  input/       keyboard, mouse, webcam-gesture, and the manager that blends them
  weapons/     gun, homing missiles, lock-on
  ai/          enemy behavior state machine (patrol/engage/evade)
  fx/          particle system, trail/explosion presets
  audio/       synthesized Web Audio SFX (no sound files)
  hud/         canvas HUD: horizon ladder, tapes, radar, target boxes
  state/       game/mission state
  main.ts      wires it all together and runs the game loop
```

Full details, design rationale, and the build-out roadmap are in
`PROJECT_SPEC.md`.
