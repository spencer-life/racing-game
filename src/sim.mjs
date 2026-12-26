// Distance s and signed normal offset d form a local coordinate system on the
// circuit. The vehicle's heading is relative to the tangent, positive to the right.
export const STEP = 1 / 120;
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const wrap = (x, n) => ((x % n) + n) % n;
export const mix = (a, b, f) => a + (b - a) * f;
const approach = (a, b, step) => a + clamp(b - a, -step, step);
const quant = (n) => Math.round(n * 1000) / 1000;

// Geared speed at the limiter (m/s), aero, tyre and shift behaviour are game
// tuning values. They are deliberately separate from published vehicle specs.
export const specs = [
  {
    name: '911 GT3 Cup',
    make: 'Porsche',
    kg: 1260,
    base: 2.459,
    len: 4.585,
    width: 1.92,
    gears: [25, 36, 47, 58, 69, 81],
    rpm: 8750,
    idle: 1600,
    shift: 0.082,
    power: 375000,
    grip: 14.9,
    down: 0.00125,
    drag: 0.0005,
    brake: 16,
    launch: 9.1,
  },
  {
    name: 'AMR24',
    make: 'Aston Martin',
    kg: 798,
    base: 3.6,
    len: 5.6,
    width: 2,
    gears: [29, 39, 49, 60, 70, 80, 90, 101],
    rpm: 12800,
    idle: 3900,
    shift: 0.036,
    power: 720000,
    grip: 18.0,
    down: 0.0059,
    drag: 0.00089,
    brake: 22,
    launch: 12.3,
  },
];
export const drivers = ['Vega', 'Sato', 'Weber', 'Silva', 'Chen', 'You', 'Reyes', 'Ricci'];
const newCar = (id, trial, car) => ({
  id,
  s: trial ? -64 : -6 - id * 8,
  d: trial ? 0 : id % 2 ? 3 : -3,
  lane: trial ? 0 : id % 2 ? 3 : -3,
  yaw: 0,
  rate: 0,
  v: 0,
  slip: 0,
  gas: 0,
  brake: 0,
  steer: 0,
  roll: 0,
  pitch: 0,
  gear: 1,
  rpm: car.idle,
  shift: 0,
  off: false,
  kerb: false,
  draft: 0,
  contact: 0,
  done: 0,
  line: null,
  laps: [],
  best: Infinity,
  invalid: false,
  lastValid: false,
  sector: 0,
  split: null,
  wheel: 0,
  target: 0,
  accel: 0,
  lateral: 0,
});

// Build a reachable speed envelope in a reverse sweep. The second circuit
// propagates any braking zone that crosses the start/finish line.
function envelope(track, spec) {
  const n = Math.ceil(track.length / 3),
    ds = track.length / n,
    v = new Float32Array(n);
  let next = spec.gears.at(-1);
  for (let i = n * 2 - 1; i >= 0; --i) {
    const k = Math.abs(track.at(i * ds).curve);
    const limit = Math.sqrt((0.87 * spec.grip) / Math.max(0.0001, k - 0.87 * spec.down));
    const stop = Math.sqrt(next * next + 2 * ds * 0.75 * (spec.brake + spec.down * next * next));
    next = v[i % n] = Math.min(limit, stop, spec.gears.at(-1));
  }
  return (s) => {
    const a = wrap(s, track.length) / ds,
      i = Math.min(n - 1, Math.floor(a));
    return mix(v[i], v[(i + 1) % n], a - i);
  };
}

export function sampleLap(samples, t) {
  if (!samples?.length || t < 0 || t > samples.at(-1)[0]) return null;
  let lo = 0,
    hi = samples.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (samples[mid][0] > t) hi = mid;
    else lo = mid;
  }
  const a = samples[lo],
    b = samples[hi],
    f = clamp((t - a[0]) / (b[0] - a[0] || 1), 0, 1);
  return { s: mix(a[1], b[1], f), d: mix(a[2], b[2], f), yaw: mix(a[3], b[3], f), v: mix(a[4], b[4], f) };
}

export class Session {
  constructor(
    track,
    { car = 0, trial = false, laps = 3, skill = 1, assist = 1, manual = false, ghost = null } = {},
  ) {
    this.track = track;
    this.spec = specs[car];
    this.target = envelope(track, this.spec);
    this.length = track.length;
    this.laps = trial ? Infinity : laps;
    this.trial = trial;
    this.skill = skill;
    this.assist = assist;
    this.manual = manual;
    this.time = 0;
    this.finished = false;
    this.cars = trial ? [newCar(5, true, this.spec)] : drivers.map((_, i) => newCar(i, false, this.spec));
    this.player = trial ? this.cars[0] : this.cars[5];
    this.ghost = ghost;
    this.newBest = null;
    this.trace = [];
    this.nextPoint = 0;
    this.banner = null;
    this.hit = 0;
  }
  get clock() {
    return this.player.line === null ? 0 : this.time - this.player.line;
  }
  get order() {
    return [...this.cars].sort((a, b) =>
      a.done || b.done ? (a.done || Infinity) - (b.done || Infinity) : b.s - a.s,
    );
  }
  get place() {
    return this.order.indexOf(this.player) + 1;
  }
  message(text, period = 2) {
    this.banner = { text, end: this.time + period };
  }
  reset() {
    if (this.finished) return;
    const c = this.player;
    const lanes = [0, -3, 3, -5.6, 5.6];
    const free = lanes.find((x) =>
      this.cars.every(
        (b) => b === c || Math.abs(x - b.d) > 2.15 || Math.abs(this.gap(b, c)) > this.spec.len + 1,
      ),
    );
    c.d = free ?? 0;
    c.yaw = c.rate = c.steer = c.v = c.gas = c.brake = c.slip = 0;
    c.gear = 1;
    c.shift = 0;
    c.rpm = this.spec.idle;
    c.invalid = true;
    this.message('Recovered  /  lap invalid');
  }
  gap(a, b) {
    return wrap(a.s - b.s + this.length / 2, this.length) - this.length / 2;
  }
  shiftBy(direction) {
    const c = this.player,
      car = this.spec;
    const gear = c.gear + direction;
    if (!this.manual || this.finished || c.shift > 0 || gear < 1 || gear > car.gears.length) return;
    if (c.v > car.gears[gear - 1] * 0.997) {
      this.message('Downshift blocked  /  high RPM', 0.75);
      return;
    }
    c.gear = gear;
    c.shift = car.shift * (direction > 0 ? 1 : 0.8);
  }
  // AI controller uses preview curvature, closing speeds and neighbouring lanes.
  // Cars always use the same integration, tyres and contacts as the player.
  pilot(c, dt) {
    const pace = [0.76, 0.88, 0.97][this.skill] + (((c.id * 7) % 5) - 2) * 0.012;
    const look = c.v * 0.23 + 1;
    let target = this.target(c.s + look) * pace;
    const bend = this.track.at(c.s + look + 10).curve;
    const line = clamp(bend * 140, -2.6, 2.6) + (((c.id * 37) % 7) - 3) * 0.33;
    let lane = c.s < 35 ? c.lane : line;
    let lead = null,
      dist = Infinity;
    for (const b of this.cars) {
      if (b === c) continue;
      const ds = this.gap(b, c);
      if (ds > 0 && ds < dist && ds < 12 + c.v * 0.8 && Math.abs(b.d - c.d) < 2.55) {
        lead = b;
        dist = ds;
      }
    }
    if (lead) {
      const side = lead.d > 0 ? -1 : 1;
      const pass = clamp(lead.d + side * 3.3, -5, 5);
      const clear = this.cars.every(
        (b) => b === c || b === lead || Math.abs(this.gap(b, c)) > 10 || Math.abs(pass - b.d) > 2.35,
      );
      if (clear) lane = pass;
      const closing = Math.max(0, c.v - lead.v);
      // A little creep gives stopped queues steering authority to pull out.
      if (dist < 7 + closing * 0.85 + (clear ? 0 : 5))
        target = Math.min(target, Math.max(2.2, lead.v + (dist - 8) * 0.7));
    }
    for (const b of this.cars) {
      if (b === c || Math.abs(this.gap(b, c)) > this.spec.len + 1.8) continue;
      const sign = Math.sign(c.d - b.d) || 1;
      if ((lane - b.d) * sign < 2.5) lane = b.d + 2.5 * sign;
    }
    c.lane = approach(c.lane, clamp(lane, -5.6, 5.6), dt * 4.8);
    const diff = target - c.v;
    return { steer: 0, gas: clamp((diff + 0.2) * 0.55, 0, 1), brake: clamp(-diff * 0.42, 0, 1), lane: c.lane };
  }
  advance(c, ctrl, dt) {
    const track = this.track,
      car = this.spec,
      ai = c !== this.player;
    const a = track.at(c.s),
      v = c.v,
      limit = track.width * 0.5;
    c.kerb = Math.abs(c.d) > limit - 0.75 && Math.abs(c.d) < limit + 0.95;
    c.off = Math.abs(c.d) > limit + 1;
    if (c.off && !c.invalid) {
      c.invalid = true;
      if (!ai) this.message('Track limits  /  lap invalid');
    }
    const grip = (car.grip + car.down * v * v) * (c.off ? 0.48 : c.kerb ? 0.92 : 1);
    const yawLimit = Math.min(grip / Math.max(1, v), v * 0.205);
    const preview = track.at(c.s + v * 0.15);
    const localK = preview.curve / Math.max(0.6, 1 - c.d * preview.curve);
    const follow = clamp(
      v * localK - c.yaw * 4 + (((ctrl.lane ?? 0) - c.d) * 4.3) / Math.max(v, 12),
      -yawLimit,
      yawLimit,
    );
    let requested = clamp(ctrl.steer || 0, -1, 1) * yawLimit;
    let brake = ctrl.brake || 0,
      gas = ctrl.gas || 0;
    c.target = this.target(c.s + v * 0.2 + 1);
    if (ai) requested = follow;
    else if (this.assist === 2) {
      requested = clamp(follow + requested * 0.83, -yawLimit, yawLimit);
      const auto = clamp((v - c.target * 0.9) * 0.62, 0, 1);
      brake = Math.max(brake, auto);
      gas *= 1 - auto;
    } else if (this.assist === 1) {
      const helper = clamp(1 - Math.abs(ctrl.steer || 0) * 0.64, 0.3, 1);
      requested = clamp(
        requested + helper * (v * localK * 0.62 - c.yaw * 2.25 - (c.d * 1.4) / Math.max(12, v)),
        -yawLimit,
        yawLimit,
      );
    }
    c.steer = approach(c.steer, requested, dt * (ai ? 6 : 4.1));
    c.gas = approach(c.gas, brake > 0.15 ? 0 : gas, dt * 6);
    c.brake = approach(c.brake, brake, dt * 11);
    c.shift = Math.max(0, c.shift - dt);
    if (!c.shift && (ai || !this.manual)) {
      if (c.gear < car.gears.length && v > car.gears[c.gear - 1] * 0.985) {
        c.gear++;
        c.shift = car.shift;
      } else if (c.gear > 1 && v < car.gears[c.gear - 2] * 0.84) {
        c.gear--;
        c.shift = car.shift * 0.8;
      }
    }
    c.rpm = clamp(
      Math.max(car.idle + c.gas * car.rpm * 0.27, (v / car.gears[c.gear - 1]) * car.rpm),
      car.idle,
      car.rpm,
    );
    const ratio = c.rpm / car.rpm;
    const engine = car.power * (0.58 + 0.42 * Math.sin(clamp(ratio - 0.45, 0, 0.5) * Math.PI));
    const cap = car.gears[c.gear - 1];
    const limiting = c.v >= cap;
    const gearing = !ai && this.manual ? Math.min(1, (car.gears[0] + 0.72 * v) / cap) : 1;
    const drive =
      c.shift || limiting
        ? 0
        : Math.min(car.launch + v * 0.04, (engine * 0.93) / (car.kg * Math.max(6, v))) * c.gas * gearing;
    const stopping = c.brake * (car.brake + car.down * v * v) * (c.off ? 0.55 : 1);
    const slope = (preview.y - a.y) / Math.max(1, v * 0.15);
    const load = clamp(Math.abs(c.steer * v) / grip, 0, 1);
    const friction = Math.sqrt(1 - 0.65 * load * load);
    c.accel =
      (drive - stopping) * friction -
      car.drag * v * v * (1 - 0.26 * c.draft) -
      (c.off ? 4 + v * 0.75 : 0.22) -
      (1 - c.gas) * 0.87 -
      load * load * 1.03 -
      slope * 9.81;
    c.v = clamp(v + dt * c.accel, 0, car.gears.at(-1));
    const yawCmd = clamp(c.steer, -yawLimit, yawLimit) * (1 - 0.17 * c.brake * c.brake);
    c.rate = mix(c.rate, yawCmd, 1 - Math.exp(-dt * (c.off ? 6 : 13)));
    c.lateral = c.rate * v;
    c.slip = mix(c.slip, clamp((load - 0.76) * 3.2 + c.brake * 0.4 + (c.off ? 0.55 : 0), 0, 1), dt * 8);
    const ds = (c.v * Math.cos(c.yaw) * dt) / Math.max(0.6, 1 - c.d * a.curve);
    c.d += c.v * Math.sin(c.yaw) * dt;
    c.yaw = clamp(c.yaw + c.rate * dt - a.curve * ds, -1.22, 1.22);
    c.s += ds;
    c.wheel += c.v * dt;
    c.roll = mix(c.roll, clamp(c.lateral * 0.002, -0.044, 0.044), dt * 8);
    c.pitch = mix(c.pitch, clamp(c.accel * 0.0016, -0.027, 0.024), dt * 8);
    c.contact = Math.max(0, c.contact - dt);
    const wall = limit + 6 - car.width * 0.5 - 0.12 - Math.abs(Math.sin(c.yaw)) * car.len * 0.4;
    if (Math.abs(c.d) > wall) {
      const side = Math.sign(c.d);
      c.d = side * wall;
      if (c.yaw * side > 0) {
        this.impact(c, Math.abs(Math.sin(c.yaw) * c.v));
        c.v *= 0.93 - 0.65 * Math.abs(Math.sin(c.yaw));
        c.yaw = -side * 0.095;
        c.rate = 0;
      }
    }
  }
  impact(c, value) {
    if (c === this.player && !c.contact) this.hit = Math.max(this.hit, Math.min(1, value / 9));
    c.contact = 0.18;
  }
  contacts() {
    const cars = this.cars,
      len = this.spec.len,
      w = this.spec.width;
    for (let i = 0; i < cars.length; ++i)
      for (let j = i + 1; j < cars.length; ++j) {
        let a = cars[i],
          b = cars[j],
          dx = this.gap(a, b);
        if (dx < 0) {
          [a, b] = [b, a];
          dx = -dx;
        }
        const dy = a.d - b.d;
        if (dx > len && dx < 32 && Math.abs(dy) < 1.65) b.draft = Math.max(b.draft, (32 - dx) / 27);
        if (dx >= len || Math.abs(dy) >= w || a.done || b.done) continue;
        const end = clamp(dx - (len - w), 0, w),
          radius = Math.hypot(end, dy);
        if (radius >= w) continue;
        if (end > Math.abs(dy)) {
          const close = Math.max(0, b.v - a.v);
          // Do not teleport either vehicle across the timing beam.
          b.v = Math.max(0, Math.min(b.v, a.v) - close * 0.06);
          a.v += Math.min(3, close * 0.25);
          if (close > 1) {
            this.impact(a, close);
            this.impact(b, close);
          }
        } else {
          const sign = dy >= 0 ? 1 : -1,
            split = (Math.sqrt(w * w - end * end) - Math.abs(dy)) * 0.5 + 0.002;
          a.d += sign * split;
          b.d -= sign * split;
          const k = (b.yaw - a.yaw) * sign;
          if (k > 0) {
            a.yaw += sign * k * 0.56;
            b.yaw -= sign * k * 0.56;
            this.impact(a, k * a.v);
            this.impact(b, k * b.v);
          }
        }
      }
  }
  timing(c, prev, dt) {
    const player = c === this.player;
    const line = Math.floor(c.s / this.length) * this.length;
    if (prev < line && c.s >= line) {
      const cross = this.time - (dt * (c.s - line)) / (c.s - prev);
      if (c.line !== null) {
        const lap = cross - c.line;
        c.laps.push(lap);
        c.lastValid = !c.invalid;
        if (!c.invalid) {
          c.best = Math.min(c.best, lap);
          if (player) {
            this.trace.push([lap, this.length, quant(c.d), quant(c.yaw), quant(c.v)]);
            if (!this.ghost || lap < this.ghost.time) {
              this.ghost = this.newBest = { time: lap, samples: this.trace, assist: this.assist };
            }
          }
        }
        if (player)
          this.message(c.invalid ? 'Lap invalid' : lap === c.best ? 'Personal session best' : 'Lap complete');
        if (c.laps.length >= this.laps) {
          c.done = cross;
          if (player) this.finished = true;
        }
      }
      c.invalid = false;
      c.line = cross;
      c.sector = 0;
      if (player) {
        this.trace = [[0, 0, quant(c.d), quant(c.yaw), quant(c.v)]];
        this.nextPoint = 0.1;
      }
    }
    if (!player || c.line === null || c.done) return;
    const s = c.s - line;
    if (this.clock >= this.nextPoint) {
      this.trace.push([quant(this.clock), quant(s), quant(c.d), quant(c.yaw), quant(c.v)]);
      this.nextPoint += 0.1;
    }
    const gate = Math.floor((s * 3) / this.length);
    if (gate > c.sector) {
      c.sector = gate;
      c.split = { sector: gate, time: this.clock, until: this.time + 2.6 };
    }
  }
  step(input, dt = STEP) {
    if (this.finished) return;
    this.hit = Math.max(0, this.hit - 3 * dt);
    this.time += dt;
    for (const c of this.cars) {
      const prev = c.s;
      const ctrl = c === this.player ? input : this.pilot(c, dt);
      this.advance(c, ctrl, dt);
      c.draft = 0;
      if (!c.done) this.timing(c, prev, dt);
    }
    this.contacts();
  }
}
