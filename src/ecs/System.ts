import type { World } from "./World";

export interface System {
  name: string;
  update(world: World, dt: number, elapsed: number): void;
}
