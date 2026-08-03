import type { World } from "@/ecs/World";
import type { Entity } from "@/ecs/Entity";
import { Transform, AIState, Tag, Health, Intent, WeaponsState } from "@/ecs/components";
import type { System } from "@/ecs/System";
import { patrolBehavior, randomWaypointAround } from "./behaviors/Patrol";
import { engageBehavior } from "./behaviors/Engage";
import { Config } from "@/core/Config";

/**
 * Drives every enemy-tagged aircraft: engage the player, or patrol as
 * a no-player fallback. Enemies deliberately do NOT dodge incoming
 * missiles - they keep fighting so the player's missile shots connect.
 * This is a plain if/else state machine, not a behavior tree - fine
 * at this scale, worth upgrading if AI complexity grows.
 *
 * A ground-avoidance override runs after that state machine, every
 * frame, for every enemy - none of the individual behaviors are
 * terrain-aware (engage in particular will happily steer an AI
 * straight into a mountain or the ocean chasing a player who's
 * flying low), so this is what actually keeps them alive.
 */
export class AIController implements System {
  name = "ai";
  private terrainHeightAt: (x: number, z: number) => number;

  constructor(terrainHeightAt: (x: number, z: number) => number) {
    this.terrainHeightAt = terrainHeightAt;
  }

  update(world: World, dt: number): void {
    const player = this.findPlayer(world);

    for (const e of world.query(Transform, AIState, Tag, Intent, Health)) {
      const tag = world.get(e, Tag)!;
      if (tag.faction !== "enemy") continue;

      const health = world.get(e, Health)!;
      if (!health.alive) continue;

      const transform = world.get(e, Transform)!;
      const ai = world.get(e, AIState)!;
      const intent = world.get(e, Intent)!;
      const weapons = world.get(e, WeaponsState)!;

      const playerAlive = player !== null && world.get(player, Health)!.alive;
      const playerTransform = playerAlive ? world.get(player!, Transform)! : null;
      const anchor = playerTransform ? playerTransform.position : transform.position;

      if (ai.waypoint.lengthSq() === 0) {
        ai.waypoint.copy(randomWaypointAround(anchor));
      }

      if (playerTransform) {
        // Always chase - "patrol" is now only a no-player fallback.
        // No evade: enemies don't dodge incoming missiles.
        ai.behavior = "engage";
      } else {
        ai.behavior = "patrol";
      }

      switch (ai.behavior) {
        case "engage": {
          const { input, inFiringCone } = engageBehavior(transform, playerTransform!, ai.slot);
          input.firePrimary = inFiringCone && ai.fireCooldown <= 0;
          if (input.firePrimary) ai.fireCooldown = 0.5;
          ai.fireCooldown = Math.max(0, ai.fireCooldown - dt);

          ai.missileTimer = Math.max(0, ai.missileTimer - dt);
          if (weapons.locked && weapons.missiles > 0 && ai.missileTimer <= 0) {
            input.fireMissile = true;
            ai.missileTimer = Config.ai.missileFireCooldown + Math.random() * 2;
          }

          intent.input = input;
          break;
        }
        case "patrol":
        default: {
          // Roams around the player (or around itself if the player
          // isn't around to orbit) rather than wandering off alone.
          intent.input = patrolBehavior(transform, ai, anchor);
          break;
        }
      }

      // Ground avoidance overrides whatever the behavior above chose -
      // none of patrol/engage/evade know about terrain, so this is
      // the only thing stopping an aggressive pursuit dive from
      // ending in a crash. Climb hard, wings level, max thrust, and
      // don't let any steer yaw sneak the nose back down mid-recovery.
      const groundY = Math.max(this.terrainHeightAt(transform.position.x, transform.position.z), Config.world.seaLevel);
      const altitudeAGL = transform.position.y - groundY;
      if (altitudeAGL < Config.ai.groundAvoidAltitude) {
        intent.input.pitch = 1;
        intent.input.roll = 0;
        intent.input.yaw = 0;
        intent.input.throttle = 1;
        intent.input.afterburner = true;
      }

      // Reset lock progress the moment we're not actively engaging so
      // AI doesn't sit on a stale lock while patrolling.
      if (ai.behavior !== "engage") {
        weapons.lockProgress = 0;
        weapons.locked = false;
      }
    }
  }

  private findPlayer(world: World): Entity | null {
    for (const e of world.query(Tag)) {
      if (world.get(e, Tag)!.faction === "player") return e;
    }
    return null;
  }
}