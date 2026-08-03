import * as THREE from "three";
import { Transform, FlightState } from "@/ecs/components";
import type { ControlInput } from "./types";
import { Config } from "@/core/Config";
import { clamp, damp } from "@/utils/math";

const FORWARD = new THREE.Vector3(0, 0, -1);
const RIGHT = new THREE.Vector3(1, 0, 0);
const UP = new THREE.Vector3(0, 1, 0);

const scratchQuat = new THREE.Quaternion();
const scratchEuler = new THREE.Euler();
const scratchVec = new THREE.Vector3();

/**
 * Arcade flight model:
 *  - forward speed is a scalar the plane always moves along, no true
 *    6DOF velocity/lift simulation
 *  - pitch/roll are integrated as local-space incremental quaternion
 *    rotations (avoids gimbal lock, keeps banking feel)
 *  - steering yaw is applied around the WORLD up axis instead of the
 *    jet's local Y: once the jet banks, a local-axis yaw would swing
 *    the nose up/down (making A/D climb or dive), so yawing about
 *    world-up keeps left/right steering purely horizontal
 *  - banking automatically contributes yaw ("coordinated turn"),
 *    which is what makes arcade dogfighting feel good with just
 *    stick input and no rudder discipline
 *  - falling below stallSpeed bleeds altitude instead of a full
 *    stall/spin model
 *
 * This function is intentionally pure-ish (mutates the passed
 * transform/state in place) so it can run identically for the
 * player and every AI aircraft.
 */
export function stepFlight(
  transform: Transform,
  flight: FlightState,
  input: ControlInput,
  dt: number
): void {
  const f = Config.flight;

  flight.pitchRate = damp(flight.pitchRate, input.pitch * f.pitchRateMax, f.controlDamping, dt);

  scratchVec.copy(RIGHT).applyQuaternion(transform.quaternion);
  const bankFactor = -scratchVec.y; // ~ -1..1, how banked we are
  const bankAngle = Math.asin(clamp(bankFactor, -1, 1)); // radians

  // Self-level: the less roll input the pilot is giving, the harder
  // the plane pulls itself back toward wings-level. This is what
  // keeps a light tap on the stick from feeling like an uncontrolled
  // spin - full roll input still overrides it completely.
  const levelAssist = -bankAngle * f.autoLevelRoll * (1 - Math.min(1, Math.abs(input.roll)));
  // A/D steering banks the jet INTO the turn (tilt + heading change), so
  // left/right reads as a real banked turn instead of a flat nose skid.
  // The jet self-levels the moment the key is released. Negated because
  // positive yaw = left turn while positive roll = roll right.
  const steerBank = -clamp(input.yaw, -1, 1) * f.steerBank;
  flight.rollRate = damp(
    flight.rollRate,
    input.roll * f.rollRateMax + steerBank * f.rollRateMax + levelAssist,
    f.controlDamping,
    dt
  );

  const autoYaw = bankFactor * f.bankTurnCoupling;
  flight.yawRate = damp(flight.yawRate, input.yaw * f.yawRateMax + autoYaw, f.controlDamping, dt);

  // Local rotations: pitch about local X, roll about local Z. Yaw is NOT
  // part of this local step - around a banked local Y it would tip the
  // nose vertically and make A/D climb or dive.
  scratchEuler.set(flight.pitchRate * dt, 0, -flight.rollRate * dt, "XYZ");
  scratchQuat.setFromEuler(scratchEuler);
  transform.quaternion.multiply(scratchQuat).normalize();

  // Steering yaw rotates around the WORLD up axis, so left/right is a
  // pure horizontal heading change regardless of bank: holding A/D turns
  // the jet left/right (still banking into the turn) without gaining or
  // losing altitude from steering alone.
  scratchQuat.setFromAxisAngle(UP, flight.yawRate * dt);
  transform.quaternion.premultiply(scratchQuat).normalize();

  flight.afterburner = input.afterburner;
  const boost = input.afterburner ? f.afterburnerBonus : 0;
  const targetSpeed = f.minSpeed + input.throttle * (f.maxSpeed - f.minSpeed) + boost;
  flight.speed = damp(flight.speed, clamp(targetSpeed, f.minSpeed, f.maxSpeed + f.afterburnerBonus), f.speedLerpRate, dt);
  flight.throttle = input.throttle;

  scratchVec.copy(FORWARD).applyQuaternion(transform.quaternion);
  transform.position.addScaledVector(scratchVec, flight.speed * dt);

  if (flight.speed < f.stallSpeed) {
    transform.position.y -= (f.stallSpeed - flight.speed) * f.gravityBleed * dt;
  }
}

/** Ground/water clamp. Returns true if the aircraft has hit terrain. */
export function checkGroundCollision(
  transform: Transform,
  terrainHeightAt: (x: number, z: number) => number
): boolean {
  const groundY = Math.max(
    terrainHeightAt(transform.position.x, transform.position.z),
    Config.world.seaLevel
  );
  return transform.position.y < groundY + Config.flight.groundClearance;
}

export function forwardVector(quaternion: THREE.Quaternion, out = new THREE.Vector3()): THREE.Vector3 {
  return out.copy(FORWARD).applyQuaternion(quaternion);
}
