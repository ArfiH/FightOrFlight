# SKYFIRE ACES — Project Spec & Build-Out Roadmap

Status as of this document: scaffold complete. `npm install`,
`npm run typecheck`, and `npm run build` all pass. The game has
**not** been run in a real browser by the author of this scaffold —
there was no headless-browser/screenshot tooling available in the
environment it was built in. Treat flight-feel, sign conventions,
and visual balance as unverified until you've actually flown it.
Section 6 lists the specific things most likely to need a sign flip
or a tuning pass.

Hand this whole file to an agentic coding tool (Claude Code, Cursor,
etc.) as the brief for continuing development. Section 8 has a
ready-to-paste kickoff prompt.

---

## 1. Vision

An arcade-physics flight combat game in the spirit of Ace Combat:
fast, forgiving, cinematic dogfights — not a flight sim. Bank-to-turn
arcade handling, lock-on missiles, a proper HUD, AI that tries to get
on your six. Runs in a browser via Three.js, zero external art/audio
assets (everything procedural or synthesized), so it has nothing to
download and nothing to license.

**Explicit non-goal:** this will not become a pixel-for-pixel
competitor to a retail AAA title made by a full studio over several
years — different budget, different team size, licensed content that
can't be reproduced here. The goal is the best *browser-based,
small-team-achievable* arcade dogfighting experience: tight controls,
readable HUD, satisfying explosions, a good sense of speed and
altitude. Calibrate ambition accordingly — polish and feel over
scope.

## 2. Current state (what's real vs. what's a stub)

**Working, in the vertical slice:**
- Chunk-streamed procedural terrain (heightmap collision function
  shared with the mesh, chunks load near the player and unload behind them)
- Animated shader ocean (fresnel, specular sun glint, sparkle)
- Gradient sky dome with sun, drifting billboard clouds
- Procedural jet mesh (primitives only, player + enemy color schemes)
- Arcade flight model: bank-to-turn, throttle/afterburner, soft stall
- Chase camera with speed-reactive FOV, plus a cockpit-view toggle
- Keyboard, mouse, and webcam control schemes (see below)
- Gun (tracer projectiles + hit detection) and homing missiles with
  a cone/time-based lock-on system
- Enemy AI: patrol → engage → evade state machine, reacts to being
  missile-locked
- Particle system for engine trails, explosions, hit sparks
- Synthesized audio (engine drone, gunfire, missile launch, lock
  beep, explosions) via Web Audio, no sound files
- Canvas HUD: horizon ladder, speed/altitude tapes, compass, health/
  missile/score readout, top-down radar, screen-space target boxes
  with lock progress
- Menu / pause / game-over flow, mission = kill N enemies

**Explicitly stubbed or simplified — see TODO comments in the
corresponding files for the recommended upgrade path:**
- `fx/ParticleSystem.ts` — per-particle size/fade isn't actually
  applied (stock `THREE.PointsMaterial` ignores the `size` buffer
  attribute); needs a custom `ShaderMaterial`.
- `input/WebcamGestureInput.ts` — uses frame-differencing motion
  centroid tracking, not real hand-landmark detection. The class API
  is designed so swapping in `@mediapipe/tasks-vision`'s
  HandLandmarker is a contained change (see file header comment).
  "Eye gesture" control specifically (gaze tracking, as opposed to
  hand/motion tracking) is not implemented at all — would need a
  dedicated model like WebGazer.js.
- `ai/behaviors/Evade.ts` — a single hard-break maneuver, not aware
  of missile approach angle, terrain, or allies.
- `world/clouds/Clouds.ts` — flat billboard sprites, not volumetric.
- No enemy respawning / wave escalation — one fixed batch per mission.
- No collision between aircraft (only vs. terrain and vs. weapons).
- Terrain chunks are uniform density regardless of distance from the
  player (no LOD falloff) — fine at the current chunk radius/segment
  count, but worth adding if radius grows.
- No post-processing (bloom, etc.) — glow is done via emissive
  materials and point lights only.

## 3. Architecture

Lightweight ECS (`src/ecs/`) — `World` stores components in
`Map<ComponentClass, Map<Entity, instance>>`, queried by listing the
component classes you need. No archetypes/bitsets; fine at the entity
counts this game needs (player + a handful of AI + transient
projectiles/particles). Revisit only if profiling says so.

Components (`src/ecs/components.ts`): `Transform`, `FlightState`,
`Health`, `RenderMesh`, `Tag` (faction), `WeaponsState`, `Intent`
(the latest `ControlInput`, written by either `InputManager` for the
player or `AIController` for enemies — this is the seam that lets
the same `FlightSystem`/`GunSystem`/`MissileSystem` drive both), and
`AIState`.

Systems run in this order every frame (see `src/main.ts`):
`InputManager.update` (writes player `Intent`) → `AIController`
(writes enemy `Intent`) → `FlightSystem` (physics + terrain collision
+ mesh sync) → `updateLockOn` per weapons-carrying entity →
`GunSystem` → `MissileSystem` → aircraft FX (afterburner glow,
engine trail) → death/scoring check → camera → HUD → render.

Not everything is a formal ECS `System` yet — `main.ts` itself does
some per-entity work directly (camera follow, aircraft FX, HUD data
assembly). That's a deliberate scope call for a scaffold, not an
oversight; formalizing those into `System` classes is a reasonable
Phase 2/3 refactor if it starts to feel unwieldy, but don't do it
just for purity — do it when it earns its keep.

## 4. Folder map

```
src/core/       Engine (renderer/scene/camera), Clock (rAF + dt
                clamp), Config (every tunable in one file),
                AssetLoader (procedural textures; GLTF-loading seam
                for future art)
src/ecs/        Entity, World, System interface, components.ts
src/world/      terrain/ (noise.ts + TerrainGenerator [pure height fn
                + chunk mesh builder] + TerrainStreamer [chunk
                lifecycle around the player]),
                ocean/ (shaders.ts + Ocean), sky/ (shaders.ts + Sky),
                clouds/ (Clouds)
src/aircraft/   types.ts (ControlInput, color schemes),
                AircraftFactory (procedural jet mesh),
                FlightModel (pure physics step + ground collision),
                FlightSystem (ECS wrapper around FlightModel)
src/input/      KeyboardInput, MouseInput, WebcamGestureInput,
                InputManager (blends all three into one ControlInput)
src/weapons/    LockOnSystem, Gun, Missile
src/ai/         Steering.ts (shared helper), behaviors/{Patrol,Engage,Evade},
                AIController (the per-enemy state machine)
src/fx/         ParticleSystem, Trail (engine exhaust preset),
                Explosion (blast/hit-spark presets)
src/audio/      AudioEngine (Web Audio synthesis, no files)
src/hud/        HorizonLadder, Radar, HUD (orchestrator)
src/state/      GameState (mode, score, mission, warnings)
src/main.ts     boot sequence, entity spawning, main loop, menu wiring
```

## 5. Conventions

- **Forward is local -Z, right is local +X, up is local +Y** for
  every aircraft — `aircraft/FlightModel.ts`'s `forwardVector()` is
  the canonical helper, use it rather than re-deriving.
- Rotations are applied as local-space incremental quaternions
  (`transform.quaternion.multiply(deltaQuat)`) to avoid gimbal lock —
  keep doing this rather than switching to Euler storage.
- All tunable numbers live in `core/Config.ts`. If you're about to
  hardcode a magic number for feel/balance, put it in `Config`
  instead.
- Damping/smoothing uses `utils/math.ts`'s `damp()` (frame-rate
  independent exponential smoothing), not naive `lerp(a, b, 0.1)`.
- No external art or audio assets by design (see Vision). If a real
  art pass starts, route it through `AssetLoader` with a procedural
  fallback rather than a hard dependency, so `npm install && npm run
  dev` still works with nothing downloaded.
- TypeScript strict mode is on. Keep it passing —
  `npm run typecheck` should stay clean after every change.

## 6. Known gaps to verify first (before adding new features)

**Resolved since the initial scaffold** (worth knowing about even
though they're fixed, since they explain some of the choices below):
- The camera far plane (`fogFar + 500`) was smaller than the sky
  dome's radius (8000), so the entire sky was frustum-clipped —
  visible as a large black gap. Fixed by adding `Config.world.skyRadius`
  as the single source of truth for both the dome and the camera far
  plane (`Engine.ts`, `Sky.ts`) so they can't drift apart again.
- Rotation authority was too high and had no self-centering, so any
  roll input felt like an uncontrolled spin. `rollRateMax`/
  `pitchRateMax`/`yawRateMax`/`bankTurnCoupling` were all reduced,
  and `FlightModel.stepFlight` now has a self-level term that pulls
  roll back toward wings-level in proportion to how little roll
  input is being given (full stick deflection still overrides it).
- Controls were simplified: manual R/F throttle was replaced with a
  fixed cruise throttle (`Config.flight.cruiseThrottle`) plus Shift
  as the only speed control (afterburner boost) — one less axis to
  learn. Fire-missile moved from `V` to the mnemonic `M`.
- Terrain was rebuilt from one fixed 4000x4000 mesh (built entirely
  up front) into `world/terrain/TerrainStreamer.ts`: a disc of
  chunks around the player, generated a few per frame as new ones
  are needed and disposed (`geometry.dispose()` + removed from
  scene) once they fall outside `radiusChunks + evictMargin`. Height
  sampling (`terrainHeightAt`, still a pure function of world x/z)
  is unaffected, so ground-collision works even in not-yet-streamed
  chunks. This bounds both memory and world size — the world is now
  effectively infinite in extent since nothing pre-allocates for a
  fixed area. The ocean plane now recenters under the player each
  frame instead of being one giant fixed 20000-unit mesh, and cloud
  clusters recycle to a fresh spot near the player instead of
  drifting off into memory that's still resident but never seen.
- Found a real hot-path bug in `GunSystem.advanceBullets`: it was
  calling `world.query(...)` (which allocates a fresh array) once
  per live bullet, every frame, instead of once per frame — hoisted
  it out of the loop.
- Added off-screen enemy indicators to the HUD (`HUD.drawTargets`):
  any enemy outside the current view gets an arrow pinned to the
  nearest screen edge pointing toward it, with a distance label,
  plus a "NEAREST BANDIT Xm" readout in the status block. Directly
  addresses "finding the enemy" — you're never guessing which way to
  turn.

This was built and typechecked/bundled successfully, but never
visually run. In priority order, actually fly it and check:

1. **Sign conventions in `FlightModel.stepFlight`** — pitch-up,
   roll-right, and the bank-to-turn auto-yaw were implemented by
   reasoning about the math, not by watching it happen. If the plane
   rolls the wrong way on input, or turns don't feel "coordinated,"
   the fix is almost certainly flipping one sign in that function or
   in `ai/Steering.ts`'s `steerToward` — both are isolated and small.
2. **AI steering aggressiveness** (`steerToward`'s `aggressiveness`
   param, called with `1.4` for patrol and `2.0` for engage) —
   tune by feel; too high will look twitchy/oscillating.
3. **HUD projection math** in `HUD.drawTargets` — verify target boxes
   actually track enemies on screen correctly, especially near the
   edges of the view frustum.
4. **Webcam fallback tracking** — the frame-diff threshold (`28`) and
   motion-ratio thresholds in `WebcamGestureInput` were chosen without
   testing against a real camera/lighting condition; expect to retune.
5. **Balance**: gun damage/fire rate, missile turn rate, enemy health,
   lock time — all first-guess numbers in `Config.ts`.

## 7. Roadmap

Each phase has a concrete "done" bar. Do them in order — later
phases assume earlier ones actually work in-browser, not just
typecheck.

**Phase 1 — Make it fly (verification, not new features)**
Run it. Fix whatever's visually broken from Section 6. Confirm: the
plane responds correctly to all three control schemes, the camera
tracks smoothly, terrain/ocean/sky render without z-fighting or
seams, HUD tapes and horizon ladder read correctly during a turn.
*Done when:* you can take off, fly a loop, and land (or at least fly
low over terrain) without anything looking or feeling broken.

**Phase 2 — Combat feel**
Tune gun/missile balance, AI aggressiveness and engagement ranges,
lock-on cone/time. Add tracer/impact feedback polish (screen shake on
taking a hit, hit-marker flash). Fix the `ParticleSystem` per-particle
size/fade (custom ShaderMaterial, see TODO in that file) — this is
probably the single highest-value visual upgrade available.
*Done when:* a full dogfight against 6 AI enemies feels tense and
readable, not chaotic or trivial.

**Phase 3 — Webcam/gesture upgrade**
Swap `WebcamGestureInput`'s fallback for real hand tracking via
`@mediapipe/tasks-vision` (HandLandmarker), keeping the existing
class API so `InputManager` doesn't change. Add a visible on-screen
hand/landmark overlay so players can see what the camera sees. If
pursuing "eye gesture" specifically, evaluate WebGazer.js as a
separate, additive input source rather than replacing hand tracking.
*Done when:* webcam mode is comfortably playable without the keyboard
fallback carrying it.

**Phase 4 — Visual pass**
Terrain: add a second noise octave for detail closer to the camera,
consider chunking + LOD if draw distance needs to grow. Ocean: add
foam near coastlines. Clouds: replace flat billboards with a cheap
volumetric approach. Add a lens flare sprite for the sun. Consider a
minimal post-processing pass (bloom on emissive/afterburner) if
performance allows — note this needs `EffectComposer` +
`UnrealBloomPass` from three's `examples/jsm`, not the core package.
*Done when:* a screenshot reads as intentional and stylized, not
"programmer art."

**Phase 5 — Mission structure**
Enemy waves/respawn, difficulty scaling, maybe a second mission type
(escort, strike). Persistent best-score. *Done when:* there's a
reason to play more than once.

**Phase 6 — Performance pass**
Profile on a mid-range laptop (this matters — webcam control implies
laptop hardware, not a gaming desktop). Check particle count caps,
terrain vertex count, draw calls with several AI + missiles + bullets
on screen at once. *Done when:* frame rate holds up under a full
dogfight with webcam control active simultaneously.

## 8. Kickoff prompt for the agentic tool

If you're an agentic coding tool picking this up, a reasonable first
message to yourself:

> Read PROJECT_SPEC.md and README.md in full. Run `npm install &&
> npm run dev`, open it in a browser, and actually fly the plane in
> all three control schemes. Compare what you see against Section 6
> ("Known gaps to verify first") and fix what's broken before adding
> anything new. Report back what you found — especially whether the
> sign conventions in FlightModel.stepFlight need flipping — before
> starting Phase 2.

## 9. Explicitly out of scope for this scaffold

- Multiplayer
- Licensed/real-world aircraft names or liveries
- Mobile touch controls (webcam mode already targets laptop-class
  hardware; touch would be a separate control scheme)
- Save/progression systems beyond an in-memory score
