// Synthetic motor, transmission, air and tyre effects. The oscillators follow
// the crankshaft and firing order instead of looping recordings.
export class Powertrain {
  constructor() {
    this.enabled = true;
    this.nodes = [];
    this.lastHit = 0;
  }
  unlock() {
    if (!this.enabled || !window.AudioContext) return;
    if (this.ctx) {
      this.ctx.resume().catch(() => {});
      return;
    }
    const a = (this.ctx = new AudioContext());
    this.output = a.createGain();
    this.output.gain.value = 0;
    const limiter = a.createDynamicsCompressor();
    this.output.connect(limiter).connect(a.destination);
    const noise = a.createBuffer(1, a.sampleRate * 2, a.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const layer = (type, filter, q) => {
      const source = type ? a.createOscillator() : a.createBufferSource();
      if (type) source.type = type;
      else {
        source.buffer = noise;
        source.loop = true;
      }
      const b = a.createBiquadFilter(),
        gain = a.createGain();
      gain.gain.value = 0;
      b.type = filter;
      b.Q.value = q;
      source.connect(b).connect(gain).connect(this.output);
      source.start();
      this.nodes.push({ source, b, gain });
    };
    layer('sawtooth', 'lowpass', 0.65);
    layer('triangle', 'bandpass', 1.3);
    layer('sawtooth', 'lowpass', 1.7);
    layer('sine', 'highpass', 0.7);
    layer(null, 'bandpass', 0.62);
    layer(null, 'bandpass', 4.4);
    layer(null, 'lowpass', 0.8);
    layer(null, 'bandpass', 1.3);
    layer('triangle', 'lowpass', 0.8);
  }
  quiet() {
    if (this.ctx) this.output.gain.setTargetAtTime(0, this.ctx.currentTime, 0.025);
  }
  run(race) {
    if (!this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime,
      c = race.player,
      formula = race.spec.base > 3;
    const crank = c.rpm / 60,
      fire = crank * 3,
      load = (0.27 + 0.73 * c.gas) * (c.shift ? 0.2 : 1),
      v = c.v / 90;
    const tone = (index, hz, cut, g) => {
      const n = this.nodes[index];
      if (hz) n.source.frequency.setTargetAtTime(hz, now, 0.018);
      n.b.frequency.setTargetAtTime(cut, now, 0.03);
      n.gain.gain.setTargetAtTime(g, now, 0.02);
    };
    this.output.gain.setTargetAtTime(0.48, now, 0.03);
    tone(0, fire, fire * (formula ? 4.6 : 3.2) + 300, 0.24 * load + 0.058);
    tone(1, fire * 1.5, fire * 1.62, 0.17 * load);
    tone(2, crank * 1.006, fire + 130, 0.15 * load + 0.073);
    tone(3, fire * (formula ? 3.97 : 2.001), 500, (formula ? 0.046 : 0.023) * load);
    tone(4, 0, 330 + v * 760, v * 0.22);
    tone(5, 0, 1310 + 550 * c.slip, c.slip * v * (c.off ? 0.02 : 0.24));
    tone(6, 0, 145 + v * 130, (c.kerb ? 0.58 : c.off ? 0.8 : 0.11) * v + race.hit * 0.98);
    tone(7, 0, fire * 2.4, 0.046 * load + race.hit * 0.29);
    let other = 0,
      pitch = 200;
    for (const ai of race.cars) {
      if (ai === c) continue;
      const close = 1 / (1 + Math.hypot(c.d - ai.d, race.gap(c, ai)) * 0.13);
      if (close > other) {
        pitch = ai.rpm * 0.048;
        other = close;
      }
    }
    tone(8, pitch, 1600, 0.11 * other);
  }
}
