import type { Entity } from "@/ecs/Entity";

export type GameMode = "menu" | "playing" | "paused" | "gameover" | "victory";

export class GameState {
  mode: GameMode = "menu";
  score = 0;
  kills = 0;
  killTarget = 6;
  playerEntity: Entity | null = null;
  warning: string | null = null;
  private warningTimer = 0;

  setWarning(text: string, seconds = 1.5): void {
    this.warning = text;
    this.warningTimer = seconds;
  }

  update(dt: number): void {
    if (this.warningTimer > 0) {
      this.warningTimer -= dt;
      if (this.warningTimer <= 0) this.warning = null;
    }
  }

  reset(): void {
    this.score = 0;
    this.kills = 0;
    this.playerEntity = null;
    this.warning = null;
    this.warningTimer = 0;
  }
}
