import * as THREE from "three";
import { drawRadar, type RadarBlip } from "./Radar";
import { clamp, degToRad, radToDeg } from "@/utils/math";
import { Config } from "@/core/Config";

export interface TargetReadout {
  position: THREE.Vector3;
  friendly: boolean;
  isLockCandidate: boolean;
}

export interface HUDFrameData {
  speed: number;
  altitude: number;
  throttle: number;
  afterburner: boolean;
  health: number;
  maxHealth: number;
  missiles: number;
  infiniteMissiles: boolean;
  locked: boolean;
  lockProgress: number; // 0..1
  playerPosition: THREE.Vector3;
  playerQuaternion: THREE.Quaternion;
  targets: TargetReadout[];
  incomingMissiles: THREE.Vector3[];
  score: number;
  kills: number;
  killTarget: number;
  warning: string | null;
}

const HUD_COLOR = "#7cffea";
const WARN_COLOR = "#ff4d4d";

export class HUD {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private warningEl: HTMLElement;

  constructor(canvas: HTMLCanvasElement, warningEl: HTMLElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d")!;
    this.warningEl = warningEl;
    this.resize();
    window.addEventListener("resize", () => this.resize());
  }

  private resize(): void {
    this.canvas.width = window.innerWidth;
    this.canvas.height = window.innerHeight;
  }

  draw(data: HUDFrameData, camera: THREE.PerspectiveCamera): void {
    const ctx = this.ctx;
    const w = this.canvas.width;
    const h = this.canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.font = "12px monospace";
    ctx.strokeStyle = HUD_COLOR;
    ctx.fillStyle = HUD_COLOR;

    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(data.playerQuaternion);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(data.playerQuaternion);
    const heading = (radToDeg(Math.atan2(forward.x, -forward.z)) + 360) % 360;

    const fovV = degToRad(camera.fov);
    const fovH = 2 * Math.atan(Math.tan(fovV / 2) * (w / h));

    // Load factor for a coordinated turn: G = 1/cos(bank). Cheap pseudo-G
    // for a given roll - reads ~1G wings-level, ~2G at 60deg of bank.
    const bankAngle = Math.asin(clamp(-right.y, -1, 1));
    const gForce = 1 / Math.cos(bankAngle);

    this.drawCompass(heading, w / 2, 40, fovH, w);
    this.drawBoresight(data, camera, w, h);
    this.drawSpeedTape(data.speed, 70, h / 2);
    this.drawAltitudeTape(data.altitude, w - 70, h / 2);
    this.drawStatusBlock(data, gForce);
    this.drawTargets(data, camera, w, h);

    drawRadar(
      ctx,
      w - 110,
      h - 110,
      80,
      data.playerPosition,
      Math.atan2(forward.x, -forward.z),
      data.targets.map((t): RadarBlip => ({ position: t.position, friendly: t.friendly })),
      Config.hud.radarRange,
      HUD_COLOR,
      data.incomingMissiles
    );

    if (data.warning) {
      this.warningEl.textContent = data.warning;
      this.warningEl.classList.remove("hidden");
    } else {
      this.warningEl.classList.add("hidden");
    }
  }

  private drawCompass(headingDeg: number, cx: number, y: number, fovH: number, w: number): void {
    const ctx = this.ctx;
    const halfW = w / 2;
    const pxPerTan = halfW / Math.tan(fovH / 2);

    ctx.save();
    ctx.strokeStyle = HUD_COLOR;
    ctx.fillStyle = HUD_COLOR;
    ctx.font = "9px monospace";

    // Draw every 10-degree tick, tangent-corrected so each mark lands where
    // that compass heading actually projects onto the screen. 30-degree
    // marks get a longer tick plus a numeric label; cardinal points get
    // their direction letter (N/E/S/W).
    for (let d = -90; d <= 90; d += 10) {
      const heading = ((headingDeg + d) % 360 + 360) % 360;
      const x = cx + Math.tan(degToRad(d)) * pxPerTan;
      const h = Math.round(heading);
      const cardinal = h % 90 === 0;
      const major = h % 30 === 0;
      const len = cardinal ? 12 : major ? 9 : 5;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y - len);
      ctx.stroke();
      if (cardinal) {
        ctx.textAlign = "center";
        ctx.fillText(["N", "E", "S", "W"][(h / 90) % 4], x, y - 16);
      } else if (major) {
        ctx.textAlign = "center";
        ctx.fillText(String(h).padStart(3, "0"), x, y - 16);
      }
    }

    // Centered aircraft nose marker pointing up at the current heading.
    ctx.beginPath();
    ctx.moveTo(cx, y - 14);
    ctx.lineTo(cx - 6, y);
    ctx.lineTo(cx + 6, y);
    ctx.closePath();
    ctx.fill();

    // Current heading readout under the tape.
    ctx.textAlign = "center";
    ctx.font = "12px monospace";
    ctx.fillText(String(Math.round(headingDeg)).padStart(3, "0"), cx, y + 24);
    ctx.restore();
  }

  /**
   * Boresight: project the plane's nose direction onto the screen
   * (WorldToScreenPoint), so it tracks where the plane is actually pointing
   * instead of being glued to the screen center. Constructed from the
   * camera position so there's no parallax drift. Drawn as a fighter-style
   * aiming reticle: a circle with four dashed spider ticks, small tick marks
   * inside the rim, and a center dot.
   */
  private drawBoresight(data: HUDFrameData, camera: THREE.PerspectiveCamera, w: number, h: number): void {
    const ctx = this.ctx;
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(data.playerQuaternion);
    const point = camera.position.clone().addScaledVector(forward, 1000);
    const projected = point.project(camera);
    if (projected.z > 1) return; // behind the camera
    const sx = (projected.x * 0.5 + 0.5) * w;
    const sy = (-projected.y * 0.5 + 0.5) * h;
    ctx.save();
    ctx.strokeStyle = HUD_COLOR;
    ctx.fillStyle = HUD_COLOR;
    ctx.lineWidth = 1.5;

    const R = 14;
    // Outer ring.
    ctx.beginPath();
    ctx.arc(sx, sy, R, 0, Math.PI * 2);
    ctx.stroke();

    // Four spider lines radiating outward.
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      ctx.beginPath();
      ctx.moveTo(sx + Math.cos(a) * R, sy + Math.sin(a) * R);
      ctx.lineTo(sx + Math.cos(a) * (R + 8), sy + Math.sin(a) * (R + 8));
      ctx.stroke();
    }

    // Inner rim ticks at 45-degree increments.
    ctx.lineWidth = 1;
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4 + Math.PI / 8;
      const x1 = sx + Math.cos(a) * (R - 3);
      const y1 = sy + Math.sin(a) * (R - 3);
      const x2 = sx + Math.cos(a) * R;
      const y2 = sy + Math.sin(a) * R;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }

    // Center dot.
    ctx.beginPath();
    ctx.arc(sx, sy, 1.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawSpeedTape(speed: number, x: number, cy: number): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.strokeStyle = HUD_COLOR;
    ctx.beginPath();
    ctx.moveTo(x, cy - 90);
    ctx.lineTo(x, cy + 90);
    ctx.stroke();
    ctx.fillText(`${Math.round(speed)}`, x - 40, cy);
    ctx.font = "9px monospace";
    ctx.fillText("SPD", x - 40, cy + 14);
    ctx.restore();
  }

  private drawAltitudeTape(altitude: number, x: number, cy: number): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.strokeStyle = HUD_COLOR;
    ctx.beginPath();
    ctx.moveTo(x, cy - 90);
    ctx.lineTo(x, cy + 90);
    ctx.stroke();
    ctx.fillText(`${Math.round(altitude)}`, x + 12, cy);
    ctx.font = "9px monospace";
    ctx.fillText("ALT", x + 12, cy + 14);
    ctx.restore();
  }

  private drawStatusBlock(data: HUDFrameData, gForce: number): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.font = "11px monospace";
    ctx.fillStyle = HUD_COLOR;
    ctx.fillText(`THR ${Math.round(data.throttle * 100)}%${data.afterburner ? " AB" : ""}`, 20, 30);
    ctx.fillText(data.infiniteMissiles ? "MSL \u221e" : `MSL x${data.missiles}`, 20, 46);
    ctx.fillText(`KILLS ${data.kills}/${data.killTarget}`, 20, 62);
    ctx.fillText(`SCORE ${data.score}`, 20, 78);
    ctx.fillText(`G ${gForce.toFixed(1)}`, 20, 94);

    let nearestDist = Infinity;
    for (const t of data.targets) {
      if (t.friendly) continue;
      const d = t.position.distanceTo(data.playerPosition);
      if (d < nearestDist) nearestDist = d;
    }
    if (Number.isFinite(nearestDist)) {
      ctx.fillStyle = nearestDist < 500 ? WARN_COLOR : HUD_COLOR;
      ctx.fillText(`NEAREST BANDIT ${Math.round(nearestDist)}m`, 20, 110);
    } else {
      ctx.fillStyle = HUD_COLOR;
      ctx.fillText("NO BANDITS DETECTED", 20, 110);
    }

    const hpRatio = clamp(data.health / data.maxHealth, 0, 1);
    ctx.strokeStyle = HUD_COLOR;
    ctx.strokeRect(20, 122, 140, 10);
    ctx.fillStyle = hpRatio > 0.3 ? HUD_COLOR : WARN_COLOR;
    ctx.fillRect(21, 123, 138 * hpRatio, 8);
    ctx.restore();
  }

  /**
   * On-screen enemies get the usual lock-box + distance label. Any
   * enemy currently outside the view frustum instead gets an arrow
   * pinned to the nearest screen edge, pointing toward it, with a
   * distance label - this is the "find the enemy easily" feature:
   * you're never guessing which way to turn.
   */
  private drawTargets(data: HUDFrameData, camera: THREE.PerspectiveCamera, w: number, h: number): void {
    const ctx = this.ctx;
    const cx = w / 2;
    const cy = h / 2;
    const camInverse = camera.quaternion.clone().invert();
    const margin = Config.hud.offscreenIndicatorMargin;
    const halfW = w / 2 - margin;
    const halfH = h / 2 - margin;

    for (const target of data.targets) {
      if (target.friendly) continue;

      const dist = target.position.distanceTo(camera.position);
      const local = target.position.clone().sub(camera.position).applyQuaternion(camInverse);
      const inFront = local.z < 0; // camera looks down local -Z

      const projected = target.position.clone().project(camera);
      const onScreen = inFront && Math.abs(projected.x) <= 1 && Math.abs(projected.y) <= 1;

      const isLockedTarget = data.locked && target.isLockCandidate;
      const color = isLockedTarget ? WARN_COLOR : target.isLockCandidate ? "#ffb020" : HUD_COLOR;
      ctx.fillStyle = color;
      ctx.strokeStyle = color;
      ctx.font = "9px monospace";
      ctx.lineWidth = 1;

      if (onScreen) {
        const sx = (projected.x * 0.5 + 0.5) * w;
        const sy = (-projected.y * 0.5 + 0.5) * h;
        const size = 18;
        ctx.strokeRect(sx - size / 2, sy - size / 2, size, size);

        if (target.isLockCandidate && !data.locked) {
          ctx.beginPath();
          ctx.arc(sx, sy, size, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * data.lockProgress);
          ctx.stroke();
        }
        ctx.fillText(`${Math.round(dist)}m`, sx + size, sy - size);
        continue;
      }

      // Off-screen: direction in camera-local space, mirrored when
      // behind us so the arrow sweeps continuously around the edge
      // instead of jumping to the opposite side when a bandit passes
      // directly overhead/behind.
      let dirX = local.x;
      let dirY = local.y;
      if (!inFront) {
        dirX = -dirX;
        dirY = -dirY;
      }
      if (Math.abs(dirX) < 1e-4 && Math.abs(dirY) < 1e-4) dirX = 1;

      const canvasDirX = dirX;
      const canvasDirY = -dirY; // canvas y grows downward, camera-local y grows upward
      const scale = Math.min(
        halfW / Math.max(Math.abs(canvasDirX), 1e-5),
        halfH / Math.max(Math.abs(canvasDirY), 1e-5)
      );
      const ex = cx + canvasDirX * scale;
      const ey = cy + canvasDirY * scale;
      const angle = Math.atan2(canvasDirY, canvasDirX);

      ctx.save();
      ctx.translate(ex, ey);
      ctx.rotate(angle);
      ctx.beginPath();
      ctx.moveTo(10, 0);
      ctx.lineTo(-7, -7);
      ctx.lineTo(-7, 6);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      ctx.textAlign = "center";
      ctx.fillText(`${Math.round(dist)}m`, ex, ey + (canvasDirY > 0 ? 20 : -12));
      ctx.textAlign = "left";
    }
  }
}
