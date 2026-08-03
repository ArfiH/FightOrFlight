import * as THREE from "three";
import type { World } from "@/ecs/World";
import type { Entity } from "@/ecs/Entity";
import { Transform, WeaponsState, Intent, Tag, Health } from "@/ecs/components";
import { forwardVector } from "@/aircraft/FlightModel";
import { Config } from "@/core/Config";
import type { System } from "@/ecs/System";

interface Bullet {
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  owner: Entity;
  life: number;
  mesh: THREE.Line;
  /** Entity the bullet gently homes on (player aim assist only). */
  assistTarget: Entity | null;
}

const HIT_RADIUS = 4;

/**
 * Fast, short-lived tracer "bullets" (visible line segments) rather
 * than a true raycast - reads better at arcade speeds and is cheap
 * to simulate for a handful of shooters.
 */
export class GunSystem implements System {
  name = "gun";
  private bullets: Bullet[] = [];
  private scene: THREE.Scene;
  private onHit: (pos: THREE.Vector3) => void;
  private onFire: (owner: Entity) => void;

  constructor(scene: THREE.Scene, onHit: (pos: THREE.Vector3) => void, onFire: (owner: Entity) => void = () => {}) {
    this.scene = scene;
    this.onHit = onHit;
    this.onFire = onFire;
  }

  update(world: World, dt: number): void {
    const w = Config.weapons;

    for (const e of world.query(Transform, WeaponsState, Intent, Tag)) {
      const weapons = world.get(e, WeaponsState)!;
      weapons.gunCooldown = Math.max(0, weapons.gunCooldown - dt);

      const intent = world.get(e, Intent)!;
      if (intent.input.firePrimary && weapons.gunCooldown <= 0) {
        weapons.gunCooldown = 1 / w.gunFireRate;
        this.spawnBullet(world, e);
        this.onFire(e);
      }
    }

    this.advanceBullets(world, dt);
  }

  private spawnBullet(world: World, owner: Entity): void {
    const transform = world.get(owner, Transform)!;
    const dir = forwardVector(transform.quaternion);
    const start = transform.position.clone().addScaledVector(dir, 4);

    const assistTarget = this.pickAssistTarget(world, owner, start, dir);

    const geo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0, -6),
    ]);
    const mat = new THREE.LineBasicMaterial({ color: 0xfff2b0, transparent: true, opacity: 0.95 });
    const mesh = new THREE.Line(geo, mat);
    mesh.position.copy(start);
    mesh.quaternion.copy(transform.quaternion);
    this.scene.add(mesh);

    this.bullets.push({
      position: start,
      velocity: dir.multiplyScalar(Config.weapons.bulletSpeed),
      owner,
      life: Config.weapons.gunRange / Config.weapons.bulletSpeed,
      mesh,
      assistTarget,
    });
  }

  /**
   * Player aim assist: find the enemy nearest to the nose, within the
   * assist cone and gun range. Enemy bullets never home.
   */
  private pickAssistTarget(world: World, owner: Entity, origin: THREE.Vector3, forward: THREE.Vector3): Entity | null {
    const ownerTag = world.get(owner, Tag);
    if (!ownerTag || ownerTag.faction !== "player") return null;
    const w = Config.weapons;

    let best: Entity | null = null;
    let bestScore = Infinity;
    for (const target of world.query(Transform, Health, Tag)) {
      if (target === owner) continue;
      const targetTag = world.get(target, Tag)!;
      if (targetTag.faction === ownerTag.faction) continue;
      const targetHealth = world.get(target, Health)!;
      if (!targetHealth.alive) continue;
      const to = world.get(target, Transform)!.position.clone().sub(origin);
      const dist = to.length();
      if (dist > w.gunRange) continue;
      const angle = forward.angleTo(to);
      if (angle > w.aimAssistCone) continue;
      // Prefer the target that's closest to the nose: score = angle * distance.
      const score = angle * dist;
      if (score < bestScore) {
        bestScore = score;
        best = target;
      }
    }
    return best;
  }

  /** Bend the bullet's heading toward its locked-on assist target. */
  private steerBullet(b: Bullet, world: World, dt: number): void {
    const target = b.assistTarget;
    if (target === null) return;
    const targetHealth = world.get(target, Health);
    if (!targetHealth || !targetHealth.alive) {
      b.assistTarget = null;
      return;
    }
    const targetPos = world.get(target, Transform)!.position;
    const desired = targetPos.clone().sub(b.position).normalize();
    const current = b.velocity.clone().normalize();
    const angle = current.angleTo(desired);
    if (angle < 0.01) return;

    const maxTurn = Config.weapons.aimAssistTurnRate * dt;
    const t = Math.min(1, maxTurn / angle);
    // Partial rotation from identity toward the full correction.
    const partial = new THREE.Quaternion().slerp(
      new THREE.Quaternion().setFromUnitVectors(current, desired),
      t
    );
    b.velocity.copy(b.velocity.applyQuaternion(partial));
    b.mesh.quaternion.copy(partial.multiply(b.mesh.quaternion));
  }

  private advanceBullets(world: World, dt: number): void {
    const w = Config.weapons;
    // Queried once per frame, not once per bullet - was previously
    // O(bullets x world.query cost) instead of O(query cost + bullets x targets).
    const potentialTargets = world.query(Transform, Health, Tag);

    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      b.position.addScaledVector(b.velocity, dt);
      b.life -= dt;
      b.mesh.position.copy(b.position);

      if (b.life > 0 && b.assistTarget) {
        this.steerBullet(b, world, dt);
      }

      let hit = false;
      if (b.life > 0) {
        const ownerTag = world.get(b.owner, Tag);
        for (const target of potentialTargets) {
          if (target === b.owner) continue;
          const targetTag = world.get(target, Tag)!;
          if (ownerTag && targetTag.faction === ownerTag.faction) continue;
          const targetHealth = world.get(target, Health)!;
          if (!targetHealth.alive) continue;
          const targetTransform = world.get(target, Transform)!;
          if (targetTransform.position.distanceTo(b.position) < HIT_RADIUS) {
            targetHealth.current = Math.max(0, targetHealth.current - w.gunDamage);
            this.onHit(b.position.clone());
            hit = true;
            break;
          }
        }
      }

      if (hit || b.life <= 0) {
        this.scene.remove(b.mesh);
        b.mesh.geometry.dispose();
        (b.mesh.material as THREE.Material).dispose();
        this.bullets.splice(i, 1);
      }
    }
  }
}
