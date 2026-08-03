import { clamp } from "@/utils/math";

/**
 * Zero-asset audio: an oscillator-based engine drone plus a few
 * synthesized one-shot SFX. Must be started from a user gesture
 * (browser autoplay policy) - call resume() from the "Start Engines"
 * button handler.
 *
 * TODO(agentic build-out): replace with real recorded/mixed SFX and
 * a proper mix bus (music, engine, SFX, UI) once audio assets exist.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private abOsc1: OscillatorNode | null = null;
  private abOsc2: OscillatorNode | null = null;
  private abSub: OscillatorNode | null = null;
  private abGain: GainNode | null = null;
  private abWhineFilter: BiquadFilterNode | null = null;
  private abRoarFilter: BiquadFilterNode | null = null;
  private masterGain: GainNode | null = null;

  async resume(): Promise<void> {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.5;
      this.masterGain.connect(this.ctx.destination);
      this.startEngineDrone();
    }
    if (this.ctx.state === "suspended") await this.ctx.resume();
  }

  private startEngineDrone(): void {
    if (!this.ctx || !this.masterGain) return;
    const osc = this.ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.value = 60;

    const gain = this.ctx.createGain();
    gain.gain.value = 0.05;

    const filter = this.ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 400;

    osc.connect(filter).connect(gain).connect(this.masterGain);
    osc.start();

    this.engineOsc = osc;
    this.engineGain = gain;

    // Afterburner drone: a blown-torch blend of three layers - a detuned
    // sawtooth whine (the turbine scream), a low square sub (the deep
    // rumble), and two filtered noise bands (a soft roar + a bright hiss).
    // Kept silent until the burner engages; the filters sweep up on
    // ignition so the boost reads instantly on the ear.
    const abGain = this.ctx.createGain();
    abGain.gain.value = 0;
    abGain.connect(this.masterGain);

    // --- Whine: detuned sawtooths + sub octave, through a bandpass.
    const whineFilter = this.ctx.createBiquadFilter();
    whineFilter.type = "bandpass";
    whineFilter.frequency.value = 950;
    whineFilter.Q.value = 0.9;
    const whineGain = this.ctx.createGain();
    whineGain.gain.value = 0.55;
    whineFilter.connect(whineGain).connect(abGain);

    const ab1 = this.ctx.createOscillator();
    ab1.type = "sawtooth";
    ab1.frequency.value = 180;
    const ab2 = this.ctx.createOscillator();
    ab2.type = "sawtooth";
    ab2.frequency.value = 188;
    const abSub = this.ctx.createOscillator();
    abSub.type = "square";
    abSub.frequency.value = 90;
    ab1.connect(whineFilter);
    ab2.connect(whineFilter);
    abSub.connect(whineFilter);
    ab1.start();
    ab2.start();
    abSub.start();

    // --- Roar: looping low-passed noise, the exhaust rumble.
    const noiseBuf = this.ctx.createBuffer(1, this.ctx.sampleRate * 2, this.ctx.sampleRate);
    const noiseData = noiseBuf.getChannelData(0);
    for (let i = 0; i < noiseData.length; i++) noiseData[i] = Math.random() * 2 - 1;
    const noiseSrc = this.ctx.createBufferSource();
    noiseSrc.buffer = noiseBuf;
    noiseSrc.loop = true;

    const roarFilter = this.ctx.createBiquadFilter();
    roarFilter.type = "lowpass";
    roarFilter.frequency.value = 550;
    const roarGain = this.ctx.createGain();
    roarGain.gain.value = 0.6;
    noiseSrc.connect(roarFilter).connect(roarGain).connect(abGain);

    // --- Hiss: a second noise tap through a bandpass for the hot jet
    // turbine whirr on top of the rumble.
    const hissFilter = this.ctx.createBiquadFilter();
    hissFilter.type = "bandpass";
    hissFilter.frequency.value = 2800;
    hissFilter.Q.value = 0.7;
    const hissGain = this.ctx.createGain();
    hissGain.gain.value = 0.25;
    noiseSrc.connect(hissFilter).connect(hissGain).connect(abGain);

    noiseSrc.start();

    // --- Turbine wobble: slow LFO nudges the whine pitch for texture.
    const lfo = this.ctx.createOscillator();
    lfo.type = "sine";
    lfo.frequency.value = 5.5;
    const lfoGain = this.ctx.createGain();
    lfoGain.gain.value = 3;
    lfo.connect(lfoGain).connect(ab1.detune);
    lfo.start();

    this.abOsc1 = ab1;
    this.abOsc2 = ab2;
    this.abSub = abSub;
    this.abGain = abGain;
    this.abWhineFilter = whineFilter;
    this.abRoarFilter = roarFilter;
  }

  /** speed01: 0..1 throttle level, drives pitch/volume of the drone. */
  updateEngine(speed01: number): void {
    if (!this.ctx || !this.engineOsc || !this.engineGain) return;
    const t = this.ctx.currentTime;
    this.engineOsc.frequency.setTargetAtTime(60 + speed01 * 140, t, 0.1);
    // Base engine drone is silenced - only the afterburner drone is audible.
    this.engineGain.gain.setTargetAtTime(0, t, 0.1);
  }

  /** Fades the afterburner drone in/out as the burner engages/releases. */
  updateAfterburner(on: boolean): void {
    if (!this.ctx || !this.abGain || !this.abOsc1 || !this.abOsc2) return;
    const t = this.ctx.currentTime;
    const target = on ? 0.08 : 0;
    this.abGain.gain.setTargetAtTime(target, t, 0.08);
    this.abOsc1.frequency.setTargetAtTime(on ? 220 : 180, t, 0.1);
    this.abOsc2.frequency.setTargetAtTime(on ? 228 : 188, t, 0.1);
    if (this.abSub) this.abSub.frequency.setTargetAtTime(on ? 110 : 90, t, 0.1);
    // Filters open up on ignition (brighter roar/whine) and close on release.
    if (this.abWhineFilter) this.abWhineFilter.frequency.setTargetAtTime(on ? 1350 : 950, t, 0.12);
    if (this.abRoarFilter) this.abRoarFilter.frequency.setTargetAtTime(on ? 1100 : 550, t, 0.12);
  }

  gunshot(): void {
    this.noiseBurst(0.05, 900, 0.15);
  }

  missileLaunch(): void {
    this.noiseBurst(0.35, 300, 0.3);
  }

  lockBeep(pitch = 880): void {
    this.tone(pitch, 0.08, "square", 0.08);
  }

  explosion(big = false): void {
    this.noiseBurst(big ? 0.9 : 0.4, big ? 140 : 220, big ? 0.5 : 0.3);
  }

  /** Short thud/impact for when the player takes damage. */
  hit(): void {
    this.noiseBurst(0.12, 160, 0.45);
    this.tone(110, 0.15, "sawtooth", 0.25);
  }

  warning(): void {
    this.tone(440, 0.12, "square", 0.12);
  }

  private tone(freq: number, duration: number, type: OscillatorType, volume: number): void {
    if (!this.ctx || !this.masterGain) return;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    const gain = this.ctx.createGain();
    gain.gain.value = volume;
    gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + duration);
    osc.connect(gain).connect(this.masterGain);
    osc.start();
    osc.stop(this.ctx.currentTime + duration);
  }

  private noiseBurst(duration: number, filterFreq: number, volume: number): void {
    if (!this.ctx || !this.masterGain) return;
    const bufferSize = this.ctx.sampleRate * duration;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;

    const source = this.ctx.createBufferSource();
    source.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = filterFreq;

    const gain = this.ctx.createGain();
    gain.gain.value = clamp(volume, 0, 1);
    gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + duration);

    source.connect(filter).connect(gain).connect(this.masterGain);
    source.start();
  }
}
