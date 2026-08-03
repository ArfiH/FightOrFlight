import { Transform, FlightState, Intent, RenderMesh, Health, Tag } from "@/ecs/components";
import { stepFlight, checkGroundCollision } from "./FlightModel";
import { Config } from "@/core/Config";
import type { System } from "@/ecs/System";
import type { World } from "@/ecs/World";

export type CollisionCallback = (entity: number, faction: "player" | "enemy") => void;

export class FlightSystem implements System {
  name = "flight";
  private terrainHeightAt: (x: number, z: number) => number;
  private onGroundCollision: CollisionCallback;

  constructor(terrainHeightAt: (x: number, z: number) => number, onGroundCollision: CollisionCallback) {
    this.terrainHeightAt = terrainHeightAt;
    this.onGroundCollision = onGroundCollision;
  }

  update(world: World, dt: number): void {
    for (const e of world.query(Transform, FlightState, Intent)) {
      const health = world.get(e, Health);
      if (health && !health.alive) continue;

      const transform = world.get(e, Transform)!;
      const flight = world.get(e, FlightState)!;
      const intent = world.get(e, Intent)!;

      stepFlight(transform, flight, intent.input, dt);

      // Hard floor for enemies: even a full-rate pull-up has recovery lag
      // (the AI override climbs, but at max afterburner speed the pitch rate
      // can't rotate the nose up before a fast dive reaches terrain). Clamp
      // enemy altitude so they physically cannot touch the ground.
      const tag = world.get(e, Tag);
      if (tag?.faction === "enemy") {
        const groundY = Math.max(
          this.terrainHeightAt(transform.position.x, transform.position.z),
          Config.world.seaLevel
        );
        const floorY = groundY + Config.flight.groundClearance + 8;
        if (transform.position.y < floorY) transform.position.y = floorY;
      }

      if (checkGroundCollision(transform, this.terrainHeightAt)) {
        this.onGroundCollision(e, tag?.faction ?? "enemy");
      }

      const mesh = world.get(e, RenderMesh);
      if (mesh) {
        mesh.object.position.copy(transform.position);
        mesh.object.quaternion.copy(transform.quaternion);
      }
    }
  }
}
