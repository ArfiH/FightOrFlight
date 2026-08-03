import { KeyboardInput } from "./KeyboardInput";
import { MouseInput } from "./MouseInput";
import { neutralInput, type ControlInput } from "@/aircraft/types";
import { clamp } from "@/utils/math";
import { Config } from "@/core/Config";

export type ControlScheme = "keyboard" | "mouse";

export class InputManager {
  scheme: ControlScheme = "keyboard";
  readonly keyboard: KeyboardInput;
  readonly mouse: MouseInput;

  constructor() {
    this.keyboard = new KeyboardInput();
    this.mouse = new MouseInput();
  }

  setScheme(scheme: ControlScheme): void {
    this.scheme = scheme;
  }

  /** True once per press - use for pause/menu toggles. */
  pausePressed(): boolean {
    return this.keyboard.consumePressed("Escape");
  }

  update(dt: number): ControlInput {
    const input = neutralInput();
    // Fixed cruise throttle - Shift is the only speed control (afterburner
    // boost). One less axis for a new player to learn; see Config.flight
    // if per-notch throttle control ever needs to come back.
    input.throttle = Config.flight.cruiseThrottle;
    input.afterburner = this.keyboard.isDown("ShiftLeft") || this.keyboard.isDown("ShiftRight");

    const kbPitch = this.keyboard.axis("KeyS", "KeyW") || this.keyboard.axis("ArrowDown", "ArrowUp");
    // A/D (or ←/→) STEER the jet left and right: the nose turns toward the
    // pressed key and the jet banks into the turn (see FlightModel).
    const kbSteer = this.keyboard.axis("KeyD", "KeyA") || this.keyboard.axis("ArrowLeft", "ArrowRight");

    if (this.scheme === "mouse") {
      const s = Config.input.mouseSensitivity;
      input.pitch = clamp(kbPitch - this.mouse.offsetY * s, -1, 1);
      input.roll = clamp(this.mouse.offsetX * s, -1, 1);
      input.yaw = kbSteer;
      input.firePrimary = this.mouse.leftDown || this.keyboard.isDown("Space");
      input.fireMissile = this.mouse.rightDown || this.keyboard.consumePressed("KeyM");
    } else {
      input.pitch = kbPitch;
      input.roll = 0;
      input.yaw = kbSteer;
      input.firePrimary = this.keyboard.isDown("Space");
      input.fireMissile = this.keyboard.consumePressed("KeyM");
    }

    return input;
  }
}
