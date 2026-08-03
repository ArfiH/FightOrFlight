import type { Entity } from "./Entity";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Ctor<T> = new (...args: any[]) => T;

/**
 * Minimal ECS store: components are grouped by class (constructor),
 * one Map<Entity, instance> per component type. This is intentionally
 * simple (no archetypes/bitsets) - fine for the entity counts a
 * single-player arcade dogfight needs (player + a handful of AI +
 * a few dozen projectiles/particles). If profiling ever shows this
 * is a bottleneck, swap in a sparse-set or archetype layout without
 * changing the System call sites.
 */
export class World {
  private nextId = 1;
  private alive = new Set<Entity>();
  private stores = new Map<Function, Map<Entity, unknown>>();

  createEntity(): Entity {
    const e = this.nextId++;
    this.alive.add(e);
    return e;
  }

  destroyEntity(e: Entity): void {
    this.alive.delete(e);
    for (const store of this.stores.values()) store.delete(e);
  }

  isAlive(e: Entity): boolean {
    return this.alive.has(e);
  }

  add<T extends object>(e: Entity, component: T): T {
    const ctor = component.constructor;
    let store = this.stores.get(ctor);
    if (!store) {
      store = new Map();
      this.stores.set(ctor, store);
    }
    store.set(e, component);
    return component;
  }

  get<T>(e: Entity, ctor: Ctor<T>): T | undefined {
    return this.stores.get(ctor)?.get(e) as T | undefined;
  }

  has<T>(e: Entity, ctor: Ctor<T>): boolean {
    return this.stores.get(ctor)?.has(e) ?? false;
  }

  remove<T>(e: Entity, ctor: Ctor<T>): void {
    this.stores.get(ctor)?.delete(e);
  }

  /** Entities that have every listed component type. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  query(...ctors: Ctor<any>[]): Entity[] {
    if (ctors.length === 0) return [...this.alive];
    const stores = ctors.map((c) => this.stores.get(c));
    if (stores.some((s) => !s)) return [];
    const [first, ...rest] = stores as Map<Entity, unknown>[];
    const result: Entity[] = [];
    for (const e of first.keys()) {
      if (!this.alive.has(e)) continue;
      if (rest.every((s) => s.has(e))) result.push(e);
    }
    return result;
  }

  all(): Entity[] {
    return [...this.alive];
  }
}
