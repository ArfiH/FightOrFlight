import * as THREE from "three";
import { oceanVertexShader, oceanFragmentShader } from "./shaders";

export class Ocean {
  readonly mesh: THREE.Mesh;
  private material: THREE.ShaderMaterial;
  private snapSize: number;

  constructor(size = 6000, segments = 90) {
    const geo = new THREE.PlaneGeometry(size, size, segments, segments);
    geo.rotateX(-Math.PI / 2);
    this.snapSize = size / segments; // recenter in texel-ish steps so waves don't visibly "pop"

    this.material = new THREE.ShaderMaterial({
      vertexShader: oceanVertexShader,
      fragmentShader: oceanFragmentShader,
      uniforms: {
        uTime: { value: 0 },
        uSunDir: { value: new THREE.Vector3(0.4, 0.7, 0.3).normalize() },
        uSunColor: { value: new THREE.Color(1.0, 0.95, 0.8) },
        uDeepColor: { value: new THREE.Color(0x0a3d52) },
        uShallowColor: { value: new THREE.Color(0x2fb6c4) },
      },
    });

    this.mesh = new THREE.Mesh(geo, this.material);
  }

  setSunDirection(dir: THREE.Vector3): void {
    (this.material.uniforms.uSunDir.value as THREE.Vector3).copy(dir);
  }

  /** Keep the (bounded-size) plane centered under wherever the player is. */
  followPlayer(playerPosition: THREE.Vector3): void {
    const snap = this.snapSize;
    this.mesh.position.x = Math.round(playerPosition.x / snap) * snap;
    this.mesh.position.z = Math.round(playerPosition.z / snap) * snap;
  }

  update(elapsed: number): void {
    this.material.uniforms.uTime.value = elapsed;
  }
}
