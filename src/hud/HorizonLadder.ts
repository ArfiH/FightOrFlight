import { degToRad, radToDeg } from "@/utils/math";

/**
 * Draws a pitch ladder whose rungs line up with true world angles, using the
 * tangent-corrected projection from vazgriz part 2:
 *
 *   screenOffset = (tan(angle) / tan(fov/2)) * screenSize/2
 *
 * The camera's vertical FOV bounds how much of the ladder is visible. The
 * whole ladder is rotated by -roll so the horizon line stays level with the
 * real horizon while the plane banks. The boresight (where the nose points)
 * is drawn separately in HUD.draw() as a projected screen-space marker.
 */
export function drawHorizonLadder(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  pitch: number, // radians, positive = nose up
  roll: number, // radians, positive = roll right
  fovV: number, // vertical FOV in radians
  screenH: number,
  color: string
): void {
  const halfH = screenH / 2;
  const pxPerTan = halfH / Math.tan(fovV / 2);

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-roll);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 1.5;
  ctx.font = "10px monospace";

  const rungs = [-30, -20, -10, 0, 10, 20, 30];
  for (const deg of rungs) {
    const relPitch = degToRad(deg) - pitch; // angle from camera centerline
    const y = -Math.tan(relPitch) * pxPerTan; // tan() = tangent distortion
    if (Math.abs(y) > halfH) continue; // off-screen rung

    const width = deg === 0 ? 90 : 46;
    ctx.globalAlpha = 1 - Math.min(0.7, Math.abs(y) / halfH);
    ctx.beginPath();
    ctx.moveTo(-width, y);
    ctx.lineTo(-width * 0.6, y);
    ctx.moveTo(width * 0.6, y);
    ctx.lineTo(width, y);
    ctx.stroke();
    if (deg !== 0) {
      ctx.fillText(String(deg), -width - 18, y + 3);
      ctx.fillText(String(deg), width + 4, y + 3);
    }
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}
