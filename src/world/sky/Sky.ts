import * as THREE from "three";
import { skyVertexShader, skyFragmentShader } from "./shaders";
import { Config } from "@/core/Config";

export class Sky {
  readonly mesh: THREE.Mesh;
  readonly sunDirection: THREE.Vector3;
  private material: THREE.ShaderMaterial;

  constructor(radius: number = Config.world.skyRadius) {
    this.sunDirection = new THREE.Vector3(0.4, 0.7, 0.3).normalize();

    const geo = new THREE.SphereGeometry(radius, 32, 18);
    this.material = new THREE.ShaderMaterial({
      vertexShader: skyVertexShader,
      fragmentShader: skyFragmentShader,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uTopColor: { value: new THREE.Color(0x1f63c0) },
        uHorizonColor: { value: new THREE.Color(0xb6d3e8) },
        uGroundColor: { value: new THREE.Color(0xe8eaed) },
        uSunDir: { value: this.sunDirection },
        uSunColor: { value: new THREE.Color(0xffd9a0) },
        uSunGlowPow: { value: 4.0 },
        uSunSizePow: { value: 420.0 },
      },
    });

    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.renderOrder = -1000;
    this.mesh.frustumCulled = false;
  }

  /** Keep the (huge) dome centered on the camera so it never "ends". */
  followCamera(cameraPosition: THREE.Vector3): void {
    this.mesh.position.copy(cameraPosition);
  }
}