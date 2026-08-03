import * as THREE from "three";

export interface RadarBlip {
  position: THREE.Vector3;
  friendly: boolean;
  locked?: boolean;
}

/**
 * Basic top-down radar: rotates the world so "up" on the radar is
 * always the player's current heading, range-clamped to `range`
 * world units. No altitude differentiation (no above/below markers) -
 * a reasonable next upgrade.
 */
export function drawRadar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  playerPos: THREE.Vector3,
  playerHeadingRad: number,
  blips: RadarBlip[],
  range: number,
  color: string,
  missilePositions: THREE.Vector3[] = []
): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.globalAlpha = 0.5;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, radius * 0.5, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 1;

  ctx.translate(cx, cy);
  ctx.rotate(-playerHeadingRad);

  // Player aircraft marker at center: filled chevron (nose up).
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, -7);
  ctx.lineTo(-4.5, 6);
  ctx.lineTo(0, 2.5);
  ctx.lineTo(4.5, 6);
  ctx.closePath();
  ctx.fill();

  for (const blip of blips) {
    const dx = blip.position.x - playerPos.x;
    const dz = blip.position.z - playerPos.z;
    const dist = Math.sqrt(dx * dx + dz * dz);
    if (dist > range) continue;
    const rx = (dx / range) * radius;
    const ry = (dz / range) * radius;

    ctx.fillStyle = blip.friendly ? "#7cffea" : blip.locked ? "#ffb020" : "#ff4d4d";
    ctx.beginPath();
    ctx.arc(rx, ry, blip.locked ? 4 : 3, 0, Math.PI * 2);
    ctx.fill();
  }

  // Incoming missiles: bright red rings, drawn after blips so they stay
  // visible on top. Blinking via a phase based on current time isn't
  // available here, so just use a hot color + larger radius.
  for (const mp of missilePositions) {
    const dx = mp.x - playerPos.x;
    const dz = mp.z - playerPos.z;
    const dist = Math.sqrt(dx * dx + dz * dz);
    if (dist > range) continue;
    const rx = (dx / range) * radius;
    const ry = (dz / range) * radius;

    ctx.strokeStyle = "#ff4d4d";
    ctx.beginPath();
    ctx.arc(rx, ry, 4.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(rx, ry, 1.5, 0, Math.PI * 2);
    ctx.fillStyle = "#ff4d4d";
    ctx.fill();
  }

  ctx.restore();
}
