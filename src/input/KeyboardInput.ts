export class KeyboardInput {
  private keys = new Set<string>();
  /** One-shot flags consumed by whoever polls them first this frame. */
  private pressedOnce = new Set<string>();

  constructor() {
    window.addEventListener("keydown", (e) => {
      if (!this.keys.has(e.code)) this.pressedOnce.add(e.code);
      this.keys.add(e.code);
    });
    window.addEventListener("keyup", (e) => {
      this.keys.delete(e.code);
    });
  }

  isDown(code: string): boolean {
    return this.keys.has(code);
  }

  /** True exactly once, on the frame the key transitioned down. */
  consumePressed(code: string): boolean {
    if (this.pressedOnce.has(code)) {
      this.pressedOnce.delete(code);
      return true;
    }
    return false;
  }

  axis(negativeCode: string, positiveCode: string): number {
    let v = 0;
    if (this.isDown(negativeCode)) v -= 1;
    if (this.isDown(positiveCode)) v += 1;
    return v;
  }
}
