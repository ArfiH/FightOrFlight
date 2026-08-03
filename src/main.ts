import * as THREE from "three";
import { Engine } from "@/core/Engine";
import { Clock } from "@/core/Clock";
import { AssetLoader } from "@/core/AssetLoader";
import { Config } from "@/core/Config";
import { World } from "@/ecs/World";
import type { Entity } from "@/ecs/Entity";
import { Transform, FlightState, Health, RenderMesh, Tag, WeaponsState, Intent, AIState } from "@/ecs/components";
import { TerrainStreamer } from "@/world/terrain/TerrainStreamer";
import { Ocean } from "@/world/ocean/Ocean";
import { Sky } from "@/world/sky/Sky";
import { Clouds } from "@/world/clouds/Clouds";
import { buildJet, type JetHandles } from "@/aircraft/AircraftFactory";
import { PLAYER_SCHEME, ENEMY_SCHEME } from "@/aircraft/types";
import { FlightSystem } from "@/aircraft/FlightSystem";
import { forwardVector } from "@/aircraft/FlightModel";
import { InputManager, type ControlScheme } from "@/input/InputManager";
import { updateLockOn } from "@/weapons/LockOnSystem";
import { GunSystem } from "@/weapons/Gun";
import { MissileSystem } from "@/weapons/Missile";
import { AIController } from "@/ai/AIController";
import { ParticleSystem } from "@/fx/ParticleSystem";
import { emitEngineTrail } from "@/fx/Trail";
import { emitExplosion, emitHitSpark } from "@/fx/Explosion";
import { AudioEngine } from "@/audio/AudioEngine";
import { HUD, type HUDFrameData } from "@/hud/HUD";
import { GameState } from "@/state/GameState";
import { randRange, damp, clamp } from "@/utils/math";

// ---------------------------------------------------------------------------
// DOM references
// ---------------------------------------------------------------------------
const viewportCanvas = document.getElementById("viewport") as HTMLCanvasElement;
const hudCanvas = document.getElementById("hud-canvas") as HTMLCanvasElement;
const warningEl = document.getElementById("warning-banner") as HTMLElement;
const hudDom = document.getElementById("hud-dom") as HTMLElement;
const killFeedEl = document.getElementById("kill-feed") as HTMLElement;
const damageFlashEl = document.getElementById("damage-flash") as HTMLElement;
const webcamVideo = document.getElementById("webcam-video") as HTMLVideoElement;
const webcamCanvas = document.getElementById("webcam-canvas") as HTMLCanvasElement;

const screenLoading = document.getElementById("screen-loading") as HTMLElement;
const screenMenu = document.getElementById("screen-menu") as HTMLElement;
const screenPause = document.getElementById("screen-pause") as HTMLElement;
const screenEnd = document.getElementById("screen-end") as HTMLElement;
const loadingBar = document.getElementById("loading-bar") as HTMLElement;
const endTitle = document.getElementById("end-title") as HTMLElement;
const endStats = document.getElementById("end-stats") as HTMLElement;

// ---------------------------------------------------------------------------
// Engine + world dressing
// ---------------------------------------------------------------------------
const engine = new Engine(viewportCanvas);
const assets = new AssetLoader();

const terrain = new TerrainStreamer(engine.scene, {
  chunkSize: Config.world.terrainChunkSize,
  segments: Config.world.terrainChunkSegments,
  radiusChunks: Config.world.terrainRadiusChunks,
  evictMargin: Config.world.terrainEvictMargin,
  maxChunksPerFrame: Config.world.terrainChunksPerFrame,
});

const ocean = new Ocean();
engine.scene.add(ocean.mesh);

const sky = new Sky();
engine.scene.add(sky.mesh);
ocean.setSunDirection(sky.sunDirection);

const clouds = new Clouds(assets);
engine.scene.add(clouds.group);

const sunLight = new THREE.DirectionalLight(0xfff2d8, 2.2);
sunLight.position.copy(sky.sunDirection).multiplyScalar(2000);
engine.scene.add(sunLight);
engine.scene.add(new THREE.HemisphereLight(0x9fc7d9, 0x1a2a20, 0.6));

const particles = new ParticleSystem(assets);
engine.scene.add(particles.points);

// ---------------------------------------------------------------------------
// ECS + game state
// ---------------------------------------------------------------------------
const world = new World();
const gameState = new GameState();
const jetHandles = new Map<Entity, JetHandles>();
const audio = new AudioEngine();
const hud = new HUD(hudCanvas, warningEl);
const inputManager = new InputManager(webcamVideo, webcamCanvas);

function spawnAircraft(faction: "player" | "enemy", position: THREE.Vector3): Entity {
  const scheme = faction === "player" ? PLAYER_SCHEME : ENEMY_SCHEME;
  const jet = buildJet(scheme);
  engine.scene.add(jet.group);

  const e = world.createEntity();
  jetHandles.set(e, jet);

  const transform = new Transform();
  transform.position.copy(position);
  world.add(e, transform);
  world.add(e, new FlightState());
  world.add(e, new Health(faction === "player" ? Config.player.maxHealth : 45));
  world.add(e, new RenderMesh(jet.group));
  world.add(e, new Tag(faction));
  world.add(e, new WeaponsState(faction === "player" ? Config.weapons.missileCount : 2));
  world.add(e, new Intent());
  if (faction === "enemy") world.add(e, new AIState());

  return e;
}

function despawnAircraft(e: Entity): void {
  const jet = jetHandles.get(e);
  if (jet) {
    engine.scene.remove(jet.group);
    jetHandles.delete(e);
  }
  world.destroyEntity(e);
}

function spawnMission(): void {
  const playerStart = new THREE.Vector3(0, 500, 0);
  gameState.playerEntity = spawnAircraft("player", playerStart);

  // Rejection-sample spawn positions so enemies start scattered, never
  // overlapping each other on the same spot.
  const minSeparation = 500;
  const positions: THREE.Vector3[] = [];
  for (let i = 0; i < Config.ai.maxEnemies; i++) {
    let pos: THREE.Vector3;
    let tries = 0;
    do {
      pos = new THREE.Vector3(randRange(-1500, 1500), randRange(400, 700), randRange(-1500, 1500));
      tries++;
    } while (tries < 40 && positions.some((p) => p.distanceTo(pos) < minSeparation));
    positions.push(pos);
    spawnAircraft("enemy", pos);
  }
}

function resetMission(): void {
  for (const e of [...jetHandles.keys()]) despawnAircraft(e);
  killFeedEl.classList.add("hidden");
  killFeedTimer = 0;
  damageFlashEl.classList.remove("flashing");
  damageFlashTimer = 0;
  lastPlayerHealth = -1;
  gameState.reset();
  spawnMission();
}

// ---------------------------------------------------------------------------
// Systems
// ---------------------------------------------------------------------------
const flightSystem = new FlightSystem(
  (x, z) => terrain.heightAt(x, z),
  (entity, faction) => handleCrash(entity, faction)
);
const aiController = new AIController((x, z) => terrain.heightAt(x, z));
const gunSystem = new GunSystem(
  engine.scene,
  (pos) => emitHitSpark(particles, pos),
  () => audio.gunshot()
);
const missileSystem = new MissileSystem(
  engine.scene,
  (pos) => {
    emitExplosion(particles, pos, true);
    audio.explosion(true);
  },
  () => audio.missileLaunch(),
  particles
);

function handleCrash(entity: Entity, faction: "player" | "enemy"): void {
  const health = world.get(entity, Health);
  if (health) health.current = 0;
  if (faction === "player") {
    endMission(false, "CRASHED INTO TERRAIN");
  }
}

// ---------------------------------------------------------------------------
// Camera rig
// ---------------------------------------------------------------------------
const chaseOffset = new THREE.Vector3();
function updateCamera(dt: number): void {
  if (gameState.playerEntity === null) return;
  const transform = world.get(gameState.playerEntity, Transform);
  const flight = world.get(gameState.playerEntity, FlightState);
  if (!transform || !flight) return;

  const cam = Config.camera;
  // Closer baseline camera; pulls back while afterburning so the extra
  // speed + vapor stream stays visible in frame.
  const chaseDist = cam.chaseDistance + (flight.afterburner ? cam.afterburnerChaseBonus : 0);
  chaseOffset
    .set(0, cam.chaseHeight, chaseDist)
    .applyQuaternion(transform.quaternion);
  const targetPos = transform.position.clone().add(chaseOffset);
  engine.camera.position.x = damp(engine.camera.position.x, targetPos.x, cam.followLambda, dt);
  engine.camera.position.y = damp(engine.camera.position.y, targetPos.y, cam.followLambda, dt);
  engine.camera.position.z = damp(engine.camera.position.z, targetPos.z, cam.followLambda, dt);
  engine.camera.lookAt(transform.position.clone().addScaledVector(forwardVector(transform.quaternion), 20));

  const speed01 = clamp(
    (flight.speed - Config.flight.minSpeed) / (Config.flight.maxSpeed - Config.flight.minSpeed),
    0,
    1
  );
  engine.camera.fov = damp(engine.camera.fov, cam.fovBase + speed01 * cam.fovMaxBoost, 3, dt);
  engine.camera.updateProjectionMatrix();

  // HUD.draw() runs before engine.render() this frame and calls
  // target.position.project(camera), which reads camera.matrixWorldInverse.
  // That matrix is normally only refreshed inside renderer.render() -
  // without this explicit update it would still hold last frame's
  // camera transform, throwing off the HUD's on-screen/off-screen
  // check for the enemy markers.
  engine.camera.updateMatrixWorld();
}

// ---------------------------------------------------------------------------
// Death / mission bookkeeping
// ---------------------------------------------------------------------------
function checkDeaths(): void {
  for (const e of world.query(Health, Tag, RenderMesh)) {
    const health = world.get(e, Health)!;
    if (health.current > 0) continue;

    const tag = world.get(e, Tag)!;
    const transform = world.get(e, Transform)!;
    emitExplosion(particles, transform.position.clone(), true);
    audio.explosion(true);
    despawnAircraft(e);

    if (tag.faction === "enemy") {
      gameState.kills++;
      gameState.score += 100;
      // Refill the player's health on a kill - reward for staying alive.
      let healed = false;
      const playerEntity = gameState.playerEntity;
      if (playerEntity !== null) {
        const playerHealth = world.get(playerEntity, Health);
        if (playerHealth && playerHealth.current < playerHealth.max) {
          const heal = playerHealth.max - playerHealth.current;
          playerHealth.current = playerHealth.max;
          healed = heal > 0;
        }
      }
      // Golden kill confirmation - pops in center screen, fades after a beat.
      killFeedEl.textContent = `BANDIT DOWN  +${100}${healed ? "  \u2665 REPAIRED" : ""}`;
      killFeedEl.classList.remove("hidden");
      killFeedTimer = 2.2;
      if (gameState.kills >= gameState.killTarget) {
        endMission(true, "ALL BANDITS DOWN");
      }
    } else {
      endMission(false, "SHOT DOWN");
    }
  }
}

function endMission(victory: boolean, reason: string): void {
  if (gameState.mode !== "playing") return;
  gameState.mode = victory ? "victory" : "gameover";
  endTitle.textContent = victory ? "MISSION COMPLETE" : "MISSION FAILED";
  endStats.textContent = `${reason} — SCORE ${gameState.score} — KILLS ${gameState.kills}/${gameState.killTarget}`;
  screenEnd.classList.remove("hidden");
  hudDom.classList.add("hidden");
}

// ---------------------------------------------------------------------------
// Per-aircraft visual/audio flourishes (afterburner glow + engine trail)
// ---------------------------------------------------------------------------
function updateAircraftFX(dt: number): void {
  for (const [entity, jet] of jetHandles) {
    const flight = world.get(entity, FlightState);
    if (!flight) continue;

    const targetGlow = flight.afterburner ? 3.5 : 0;
    jet.afterburnerLight.intensity = damp(jet.afterburnerLight.intensity, targetGlow, 8, dt);
    (jet.afterburnerCone.material as THREE.MeshBasicMaterial).opacity = damp(
      (jet.afterburnerCone.material as THREE.MeshBasicMaterial).opacity,
      flight.afterburner ? 0.9 : 0.15,
      8,
      dt
    );
    (jet.exhaustFlare.material as THREE.MeshBasicMaterial).opacity = damp(
      (jet.exhaustFlare.material as THREE.MeshBasicMaterial).opacity,
      flight.afterburner ? 0.0 : 0.55,
      8,
      dt
    );

    const tailWorldPos = new THREE.Vector3();
    jet.tailtip.getWorldPosition(tailWorldPos);
    const speed01 = clamp(
      (flight.speed - Config.flight.minSpeed) / (Config.flight.maxSpeed - Config.flight.minSpeed),
      0,
      1
    );
    emitEngineTrail(particles, tailWorldPos, flight.afterburner, speed01);
  }
}

// ---------------------------------------------------------------------------
// Main loop
// ---------------------------------------------------------------------------
let missileWarningAudioTimer = 0;
let killFeedTimer = 0;
let damageFlashTimer = 0;
let lastPlayerHealth = -1;

const clock = new Clock((dt, elapsed) => {
  terrain.update(engine.camera.position);
  ocean.followPlayer(engine.camera.position);
  ocean.update(elapsed);
  clouds.update(dt, engine.camera.position);
  sky.followCamera(engine.camera.position);
  gameState.update(dt);

  if (gameState.mode === "playing") {
    if (inputManager.pausePressed()) {
      gameState.mode = "paused";
      screenPause.classList.remove("hidden");
    }

    const playerInput = inputManager.update(dt);
    if (gameState.playerEntity !== null) {
      const intent = world.get(gameState.playerEntity, Intent);
      if (intent) intent.input = playerInput;
    }

    aiController.update(world, dt);
    flightSystem.update(world, dt);

    for (const e of world.query(WeaponsState, Transform, Tag)) updateLockOn(world, e, dt);

    gunSystem.update(world, dt);
    missileSystem.update(world, dt);
    updateAircraftFX(dt);
    checkDeaths();

    if (gameState.playerEntity !== null) {
      const playerWeapons = world.get(gameState.playerEntity, WeaponsState);
      if (playerWeapons?.locked && playerWeapons.lockProgress < Config.weapons.lockTime + dt) {
        audio.lockBeep();
      }
      const playerFlight = world.get(gameState.playerEntity, FlightState);
      if (playerFlight) {
        audio.updateEngine(clamp(playerFlight.throttle, 0, 1));
        audio.updateAfterburner(playerFlight.afterburner);
        if (playerFlight.speed < Config.flight.stallSpeed + 5) gameState.setWarning("STALL WARNING", 0.3);
      }
      const playerTransform = world.get(gameState.playerEntity, Transform);
      if (playerFlight && playerTransform) {
        const groundY = Math.max(
          terrain.heightAt(playerTransform.position.x, playerTransform.position.z),
          Config.world.seaLevel
        );
        const altitudeAGL = playerTransform.position.y - groundY;
        const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(playerTransform.quaternion);
        const descentRate = -forward.y * playerFlight.speed; // positive = diving

        // LOW ALTITUDE: heads-up when below the threshold AND actually
        // heading toward the ground. Set first so the more urgent
        // TERRAIN! PULL UP below can override it.
        if (altitudeAGL < Config.flight.lowAltitudeAlert && descentRate > 0) {
          gameState.setWarning("LOW ALTITUDE", 0.3);
        }

        // TERRAIN PULL UP: warn when diving fast close to the ground, so
        // the pilot has a moment to pull up before the ground rush gets
        // genuinely unavoidable.
        if (
          altitudeAGL < Config.flight.terrainAlertAltitude &&
          descentRate > Config.flight.terrainAlertDescentSpeed
        ) {
          gameState.setWarning("TERRAIN! PULL UP", 0.3);
        }
      }
      const playerHealth = world.get(gameState.playerEntity, Health);
      if (playerHealth) {
        if (playerHealth.current / playerHealth.max < 0.25) {
          gameState.setWarning("DAMAGE CRITICAL", 0.3);
        }
        // Hit feedback: health dropped since last frame -> flash + thud.
        if (lastPlayerHealth > playerHealth.current) {
          damageFlashEl.classList.add("flashing");
          damageFlashTimer = 0.35;
          audio.hit();
        }
        lastPlayerHealth = playerHealth.current;
      }

      // Missile-incoming alert takes priority - checked last so it
      // overrides the other warnings above while a missile is live.
      if (missileSystem.hasIncomingThreat(gameState.playerEntity)) {
        gameState.setWarning("INCOMING MISSILE", 0.3);
        missileWarningAudioTimer -= dt;
        if (missileWarningAudioTimer <= 0) {
          audio.warning();
          missileWarningAudioTimer = 0.8;
        }
      } else {
        missileWarningAudioTimer = 0; // next threat pings immediately
      }
    }
  }

  particles.update(dt);
  updateCamera(dt);

  if (killFeedTimer > 0) {
    killFeedTimer -= dt;
    if (killFeedTimer <= 0) killFeedEl.classList.add("hidden");
  }

  if (damageFlashTimer > 0) {
    damageFlashTimer -= dt;
    if (damageFlashTimer <= 0) damageFlashEl.classList.remove("flashing");
  }

  if (gameState.playerEntity !== null && world.isAlive(gameState.playerEntity)) {
    const transform = world.get(gameState.playerEntity, Transform)!;
    const flight = world.get(gameState.playerEntity, FlightState)!;
    const weapons = world.get(gameState.playerEntity, WeaponsState)!;
    const health = world.get(gameState.playerEntity, Health)!;

    const targets = world
      .query(Transform, Health, Tag)
      .filter((e) => e !== gameState.playerEntity)
      .map((e) => ({
        position: world.get(e, Transform)!.position,
        friendly: world.get(e, Tag)!.faction === "player",
        isLockCandidate: e === weapons.lockTarget,
      }));

    const frame: HUDFrameData = {
      speed: flight.speed,
      altitude: Math.max(0, transform.position.y - terrain.heightAt(transform.position.x, transform.position.z)),
      throttle: flight.throttle,
      afterburner: flight.afterburner,
      health: health.current,
      maxHealth: health.max,
      missiles: weapons.missiles,
      infiniteMissiles: Config.weapons.infiniteMissiles,
      locked: weapons.locked,
      lockProgress: clamp(weapons.lockProgress / Config.weapons.lockTime, 0, 1),
      playerPosition: transform.position,
      playerQuaternion: transform.quaternion,
      targets,
      incomingMissiles: missileSystem.missilePositions(),
      score: gameState.score,
      kills: gameState.kills,
      killTarget: gameState.killTarget,
      warning: gameState.warning,
    };
    hud.draw(frame, engine.camera);
  }

  engine.render();
});

// ---------------------------------------------------------------------------
// Menu / pause / end-screen wiring
// ---------------------------------------------------------------------------
let selectedScheme: ControlScheme = "keyboard";

document.querySelectorAll<HTMLButtonElement>(".scheme-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".scheme-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    selectedScheme = btn.dataset.scheme as ControlScheme;
  });
});

document.getElementById("btn-start")!.addEventListener("click", async () => {
  await audio.resume();
  await inputManager.setScheme(selectedScheme);
  resetMission();
  gameState.mode = "playing";
  screenMenu.classList.add("hidden");
  hudDom.classList.remove("hidden");
});

document.getElementById("btn-resume")!.addEventListener("click", () => {
  gameState.mode = "playing";
  screenPause.classList.add("hidden");
});

document.getElementById("btn-quit")!.addEventListener("click", () => {
  gameState.mode = "menu";
  screenPause.classList.add("hidden");
  hudDom.classList.add("hidden");
  screenMenu.classList.remove("hidden");
  for (const e of [...jetHandles.keys()]) despawnAircraft(e);
});

document.getElementById("btn-restart")!.addEventListener("click", () => {
  screenEnd.classList.add("hidden");
  resetMission();
  gameState.mode = "playing";
  hudDom.classList.remove("hidden");
});

// ---------------------------------------------------------------------------
// Boot sequence: fake a brief loading bar (everything here is procedural,
// so there's nothing to actually wait on yet) then show the menu.
// ---------------------------------------------------------------------------
function boot(): void {
  let progress = 0;
  const step = () => {
    progress += 0.08;
    loadingBar.style.width = `${Math.min(100, progress * 100)}%`;
    if (progress < 1) {
      requestAnimationFrame(step);
    } else {
      screenLoading.classList.add("hidden");
      screenMenu.classList.remove("hidden");
      clock.start();
    }
  };
  step();
}

boot();