import * as THREE from 'three';
// AMR24. Original parametric surfaces based on the team's 2024 launch photos.
// https://www.astonmartinf1.com/en-GB/AMR24 — 3.6 m wheelbase, 2 m width.
// The cross sections are estimates, not factory geometry. Axle midpoint is Z=0.
export function makeAston(paint = '#006958', number = 14, detail = true) {
  const T = THREE,
    V = T.Vector3,
    car = new T.Group(),
    sides = [-1, 1];
  const { sin, cos, abs, PI, exp, pow, min, max } = Math;
  const clamp = (x) => min(1, max(0, x));
  const lerp = (a, b, t) => a + (b - a) * t;
  const bell = (x, w = 1) => exp((-x * x) / (w * w));
  const steps = (n, low = Math.ceil(n * 0.42)) => (detail ? n : low);
  const material = (color, roughness, metalness, opts = {}) =>
    new T.MeshStandardMaterial({ color, roughness, metalness, side: T.DoubleSide, ...opts });
  const race = new T.MeshPhysicalMaterial({
    color: paint,
    metalness: 0.47,
    roughness: 0.255,
    clearcoat: detail ? 0.87 : 0,
    clearcoatRoughness: 0.125,
    side: T.DoubleSide,
  });
  const carbon = material(0x22252b, 0.41, 0.32),
    black = material(0x0d1015, 0.45, 0.15);
  const trim = material(0x343a40, 0.28, 0.56),
    deep = material(0x030609, 0.86, 0);
  const nickel = material(0x9ba1a2, 0.29, 0.84),
    brass = material(0xd6ad52, 0.23, 0.74);
  const acid = material(0xd9f839, 0.34, 0.14),
    white = material(0xf2f7fd, 0.37, 0.16);
  const led = material(0x741712, 0.29, 0.4, { emissive: 0xff1903, emissiveIntensity: 0.04 });
  const rubber = material(0x28292b, 0.66, 0.035);
  const wheels = [];
  car.name = 'AMR24';
  car.userData = { wheels, brakeLights: [], energyLights: [led] };

  // The same functions sample both the body skin and the conforming graphics.
  // Rounded cross sections are Catmull-Rom splines through local control points.
  function spline(points, t) {
    const n = points.length - 1,
      i = min(n - 1, Math.floor(clamp(t) * n));
    const a = points[max(0, i - 1)],
      b = points[i],
      c = points[i + 1],
      d = points[min(n, i + 2)],
      f = clamp(t) * n - i;
    return b.map(
      (p, k) =>
        p +
        0.5 * f * (c[k] - a[k] + f * (2 * a[k] - 5 * p + 4 * c[k] - d[k] + f * (3 * (p - c[k]) + d[k] - a[k]))),
    );
  }
  function mesh(geometry, mat, parent = car) {
    const m = new T.Mesh(geometry, mat);
    m.castShadow = mat !== print;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }
  function skin(mat, nu, nv, position, uv, parent = car) {
    const geometry = new T.BufferGeometry(),
      vertices = [],
      indices = [],
      tex = [];
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const u = i / nu,
          v = j / nv,
          k = j * (nu + 1) + i;
        vertices.push(...position(u, v));
        tex.push(...(uv ? uv(u, v) : [u, v]));
        if (i && j) indices.push(k - nu - 2, k - nu - 1, k, k - nu - 2, k, k - 1);
      }
    geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
    geometry.setAttribute('uv', new T.Float32BufferAttribute(tex, 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return mesh(geometry, mat, parent);
  }
  function box(mat, size, xyz, parent = car) {
    const m = mesh(new T.BoxGeometry(...size), mat, parent);
    m.position.set(...xyz);
    return m;
  }
  function oval(mat, radii, xyz, segments = 16) {
    const m = mesh(new T.SphereGeometry(1, steps(segments), steps(segments / 2)), mat);
    m.position.set(...xyz);
    m.scale.set(...radii);
    return m;
  }
  function link(mat, a, b, radius, rear = radius, count = steps(9, 5), parent = car) {
    const m = mesh(new T.CylinderGeometry(rear, radius, 1, count), mat, parent);
    const v = new V(...b).sub(new V(...a));
    m.position.set(...a).addScaledVector(v, 0.5);
    m.scale.y = v.length();
    m.quaternion.setFromUnitVectors(new V(0, 1, 0), v.normalize());
    return m;
  }
  function tube(mat, path, radius, segments = steps(14, 7), radial = steps(7, 4)) {
    const c = new T.CatmullRomCurve3(path.map((p) => new V(...p)));
    return mesh(new T.TubeGeometry(c, segments, radius, radial, false), mat);
  }
  // Generic aerofoil defined by its asymmetric camber line, chord, and thickness.
  const foilShape = [
    [1, 0],
    [0.8, 0.3],
    [0.35, 0.81],
    [0.1, 0.92],
    [0.015, 0.45],
    [0, 0],
    [0.05, -0.38],
    [0.2, -0.48],
    [0.64, -0.25],
    [1, 0],
  ];
  function foil(mat, widthSteps, fn, chordSteps = steps(12, 7)) {
    return skin(mat, widthSteps, chordSteps, (u, v) => fn(u, ...spline(foilShape, v)));
  }
  function wishbone(a, b, chord, thick = 0.011, mat = carbon) {
    foil(
      mat,
      steps(2, 1),
      (u, q, h) => [
        lerp(a[0], b[0], u),
        lerp(a[1], b[1], u) + h * thick,
        lerp(a[2], b[2], u) + (q - 0.43) * chord * (1.1 - 0.18 * u),
      ],
      steps(9, 5),
    );
  }

  // A small local atlas keeps race markings, wheel sidewalls and the number in
  // a single draw group. Text is typeset from system fonts, no image downloads.
  const atlas = {};
  let print = null,
    bodyInk = null;
  if (typeof document !== 'undefined') {
    const makeCanvas = (width, height) => {
      const c = document.createElement('canvas');
      c.width = width;
      c.height = height;
      return c.getContext('2d');
    };
    const size = steps(2048, 1024),
      ctx = makeCanvas(size, size);
    ctx.scale(size / 1024, size / 1024);
    function text(x, y, w, h, value, color = '#f4f7f9', font = 'bold') {
      ctx.save();
      ctx.font = font + ' 72px Arial,sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = color;
      const mt = ctx.measureText(value),
        asc = mt.actualBoundingBoxAscent;
      const h0 = asc + mt.actualBoundingBoxDescent;
      ctx.translate(x + w / 2, y);
      ctx.scale(w / mt.width, h / h0);
      ctx.fillText(value, 0, asc);
      ctx.restore();
    }
    function label(name, rect, draw) {
      atlas[name] = rect;
      ctx.save();
      ctx.translate(rect[0], rect[1]);
      draw();
      ctx.restore();
    }
    label('side', [2, 2, 507, 95], () => text(6, 5, 495, 85, 'aramco'));
    label('title', [2, 102, 507, 71], () => text(4, 6, 499, 57, 'ASTON MARTIN'));
    label('rear', [2, 180, 507, 90], () => {
      const g = ctx.createLinearGradient(0, 0, 507, 0);
      g.addColorStop(0, '#8ad316');
      g.addColorStop(0.53, '#00add0');
      g.addColorStop(1, '#0072f1');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 507, 90);
      text(9, 7, 489, 77, 'aramco');
    });
    label('tail', [2, 276, 507, 78], () => {
      text(7, 4, 494, 66, 'Valvoline', '#f6f7f8', 'italic 900');
    });
    label('floor', [2, 361, 507, 87], () => text(4, 6, 499, 75, 'cognizant', '#fafafa', 'normal'));
    label('gear', [2, 455, 507, 63], () => text(5, 5, 497, 53, 'BOMBARDIER'));
    label('boss', [2, 526, 248, 88], () => text(6, 4, 236, 78, 'BOSS', '#ffffff', '900'));
    label('end', [2, 620, 506, 96], () => {
      text(27, 4, 451, 32, 'B A N C O');
      text(6, 45, 494, 42, 'MASTER');
    });
    label('halo', [2, 724, 506, 76], () => text(6, 5, 494, 66, 'Juniper'));
    label('nose', [2, 810, 246, 207], () => {
      text(10, 7, 226, 36, 'NetApp');
      text(15, 60, 216, 27, 'NEXGEN');
      text(9, 104, 228, 32, 'Valvoline');
      text(17, 159, 212, 40, 'P I R E L L I');
    });
    label('cam', [266, 527, 242, 82], () => text(7, 6, 228, 67, 'E P O S'));
    label('number', [257, 815, 253, 198], () => {
      text(7, 7, 239, 184, String(number), '#f9f9fc', 'italic 900');
    });
    label('wheel', [512, 0, 512, 512], () => {
      ctx.translate(256, 256);
      const yellow = '#ffdc38';
      ctx.strokeStyle = yellow;
      ctx.lineWidth = 14;
      for (const sign of sides) {
        ctx.beginPath();
        ctx.arc(0, 0, 207, sign * 0.04 - 1.054, sign * 0.04 + 0.831);
        ctx.stroke();
        ctx.rotate(PI);
      }
      function arcText(value, angle, offset) {
        ctx.save();
        ctx.rotate(angle);
        for (const char of value) {
          text(-12, -221, 24, 24, char, yellow, '900');
          ctx.rotate(offset);
        }
        ctx.restore();
      }
      arcText('PIRELLI', -0.38, 0.126);
      arcText('P ZERO', PI - 0.36, 0.148);
      for (const s of sides) {
        ctx.rotate(PI);
        ctx.fillStyle = '#bdc6be';
        ctx.fillRect(-144, -154, 18, 6);
        ctx.strokeStyle = '#a9a689';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(-111, -173, 6, 0, PI * 2);
        ctx.stroke();
      }
    });
    label('mark', [514, 515, 506, 89], () => text(6, 5, 494, 79, 'SentinelOne'));
    label('safety', [514, 615, 148, 148], () => {
      ctx.fillStyle = '#cc080e';
      ctx.beginPath();
      ctx.arc(74, 74, 70, 0, PI * 2);
      ctx.fill();
      ctx.fillStyle = 'white';
      ctx.beginPath();
      ctx.arc(74, 74, 63, 0, PI * 2);
      ctx.fill();
      text(44, 33, 60, 82, 'E', '#cd0003');
    });
    label('outline', [514, 770, 502, 98], () => text(9, 6, 484, 85, 'A V A   T R A D E'));
    label('small', [514, 876, 502, 70], () => text(4, 6, 494, 58, 'FORMULA ONE TEAM'));
    const map = new T.CanvasTexture(ctx.canvas);
    map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = 4;
    print = material(0xffffff, 0.35, 0.09, {
      map,
      side: T.FrontSide,
      alphaTest: 0.39,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
    });
    // Keep the same atlas for pale alternate paint schemes, but switch the
    // ink on body panels only. Carbon wings always retain white markings.
    const { r, g, b } = race.color;
    bodyInk = print;
    if (0.2126 * r + 0.7152 * g + 0.0722 * b > 0.33) {
      bodyInk = print.clone();
      bodyInk.color.set(0x082c31);
    }
    if (detail) {
      // Vary carbon reflectance at a fine pitch. Slicks have irregular pickup
      // across a wider central wear band and darker, less worn shoulders.
      const carbonCtx = makeCanvas(512, 512);
      for (let i = 0; i < 128; i++)
        for (let j = 0; j < 128; j++) {
          carbonCtx.fillStyle = (i + j) % 4 < 2 ? '#9c9c9c' : '#666666';
          carbonCtx.fillRect(i * 4, j * 4, 4, 4);
        }
      const weave = new T.CanvasTexture(carbonCtx.canvas);
      weave.wrapS = weave.wrapT = T.RepeatWrapping;
      weave.repeat.set(2.6, 1.5);
      carbon.roughnessMap = weave;
      carbon.roughness = 0.86;
      const treadCtx = makeCanvas(512, 256);
      const pixels = treadCtx.createImageData(512, 256);
      let seed = 315;
      const random = () => (seed = (1664525 * seed + 1013904223) >>> 0) / 4294967296;
      for (let j = 0; j < 256; j++) {
        const band = (random() - 0.5) * 1.8;
        for (let i = 0; i < 512; i++) {
          const lum =
            28 + band + 11 * bell((j - 128) / 78) + 26 * (random() - 0.5) + (random() > 0.987 ? 41 : 0);
          pixels.data.set([lum, lum + 1, lum + 3, 255], 4 * (512 * j + i));
        }
      }
      treadCtx.putImageData(pixels, 0, 0);
      const tread = new T.CanvasTexture(treadCtx.canvas);
      tread.colorSpace = T.SRGBColorSpace;
      tread.wrapS = tread.wrapT = T.RepeatWrapping;
      tread.repeat.set(2, 1);
      rubber.map = tread;
      rubber.color.set(0xffffff);
    }
  }
  function patch(name, fn, nu = steps(8, 3), nv = steps(4, 2), parent = car, uv = (u, v) => [u, v]) {
    if (!print) return;
    const [x, y, w, h] = atlas[name];
    return skin(
      print,
      nu,
      nv,
      fn,
      (u, v) => {
        const [s, t] = uv(u, v);
        return [(x + s * w) / 1024, 1 - (y + (1 - t) * h) / 1024];
      },
      parent,
    );
  }
  const orient = (s, u) => (s > 0 ? 1 - u : u);
  function subset(mat, fn, u0, u1, v0, v1, nu, nv) {
    return skin(mat, nu, nv, (u, v) => fn(lerp(u0, u1, u), lerp(v0, v1, v)));
  }
  function sticker(name, fn, s, u0, u1, v0, v1, dx = 0, dy = 0, nu = steps(10, 4), nv = steps(5, 2)) {
    const decal = patch(
      name,
      (u, v) => {
        const [x, y, z] = fn(lerp(u0, u1, orient(s, u)), lerp(v0, v1, v));
        return [x + s * dx, y + dy, z];
      },
      nu,
      nv,
    );
    if (decal && !['floor', 'safety', 'end', 'outline', 'halo'].includes(name)) decal.material = bodyInk;
  }

  // Monocoque. The tapered nose lands on flap one, leaving a slot underneath.
  // Longitudinal stations are [z, half-width, spine, belt, keel].
  const noseStations = [
    [-2.835, 0.063, 0.199, 0.173, 0.164],
    [-2.81, 0.115, 0.248, 0.196, 0.156],
    [-2.715, 0.128, 0.313, 0.219, 0.173],
    [-2.5, 0.131, 0.393, 0.265, 0.206],
    [-2.25, 0.14, 0.476, 0.319, 0.241],
    [-2.02, 0.146, 0.536, 0.381, 0.268],
    [-1.8, 0.153, 0.581, 0.413, 0.261],
    [-1.58, 0.171, 0.62, 0.441, 0.211],
    [-1.35, 0.202, 0.646, 0.46, 0.14],
    [-1.14, 0.249, 0.659, 0.46, 0.101],
    [-0.988, 0.281, 0.663, 0.453, 0.081],
    [-0.86, 0.307, 0.655, 0.442, 0.072],
  ];
  function nose(t, v) {
    const [z, w, h, b] = spline(noseStations, t),
      m = abs(v),
      s = Math.sign(v);
    const [x, y] = spline(
      [
        [0, h],
        [w * 0.62, h - 0.003],
        [w * 0.864, h - (h - b) * 0.047],
        [w * 0.98, h - (h - b) * 0.23],
        [w, b],
      ],
      m,
    );
    return [x * s, y, z];
  }
  skin(race, steps(40, 20), steps(20, 10), (u, v) => nose(u, 2 * v - 1));
  for (const s of sides) {
    skin(carbon, steps(28, 12), steps(8, 4), (u, v) => {
      const [z, w, , b, k] = spline(noseStations, u);
      const [x, y] = spline(
        [
          [w, b],
          [w * 0.978, lerp(b, k, 0.61)],
          [w * 0.79, lerp(b, k, 0.944)],
          [0, k],
        ],
        v,
      );
      return [s * x, y, z];
    });
    skin(acid, steps(21, 10), 1, (u, v) => {
      const [z, w, , b] = spline(noseStations, 0.116 + 0.884 * u);
      return [s * (w + 0.001), b + 0.011 * v, z];
    });
    if (detail) {
      const face = (u, v) => nose(u, v * s);
      sticker('title', face, s, 0.698, 0.821, 0.854, 0.751, 0.0018, 0.001);
      sticker('small', face, s, 0.698, 0.821, 0.901, 0.866, 0.0018, 0.001);
      const q = nose(0.56, 0.5 * s),
        r = nose(0.56, s);
      tube(trim, [q, r], 0.002, 2, 5);
    }
  }
  skin(carbon, steps(8), 1, (u, v) => {
    const [x, y, z] = nose(0, 2 * u - 1);
    return [x, y * (1 - v) + 0.162 * v, z];
  });
  function onNose(name, t0, t1, w) {
    const decal = patch(
      name,
      (u, v) => {
        const [x, y, z] = nose(lerp(t0, t1, v), w * (1 - 2 * u));
        return [x, y + 0.0015, z];
      },
      steps(12),
      steps(11),
    );
    if (decal) decal.material = bodyInk;
  }
  onNose('number', 0.124, 0.229, 0.405);
  onNose('nose', 0.238, 0.409, 0.404);
  onNose('floor', 0.773, 0.821, 0.375);
  if (detail) {
    onNose('gear', 0.724, 0.76, 0.35);
    link(nickel, [0, 0.571, -1.81], [0, 0.705, -1.865], 0.004, 0.002);
    oval(trim, [0.015, 0.009, 0.034], [0, 0.583, -1.8], 10);
    link(nickel, [0, 0.646, -1.26], [0, 0.734, -1.278], 0.003, 0.0018);
  }

  // Tub with an actual recess inside the halo. Upper rim rolls inward to
  // surround the driver. Shoulder height climbs over the head restraint.
  for (const s of sides) {
    const tub = (u, v) => {
      const [z, w, h, b, opening] = spline(
        [
          [-0.91, 0.301, 0.652, 0.445, 0],
          [-0.837, 0.314, 0.655, 0.425, 0.164],
          [-0.689, 0.336, 0.65, 0.398, 0.199],
          [-0.474, 0.358, 0.647, 0.355, 0.207],
          [-0.339, 0.354, 0.65, 0.32, 0.193],
          [-0.225, 0.349, 0.74, 0.31, 0.155],
          [-0.092, 0.333, 0.764, 0.3, 0.136],
          [0.029, 0.322, 0.759, 0.279, 0.09],
          [0.173, 0.305, 0.743, 0.254, 0.005],
          [0.289, 0.284, 0.713, 0.232, 0],
        ],
        u,
      );
      const [x, y] = spline(
        [
          [opening, h - 0.122],
          [opening, h - 0.012],
          [opening + 0.035, h],
          [w - 0.034, h - 0.006],
          [w, h - 0.062],
          [w, b],
          [w * 0.83, 0.091],
          [0, 0.061],
        ],
        v,
      );
      return [s * x, y, z];
    };
    subset(race, tub, 0, 1, 2 / 7, 5 / 7, steps(26, 12), steps(12, 6));
    subset(carbon, tub, 0, 1, 5 / 7, 1, steps(14, 8), steps(5, 3));
    subset(black, tub, 0, 1, 0, 2 / 7, steps(18, 8), steps(5, 3));
    if (detail) sticker('mark', tub, s, 0.504, 0.792, 0.581, 0.549, 0.002, 0.0005);
  }
  box(deep, [0.43, 0.21, 0.879], [0, 0.427, -0.411]);
  box(black, [0.22, 0.206, 0.119], [0, 0.633, 0.009]);
  skin(black, steps(14, 6), steps(5, 2), (u, v) => {
    const a = 2 * u - 1;
    return [a * 0.173, 0.537 + 0.118 * v - 0.018 * pow(a, 4), -0.844 + 0.036 * v + 0.047 * pow(a, 4)];
  });
  if (detail) {
    const lip = [
      [-0.178, 0.634, -0.749],
      [-0.154, 0.644, -0.782],
      [0, 0.65, -0.807],
      [0.154, 0.644, -0.782],
      [0.178, 0.634, -0.749],
    ];
    tube(trim, lip, 0.007, 19, 6);
    for (const s of sides) {
      tube(
        black,
        [
          [s * 0.174, 0.647, -0.747],
          [s * 0.194, 0.645, -0.566],
          [s * 0.19, 0.642, -0.373],
          [s * 0.142, 0.75, -0.209],
        ],
        0.016,
        12,
        6,
      );
      box(nickel, [0.027, 0.007, 0.045], [s * 0.23, 0.651, -0.736]);
    }
  }

  // Floor, stepped edge, fences and rising rear diffuser channels.
  const floorStations = [
    [-1.313, 0.199, 0.081, 0.052],
    [-1.19, 0.417, 0.142, 0.046],
    [-1.011, 0.681, 0.199, 0.04],
    [-0.818, 0.774, 0.193, 0.037],
    [-0.62, 0.794, 0.145, 0.035],
    [-0.42, 0.789, 0.104, 0.033],
    [-0.21, 0.779, 0.088, 0.032],
    [0.02, 0.77, 0.087, 0.031],
    [0.42, 0.742, 0.091, 0.033],
    [0.81, 0.721, 0.096, 0.037],
    [1.09, 0.698, 0.112, 0.045],
    [1.289, 0.666, 0.128, 0.056],
    [1.378, 0.558, 0.137, 0.068],
    [1.614, 0.473, 0.146, 0.092],
    [1.948, 0.407, 0.187, 0.155],
    [2.258, 0.388, 0.199, 0.179],
  ];
  for (const s of sides) {
    const floor = (u, v) => {
      const [z, w, h, b] = spline(floorStations, u);
      const [x, y] = spline(
        [
          [0, h + 0.024],
          [w * 0.61, h + 0.02],
          [w * 0.94, h],
          [w, h - 0.012],
          [w, b],
          [w * 0.13, b],
        ],
        v,
      );
      return [s * x, y, z];
    };
    skin(carbon, steps(38, 18), steps(14, 7), floor);
    subset(black, floor, 0.05, 0.79, 0.774, 0.806, steps(28, 10), 1);
    for (let i = 0; i < 4; i++) {
      const x = 0.238 + i * 0.16;
      skin(carbon, steps(7, 4), 2, (u, v) => [
        s * (x + 0.065 * u - 0.028 * v),
        0.049 + v * (0.209 - 0.07 * u - 0.025 * (i === 3 ? 1 : 0)),
        -1.27 + 0.063 * i + 0.52 * u + 0.107 * (1 - v),
      ]);
    }
    // Turned-down throat facing forms the inlet to the floor tunnel.
    const strake = (u, v) => {
      const [z, w, h] = spline(
        [
          [-1.082, 0.749, 0.213],
          [-0.956, 0.813, 0.239],
          [-0.748, 0.827, 0.221],
          [-0.59, 0.807, 0.176],
          [-0.409, 0.77, 0.117],
        ],
        u,
      );
      return [s * (w - 0.008 * pow(v, 3)), 0.041 + v * (h - 0.041), z + 0.063 * (1 - v)];
    };
    skin(carbon, steps(14, 6), steps(6, 3), strake);
    // Return the upper edge into the curved throat without exposing a cutout.
    skin(carbon, steps(11, 5), steps(4, 2), (u, v) => {
      const [x, y, z] = strake(u, 1);
      return [x - s * 0.151 * v, y - 0.012 * v - 0.066 * v * v, z - 0.039 * v];
    });
    if (detail) sticker('floor', strake, s, 0.293, 0.677, 0.201, 0.623, 0.004);
    // Freestanding outer edge wing, curling in above the floor.
    foil(
      carbon,
      steps(20, 9),
      (u, q, h) => [
        s * (0.747 + 0.041 * bell(u - 0.233, 0.21) - 0.081 * u * u - 0.046 * q),
        0.068 + 0.158 * bell(u, 0.168) + 0.029 * u + 0.005 * h + 0.01 * q,
        -0.96 + 2.276 * u,
      ],
      steps(8, 5),
    );
    if (detail) {
      for (let j = 0; j < 6; j++) {
        const u = 0.26 + 0.08 * j;
        wishbone(
          [s * (0.77 - 0.106 * u * u), 0.079 + 0.029 * u, -0.96 + 2.276 * u],
          [s * (0.724 - 0.105 * u * u), 0.093, -0.93 + 2.276 * u],
          0.063,
          0.005,
        );
      }
    }
    skin(carbon, steps(10), 3, (u, v) => [
      s * (0.417 - 0.037 * u - 0.016 * v),
      0.029 + v * (0.05 + 0.134 * u),
      1.416 + 0.845 * u,
    ]);
    skin(black, steps(10), 3, (u, v) => [s * (0.184 - 0.017 * u), 0.04 + 0.134 * v * u, 1.641 + 0.589 * u]);
  }
  box(black, [0.252, 0.045, 2.737], [0, 0.044, 0.202]);
  box(deep, [0.744, 0.055, 0.484], [0, 0.105, 1.613]).rotation.x = -0.221;

  // Sidepod station format: z, outer shoulder X, upper ridge, channel,
  // lower belt, inner X on the undercut, outer X where the floor meets it.
  const pods = [
    [-0.806, 0.682, 0.613, 0.594, 0.518, 0.356, 0.417],
    [-0.768, 0.729, 0.63, 0.601, 0.498, 0.371, 0.458],
    [-0.594, 0.764, 0.648, 0.596, 0.423, 0.398, 0.524],
    [-0.335, 0.783, 0.651, 0.529, 0.366, 0.419, 0.594],
    [-0.054, 0.79, 0.633, 0.459, 0.323, 0.431, 0.637],
    [0.266, 0.765, 0.59, 0.388, 0.309, 0.451, 0.653],
    [0.563, 0.709, 0.527, 0.324, 0.312, 0.465, 0.65],
    [0.826, 0.635, 0.422, 0.273, 0.287, 0.457, 0.589],
    [1.025, 0.52, 0.308, 0.214, 0.223, 0.398, 0.488],
    [1.209, 0.364, 0.201, 0.156, 0.162, 0.281, 0.337],
    [1.362, 0.246, 0.149, 0.142, 0.114, 0.205, 0.267],
  ];
  for (const s of sides) {
    function pod(u, v) {
      const [z, w, h, g, b, x, l] = spline(pods, u);
      const inset = clamp((w - 0.246) / 0.31);
      const e = 0.147 * inset;
      const [a, y] = spline(
        [
          [0.215, g + (0.026 + 0.083 * u) * inset],
          [lerp(0.215, w, 0.255), g + (0.008 + 0.038 * u) * inset],
          [lerp(0.215, w, 0.493), g],
          [w - e, g + (h - g) * 0.39],
          [w - 0.074 * inset, h - 0.014 * inset],
          [w - 0.035 * inset, h],
          [w - 0.009 * inset, h - (h - b) * 0.087],
          [w, h - (h - b) * 0.307],
          [w - 0.021 * inset, lerp(h, b, 0.809)],
          [w - 0.062 * inset, b],
          [lerp(x, w, 0.57), b - 0.025 * inset],
          [x, b - 0.098 * (1 - u)],
          [x * 0.986, 0.157],
          [l, 0.096],
          [l + 0.027 * inset, 0.072],
        ],
        v,
      );
      return [a * s, y, z];
    }
    // Wide carbon trench, painted outer lip and a black recess under the belt.
    subset(carbon, pod, 0, 1, 0, 3.36 / 14, steps(32, 15), steps(10, 5));
    subset(race, pod, 0, 1, 3.36 / 14, 8.85 / 14, steps(40, 16), steps(15, 7));
    subset(carbon, pod, 0, 1, 8.85 / 14, 1, steps(29, 15), steps(11, 6));
    sticker('side', pod, s, 0.289, 0.572, 0.572, 0.499, 0.003, 0.0018, steps(15, 8), steps(6, 3));
    sticker('boss', pod, s, 0.166, 0.286, 0.512, 0.443, 0.002, 0.0015);
    if (detail) sticker('cam', pod, s, 0.584, 0.652, 0.578, 0.535, 0.003, 0.002);
    // Letterbox inlet with a protruding lower lip and a dark back wall.
    const mouth = (u, v) => {
      const [x, y] = spline(
        [
          [0.305, 0.589],
          [0.448, 0.591],
          [0.63, 0.593],
          [0.692, 0.58],
          [0.696, 0.535],
          [0.67, 0.503],
          [0.499, 0.486],
          [0.344, 0.48],
          [0.312, 0.509],
          [0.305, 0.589],
        ],
        u,
      );
      return [s * lerp(x, 0.499, v), lerp(y, 0.545, v), -0.804 + 0.058 * v];
    };
    skin(deep, steps(28, 13), steps(4, 2), mouth);
    foil(carbon, steps(15, 7), (u, q, h) => [
      s * (0.29 + 0.41 * u),
      0.469 + 0.029 * u * u + 0.032 * (1 - q) + 0.012 * h,
      -0.944 + 0.103 * u + 0.226 * q,
    ]);
    foil(carbon, steps(14, 6), (u, q, h) => [
      s * (0.287 + 0.419 * u),
      0.584 + 0.012 * q + 0.018 * u + 0.009 * h,
      -0.83 + 0.029 * u + 0.122 * q,
    ]);
    tube(
      carbon,
      [
        [s * 0.658, 0.529, -0.819],
        [s * 0.694, 0.552, -0.807],
        [s * 0.713, 0.594, -0.782],
        [s * 0.745, 0.62, -0.737],
      ],
      0.023,
    );
    // Acid pinstripe follows the body under the intake, then sweeps toward
    // the floor. Along the deepest section it sits inside the pod overhang.
    const belt = [
      [0.308, 0.454, -0.871],
      [0.402, 0.421, -0.827],
      [0.484, 0.388, -0.754],
      [0.54, 0.345, -0.51],
      [0.545, 0.26, -0.196],
      [0.541, 0.213, 0.094],
      [0.529, 0.192, 0.35],
      [0.511, 0.19, 0.63],
      [0.443, 0.185, 0.843],
    ];
    const cut = (u, v) => {
      const [x, y, z] = spline(belt, u);
      return [s * (x - 0.18 * pow(1 - v, 2)), 0.086 + (y - 0.086) * v, z];
    };
    skin(carbon, steps(22), steps(5, 3), cut);
    skin(acid, steps(25, 10), 1, (u, v) => {
      const [x, y, z] = spline(belt, u);
      return [s * (x + 0.002), y - 0.011 + 0.012 * v, z];
    });
  }

  // Airbox, cooling cannon, and the long taper over the hybrid power unit.
  const engine = [
    [-0.014, 0.112, 1.013, 0.83, 0.719, 0.25],
    [0.097, 0.122, 1.028, 0.82, 0.743, 0.292],
    [0.311, 0.132, 1.03, 0.801, 0.745, 0.334],
    [0.58, 0.128, 1.006, 0.778, 0.738, 0.351],
    [0.852, 0.113, 0.956, 0.758, 0.733, 0.348],
    [1.142, 0.094, 0.892, 0.725, 0.715, 0.323],
    [1.401, 0.076, 0.812, 0.676, 0.673, 0.292],
    [1.62, 0.055, 0.713, 0.632, 0.637, 0.268],
    [1.79, 0.034, 0.639, 0.58, 0.598, 0.247],
  ];
  for (const s of sides) {
    const cover = (u, v) => {
      const [z, w, h, b, g, l] = spline(engine, u);
      const [x, y] = spline(
        [
          [0, h],
          [w * 0.68, h - 0.006],
          [w * 0.957, h - (h - b) * 0.16],
          [w, h - (h - b) * 0.588],
          [w * 1.086, b],
          [w + 0.036, b - 0.039],
          [lerp(w, l, 0.648), g],
          [l - 0.028, g + 0.012],
          [l, g - 0.033],
          [l - 0.01, g - 0.128],
          [l * 0.92, g - 0.224],
          [l * 0.56, 0.203],
          [0, 0.137],
        ],
        v,
      );
      return [s * x, y, z];
    };
    subset(race, cover, 0, 1, 0, 9.35 / 12, steps(37, 17), steps(25, 12));
    subset(carbon, cover, 0, 1, 9.35 / 12, 1, steps(19, 9), steps(6, 3));
    sticker('title', cover, s, 0.231, 0.531, 0.29, 0.219, 0.0025, 0.001);
    sticker('number', cover, s, 0.674, 0.791, 0.743, 0.644, 0.0035, 0.003);
    sticker('gear', cover, s, 0.043, 0.21, 0.241, 0.193, 0.003, 0.002);
    if (detail) {
      sticker('tail', cover, s, 0.341, 0.528, 0.738, 0.677, 0.003, 0.003);
      sticker('safety', cover, s, 0.136, 0.192, 0.519, 0.424, 0.002, 0.003);
      subset(black, cover, 0.264, 0.489, 0.449, 0.555, steps(14), steps(5)).position.y = 0.003;
      for (let i = 0; i < 12; i++) {
        const u = 0.276 + i * 0.018;
        skin(trim, 4, 1, (a, q) => {
          const [x, y, z] = cover(u + 0.007 * q, 0.453 + 0.101 * a);
          return [x, y + 0.004 + 0.012 * q, z];
        });
      }
    }
    // Bifurcated upper cooling outlet with a hollow exhaust opening below.
    skin(deep, steps(18, 9), 2, (u, v) => {
      const [x, y] = cover(1, u * 0.826);
      return [lerp(x, s * 0.114, v), lerp(y, 0.519, v), 1.79 - 0.005 * v];
    });
    foil(carbon, steps(8, 4), (u, q, h) => [
      s * (0.092 + 0.135 * u),
      0.878 - 0.012 * u + 0.009 * h,
      0.086 + 0.028 * u + 0.13 * q,
    ]);
  }
  const fin = [
    [0.172, 1.03],
    [0.356, 1.032],
    [0.655, 1.004],
    [1.048, 0.935],
    [1.367, 0.852],
    [1.55, 0.799],
  ];
  skin(carbon, steps(24, 11), 2, (u, v) => {
    const [z, h] = spline(fin, u);
    return [0, h - v * (0.028 + 0.125 * u * u), z - 0.023 * v];
  });
  tube(
    acid,
    fin.map(([z, h]) => [0, h, z]),
    0.0051,
    steps(23),
    5,
  );
  box(carbon, [0.039, 0.041, 0.069], [0, 1.035, 0.085]);
  oval(black, [0.144, 0.019, 0.053], [0, 1.061, 0.086]);
  box(trim, [0.208, 0.024, 0.044], [0, 1.062, 0.094]);
  // Induction snorkel, including the diagonal braces visible through its lip.
  function intake(u, v) {
    const a = 2 * PI * u,
      x = sin(a),
      y = cos(a);
    const sq = (t) => Math.sign(t) * pow(abs(t), 0.704);
    return [(0.114 - 0.012 * v) * sq(x), 0.933 + (0.079 - 0.011 * v) * sq(y), -0.026 + 0.013 * v];
  }
  skin(trim, steps(28, 14), 2, intake);
  skin(deep, steps(28, 14), 2, (u, v) => {
    const [x, y, z] = intake(u, 1);
    return [x * (1 - v), lerp(y, 0.933, v), z + 0.013 * v];
  });
  for (const s of sides) link(carbon, [s * 0.012, 1.001, -0.017], [s * 0.06, 0.871, -0.016], 0.006);
  if (detail)
    for (const s of sides) link(black, [s * 0.028, 1.065, 0.083], [s * 0.035, 1.092, 0.065], 0.004, 0.002);

  // Cockpit, helmet, titanium halo and mirror booms.
  const helmet = material(0xfdde19, 0.21, 0.24),
    blue = material(0x1239a4, 0.19, 0.34);
  const visor = material(0x995824, 0.125, 0.86);
  oval(black, [0.183, 0.106, 0.192], [0, 0.645, -0.211]);
  oval(helmet, [0.128, 0.144, 0.151], [0, 0.776, -0.219], steps(28, 19));
  function helmetBand(mat, h1, h2, angle, thickness = 0.002) {
    skin(mat, steps(18, 9), steps(3, 2), (u, v) => {
      const a = (2 * u - 1) * angle;
      const y = lerp(h1, h2, v) + 0.014 * (1 - cos(a));
      const r = Math.sqrt(max(0, 1 - (y * y) / (0.144 * 0.144)));
      return [(0.128 + thickness) * sin(a) * r, 0.776 + y, -0.219 - (0.151 + thickness) * cos(a) * r];
    });
  }
  helmetBand(blue, 0.06, 0.087, PI);
  helmetBand(blue, -0.093, -0.054, PI);
  helmetBand(black, -0.037, 0.051, 1.53, 0.003);
  helmetBand(visor, -0.03, 0.046, 1.36, 0.006);
  if (detail) {
    helmetBand(white, 0.051, 0.062, 1.4, 0.005);
    helmetBand(white, -0.049, -0.038, 1.53, 0.003);
    oval(blue, [0.058, 0.012, 0.078], [0, 0.911, -0.199]);
    for (const s of sides) {
      link(trim, [s * 0.12, 0.8, -0.217], [s * 0.138, 0.8, -0.217], 0.014);
      link(nickel, [s * 0.133, 0.8, -0.217], [s * 0.14, 0.8, -0.217], 0.007);
      link(race, [s * 0.141, 0.559, -0.333], [s * 0.139, 0.589, -0.543], 0.056, 0.035, 9);
      link(white, [s * 0.14, 0.582, -0.511], [s * 0.139, 0.589, -0.538], 0.041, 0.037, 8);
      oval(black, [0.041, 0.056, 0.046], [s * 0.124, 0.616, -0.572], 10);
      oval(acid, [0.017, 0.011, 0.031], [s * 0.123, 0.662, -0.575], 8);
    }
    box(black, [0.291, 0.11, 0.059], [0, 0.597, -0.59]);
    box(trim, [0.114, 0.07, 0.008], [0, 0.61, -0.559]);
    for (let i = 0; i < 9; i++)
      box(i > 6 ? white : acid, [0.009, 0.006, 0.007], [(i - 4) * 0.011, 0.651, -0.559]);
  }
  const haloSide = [
    [0, 0.888, -0.83],
    [0.109, 0.888, -0.798],
    [0.191, 0.883, -0.704],
    [0.22, 0.874, -0.574],
    [0.223, 0.852, -0.402],
    [0.219, 0.822, -0.277],
    [0.214, 0.783, -0.193],
    [0.207, 0.756, -0.127],
  ];
  for (const s of sides) {
    skin(black, steps(26, 13), steps(13, 7), (u, v) => {
      const [x, y, z] = spline(haloSide, u);
      const a = 2 * PI * v,
        rot = PI * 0.5 * clamp(1 - u * 2.65);
      const r = 0.025 + 0.006 * bell(u, 0.26) + 0.006 * bell(u - 1, 0.13);
      return [s * (x + r * cos(a) * cos(rot)), y + sin(a) * r, z - r * cos(a) * sin(rot)];
    });
    if (detail)
      patch('halo', (u, v) => {
        const t = 0.366 + 0.211 * orient(s, u),
          [x, y, z] = spline(haloSide, t);
        const a = lerp(-0.455, 0.57, v);
        return [s * (x + 0.028 * cos(a)), y + 0.028 * sin(a), z];
      });
    wishbone([s * 0.256, 0.642, -0.817], [s * 0.592, 0.662, -0.742], 0.051);
    tube(
      carbon,
      [
        [s * 0.682, 0.598, -0.765],
        [s * 0.684, 0.672, -0.77],
        [s * 0.638, 0.679, -0.77],
      ],
      0.008,
    );
    oval(carbon, [0.109, 0.041, 0.059], [s * 0.593, 0.681, -0.779]);
    oval(race, [0.102, 0.036, 0.018], [s * 0.593, 0.682, -0.746]);
    skin(nickel, steps(16, 8), 2, (u, v) => {
      const a = 2 * PI * u,
        sq = (x) => Math.sign(x) * pow(abs(x), 0.423);
      return [s * 0.593 + v * 0.078 * sq(cos(a)), 0.68 + v * 0.026 * sq(sin(a)), -0.716 - 0.005 * v * v];
    });
    if (detail)
      patch('boss', (u, v) => {
        const x = 0.131 * (0.5 - u),
          y = 0.036 * (v - 0.5);
        return [
          s * 0.593 + x,
          0.681 + y,
          -0.78 - 0.06 * Math.sqrt(max(0, 1 - (x / 0.109) ** 2 - (y / 0.041) ** 2)),
        ];
      });
  }
  if (detail) {
    // Place the cockpit-facing inscription on top of the halo arch.
    patch(
      'title',
      (u, v) => {
        const a = 2 * u - 1,
          t = abs(a) * 0.199;
        const [x, y, z] = spline(haloSide, t);
        const angle = 2.264 - 0.819 * v;
        return [Math.sign(a) * x, y + 0.032 * sin(angle), z - 0.032 * cos(angle)];
      },
      24,
      5,
    );
  }
  skin(black, steps(14), steps(14), (u, v) => {
    const [a, b, z, y] = spline(
      [
        [0.051, 0.078, -0.837, 0.648],
        [0.016, 0.031, -0.852, 0.726],
        [0.014, 0.033, -0.854, 0.81],
        [0.03, 0.046, -0.842, 0.861],
        [0.067, 0.031, -0.821, 0.889],
      ],
      u,
    );
    return [a * sin(PI * v * 2), y, z + b * cos(PI * v * 2)];
  });

  // Four turning groups. The profile includes the shoulder, bead, and
  // concave wheel cover. Static cooling ducts stay with the suspension.
  for (const front of [true, false])
    for (const s of sides) {
      const axle = front ? -1.8 : 1.8,
        hw = front ? 0.175 : 0.225,
        r = 0.36;
      const wheel = new T.Group();
      wheels.push(wheel);
      car.add(wheel);
      wheel.name = (front ? 'Front' : 'Rear') + (s > 0 ? ' right' : ' left');
      wheel.position.set(s * (1 - hw), r, axle);
      wheel.userData = { front, radius: r };
      function revolve(mat, profile, segments = steps(44, 20)) {
        skin(
          mat,
          segments,
          profile.length - 1,
          (u, v) => {
            const [radius, x] = profile[Math.round(v * (profile.length - 1))],
              a = 2 * PI * u;
            return [s * x, radius * cos(a), radius * sin(a)];
          },
          null,
          wheel,
        );
      }
      const profile = detail
        ? [
            [0.227, -hw + 0.015],
            [0.259, -hw + 0.004],
            [0.307, -hw],
            [0.328, -hw + 0.004],
            [0.345, -hw + 0.012],
            [0.356, -hw + 0.023],
            [0.359, -hw + 0.038],
            [r, -hw + 0.067],
            [r, hw - 0.067],
            [0.359, hw - 0.038],
            [0.356, hw - 0.023],
            [0.345, hw - 0.012],
            [0.328, hw - 0.004],
            [0.307, hw],
            [0.27, hw],
            [0.247, hw - 0.008],
            [0.227, hw - 0.015],
          ]
        : [
            [0.227, -hw + 0.01],
            [0.326, -hw],
            [0.352, -hw + 0.014],
            [r, -hw + 0.04],
            [r, hw - 0.04],
            [0.352, hw - 0.014],
            [0.326, hw],
            [0.285, hw],
            [0.227, hw - 0.01],
          ];
      revolve(rubber, profile);
      patch(
        'wheel',
        (u, v) => {
          const a = 2 * PI * u,
            rad = 0.242 + 0.086 * v;
          return [s * min(hw, hw + 0.002 - 0.009 * pow(1 - v, 3)), rad * cos(a), -s * rad * sin(a)];
        },
        steps(40, 20),
        steps(4, 2),
        wheel,
        (u, v) => {
          const a = 2 * PI * u,
            rad = (0.242 + 0.086 * v) / 0.724;
          return [0.5 + rad * sin(a), 0.5 + rad * cos(a)];
        },
      );
      revolve(black, [
        [0.001, -hw + 0.027],
        [0.238, -hw + 0.018],
        [0.238, hw - 0.014],
        [0.219, hw - 0.013],
        [0.211, hw - 0.028],
      ]);
      revolve(trim, [
        [0.227, hw - 0.01],
        [0.202, hw - 0.019],
        [0.172, hw - 0.025],
        [0.104, hw - 0.024],
        [0.078, hw - 0.037],
        [0.048, hw - 0.044],
        [0.001, hw - 0.044],
      ]);
      if (detail) {
        revolve(
          nickel,
          [
            [0.232, hw - 0.012],
            [0.233, hw - 0.008],
            [0.228, hw - 0.009],
          ],
          44,
        );
        revolve(
          black,
          [
            [0.081, hw - 0.036],
            [0.066, hw - 0.022],
            [0.052, hw - 0.022],
            [0.048, hw - 0.044],
          ],
          32,
        );
        revolve(
          brass,
          [
            [0.067, hw - 0.0215],
            [0.061, hw - 0.0215],
          ],
          32,
        );
        for (let i = 0; i < 7; i++) {
          const a = (i * 2 * PI) / 7;
          const m = box(acid, [0.002, 0.046, 0.007], [s * (hw - 0.022), 0.144 * cos(a), 0.144 * sin(a)], wheel);
          m.rotation.x = a + 0.08;
        }
      }
      link(brass, [s * (hw - 0.047), 0, 0], [s * (hw - 0.022), 0, 0], 0.043, 0.04, steps(10, 6), wheel);
      link(black, [s * (hw - 0.022), 0, 0], [s * (hw - 0.019), 0, 0], 0.018, 0.018, steps(9, 6), wheel);
      if (!detail) continue;
      const x = 1 - 2 * hw;
      link(carbon, [s * (x - 0.033), r, axle], [s * (x + 0.038), r, axle], 0.179, 0.194, 22);
      box(black, [0.049, 0.123, 0.147], [s * (x - 0.027), r + 0.016, axle - 0.097]);
    }
  // Double wishbones and push-rods. Front tyre wake control arches sweep up
  // and across the inside shoulder of each tyre.
  for (const s of sides) {
    const leg = (x, y, z, X, Y, Z, chord, thick) => wishbone([s * x, y, z], [s * X, Y, Z], chord, thick);
    leg(0.141, 0.527, -1.83, 0.658, 0.485, -1.824, 0.083, 0.018);
    leg(0.177, 0.467, -1.425, 0.657, 0.481, -1.789, 0.071, 0.015);
    leg(0.117, 0.288, -2.037, 0.657, 0.241, -1.828, 0.089, 0.018);
    leg(0.157, 0.239, -1.481, 0.661, 0.24, -1.768, 0.091, 0.019);
    leg(0.156, 0.551, -1.667, 0.64, 0.248, -1.82, 0.062, 0.018);
    leg(0.139, 0.33, -1.952, 0.636, 0.344, -1.919, 0.062, 0.016);
    leg(0.143, 0.505, 1.381, 0.578, 0.49, 1.787, 0.084, 0.017);
    leg(0.113, 0.478, 1.995, 0.584, 0.49, 1.812, 0.092, 0.014);
    leg(0.156, 0.233, 1.43, 0.596, 0.24, 1.794, 0.091, 0.021);
    leg(0.141, 0.218, 1.961, 0.592, 0.24, 1.818, 0.079, 0.018);
    leg(0.155, 0.557, 1.513, 0.568, 0.218, 1.831, 0.062, 0.019);
    link(black, [s * 0.114, 0.355, 1.8], [s * 0.581, 0.355, 1.8], 0.034);
    const arch = (u, v) => {
      const [x, y] = spline(
        [
          [0.619, 0.494],
          [0.62, 0.648],
          [0.626, 0.704],
          [0.652, 0.735],
          [0.714, 0.752],
          [0.754, 0.753],
        ],
        v,
      );
      return [s * x, y - 0.029 * (u - 0.45) ** 2, -1.887 + 0.182 * u + 0.016 * v];
    };
    skin(carbon, steps(5, 2), steps(15, 7), arch);
    if (detail) {
      subset(acid, arch, 0.09, 0.153, 0, 1, 1, 14).position.z -= 0.002;
      foil(black, 8, (u, q, h) => [s * (0.623 + 0.006 * h), 0.275 + 0.24 * u, -1.91 + q * 0.237], 7);
    }
  }

  // The front wing is four separate swept sections. Camber swells above the
  // inboard edge of the contact patch, then unloads toward the endplates.
  function frontWing(i, x, q, h) {
    const a = abs(x),
      e = bell(a - 0.595, 0.261),
      tip = pow(clamp((a - 0.836) / 0.144), 4);
    const z = -3 + 0.242 * (Math.sqrt(a * a + 0.004) - 0.06324555);
    const base = 0.091 + 0.058 * a + 0.026 * tip;
    if (i === 0) return [x, base + 0.026 * q * q + 0.018 * h + 0.014 * e * q, z + (0.229 + 0.054 * a) * q];
    const lift = 0.038 + 0.058 * e - 0.019 * a + 0.028 * tip;
    const j = i - 1;
    return [
      x,
      base + 0.051 + lift * (j + 0.91 * q) + 0.012 * h + 0.003 * j,
      z + 0.173 + 0.037 * a + 0.103 * j + 0.144 * q,
    ];
  }
  for (let i = 0; i < 4; i++) {
    foil(carbon, steps(44, 21), (u, q, h) => frontWing(i, (u - 0.5) * 1.962, q, h));
  }
  for (const s of sides) {
    patch('floor', (u, v) => frontWing(0, s * (0.309 + 0.473 * orient(s, u)), 0.16 + 0.541 * v, 1.02));
    for (const i of [2, 3]) {
      patch(
        'side',
        (u, v) => frontWing(i, s * (0.236 + 0.59 * orient(s, u)), 0.125 + 0.815 * v, 1.045),
        steps(14, 7),
        steps(4, 2),
        car,
        (u, v) => [u, (v + i - 2) / 2],
      );
    }
    const plate = (u, v) => {
      const [z, y] = spline(
        [
          [-2.771, 0.161],
          [-2.704, 0.281],
          [-2.603, 0.413],
          [-2.424, 0.449],
          [-2.215, 0.464],
        ],
        u,
      );
      return [s * (0.981 - 0.012 * v + 0.007 * u), lerp(0.131 + 0.027 * u, y, v), z - 0.016 * (1 - v)];
    };
    skin(carbon, steps(17, 8), 4, plate);
    sticker('outline', plate, s, 0.413, 0.901, 0.634, 0.842, 0.002);
    foil(carbon, steps(12, 6), (u, q, h) => [
      s * (0.973 + 0.018 * q + 0.004 * h),
      0.238 + 0.088 * u * u - 0.009 * q,
      -2.682 + 0.459 * u,
    ]);
    if (detail) {
      for (const x of [0.217, 0.842])
        for (let i = 0; i < 3; i++) {
          link(trim, frontWing(i, x * s, 0.824, 0), frontWing(i + 1, x * s, 0.211, 0), 0.006, 0.004, 5);
        }
      for (const x of [0.254, 0.869]) {
        tube(
          nickel,
          [frontWing(3, x * s, 0.316, 1.1), frontWing(3, x * s, 0.884, 0.5), frontWing(3, x * s, 1.006, 0)],
          0.003,
          6,
          4,
        );
      }
    }
  }

  // Rear crash structure, diffuser exit, energy lights and a recessed pipe.
  skin(carbon, steps(11, 6), steps(16, 9), (u, v) => {
    const [z, w, h, y] = spline(
      [
        [1.351, 0.178, 0.186, 0.348],
        [1.784, 0.136, 0.189, 0.333],
        [2.092, 0.082, 0.179, 0.303],
        [2.381, 0.058, 0.071, 0.183],
        [2.473, 0.052, 0.071, 0.174],
      ],
      u,
    );
    const sq = (t) => Math.sign(t) * pow(abs(t), 0.576),
      a = 2 * PI * v;
    return [w * sq(cos(a)), y + h * sq(sin(a)), z];
  });
  link(black, [0, 0.373, 1.754], [0, 0.373, 2.238], 0.094, 0.061, steps(22));
  link(nickel, [0, 0.373, 2.208], [0, 0.396, 2.511], 0.056, 0.055, steps(26));
  link(deep, [0, 0.393, 2.482], [0, 0.396, 2.512], 0.05, 0.051, steps(26));
  box(black, [0.114, 0.163, 0.076], [0, 0.167, 2.451]);
  if (detail) {
    for (let i = -1; i <= 1; i++)
      for (let j = -2; j <= 2; j++) {
        link(
          led,
          [0.029 * i, 0.166 + 0.027 * j, 2.485],
          [0.029 * i, 0.166 + 0.027 * j, 2.495],
          0.0105,
          0.011,
          8,
        );
      }
  } else box(led, [0.078, 0.124, 0.01], [0, 0.167, 2.491]);

  // Curved rear endplates rise from twin beam wings and wrap around the
  // mainplane. The DRS flap and swan-neck pylon are separate surfaces.
  for (const s of sides) {
    const endplate = (u, v) => {
      const [x, y, z, w] = spline(
        [
          [0.385, 0.221, 2.167, 0.346],
          [0.393, 0.353, 2.115, 0.478],
          [0.424, 0.523, 2.111, 0.484],
          [0.508, 0.691, 2.117, 0.478],
          [0.576, 0.786, 2.12, 0.471],
          [0.58, 0.86, 2.142, 0.412],
          [0.552, 0.912, 2.171, 0.343],
          [0.512, 0.92, 2.211, 0.185],
        ],
        v,
      );
      return [s * x, y, z + w * u];
    };
    skin(carbon, steps(6, 2), steps(26, 12), endplate);
    sticker('end', endplate, s, 0.17, 0.875, 0.561, 0.68, 0.003, 0.003);
    if (detail) sticker('halo', endplate, s, 0.369, 0.835, 0.413, 0.471, 0.004, 0.002);
    tube(
      led,
      [0.266, 0.36, 0.48, 0.559].map((t) => endplate(1, t)),
      0.006,
      steps(9),
      4,
    );
    for (let i = 0; i < 2; i++) {
      foil(carbon, steps(13, 7), (u, q, h) => [
        s * (0.047 + u * 0.365),
        0.214 + 0.061 * i + 0.028 * q + 0.019 * h + 0.028 * sin(PI * u),
        2.157 + 0.063 * i + 0.199 * q - 0.021 * sin(PI * u),
      ]);
    }
  }
  const wing = (u, q, h) => {
    const x = (u - 0.5) * 1.073;
    return [x, 0.805 + 0.148 * q + 0.012 * h + 0.007 * (x * x * 4), 2.347 + 0.145 * q];
  };
  foil(carbon, steps(28, 13), (u, q, h) => {
    const x = (u - 0.5) * 1.138;
    return [x, 0.726 + 0.085 * pow(clamp(q), 1.6) + 0.029 * h + 0.092 * pow(1.76 * x, 4), 2.106 + 0.288 * q];
  });
  foil(carbon, steps(16, 6), wing);
  // The upper face reads from the front and the lower face from behind.
  patch('rear', (u, v) => wing(0.96 - 0.92 * u, 0.112 + 0.793 * v, 1.03), steps(18), steps(5));
  patch('tail', (u, v) => wing(0.041 + 0.918 * u, 0.12 + 0.795 * v, -0.52), steps(18), steps(5));
  const neck = [
    [2.213, 0.419],
    [2.148, 0.522],
    [2.074, 0.734],
    [2.103, 0.785],
    [2.168, 0.811],
    [2.273, 0.836],
    [2.375, 0.832],
    [2.438, 0.86],
  ];
  tube(
    carbon,
    neck.map(([z, y]) => [0, y, z]),
    0.018,
    steps(20, 10),
  );
  oval(trim, [0.032, 0.023, 0.101], [0, 0.853, 2.326]);
  if (detail) {
    link(nickel, [0, 0.855, 2.359], [0, 0.886, 2.424], 0.007);
    for (const s of sides) {
      link(trim, [s * 0.508, 0.831, 2.341], [s * 0.508, 0.885, 2.423], 0.011);
      skin(carbon, 6, 4, (u, v) => [
        s * (0.528 + 0.039 * v),
        0.818 + 0.118 * u - 0.014 * v,
        2.356 + 0.131 * u - 0.05 * v,
      ]);
    }
  }
  return car;
}
