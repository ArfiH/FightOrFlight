export type FrameCallback = (dt: number, elapsed: number) => void;

/**
 * Wraps requestAnimationFrame, clamps large dt spikes (tab switches,
 * breakpoints) so physics doesn't explode, and exposes total elapsed time.
 */
export class Clock {
  private callback: FrameCallback;
  private lastTime = 0;
  private elapsed = 0;
  private rafId = 0;
  private running = false;
  readonly maxDt = 1 / 20; // never simulate a step slower than 20fps-equivalent

  constructor(callback: FrameCallback) {
    this.callback = callback;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.lastTime = performance.now();
    const tick = (now: number) => {
      if (!this.running) return;
      const rawDt = (now - this.lastTime) / 1000;
      this.lastTime = now;
      const dt = Math.min(rawDt, this.maxDt);
      this.elapsed += dt;
      this.callback(dt, this.elapsed);
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.rafId);
  }
}
