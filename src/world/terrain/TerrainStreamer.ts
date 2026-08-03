import * as THREE from "three";
import { buildTerrainChunkMesh, terrainHeightAt } from "./TerrainGenerator";

interface ChunkCoord {
  cx: number;
  cz: number;
}

/**
 * Keeps a disc of terrain chunks loaded around the player and tears
 * down everything else, so memory/GPU buffers stay bounded no matter
 * how far or how long the player flies (rather than pre-building a
 * single huge fixed-size mesh up front).
 *
 * - Chunk lifecycle is keyed by "cx,cz" (chunk grid coordinates).
 * - New chunks needed are queued and built a few per frame
 *   (`maxChunksPerFrame`) instead of all at once, so crossing a
 *   chunk boundary at speed never causes a frame hitch.
 * - Chunks are evicted once they're outside `radiusChunks + evictMargin`,
 *   a small hysteresis buffer so a player sitting near a boundary
 *   doesn't thrash the same chunk in and out every frame.
 * - Height sampling (terrainHeightAt) is a pure function, so
 *   ground-collision works correctly everywhere, including chunks
 *   that haven't streamed in yet (e.g. just ahead of the player).
 */
export class TerrainStreamer {
  private scene: THREE.Scene;
  private chunkSize: number;
  private segments: number;
  private radiusChunks: number;
  private evictMargin: number;
  private maxChunksPerFrame: number;

  private chunks = new Map<string, THREE.Mesh>();
  private pendingQueue: ChunkCoord[] = [];
  private lastPlayerChunk: ChunkCoord = { cx: NaN, cz: NaN };
  private material: THREE.MeshStandardMaterial;

  constructor(
    scene: THREE.Scene,
    opts: {
      chunkSize?: number;
      segments?: number;
      radiusChunks?: number;
      evictMargin?: number;
      maxChunksPerFrame?: number;
    } = {}
  ) {
    this.scene = scene;
    this.chunkSize = opts.chunkSize ?? 400;
    this.segments = opts.segments ?? 14;
    this.radiusChunks = opts.radiusChunks ?? 6;
    this.evictMargin = opts.evictMargin ?? 2;
    this.maxChunksPerFrame = opts.maxChunksPerFrame ?? 2;

    // One material shared by every chunk (vertex colors carry the
    // per-vertex terrain shading) - avoids allocating a material per
    // chunk for something that would otherwise be identical anyway.
    this.material = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 1,
      metalness: 0,
    });
  }

  heightAt(x: number, z: number): number {
    return terrainHeightAt(x, z);
  }

  get loadedChunkCount(): number {
    return this.chunks.size;
  }

  /** Call once per frame with the player's current world position. */
  update(playerPosition: THREE.Vector3): void {
    const cx = Math.floor(playerPosition.x / this.chunkSize);
    const cz = Math.floor(playerPosition.z / this.chunkSize);

    if (cx !== this.lastPlayerChunk.cx || cz !== this.lastPlayerChunk.cz) {
      this.lastPlayerChunk = { cx, cz };
      this.rebuildQueue(cx, cz);
      this.evictFarChunks(cx, cz);
    }

    this.processQueue();
  }

  private rebuildQueue(cx: number, cz: number): void {
    const needed: ChunkCoord[] = [];
    const r = this.radiusChunks;
    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        if (dx * dx + dz * dz > r * r) continue; // circular, not square, footprint
        const key = chunkKey(cx + dx, cz + dz);
        if (!this.chunks.has(key)) needed.push({ cx: cx + dx, cz: cz + dz });
      }
    }
    // Nearest chunks first so pop-in happens closest-to-farthest.
    needed.sort((a, b) => distSq(a, cx, cz) - distSq(b, cx, cz));
    this.pendingQueue = needed;
  }

  private processQueue(): void {
    let built = 0;
    while (this.pendingQueue.length > 0 && built < this.maxChunksPerFrame) {
      const coord = this.pendingQueue.shift()!;
      const key = chunkKey(coord.cx, coord.cz);
      if (this.chunks.has(key)) continue; // could have been built another way already
      const mesh = buildTerrainChunkMesh(coord.cx, coord.cz, this.chunkSize, this.segments, this.material);
      this.chunks.set(key, mesh);
      this.scene.add(mesh);
      built++;
    }
  }

  private evictFarChunks(cx: number, cz: number): void {
    const evictRadius = this.radiusChunks + this.evictMargin;
    const evictRadiusSq = evictRadius * evictRadius;
    for (const [key, mesh] of this.chunks) {
      const [kx, kz] = key.split(",").map(Number);
      if (distSq({ cx: kx, cz: kz }, cx, cz) > evictRadiusSq) {
        this.scene.remove(mesh);
        mesh.geometry.dispose();
        this.chunks.delete(key);
      }
    }
  }

  /** Full teardown - used when resetting/restarting a mission. */
  dispose(): void {
    for (const mesh of this.chunks.values()) {
      this.scene.remove(mesh);
      mesh.geometry.dispose();
    }
    this.chunks.clear();
    this.pendingQueue = [];
    this.lastPlayerChunk = { cx: NaN, cz: NaN };
  }
}

function chunkKey(cx: number, cz: number): string {
  return `${cx},${cz}`;
}

function distSq(a: ChunkCoord, cx: number, cz: number): number {
  const dx = a.cx - cx;
  const dz = a.cz - cz;
  return dx * dx + dz * dz;
}
