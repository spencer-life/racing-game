import { mix, clamp } from './sim.mjs';

// Keep only the final 90 seconds. Quantities below are continuous in track
// space including at the lap seam, so linear interpolation needs no yaw unwrap.
const fields = ['s', 'd', 'yaw', 'v', 'wheel', 'rate', 'brake', 'pitch', 'roll', 'steer', 'gear', 'gas', 'rpm'];
export class Replay {
  constructor(race) {
    this.frames = [];
    this.race = race;
    this.tick = 0;
    this.cars = race.cars.map((c) => ({ ...c }));
    this.vehicle = this.cars[race.cars.indexOf(race.player)];
    this.record();
  }
  record() {
    if (this.tick++ % 6 !== 0 && !this.race.finished) return;
    const frame = [this.race.time];
    for (const c of this.race.cars) for (const key of fields) frame.push(c[key]);
    this.frames.push(frame);
    if (this.frames.length > 1801) this.frames.shift();
  }
  get start() {
    return this.frames[0][0];
  }
  get end() {
    return this.frames.at(-1)[0];
  }
  at(t) {
    const frames = this.frames;
    const k = clamp(Math.floor((t - this.start) * 20 + 1e-6), 0, frames.length - 1);
    const a = frames[k],
      b = frames[k + 1] || a,
      f = clamp((t - a[0]) / (b[0] - a[0] || 1), 0, 1);
    let i = 1;
    for (const c of this.cars)
      for (const key of fields) {
        c[key] = mix(a[i], b[i], f);
        i++;
      }
    for (const c of this.cars) c.gear = Math.round(c.gear);
    return {
      track: this.race.track,
      spec: this.race.spec,
      cars: this.cars,
      player: this.vehicle,
      time: t,
      hit: 0,
      gap: (a, b) => this.race.gap(a, b),
    };
  }
}
