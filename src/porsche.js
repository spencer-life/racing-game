import * as THREE from 'three';
// Porsche 911 GT3 Cup, type 992 (MY 2021). Hand-lofted in metres.
// The axle midpoint is the origin, +Y is up and -Z is the direction of travel.
// Porsche technical data: 2459 mm wheelbase, 4585 mm long, 1920 / 1902 mm wide.
// Cross sections and aero profiles are original approximations from photographs.
export function makePorsche(paint = '#e8ebee', number = 92, detail = true) {
  const T = THREE,
    car = new T.Group(),
    PI = Math.PI,
    TAU = 2 * PI;
  car.name = '911 GT3 Cup · 992';
  const wheels = (car.userData.wheels = []);
  const { sin, cos, abs, max, min, pow, hypot } = Math;
  const V = (p) => new T.Vector3(...p),
    lerp = (a, b, u) => a + (b - a) * u;
  const clamp = (x) => min(1, max(0, x));
  const smooth = (a, b, x) => {
    const t = clamp((x - a) / (b - a));
    return t * t * (3 - 2 * t);
  };
  const mix = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));
  const sides = [-1, 1],
    up = [0, 1, 0],
    front = [0, 0, -1],
    back = [0, 0, 1];
  const quality = (a, b) => (detail ? a : b);
  // Cubic Hermite with nonuniform profile stations.
  function sample(rows, x, col = 1) {
    const n = rows.length - 1;
    let i = 0;
    if (x <= rows[0][0]) return rows[0][col];
    if (x >= rows[n][0]) return rows[n][col];
    while (i < n - 1 && x > rows[i + 1][0]) i++;
    const a = rows[max(0, i - 1)],
      b = rows[i],
      c = rows[i + 1],
      d = rows[min(n, i + 2)];
    const len = c[0] - b[0],
      t = (x - b[0]) / len,
      q = 1 - t;
    const m = (c[col] - a[col]) / (c[0] - a[0]),
      k = (d[col] - b[col]) / (d[0] - b[0]);
    return lerp(b[col], c[col], t * t * (3 - 2 * t)) + t * q * (q * m - t * k) * len;
  }
  function finish(color, roughness = 0.42, metalness = 0.18, extra = {}) {
    return new T.MeshStandardMaterial({ color, roughness, metalness, ...extra });
  }
  const lightPaint = new T.Color(paint);
  const darkPaint = lightPaint.r + lightPaint.g + lightPaint.b < 0.22;
  const redPaint = lightPaint.r > 0.22 && lightPaint.g < 0.22;
  const accentHex = darkPaint ? '#ff992d' : redPaint ? '#ffdbbb' : '#ef3119';
  const body = finish(paint, 0.225, 0.49),
    accent = finish(accentHex, 0.24, 0.3);
  const carbon = finish(0x16191e, 0.32, 0.39),
    rubber = finish(0x18191a, 0.78, 0.03);
  const black = detail ? finish(0x08090c, 0.56, 0.1) : carbon,
    gloss = detail ? finish(0x0b0d11, 0.2, 0.39) : carbon;
  const metal = finish(0xa4a6ab, 0.265, 0.86),
    brushed = detail ? finish(0x575960, 0.31, 0.81) : metal;
  const satin = detail ? finish(0x303136, 0.33, 0.53) : carbon,
    red = finish(0xe20b12, 0.5, 0.1);
  const glass = finish(detail ? 0x263443 : 0x111923, 0.095, 0.25, {
    transparent: detail,
    opacity: detail ? 0.54 : 1,
    depthWrite: !detail,
  });
  const brake = finish(0xec141c, 0.2, 0.1, { emissive: 0xff1308, emissiveIntensity: 0.7 });
  const led = finish(0xdfedff, 0.22, 0.1, { emissive: 0xbadfff, emissiveIntensity: 1.25 });
  car.userData.brakeLights = [brake];

  function mesh(geo, mat, parent = car) {
    const obj = new T.Mesh(geo, mat);
    obj.castShadow = !mat.transparent;
    parent.add(obj);
    return obj;
  }
  // Parameterized surface with consistent outside winding, including reflected parts.
  function patch(n, m, mat, point, out, parent = car) {
    const p = [],
      uv = [],
      idx = [];
    // Preserve the shared shell boundaries and revolving profiles in traffic.
    if (!detail && n < 36 && m < 36 && n !== 22 && parent === car) {
      n = n < 6 ? n : max(4, Math.round(n * 0.6));
      m = m < 4 ? m : max(2, Math.round(m * 0.6));
    }
    let flip = false;
    if (out) {
      const c = V(point(0.49, 0.49));
      const cross = V(point(0.51, 0.49))
        .sub(c)
        .cross(V(point(0.49, 0.51)).sub(c));
      flip = cross.dot(V(out)) < 0;
    }
    for (let j = 0; j <= m; j++)
      for (let i = 0; i <= n; i++) {
        const u = i / n,
          v = j / m;
        p.push(...point(u, v));
        uv.push(u, v);
        const k = (n + 1) * j + i,
          b = k + n + 1;
        if (i < n && j < m) {
          if (flip) idx.push(k, b, k + 1, b, b + 1, k + 1);
          else idx.push(k, k + 1, b, b, k + 1, b + 1);
        }
      }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(p, 3));
    geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return mesh(geo, mat, parent);
  }
  function ell(p, r, mat, parent = car, n = quality(16, 9)) {
    const obj = mesh(new T.SphereGeometry(1, n, max(4, n >> 1)), mat, parent);
    obj.position.set(...p);
    obj.scale.set(...r);
    return obj;
  }
  function box(p, r, mat, parent = car) {
    const obj = mesh(new T.BoxGeometry(...r), mat, parent);
    obj.position.set(...p);
    return obj;
  }
  function pin(a, b, r, mat, parent = car, n = quality(8, 5), rEnd = r) {
    const D = V(b).sub(V(a));
    const obj = mesh(new T.CylinderGeometry(rEnd, r, D.length(), n), mat, parent);
    obj.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), D.normalize());
    obj.position.set(...mix(a, b, 0.5));
    return obj;
  }
  function bead(pts, r, mat, n = pts.length * 2, closed = false, parent = car) {
    const curve = new T.CatmullRomCurve3(pts.map(V), closed);
    return mesh(new T.TubeGeometry(curve, n, r, quality(5, 3), closed), mat, parent);
  }
  const steps = (n, f) => Array.from({ length: n + 1 }, (_, i) => f(i / n));
  function graphic(w, h, draw, extra = {}) {
    if (typeof document === 'undefined') return carbon;
    const cnv = document.createElement('canvas');
    cnv.width = w;
    cnv.height = h;
    const ctx = cnv.getContext('2d');
    draw(ctx, w, h);
    const map = new T.CanvasTexture(cnv);
    map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = 4;
    return finish(0xffffff, 0.34, 0.18, { map, alphaTest: 0.3, ...extra });
  }
  function text(c, label, x, y, w, h, color, italic = false) {
    c.save();
    c.fillStyle = color;
    c.textBaseline = 'middle';
    c.font = (italic ? 'italic ' : '') + '900 100px Arial, sans-serif';
    c.translate(x, y);
    c.scale(w / c.measureText(label).width, h / 70);
    c.fillText(label, 0, 4);
    c.restore();
  }
  function wordmark(c, label, x, y, w, h, color) {
    const step = w / label.length;
    for (let i = 0; i < label.length; i++) text(c, label[i], x + i * step, y, step * 0.85, h, color);
  }
  // Coarse real dimensions control a denser longitudinal surface. The end
  // stations wrap around the four corners, leaving straighter sills inboard.
  //   z       half W   crown  valley  fender  belt
  const sections = [
    [-2.14, 0.813, 0.478, 0.478, 0.478, 0.478],
    [-2.08, 0.848, 0.515, 0.51, 0.52, 0.505],
    [-1.99, 0.887, 0.553, 0.549, 0.593, 0.536],
    [-1.86, 0.902, 0.597, 0.608, 0.687, 0.574],
    [-1.7, 0.911, 0.651, 0.669, 0.764, 0.628],
    [-1.53, 0.919, 0.698, 0.712, 0.8, 0.687],
    [-1.28, 0.922, 0.747, 0.761, 0.819, 0.731],
    [-1.06, 0.918, 0.786, 0.797, 0.823, 0.718],
    [-0.85, 0.901, 0.818, 0.82, 0.82, 0.711],
    [-0.59, 0.871, 0.829, 0.828, 0.816, 0.693],
    [-0.12, 0.853, 0.836, 0.833, 0.819, 0.681],
    [0.26, 0.854, 0.846, 0.84, 0.83, 0.695],
    [0.56, 0.875, 0.858, 0.854, 0.846, 0.729],
    [0.84, 0.91, 0.87, 0.871, 0.868, 0.776],
    [1.12, 0.931, 0.882, 0.889, 0.895, 0.803],
    [1.31, 0.932, 0.881, 0.884, 0.894, 0.8],
    [1.55, 0.92, 0.858, 0.861, 0.869, 0.77],
    [1.82, 0.898, 0.81, 0.818, 0.83, 0.728],
    [2.05, 0.86, 0.777, 0.783, 0.792, 0.72],
    [2.16, 0.799, 0.733, 0.733, 0.733, 0.733],
  ];
  const nose = -2.14,
    tail = 2.16;
  const zWrap = (s, u) =>
    s + pow(abs(u), 3.7) * (0.257 * smooth(-1.65, nose, s) - 0.225 * smooth(1.68, tail, s));
  const W = (s) => sample(sections, s, 1);
  function top(u, s, lift = 0) {
    const a = abs(u),
      w = W(s),
      c = sample(sections, s, 2),
      dip = sample(sections, s, 3);
    const f = sample(sections, s, 4),
      b = sample(sections, s, 5);
    const z = zWrap(s, u),
      crease = 0.009 * smooth(nose, -1.84, s) * smooth(-0.7, -1.22, s);
    const y = sample(
      [
        [0, c],
        [0.18, c - 0.0008],
        [0.331, lerp(c, dip, 0.55) + crease * 0.24],
        [0.365, lerp(c, dip, 0.78) - crease * 0.8],
        [0.488, dip],
        [0.608, lerp(dip, f, 0.3)],
        [0.748, lerp(dip, f, 0.87)],
        [0.818, f],
        [0.881, lerp(f, b, 0.078)],
        [0.933, lerp(f, b, 0.26)],
        [0.975, lerp(f, b, 0.56)],
        [0.994, lerp(f, b, 0.79)],
        [1, b],
      ],
      a,
    );
    return [u * w, y + lift, z];
  }
  function side(d, s, y, lift = 0) {
    const z = zWrap(s, 1),
      f = z < 0,
      r = f ? 0.355 : 0.389;
    const dist = hypot(abs(z) - 1.2295, max(y - (f ? 0.325 : 0.355), 0));
    const flare = (f ? 0.037984 : 0.017782) * smooth(r + (f ? 0.058 : 0.061), r + 0.01, dist);
    const taper = smooth(sample(sections, s, 5), 0.225, y);
    const waist = (f ? 0.035 : 0.043) * smooth(r, r + 0.275, dist);
    const end = smooth(-1.7, nose, s) + smooth(1.7, tail, s);
    const x = W(s) + flare - taper * lerp(waist, 0.012, end);
    return [d * (x + lift), y, z];
  }
  // The duplicate stations at the ends of each semicircle form vertical
  // returns below axle height. Nothing spans the tire opening.
  const stations = [];
  function straight(from, to, n) {
    for (const s of steps(n, (t) => lerp(from, to, t))) stations.push([s, 0.125]);
  }
  function arch(f) {
    const z = f ? -1.2295 : 1.2295,
      r = f ? 0.355 : 0.389,
      y = f ? 0.325 : 0.355;
    for (const a of steps(quality(28, 11), (t) => PI * t)) stations.push([z - r * cos(a), y + r * sin(a)]);
  }
  straight(nose, -1.5845, quality(17, 7));
  arch(true);
  straight(-0.8745, 0.8405, quality(29, 9));
  arch(false);
  straight(1.6185, tail, quality(16, 7));
  const N = stations.length - 1;
  const station = (v) => {
    const x = v * N,
      i = min(N - 1, Math.floor(x));
    return mix(stations[i], stations[i + 1], x - i);
  };
  const nc = quality(24, 11);
  // Cluster samples at the tightly curved shoulders.
  const shell = [patch(nc * 2, N, body, (u, v) => top(sin((u - 0.5) * PI), station(v)[0]), up)];
  for (const d of sides) {
    const outward = [d, 0, 0];
    const wall = (u, v) => {
      const [s, y] = station(u),
        belt = sample(sections, s, 5);
      return side(d, s, lerp(y, belt, v));
    };
    shell.push(patch(N, quality(9, 4), body, wall, outward));
    patch(
      N,
      1,
      black,
      (u, v) => {
        const p = wall(u, 0);
        p[0] -= v * d * 0.15;
        return p;
      },
      [0, -1, 0],
    );
    if (detail)
      for (const f of [true, false]) {
        const z = f ? -1.2295 : 1.2295,
          y = f ? 0.325 : 0.355,
          r = f ? 0.355 : 0.389;
        // A returned arch edge and a deep liner keep daylight out of each well.
        patch(
          quality(28, 11),
          2,
          black,
          (u, v) => {
            const a = u * PI;
            return [d * (0.95 - v * 0.42), y + (r + v * 0.024) * sin(a), z - (r + v * 0.024) * cos(a)];
          },
          [0, -1, 0],
        );
        pin([0.524 * d, y, z], [0.55 * d, y, z], y * 0.985, black, car, quality(24, 12));
      }
  }
  box([0, 0.136, 0], [1.39, 0.066, 3.96], black);

  // A fitted bumper surface allows the lamps, mesh and lips to share exactly
  // the same wrap as the bonnet and quarter panels.
  const frontZ = [
    [0.125, -2.191],
    [0.17, -2.198],
    [0.237, -2.19],
    [0.286, -2.188],
    [0.314, -2.202],
    [0.368, -2.212],
    [0.402, -2.208],
    [0.436, -2.185],
    [0.478, nose],
  ];
  const rearZ = [
    [0.125, 2.23],
    [0.235, 2.264],
    [0.33, 2.25],
    [0.407, 2.279],
    [0.43, 2.292],
    [0.474, 2.289],
    [0.525, 2.274],
    [0.567, 2.242],
    [0.615, 2.173],
    [0.673, 2.166],
    [0.697, 2.191],
    [0.713, 2.19],
    [0.733, tail],
  ];
  function face(f, u, y, lift = 0) {
    const end = f ? nose : tail,
      edge = side(1, end, y);
    const z = sample(f ? frontZ : rearZ, y);
    return [u * edge[0], y, lerp(z, edge[2], pow(abs(u), 3.7)) + (f ? -lift : lift)];
  }
  const faceRes = quality(38, 21);
  shell.push(
    patch(
      2 * nc,
      quality(13, 7),
      body,
      (u, v) => face(true, sin((u - 0.5) * PI), lerp(0.125, 0.478, v)),
      front,
    ),
  );
  shell.push(
    patch(
      2 * nc,
      quality(22, 12),
      body,
      (u, v) => face(false, sin((u - 0.5) * PI), lerp(0.125, 0.733, v)),
      back,
    ),
  );
  // Blend the normals at the joins without merging independent UV islands.
  const joins = new Map();
  if (detail)
    for (const panel of shell) {
      const { position: p, normal: n } = panel.geometry.attributes;
      for (let i = 0; i < p.count; i++) {
        const key =
          Math.round(p.getX(i) * 1e5) + ',' + Math.round(p.getY(i) * 1e5) + ',' + Math.round(p.getZ(i) * 1e5);
        if (!joins.has(key)) joins.set(key, []);
        joins.get(key).push([n, i]);
      }
    }
  for (const island of joins.values())
    if (island.length > 1) {
      const avg = new T.Vector3();
      for (const [n, i] of island) avg.add(new T.Vector3().fromBufferAttribute(n, i));
      avg.normalize();
      for (const [n, i] of island) n.setXYZ(i, avg.x, avg.y, avg.z);
    }
  const grille = detail
    ? graphic(
        128,
        128,
        (c, w, h) => {
          c.fillStyle = '#090a0c';
          c.fillRect(0, 0, w, h);
          c.strokeStyle = '#414346';
          c.lineWidth = 1.25;
          for (let i = -1; i < 8; i++)
            for (let j = -1; j < 10; j++) {
              c.beginPath();
              for (let k = 0; k <= 6; k++)
                c.lineTo(
                  i * 16 + (j % 2) * 8 + (8 * sin((k * PI) / 3)) / 0.866,
                  j * 16 + 10.67 * cos((k * PI) / 3),
                );
              c.stroke();
            }
        },
        { roughness: 0.54, metalness: 0.12 },
      )
    : carbon;
  if (grille.map) {
    grille.map.wrapS = grille.map.wrapT = T.RepeatWrapping;
    grille.map.repeat.set(11, 1.6);
  }
  function rollLip(f) {
    const direction = f ? front : back,
      zf = f ? -2.263 : 2.322;
    const cross = (u, v) => {
      const y = f ? lerp(0.074, 0.128, v) : lerp(0.111, 0.205, v);
      const x = (u * 2 - 1) * (f ? 0.87 : 0.841);
      const z = lerp(zf, f ? -1.865 : 1.924, pow(abs(u * 2 - 1), 3.45));
      return [x, y, z];
    };
    patch(faceRes, 1, carbon, cross, direction);
    patch(
      faceRes,
      2,
      carbon,
      (u, v) => {
        const p = cross(u, 1);
        p[2] += v * (f ? 0.16 : -0.19);
        p[1] += 0.006 * v;
        return p;
      },
      up,
    );
    patch(
      faceRes,
      1,
      carbon,
      (u, v) => {
        const p = cross(u, 0);
        p[2] += v * (f ? 0.248 : -0.244);
        return p;
      },
      [0, -1, 0],
    );
    for (const d of sides) {
      const e = cross((d + 1) / 2, 0),
        s = f ? -1.5845 : 1.6185;
      for (const [a, b] of [
        [0, 1],
        [1, 2],
        [2, 3],
        [3, 0],
      ]) {
        patch(
          quality(8, 4),
          1,
          carbon,
          (u, v) => {
            const y = lerp(e[1], f ? 0.067 : 0.092, u),
              h = lerp(f ? 0.129 : 0.205, 0.132, u);
            const x = lerp(abs(e[0]), f ? 0.956 : 0.949, 1 - (1 - u) * (1 - u));
            const corners = [
              [x, y],
              [x, h],
              [x - 0.135, h],
              [x - 0.135, y],
            ];
            const [X, Y] = mix(corners[a], corners[b], v);
            return [d * X, Y, lerp(e[2], s, u)];
          },
          a === 0 ? [d, 0, 0] : a === 1 ? up : a === 2 ? [-d, 0, 0] : [0, -1, 0],
        );
      }
    }
  }
  rollLip(true);
  rollLip(false);
  // Full-width deep black air dam, with recessed rounded radiator opening.
  patch(
    faceRes,
    8,
    carbon,
    (u, v) => {
      const x = u * 2 - 1;
      return face(
        true,
        x * (0.906 - 0.127 * v),
        0.128 + (0.167 + 0.057 * pow(x, 4)) * v,
        detail ? 0.005 : 0.013,
      );
    },
    front,
  );
  const intake = (u, v, h) => {
    const x = 2 * u - 1;
    return face(true, x * (0.654 + 0.028 * pow(sin(v * PI), 0.45) - 0.043 * v), lerp(0.145, 0.274, v), h);
  };
  if (detail) patch(faceRes, 5, grille, (u, v) => intake(u, v, 0.014), front);
  for (const d of sides) {
    const lamp = (u, v, h) =>
      face(true, d * (0.33 + 0.453 * u), 0.299 + 0.031 * v + 0.022 * u - 0.011 * smooth(0.8, 1, u), h);
    patch(12, 2, gloss, (u, v) => lamp(u, v, 0.009), front);
    patch(10, 1, led, (u, v) => lamp(0.253 + 0.68 * u, 0.4 + v * 0.285, 0.016), front);
    patch(
      12,
      4,
      black,
      (u, v) => face(true, d * (0.674 + 0.135 * u - 0.047 * v), lerp(0.14, 0.3, v), 0.013),
      front,
    );
  }
  // Tail fascia, carbon lower shroud, diffuser and paired central outlets.
  const rearPanel = (u, v, lift = 0) => {
    const x = u * 2 - 1;
    return face(false, x * (1 - 0.099 * v - 0.053 * pow(v, 7)), lerp(0.155, 0.451 - 0.009 * x * x, v), lift);
  };
  patch(faceRes, 9, carbon, (u, v) => rearPanel(u, v, detail ? 0.008 : 0.015), back);
  for (const d of sides) {
    if (detail) patch(7, 8, grille, (u, v) => rearPanel((1 + d * (0.84 + 0.16 * u)) / 2, v, 0.013), back);
    patch(17, 1, accent, (u, v) => rearPanel((1 + d * (u * 0.998)) / 2, 0.969 + v * 0.03, 0.012), back);
  }
  const lip = (u, v) => {
    const x = u * 2 - 1;
    return [x * 0.768, 0.094 + v * (0.137 - 0.108 * smooth(0.833, 0.962, abs(x))), 2.308 - 0.235 * x ** 4];
  };
  patch(faceRes, 4, black, lip, back);
  if (detail)
    bead(
      steps(42, (t) => lip(t, 1)),
      0.009,
      brushed,
      42,
    );
  if (detail)
    for (let i = -3; i <= 3; i++) {
      if (!i) continue;
      const x = i * 0.18;
      const fin = box([x, 0.134, 2.134], [0.012, 0.135, 0.3], carbon);
      fin.rotation.x = -0.083;
    }
  for (const d of sides) {
    const x = d * 0.064;
    pin([x, 0.194, 2.187], [x, 0.194, 2.32], 0.057, brushed, car, quality(28, 11));
    pin([x, 0.194, 2.282], [x, 0.194, 2.322], 0.0525, black, car, quality(28, 11));
  }
  // Iconic full-width signature. The outer lenses dip below the centre line.
  const tailLine = (u, v, h) => {
    const x = u * 2 - 1;
    return face(false, x * (0.972 + 0.028 * v), 0.621 + 0.068 * v - 0.015 * pow(x, 4), h);
  };
  patch(faceRes, 5, gloss, (u, v) => tailLine(u, v, 0.011), back);
  patch(
    faceRes,
    3,
    detail ? finish(0x550812, 0.185, 0.24) : black,
    (u, v) => tailLine(0.017 + 0.966 * u, 0.26 + 0.639 * v, 0.017),
    back,
  );
  patch(faceRes, 1, brake, (u, v) => tailLine(0.032 + 0.936 * u, 0.555 + 0.206 * v, 0.022), back);
  for (const d of sides) {
    const lamp = (u, v, h) =>
      tailLine(
        (1 + d * (0.468 + 0.446 * u + 0.052 * v)) * 0.5,
        -0.52 + v * 0.85 + 0.228 * pow(1 - u, 8) + 0.13 * u * u,
        h,
      );
    patch(17, 3, gloss, (u, v) => lamp(u, v, 0.022), back);
    patch(15, 1, brushed, (u, v) => lamp(0.026 + 0.931 * u, 0.306 + 0.19 * v, 0.026), back);
    // The clear outboard returns continue along the rear quarters.
    patch(
      quality(10, 5),
      3,
      gloss,
      (u, v) => {
        const s = tail - u * (0.146 + 0.072 * v);
        const y = lerp(0.599, 0.675, v) + 0.027 * u;
        const p = side(d, s, y, 0.004);
        const q = tailLine((1 + d) * 0.5, v, 0.011);
        return mix(q, p, smooth(0, 0.35, u));
      },
      [d, 0, 0],
    );
    if (detail)
      patch(8, 1, brushed, (u, v) => side(d, tail - 0.042 - u * 0.099, 0.613 + 0.026 * u + 0.01 * v, 0.009), [
        d,
        0,
        0,
      ]);
  }
  const rainLamp = finish(0xb1080d, 0.23, 0.18, { emissive: 0xfe0300, emissiveIntensity: 0.24 });
  box([0, 0.495, 2.285], [0.133, 0.078, 0.025], black);
  if (detail)
    for (let i = -2; i <= 2; i++)
      for (let j = -1; j <= 1; j++)
        pin(
          [i * 0.023, 0.495 + j * 0.021, 2.292],
          [i * 0.023, 0.495 + j * 0.021, 2.301],
          0.008,
          rainLamp,
          car,
          6,
        );
  if (detail)
    for (const [x, y, z] of [
      [0.404, 0.325, 2.25],
      [0.314, 0.368, -2.191],
    ]) {
      const d = Math.sign(z);
      ell([x, y, z], [0.066, 0.03, 0.016], black, car, 9);
      const strap = box([x, y - 0.04, z + d * 0.026], [0.044, 0.12, 0.011], red);
      strap.rotation.x = -d * 0.48;
    }
  // The raised engine cover follows the rear deck. Its two outer slots are
  // separate from the central radiator screen.
  function deck(u, v) {
    const x = u * 2 - 1,
      r = abs(x),
      edge = 1 - 0.82 * pow(r, 6);
    const s = lerp(1.53, 2.082 - 0.086 * x * x, v);
    const p = top(0.822 * x, s);
    p[1] += 0.134 * edge * pow(v, 1.44) - 0.005;
    return p;
  }
  patch(faceRes, 9, body, deck, up);
  const scoop = (u, v, h) => {
    const x = u * 2 - 1;
    const p = deck(u, 1),
      q = top(x * 0.822, 2.144);
    const t = mix(q, p, v);
    t[2] += h;
    return t;
  };
  patch(faceRes, 2, body, (u, v) => scoop(u, v, 0), back);
  patch(
    22,
    3,
    grille,
    (u, v) => scoop(0.5 + (u - 0.5) * (0.629 + 0.025 * sin(PI * v)), 0.155 + v * 0.662, 0.006),
    back,
  );
  for (const d of sides) {
    patch(
      10,
      5,
      gloss,
      (u, v) =>
        scoop(
          0.5 + d * (0.377 + (u - 0.5) * (0.055 + 0.034 * pow(sin(PI * v), 0.42))),
          0.14 + 0.631 * v,
          0.006,
        ),
      back,
    );
    patch(
      6,
      4,
      body,
      (u, v) => {
        const a = deck((d + 1) / 2, u);
        return mix(a, top(d * 0.882, lerp(1.53, 2.08, u)), v);
      },
      [d, 0, 0],
    );
  }

  // Two registered colour bands run across the bonnet, roof and raised deck.
  // All livery textures are drawn locally. The wing has print on both faces.
  const stripe = (u, surf) => surf((u - 0.5) * 0.156);
  const word = graphic(1024, 128, (c, w, h) => {
    wordmark(c, 'PORSCHE', 24, 59, w - 35, 68, '#edeff1');
  });
  const windscreen = graphic(1024, 128, (c, w, h) => {
    c.fillStyle = '#f5f6f5';
    c.fillRect(0, 0, w, h);
    wordmark(c, 'PORSCHE', 116, 59, w - 219, 67, '#0e1014');
    c.fillStyle = accentHex;
    c.fillRect(0, 0, 60, h);
    c.fillRect(w - 60, 0, 60, h);
    c.fillStyle = '#141718';
    c.fillRect(62, 0, 16, h);
    c.fillRect(w - 78, 0, 16, h);
  });
  const raceNumber = graphic(256, 128, (c, w, h) => {
    text(c, String(number), 8, 62, w - 16, 104, '#ffdd2e', true);
  });
  const badge =
    detail &&
    graphic(128, 160, (c, w, h) => {
      c.beginPath();
      c.moveTo(4, 14);
      c.quadraticCurveTo(w / 2, 0, w - 4, 14);
      c.bezierCurveTo(w - 5, 111, w - 8, 121, w / 2, h - 7);
      c.bezierCurveTo(8, 121, 5, 111, 4, 14);
      c.fillStyle = '#d6a34a';
      c.fill();
      c.lineWidth = 5;
      c.strokeStyle = '#33220e';
      c.stroke();
      c.clip();
      text(c, 'PORSCHE', 14, 22, w - 28, 15, '#231504');
      for (let i = 0; i < 4; i++) {
        c.fillStyle = i % 2 ? '#120e0f' : '#b31919';
        c.fillRect(64, 38 + i * 13, 60, 12);
        c.fillRect(4, 90 + i * 13, 60, 12);
      }
      c.fillStyle = '#d5a853';
      c.fillRect(44, 58, 39, 44);
      c.fillStyle = '#1d150f';
      c.beginPath();
      c.moveTo(47, 80);
      c.lineTo(71, 68);
      c.lineTo(74, 94);
      c.lineTo(60, 91);
      c.fill();
    });
  const doorPanel = graphic(384, 384, (c, w, h) => {
    c.fillStyle = '#0d1016';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#f5f5f4';
    c.fillRect(5, 67, w - 10, h - 72);
    c.fillStyle = accentHex;
    c.fillRect(19, 16, 12, 36);
    wordmark(c, 'APEX HOUR', 52, 33, w - 69, 27, '#f3f4f5');
    text(c, String(number), 37, 212, w - 70, 217, '#101216', true);
    wordmark(c, 'MOTORSPORT', 64, 351, w - 123, 17, '#191b20');
  });
  const rearText =
    detail &&
    graphic(512, 128, (c, w, h) => {
      text(c, 'GT3', 9, 58, 222, 77, '#ffffff', true);
      text(c, 'Cup', 245, 64, 229, 60, '#e7e8e8', true);
    });
  const endNumber =
    detail &&
    graphic(256, 128, (c, w, h) => {
      text(c, String(number), 50, 64, 143, 79, '#ffffff', true);
      c.fillStyle = accentHex;
      c.fillRect(16, 10, 11, h - 20);
    });
  const sideLogo =
    detail &&
    graphic(512, 128, (c, w, h) => {
      wordmark(c, 'PORSCHE', 1, 63, w - 9, 53, '#f0f3f6');
    });
  if (detail) patch(10, 2, rearText, (u, v) => face(false, (u - 0.5) * 0.402, 0.272 + 0.086 * v, 0.025), back);
  patch(5, 8, accent, (u, v) => stripe(u, (x) => top(x / W(-1.93 + v * 1.014), -1.93 + v * 1.014, 0.003)), up);
  patch(4, 4, accent, (u, v) => stripe(u, (x) => top(x / W(-2.146 + v * 0.21), -2.146 + v * 0.21, 0.004)), up);
  patch(4, 9, accent, (u, v) => face(true, (u - 0.5) * 0.191, 0.293 + 0.189 * v, 0.006), front);
  patch(4, 11, accent, (u, v) => face(false, (u - 0.5) * 0.199, 0.451 + 0.179 * v, 0.008), back);
  if (detail) patch(2, 2, badge, (u, v) => top((0.5 - u) * 0.081, -2.051 + 0.088 * v, 0.009), up);
  patch(
    5,
    8,
    accent,
    (u, v) => {
      const p = deck(0.5 + (u - 0.5) * 0.106, 0.134 + 0.866 * v);
      p[1] += 0.005;
      return p;
    },
    up,
  );
  // Tumblehome, roof crown and curved glazing share perimeter curves. The
  // station is measured down the centre; each screen bows toward the ends.
  //    s      height  cap X   cap drop  sweep    base X
  const canopy = [
    [-0.972, 0.788, 0.681, 0.006, 0.167, 0.769],
    [-0.885, 0.842, 0.667, 0.012, 0.162, 0.768],
    [-0.56, 1.022, 0.62, 0.029, 0.124, 0.761],
    [-0.289, 1.16, 0.575, 0.043, 0.07, 0.75],
    [-0.109, 1.223, 0.549, 0.051, 0.023, 0.745],
    [0.148, 1.252, 0.538, 0.052, 0.0, 0.737],
    [0.431, 1.246, 0.536, 0.05, -0.012, 0.742],
    [0.702, 1.204, 0.546, 0.046, -0.037, 0.751],
    [1.032, 1.105, 0.568, 0.044, -0.066, 0.778],
    [1.356, 0.985, 0.598, 0.038, -0.073, 0.779],
    [1.589, 0.899, 0.625, 0.024, -0.065, 0.778],
    [1.788, 0.792, 0.634, 0.015, -0.052, 0.753],
  ];
  const cap = (x, s, h = 0) => [
    x * sample(canopy, s, 2),
    sample(canopy, s) - sample(canopy, s, 3) * (0.565 * x * x + 0.435 * pow(x, 8)) + h,
    s + sample(canopy, s, 4) * x * x,
  ];
  function pillar(d, s, v, h = 0) {
    const p = cap(d, s),
      x = sample(canopy, s, 5);
    const q = top((d * x) / W(p[2]), p[2], -0.008);
    const t = mix(q, p, v);
    t[0] += d * (0.025 * pow(sin(v * PI), 0.84) + h);
    return t;
  }
  patch(4, 10, accent, (u, v) => stripe(u, (x) => cap(x / 0.543, lerp(-0.175, 0.609, v), 0.002)), up);
  for (const d of sides) {
    patch(1, 10, carbon, (u, v) => cap(d * (0.172 + 0.031 * u), lerp(-0.175, 0.609, v), 0.003), up);
    patch(
      1,
      10,
      carbon,
      (u, v) => top((d * (0.094 + 0.017 * u)) / W(-1.705 + v * 0.79), -1.705 + v * 0.79, 0.004),
      up,
    );
  }
  patch(quality(18, 9), 3, windscreen, (u, v) => cap(1 - 2 * u, lerp(-0.302, -0.174, v), 0.006), front);
  patch(5, 2, raceNumber, (u, v) => cap(0.869 - 0.314 * u, lerp(-0.445, -0.315, v), 0.006), front);
  const roofRes = quality(20, 10),
    sideRes = quality(30, 14);
  // The glass sections are openings. Only the gaskets and pillars are opaque.
  for (const [start, end, mat, n] of [
    [-0.972, -0.919, gloss, 3],
    [-0.919, -0.175, glass, 11],
    [-0.175, 0.608, body, 12],
    [0.608, 1.584, glass, 14],
    [1.584, 1.788, body, 5],
  ]) {
    patch(roofRes, quality(n, max(2, n >> 1)), mat, (u, v) => cap(2 * u - 1, lerp(start, end, v)), up);
    if (mat === glass) {
      for (const d of sides)
        patch(2, n, gloss, (u, v) => cap(d * (1 - 0.059 * u), lerp(start, end, v), 0.0022), up);
      for (const s of [start, end])
        patch(roofRes, 1, gloss, (u, v) => cap(2 * u - 1, s + 0.021 * (v - 0.5), 0.003), up);
    }
  }
  const windowOutline = [
    [-0.766, 0.04, 0.048],
    [-0.699, 0.043, 0.392],
    [-0.522, 0.047, 0.716],
    [-0.221, 0.047, 0.867],
    [0.018, 0.044, 0.904],
    [0.292, 0.045, 0.92],
    [0.515, 0.044, 0.903],
    [0.786, 0.053, 0.841],
    [0.997, 0.07, 0.733],
    [1.107, 0.099, 0.618],
    [1.165, 0.169, 0.455],
    [1.186, 0.286, 0.286],
  ];
  for (const d of sides) {
    const normal = [d, 0, 0];
    const pane = (u, v, h = 0) => {
      const s = lerp(-0.766, 1.186, u);
      return pillar(d, s, lerp(sample(windowOutline, s, 1), sample(windowOutline, s, 2), v), h);
    };
    for (const [a, b] of [
      [-0.972, -0.766],
      [1.186, 1.788],
    ]) {
      patch(quality(12, 6), 7, body, (u, v) => pillar(d, lerp(a, b, u), v), normal);
    }
    // Lower and upper webs surround the quarter light.
    for (const v0 of [0, 1]) {
      patch(
        sideRes,
        3,
        body,
        (u, v) => {
          const s = lerp(-0.766, 1.186, u);
          return pillar(d, s, lerp(v0, sample(windowOutline, s, 1 + v0), v));
        },
        normal,
      );
    }
    patch(sideRes, 7, glass, (u, v) => pane(u, v), normal);
    patch(2, 6, gloss, (u, v) => pane(0.599 + 0.045 * u + 0.032 * v, v, 0.003), normal);
    if (detail) {
      const border = steps(sideRes, (u) => pane(u, 0)).concat(
        steps(sideRes, (u) => pane(1 - u, 1)).slice(1, -1),
      );
      bead(border, 0.009, gloss, sideRes * 3, true);
      for (let i = 0; i < 6; i++) {
        patch(
          2,
          3,
          carbon,
          (u, v) => pane(0.717 + 0.033 * i + 0.017 * u + 0.043 * v, 0.13 + (0.65 - i * 0.044) * v, 0.004),
          normal,
        );
      }
      const q = pane(0.689, 0.268, 0.004);
      ell(q, [0.009, 0.032, 0.032], gloss, car, 10).rotation.z = d * 0.36;
    }
    // The skirt follows the flare but its bottom edge remains nearly straight.
    const skirt = (u, v) => {
      const z = lerp(-0.8745, 0.8405, u);
      const y = sample(
        [
          [0, 0.076],
          [0.3, 0.117],
          [0.55, 0.145],
          [0.8, 0.152],
          [1, 0.204],
        ],
        v,
      );
      const edge = lerp(0.952, 0.936, u) - 0.051 * sin(u * PI);
      const base = side(d, z, y);
      const x = lerp(edge, abs(base[0]) - 0.004, smooth(0.518, 1, v));
      return [d * (x - 0.009 * smooth(0.34, 0, v)), y, z];
    };
    patch(quality(20, 8), 6, body, skirt, normal);
    patch(
      quality(20, 8),
      2,
      carbon,
      (u, v) => {
        const p = skirt(u, 0.25 * v);
        p[0] += d * 0.005;
        return p;
      },
      normal,
    );
    patch(
      quality(20, 8),
      1,
      carbon,
      (u, v) => {
        const p = skirt(u, 0);
        p[0] -= d * 0.2 * v;
        return p;
      },
      [0, -1, 0],
    );
    for (const e of [0, 1])
      patch(
        1,
        5,
        carbon,
        (u, v) => {
          const p = skirt(e, v);
          p[0] -= u * d * 0.124;
          return p;
        },
        e ? back : front,
      );
    // Body side extras follow y,z coordinates on the same loft as the doors.
    function skin(z, y, h = 0.003) {
      const b = sample(sections, z, 5);
      if (y <= b) return side(d, z, y, h);
      let l = 0.74,
        r = 1;
      for (let i = 0; i < 12; i++) {
        const mid = (l + r) * 0.5;
        if (top(mid, z)[1] > y) l = mid;
        else r = mid;
      }
      return [d * (r * W(z) + h), y, z];
    }
    // The accent rises from the side sill and wraps into the turbo intake.
    const livery = (u, v, h) => {
      const y = lerp(0.162, 0.718, v);
      const z = lerp(-0.874 + 1.428 * pow(v, 0.676), 0.783 - 0.163 * v, u);
      return skin(z, y, h);
    };
    const split = (v) => 0.125 + 0.14 * pow(v, 4);
    patch(3, 10, accent, (u, v) => livery(u * split(v), v, 0.007), normal);
    patch(14, 10, carbon, (u, v) => livery(lerp(split(v), 1, u), v, 0.007), normal);
    if (detail)
      patch(7, 3, sideLogo, (u, v) => skin(0.157 + (0.5 - u) * d * 0.699, 0.225 + 0.107 * v, 0.013), normal);
    patch(6, 7, doorPanel, (u, v) => skin(-0.303 + (0.5 - u) * d * 0.402, 0.348 + v * 0.392, 0.012), normal);
    const cooler = (u, v, h) => {
      const w = 0.048 + 0.043 * v + 0.021 * pow(sin(PI * v), 0.4);
      return skin(
        0.631 + 0.143 * v + (u - 0.5) * 2 * w,
        0.516 + 0.252 * v - 0.023 * pow(2 * u - 1, 4) * (v - 0.5) * 2 + 0.024 * (u - 0.5),
        h,
      );
    };
    patch(8, 10, gloss, (u, v) => cooler(u, v, 0.007), normal);
    if (detail) patch(7, 8, grille, (u, v) => cooler(0.088 + 0.838 * u, 0.08 + 0.826 * v, 0.011), normal);
    if (detail) {
      const seam = [
        [-0.712, 0.8],
        [-0.756, 0.715],
        [-0.775, 0.622],
        [-0.733, 0.256],
        [-0.688, 0.209],
        [-0.269, 0.205],
        [0.169, 0.228],
        [0.307, 0.278],
        [0.407, 0.402],
        [0.497, 0.622],
        [0.492, 0.754],
        [0.439, 0.822],
      ];
      bead(
        seam.map(([z, y]) => skin(z, y)),
        0.0024,
        black,
        39,
      );
      const handle = skin(0.295, 0.665, 0.001);
      ell(handle, [0.009, 0.031, 0.119], gloss, car, 16);
      ell([handle[0] + d * 0.011, 0.67, 0.294], [0.012, 0.018, 0.111], body, car, 14);
    }
    // Two-piece mirrors with a black stalk and inset silver rear glass.
    pin([d * 0.756, 0.766, -0.486], [d * 0.961, 0.875, -0.454], 0.042, carbon, car, 8, 0.021);
    if (detail) ell([d * 0.953, 0.897, -0.464], [0.125, 0.059, 0.075], black, car, 16);
    ell([d * 0.953, 0.915, -0.465], [0.128, 0.052, 0.077], accent, car, quality(16, 8));
    if (detail) ell([d * 0.954, 0.902, -0.407], [0.104, 0.041, 0.014], metal, car, 14).rotation.y = -d * 0.2;
  }
  // Keep the exterior driver and the detailed interior separate. Looking through
  // the visor from the rear of a helmet would obstruct the driver's camera.
  if (detail) {
    const cabin = (car.userData.cabin = new T.Group());
    const cockpit = (car.userData.cockpit = new T.Group());
    cockpit.visible = false;
    car.add(cabin, cockpit);
    // The parcel shelf covers this cut-out in exterior views. Preserve the
    // smoothed normals on its edge and leave space for the instrument column.
    const shellGeo = shell[0].geometry,
      p = shellGeo.attributes.position;
    const inside = (i) => abs(p.getX(i)) < 0.665 && p.getZ(i) > -0.804 && p.getZ(i) < 1.365;
    const idx = shellGeo.index.array,
      exterior = [];
    for (let i = 0; i < idx.length; i += 3) {
      if (inside(idx[i]) && inside(idx[i + 1]) && inside(idx[i + 2])) continue;
      exterior.push(idx[i], idx[i + 1], idx[i + 2]);
    }
    shellGeo.setIndex(exterior);

    patch(
      12,
      24,
      black,
      (u, v) => {
        const z = lerp(-0.899, 1.574, v),
          x = (u - 0.5) * 1.331;
        return top(x / W(z), z, 0.008);
      },
      up,
      cabin,
    );
    box([0, 0.851, -0.505], [1.08, 0.07, 0.21], carbon, cabin);
    for (const d of sides) {
      pin([d * 0.53, 0.86, 0.45], [-d * 0.49, 1.154, 0.51], 0.021, metal);
      pin([d * 0.56, 0.867, 1.378], [d * 0.463, 1.147, 0.498], 0.023, metal);
      pin([d * 0.61, 0.834, -0.553], [d * 0.502, 1.113, -0.161], 0.021, metal);
      pin([d * 0.502, 1.113, -0.161], [d * 0.463, 1.147, 0.498], 0.021, metal);
      pin([d * 0.522, 1.116, 0.469], [d * 0.595, 0.822, 0.385], 0.021, metal);
    }
    pin([-0.523, 1.137, 0.49], [0.523, 1.137, 0.49], 0.018, metal);
    ell([-0.325, 0.988, 0.218], [0.187, 0.17, 0.083], black, cabin, 12).rotation.x = 0.17;
    for (const d of sides)
      box([-0.325 + d * 0.154, 1.055, 0.142], [0.079, 0.155, 0.246], carbon, cabin).rotation.y = d * 0.235;
    ell([-0.325, 1.019, 0.022], [0.123, 0.133, 0.157], accent, cabin);
    ell([-0.325, 1.034, -0.035], [0.127, 0.063, 0.125], gloss, cabin);
    const steer = mesh(new T.TorusGeometry(0.131, 0.014, 6, 18), carbon, cabin);
    steer.position.set(-0.325, 0.925, -0.333);
    steer.rotation.x = -0.3;
    box([-0.325, 0.916, -0.33], [0.155, 0.097, 0.053], black, cabin);
    box([0, 1.12, -0.286], [0.201, 0.058, 0.034], black, cabin);
    pin([0, 1.144, -0.286], [0, 1.198, -0.221], 0.008, black, cabin);
    bead(
      steps(10, (u) => cap(0.03 - 0.09 * u, lerp(-0.921, -0.28, u), 0.013)),
      0.008,
      black,
      11,
    );

    // The racing wheel turns around the tilted column. The cluster reports
    // the same driver inputs, speed, selected gear and revs as the simulation.
    const seatX = -0.325;
    const dash = finish(0x22262a, 0.81, 0.035);
    const fascia = graphic(
      64,
      64,
      (c) => {
        c.fillStyle = '#1a1b20';
        c.fillRect(0, 0, 64, 64);
        for (let y = 0; y < 8; y++)
          for (let x = 0; x < 8; x++) {
            const vertical = (x + y) % 4 < 2;
            c.fillStyle = vertical ? '#282a30' : '#16181b';
            c.fillRect(x * 8, y * 8, 8, 8);
            c.fillStyle = vertical ? '#34363c' : '#24262b';
            for (let k = 0; k < 8; k += 3)
              c.fillRect(
                x * 8 + (vertical ? k : 0),
                y * 8 + (vertical ? 0 : k),
                vertical ? 1 : 8,
                vertical ? 8 : 1,
              );
          }
      },
      { roughness: 0.44, metalness: 0.23 },
    );
    if (fascia.map) {
      fascia.map.wrapS = fascia.map.wrapT = T.RepeatWrapping;
      fascia.map.repeat.set(11, 4);
    }
    const plane = (parent, pos, w, h, mat) => {
      const panel = mesh(new T.PlaneGeometry(w, h), mat, parent);
      panel.position.set(...pos);
      return panel;
    };
    const lit = (texture) =>
      new T.MeshBasicMaterial({
        map: texture || null,
        color: texture ? 0xffffff : 0x11141c,
        toneMapped: false,
      });
    // Trim on the inside of the roof, pillars and frame is opaque from inside.
    patch(24, 6, dash, (u, v) => cap(2 * u - 1, lerp(-0.205, 0.491, v), -0.015), [0, -1, 0], cockpit);
    patch(24, 4, black, (u, v) => cap(2 * u - 1, lerp(-0.261, -0.204, v), -0.01), [0, -1, 0], cockpit);
    for (const d of sides) {
      const normal = [-d, 0, 0];
      patch(9, 4, dash, (u, v) => pillar(d, lerp(-0.965, -0.691, u), v, -0.01), normal, cockpit);
      patch(14, 3, dash, (u, v) => pillar(d, lerp(-0.705, 0.46, u), 0.82 + 0.18 * v, -0.01), normal, cockpit);
      patch(
        14,
        3,
        dash,
        (u, v) => cap(d * (0.935 + 0.065 * v), lerp(-0.919, -0.182, u), -0.006),
        [0, -1, 0],
        cockpit,
      );
      patch(
        12,
        2,
        fascia,
        (u, v) => [d * (0.708 + 0.016 * v), 0.57 + v * 0.262, lerp(-0.812, 0.46, u)],
        normal,
        cockpit,
      );
      patch(
        9,
        3,
        dash,
        (u, v) => [d * (0.633 + 0.088 * v), 0.842 - 0.021 * v, lerp(-0.752, 0.27, u)],
        up,
        cockpit,
      );
      pin([d * 0.707, 0.827, -0.766], [d * 0.724, 0.81, 0.46], 0.018, dash, cockpit);
      pin([d * 0.604, 0.828, -0.566], [d * 0.508, 1.11, -0.168], 0.028, black, cockpit);
      pin([d * 0.514, 1.108, -0.181], [d * 0.459, 1.143, 0.49], 0.026, dash, cockpit);
      pin([d * 0.522, 1.076, -0.212], [d * 0.518, 1.089, -0.197], 0.03, brushed, cockpit);
      pin([d * 0.6, 0.871, -0.515], [d * 0.595, 0.884, -0.497], 0.031, satin, cockpit);
    }
    const hoodY = (x) => 0.846 + 0.07 * pow(max(0, 1 - pow((x - seatX) / 0.261, 2)), 2);
    const hood = (u, v) => {
      const x = lerp(-0.699, 0.7, u);
      return [x, lerp(0.823, hoodY(x), v) + 0.011 * sin(PI * v), lerp(-0.903 + 0.123 * x * x, -0.503, v)];
    };
    patch(54, 5, dash, hood, up, cockpit);
    bead(
      steps(52, (u) => hood(u, 1)),
      0.008,
      dash,
      57,
      false,
      cockpit,
    );
    patch(
      54,
      3,
      fascia,
      (u, v) => {
        const p = hood(u, 1);
        p[1] = lerp(0.507, p[1], v);
        p[2] -= 0.092 * (1 - v);
        return p;
      },
      back,
      cockpit,
    );
    for (const d of sides) {
      const x = seatX + d * 0.172;
      pin([x, 0.804, -0.531], [x, 0.804, -0.481], 0.036, brushed, cockpit, 18);
      pin([x, 0.804, -0.485], [x, 0.804, -0.48], 0.032, black, cockpit, 18);
      for (let i = -1; i <= 1; i++) box([x, 0.803 + i * 0.012, -0.477], [0.054, 0.003, 0.012], carbon, cockpit);
    }
    // Passenger-side shelf, emergency cutout and centre switch bank.
    for (let i = 0; i < 6; i++) {
      patch(
        3,
        1,
        black,
        (u, v) => {
          const point = hood(0.561 + u * 0.148, 0.33 + i * 0.081 + v * 0.033);
          point[1] += 0.002;
          return point;
        },
        up,
        cockpit,
      );
    }
    box([0.341, 0.756, -0.482], [0.551, 0.159, 0.032], black, cockpit);
    box([0.341, 0.749, -0.462], [0.551, 0.031, 0.009], carbon, cockpit);
    pin([0.156, 0.778, -0.476], [0.156, 0.778, -0.435], 0.036, brushed, cockpit, 18);
    pin([0.156, 0.778, -0.436], [0.156, 0.778, -0.422], 0.029, red, cockpit, 18);
    pin([0.156, 0.778, -0.423], [0.156, 0.778, -0.417], 0.024, accent, cockpit, 18);
    const cutout = graphic(128, 128, (c) => {
      c.strokeStyle = '#600a03';
      c.lineWidth = 8;
      c.beginPath();
      c.arc(64, 64, 51, 0, TAU);
      c.stroke();
      text(c, 'E', 41, 65, 47, 63, '#ffe5cb');
    });
    plane(cockpit, [0.156, 0.778, -0.416], 0.044, 0.044, cutout);
    pin([0.272, 0.769, -0.477], [0.272, 0.769, -0.406], 0.017, brushed, cockpit, 12);
    for (let i = 0; i < 3; i++) {
      patch(
        2,
        1,
        rubber,
        (u, v) => [0.272 - 0.137 * u, 0.768 + (i - 1) * (0.074 * u + 0.008) + 0.012 * v, -0.402 + 0.374 * u],
        back,
        cockpit,
      );
    }
    const panelInk = graphic(128, 288, (c) => {
      c.fillStyle = '#12151b';
      c.fillRect(0, 0, 128, 288);
      const labels = ['IGN', 'START', 'WIP', 'WASH', 'RAIN', 'FAN', 'FUEL', 'MAP', 'RAD', 'MAIN'];
      labels.forEach((label, i) => {
        const x = 8 + 60 * (i % 2),
          y = 5 + 56 * Math.floor(i / 2);
        c.strokeStyle = i === 1 ? '#e93c18' : '#737c89';
        c.lineWidth = 3;
        c.strokeRect(x, y, 49, 47);
        text(c, label, x + 6, y + 23, 37, 13, i === 1 ? '#ff7852' : '#bfdefa');
      });
    });
    box([-0.06, 0.73, -0.461], [0.111, 0.233, 0.065], carbon, cockpit);
    plane(cockpit, [-0.06, 0.73, -0.427], 0.092, 0.21, lit(panelInk.map));
    for (const d of sides) {
      for (const y of [0.631, 0.831])
        pin([-0.06 + d * 0.048, y, -0.427], [-0.06 + d * 0.048, y, -0.426], 0.003, metal, cockpit, 6);
    }
    const cluster = new T.Group();
    cluster.position.set(seatX, 0.845, -0.489);
    cluster.rotation.x = -0.265;
    cockpit.add(cluster);
    box([0, 0, 0], [0.295, 0.122, 0.039], carbon, cluster);
    for (const d of sides) {
      for (const y of [-0.049, 0.049])
        pin([d * 0.142, y, 0.019], [d * 0.142, y, 0.022], 0.003, brushed, cluster, 7);
    }
    const display = graphic(512, 192, () => {});
    const pixels = display.map?.image?.getContext('2d');
    if (display.map) {
      display.map.generateMipmaps = false;
      display.map.minFilter = T.LinearFilter;
    }
    plane(cluster, [0, 0, 0.021], 0.274, 0.106, lit(display.map));
    // The player sees the illuminated paddle controls on the carbon yoke.
    const column = new T.Group(),
      yoke = new T.Group();
    column.position.set(seatX, 0.75, -0.357);
    column.rotation.x = -0.288;
    cockpit.add(column);
    column.add(yoke);
    cockpit.userData.yoke = yoke;
    pin([0, 0, -0.176], [0, 0, 0], 0.043, black, column, 18);
    const outline = [
      [-0.078, 0.043],
      [-0.132, 0.072],
      [-0.152, 0.057],
      [-0.15, 0.036],
      [-0.087, 0.014],
      [-0.074, -0.051],
      [-0.039, -0.077],
      [0.039, -0.077],
      [0.074, -0.051],
      [0.087, 0.014],
      [0.15, 0.036],
      [0.152, 0.057],
      [0.132, 0.072],
      [0.078, 0.043],
      [0, 0.054],
    ];
    const shape = new T.Shape(outline.map((q) => new T.Vector2(...q)));
    shape.closePath();
    const yokeGeo = new T.ExtrudeGeometry(shape, {
      depth: 0.013,
      bevelSize: 0.004,
      bevelThickness: 0.004,
      bevelSegments: 2,
    });
    const uv = yokeGeo.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * 2, uv.getY(k) * 5.5);
    mesh(yokeGeo, fascia, yoke);
    pin([0, 0, 0.01], [0, 0, 0.021], 0.048, carbon, yoke, 28);
    plane(yoke, [0, 0, 0.022], 0.038, 0.046, badge);
    const buttonInk = graphic(512, 256, (c) => {
      const colors = ['#2479ec', '#29c867', '#31353a', '#d92d20', '#f7b628', '#14b0c0'];
      const labels = ['RAD', 'FL', 'OK', 'ACK', 'REV', 'DIM', 'PIT', 'MRK', 'WIP', 'FCY', 'DRK', 'DIS'];
      labels.forEach((str, i) => {
        const x = (i % 6) * 84 + 2,
          y = i < 6 ? 5 : 133;
        c.fillStyle = colors[i % 6];
        c.beginPath();
        c.arc(x + 40, y + 57, 40, 0, TAU);
        c.fill();
        text(c, str, x + 13, y + 57, 54, 19, i % 6 === 4 ? '#251814' : '#fff');
      });
    });
    const buttonMat = lit(buttonInk.map);
    buttonMat.alphaTest = 0.35;
    for (const d of sides) {
      const path = [
        [0.132, 0.055, 0],
        [0.15, 0.034, 0.007],
        [0.149, -0.027, 0.009],
        [0.136, -0.068, 0.005],
        [0.105, -0.094, 0],
        [0.066, -0.108, 0],
        [0, -0.108, 0],
      ].map(([x, y, z]) => [d * x, y, z]);
      bead(path, 0.016, carbon, 16, false, yoke);
      bead(path.slice(1, 4), 0.019, rubber, 12, false, yoke);
      const paddle = box([d * 0.106, 0.002, -0.031], [0.046, 0.112, 0.01], brushed, yoke);
      paddle.rotation.z = -d * 0.14;
      const sites = [
        [0.13, 0.055],
        [0.108, 0.046],
        [0.086, 0.037],
        [0.071, 0.01],
        [0.069, -0.012],
        [0.066, -0.034],
      ];
      for (const [i, [x, y]] of sites.entries()) {
        pin([d * x, y, 0.016], [d * x, y, 0.021], 0.01, black, yoke, 10);
        pin([d * x, y, 0.021], [d * x, y, 0.024], 0.0076, brushed, yoke, 12);
        const capFace = plane(yoke, [d * x, y, 0.0241], 0.0145, 0.0145, buttonMat);
        const uv = capFace.geometry.attributes.uv;
        for (let k = 0; k < uv.count; k++) {
          uv.setXY(
            k,
            (2 + i * 84 + uv.getX(k) * 80) / 512,
            1 - ((d < 0 ? 22 : 150) + (1 - uv.getY(k)) * 80) / 256,
          );
        }
      }
    }
    let previous = '';
    cockpit.userData.update = (state, mph = false) => {
      const speed = Math.round(state.v * (mph ? 2.23694 : 3.6));
      const rpm = Math.round(state.rpm / 10) * 10;
      const gas = Math.round(state.gas * 20),
        brake = Math.round(state.brake * 20);
      const key = [speed, mph, rpm, gas, brake, state.gear].join('/');
      yoke.rotation.z = -1.36 * Math.tanh(((state.steer ?? state.rate ?? 0) * 25) / max(11, state.v));
      if (!pixels || key === previous) return;
      previous = key;
      const c = pixels;
      c.fillStyle = '#07101b';
      c.fillRect(0, 0, 512, 192);
      wordmark(c, 'PORSCHE', 136, 17, 246, 17, '#cad9e2');
      const active = clamp((rpm - 3650) / 4950) * 15;
      for (let i = 0; i < 15; i++) {
        c.fillStyle = i >= active ? '#25323b' : i < 8 ? '#1ce281' : i < 12 ? '#ffce25' : '#fe282a';
        c.fillRect(8 + i * 33.35, 35, 28, 10);
      }
      c.strokeStyle = '#7698a9';
      c.lineWidth = 2;
      c.strokeRect(8, 56, 496, 96);
      c.strokeRect(198, 56, 116, 96);
      const value = (str, x, y, size, col) => {
        c.fillStyle = col;
        c.font = 'bold ' + size + 'px Arial, sans-serif';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText(str, x, y);
      };
      value(speed, 103, 92, 64, '#ffffff');
      value(mph ? 'MPH' : 'KM/H', 103, 135, 21, '#8cb8d1');
      value(state.gear, 256, 108, 88, rpm > 8400 ? '#ff5740' : '#d7ff65');
      value(rpm, 409, 92, 61, '#ffffff');
      value('RPM', 409, 135, 21, '#8cb8d1');
      c.fillStyle = '#ff3f27';
      c.fillRect(8, 164, brake * 11, 16);
      c.fillStyle = '#30e58a';
      c.fillRect(504 - gas * 11, 164, gas * 11, 16);
      display.map.needsUpdate = true;
    };
    cockpit.userData.update({ v: 0, gear: 1, rpm: 1600, gas: 0, brake: 0 });
  } else box([0, 0.851, -0.505], [1.08, 0.07, 0.21], carbon);
  // Convex headlight lenses follow the natural flared wings, with recessed
  // projectors underneath four tiny signature LED modules.
  const lens = finish(0x7d99ae, 0.096, 0.46, { transparent: true, opacity: 0.2, depthWrite: false });
  const optic = detail ? finish(0x182333, 0.235, 0.78) : carbon;
  const reflect = detail ? finish(0x797f86, 0.151, 0.89) : metal;
  for (const d of sides) {
    const lensAt = (x, y, h = 0) => {
      const s = -1.86 + 0.177 * y;
      const a = 0.758 + 0.146 * x + 0.008 * y;
      return top(d * a, s, h);
    };
    const layer = (r0, r1, h0, h1, mat, m = 1, bulge = 0) => {
      patch(
        quality(32, 18),
        m,
        mat,
        (u, v) => {
          const r = lerp(r0, r1, v);
          return lensAt(r * cos(TAU * u), r * sin(TAU * u), lerp(h0, h1, v) + bulge * sin(v * PI));
        },
        [d * 0.28, 0.74, -0.67],
      );
    };
    layer(0.001, 1, 0.012, 0.002, gloss, quality(5, 2));
    if (detail) layer(0.91, 1, 0.018, 0.004, black);
    layer(0.903, 0.931, 0.024, 0.02, reflect);
    if (detail) layer(0.001, 0.91, 0.009, 0.018, optic, 4);
    const disc = (x, y, rx, ry, h, mat) => {
      patch(
        quality(16, 7),
        2,
        mat,
        (u, v) => lensAt(x + rx * v * cos(TAU * u), y + ry * v * sin(TAU * u), h + 0.013 * (1 - v * v)),
        [d * 0.28, 0.74, -0.67],
      );
    };
    if (detail) disc(0, 0.083, 0.444, 0.367, 0.024, brushed);
    if (detail) disc(0, 0.083, 0.36, 0.296, 0.031, gloss);
    disc(0, 0.083, 0.294, 0.243, 0.034, reflect);
    if (detail) disc(0, 0.083, 0.226, 0.188, 0.036, optic);
    for (const X of sides)
      for (const Y of sides) {
        const x = X * (Y > 0 ? 0.378 : 0.44),
          y = Y > 0 ? 0.434 : -0.312;
        if (detail) disc(x, y, 0.19, 0.116, 0.025, metal);
        disc(x, y, 0.139, 0.076, 0.029, led);
      }
    if (detail) {
      for (const q of sides)
        bead(
          [
            lensAt(0.7 * q, -0.43, 0.023),
            lensAt(0.42 * q, -0.24, 0.027),
            lensAt(0.37 * q, 0.23, 0.022),
            lensAt(0.47 * q, 0.42, 0.02),
          ],
          0.004,
          brushed,
          6,
        );
      layer(0.001, 0.931, 0.074, 0.02, lens, 6, 0.008);
      bead(
        steps(20, (u) => {
          const s = lerp(-2.069, -0.758, u),
            x = lerp(0.505, 0.765, u);
          return top(d * x, s, 0.003);
        }),
        0.0019,
        black,
        24,
      );
    }
    const exit = (u, v, h) => {
      const x = lerp(0.134, 0.454, u) + 0.012 * v * u + 0.014 * pow(sin(PI * v), 0.44) * (2 * u - 1);
      return top(d * x, -2.04 + 0.156 * v + 0.034 * u, h + 0.008 * sin(v * PI) * sin(u * PI));
    };
    patch(7, 5, carbon, (u, v) => exit(u, v, 0.006), up);
    patch(7, 2, grille, (u, v) => exit(0.056 + 0.887 * u, 0.05 + 0.233 * v, 0.011), up);
    patch(7, 1, black, (u, v) => exit(0.052 + 0.894 * u, 0.18 + 0.139 * v, 0.013), up);
    if (detail) {
      const q = top(d * 0.417, -1.817, 0.007);
      ell(q, [0.065, 0.008, 0.035], black, car, 12).rotation.x = -0.345;
      ell([q[0], q[1] + 0.005, q[2]], [0.044, 0.005, 0.025], carbon, car, 10).rotation.x = -0.345;
    }
  }
  patch(7, 6, carbon, (u, v) => top((u - 0.5) * (0.185 + 0.044 * v), -1.939 + 0.225 * v, 0.008), up);
  patch(7, 1, satin, (u, v) => top((u - 0.5) * 0.225, -1.742 + 0.033 * v, 0.023 - 0.019 * v), up);
  patch(7, 2, black, (u, v) => top((u - 0.5) * 0.216, -1.767 + 0.025 * v, 0.013 + 0.01 * v), up);
  if (detail) {
    bead(
      steps(24, (u) => top((u - 0.5) * 1.01, -2.081 + 0.012 * pow(2 * u - 1, 4), 0.0035)),
      0.0024,
      black,
      24,
    );
    for (const d of sides)
      bead(
        steps(18, (u) => top(d * (0.505 + 0.494 * u), -2.069 - 0.028 * u + 0.118 * pow(u, 5), 0.004)),
        0.0017,
        black,
        22,
      );
  }
  // The Cup's wing hangs beneath the tops of two swan-neck pylons. Each
  // pylon is an extruded, tapered blade with a forward-curving hook.
  function plate(points, center, thickness, mat, bevel = 0.003) {
    const shape = new T.Shape();
    points.forEach(([z, y], i) => (i ? shape.lineTo(-z, y) : shape.moveTo(-z, y)));
    shape.closePath();
    const geo = new T.ExtrudeGeometry(shape, {
      depth: thickness,
      bevelEnabled: detail,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelSegments: 1,
      curveSegments: 3,
    });
    const obj = mesh(geo, mat);
    obj.rotation.y = PI / 2;
    obj.position.x = center - thickness * 0.5;
    return obj;
  }
  function wing(u, v, isTop) {
    const x = 2 * u - 1,
      y = 1.166 + 0.054 * v - 0.023 * sin(PI * v) + 0.008 * x * x;
    return [
      x * 0.951,
      y + (isTop ? 0.018 + 0.011 * sin(PI * v) : -0.009 * sin(PI * v)),
      1.94 + 0.357 * v + 0.006 * x * x,
    ];
  }
  for (const t of [false, true]) patch(8, 10, carbon, (u, v) => wing(u, v, t), [0, t ? 1 : -1, 0]);
  for (const v of [0, 1])
    patch(8, 1, carbon, (u, t) => mix(wing(u, v, false), wing(u, v, true), t), v ? back : front);
  for (const d of sides) {
    plate(
      [
        [1.535, 0.858],
        [1.837, 1.197],
        [1.874, 1.226],
        [1.922, 1.229],
        [2.053, 1.221],
        [2.09, 1.212],
        [2.099, 1.179],
        [2.045, 1.164],
        [2.024, 1.185],
        [1.973, 1.184],
        [1.951, 1.178],
        [1.719, 0.845],
      ],
      d * 0.454,
      0.024,
      carbon,
    );
    plate(
      [
        [1.893, 1.109],
        [1.985, 1.216],
        [2.296, 1.253],
        [2.312, 1.247],
        [2.289, 1.125],
        [2.247, 1.092],
        [2.039, 1.051],
        [1.939, 1.049],
        [1.891, 1.062],
      ],
      d * 0.952,
      0.012,
      carbon,
    );
    if (detail)
      for (const z of [1.914, 1.978, 2.036])
        pin([d * 0.467, 1.209, z], [d * 0.473, 1.209, z], 0.009, metal, car, 6);
  }

  for (const t of [false, true]) {
    patch(
      12,
      8,
      word,
      (u, v) => {
        const p = wing(0.07 + 0.86 * u, 0.1 + 0.8 * (t ? 1 - v : v), t);
        p[1] += t ? 0.002 : -0.002;
        return p;
      },
      [0, t ? 1 : -1, 0],
    );
  }
  if (detail)
    for (const d of sides)
      patch(1, 1, endNumber, (u, v) => [d * 0.964, 1.095 + 0.103 * v, 2.105 + (0.5 - u) * d * 0.284], [
        d,
        0,
        0,
      ]);
  // 18-inch centre-locks: separate revolving tire / bell / rim groups and
  // fixed calipers on the inboard side. Nominal 30/65 and 31/71 racing tires.
  const rim = finish(0x525259, 0.252, 0.83),
    rotor = finish(0x747172, 0.41, 0.76);
  const gold = finish(0xb79154, 0.23, 0.72);
  const sidewall = graphic(
    quality(512, 256),
    quality(512, 256),
    (c) => {
      if (!detail) c.scale(0.5, 0.5);
      c.translate(256, 256);
      if (!detail) {
        // Use a single disk in traffic; preserve the shape of the twin spokes.
        const disc = (r, color) => {
          c.beginPath();
          c.arc(0, 0, r, 0, TAU);
          c.fillStyle = color;
          c.fill();
        };
        disc(256, '#16171a');
        disc(177, '#73767e');
        disc(167, '#141519');
        disc(145, '#37393b');
        for (let i = 0; i < 5; i++) {
          for (const d of sides) {
            c.beginPath();
            c.moveTo(0, 40);
            c.lineTo(d * 54, 163);
            c.lineWidth = 20;
            c.strokeStyle = '#202226';
            c.stroke();
            c.lineWidth = 5;
            c.strokeStyle = '#767782';
            c.stroke();
          }
          c.rotate(TAU / 5);
        }
        disc(49, '#17191c');
        disc(25, '#ac8352');
        disc(18, '#17191c');
      }
      function circular(label, radius, start, step, color, scale) {
        c.save();
        c.rotate(start);
        for (const ch of label) {
          text(c, ch, -scale * 0.42, -radius, scale * 0.83, scale, color, true);
          c.rotate(step);
        }
        c.restore();
      }
      for (const a of [0, PI]) {
        c.save();
        c.rotate(a);
        c.beginPath();
        c.arc(0, 0, 222, -0.53, 0.53);
        c.arc(0, 0, 187, 0.53, -0.53, true);
        c.fillStyle = '#193477';
        c.fill();
        c.rotate(PI / 2);
        circular('MICHELIN', 205, -0.412, 0.119, '#dedbd2', 22);
        c.fillStyle = '#efc12c';
        c.rotate(0.53);
        c.fillRect(-2, -222, 6, 35);
        c.rotate(0.29);
        c.fillStyle = '#ddd9cf';
        c.fillRect(-1, -208, 4, 17);
        c.restore();
      }
      circular('PILOT SPORT', 211, -0.362, 0.069, '#a5a8a9', 12);
      circular('CUP N3', 211, PI - 0.182, 0.069, '#a5a8a9', 12);
    },
    { roughness: 0.62, metalness: 0.11 },
  );

  for (const f of [true, false])
    for (const d of sides) {
      const g = new T.Group(),
        r = f ? 0.325 : 0.355,
        w = f ? 0.1524 : 0.1651,
        z = f ? -1.2295 : 1.2295;
      const offset = (f ? 0.942 : 0.931) - w,
        seg = quality(40, 20);
      g.name = (f ? 'front' : 'rear') + (d > 0 ? ' right' : ' left');
      g.position.set(d * offset, r, z);
      g.userData = { radius: r, front: f };
      car.add(g);
      wheels.push(g);
      const circle = (x, R, a) => [d * x, R * cos(a), R * sin(a)];
      function lathe(cross, mat, dir) {
        const m = cross.length - 1;
        patch(
          seg,
          m,
          mat,
          (u, v) => {
            const i = min(m - 1, Math.floor(m * v)),
              [x, R] = mix(cross[i], cross[i + 1], m * v - i);
            return circle(x, R, u * TAU);
          },
          dir,
          g,
        );
      }
      // Keep the two rounded tire shoulders independent of the rim normals.
      lathe(
        detail
          ? [
              [-w, 0.228],
              [-w, r - 0.04],
              [-w + 0.006, r - 0.017],
              [-w + 0.024, r - 0.003],
              [-w + 0.05, r],
              [w - 0.05, r],
              [w - 0.024, r - 0.003],
              [w - 0.006, r - 0.017],
              [w, r - 0.04],
              [w, 0.228],
            ]
          : [
              [-w, 0.228],
              [-w + 0.018, r - 0.003],
              [w - 0.018, r - 0.003],
              [w, 0.228],
            ],
        rubber,
        [0, -1, 0],
      );
      if (!detail) {
        const face = patch(seg, 1, sidewall, (u, v) => circle(w + 0.001, r * v, u * TAU), [d, 0, 0], g);
        const uv = face.geometry.attributes.uv;
        for (let i = 0; i < uv.count; i++) {
          const a = uv.getX(i) * TAU,
            rho = uv.getY(i) * 0.5;
          uv.setXY(i, 0.5 - d * rho * sin(a), 0.5 + rho * cos(a));
        }
        continue;
      }
      lathe(
        [
          [w - 0.016, 0.217],
          [w + 0.004, 0.218],
          [w + 0.007, 0.226],
          [w + 0.002, 0.233],
          [w - 0.005, 0.235],
        ],
        rim,
        [d, 0, 0],
      );
      lathe(
        [
          [w - 0.14, 0.21],
          [w - 0.015, 0.219],
        ],
        black,
        [0, 1, 0],
      );
      lathe(
        [
          [w + 0.006, 0.224],
          [w + 0.007, 0.228],
        ],
        metal,
        [d, 0, 0],
      );
      patch(1, 1, sidewall, (u, v) => [d * (w + 0.002), (v * 2 - 1) * r, -d * (u * 2 - 1) * r], [d, 0, 0], g);
      const axle = (x0, x1, R, mat, n = 22, R1 = R) => pin([d * x0, 0, 0], [d * x1, 0, 0], R, mat, g, n, R1);
      axle(w - 0.095, w - 0.065, 0.19, rotor, seg);
      axle(w - 0.067, w - 0.05, 0.097, satin);
      lathe(
        [
          [w - 0.064, 0.182],
          [w - 0.064, 0.19],
        ],
        brushed,
        [d, 0, 0],
      );
      const caliper = box([d * (offset + w - 0.067), r, z + (f ? 0.153 : -0.153)], [0.066, 0.158, 0.062], red);
      caliper.rotation.x = 0.063;
      for (let i = 0; i < 12; i++) {
        const a = (i * TAU) / 12;
        pin(circle(w - 0.063, 0.128, a), circle(w - 0.063, 0.18, a + 0.07), 0.002, brushed, g, 4);
      }
      for (let i = 0; i < 5; i++) {
        const a = (i * TAU) / 5;
        for (const q of sides) {
          const start = circle(w - 0.022, 0.055, a + 0.05 * q);
          const elbow = circle(w - 0.004, 0.139, a + 0.21 * q);
          const end = circle(w - 0.009, 0.224, a + 0.345 * q);
          pin(start, elbow, 0.015, rim, g, 5, 0.013);
          pin(elbow, end, 0.013, rim, g, 5, 0.011);
          pin(
            [start[0] + d * 0.014, ...start.slice(1)],
            [elbow[0] + d * 0.011, ...elbow.slice(1)],
            0.002,
            metal,
            g,
            3,
          );
        }
      }
      axle(w - 0.048, w - 0.016, 0.082, rim, 12, 0.066);
      axle(w - 0.017, w - 0.012, 0.052, metal);
      axle(w - 0.011, w - 0.001, 0.044, black);
      axle(w - 0.003, w + 0.011, 0.036, gold, 6);
      axle(w + 0.011, w + 0.012, 0.022, gloss, 12);
    }

  return car;
}
