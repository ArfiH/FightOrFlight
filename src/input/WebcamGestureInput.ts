import { clamp } from "@/utils/math";

export interface GestureSample {
  /** Hand/motion centroid, normalized -1..1 relative to frame center. */
  x: number;
  y: number;
  /** Quick, large motion spike - mapped to "fire gun". */
  jab: boolean;
  /** Sustained presence near frame center - mapped to "fire missile" charge. */
  holdSeconds: number;
  present: boolean;
}

/**
 * BASIC implementation, deliberately dependency-free: downsamples the
 * webcam feed to a tiny canvas and does frame-differencing to find
 * the centroid of whatever is moving (a hand waved in front of the
 * camera). Good enough to steer with, not real gesture recognition.
 *
 * TODO(agentic build-out): this is the seam to upgrade quality.
 * Recommended path: `npm install @mediapipe/tasks-vision`, load the
 * HandLandmarker task, and replace `sampleMotion()` with real
 * landmark positions (e.g. landmark[9] for palm center, thumb/index
 * tip distance for a real pinch-to-fire gesture). Keep this class's
 * public API (start/stop/update/latest) the same so InputManager
 * doesn't need to change. True eye-gaze tracking (as opposed to hand/
 * head tracking) would need a dedicated model such as WebGazer.js -
 * not wired up here, left as a follow-up.
 */
export class WebcamGestureInput {
  latest: GestureSample = { x: 0, y: 0, jab: false, holdSeconds: 0, present: false };
  ready = false;
  error: string | null = null;

  private video: HTMLVideoElement;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private stream: MediaStream | null = null;
  private prevFrame: Uint8ClampedArray | null = null;
  private readonly sampleW = 80;
  private readonly sampleH = 60;
  private holdTimer = 0;
  private smoothedX = 0;
  private smoothedY = 0;

  constructor(video: HTMLVideoElement, canvas: HTMLCanvasElement) {
    this.video = video;
    this.canvas = canvas;
    this.canvas.width = this.sampleW;
    this.canvas.height = this.sampleH;
    this.ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  }

  async start(): Promise<void> {
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: { width: 320, height: 240, facingMode: "user" },
        audio: false,
      });
      this.video.srcObject = this.stream;
      await this.video.play();
      this.ready = true;
      this.error = null;
    } catch (err) {
      this.error = err instanceof Error ? err.message : "camera unavailable";
      this.ready = false;
    }
  }

  stop(): void {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.ready = false;
    this.prevFrame = null;
  }

  /** Call once per frame while webcam control is active. */
  update(dt: number): void {
    if (!this.ready || this.video.readyState < 2) return;

    this.ctx.drawImage(this.video, 0, 0, this.sampleW, this.sampleH);
    const frame = this.ctx.getImageData(0, 0, this.sampleW, this.sampleH).data;

    if (!this.prevFrame) {
      this.prevFrame = new Uint8ClampedArray(frame);
      return;
    }

    let sumX = 0;
    let sumY = 0;
    let weight = 0;
    const threshold = 28;

    for (let y = 0; y < this.sampleH; y++) {
      for (let x = 0; x < this.sampleW; x++) {
        const i = (y * this.sampleW + x) * 4;
        const diff =
          Math.abs(frame[i] - this.prevFrame[i]) +
          Math.abs(frame[i + 1] - this.prevFrame[i + 1]) +
          Math.abs(frame[i + 2] - this.prevFrame[i + 2]);
        if (diff > threshold) {
          sumX += x;
          sumY += y;
          weight++;
        }
      }
    }

    this.prevFrame.set(frame);

    const motionRatio = weight / (this.sampleW * this.sampleH);
    const present = weight > 12;

    if (present) {
      // Mirror X so moving your hand right on-screen (as the camera sees
      // it, selfie-style) rolls the plane right.
      const cx = 1 - (sumX / weight / this.sampleW) * 2;
      const cy = (sumY / weight / this.sampleH) * 2 - 1;
      this.smoothedX = clamp(this.smoothedX + (cx - this.smoothedX) * 0.35, -1, 1);
      this.smoothedY = clamp(this.smoothedY + (cy - this.smoothedY) * 0.35, -1, 1);
    }

    const jab = motionRatio > 0.35;
    this.holdTimer = present && motionRatio < 0.18 ? this.holdTimer + dt : 0;

    this.latest = {
      x: this.smoothedX,
      y: this.smoothedY,
      jab,
      holdSeconds: this.holdTimer,
      present,
    };
  }
}
