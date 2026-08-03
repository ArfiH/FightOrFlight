import { clamp } from "@/utils/math";

/**
 * Classic "move the mouse away from center to steer" arcade flight
 * control - no pointer lock needed, works the moment the tab has
 * focus. offsetX/offsetY are normalized to roughly -1..1.
 */
export class MouseInput {
  offsetX = 0;
  offsetY = 0;
  leftDown = false;
  rightDown = false;

  constructor(target: HTMLElement = window.document.body) {
    window.addEventListener("mousemove", (e) => {
      const cx = window.innerWidth / 2;
      const cy = window.innerHeight / 2;
      this.offsetX = clamp((e.clientX - cx) / (window.innerWidth * 0.4), -1, 1);
      this.offsetY = clamp((e.clientY - cy) / (window.innerHeight * 0.4), -1, 1);
    });
    target.addEventListener("mousedown", (e) => {
      if (e.button === 0) this.leftDown = true;
      if (e.button === 2) this.rightDown = true;
    });
    window.addEventListener("mouseup", (e) => {
      if (e.button === 0) this.leftDown = false;
      if (e.button === 2) this.rightDown = false;
    });
    target.addEventListener("contextmenu", (e) => e.preventDefault());
  }
}
