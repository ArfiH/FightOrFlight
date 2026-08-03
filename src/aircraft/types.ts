/** Normalized stick input, produced by InputManager or AIController alike. */
export interface ControlInput {
  pitch: number; // -1..1, positive = nose up
  roll: number; // -1..1, positive = roll right
  yaw: number; // -1..1, positive = rudder right
  throttle: number; // 0..1 baseline throttle
  afterburner: boolean;
  firePrimary: boolean;
  fireMissile: boolean;
}

export function neutralInput(): ControlInput {
  return {
    pitch: 0,
    roll: 0,
    yaw: 0,
    throttle: 0.7,
    afterburner: false,
    firePrimary: false,
    fireMissile: false,
  };
}

export interface AircraftScheme {
  bodyColor: number;
  accentColor: number;
  emissive: number;
}

export const PLAYER_SCHEME: AircraftScheme = {
  bodyColor: 0xcdd6de,
  accentColor: 0x39d6ff,
  emissive: 0x113344,
};

export const ENEMY_SCHEME: AircraftScheme = {
  bodyColor: 0x3a2f2f,
  accentColor: 0xff5540,
  emissive: 0x330a0a,
};
