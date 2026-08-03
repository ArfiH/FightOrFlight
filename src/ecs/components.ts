import * as THREE from "three";
import { neutralInput, type ControlInput } from "@/aircraft/types";

/** World-space position + orientation. Forward is local -Z, up is local +Y. */
export class Transform {
  position = new THREE.Vector3();
  quaternion = new THREE.Quaternion();
}

/** Scalar forward speed + arcade flight control state. See aircraft/FlightModel.ts. */
export class FlightState {
  speed = 140;
  throttle = 0.7;
  afterburner = false;
  rollRate = 0;
  pitchRate = 0;
  yawRate = 0;
}

export class Health {
  current: number;
  max: number;
  constructor(max: number) {
    this.max = max;
    this.current = max;
  }
  get alive(): boolean {
    return this.current > 0;
  }
}

/** Attaches a THREE.Object3D that Transform gets written into every frame. */
export class RenderMesh {
  object: THREE.Object3D;
  constructor(object: THREE.Object3D) {
    this.object = object;
  }
}

export type Faction = "player" | "enemy";

export class Tag {
  faction: Faction;
  constructor(faction: Faction) {
    this.faction = faction;
  }
}

export class WeaponsState {
  gunCooldown = 0;
  missiles: number;
  missileCooldown = 0;
  lockTarget: number | null = null;
  lockProgress = 0;
  locked = false;
  constructor(missiles: number) {
    this.missiles = missiles;
  }
}

export type AIBehaviorName = "patrol" | "engage" | "evade";

/** Latest desired stick input for this entity, from a human or an AI. */
export class Intent {
  input: ControlInput = neutralInput();
}

export class AIState {
  behavior: AIBehaviorName = "patrol";
  waypoint = new THREE.Vector3();
  targetEntity: number | null = null;
  fireCooldown = 0;
  missileTimer = 0;
  evadeDir: 1 | -1 = 1;
  /** 0..1 per-enemy slot: offsets its pursuit point laterally so enemies
   *  spread out across the player's front instead of stacking on top of
   *  each other. */
  slot = Math.random();
}
