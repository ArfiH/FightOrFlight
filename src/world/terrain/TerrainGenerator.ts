import * as THREE from "three";
import { fbm, noise2D, ridgedFbm } from "./noise";

/**
 * Single source of truth for terrain elevation - a pure function of
 * world (x, z), not tied to any generated mesh/chunk. Used both to
 * build chunk meshes (TerrainStreamer) and, every frame, for
 * ground-collision (FlightSystem) - including in chunks that
 * haven't been streamed in yet, since it never touches the mesh.
 *
 * Layered shape model:
 *  - low-frequency fBm gives rolling lowlands,
 *  - a slow "mountain mask" picks where ranges form,
 *  - ridged noise carves sharp peaks/valleys only where the mask allows.
 */
export function terrainHeightAt(x: number, z: number): number {
  // Rolling hills / plains floor (~ -40..150).
  const hills = fbm(x * 0.0016, z * 0.0016, 4);

  // Where do mountain ranges sit? A slow mask in [0,1].
  const rangeMask = noise2D(x * 0.0006, z * 0.0006);
  const ranges = smoothstep(0.45, 0.75, rangeMask);

  // Ridged peaks, only contributing where the mask is high.
  const ridges = ridgedFbm(x * 0.0011, z * 0.0011, 4);

  let e = -40 + hills * 190 + ridges * 520 * ranges;
  return e;
}

// ---------------------------------------------------------------------------
// Biome coloring
// ---------------------------------------------------------------------------

interface RGB {
  r: number;
  g: number;
  b: number;
}

const SAND: RGB = { r: 0.72, g: 0.66, b: 0.46 };
const GRASS: RGB = { r: 0.14, g: 0.36, b: 0.12 };
const ROCK: RGB = { r: 0.32, g: 0.3, b: 0.23 };
const SNOW: RGB = { r: 0.95, g: 0.96, b: 0.99 };
const GRASS_DRY: RGB = { r: 0.42, g: 0.5, b: 0.18 };

function lerpC(a: RGB, b: RGB, t: number): RGB {
  return {
    r: a.r + (b.r - a.r) * t,
    g: a.g + (b.g - a.g) * t,
    b: a.b + (b.b - a.b) * t,
  };
}

/** Hermite smoothstep in [0, 1]. */
function smoothstep(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/**
 * Elevation-colored terrain with smooth lakeside/snowline blends rather
 * than hard bands, slope-aware so steep faces read as bare rock instead of
 * grass, a moisture tint for variety, plus a faint per-vertex noise tint so
 * large surfaces don't read as one flat poster color.
 *
 * `slope` is the terrain normal's Y component (1 = flat, ~0 = cliff).
 */
function colorForHeight(y: number, variation: number, slope: number): [number, number, number] {
  // Altitudes follow terrainHeightAt's output range (~-40..470).
  let c = lerpC(SAND, GRASS, smoothstep(4, 50, y)); // shoreline -> lowland
  c = lerpC(c, ROCK, smoothstep(130, 300, y)); // grass -> rock slopes
  c = lerpC(c, SNOW, smoothstep(360, 520, y)); // rock -> snow caps

  // Steep faces expose rock even at low altitude.
  if (slope < 0.9) {
    c = lerpC(c, ROCK, (1 - slope) * 2.2);
  }

  // Lowland moisture tint: wetter = richer green, drier = dusty olive.
  const moisture = noise2D(y * 0.01, variation * 20);
  const dry = smoothstep(0.35, 0.6, moisture);
  c = lerpC(c, GRASS_DRY, dry * (1 - smoothstep(80, 250, y)));

  const v = (variation - 0.5) * 0.14;
  const r = Math.min(1, Math.max(0, c.r + v));
  const g = Math.min(1, Math.max(0, c.g + v));
  const b = Math.min(1, Math.max(0, c.b + v * 0.7));
  return [r, g, b];
}

// ---------------------------------------------------------------------------
// Chunk mesh
// ---------------------------------------------------------------------------

/**
 * Smooth surface normal from finite differences of the elevation
 * function, so chunks are lit naturally (no faceted flat shading) and
 * neighbour chunks blend seamlessly (same analytic height source).
 */
function heightNormal(
  x: number,
  z: number,
  eps: number,
  out: THREE.Vector3
): THREE.Vector3 {
  const dx = terrainHeightAt(x + eps, z) - terrainHeightAt(x - eps, z);
  const dz = terrainHeightAt(x, z + eps) - terrainHeightAt(x, z - eps);
  // Normal of z = f(x,y): (-df/dx, 1, -df/dy) normalized; df/dx = dx/(2e).
  out.set(-dx, 2 * eps, -dz);
  return out.normalize();
}

/**
 * Builds one terrain chunk: a `segments` x `segments` grid covering
 * world space [chunkX*chunkSize, (chunkX+1)*chunkSize) x [chunkZ*chunkSize, ...).
 * Adjacent chunks share exact edge vertex positions for free (same
 * world coordinates fed through the same pure height function), so
 * there are no seams between them.
 */
export function buildTerrainChunkMesh(
  chunkX: number,
  chunkZ: number,
  chunkSize: number,
  segments: number,
  sharedMaterial: THREE.Material
): THREE.Mesh {
  const originX = chunkX * chunkSize;
  const originZ = chunkZ * chunkSize;
  const eps = chunkSize / segments;
  const n = segments + 1;

  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const normalScratch = new THREE.Vector3();

  for (let iz = 0; iz < n; iz++) {
    for (let ix = 0; ix < n; ix++) {
      const x = originX + (ix / segments) * chunkSize;
      const z = originZ + (iz / segments) * chunkSize;
      const y = terrainHeightAt(x, z);
      // Store positions relative to the chunk origin - keeps vertex
      // precision high far from world origin and lets the mesh just
      // be placed at (originX, 0, originZ).
      positions.push(x - originX, y, z - originZ);
      heightNormal(x, z, eps, normalScratch);
      normals.push(normalScratch.x, normalScratch.y, normalScratch.z);
      colors.push(...colorForHeight(y, noise2D(x * 0.06, z * 0.06), normalScratch.y));
    }
  }

  for (let iz = 0; iz < segments; iz++) {
    for (let ix = 0; ix < segments; ix++) {
      const a = iz * n + ix;
      const b = a + 1;
      const c = a + n;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setIndex(indices);
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));

  const mesh = new THREE.Mesh(geo, sharedMaterial);
  mesh.position.set(originX, 0, originZ);
  mesh.receiveShadow = false;
  mesh.matrixAutoUpdate = false;
  mesh.updateMatrix();
  return mesh;
}