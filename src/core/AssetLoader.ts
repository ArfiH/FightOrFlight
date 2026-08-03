import * as THREE from "three";

/**
 * The scaffold uses zero external art assets - everything is
 * procedural (geometry, canvas textures, synthesized audio) so the
 * project runs with nothing to download. This is the seam where a
 * real art pass would plug in:
 *
 *   TODO: add GLTFLoader-based loadModel(url) once real aircraft
 *   models / textures exist, and route AircraftFactory through it
 *   with a procedural fallback.
 */
export class AssetLoader {
  private cache = new Map<string, THREE.Texture>();

  /** Soft radial-gradient dot, used for particles/clouds/sun glow. */
  softDiscTexture(key = "soft-disc", size = 128): THREE.Texture {
    const cached = this.cache.get(key);
    if (cached) return cached;

    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext("2d")!;
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.4, "rgba(255,255,255,0.6)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);

    const tex = new THREE.CanvasTexture(canvas);
    this.cache.set(key, tex);
    return tex;
  }
}
