import { View } from './view.mjs';
import { Powertrain } from './audio.mjs';
import { buildTrack } from './track.js';
import { Session, STEP, specs, clamp, drivers } from './sim.mjs';
import { Replay } from './replay.mjs';
import { $, show, fmt, layouts, cams, assist, mapDraw, Hud } from './hud.mjs';

const colors = [
  [
    ['Ice white', '#e8ebee'],
    ['Guards red', '#d21c21'],
    ['Racing yellow', '#ffbd1e'],
    ['Shark blue', '#1463c4'],
    ['Jet black', '#191b22'],
  ],
  [
    ['Racing green', '#006958'],
    ['Liquid silver', '#aab9b8'],
    ['Ultramarine', '#193e8a'],
    ['Garnet', '#9d1226'],
    ['Graphite', '#252930'],
  ],
];
const memory = new Map();
function read(key) {
  if (memory.has(key)) return memory.get(key);
  try {
    return JSON.parse(localStorage.getItem('apex-hour.v1.' + key));
  } catch {
    return null;
  }
}
function write(key, value) {
  memory.set(key, value);
  try {
    localStorage.setItem('apex-hour.v1.' + key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
const opts = {
  car: 0,
  layout: 0,
  trial: false,
  laps: 3,
  skill: 1,
  assist: 1,
  guide: true,
  ghost: true,
  low: false,
  sound: true,
  mph: true,
  manual: false,
  paints: [0, 0],
};
const saved = read('prefs') || {};
for (const k of Object.keys(opts))
  if (typeof opts[k] === 'boolean' && typeof saved[k] === 'boolean') opts[k] = saved[k];
for (const [k, allowed] of Object.entries({
  car: [0, 1],
  layout: [0, 1],
  laps: [1, 3, 5],
  skill: [0, 1, 2],
  assist: [0, 1, 2],
})) {
  if (allowed.includes(saved[k])) opts[k] = saved[k];
}
if (
  Array.isArray(saved.paints) &&
  saved.paints.length === 2 &&
  saved.paints.every((i) => Number.isInteger(i) && i >= 0 && i < 5)
)
  opts.paints = saved.paints;
const settings = () => ({ ...opts, paint: colors[opts.car][opts.paints[opts.car]][1] });
const recordKey = (layout = opts.layout) => [opts.car, layout, opts.assist].join('-');
function personal(layout = opts.layout) {
  const data = read(recordKey(layout));
  return data &&
    Number.isFinite(data.time) &&
    Array.isArray(data.samples) &&
    data.samples.length > 1 &&
    data.samples.every((p) => Array.isArray(p) && p.length === 5 && p.every(Number.isFinite))
    ? data
    : null;
}
const audio = new Powertrain(),
  hud = new Hud(),
  panel = $('panel'),
  keys = new Set();
const tracks = [buildTrack(null, 0), buildTrack(null, 1)];
const on = (id, fn) => $(id).addEventListener('click', fn);
let view,
  race,
  replay,
  tape,
  phase = 'load',
  mode = 0,
  count = 0,
  prevTime = 0,
  acc = 0,
  dirty = 0,
  gamepad = null;
let entered = '',
  oldButtons = [],
  replayMode = 3,
  playing = true,
  touch = new Map(),
  digitalSteering = 0;
let replayOrigin = 'result',
  rendererSlow = 0,
  pausedAt = 0;
const title = () => specs[opts.car].name;
function screen(name) {
  phase = name;
  for (const id of ['garage', 'photo', 'load', 'hud', 'replay']) show(id, name === id);
  $('screen').classList.toggle('driving', name === 'hud' || name === 'pause' || name === 'replay');
}
function paintUi() {
  $('model').textContent = title();
  $('manufacturer').textContent = specs[opts.car].make;
  const specsUi = opts.car
    ? [
        ['Engine', '1.6 L V6 hybrid'],
        ['Gears', '8-speed'],
        ['Mass', '798 kg'],
      ]
    : [
        ['Engine', '4.0 L flat-six'],
        ['Gears', '6-speed'],
        ['Mass', '1,260 kg'],
      ];
  $('specs').innerHTML = specsUi
    .map(([k, v]) => '<div><small>' + k + '</small><strong>' + v + '</strong></div>')
    .join('');
  const paints = $('paints');
  paints.replaceChildren();
  colors[opts.car].forEach(([name, paint], i) => {
    const b = document.createElement('button');
    b.style.setProperty('--paint', paint);
    b.title = name;
    b.setAttribute('aria-label', name);
    b.setAttribute('aria-pressed', i === opts.paints[opts.car]);
    b.onclick = () => {
      opts.paints[opts.car] = i;
      refresh(true);
    };
    paints.append(b);
  });
  [...$('page').children].forEach((b, i) => b.classList.toggle('active', opts.car === i));
  $('course').textContent = layouts[opts.layout];
  mapDraw($('mini'), tracks[opts.layout])();
  $('session').textContent = opts.trial
    ? 'Time trial'
    : opts.laps + ' lap' + (opts.laps === 1 ? '' : 's') + ' · Race';
  $('start').firstChild.textContent = opts.trial ? 'Drive ' : 'Race ';
  $('audio')
    .querySelector('use')
    .setAttribute('href', opts.sound ? '#sound' : '#mute');
  $('audio').setAttribute('aria-pressed', opts.sound);
}
function refresh(rebuild = false) {
  write('prefs', opts);
  paintUi();
  if (rebuild) {
    view.showroom(settings());
    dirty = 0;
  }
}
function close() {
  panel.close();
  entered = '';
  document.activeElement?.blur();
}
function garage() {
  close();
  audio.quiet();
  screen('garage');
  race = null;
  tape = null;
  replay = null;
  view.targetYaw = 1.03;
  view.targetZoom = 1;
  view.targetEl = 0.205;
  refresh(true);
}
function swap() {
  opts.car = 1 - opts.car;
  refresh(true);
}
function photo() {
  $('photo').classList.remove('hide');
  screen('photo');
  dirty = 0.65;
}
function back() {
  if (panel.open) {
    if (entered === 'pause') resume();
    else if (entered === 'result') garage();
    else if (phase === 'pause') pauseMenu();
    else close();
  } else if (phase === 'photo') {
    view.pair(false);
    screen('garage');
    view.targetZoom = 1;
    view.targetEl = 0.205;
    view.targetYaw = 1.03;
    dirty = 0.65;
  } else if (phase === 'hud') pause();
  else if (phase === 'replay') exitReplay();
}
function menu(key, name, content, actions) {
  entered = key;
  $('inner').innerHTML =
    '<button class="close" aria-label="Close"><svg><use href="#close"/></svg></button><h2>' +
    name +
    '</h2>' +
    content;
  if (!panel.open) panel.showModal();
  $('inner').querySelector('.close').onclick = back;
  $('inner')
    .querySelectorAll('[data-act]')
    .forEach((b) => (b.onclick = actions[b.dataset.act]));
  const contentRoot = $('inner');
  const focus =
    contentRoot.querySelector('.selected') ||
    contentRoot.querySelector('.primary') ||
    contentRoot.querySelector('.option,.choice');
  focus?.focus({ preventScroll: true });
}
const choice = (id, name, note, selected = false) =>
  '<button class="choice ' +
  (selected ? 'selected' : '') +
  '" data-act="' +
  id +
  '"><span><b>' +
  name +
  '</b>' +
  (note ? '<small>' + note + '</small>' : '') +
  '</span>' +
  (selected ? '✓' : '<svg><use href="#chev"/></svg>') +
  '</button>';
const line = (a, b) => '<div class="line"><span>' + a + '</span><b>' + b + '</b></div>';
const option = (id, label, value, note = '') =>
  '<button class="option" data-act="' +
  id +
  '"><span>' +
  label +
  (note ? '<small>' + note + '</small>' : '') +
  '</span><span>' +
  value +
  ' ›</span></button>';
const primary = (id, label) => '<button class="primary" data-act="' + id + '">' + label + '</button>';
function courses() {
  const actions = {};
  const choices = tracks
    .map((track, i) => {
      actions[i] = () => {
        opts.layout = i;
        refresh();
        close();
      };
      const best = personal(i);
      return choice(
        i,
        layouts[i],
        (track.length / 1000).toFixed(2) +
          ' km  ·  ' +
          (i ? 'Counterclockwise' : 'Clockwise') +
          '  ·  ' +
          (best ? fmt(best.time) : 'No lap yet'),
        opts.layout === i,
      );
    })
    .join('');
  menu(
    'layout',
    'Circuit',
    choices + '<p>McDowell Raceway, Arizona · Best clean lap per car, layout and assist level.</p>',
    actions,
  );
}
function eventMenu() {
  const actions = {};
  let choices = [1, 3, 5]
    .map((n) => {
      actions[n] = () => {
        opts.trial = false;
        opts.laps = n;
        refresh();
        close();
      };
      return choice(
        n,
        n + ' lap' + (n === 1 ? '' : 's'),
        '8 cars  ·  ' + ['Club', 'Sport', 'Expert'][opts.skill] + ' rivals',
        !opts.trial && n === opts.laps,
      );
    })
    .join('');
  actions.trial = () => {
    opts.trial = true;
    refresh();
    close();
  };
  choices += choice('trial', 'Time trial', 'Unlimited laps  ·  Chase your best clean lap', opts.trial);
  menu('event', 'Session', choices, actions);
}
function preferences() {
  const values = {
    manual: opts.manual ? 'Sequential' : 'Automatic',
    assist: assist[opts.assist],
    skill: ['Club', 'Sport', 'Expert'][opts.skill],
    guide: opts.guide ? 'On' : 'Off',
    ghost: opts.ghost ? 'On' : 'Off',
    low: opts.low ? 'Performance' : 'High',
    mph: opts.mph ? 'MPH' : 'KM/H',
  };
  const note = [
    'Full steering and braking control',
    'Steering assistance, manual braking',
    'Steering and braking help. Hold the throttle.',
  ][opts.assist];
  const items = [
    ['assist', 'Driving assists', note],
    ['manual', 'Shifting'],
    ['skill', 'Rival pace'],
    ['guide', 'Braking guide'],
    ['ghost', 'Time trial ghost'],
    ['low', 'Graphics'],
    ['mph', 'Speed units'],
  ];
  const actions = { ok: close };
  const html = items
    .map(([key, label, desc]) => {
      actions[key] = () => {
        opts[key] = typeof opts[key] === 'boolean' ? !opts[key] : (opts[key] + 1) % 3;
        refresh(key === 'low');
        preferences();
        $('inner')
          .querySelector('[data-act="' + key + '"]')
          .focus();
      };
      return option(key, label, values[key], desc);
    })
    .join('');
  menu('settings', 'Settings', html + primary('ok', 'Done'), actions);
}
function controls() {
  const html = [
    ['Accelerate', 'W / ↑  ·  R2'],
    ['Brake', 'S / ↓  ·  L2'],
    ['Steer', 'A D / ← →  ·  Left stick'],
    ['Shift down / up', 'Q E  ·  L1 R1'],
    ['Camera', 'C  ·  Y / △'],
    ['Look back', 'B  ·  R3'],
    ['Recover', 'R  ·  X / □'],
    ['Pause', 'Esc / P  ·  Start'],
    ['Sound / Full screen', 'M / F'],
  ]
    .map((row) => line(...row))
    .join('');
  menu(
    'controls',
    'Controls',
    html +
      '<p>Brake for the red line and accelerate on green. Leaving the circuit or recovering invalidates the lap. For help with steering and braking, choose Guided in Settings.</p>' +
      primary('ok', 'Got it'),
    { ok: back },
  );
}
function toggleSound() {
  opts.sound = !opts.sound;
  audio.enabled = opts.sound;
  if (opts.sound) audio.unlock();
  else audio.quiet();
  write('prefs', opts);
  paintUi();
  if (phase === 'hud') race.message(opts.sound ? 'Sound on' : 'Sound off');
}
async function fullscreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {}
}
function clearInput() {
  keys.clear();
  touch.clear();
  digitalSteering = 0;
  document.querySelectorAll('.down').forEach((b) => b.classList.remove('down'));
}
function fail(e) {
  console.error(e);
  audio.quiet();
  screen('load');
  $('loadText').textContent =
    'Could not start  /  ' + e.message + '  ·  Open in a WebGL 2 browser with hardware acceleration enabled.';
}
async function start() {
  close();
  clearInput();
  audio.unlock();
  screen('load');
  $('loadText').textContent = 'Loading ' + layouts[opts.layout];
  await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  try {
    const o = settings();
    race = new Session(tracks[o.layout], { ...o, ghost: personal() });
    replay = new Replay(race);
    hud.bind(race);
    view.circuit(o, race);
    show('shifters', opts.manual);
    count = 3.2;
    mode = 0;
    acc = 0;
    rendererSlow = 0;
    view.drive(race, 1, mode, false, count);
    hud.update(race, count, opts, gamepad);
    prevTime = performance.now();
    screen('hud');
    if (document.hidden) pause();
  } catch (e) {
    fail(e);
  }
}
function pause() {
  if (phase !== 'hud') return;
  clearInput();
  audio.quiet();
  phase = 'pause';
  pausedAt = race.time;
  pauseMenu();
}
function pauseMenu() {
  menu(
    'pause',
    'Paused',
    line(layouts[opts.layout], assist[opts.assist]) +
      line('Session best', fmt(race.player.best)) +
      (pausedAt > 1 ? choice('watch', 'Instant replay') : '') +
      choice('help', 'Controls') +
      choice('restart', 'Restart session') +
      choice('quit', 'Back to garage') +
      primary('resume', 'Resume'),
    {
      watch: watchReplay,
      help: controls,
      restart: start,
      quit: garage,
      resume,
    },
  );
}
function resume() {
  close();
  clearInput();
  phase = 'hud';
  prevTime = performance.now();
  view.follow = null;
}
function result() {
  phase = 'result';
  audio.quiet();
  const c = race.player;
  const rows = race.order
    .map(
      (b, i) =>
        '<div class="line ' +
        (b === c ? 'you' : '') +
        '"><span>' +
        (i + 1) +
        '  ·  ' +
        drivers[b.id] +
        '</span><b>' +
        (b.done ? fmt(b.done) : Math.max(1, Math.ceil(race.length * race.laps - b.s)) + ' m left') +
        '</b></div>',
    )
    .join('');
  menu(
    'result',
    race.place === 1 ? 'Victory' : 'Finish  /  P' + race.place,
    rows +
      line('Best clean lap', fmt(c.best)) +
      choice('watch', 'Replay') +
      choice('quit', 'Garage') +
      primary('restart', 'Race again'),
    { watch: watchReplay, quit: garage, restart: start },
  );
}
function watchReplay() {
  replayOrigin = phase;
  $('exitReplay').textContent = phase === 'pause' ? 'Back' : 'Results';
  close();
  screen('replay');
  $('seek').min = replay.start;
  $('seek').max = replay.end;
  tape = Math.max(replay.start, replay.end - 16);
  playing = true;
  replayMode = 3;
  $('play').textContent = 'Pause';
  view.follow = null;
  dirty = 1;
}
function exitReplay() {
  screen('hud');
  view.follow = null;
  view.drive(race, 1, mode, false, count);
  if (replayOrigin === 'pause') {
    phase = 'pause';
    pauseMenu();
  } else result();
}
function capture() {
  if (phase === 'photo') view.frame(1, true);
  else if (phase === 'replay') view.drive(replay.at(tape), 1, replayMode, false, 0, true);
  else return;
  const name = view.partner ? 'Lineup' : opts.car ? 'AMR24' : '911-GT3-Cup';
  $('screen').toBlob((blob) => {
    if (!blob) return;
    const link = document.createElement('a');
    link.download = 'Apex-Hour-' + name + '.png';
    link.href = URL.createObjectURL(blob);
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  });
}
function togglePlayback() {
  if (tape >= replay.end) tape = replay.start;
  playing = !playing;
  $('play').textContent = playing ? 'Pause' : 'Play';
}
function camera() {
  const options = [0, 1, 4, 2];
  if (phase === 'replay') {
    const modes = [3, ...options];
    replayMode = modes[(modes.indexOf(replayMode) + 1) % modes.length];
    dirty = 1;
  } else if (phase === 'hud') {
    mode = options[(options.indexOf(mode) + 1) % options.length];
    race.message(!opts.car && mode === 4 ? 'Cockpit' : cams[mode], 1.15);
  }
  view.follow = null;
}
for (const [id, fn] of Object.entries({
  prev: swap,
  next: swap,
  inspect: photo,
  exitPhoto: back,
  settings: preferences,
  controls,
  fullscreen,
  layout: courses,
  event: eventMenu,
  start,
  stop: pause,
  audio: toggleSound,
  changeCam: camera,
  reCam: camera,
  savePhoto: capture,
  saveReplay: capture,
  downshift: () => race?.shiftBy(-1),
  upshift: () => race?.shiftBy(1),
  play: togglePlayback,
  exitReplay,
}))
  on(id, fn);
$('seek').oninput = () => {
  tape = Number($('seek').value);
  dirty = 1;
};
panel.oncancel = (e) => {
  e.preventDefault();
  back();
};
panel.addEventListener('click', (e) => {
  if (e.target === panel && entered !== 'result') back();
});
if (!document.fullscreenEnabled) show('fullscreen', false);
$('shots').addEventListener('click', (e) => {
  const n = Number(e.target.dataset.shot);
  if (!Number.isInteger(n)) return;
  const other = 1 - opts.car;
  view.pair(n === 4, colors[other][opts.paints[other]][1]);
  if (n === 4) {
    view.targetYaw = 0;
    view.targetEl = 0.178;
    view.targetZoom = 1;
    dirty = 0.7;
    return;
  }
  const a = view.camera.aspect,
    k = Math.min(a * (a < 1 ? 0.9 : 0.73), 1.5),
    face = Math.max(0.62, k * 0.74);
  view.targetYaw = [0, Math.PI / 2, Math.PI, 0][n];
  view.targetEl = n === 3 ? 1.56 : 0.15;
  view.targetZoom = [face, 1.08, face, Math.max(0.52, k * 1.26)][n];
  dirty = 0.8;
});

let drag = null;
$('screen').onpointerdown = (e) => {
  if (!['garage', 'photo'].includes(phase)) return;
  drag = [e.clientX, e.clientY, view.targetYaw, view.targetEl];
  $('screen').setPointerCapture(e.pointerId);
};
$('screen').onpointermove = (e) => {
  if (!drag) return;
  view.targetYaw = drag[2] + (e.clientX - drag[0]) * 0.008;
  view.targetEl = clamp(drag[3] + (e.clientY - drag[1]) * 0.006, 0.018, 1.55);
  dirty = 0.72;
};
$('screen').onlostpointercapture = () => {
  drag = null;
};
$('screen').onwheel = (e) => {
  if (phase !== 'photo' && phase !== 'garage') return;
  if (phase === 'garage') photo();
  view.targetZoom = clamp(view.targetZoom * Math.exp(e.deltaY * 0.0008), 0.45, 2.05);
  dirty = 0.7;
};
document.querySelectorAll('[data-key]').forEach((b) => {
  b.onpointerdown = (e) => {
    b.setPointerCapture(e.pointerId);
    touch.set(e.pointerId, b.dataset.key);
    b.classList.add('down');
  };
  b.onlostpointercapture = (e) => {
    touch.delete(e.pointerId);
    b.classList.remove('down');
  };
});
window.addEventListener('keydown', (e) => {
  if (phase === 'load' || e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.code === 'Escape') {
    e.preventDefault();
    if (!e.repeat) back();
    return;
  }
  if (panel.open) {
    if (!e.repeat && e.code === 'KeyP' && entered === 'pause') resume();
    return;
  }
  keys.add(e.code);
  if (e.repeat) return;
  if (e.code === 'KeyF') fullscreen();
  else if (e.code === 'KeyM') toggleSound();
  else if (e.code === 'KeyC') camera();
  else if (phase === 'garage') {
    if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') swap();
    else if (e.code === 'Enter' && document.activeElement.tagName !== 'BUTTON') start();
  } else if ((phase === 'photo' || phase === 'replay') && e.code === 'KeyG') capture();
  else if (phase === 'photo' && e.code === 'KeyH') $('photo').classList.toggle('hide');
  else if (phase === 'hud') {
    if (e.code === 'KeyP') pause();
    if (e.code === 'KeyR') race.reset();
    if (e.code === 'KeyQ') race.shiftBy(-1);
    if (e.code === 'KeyE') race.shiftBy(1);
  } else if (phase === 'replay' && e.code === 'Space') {
    e.preventDefault();
    togglePlayback();
  }
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => {
  clearInput();
  pause();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    clearInput();
    pause();
  }
});
window.addEventListener('resize', () => {
  view?.resize();
  dirty = 0.6;
  if (phase === 'pause' || phase === 'result') view.drive(race, 1, mode, false, count);
});
$('screen').addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
  fail(new Error('Graphics context lost. Reload the game.'));
});

let padsDenied = false;
function pad() {
  if (padsDenied) return;
  try {
    gamepad = Array.from(navigator.getGamepads?.() || []).find((g) => g?.connected && g.mapping === 'standard');
  } catch {
    gamepad = null;
    padsDenied = true;
    return;
  }
  if (!gamepad) {
    oldButtons = [];
    return;
  }
  const buttons = gamepad.buttons.map((b) => b.pressed);
  const hit = (i) => buttons[i] && !oldButtons[i];
  if (hit(9)) {
    if (phase === 'hud') pause();
    else if (phase === 'garage' && !panel.open) start();
    else back();
  } else if (hit(1)) back();
  else if (panel.open) {
    const all = [...$('inner').querySelectorAll('[data-act]')];
    const current = all.indexOf(document.activeElement);
    if (hit(0)) document.activeElement.click();
    else if (hit(12) || hit(13)) all[(current + (hit(12) ? -1 : 1) + all.length) % all.length]?.focus();
  } else if (phase === 'garage') {
    if (hit(14) || hit(15)) swap();
    if (hit(0)) start();
    else if (hit(2)) eventMenu();
    else if (hit(3)) courses();
  } else {
    if (hit(3)) camera();
    if (phase === 'hud') {
      if (hit(2)) race.reset();
      if (hit(4)) race.shiftBy(-1);
      if (hit(5)) race.shiftBy(1);
    }
    if (hit(0) && phase === 'replay') togglePlayback();
  }
  oldButtons = buttons;
}
function input(dt) {
  const pressed = (k) => keys.has(k) || [...touch.values()].includes(k);
  const axis = gamepad?.axes[0] || 0;
  const analog = Math.sign(axis) * Math.pow(clamp((Math.abs(axis) - 0.105) / 0.895, 0, 1), 1.36);
  const digital =
    Number(pressed('ArrowRight') || pressed('KeyD')) - Number(pressed('ArrowLeft') || pressed('KeyA'));
  digitalSteering += (digital - digitalSteering) * (1 - Math.exp(-dt * (digital ? (opts.car ? 4.75 : 9) : 16)));
  return {
    gas: pressed('KeyW') || pressed('ArrowUp') ? 1 : gamepad?.buttons[7]?.value || 0,
    brake: pressed('KeyS') || pressed('ArrowDown') ? 1 : gamepad?.buttons[6]?.value || 0,
    steer: Math.abs(analog) > 0.02 ? analog : digitalSteering,
    behind: pressed('KeyB') || gamepad?.buttons[11]?.pressed,
  };
}
function animate(now) {
  const raw = Math.max(0, (now - prevTime) / 1000),
    dt = Math.min(0.12, raw);
  prevTime = now;
  if (phase !== 'load') pad();
  if ((phase === 'garage' || phase === 'photo') && dirty > 0) {
    view.frame(dt, phase === 'photo');
    dirty -= dt;
  } else if (phase === 'replay' && (playing || dirty > 0)) {
    if (playing) tape = Math.min(replay.end, tape + dt);
    if (tape >= replay.end && playing) {
      playing = false;
      $('play').textContent = 'Play';
    }
    $('seek').value = tape;
    view.drive(replay.at(tape), dt, replayMode, false, 0, true);
    dirty = 0;
  } else if (phase === 'hud') {
    const i = input(dt);
    if (count > 0) count = Math.max(0, count - dt);
    else {
      acc += dt;
      while (acc >= STEP && !race.finished) {
        race.step(i);
        replay.record();
        acc -= STEP;
      }
      if (race.newBest) {
        const ok = write(recordKey(), race.newBest);
        race.message(
          ok ? 'Personal best  /  ' + fmt(race.newBest.time) : 'Best lap this session  /  storage unavailable',
        );
        race.newBest = null;
      }
    }
    if (raw > 0.024) rendererSlow++;
    else rendererSlow = Math.max(0, rendererSlow - 2);
    if (rendererSlow > 60 && view.scale > 0.68) {
      view.scale *= 0.84;
      view.resize();
      rendererSlow = 0;
    }
    audio.run(race);
    view.drive(race, dt, mode, i.behind, count);
    hud.update(race, count, opts, gamepad);
    if (race.finished) result();
  }
  requestAnimationFrame(animate);
}
async function boot() {
  audio.enabled = opts.sound;
  await document.fonts.ready;
  view = new View($('screen'));
  garage();
  requestAnimationFrame(animate);
}
boot().catch(fail);
