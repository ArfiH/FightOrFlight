function hash(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

/** Bilinear-interpolated value noise in [0, 1]. */
export function noise2D(x: number, y: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);

  const a = hash(xi, yi);
  const b = hash(xi + 1, yi);
  const c = hash(xi, yi + 1);
  const d = hash(xi + 1, yi + 1);

  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}

/** Fractal Brownian motion: layered noise2D octaves, normalized to [0, 1]. */
export function fbm(x: number, y: number, octaves = 5): number {
  let total = 0;
  let amp = 0.5;
  let freq = 1;
  let max = 0;
  for (let i = 0; i < octaves; i++) {
    total += noise2D(x * freq, y * freq) * amp;
    max += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return total / max;
}

/**
 * Ridged fractal noise: reflects each octave (1 - |2n - 1|) and squares it,
 * producing sharp crests and V-shaped valleys instead of smooth rolling
 * hills. Used to carve distinct mountain ranges into the terrain.
 */
export function ridgedFbm(x: number, y: number, octaves = 4): number {
  let total = 0;
  let amp = 0.5;
  let freq = 1;
  let max = 0;
  for (let i = 0; i < octaves; i++) {
    const n = noise2D(x * freq, y * freq);
    const ridge = 1 - Math.abs(n * 2 - 1);
    total += ridge * ridge * amp;
    max += amp;
    amp *= 0.5;
    freq *= 2.1;
  }
  return total / max;
}
