import * as THREE from "three";
import type { ParticleSystem } from "./ParticleSystem";

const white = new THREE.Color(0xf2f4f8);
const smoke = new THREE.Color(0x8a8f96);
const orange = new THREE.Color(0xffa040);
const flame = new THREE.Color(0x7ec8ff);

/**
 * Emit the jet's engine trail. Called every frame from the aircraft's tail
 * attach point. `speed01` (0..1) scales how much vapor is shed, so the
 * stream thins out at low speed and billows into a proper contrail when the
 * jet is hauling ass (which also reads as "I am going fast" in chase cam).
 */
export function emitEngineTrail(
  particles: ParticleSystem,
  worldPosition: THREE.Vector3,
  afterburner: boolean,
  speed01 = 0.5
): void {
  const boost = afterburner ? 1 : 0;
  const intensity = 0.4 + speed01 * 0.6 + boost * 0.8;

  // Soft plume right at the nozzle - visible even at a glance.
  particles.emit(worldPosition, Math.round((afterburner ? 3 : 2) * intensity), {
    speed: [0.1, 0.8],
    life: [0.35, 0.7],
    size: [1.6, 2.6],
    color: afterburner ? orange : flame,
    spread: 0.25,
  });

  // Vapor/contrail layer: slower, bigger, lingers to form the streamed
  // trail behind the jet.
  particles.emit(worldPosition, Math.round((afterburner ? 4 : 3) * intensity), {
    speed: [0.05, 0.5],
    life: [0.8, 1.6],
    size: [2.2, 4.0],
    color: smoke,
    spread: 0.45,
  });

  // Afterburner adds a bright hot core on top.
  if (afterburner) {
    particles.emit(worldPosition, 2, {
      speed: [0.3, 1.2],
      life: [0.2, 0.4],
      size: [1.2, 2.0],
      color: white,
      spread: 0.15,
    });
  }
}
