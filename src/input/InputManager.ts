import { KeyboardInput } from "./KeyboardInput";
import { MouseInput } from "./MouseInput";
import { WebcamGestureInput } from "./WebcamGestureInput";
import { neutralInput, type ControlInput } from "@/aircraft/types";
import { clamp } from "@/utils/math";
import { Config } from "@/core/Config";

export type ControlScheme = "keyboard" | "mouse" | "webcam";

export class InputManager {
  scheme: ControlScheme = "keyboard";
  readonly keyboard: KeyboardInput;
  readonly mouse: MouseInput;
  readonly webcam: WebcamGestureInput;

  constructor(video: HTMLVideoElement, webcamCanvas: HTMLCanvasElement) {
    this.keyboard = new KeyboardInput();
    this.mouse = new MouseInput();
    this.webcam = new WebcamGestureInput(video, webcamCanvas);
  }

  async setScheme(scheme: ControlScheme): Promise<void> {
    if (this.scheme === "webcam" && scheme !== "webcam") this.webcam.stop();
    this.scheme = scheme;
    if (scheme === "webcam" && !this.webcam.ready) await this.webcam.start();
  }

  /** True once per press - use for pause/menu toggles. */
  pausePressed(): boolean {
    return this.keyboard.consumePressed("Escape");
  }

  update(dt: number): ControlInput {
    if (this.scheme === "webcam") this.webcam.update(dt);

    const input = neutralInput();
    // Fixed cruise throttle - Shift is the only speed control (afterburner
    // boost). One less axis for a new player to learn; see Config.flight
    // if per-notch throttle control ever needs to come back.
    input.throttle = Config.flight.cruiseThrottle;
    input.afterburner = this.keyboard.isDown("ShiftLeft") || this.keyboard.isDown("ShiftRight");

    const kbPitch = this.keyboard.axis("KeyS", "KeyW") || this.keyboard.axis("ArrowDown", "ArrowUp");
    // A/D (or ←/→) STEER the jet left and right: the nose turns toward the
    // pressed key and the jet banks into the turn (see FlightModel).
    // A/D are inverted: A now turns right, D turns left.
    const kbSteer = this.keyboard.axis("KeyD", "KeyA") || this.keyboard.axis("ArrowLeft", "ArrowRight");

    if (this.scheme === "mouse") {
      const s = Config.input.mouseSensitivity;
      input.pitch = clamp(kbPitch - this.mouse.offsetY * s, -1, 1);
      input.roll = clamp(this.mouse.offsetX * s, -1, 1);
      input.yaw = kbSteer;
      input.firePrimary = this.mouse.leftDown || this.keyboard.isDown("Space");
      input.fireMissile = this.mouse.rightDown || this.keyboard.consumePressed("KeyM");
    } else if (this.scheme === "webcam") {
      const s = Config.input.webcamSensitivity;
      const g = this.webcam.latest;
      input.pitch = g.present ? clamp(kbPitch + g.y * s, -1, 1) : kbPitch;
      input.roll = g.present ? clamp(g.x * s, -1, 1) : 0;
      input.yaw = kbSteer;
      input.firePrimary = g.jab || this.keyboard.isDown("Space");
      input.fireMissile = g.holdSeconds > 1.1 || this.keyboard.consumePressed("KeyM");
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
