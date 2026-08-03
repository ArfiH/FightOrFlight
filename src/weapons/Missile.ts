import * as THREE from "three";
import type { World } from "@/ecs/World";
import type { Entity } from "@/ecs/Entity";
import { Transform, WeaponsState, Intent, Health, Tag } from "@/ecs/components";
import { forwardVector } from "@/aircraft/FlightModel";
import { Config } from "@/core/Config";
import type { System } from "@/ecs/System";
import type { ParticleSystem } from "@/fx/ParticleSystem";

// ---------------------------------------------------------------- shared
// Missile mesh + trail material are built ONCE and reused by every missile,
// so the player's infinite launches never reallocate geometries/materials.
const bodyGeo = new THREE.CylinderGeometry(0.13, 0.1, 1.6, 8);
bodyGeo.rotateX(Math.PI / 2); // body axis along +Z
const noseGeo = new THREE.ConeGeometry(0.1, 0.5, 8);
noseGeo.rotateX(-Math.PI / 2); // tip toward +Z
const missileMat = new THREE.MeshStandardMaterial({
  color: 0xe8e8e8,
  metalness: 0.4,
  roughness: 0.3,
  emissive: 0x333333,
  emissiveIntensity: 0.5,
});

const TRAIL_SEGMENTS = 96;
const trailMat = new THREE.LineBasicMaterial({
  vertexColors: true,
  transparent: true,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
});

interface Missile {
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  target: Entity | null;
  life: number;
  owner: Entity;
  mesh: THREE.Group;
  trail: THREE.Line;
  trailGeo: THREE.BufferGeometry;
  ringPos: Float32Array; // dedicated ring buffer: newest sample lives at `head`
  head: number; // ring slot that holds the newest sample
  count: number; // how many samples recorded so far
}

function buildMissileMesh(): THREE.Group {
  const group = new THREE.Group();
  const body = new THREE.Mesh(bodyGeo, missileMat);
  const nose = new THREE.Mesh(noseGeo, missileMat);
  nose.position.z = 1.05; // nose cone rides on the +Z tip
  group.add(body, nose);
  return group;
}

function buildTrail(): { line: THREE.Line; geo: THREE.BufferGeometry } {
  const pos = new Float32Array(TRAIL_SEGMENTS * 3);
  const col = new Float32Array(TRAIL_SEGMENTS * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  const line = new THREE.Line(geo, trailMat);
  line.frustumCulled = false;
  return { line, geo };
}

/**
 * Record the missile's newest position and refresh the smoke-trail line:
 * a continuous fading polyline from the bright exhaust right behind the
 * missile out to the oldest sample. A dedicated ring buffer (`ringPos`,
 * newest sample at `head`) holds the history so the output vertex order is
 * never corrupted by in-place reordering.
 */
function updateTrail(m: Missile): void {
  const N = TRAIL_SEGMENTS;

  // Store the current tail point in its own ring buffer slot first.
  m.head = (m.head + 1) % N;
  if (m.count < N) m.count++;
  const rh = m.head * 3;
  m.ringPos[rh] = m.position.x;
  m.ringPos[rh + 1] = m.position.y;
  m.ringPos[rh + 2] = m.position.z;

  const posArr = m.trailGeo.attributes.position.array as Float32Array;
  const colArr = m.trailGeo.attributes.color.array as Float32Array;

  // Emit the trail from the missile (vertex 0) back toward the oldest sample
  // (vertex N-1), so the line is drawn as one continuous, in-order polyline.
  for (let i = 0; i < N; i++) {
    const slot = (m.head - i + N) % N; // newest -> oldest
    const s3 = slot * 3;
    const o3 = i * 3;
    posArr[o3] = m.ringPos[s3];
    posArr[o3 + 1] = m.ringPos[s3 + 1];
    posArr[o3 + 2] = m.ringPos[s3 + 2];
    const fade = i < m.count ? Math.pow(1 - i / N, 1.3) : 0;
    colArr[o3] = 1.0 * fade;
    colArr[o3 + 1] = 0.55 * fade;
    colArr[o3 + 2] = 0.12 * fade;
  }
  m.trailGeo.attributes.position.needsUpdate = true;
  m.trailGeo.attributes.color.needsUpdate = true;
}

/**
 * Proportional-ish homing: steers velocity toward the target's current
 * position with a capped turn rate, so missiles can be evaded by hard
 * maneuvers rather than guaranteeing a hit.
 */
export class MissileSystem implements System {
  name = "missile";
  private missiles: Missile[] = [];
  private scene: THREE.Scene;
  private particles: ParticleSystem | null;
  private onExplode: (pos: THREE.Vector3) => void;
  private onFire: (owner: Entity) => void;

  constructor(
    scene: THREE.Scene,
    onExplode: (pos: THREE.Vector3) => void,
    onFire: (owner: Entity) => void = () => {},
    particles: ParticleSystem | null = null
  ) {
    this.scene = scene;
    this.onExplode = onExplode;
    this.onFire = onFire;
    this.particles = particles;
  }

  /** True if any live missile is currently homing on this entity - drives the HUD's "INCOMING MISSILE" alert. */
  hasIncomingThreat(target: Entity | null): boolean {
    if (target === null) return false;
    return this.missiles.some((m) => m.target === target);
  }

  /** World positions of every live missile - lets the HUD radar show threats. */
  missilePositions(): THREE.Vector3[] {
    return this.missiles.map((m) => m.position);
  }

  update(world: World, dt: number): void {
    const w = Config.weapons;

    for (const e of world.query(Transform, WeaponsState, Intent, Tag)) {
      const weapons = world.get(e, WeaponsState)!;
      weapons.missileCooldown = Math.max(0, weapons.missileCooldown - dt);

      const intent = world.get(e, Intent)!;
      const isPlayer = world.get(e, Tag)!.faction === "player";
      if (
        intent.input.fireMissile &&
        weapons.locked &&
        weapons.missiles > 0 &&
        weapons.missileCooldown <= 0
      ) {
        // Player gets infinite missiles - never decrements. Enemies consume their 2.
        if (!isPlayer) weapons.missiles--;
        weapons.missileCooldown = 0.15;
        this.spawnMissile(world, e, weapons.lockTarget);
        this.onFire(e);
      }
    }

    this.advanceMissiles(world, dt, w);
  }

  private spawnMissile(world: World, owner: Entity, target: Entity | null): void {
    const transform = world.get(owner, Transform)!;
    const dir = forwardVector(transform.quaternion);
    const start = transform.position.clone().addScaledVector(dir, 3);

    const mesh = buildMissileMesh();
    mesh.position.copy(start);
    mesh.lookAt(start.clone().add(dir));
    this.scene.add(mesh);

    const { line, geo } = buildTrail();
    const trail = line;

    // Prime the dedicated ring buffer + trail so the full contrail appears
    // the instant the missile launches, instead of growing from one end.
    const ringPos = new Float32Array(TRAIL_SEGMENTS * 3);
    for (let i = 0; i < TRAIL_SEGMENTS; i++) {
      ringPos[i * 3] = start.x;
      ringPos[i * 3 + 1] = start.y;
      ringPos[i * 3 + 2] = start.z;
    }
    updateTrail({
      position: start.clone(),
      velocity: dir.clone().multiplyScalar(Config.weapons.missileSpeed),
      target,
      life: 0,
      owner,
      mesh,
      trail,
      trailGeo: geo,
      ringPos,
      head: TRAIL_SEGMENTS - 1,
      count: TRAIL_SEGMENTS,
    });
    this.scene.add(trail);

    // Launch burst: a puff of smoke + a bright ignition flash.
    if (this.particles) {
      this.particles.emit(start, 10, {
        speed: [3, 9],
        life: [0.3, 0.7],
        size: [1.2, 2.6],
        color: new THREE.Color(0xffffff),
        spread: 0.8,
      });
      this.particles.emit(start, 14, {
        speed: [4, 12],
        life: [0.25, 0.6],
        size: [1.0, 2.2],
        color: new THREE.Color(0xffa040),
        spread: 0.9,
      });
    }

    this.missiles.push({
      position: start,
      velocity: dir.multiplyScalar(Config.weapons.missileSpeed),
      target,
      life: Config.weapons.missileLifetime,
      owner,
      mesh,
      trail,
      trailGeo: geo,
      ringPos,
      head: TRAIL_SEGMENTS - 1,
      count: TRAIL_SEGMENTS,
    });
  }

  private advanceMissiles(world: World, dt: number, w: typeof Config.weapons): void {
    for (let i = this.missiles.length - 1; i >= 0; i--) {
      const m = this.missiles[i];
      m.life -= dt;

      const targetAlive = m.target !== null && world.isAlive(m.target) && world.get(m.target, Health)?.alive;
      if (targetAlive) {
        const targetTransform = world.get(m.target!, Transform)!;
        const desired = targetTransform.position.clone().sub(m.position).normalize();
        const current = m.velocity.clone().normalize();
        const maxTurn = w.missileTurnRate * dt;
        const angle = current.angleTo(desired);
        const t = angle > 0 ? Math.min(1, maxTurn / angle) : 0;
        current.lerp(desired, t).normalize();
        m.velocity.copy(current).multiplyScalar(w.missileSpeed);
      }

      m.position.addScaledVector(m.velocity, dt);
      m.mesh.position.copy(m.position);
      m.mesh.lookAt(m.position.clone().add(m.velocity));
      updateTrail(m);

      let exploded = false;
      if (targetAlive) {
        const targetTransform = world.get(m.target!, Transform)!;
        if (targetTransform.position.distanceTo(m.position) < w.missileHitRadius) {
          const health = world.get(m.target!, Health)!;
          health.current = Math.max(0, health.current - w.missileDamage);
          this.onExplode(m.position.clone());
          exploded = true;
        }
      }

      if (exploded || m.life <= 0) {
        if (m.life <= 0 && !exploded) this.onExplode(m.position.clone());
        this.scene.remove(m.mesh, m.trail);
        m.trailGeo.dispose();
        this.missiles.splice(i, 1);
      }
    }
  }
}