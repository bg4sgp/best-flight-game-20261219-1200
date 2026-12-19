// audio.js — the Skylark's voice, synthesised live: a puttering engine whose
// note follows the throttle, wind that rises with airspeed, ring chimes,
// touchdown thumps and a warning warble. Silent until the first interaction.

export class FlightAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engine = null;
    this.windGain = null;
  }

  /** Create the graph on the first user gesture (browser autoplay rules). */
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return;
    const ctx = new AudioCtor();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.55;
    this.master.connect(ctx.destination);

    // Engine: two detuned saws through a low-pass, pitch set per frame.
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 420;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.oscA = ctx.createOscillator();
    this.oscA.type = 'sawtooth';
    this.oscB = ctx.createOscillator();
    this.oscB.type = 'square';
    const subGain = ctx.createGain();
    subGain.gain.value = 0.4;
    this.oscA.connect(this.engineFilter);
    this.oscB.connect(subGain);
    subGain.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.master);
    this.oscA.start();
    this.oscB.start();

    // Wind: looped filtered noise, gain follows airspeed.
    const noiseLength = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, noiseLength, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < noiseLength; i++) {
      const white = Math.random() * 2 - 1;
      last = last * 0.72 + white * 0.28;      // soften toward a whoosh
      data[i] = last * 2.4;
    }
    const wind = ctx.createBufferSource();
    wind.buffer = buffer;
    wind.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 640;
    windFilter.Q.value = 0.55;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    wind.connect(windFilter);
    windFilter.connect(this.windGain);
    this.windGain.connect(this.master);
    wind.start();
  }

  /** Per-frame engine and wind levels from the flight state. */
  update(flight, flying) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const rpm = flying && flight.fuel > 0 ? 0.25 + flight.throttle * 0.75 : 0;
    const freq = 52 + rpm * 118;
    this.oscA.frequency.setTargetAtTime(freq, t, 0.06);
    this.oscB.frequency.setTargetAtTime(freq * 0.5 + 1.5, t, 0.06);
    this.engineFilter.frequency.setTargetAtTime(300 + rpm * 950, t, 0.08);
    this.engineGain.gain.setTargetAtTime(flying ? 0.028 + rpm * 0.075 : 0, t, 0.1);
    const windLevel = flying ? Math.min(0.16, Math.max(0, (flight.speed - 26) / 620)) : 0;
    this.windGain.gain.setTargetAtTime(windLevel, t, 0.15);
  }

  tone(freq, delay, length, type = 'sine', volume = 0.16) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const start = ctx.currentTime + delay;
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(start);
    osc.stop(start + length + 0.05);
  }

  /** A rising two-note chime; brighter the closer to the ring's centre. */
  ringChime(centred) {
    const base = 660 + centred * 220;
    this.tone(base, 0, 0.32, 'sine', 0.18);
    this.tone(base * 1.335, 0.09, 0.42, 'sine', 0.18);
    if (centred > 0.72) this.tone(base * 2, 0.18, 0.5, 'triangle', 0.14);
  }

  touchdown() {
    this.tone(74, 0, 0.28, 'sine', 0.32);
    this.tone(52, 0.05, 0.36, 'sine', 0.26);
  }

  crash() {
    this.tone(58, 0, 0.7, 'sawtooth', 0.3);
    this.tone(39, 0.08, 0.9, 'square', 0.22);
    this.tone(1200, 0, 0.12, 'square', 0.05);
  }

  fanfare() {
    [523, 659, 784, 1047].forEach((freq, i) => this.tone(freq, i * 0.13, 0.55, 'triangle', 0.17));
  }

  /** The stall horn: two short warbles, impossible to ignore politely. */
  stallWarble() {
    this.tone(740, 0, 0.14, 'square', 0.05);
    this.tone(620, 0.16, 0.16, 'square', 0.05);
  }

  click() {
    this.tone(880, 0, 0.07, 'triangle', 0.08);
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.55;
    return this.muted;
  }
}
