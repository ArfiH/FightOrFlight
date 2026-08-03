/**
 * Every "magic number" that shapes game feel lives here so it can be
 * tuned in one place. Values are a reasonable arcade-flight starting
 * point, not final balance.
 */
export const Config = {
  world: {
    terrainChunkSize: 400,
    terrainChunkSegments: 14,
    terrainRadiusChunks: 7, // how many chunks out from the player stay loaded
    terrainEvictMargin: 2, // extra chunks of hysteresis before eviction (avoids boundary thrashing)
    terrainChunksPerFrame: 4, // throttles mesh generation so crossing a boundary never hitches
    seaLevel: 0,
    fogColor: 0x9fc7d9,
    fogNear: 2000,
    fogFar: 9000,
    skyRadius: 9000,
  },

  flight: {
    minSpeed: 40, // units/sec, below this the plane starts to stall
    cruiseSpeed: 140,
    maxSpeed: 260,
    afterburnerBonus: 90,
    stallSpeed: 55,
    speedLerpRate: 1.4, // damp() lambda
    cruiseThrottle: 0.72, // fixed baseline throttle - see InputManager

    rollRateMax: 1.9, // rad/sec (was 3.2 - felt like a runaway spin)
    pitchRateMax: 1.1, // rad/sec (was 1.7)
    yawRateMax: 1.9, // rad/sec steering authority for A/D (was 0.4 - read as "only rolls")
    bankTurnCoupling: 0.5, // auto-yaw from bank angle, arcade "coordinated turn" (was 0.9)
    controlDamping: 7, // how snappy stick input feels
    autoLevelRoll: 1.2, // rad/sec of self-centering roll when stick is released
    steerBank: 0.6, // fraction of full roll banked INTO an A/D steering turn (keeps the tilt, self-levels on release)

    gravityBleed: 0.6, // altitude lost per (stallSpeed - speed) below stall
    groundClearance: 4,

    // "LOW ALTITUDE" alert: heads-up when the plane is below this AGL
    // threshold AND heading toward the ground (not just flying low level).
    lowAltitudeAlert: 400,

    // "TERRAIN PULL UP" alert: warns when the plane is diving toward the
    // ground fast enough that a quick pull-up may not recover in time.
    terrainAlertAltitude: 120, // AGL below which a fast dive triggers the alert
    terrainAlertDescentSpeed: 100, // downward speed (units/sec) that counts as a dive
  },

  camera: {
    chaseDistance: 4.5,
    chaseHeight: 2.4,
    afterburnerChaseBonus: 6, // extra camera distance pulled back when the burner is on
    fovBase: 62,
    fovMaxBoost: 16, // extra FOV at max speed for a sense of velocity
    followLambda: 5,
    rollTransfer: 0.35,
  },

  weapons: {
    gunFireRate: 8, // rounds/sec
    gunRange: 900,
    gunDamage: 6,
    bulletSpeed: 1200,

    // Aim assist: player bullets curve gently toward the nearest enemy that
    // sits inside this cone around the nose. Enough help to land hits at
    // arcade ranges, but weak enough that skill still matters up close.
    aimAssistCone: 0.14, // radians half-angle (about 8 degrees)
    aimAssistTurnRate: 2.5, // rad/sec max correction of a bullet's heading

    missileCount: 6,
    infiniteMissiles: true, // player never runs out; HUD shows an infinity symbol
    missileTurnRate: 1.6, // rad/sec homing authority (was 2.4 - easier to shake in a hard turn)
    missileSpeed: 300, // (was 340 - below the player's max afterburner speed, so boosting outruns it)
    missileLifetime: 6, // seconds (was 8)
    missileDamage: 45,
    missileHitRadius: 8, // units (was 12 - smaller explosion, easier to miss)

    lockConeAngle: 0.25, // radians half-angle (was 0.18 - wider, easier to acquire and hold a lock)
    lockRange: 1300, // units (was 1100 - lock from farther away)
    lockTime: 0.7, // seconds of steady lock required (was 1.6, then 1.0 - locks fast)

    // Target lock assist (player only): acquisition uses a wider cone so a
    // lock starts more easily, and once held the lock survives targets that
    // weave outside the tight cone, up to the hold cone.
    lockAssistCone: 0.45, // radians half-angle for acquiring a new lock
    lockHoldCone: 0.8, // radians half-angle a locked target can drift into before the lock breaks
  },

  ai: {
    maxEnemies: 6,
    engageRange: 1400,
    detectRange: 1800,
    fireConeAngle: 0.12,
    fireRange: 700,
    roamMinRadius: 500, // enemies orbit the player between these two
    roamMaxRadius: 1100, // radii instead of wandering off on their own
    missileFireCooldown: 5, // seconds between AI missile launches per aircraft
    groundAvoidAltitude: 260, // AGL below which AI overrides its behavior to climb
  },

  player: {
    maxHealth: 100,
  },

  hud: {
    radarRange: 3000,
    offscreenIndicatorMargin: 36, // px inset from screen edge for off-screen arrows
  },

  input: {
    mouseSensitivity: 1.0,
    webcamSensitivity: 1.2,
  },
} as const;