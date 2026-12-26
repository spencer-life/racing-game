const test = require('node:test');
const assert = require('node:assert/strict');

async function fixture(car = 0, layout = 0, options = {}) {
  const { Session } = await import('../src/sim.mjs');
  const { buildTrack } = await import('../src/track.js');
  return new Session(buildTrack(null, layout), { car, assist: 2, ...options });
}
function drive(race, seconds, finished = () => race.finished, input = { gas: 1 }) {
  for (let i = 0; i < seconds * 120 && !finished(); i++) race.step(input);
}

for (const layout of [0, 1]) {
  test('closed spline ' + layout + ' is continuous, with signed curvature and arc length', async () => {
    const { track: t } = await fixture(0, layout);
    assert.ok(t.length > 2000 && t.length < 3600);
    for (let i = -10; i < t.length + 10; i += 0.97) {
      const a = t.at(i),
        b = t.at(i + 0.4),
        c = t.at(i + t.length);
      assert.ok(Math.abs(Math.hypot(a.x - b.x, a.z - b.z) - 0.4) < 0.001);
      assert.ok(Math.hypot(a.x - c.x, a.z - c.z) < 1e-6);
      assert.ok(Math.abs(Math.sin(b.yaw - a.yaw) / 0.4 - a.curve) < 0.0007);
      assert.ok(Math.abs(b.y - a.y) < 0.1);
    }
  });
  for (const car of [0, 1]) {
    const key = 'car ' + car + ', layout ' + layout;
    test('two laps with seven rivals, valid finish and best lap ghost · ' + key, async () => {
      const race = await fixture(car, layout, { laps: 2 });
      const player = race.player;
      assert.equal(race.place, 6);
      drive(race, 250);
      assert.ok(race.finished);
      assert.ok(Number.isFinite(player.best));
      assert.equal(player.laps.length, 2);
      assert.equal(race.newBest.time, player.best);
      assert.ok(player.done <= race.time && race.time - player.done <= 1 / 120);
      assert.equal(race.order.length, 8);
      assert.equal(race.order[race.place - 1], player);
      for (const c of race.cars) {
        assert.ok(Number.isFinite(c.v) && Math.abs(c.d) < 13);
        assert.ok(c.s > race.length && Number.isFinite(c.best), 'Rival stuck or invalid');
      }
      const t = race.time;
      race.step({ gas: 1 });
      assert.equal(race.time, t);
    });
    test('continuous time trial, 10 Hz sampling and lap seam · ' + key, async () => {
      const { sampleLap } = await import('../src/sim.mjs');
      const race = await fixture(car, layout, { trial: true });
      const player = race.player;
      drive(race, 245, () => player.laps.length === 2);
      assert.ok(!race.finished);
      assert.equal(player.laps.length, 2);
      const ghost = race.ghost;
      assert.equal(ghost.time, player.best);
      assert.equal(ghost.samples[0][0], 0);
      assert.equal(ghost.samples.at(-1)[1], race.length);
      assert.equal(sampleLap(ghost.samples, -0.1), null);
      assert.equal(sampleLap(ghost.samples, player.best + 1), null);
      let prev = -1;
      for (let i = 0; i < ghost.time; i += 0.04) {
        const a = sampleLap(ghost.samples, i);
        assert.ok(a.s >= prev && Math.abs(a.d) < 1.5 && a.v > 5);
        prev = a.s;
      }
      assert.equal(race.cars.length, 1);
    });
  }
}

test('timing interpolates the line, ignores initial crossing and rejects recovery/cuts', async () => {
  const race = await fixture(0, 0, { trial: true });
  const c = race.player;
  c.s = -0.04;
  c.v = 20;
  race.step({});
  assert.ok(c.line > 0 && c.line < 1 / 120);
  assert.equal(c.laps.length, 0);
  const s = c.s;
  race.reset();
  assert.equal(c.s, s);
  drive(race, 145, () => c.laps.length > 0);
  assert.equal(c.lastValid, false);
  assert.equal(c.best, Infinity);
  assert.equal(race.newBest, null);
  c.d = 9;
  race.step({ gas: 1 });
  assert.equal(c.invalid, true);
  drive(race, 145, () => c.laps.length > 1);
  assert.equal(c.laps.length, 2);
  assert.equal(race.newBest, null);
});

test('contacts are resolved across the start line and do not move the timing beam', async () => {
  const race = await fixture();
  race.cars = [race.player, race.cars[0]];
  const [a, b] = race.cars;
  a.s = 0.4;
  b.s = race.length - 3.4;
  a.d = b.d = 0;
  a.v = 12;
  b.v = 33;
  race.contacts();
  assert.ok(b.v < a.v);
  assert.equal(a.s, 0.4);
  assert.equal(b.s, race.length - 3.4);
  assert.ok(race.hit > 0);
  b.s = race.length - 0.4;
  b.d = 0.3;
  race.contacts();
  assert.ok(Math.abs(a.d - b.d) > 1.9);
});

test('steering, acceleration, braking and shifts respond without assists', async () => {
  const race = await fixture(0, 0, { trial: true, assist: 0 });
  drive(race, 5);
  const peak = race.player.v;
  assert.ok(peak > 26 && race.player.gear > 1);
  drive(race, 0.35, () => false, { steer: -1 });
  assert.ok(race.player.d < -0.18);
  drive(race, 5, () => false, { brake: 1 });
  assert.equal(race.player.v, 0);
  assert.equal(race.player.gear, 1);
});

test('replay retains the latest 90 seconds, interpolates and never mutates live state', async () => {
  const { Replay } = await import('../src/replay.mjs');
  const race = await fixture(1, 0, { trial: true });
  const tape = new Replay(race);
  for (let i = 0; i < 120 * 105; i++) {
    race.step({ gas: 1 });
    tape.record();
  }
  assert.ok(Math.abs(tape.end - tape.start - 90) < 1e-6);
  const s = race.player.s;
  const a = tape.at(tape.start).player.s,
    b = tape.at(tape.start + 0.05).player.s;
  assert.ok(Math.abs(tape.at(tape.start + 0.025).player.s - (a + b) / 2) < 0.001);
  assert.equal(s, race.player.s);
});

test('Sport does not win by riding the barriers with the accelerator held', async () => {
  for (const car of [0, 1])
    for (const layout of [0, 1]) {
      const race = await fixture(car, layout, { laps: 2, assist: 1, skill: 1 });
      drive(race, 285);
      assert.ok(race.place > 1);
      assert.equal(race.player.best, Infinity);
    }
});

test('rivals can drive around a stalled player', async () => {
  for (const car of [0, 1])
    for (const layout of [0, 1]) {
      const race = await fixture(car, layout, { laps: 2, skill: 0 });
      const finished = () => race.cars.every((c) => c === race.player || c.done > 0);
      drive(race, 300, finished, {});
      assert.ok(finished(), 'Rivals blocked behind stalled car');
    }
});

test('sequential mode holds the limiter and rejects unsafe downshifts', async () => {
  for (const car of [0, 1]) {
    const r = await fixture(car, 0, { manual: true, trial: true });
    const c = r.player;
    drive(r, 4);
    assert.equal(c.gear, 1);
    assert.ok(Math.abs(c.v - r.spec.gears[0]) < 0.15);
    r.shiftBy(1);
    r.shiftBy(1);
    assert.equal(c.gear, 2);
    drive(r, 0.9);
    r.shiftBy(-1);
    assert.equal(c.gear, 2);
    drive(r, 1.5, () => false, { brake: 1 });
    r.shiftBy(-1);
    assert.equal(c.gear, 1);
  }
});
