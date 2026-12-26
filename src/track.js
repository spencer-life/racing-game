import * as THREE from 'three';

/* APEX HOUR · McDowell Raceway. X east, -Z north. Positions in metres. */
export function buildTrack(scene, layout = 0) {
  // Periodic cubic B-spline cages [x, z, elevation]. Pit straight is level.
  const grandPrix = [
    [0, 0, 0],
    [0, -176, 0],
    [0, -320, 0],
    [120, -320, 6],
    [198, -281, 8],
    [285, -327, 9],
    [381, -447, 13],
    [639, -447, 14],
    [738, -411, 12],
    [738, -305, 9],
    [610, -247, 6],
    [592, -142, 5],
    [780, -70, 2],
    [769, 101, 0],
    [644, 180, -2],
    [557, 150, -3],
    [532, 38, -4],
    [484, -37, -5],
    [350, -75, -6],
    [309, 32, -4],
    [409, 165, -1],
    [427, 306, 2],
    [254, 336, 3],
    [160, 264, 3],
    [0, 264, 0],
    [0, 176, 0],
  ];
  const sprint = [
    [0, 0, 0],
    [0, -172, 0],
    [0, -301, 0],
    [-117, -355, 5],
    [-283, -310, 6],
    [-399, -360, 12],
    [-504, -360, 13],
    [-504, -255, 12],
    [-405, -134, 7],
    [-210, -177, 2],
    [-192, -21, -2],
    [-307, 24, -4],
    [-425, 172, -3],
    [-272, 285, -2],
    [-128, 282, 0],
    [0, 242, 0],
    [0, 172, 0],
  ];
  const points = layout ? sprint : grandPrix;
  const n = points.length,
    width = 15;
  // Sample derivatives on the spline, then remap by horizontal arc length once.
  // Constant-time at() avoids nearest-point searches for physics and opponents.
  function evaluate(t) {
    const i = Math.floor(t),
      u = t - i,
      v = 1 - u;
    const a = points[(i + n - 1) % n],
      b = points[i % n],
      c = points[(i + 1) % n],
      d = points[(i + 2) % n];
    const pos = (k) =>
      (v * v * v * a[k] +
        (4 - 6 * u * u + 3 * u * u * u) * b[k] +
        (4 - 6 * v * v + 3 * v * v * v) * c[k] +
        u * u * u * d[k]) /
      6;
    const vel = (k) => (v * v * (b[k] - a[k]) + (1 + 2 * u * v) * (c[k] - b[k]) + u * u * (d[k] - c[k])) / 2;
    const acc = (k) => v * (a[k] - 2 * b[k] + c[k]) + u * (b[k] - 2 * c[k] + d[k]);
    const dx = vel(0),
      dz = vel(1),
      speed = Math.hypot(dx, dz);
    return {
      x: pos(0),
      y: pos(2),
      z: pos(1),
      yaw: Math.atan2(dx, -dz),
      curve: (dx * acc(1) - dz * acc(0)) / speed ** 3,
    };
  }
  let length = 0,
    prev = evaluate(0);
  const arc = [0],
    samples = 192;
  for (let i = 1; i <= n * samples; i++) {
    const next = evaluate(i / samples);
    length += Math.hypot(next.x - prev.x, next.z - prev.z);
    arc.push(length);
    prev = next;
  }
  const count = Math.ceil(length * 2);
  const lut = [];
  for (let i = 0, j = 0; i < count; i++) {
    const s = (length * i) / count;
    while (arc[j + 1] < s) j++;
    lut.push(evaluate((j + (s - arc[j]) / (arc[j + 1] - arc[j])) / samples));
  }
  lut.push(lut[0]);
  function at(s) {
    const t = ((((s % length) + length) % length) * count) / length;
    const i = Math.min(count - 1, Math.floor(t)),
      k = t - i,
      a = lut[i],
      b = lut[i + 1];
    let turn = b.yaw - a.yaw;
    if (turn > Math.PI) turn -= 2 * Math.PI;
    else if (turn < -Math.PI) turn += 2 * Math.PI;
    return {
      x: a.x + (b.x - a.x) * k,
      y: a.y + (b.y - a.y) * k,
      z: a.z + (b.z - a.z) * k,
      yaw: a.yaw + turn * k,
      curve: a.curve + (b.curve - a.curve) * k,
    };
  }
  const track = { length, width, at };
  if (!scene) return track;

  const T = THREE,
    { sin, cos, floor, abs, PI, min, max } = Math,
    tau = 2 * PI;
  const root = new T.Group();
  root.name = layout ? 'McDowell Sprint' : 'McDowell Grand Prix';
  scene.add(root);
  let state = layout ? 457119 : 814013;
  const rng = () => (state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 4294967296;
  const between = (a, b) => a + (b - a) * rng(),
    clamp = (v) => min(1, max(0, v));
  function smooth(v) {
    v = clamp(v);
    return v * v * (3 - 2 * v);
  }
  const colors = new Map();
  function tint(hex, value = 1) {
    if (!colors.has(hex)) colors.set(hex, new T.Color(hex).toArray());
    const c = colors.get(hex);
    return value === 1 ? c : [c[0] * value, c[1] * value, c[2] * value];
  }
  const black = 0x171c22,
    cream = 0xf6f5ea,
    red = 0xd92714,
    wine = 0x8f181f;
  // World-space batches. Invariant materials share one draw even across
  // hundreds of trackside details. Static obstructions alone cast shadows.
  const matte = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide });
  function batch() {
    return { p: [], i: [], c: [], uv: [] };
  }
  function finish(b, name, material = matte, cast = false, receive = true) {
    if (!b.i.length) return;
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(b.p, 3));
    g.setAttribute('color', new T.Float32BufferAttribute(b.c, 3));
    if (b.uv.length) g.setAttribute('uv', new T.Float32BufferAttribute(b.uv, 2));
    g.setIndex(b.i);
    g.computeVertexNormals();
    const mesh = new T.Mesh(g, material);
    mesh.name = name;
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    root.add(mesh);
    b.p.length = b.i.length = b.uv.length = b.c.length = 0;
  }
  function push(b, p, c) {
    b.p.push(...p);
    b.c.push(...(typeof c === 'number' ? tint(c) : c));
  }
  function tri(b, a, d, e, c) {
    const j = b.p.length / 3;
    push(b, a, c);
    push(b, d, c);
    push(b, e, c);
    b.i.push(j, j + 1, j + 2);
  }
  function face(b, a, d, e, f, c, uv) {
    const j = b.p.length / 3;
    push(b, a, c);
    push(b, d, c);
    push(b, e, c);
    push(b, f, c);
    b.i.push(j, j + 1, j + 2, j, j + 2, j + 3);
    if (uv) {
      const [u, v, u2, v2] = uv;
      b.uv.push(u, v, u2, v, u2, v2, u, v2);
    }
  }
  const along = (p, x, y = 0, s = 0) => [
    p.x + cos(p.yaw) * x + sin(p.yaw) * s,
    p.y + y,
    p.z + sin(p.yaw) * x - cos(p.yaw) * s,
  ];
  function box(b, p, x, y, s, w, h, l, c) {
    const a = x - w / 2,
      d = x + w / 2,
      e = y - h / 2,
      f = y + h / 2,
      g = s - l / 2,
      k = s + l / 2;
    const u = along(p, a, e, g),
      v = along(p, d, e, g),
      r = along(p, d, f, g),
      t = along(p, a, f, g);
    const U = along(p, a, e, k),
      V = along(p, d, e, k),
      R = along(p, d, f, k),
      P = along(p, a, f, k);
    face(b, u, v, r, t, c);
    face(b, v, V, R, r, c);
    face(b, V, U, P, R, c);
    face(b, U, u, t, P, c);
    face(b, t, r, R, P, c);
    face(b, U, V, v, u, c);
  }
  function canvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c.getContext('2d', { alpha: true });
  }
  function map(ctx, aniso = 4) {
    const t = new T.CanvasTexture(ctx.canvas);
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.colorSpace = T.SRGBColorSpace;
    t.anisotropy = aniso;
    return t;
  }
  // Seamless aggregate. The broad octaves keep some grit in the mip chain.
  function tarmac() {
    const size = 768,
      g = canvas(size, size),
      im = g.createImageData(size, size);
    const field = new Float32Array(size * size);
    for (const [n, scale] of [
      [4, 9],
      [32, 11],
      [128, 14],
      [256, 22],
    ]) {
      const lut = Float32Array.from({ length: n * n }, () => rng() - 0.5),
        mask = n - 1;
      for (let j = 0; j < size; j++) {
        const y = (n * j) / size,
          a = floor(y) * n,
          b = ((floor(y) + 1) & mask) * n,
          t = y - floor(y);
        for (let i = 0; i < size; i++) {
          const x = (n * i) / size,
            k = floor(x),
            l = (k + 1) & mask,
            u = x - k;
          field[j * size + i] +=
            scale *
            ((1 - t) * ((1 - u) * lut[a + k] + u * lut[a + l]) + t * ((1 - u) * lut[b + k] + u * lut[b + l]));
        }
      }
    }
    for (let i = 0; i < field.length; i++) {
      const c = 76 + field[i] + (rng() - 0.5) * 42,
        j = i * 4;
      im.data[j] = c;
      im.data[j + 1] = c + 2;
      im.data[j + 2] = c + 4;
      im.data[j + 3] = 255;
    }
    g.putImageData(im, 0, 0);
    for (let i = 0; i < 1600; i++) {
      g.fillStyle = rng() < 0.6 ? '#37333527' : '#cccecf15';
      g.fillRect(rng() * size, rng() * size, between(0.3, 1.6), between(4, 70));
    }
    for (let j = 0; j < 7; j++) {
      let x = between(50, size - 144),
        y = between(20, size - 140);
      g.beginPath();
      g.moveTo(x, y);
      for (let i = 0; i < 24; i++) g.lineTo((x += between(-4, 10)), (y += between(-3, 6)));
      g.strokeStyle = '#28252365';
      g.lineWidth = 1.2;
      g.stroke();
    }
    const tex = map(g, 12);
    return new T.MeshStandardMaterial({ map: tex, roughness: 0.87, vertexColors: true, side: T.DoubleSide });
  }

  const road = batch(),
    paint = batch(),
    walls = batch(),
    craft = batch();
  const roadMat = tarmac();
  const paintMat = new T.MeshLambertMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  // Smooth corner loads into a darkened sweep of rubber across the asphalt.
  const steps = Math.round(length / 2),
    spacing = length / steps;
  const laps = Math.round(length / 15);
  function band(i) {
    const s = i * spacing,
      p = at(s);
    const line =
      4 * Math.tanh(110 * p.curve) -
      1.65 * Math.tanh(100 * at(s + 84).curve) -
      1.2 * Math.tanh(100 * at(s - 72).curve);
    return { ...p, s, line: min(4.9, max(-4.9, line)) };
  }
  const stations = Array.from({ length: steps + 1 }, (_, i) => band(i));
  const samplesAcross = 12;
  for (let i = 0; i <= steps; i++) {
    const p = stations[i],
      line = p.line;
    for (let j = 0; j <= samplesAcross; j++) {
      const x = width * (j / samplesAcross - 0.5),
        w = abs(x - line);
      const rubber = 0.18 * Math.exp((-w * w) / 6) + 0.12 * Math.exp(-((w - 0.9) ** 2) / 0.4);
      const brightness = 0.94 - rubber + 0.075 * smooth((abs(x) - 5) / 2.5);
      push(road, along(p, x), [brightness, brightness, brightness]);
      road.uv.push(x / width + 0.5, (laps * i) / steps);
      if (i < steps && j < samplesAcross) {
        const a = i * (samplesAcross + 1) + j,
          k = a + samplesAcross + 1;
        road.i.push(a, a + 1, k + 1, a, k + 1, k);
      }
    }
  }
  function strip(b, p, q, side, x, h, y, k, c, uv) {
    face(b, along(p, x * side, h), along(p, y * side, k), along(q, y * side, k), along(q, x * side, h), c, uv);
  }
  for (let i = 0; i < steps; i++) {
    const p = stations[i],
      q = stations[i + 1];
    for (const side of [-1, 1]) {
      const curb = p.curve * side > 0.0037,
        color = i % 2 === 0 ? red : cream;
      const seam = 0.006;
      strip(paint, p, q, side, 7.21, seam, 7.42, seam, cream);
      strip(road, p, q, side, 7.5, 0, 13.75, 0, 0xbebdbb, [
        0,
        (laps * i) / steps,
        0.41,
        (laps * (i + 1)) / steps,
      ]);
      if (curb) {
        strip(paint, p, q, side, 7.48, 0.006, 8.46, 0.045, color);
        strip(paint, p, q, side, 8.46, 0.045, 8.63, 0.006, tint(color, 0.65));
        strip(paint, p, q, side, 8.63, seam, 9.07, seam, 0xcb3621);
      } else {
        strip(paint, p, q, side, 7.53, seam, 7.85, seam, i % 4 === 0 ? cream : 0x989490);
      }
      if (p.curve * side < -0.005) {
        const a = along(p, side * 9.15, seam),
          b = along(p, side * 12.6, seam, 1.5);
        face(
          paint,
          a,
          b,
          along(q, side * 12.6, seam, 1.5),
          along(q, side * 9.15, seam),
          i % 2 ? wine : 0xc1351e,
        );
        strip(paint, p, q, side, 8.9, seam, 9.15, seam, cream);
      }
      strip(paint, p, q, side, 13, 0, 13.6, 0.01, 0x29292b);
      const c = floor(i / 4) % 3 === 0 ? 0xdedddb : floor(i / 4) % 3 === 1 ? red : wine;
      strip(walls, p, q, side, 13.5, -0.03, 13.5, 1.08, c);
      strip(walls, p, q, side, 13.5, 1.08, 14.03, 1.08, tint(c, 1.1));
      strip(walls, p, q, side, 14.03, 1.08, 14.23, -1.8, 0x999898);
    }
  }
  function mark(x, s, w, l, c) {
    const p = at(s - l / 2),
      q = at(s + l / 2);
    strip(paint, p, q, 1, x - w / 2, 0.005, x + w / 2, 0.005, c);
  }
  for (let i = 0; i < 8; i++) {
    const x = i % 2 ? 3 : -3,
      s = -6 - 8 * i;
    mark(x, s + 2.86, 3.4, 0.14, cream);
    mark(x, s + 1.73, 1.35, 0.14, 0xf8af35);
    for (let side of [-1, 1]) mark(x + side * 1.63, s + 2.12, 0.14, 1.47, cream);
  }
  for (let j = 0; j < 2; j++)
    for (let i = 0; i < 36; i++) mark((i - 17.5) * 0.4, 0.4 * j - 0.2, 0.4, 0.4, (i + j) % 2 ? cream : black);
  finish(road, 'Race surface', roadMat);
  finish(paint, 'Kerbs & grid', paintMat);
  finish(walls, 'Barriers', matte, true);

  // Eroded basin. Pin the apron to road height, letting the desert rise
  // again outside the safety fence. A coarse height sampler also seats props.
  const cx = layout ? -251 : 384,
    cz = -50,
    size = 1950,
    divisions = 140;
  const soil = batch(),
    ridge = batch();
  function nearest(x, z) {
    let r = Infinity,
      best;
    for (let i = 0; i < steps; i += 5) {
      const p = stations[i],
        d = (x - p.x) ** 2 + (z - p.z) ** 2;
      if (d < r) {
        r = d;
        best = p;
      }
    }
    return { p: best, dist: Math.sqrt(r) };
  }
  const heights = [];
  for (let j = 0; j <= divisions; j++) {
    for (let i = 0; i <= divisions; i++) {
      const x = (i / divisions - 0.5) * size + cx,
        z = (j / divisions - 0.5) * size + cz;
      const { p, dist } = nearest(x, z);
      const r =
        sin(x * 0.027 + sin(z * 0.021)) * cos(z * 0.034 + sin(x * 0.04)) + 0.5 * cos(z * 0.008 - x * 0.01);
      const y =
        p.y -
        1.15 +
        smooth((dist - 32) / 62) * (min(dist, 330) * 0.058 + r * min(dist * 0.085, 16) + between(-2, 3));
      heights.push(y);
      push(soil, [x, y, z], tint(0xc39569, between(0.76, 1.09) + r * 0.12));
      soil.uv.push(x / 62, z / 62);
      const a = j * (divisions + 1) + i,
        b = a + divisions + 1;
      if (i < divisions && j < divisions) soil.i.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  function ground(x, z) {
    const u = ((x - cx) / size + 0.5) * divisions,
      v = ((z - cz) / size + 0.5) * divisions;
    const i = floor(u),
      j = floor(v),
      du = u - i,
      dv = v - j;
    const a = j * (divisions + 1) + i,
      b = a + divisions + 1,
      h = heights;
    return du + dv < 1
      ? h[a] * (1 - du - dv) + h[a + 1] * du + h[b] * dv
      : h[b + 1] * (du + dv - 1) + h[b] * (1 - du) + h[a + 1] * (1 - dv);
  }
  // Seeded periodic value noise keeps distant crests continuous across north.
  const noise = Float32Array.from({ length: 1024 }, () => rng() - 0.5);
  function dune(u, n) {
    const x = u * n,
      i = floor(x),
      a = noise[(i % n) + n],
      b = noise[((i + 1) % n) + n];
    return a + (b - a) * smooth(x - i);
  }
  function range(layer, radius, height, base, dust) {
    const n = 344,
      rows = 10,
      offset = ridge.p.length / 3;
    const strata = [0.85, 0.86, 0.99, 1, 0.93, 1.09, 1.16, 0.89, 0.9, 1.17, 1.29];
    for (let i = 0; i <= n; i++) {
      const u = i / n,
        a = tau * u + layer * 1.25;
      const peak =
        0.48 +
        dune(u, 8) * 0.51 +
        dune(u, 19) * 0.48 +
        dune(u, 47) * 0.26 +
        dune(u, 144) * 0.12 +
        dune(u, 300) * 0.048;
      const top =
        height * (layer === 2 ? min(0.71, peak) * smooth((peak - 0.35) * 3.4) + 0.045 * dune(u, 100) : peak);
      const spine = radius * (1 + dune(u, 11) * 0.13 + dune(u, 33) * 0.034);
      for (let j = 0; j <= rows; j++) {
        const t = j / rows;
        const flutes = (dune(u, 92) + dune(u, 179) * 0.65) * (0.64 + 0.34 * sin(t * PI));
        const r = max(
          layer === 2 ? 633 : 690,
          spine -
            height * (0.86 * (1 - t) ** 2 + 0.13 * (1 - smooth((t - 0.52) * 8)) + 0.023 * (j % 2)) +
            height * flutes * 0.32 +
            noise[((i % n) + j * 13) % 1024] * 16,
        );
        const h = -24 * (1 - t) + top * t;
        const col = j < 3 ? dust : base;
        push(
          ridge,
          [cx + r * cos(a), h, cz + r * sin(a)],
          tint(col, strata[j] * (0.92 + noise[((i % n) + j * 7) % 1024] * 0.31) + flutes * 0.36),
        );
        ridge.uv.push(38 * u, h * 0.009);
        const k = offset + i * (rows + 1) + j,
          l = k + rows + 1;
        if (i < n && j < rows) ridge.i.push(k, l, l + 1, k, l + 1, k + 1);
      }
    }
  }
  range(0, 1340, 365, 0x695554, 0xb0967b);
  range(1, 980, 251, 0x9d6350, 0xc47b5c);
  range(2, 793, 186, 0xa4603a, 0xcd8458);
  function grit(striped) {
    const size = 256,
      g = canvas(size, size),
      im = g.createImageData(size, size);
    // Broken horizontal strata, small pebbles & vertical erosion gullies.
    const grain = new Float32Array(size * size);
    const octaves = striped
      ? [
          [16, 4, 64],
          [128, 8, 45],
          [64, 48, 64],
          [256, 128, 50],
          [8, 64, 48],
          [32, 256, 45],
        ]
      : [
          [4, 4, 40],
          [16, 16, 38],
          [64, 64, 34],
          [256, 256, 52],
        ];
    for (const [cols, rows, amplitude] of octaves) {
      const lut = Float32Array.from({ length: cols * rows }, () => rng() - 0.5);
      for (let j = 0; j < size; j++) {
        const y = (rows * j) / size,
          p = floor(y) * cols,
          q = ((floor(y) + 1) % rows) * cols,
          v = y - floor(y);
        for (let i = 0; i < size; i++) {
          const x = (cols * i) / size,
            a = floor(x),
            b = (a + 1) % cols,
            u = x - a;
          grain[size * j + i] +=
            amplitude *
            ((1 - v) * (lut[p + a] * (1 - u) + lut[p + b] * u) + v * (lut[q + a] * (1 - u) + lut[q + b] * u));
        }
      }
    }
    for (let j = 0; j < size; j++) {
      const band = striped ? between(-14, 6) : 0;
      for (let i = 0; i < size; i++) {
        const k = (j * size + i) * 4;
        const v = 221 + grain[k / 4] + between(-25, 26) + band;
        im.data[k] = im.data[k + 1] = im.data[k + 2] = v;
        im.data[k + 3] = 255;
      }
    }
    g.putImageData(im, 0, 0);
    return new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide, map: map(g) });
  }
  finish(soil, 'Desert floor', grit(false), false, false);
  const rockMaterial = grit(true);
  finish(ridge, 'McDowell ridges', rockMaterial, false, false);
  // One canvas atlas for all race furniture. Units below are source pixels.
  const artwork = canvas(2048, 2048),
    signs = batch();
  const jet = '#11151c',
    ice = '#f6f4e9',
    hot = '#ed4323',
    ox = '#8a1c21';
  const atlas = {};
  function decal(key, x, y, w, h, base, paintFn) {
    const c = artwork;
    c.save();
    c.translate(x, y);
    c.beginPath();
    c.rect(0, 0, w, h);
    c.clip();
    c.fillStyle = base;
    c.fillRect(0, 0, w, h);
    const label = (text, x, y, size, color, font = 'italic 900', stretch = 1) => {
      c.save();
      c.translate(x, y);
      c.scale(stretch, 1);
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.font = font + ' ' + size + 'px Arial, sans-serif';
      c.fillStyle = color;
      c.fillText(text, 0, size * 0.04);
      c.restore();
    };
    const slashes = (x, color, count = 3, thick = 38) => {
      c.fillStyle = color;
      for (let j = 0; j < count; j++, x += thick * 1.36) {
        c.beginPath();
        c.moveTo(x, 0);
        c.lineTo(x + thick, 0);
        c.lineTo(x + thick - h * 0.41, h);
        c.lineTo(x - h * 0.41, h);
        c.fill();
      }
    };
    paintFn(c, label, slashes);
    c.restore();
    atlas[key] = [(x + 3) / 2048, 1 - (y + h - 3) / 2048, (x + w - 3) / 2048, 1 - (y + 3) / 2048];
  }
  decal('main', 0, 0, 2048, 192, jet, (c, txt, bars) => {
    bars(66, hot, 3, 58);
    bars(1828, hot, 3, 58);
    txt('APEX', 782, 94, 164, ice);
    txt('HOUR', 1287, 94, 164, hot);
    txt('ARIZONA', 381, 93, 45, ice, '900');
    txt('RACING', 1663, 93, 45, ice, '900');
  });
  decal('circuit', 0, 192, 2048, 192, ice, (c, txt, bars) => {
    bars(40, hot, 3, 70);
    bars(1774, hot, 3, 70);
    txt('McDOWELL', 772, 92, 151, jet);
    txt('RACEWAY', 1486, 94, 95, ox);
  });
  decal('apex', 0, 384, 1536, 192, hot, (c, txt, bars) => {
    bars(90, ox, 3, 63);
    bars(1252, ox, 3, 63);
    txt('APEX HOUR', 771, 94, 158, ice);
  });
  decal('basin', 0, 576, 1536, 192, jet, (c, txt, bars) => {
    bars(57, ice);
    bars(1370, ice);
    txt('B A S I N', 576, 94, 130, ice, '900');
    txt('MOTORSPORT', 1095, 99, 68, hot, '900');
  });
  decal('mesa', 0, 768, 1536, 192, ox, (c, txt, bars) => {
    bars(101, hot, 3, 70);
    bars(1215, hot, 3, 70);
    txt('RED MESA', 768, 95, 158, ice);
  });
  decal('quartz', 0, 960, 1536, 192, ice, (c, txt, bars) => {
    bars(90, jet, 3, 62);
    bars(1250, jet, 3, 62);
    txt('QUARTZ', 634, 96, 168, jet, '900');
    txt('OIL', 1135, 96, 151, hot, '900');
  });
  decal('mile', 0, 1152, 1536, 192, jet, (c, txt, bars) => {
    bars(285, hot, 3, 58);
    txt('M c D O W E L L', 887, 96, 111, ice, '900');
  });
  decal('arizona', 0, 1344, 1536, 192, hot, (c, txt, bars) => {
    bars(98, ox, 3, 62);
    bars(1250, ox, 3, 62);
    txt('A R I Z O N A', 768, 98, 138, ice, '900');
  });
  [50, 100, 150, 200].forEach((v, i) =>
    decal(v, i * 384, 1536, 384, 256, ice, (c, txt) => {
      c.fillStyle = hot;
      c.fillRect(0, 0, 384, 38);
      txt(String(v), 192, 143, 195, jet, '900');
    }),
  );
  [-1, 1].forEach((v, i) =>
    decal('turn' + v, 1536 + i * 256, 1536, 256, 256, jet, (c) => {
      c.translate(128, 128);
      c.scale(v, 1);
      c.fillStyle = ice;
      c.beginPath();
      c.moveTo(-106, -105);
      c.lineTo(6, -105);
      c.lineTo(104, 0);
      c.lineTo(6, 105);
      c.lineTo(-106, 105);
      c.lineTo(-9, 0);
      c.fill();
    }),
  );
  for (let i = 0; i < 8; i++)
    decal('bay' + i, i * 256, 1792, 256, 256, i % 2 ? hot : jet, (c, txt) => {
      txt('0' + (i + 1), 128, 128, 164, ice);
    });
  decal('laps', 1536, 384, 512, 1152, jet, (c, txt) => {
    c.fillStyle = hot;
    c.fillRect(0, 0, 512, 134);
    txt('APEX', 256, 69, 107, ice);
    txt('M c D O W E L L', 256, 210, 44, ice, '900');
    txt(layout ? 'SPRINT' : 'GRAND PRIX', 256, 301, 67, ice);
    c.strokeStyle = ice;
    c.lineWidth = 15;
    c.lineJoin = 'round';
    c.beginPath();
    for (const p of stations) c.lineTo(256 + (p.x - cx) * 0.53, 596 + (p.z - cz) * 0.53);
    c.closePath();
    c.stroke();
    c.fillStyle = hot;
    c.fillRect(233 - cx * 0.53, 580 - cz * 0.53, 46, 31);
    txt((length / 1000).toFixed(3) + ' km', 256, 902, 85, '#ff9f3f', '900');
    for (let i = 0; i < 8; i++)
      for (let j = 0; j < 2; j++) {
        c.fillStyle = (i + j) % 2 === 0 ? hot : ice;
        c.fillRect(112 + 36 * i, 981 + 36 * j, 36, 36);
      }
    txt('R A C E W A Y', 256, 1112, 39, ice, '900');
  });
  function panel(key, p, x, y, s, w, h) {
    face(
      signs,
      along(p, x - w * 0.5, y - h * 0.5, s),
      along(p, x + w * 0.5, y - h * 0.5, s),
      along(p, x + w * 0.5, y + h * 0.5, s),
      along(p, x - w * 0.5, y + h * 0.5, s),
      0xffffff,
      atlas[key],
    );
  }
  function hoarding(key, p, q, side, x, y, h, t = 0, end = 1) {
    const [u, v, w, k] = atlas[key];
    if (side > 0) [p, q] = [q, p];
    face(
      signs,
      along(p, x * side, y),
      along(q, x * side, y),
      along(q, x * side, y + h),
      along(p, x * side, y + h),
      0xffffff,
      [u + t * (w - u), v, u + end * (w - u), k],
    );
  }
  const slate = 0x363c45,
    alloy = 0x969da4,
    steel = 0x535e68;
  function gantry(s, key, lights = false) {
    const p = at(s);
    box(craft, p, 0, 8.13, 0, 31.5, 3.12, 1.69, black);
    box(craft, p, 0, 9.72, 0, 31.7, 0.19, 1.82, alloy);
    box(craft, p, 0, 6.52, 0, 31.7, 0.18, 1.82, steel);
    box(craft, p, 0, 6.39, 0, 31.7, 0.12, 1.93, red);
    panel(key, p, 0, 8.13, -0.875, 31.49, 3.12);
    for (const side of [-1, 1]) {
      box(craft, p, side * 14.98, 2.7, 0, 1.48, 8.3, 1.68, slate);
      box(craft, p, side * 14.98, 3.74, -0.88, 0.3, 5.53, 0.1, red);
      box(craft, p, side * 11.9, 6.23, 0, 5.95, 0.36, 1.28, slate);
      for (let j = 0; j < 3; j++)
        box(craft, p, side * (10.4 + 1.18 * j), 5.86 + 0.14 * j, 0, 1.07, 0.5, 0.69, steel);
      for (let j = 1; j < 15; j++) box(craft, p, side * j, 9.93, 0, 0.054, 0.42, 0.054, alloy);
    }
    box(craft, p, 0, 10.14, 0, 30.9, 0.08, 0.1, alloy);
    if (lights) {
      track.startLights = [];
      const lens = new T.CylinderGeometry(0.19, 0.19, 0.08, 16);
      box(craft, p, 0, 5.73, 0, 4.1, 1.15, 0.44, black);
      for (let i = 0; i < 5; i++) {
        const light = new T.MeshStandardMaterial({
          color: 0x480808,
          roughness: 0.32,
          emissive: 0xff1500,
          emissiveIntensity: 0,
        });
        track.startLights.push(light);
        box(craft, p, (i - 2) * 0.76, 5.73, -0.22, 0.63, 1, 0.11, 0x06080b);
        for (let j = 0; j < 2; j++) {
          const m = new T.Mesh(lens, light);
          m.rotation.x = PI / 2;
          m.position.fromArray(along(p, (i - 2) * 0.76, 5.5 + j * 0.46, -0.29));
          root.add(m);
        }
      }
    }
  }
  gantry(18, 'main', true);
  gantry(layout ? 601 : 887, 'circuit');
  gantry(layout ? 1717 : 2007, 'main');
  if (!layout) gantry(2774, 'circuit');

  // Braking boards denote distance to turn-in, independent of travel speed.
  const turns = layout ? [291, 782, 1172, 1559, 1990] : [300, 487, 1062, 1334, 1528, 1866, 2211, 2571, 2981];
  for (let i = 0; i < turns.length; i++) {
    const corner = turns[i],
      dir = Math.sign(at(corner).curve),
      side = -dir;
    const gap = corner - (turns[i - 1] || 0);
    for (const d of [50, 100, 150]) {
      if (d > gap - 98) continue;
      const p = at(corner - 42 - d),
        x = 14.83 * side;
      box(craft, p, x, 0.76, 0.12, 0.22, 3.6, 0.18, alloy);
      box(craft, p, x, 3.27, 0, 2.46, 1.67, 0.17, black);
      panel(d, p, x, 3.27, -0.097, 2.4, 1.6);
    }
    for (let j = 0; j < 4; j++) {
      const p = at(corner - 22 + 13 * j),
        x = 14.67 * side;
      box(craft, p, x, 0.24, 0.11, 0.19, 2.54, 0.17, steel);
      box(craft, p, x, 2.15, 0, 1.87, 1.87, 0.16, black);
      panel('turn' + dir, p, x, 2.15, -0.1, 1.86, 1.86);
    }
  }
  const sponsors = ['apex', 'basin', 'mesa', 'quartz', 'mile', 'arizona'];
  for (const side of [-1, 1])
    for (let i = 0; i < steps - 4; i += 4) {
      const p = stations[i],
        id = floor(i / 4);
      if (id % 12 > 4 && p.s > 173 && p.s < length - 145) continue;
      const key = sponsors[(floor(id / 12) + (side > 0 ? 0 : 3)) % sponsors.length];
      for (let j = 0; j < 4; j++) {
        const t = side > 0 ? 3 - j : j;
        hoarding(key, stations[i + j], stations[i + j + 1], side, 13.463, 0.055, 0.97, t / 4, (t + 1) / 4);
      }
    }
  finish(craft, 'Gantry & braking boards', matte, true);

  // Race control and the main straight. Towers and pit boxes occupy the
  // infield, swapping sides on the counterclockwise circuit.
  function local(p, x, s) {
    const [u, v, w] = along(p, x, 0, s);
    return { x: u, y: v, z: w, yaw: p.yaw };
  }
  function brace(p, x, h, d, y, k, e, r, color) {
    const pts = (u, v, w) => along(p, u, v, w);
    face(craft, pts(x - r, h, d), pts(x + r, h, d), pts(y + r, k, e), pts(y - r, k, e), color);
    face(craft, pts(x, h, d - r), pts(x, h, d + r), pts(y, k, e + r), pts(y, k, e - r), color);
    face(craft, pts(x, h - r, d), pts(x, h + r, d), pts(y, k + r, e), pts(y, k - r, e), color);
  }
  const glazing = batch();
  function glassBlock(p, x, y, s, w, h, l) {
    const lft = x - w * 0.5,
      rgt = x + w * 0.5,
      a = s - l * 0.5,
      b = s + l * 0.5;
    for (const [u, v, j, k, width] of [
      [lft, a, rgt, a, w],
      [rgt, a, rgt, b, l],
      [rgt, b, lft, b, w],
      [lft, b, lft, a, l],
    ]) {
      face(
        glazing,
        along(p, u, y, v),
        along(p, j, y, k),
        along(p, j, y + h, k),
        along(p, u, y + h, v),
        0xffffff,
        [0, 0, width / 11.5, 1],
      );
    }
  }
  function windowMap() {
    const g = canvas(512, 256),
      grad = g.createLinearGradient(0, 0, 0, 256);
    for (const [t, col] of [
      [0, '#2c4b68'],
      [0.49, '#7d9eb6'],
      [0.65, '#b6b7ad'],
      [0.68, '#434952'],
      [1, '#162737'],
    ])
      grad.addColorStop(t, col);
    g.fillStyle = grad;
    g.fillRect(0, 0, 512, 256);
    g.fillStyle = '#1e2f3b73';
    g.beginPath();
    g.moveTo(0, 217);
    for (let i = 0; i <= 512; i += 16) g.lineTo(i, 121 + 22 * cos((i * tau) / 512) + between(-11, 12));
    g.lineTo(512, 217);
    g.fill();
    for (let i = 0; i < 8; i++) {
      g.fillStyle = 'rgba(10,19,25,' + between(0, 0.4) + ')';
      g.fillRect(64 * i, 0, 64, 256);
      g.fillStyle = jet;
      g.fillRect(64 * i, 0, 5, 256);
      g.fillStyle = '#989fa840';
      g.fillRect(64 * i + 6, 0, 2, 256);
    }
    g.fillStyle = '#16171c';
    g.fillRect(0, 59, 512, 6);
    g.fillRect(0, 191, 512, 6);
    return map(g);
  }
  const pits = layout ? -1 : 1,
    start = at(0);
  function pitRow() {
    const X = pits;
    box(craft, start, 31 * X, -1.57, -10, 34, 3, 254, 0x67686a);
    box(craft, start, 34 * X, 2.84, -10, 18, 6.1, 213, slate);
    for (let i = 0; i < 8; i++) {
      const s = -101 + 26 * i;
      for (let j = -1; j <= 1; j++) {
        const bay = s + 8.55 * j;
        box(craft, start, 24.82 * X, 2.26, bay, 0.42, 4.55, 7.95, black);
        box(craft, start, 24.56 * X, 2.18, bay, 0.23, 4.14, 7.57, j === 0 ? alloy : steel);
        for (let k = 0; k < 6; k++)
          box(craft, start, 24.43 * X, 0.57 + k * 0.64, bay, 0.06, 0.045, 7.44, slate);
        box(craft, start, 24.41 * X, 3.02, bay, 0.05, 0.6, 6.92, 0x222a36);
        box(craft, start, 24.4 * X, 4.53, bay, 0.09, 0.12, 7.74, i % 2 ? red : cream);
      }
      hoarding('bay' + i, local(start, 0, s - 1.45), local(start, 0, s + 1.45), X, 24.21, 1.74, 2.89);
      hoarding(sponsors[i % 6], local(start, 0, s - 8.8), local(start, 0, s + 8.8), X, 22.42, 5.08, 1.38);
      box(craft, start, 27 * X, 11.74, s, 5, 0.95, 8.37, 0xb6b6ba);
    }
    box(craft, start, 33 * X, 5.74, -10, 21.06, 1.48, 214, cream);
    box(craft, start, 33 * X, 6.49, -10, 22, 0.19, 214, red);
    glassBlock(start, 33 * X, 6.58, -10, 19.8, 4.17, 212);
    box(craft, start, 33 * X, 10.79, -10, 22, 0.5, 214, cream);
    box(craft, start, 33 * X, 11.16, -10, 22.07, 0.22, 214, slate);
    for (let i = -115; i <= 95; i += 10) {
      box(craft, start, 22.95 * X, 8.36, i, 0.4, 4.69, 0.4, alloy);
      box(craft, start, 21.16 * X, 7.11, i, 0.08, 1.26, 0.14, steel);
      if (i % 20 === -15 || i % 20 === 5) {
        box(craft, start, 23 * X, 12.75, i, 0.09, 3.7, 0.09, steel);
        face(
          craft,
          along(start, 23 * X, 13, i),
          along(start, 23 * X, 13, i + 2),
          along(start, 23 * X, 14.41, i + 2),
          along(start, 23 * X, 14.41, i),
          i < 0 ? red : cream,
        );
      }
    }
    box(craft, start, 21.19 * X, 6.54, -10, 2.2, 0.23, 214, slate);
    box(craft, start, 21.17 * X, 7.78, -10, 0.08, 0.07, 211, steel);

    const s = 107;
    box(craft, start, 33 * X, 9, s, 15, 23, 17, cream);
    box(craft, start, 31 * X, 11, s, 12, 22, 17.6, slate);
    box(craft, start, 28 * X, 11, s, 2.2, 22, 17.7, red);
    for (let j = 0; j < 2; j++) {
      const y = 16.4 + j * 5.2;
      box(craft, start, 30 * X, y, s, 21 + 3 * j, 0.8, 25 + 3 * j, cream);
      glassBlock(start, 30 * X, y + 0.4, s, 20 + 3 * j, 4.4, 24 + 3 * j);
    }
    box(craft, start, 30 * X, 26.94, s, 27, 0.83, 31, black);
    box(craft, start, 30 * X, 27.47, s, 27.36, 0.3, 31.42, red);
    for (let j = 0; j < 4; j++)
      box(craft, start, (28 + j * 3) * X, 29, s + j * 0.5, 0.13, 6 + j * 0.82, 0.12, steel);
    box(craft, start, -19.5 * X, 9, 127, 7, 23, 2.54, slate);
    box(craft, start, -19.5 * X, 20.67, 127, 7.64, 0.42, 2.79, red);
    panel('laps', start, -19.5 * X, 12.29, 125.7, 6.67, 15.18);
  }
  pitRow();
  const windowMaterial = new T.MeshStandardMaterial({
    map: windowMap(),
    side: T.DoubleSide,
    metalness: 0.37,
    roughness: 0.21,
  });
  finish(glazing, 'Pit suite glazing', windowMaterial);
  const seats = batch();
  function crowdMap() {
    const g = canvas(1024, 512);
    const colors = [
      '#222d39',
      '#e54a29',
      '#5c6872',
      '#f1f0e3',
      '#c23325',
      '#162a51',
      '#e89d36',
      '#8a9eb6',
      '#2c3640',
    ];
    const pick = (items) => items[floor(rng() * items.length)];
    g.fillStyle = '#262630';
    g.fillRect(0, 0, 1024, 512);
    for (let j = 0; j < 16; j++) {
      g.fillStyle = '#495762';
      g.fillRect(0, j * 32, 1024, 5);
      for (let i = 0; i < 48; i++) {
        const x = i * 21.3 + between(-3, 3),
          y = j * 32 + between(0, 4);
        g.fillStyle = j % 4 === 0 ? '#993225' : '#47566a';
        g.fillRect(x, y + 4, 18, 25);
        if (rng() < 0.11) continue;
        g.fillStyle = pick(colors);
        g.beginPath();
        g.ellipse(x + 10, y + 16, 10, 11, 0, 0, tau);
        g.fill();
        g.fillStyle = pick(['#945d41', '#bc8366', '#dec0a3', '#efc6a6']);
        g.beginPath();
        g.ellipse(x + 10, y + 6, 6, 8, 0, 0, tau);
        g.fill();
        g.fillStyle = pick(colors);
        g.fillRect(x + 4, y, 12, 5);
      }
    }
    return map(g);
  }
  function grandstand(s, side, bays, covered) {
    const p = local(at(s), bays > 6 ? side * 5 : 0, 0),
      half = bays * 9,
      X = side;
    const eave = bays > 6 ? 22 : 16;
    const a = (x, h, t) => along(p, x * X, h, t);
    // Inclined seating decks, access aisles, side infill, cable-supported canopy.
    box(craft, p, 31 * X, 0.2, 0, 22, 6.4, half * 2, slate);
    box(craft, p, 40 * X, 6.74, 0, 4, 13.52, half * 2, steel);
    box(craft, p, 19.84 * X, 2.38, 0, 0.72, 1.69, half * 2, black);
    for (let d of [-half, half]) tri(craft, a(20, 3, d), a(41, 3, d), a(41, 13.6, d), steel);
    for (let j = 0; j < bays; j++) {
      const lo = -half + 18 * j,
        hi = lo + 18;
      face(
        seats,
        a(20, 3.39, lo),
        a(20, 3.39, hi),
        a(40, 13.68, hi),
        a(40, 13.68, lo),
        0xffffff,
        [0, 0, 0.78, 1.22],
      );
      face(
        craft,
        a(19.95, 3.41, lo),
        a(19.95, 3.41, lo + 1.3),
        a(40, 13.78, lo + 1.3),
        a(40, 13.78, lo),
        alloy,
      );
      hoarding(sponsors[(j + 2) % 6], local(p, 0, lo + 1), local(p, 0, hi - 1), X, 19.42, 1.71, 1.5);
      if (!covered) continue;
      face(craft, a(eave, 18.17, lo), a(42, 15.6, lo), a(42, 15.6, hi), a(eave, 18.17, hi), 0xebe7db);
      box(craft, p, eave * X, 18.04, lo + 9, 0.45, 0.89, 18, j % 2 ? red : wine);
      for (const t of [lo, lo + 9]) {
        box(craft, p, 41 * X, 17.32, t, 0.46, 8.74, 0.46, steel);
        brace(p, eave * X, 18.17, t, 41 * X, 15.49, t, 0.16, slate);
        brace(p, (eave + 0.7) * X, 18.14, t, 41 * X, 21.48, t, 0.071, steel);
        brace(p, 28 * X, 17.02, t, 41 * X, 21.48, t, 0.083, alloy);
        brace(p, 41 * X, 21.48, t, 43 * X, 12.76, t, 0.065, steel);
        box(craft, p, (eave + 0.5) * X, 17.5, t, 0.4, 0.37, 2.61, 0xd3d1c6);
      }
    }
  }
  grandstand(-16, -pits, 12, true);
  grandstand(layout ? 778 : 1058, -pits, 5, false);
  grandstand(layout ? 1571 : 2211, 1, 4, true);
  if (!layout) grandstand(1840, -1, 4, false);
  finish(seats, 'Spectators', new T.MeshLambertMaterial({ map: crowdMap(), side: T.DoubleSide }));
  finish(craft, 'Grandstands & pit wall', matte, true);
  // Chain-link catch fencing. The anti-aliased mesh fades to a light average
  // opacity in the distance. Support rails remain solid and cast shadows.
  const net = batch(),
    wire = canvas(512, 256);
  wire.lineWidth = 1.85;
  wire.strokeStyle = '#32353d';
  for (let i = -256; i <= 768; i += 24) {
    wire.beginPath();
    wire.moveTo(i, 0);
    wire.lineTo(i + 256, 256);
    wire.moveTo(i, 0);
    wire.lineTo(i - 256, 256);
    wire.stroke();
  }
  function fence(low, high, X) {
    const start = floor(low / spacing),
      end = floor(high / spacing);
    for (let i = start; i < end; i += 3) {
      const p = at(i * spacing),
        q = at((i + 3) * spacing);
      const x = 13.77 * X;
      const a = (s, d, y) => along(s, (13.77 + d) * X, y);
      face(net, a(p, 0, 1.01), a(q, 0, 1.01), a(q, 0, 4.27), a(p, 0, 4.27), 0xffffff, [0, 0, 1, 1]);
      face(net, a(p, 0, 4.27), a(q, 0, 4.27), a(q, -0.53, 4.98), a(p, -0.53, 4.98), 0xffffff, [0, 0, 1, 0.28]);
      brace(p, x, 1, 0, x, 4.33, 0, 0.065, steel);
      brace(p, x, 4.23, 0, x - 0.53 * X, 5, 0, 0.062, steel);
      for (const [d, y] of [
        [0, 4.21],
        [-0.53, 4.98],
        [0, 1.31],
      ]) {
        face(craft, a(p, d, y - 0.031), a(q, d, y - 0.031), a(q, d, y + 0.031), a(p, d, y + 0.031), slate);
      }
    }
  }
  fence(-137, 95, -pits);
  fence(-112, 72, pits);
  if (layout) {
    fence(247, 375, 1);
    fence(421, 605, -1);
    fence(707, 859, 1);
    fence(1155, 1336, -1);
    fence(1458, 1633, 1);
    fence(1797, 1920, -1);
    fence(1941, 2083, 1);
  } else {
    fence(254, 394, -1);
    fence(443, 601, 1);
    fence(827, 1002, 1);
    fence(973, 1188, -1);
    fence(1220, 1376, 1);
    fence(1530, 1764, -1);
    fence(1795, 1929, -1);
    fence(2000, 2290, 1);
    fence(2452, 2638, -1);
    fence(2902, 3063, -1);
  }
  finish(
    net,
    'Catch fence',
    new T.MeshBasicMaterial({
      map: map(wire, 4),
      side: T.DoubleSide,
      transparent: true,
      depthWrite: false,
      opacity: 0.84,
      forceSinglePass: true,
    }),
    false,
    false,
  );
  function floodlight(s, X, h = 16) {
    const p = at(s),
      x = 17.65 * X;
    box(craft, p, x, h * 0.46, 0, 0.24, h + 2, 0.24, alloy);
    box(craft, p, x, 0.48, 0, 0.66, 4.7, 0.63, steel);
    box(craft, p, x, h - 0.2, 0, 4.23, 2.13, 0.45, slate);
    box(craft, p, x, h + 0.96, 0, 4.49, 0.21, 0.66, steel);
    for (let j = 0; j < 3; j++)
      for (let i = -3; i <= 3; i++) {
        const u = x + i * 0.574,
          y = h - 0.2 + (j - 1) * 0.63;
        face(
          craft,
          along(p, u - 0.245, y - 0.24, -0.37),
          along(p, u + 0.245, y - 0.24, -0.37),
          along(p, u + 0.245, y + 0.24, -0.48),
          along(p, u - 0.245, y + 0.24, -0.48),
          0xd8dadd,
        );
      }
  }
  for (const d of [-109, -64, -19, 26, 71, 118]) floodlight(d, pits, 17.5);
  for (let i = 0; i < turns.length; i++) {
    const s = turns[i],
      X = -Math.sign(at(s).curve);
    for (let j = -1; j <= 1; j++) floodlight(s + j * 46, X, 14.7);
  }
  // Small marshal shelters, tire packs and recovery equipment.
  function post(s, X) {
    const p = at(s);
    box(craft, p, 18.6 * X, 0.4, 0, 3.8, 4.6, 5.7, 0xd5d3c6);
    box(craft, p, 18.6 * X, 2.72, 0, 3.86, 0.62, 5.76, red);
    glassBlock(p, 18.6 * X, 3.04, 0, 3.8, 1.83, 5.7);
    box(craft, p, 18.6 * X, 4.97, 0, 4.55, 0.29, 6.44, slate);
    box(craft, p, 18.6 * X, 5.17, 0, 4.62, 0.1, 6.5, cream);
    box(craft, p, 20 * X, 5.65, 2, 0.12, 4.32, 0.12, steel);
    for (let i = 0; i < 5; i++)
      box(craft, p, 17.2 * X, 0.46, 4 + i * 0.77, 0.66, 2.95, 0.67, i % 2 ? cream : red);
  }
  for (const s of turns) post(s + 55, Math.sign(at(s).curve));
  finish(glazing, 'Marshal windows', windowMaterial);
  // Outside corners host individually pitched awnings.
  function tent(s, X) {
    const p = at(s);
    for (let i = 0; i < 4; i++) {
      const y = between(4, 5),
        x = 29 * X,
        a = -18 + 9 * i,
        b = a + 8;
      box(craft, p, x, 1.36, a + 4, 6.9, 6, 6.88, 0xb3b7bb);
      box(craft, p, x, y, a + 4, 8, 0.64, 8, i % 2 ? cream : red);
      const q = [
        along(p, x - 4, y + 0.32, a),
        along(p, x + 4, y + 0.32, a),
        along(p, x + 4, y + 0.32, b),
        along(p, x - 4, y + 0.32, b),
      ];
      for (let j = 0; j < 4; j++) tri(craft, q[j], q[(j + 1) % 4], along(p, x, y + 3.1, a + 4), cream);
    }
  }
  for (const s of layout ? [310, 1232, 1990] : [300, 502, 1336, 2530, 2990]) tent(s, -Math.sign(at(s).curve));
  finish(craft, 'Track services & fencing', matte, true);

  // Curved lock-ups on selected braking zones. Texture edges feather
  // individually, including a faint second line from the opposite tire.
  const skid = canvas(128, 512),
    ink = batch();
  const texture = skid.createImageData(128, 512);
  for (let j = 0; j < 512; j++) {
    const fade = smooth(j / 75) * smooth((511 - j) / 128) * between(0.35, 0.65);
    for (let i = 0; i < 128; i++) {
      const edge = smooth(i / 29) * smooth((128 - i) / 29);
      const k = (j * 128 + i) * 4;
      texture.data[k] = 11;
      texture.data[k + 1] = 10;
      texture.data[k + 2] = 12;
      texture.data[k + 3] = 255 * edge * fade * (i % 26 < 5 ? 0.36 : 1);
    }
  }
  skid.putImageData(texture, 0, 0);
  for (const corner of turns.concat([0])) {
    const dir = Math.sign(at(corner).curve) || 1;
    for (let j = 0; j < 5; j++) {
      const begin = corner - between(12, 106);
      const segments = floor(between(8, 28)),
        shift = between(-1.6, 1.6),
        off = between(-1.5, 1.5);
      const pos = (i, l) => {
        const alongRoad = begin + i * 2;
        const x = dir * (-3.9 + smooth((alongRoad - corner + 99) / 101) * 7.82) + shift + (off * i) / segments;
        return along(at(alongRoad), min(6.67, max(-6.67, x + l)), 0.0068);
      };
      for (const k of [-0.8, 0.8])
        for (let i = 0; i < segments; i++) {
          const w = 0.22;
          face(ink, pos(i, k - w), pos(i, k + w), pos(i + 1, k + w), pos(i + 1, k - w), 0xffffff, [
            0,
            i / segments,
            1,
            (i + 1) / segments,
          ]);
        }
    }
  }
  finish(
    ink,
    'Tire marks',
    new T.MeshBasicMaterial({
      map: map(skid),
      transparent: true,
      opacity: 0.46,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
    false,
    false,
  );
  const atlasTexture = map(artwork, 8);
  finish(
    signs,
    'Race signs',
    new T.MeshLambertMaterial({
      map: atlasTexture,
      vertexColors: true,
      side: T.DoubleSide,
      emissive: 0xffffff,
      emissiveMap: atlasTexture,
      emissiveIntensity: 0.24,
    }),
  );
  // Local flora. Upright ribbed saguaros have volume and branch silhouettes,
  // finer cutouts and interleaved cards handle shrubs and dry grass.
  const cacti = batch(),
    brush = batch(),
    rocks = batch();
  function saguaro(x, h, z, size) {
    const angle = rng() * tau,
      color = rng() > 0.4 ? 0x53603d : 0x4a5941;
    function stem(offset, profile, sides) {
      const base = cacti.p.length / 3;
      for (let j = 0; j < profile.length; j++) {
        const [d, y, r] = profile[j],
          u = x + cos(offset) * d * size,
          v = z + sin(offset) * d * size;
        for (let i = 0; i < sides; i++) {
          const a = (tau * i) / sides;
          push(
            cacti,
            [u + cos(a) * r * size, h + y * size, v + sin(a) * r * size],
            tint(color, (i % 2 ? 0.8 : 1.27) * (j === 0 ? 0.6 : 1)),
          );
          if (j + 1 < profile.length) {
            const k = base + j * sides + i,
              l = base + j * sides + ((i + 1) % sides);
            cacti.i.push(k, k + sides, l, l, k + sides, l + sides);
          }
        }
      }
    }
    stem(
      angle,
      [
        [0, -0.19, 0.029],
        [0, 0.12, 0.032],
        [0, 0.84, 0.037],
        [0, 0.986, 0.031],
        [0, 1.015, 0.007],
      ],
      8,
    );
    const arms = floor(between(0.37, 3.4));
    for (let i = 0; i < arms; i++) {
      const y = between(0.34, 0.62),
        H = y + between(0.14, 0.32),
        d = between(0.082, 0.153);
      stem(
        angle + i * 2.69,
        [
          [0, y - 0.03, 0.029],
          [d * 0.81, y, 0.035],
          [d, y + 0.05, 0.029],
          [d, H, 0.026],
          [d, H + 0.024, 0.006],
        ],
        6,
      );
    }
  }
  function boulder(x, h, z, w) {
    const col = rng() < 0.55 ? 0x905339 : 0xb17c57;
    const sides = 6,
      base = rocks.p.length / 3;
    const tall = between(0.52, 1.55),
      a0 = rng() * tau;
    for (let j = 0; j < 4; j++) {
      const y = [-1, 0.37, 0.72, 0.94][j],
        r = [1, 0.88, 0.69, 0.38][j];
      for (let i = 0; i < sides; i++) {
        const a = (tau * i) / sides + a0,
          d = between(0.81, 1.18) * w * r;
        const u = x + cos(a) * d + j * w * 0.06,
          v = z + sin(a) * d * 0.76;
        const k = base + j * sides + i,
          l = base + j * sides + ((i + 1) % sides);
        push(
          rocks,
          [u, h + (y + between(-0.07, 0.07)) * tall * w, v],
          tint(col, between(0.77, 1.2) * (j === 0 ? 0.61 : 1)),
        );
        rocks.uv.push((u + v) / 12, (y * w * tall) / 6);
        if (j < 3) rocks.i.push(k, k + sides, l, l, k + sides, l + sides);
        else if (i > 0 && i < sides - 1) rocks.i.push(base + 3 * sides, k + 1, k);
      }
    }
  }
  function foliage() {
    const g = canvas(1024, 512);
    g.lineCap = 'round';
    for (let kind = 0; kind < 2; kind++) {
      const x = 256 + 512 * kind;
      for (let j = 0; j < 270; j++) {
        const f = between(-1, 1),
          d = between(0.43, 1),
          u = x + f * 230 * d,
          y = 510 - d * (1 - 0.57 * f * f) * between(287, 487);
        g.beginPath();
        g.moveTo(x + between(-44, 44), 512);
        g.quadraticCurveTo(x + f * 80, y - 17, u, y);
        g.strokeStyle = kind ? '#a57939' : '#463d28';
        g.lineWidth = between(3, 8);
        g.stroke();
        const grad = g.createLinearGradient(u, 512, u, y);
        grad.addColorStop(0, kind ? '#6b4d26' : '#2c3024');
        grad.addColorStop(0.48, kind ? '#9b7239' : '#5b5c32');
        grad.addColorStop(1, kind ? '#dad097' : '#8e914f');
        g.strokeStyle = grad;
        g.lineWidth = between(2.2, 5.2);
        g.stroke();
        if (kind === 0) {
          for (let k = 0; k < 20; k++) {
            g.fillStyle = ['#5c632d', '#474c29', '#383d23', '#62652d', '#796c38', '#93864b'][floor(rng() * 6)];
            g.beginPath();
            g.ellipse(
              u + between(-21, 21),
              y + between(-14, 23),
              between(3, 9),
              between(2, 6),
              rng() * PI,
              0,
              tau,
            );
            g.fill();
          }
        }
      }
    }
    return map(g);
  }
  function shrub(x, h, z, size, kind) {
    const a = rng() * tau,
      c = tint(kind ? 0xfbf3da : 0xfff9ed, between(0.65, 1.08));
    for (let i = 0; i < 2; i++) {
      const w = size * (kind ? 0.79 : 1.11),
        dx = cos(a + (i * PI) / 2) * w,
        dz = sin(a + (i * PI) / 2) * w;
      face(
        brush,
        [x - dx, h - 0.22 * size, z - dz],
        [x + dx, h - 0.22 * size, z + dz],
        [x + dx, h + size, z + dz],
        [x - dx, h + size, z - dz],
        c,
        [kind * 0.5 + 0.003, 0, kind * 0.5 + 0.497, 1],
      );
    }
  }
  function available(x, z, edge = 21) {
    if (abs(x) < 62 && abs(z) < 147) return false;
    const { p, dist } = nearest(x, z);
    if (dist < edge) return false;
    if (dist < 64 && turns.some((s) => abs(p.s - s) < 70)) return false;
    return true;
  }
  for (let i = 0; i < 2350; i++) {
    const p = at(rng() * length),
      X = rng() < 0.5 ? -1 : 1;
    const [x, , z] = along(p, X * (19 + 245 * rng() ** 2));
    if (!available(x, z, 20)) continue;
    const y = ground(x, z);
    if (i < 230) saguaro(x, y, z, between(3.8, 10.6));
    else if (i < 380 && available(x, z, 34)) {
      const w = between(2.1, 10);
      boulder(x, y, z, w);
      for (let j = 0; j < 2; j++) {
        const a = rng() * tau,
          u = x + cos(a) * w,
          v = z + sin(a) * w;
        boulder(u, ground(u, v), v, w * between(0.3, 0.65));
      }
    } else {
      const size = between(0.82, 3.21);
      shrub(x, y, z, size, 0);
      for (let j = 0; j < 2; j++) {
        const u = x + between(-3, 3),
          v = z + between(-3, 3);
        shrub(u, ground(u, v), v, size * between(0.45, 0.82), rng() > 0.5 ? 0 : 1);
      }
    }
  }
  finish(rocks, 'Granite outcrops', rockMaterial, false, false);
  finish(cacti, 'Saguaro', matte, true);
  finish(
    brush,
    'Sage & brittlebrush',
    new T.MeshBasicMaterial({
      map: foliage(),
      side: T.DoubleSide,
      alphaTest: 0.57,
      vertexColors: true,
    }),
    false,
    false,
  );

  return track;
}
