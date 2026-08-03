/**
 * Minimal generic object pool. Avoids GC churn for high-frequency
 * short-lived objects (bullets, particles, tracers).
 */
export class Pool<T> {
  private free: T[] = [];
  private factory: () => T;
  private reset: (item: T) => void;

  constructor(factory: () => T, reset: (item: T) => void, preallocate = 0) {
    this.factory = factory;
    this.reset = reset;
    for (let i = 0; i < preallocate; i++) this.free.push(factory());
  }

  acquire(): T {
    const item = this.free.pop();
    if (item) {
      this.reset(item);
      return item;
    }
    return this.factory();
  }

  release(item: T): void {
    this.free.push(item);
  }

  get size(): number {
    return this.free.length;
  }
}
