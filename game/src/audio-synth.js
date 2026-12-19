// Every sound is synthesised live with WebAudio: a puttering engine, wind,
// ring chimes, warning buzzes and the thump of a landing. No audio files.

export class CourierAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineNodes = null;
  }

  wake() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.55;
    this.master.connect(this.ctx.destination);
    this.startEngine();
  }

  startEngine() {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = 52;
    const sub = ctx.createOscillator();
    sub.type = 'square';
    sub.frequency.value = 26;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    osc.connect(filter);
    sub.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);

    const noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const wind = ctx.createBufferSource();
    wind.buffer = noiseBuffer;
    wind.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 700;
    const windGain = ctx.createGain();
    windGain.gain.value = 0;
    wind.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(this.master);

    osc.start();
    sub.start();
    wind.start();
    this.engineNodes = { osc, sub, filter, gain, windGain };
  }

  setFlight(throttle, speed, flying) {
    if (!this.ctx || !this.engineNodes) return;
    const t = this.ctx.currentTime;
    const n = this.engineNodes;
    const rpm = 46 + throttle * 88 + speed * 0.35;
    n.osc.frequency.setTargetAtTime(rpm, t, 0.08);
    n.sub.frequency.setTargetAtTime(rpm / 2, t, 0.08);
    n.filter.frequency.setTargetAtTime(320 + throttle * 900, t, 0.1);
    n.gain.gain.setTargetAtTime(this.muted || !flying ? 0 : 0.028 + throttle * 0.075, t, 0.1);
    n.windGain.gain.setTargetAtTime(this.muted || !flying ? 0 : Math.min(0.11, speed / 700), t, 0.15);
  }

  tone(freq, seconds, type = 'sine', volume = 0.16, slideTo = null, delay = 0) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, start + seconds);
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0008, start + seconds);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(start);
    osc.stop(start + seconds + 0.05);
  }

  ringChime(centred) {
    this.tone(880, 0.32, 'sine', 0.18);
    this.tone(1318, 0.42, 'sine', 0.15, null, 0.07);
    if (centred > 0.72) this.tone(1760, 0.55, 'triangle', 0.16, null, 0.15);
  }

  warning() { this.tone(196, 0.16, 'square', 0.05); }
  thump(hard) { this.tone(hard ? 64 : 88, 0.34, 'sine', 0.3, 38); }
  crash() {
    this.tone(120, 0.8, 'sawtooth', 0.24, 30);
    this.tone(57, 1.0, 'square', 0.2, 24, 0.05);
  }
  fanfare() {
    [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.5, 'triangle', 0.17, null, i * 0.13));
  }
  click() { this.tone(660, 0.07, 'triangle', 0.08); }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }
}
