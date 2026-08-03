import * as THREE from "three";
import { Transform } from "@/ecs/components";
import { neutralInput, type ControlInput } from "@/aircraft/types";
import { steerToward, angleToTarget } from "../Steering";
import { forwardVector } from "@/aircraft/FlightModel";
import { clamp } from "@/utils/math";

const scratchTargetForward = new THREE.Vector3();
const scratchPursuitPoint = new THREE.Vector3();
const scratchLateral = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const SPREAD = 340; // total lateral width the enemy formation spans across the player's front
const LOITER_DISTANCE = 200; // how far ahead of the player an enemy holds position
const HOLD_THROTTLE = 0.72; // matches the player's cruise pace (~198 u/s) once in front

/**
 * Arrive/loiter pursuit: enemies steer to a point AHEAD of the player
 * at the SAME altitude and then HOLD it, so they stay in the player's
 * forward view as easy targets instead of crossing once and slipping
 * behind. Full throttle closes the gap; as an enemy nears the loiter
 * point its throttle eases to the player's cruise pace so it keeps the
 * same distance ahead rather than overshooting.
 *
 * Each enemy pulls toward a laterally-offset pursuit point based on
 * its persistent `slot` (0..1), so a wave spreads out across the
 * player's front instead of stacking on one spot.
 *
 * Returns the resulting ControlInput plus whether the target is
 * currently inside a rough firing cone, so the caller can decide
 * whether to pull the trigger.
 */
export function engageBehavior(
  self: Transform,
  target: Transform,
  slot = 0.5
): { input: ControlInput; inFiringCone: boolean; angle: number } {
  scratchTargetForward.copy(forwardVector(target.quaternion));
  scratchPursuitPoint
    .copy(target.position)
    .addScaledVector(scratchTargetForward, LOITER_DISTANCE);
  // Spread the pursuit point sideways, perpendicular to the player's nose.
  scratchLateral.crossVectors(scratchTargetForward, UP).normalize();
  scratchPursuitPoint.addScaledVector(scratchLateral, (slot - 0.5) * SPREAD);

  const steer = steerToward(self, scratchPursuitPoint, 2.0);
  const input = neutralInput();
  input.pitch = steer.pitch;
  input.roll = steer.roll;
  const distToPoint = self.position.distanceTo(scratchPursuitPoint);
  input.throttle = clamp(HOLD_THROTTLE + (distToPoint - LOITER_DISTANCE) / 400, HOLD_THROTTLE, 1);
  input.afterburner = distToPoint > 700;

  const angle = angleToTarget(self, target.position);
  return { input, inFiringCone: angle < 0.12, angle };
}
