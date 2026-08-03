import * as THREE from "three";
import type { ParticleSystem } from "./ParticleSystem";

const fire = new THREE.Color(0xff7a1a);
const smoke = new THREE.Color(0x555555);

export function emitExplosion(particles: ParticleSystem, position: THREE.Vector3, big = false): void {
  particles.emit(position, big ? 60 : 20, {
    speed: [4, big ? 22 : 12],
    life: [0.5, big ? 1.6 : 0.9],
    size: [1.5, big ? 5 : 2.5],
    color: fire,
    spread: 2,
  });
  particles.emit(position, big ? 30 : 10, {
    speed: [1, 5],
    life: [1, 2.2],
    size: [2, big ? 6 : 3],
    color: smoke,
    spread: 2,
  });
}

export function emitHitSpark(particles: ParticleSystem, position: THREE.Vector3): void {
  particles.emit(position, 6, {
    speed: [3, 9],
    life: [0.15, 0.3],
    size: [0.6, 1.2],
    color: fire,
    spread: 2,
  });
}
