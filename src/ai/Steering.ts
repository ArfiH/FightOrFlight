import * as THREE from "three";
import { Transform } from "@/ecs/components";
import { clamp } from "@/utils/math";

const scratchQuatInv = new THREE.Quaternion();
const scratchLocal = new THREE.Vector3();

/**
 * Converts a world-space target point into a simple {pitch, roll}
 * stick command that turns the nose toward it: project the target
 * into the aircraft's local space, use local X (left/right) to bank,
 * local Y (up/down) to pitch. Not a "real" flight controller, but a
 * reasonable arcade approximation that reads as intentional flying.
 */
export function steerToward(
  transform: Transform,
  targetWorldPos: THREE.Vector3,
  aggressiveness = 2.2
): { pitch: number; roll: number } {
  scratchLocal.copy(targetWorldPos).sub(transform.position).normalize();
  scratchQuatInv.copy(transform.quaternion).invert();
  scratchLocal.applyQuaternion(scratchQuatInv);

  return {
    roll: clamp(scratchLocal.x * aggressiveness, -1, 1),
    pitch: clamp(scratchLocal.y * aggressiveness, -1, 1),
  };
}

export function angleToTarget(transform: Transform, targetWorldPos: THREE.Vector3): number {
  const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(transform.quaternion);
  const toTarget = targetWorldPos.clone().sub(transform.position).normalize();
  return forward.angleTo(toTarget);
}
