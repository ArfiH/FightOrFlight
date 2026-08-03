import * as THREE from "three";
import type { World } from "@/ecs/World";
import type { Entity } from "@/ecs/Entity";
import { Transform, WeaponsState, Tag, Health } from "@/ecs/components";
import { forwardVector } from "@/aircraft/FlightModel";
import { Config } from "@/core/Config";

const scratchForward = new THREE.Vector3();
const scratchToTarget = new THREE.Vector3();

/**
 * Finds the best opposing-faction target inside this entity's lock
 * cone, and accumulates lock progress on it over time. Resets if the
 * candidate changes or leaves the cone/range.
 */
export function updateLockOn(world: World, self: Entity, dt: number): void {
  const transform = world.get(self, Transform);
  const weapons = world.get(self, WeaponsState);
  const tag = world.get(self, Tag);
  if (!transform || !weapons || !tag) return;

  const w = Config.weapons;
  forwardVector(transform.quaternion, scratchForward);

  // Target lock assist applies to the player only - enemies keep the tight cone.
  const isPlayer = tag.faction === "player";
  const acquireCone = isPlayer ? w.lockAssistCone : w.lockConeAngle;
  const holdCone = isPlayer ? w.lockHoldCone : w.lockConeAngle;

  const existing = weapons.lockTarget;
  if (existing !== null) {
    // Keep a held lock even if the target weaves outside the tight cone -
    // so long as it stays inside the (wider) hold cone and in range.
    const otherTransform = world.get(existing, Transform);
    const otherHealth = world.get(existing, Health);
    if (otherTransform && otherHealth?.alive) {
      scratchToTarget.copy(otherTransform.position).sub(transform.position);
      const dist = scratchToTarget.length();
      if (dist <= w.lockRange && dist >= 0.001) {
        scratchToTarget.normalize();
        if (scratchForward.angleTo(scratchToTarget) < holdCone) {
          weapons.lockProgress = Math.min(w.lockTime, weapons.lockProgress + dt);
          weapons.locked = weapons.lockProgress >= w.lockTime;
          return;
        }
      }
    }
  }

  let best: Entity | null = null;
  let bestAngle: number = acquireCone;

  for (const other of world.query(Transform, Health, Tag)) {
    if (other === self) continue;
    const otherTag = world.get(other, Tag)!;
    if (otherTag.faction === tag.faction) continue;
    const otherHealth = world.get(other, Health)!;
    if (!otherHealth.alive) continue;

    const otherTransform = world.get(other, Transform)!;
    scratchToTarget.copy(otherTransform.position).sub(transform.position);
    const dist = scratchToTarget.length();
    if (dist > w.lockRange || dist < 0.001) continue;

    scratchToTarget.normalize();
    const angle = scratchForward.angleTo(scratchToTarget);
    if (angle < bestAngle) {
      bestAngle = angle;
      best = other;
    }
  }

  if (best !== null && best === weapons.lockTarget) {
    weapons.lockProgress = Math.min(w.lockTime, weapons.lockProgress + dt);
  } else {
    weapons.lockTarget = best;
    weapons.lockProgress = best !== null ? dt : 0;
  }

  weapons.locked = weapons.lockTarget !== null && weapons.lockProgress >= w.lockTime;
}
