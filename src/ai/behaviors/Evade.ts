import { neutralInput, type ControlInput } from "@/aircraft/types";

/**
 * Basic implementation: a hard break turn + climb + afterburner,
 * direction picked once per evade and held. Not flare/chaff aware,
 * not terrain aware.
 *
 * TODO(agentic build-out): vary the break direction based on missile
 * approach angle, add a jink/barrel-roll pattern, and break off
 * toward friendly terrain/AAA cover once a mission layer exists.
 */
export function evadeBehavior(breakDirection: 1 | -1): ControlInput {
  const input = neutralInput();
  input.roll = breakDirection;
  input.pitch = 0.6;
  input.throttle = 1;
  input.afterburner = true;
  return input;
}
