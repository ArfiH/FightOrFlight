import * as THREE from "three";
import { Transform, AIState } from "@/ecs/components";
import { neutralInput, type ControlInput } from "@/aircraft/types";
import { steerToward } from "../Steering";
import { randRange } from "@/utils/math";
import { Config } from "@/core/Config";

const WAYPOINT_RADIUS = 200;

/**
 * "Roam" - not a free wander. Waypoints are always picked relative
 * to `anchor` (the player's current position when alive, or this
 * aircraft's own position as a fallback if there's no player to
 * orbit), inside a ring between roamMinRadius/roamMaxRadius. This is
 * what keeps enemies loitering around the player instead of flying
 * off to patrol some empty corner of the map.
 */
export function patrolBehavior(transform: Transform, ai: AIState, anchor: THREE.Vector3): ControlInput {
  if (transform.position.distanceTo(ai.waypoint) < WAYPOINT_RADIUS) {
    ai.waypoint.copy(randomWaypointAround(anchor));
  }

  const steer = steerToward(transform, ai.waypoint, 1.4);
  const input = neutralInput();
  input.pitch = steer.pitch;
  input.roll = steer.roll;
  input.throttle = 0.5;
  return input;
}

export function randomWaypointAround(anchor: THREE.Vector3): THREE.Vector3 {
  const angle = Math.random() * Math.PI * 2;
  const radius = randRange(Config.ai.roamMinRadius, Config.ai.roamMaxRadius);
  // Waypoints stay on the anchor's (the player's) altitude so enemies
  // loiter on the player's level instead of drifting above/below it.
  return new THREE.Vector3(
    anchor.x + Math.cos(angle) * radius,
    anchor.y,
    anchor.z + Math.sin(angle) * radius
  );
}