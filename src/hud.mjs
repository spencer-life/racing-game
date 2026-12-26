import { clamp, drivers, mix } from './sim.mjs';
export const $ = (s) => document.getElementById(s);
export const show = (id, on) => ($(id).hidden = !on);
export const fmt = (t) => {
  if (!Number.isFinite(t)) return '–:––.–––';
  const ms = Math.round(1000 * t);
  return (
    Math.floor(ms / 60000) +
    ':' +
    String(Math.floor(ms / 1000) % 60).padStart(2, '0') +
    '.' +
    String(ms % 1000).padStart(3, '0')
  );
};
export const layouts = ['McDowell GP', 'McDowell Sprint'];
export const cams = ['Chase', 'Close chase', 'Bumper', 'Trackside', 'T-cam'];
export const assist = ['Pro', 'Sport', 'Guided'];
export function mapDraw(canvas, track) {
  const w = canvas.width,
    h = canvas.height,
    ctx = canvas.getContext('2d');
  const path = Array.from({ length: 260 }, (_, i) => track.at((i * track.length) / 260));
  const xs = path.map((p) => p.x),
    zs = path.map((p) => p.z);
  const x1 = Math.min(...xs),
    x2 = Math.max(...xs),
    z1 = Math.min(...zs),
    z2 = Math.max(...zs);
  const scale = 0.87 * Math.min(w / (x2 - x1), h / (z2 - z1));
  const point = ({ x, z }) => [(x - (x1 + x2) / 2) * scale + w / 2, (z - (z1 + z2) / 2) * scale + h / 2];
  const pen = new Path2D();
  path.forEach((p) => pen.lineTo(...point(p)));
  pen.closePath();
  return (cars = [], player = null) => {
    ctx.clearRect(0, 0, w, h);
    ctx.lineJoin = 'round';
    ctx.lineWidth = player ? 14 : 9;
    ctx.strokeStyle = '#131720a8';
    ctx.stroke(pen);
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = player ? 7 : 5;
    ctx.stroke(pen);
    const dot = (s, color, r) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(...point(track.at(s)), r, 0, 2 * Math.PI);
      ctx.fill();
      ctx.strokeStyle = '#10131b';
      ctx.lineWidth = 2;
      ctx.stroke();
    };
    dot(0, '#ff512b', player ? 6 : 7);
    for (const c of cars) if (c !== player) dot(c.s, '#fff', 8);
    if (player) dot(player.s, '#ff4c29', 13);
  };
}
function gap(ghost, s) {
  const samples = ghost.samples;
  let lo = 0,
    hi = samples.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (samples[mid][1] > s) hi = mid;
    else lo = mid;
  }
  const a = samples[lo],
    b = samples[hi];
  return mix(a[0], b[0], clamp((s - a[1]) / (b[1] - a[1] || 1), 0, 1));
}
const set = (id, v) => {
  if ($(id).textContent !== String(v)) $(id).textContent = v;
};
export class Hud {
  constructor() {
    this.draw = () => {};
    this.nextUpdate = 0;
    this.order = '';
  }
  bind(race) {
    this.draw = mapDraw($('map'), race.track);
    this.nextUpdate = 0;
    this.order = '';
    this.status = '';
    $('tower').innerHTML = '';
  }
  update(race, count, options, gamepad) {
    const c = race.player;
    set('clock', fmt(c.done ? c.laps.at(-1) : race.clock));
    set('best', fmt(Math.min(race.ghost?.time ?? Infinity, c.best)));
    set('speed', Math.round(c.v * (options.mph ? 2.23694 : 3.6)));
    set('units', options.mph ? 'MPH' : 'KM/H');
    set('gear', c.gear);
    const load = c.rpm / race.spec.rpm;
    const fill = $('meter').firstElementChild;
    fill.style.transform = 'scaleX(' + load + ')';
    fill.style.background = load > 0.9 ? '#ff4c29' : '#fff';
    $('gas').style.transform = 'scaleX(' + c.gas + ')';
    $('brake').style.transform = 'scaleX(' + c.brake + ')';
    const grid = count > 0 || race.time < 1.1;
    show('lights', grid);
    if (grid) {
      const bulbs = $('lights').firstElementChild;
      bulbs.hidden = count <= 0;
      for (let i = 0; i < 5; i++) bulbs.children[i].classList.toggle('on', count < (5 - i) * 0.62 + 0.1);
      set(
        'goText',
        count <= 0
          ? 'GO'
          : gamepad
            ? 'Hold R2 to accelerate'
            : matchMedia('(pointer:coarse)').matches
              ? 'Hold gas'
              : 'Hold W or ↑ to accelerate',
      );
    }
    if (race.time < this.nextUpdate && !grid) return;
    this.nextUpdate = race.time + 0.075;
    this.draw(race.cars, c);
    const order = race.order,
      place = order.indexOf(c) + 1;
    const status = place + '-' + c.laps.length;
    if (this.status !== status) {
      this.status = status;
      $('status').innerHTML =
        (race.trial ? '' : '<div><small>Pos</small><strong>' + place + '<em>/ 8</em></strong></div>') +
        '<div><small>' +
        (race.trial ? 'Time trial' : 'Lap') +
        '</small><strong>' +
        Math.min(race.laps, 1 + c.laps.length) +
        (race.trial ? '' : '<em>/ ' + race.laps + '</em>') +
        '</strong></div>';
    }
    if (!race.trial) {
      const html = order
        .slice(Math.min(4, Math.max(0, place - 2)), Math.min(4, Math.max(0, place - 2)) + 4)
        .map((b) => {
          const dist = Math.round(Math.abs(b.s - c.s));
          return (
            '<div class="' +
            (b === c ? 'you' : '') +
            '"><b>' +
            (order.indexOf(b) + 1) +
            '</b>' +
            drivers[b.id] +
            '<span>' +
            (b === c ? '' : b.done ? 'FIN' : dist + ' m') +
            '</span></div>'
          );
        })
        .join('');
      if (this.order !== html) {
        $('tower').innerHTML = html;
        this.order = html;
      }
    }
    let message = race.banner?.end > race.time ? race.banner.text : '';
    if (!message && c.split?.until > race.time) message = 'S' + c.split.sector + '   /   ' + fmt(c.split.time);
    set('banner', message);
    show('banner', !!message && !grid);
    let delta = '',
      color = '#fff';
    if (c.invalid) {
      delta = 'Invalid lap';
      color = '#ff8066';
    } else if (c.line !== null && race.ghost && race.clock > 1) {
      const diff = race.clock - gap(race.ghost, c.s % race.length);
      delta = (diff > 0 ? '+' : '') + diff.toFixed(3);
      color = diff > 0 ? '#ff8d6e' : '#74ebbb';
    }
    set('delta', delta);
    $('delta').style.color = color;
    let cue = '';
    if (!grid) {
      const near = race.cars.find(
        (b) => b !== c && Math.abs(race.gap(c, b)) < race.spec.len && Math.abs(c.d - b.d) < 3.4,
      );
      if (c.off) cue = 'Off track';
      else if (options.guide && c.v > c.target + 1 && race.assist !== 2) cue = 'Brake';
      else if (race.manual && load > 0.96 && c.gear < race.spec.gears.length) cue = 'Shift up';
      else if (near) cue = near.d < c.d ? '‹ Car left' : 'Car right ›';
      else if (c.draft > 0.52) cue = 'Slipstream';
    }
    set('cue', cue);
  }
}
