import * as THREE from "three";
import { randRange } from "@/utils/math";
import type { AssetLoader } from "@/core/AssetLoader";

/**
 * Cumulus cloud clusters made from soft alpha-blended sprites, slowly
 * drifting on the wind. Each cluster gets a large dim "base" sprite plus
 * brighter puffs on top, which reads as a lit-from-above cumulus stack for
 * a tiny extra draw cost. Clusters that drift (or get left behind as the
 * player flies on) beyond `recycleRadius` are repositioned to a fresh spot
 * near the player instead of accumulating off in the distance doing
 * nothing - bounded count, no cleanup needed since nothing is ever created
 * or destroyed after the initial `count` clusters.
 *
 * TODO(agentic build-out): replace with volumetric impostor clouds
 * or a proper cloud shader (raymarched or layered noise) for a much
 * bigger visual upgrade - this version is intentionally cheap.
 */
export class Clouds {
  readonly group = new THREE.Group();
  private windSpeed = new THREE.Vector3(4, 0, 1.5);
  private spread: number;
  private recycleRadius: number;

  constructor(assets: AssetLoader, count = 14, spread = 3000) {
    this.spread = spread;
    this.recycleRadius = spread * 1.6;

    const texture = assets.softDiscTexture();
    const puffMat = new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    const baseMat = new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      opacity: 0.3,
      depthWrite: false,
    });

    for (let i = 0; i < count; i++) {
      const cluster = new THREE.Group();

      // Lit "underbelly" shadow under the whole cluster.
      const base = new THREE.Sprite(baseMat);
      base.scale.set(randRange(420, 620), randRange(140, 220), 1);
      base.position.set(0, -randRange(20, 50), 0);
      cluster.add(base);

      const puffs = 5 + Math.floor(Math.random() * 4);
      for (let p = 0; p < puffs; p++) {
        const sprite = new THREE.Sprite(puffMat);
        const scale = randRange(120, 260);
        sprite.scale.set(scale, scale * 0.6, 1);
        sprite.position.set(randRange(-140, 140), randRange(0, 60), randRange(-140, 140));
        cluster.add(sprite);
      }
      cluster.position.set(randRange(-spread, spread), randRange(320, 900), randRange(-spread, spread));
      this.group.add(cluster);
    }
  }

  update(dt: number, playerPosition?: THREE.Vector3): void {
    for (const cluster of this.group.children) {
      cluster.position.addScaledVector(this.windSpeed, dt);

      if (playerPosition) {
        const dx = cluster.position.x - playerPosition.x;
        const dz = cluster.position.z - playerPosition.z;
        if (dx * dx + dz * dz > this.recycleRadius * this.recycleRadius) {
          cluster.position.set(
            playerPosition.x + randRange(-this.spread, this.spread),
            randRange(320, 900),
            playerPosition.z + randRange(-this.spread, this.spread)
          );
        }
      }
    }
  }
}