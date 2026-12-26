const test = require('node:test');
const assert = require('node:assert/strict');

// Use the factories' headless paths. Canvas artwork is covered in browser QA.
// All distances below are metres. The AMR24 length and both height envelopes
// are game-model targets, while the Porsche body widths exclude its mirrors.
const cars = [
  {
    module: 'porsche',
    factory: 'makePorsche',
    wheelbase: 2.459,
    length: 4.585,
    width: 2.162,
    height: 1.256,
    radii: [0.325, 0.355],
    lights: 'brakeLights',
  },
  {
    module: 'aston',
    factory: 'makeAston',
    wheelbase: 3.6,
    length: 5.6,
    width: 2.0,
    height: 1.09,
    radii: [0.36, 0.36],
    lights: 'energyLights',
  },
];

function near(value, target, tolerance, label) {
  assert.ok(Math.abs(value - target) <= tolerance, `${label} expected ${target} ± ${tolerance}, got ${value}`);
}

function checkWheels(model, car, { Box3, Vector3 }) {
  const wheels = model.userData.wheels;
  assert.equal(wheels.length, 4);
  assert.equal(new Set(wheels).size, 4, 'each corner must animate independently');
  for (const front of [true, false]) {
    const axle = wheels.filter((w) => w.userData.front === front);
    assert.equal(axle.length, 2, 'two wheels on each axle');
    const [a, b] = axle.map((w) => w.getWorldPosition(new Vector3()));
    assert.ok(a.x * b.x < 0, 'left and right wheels must straddle the centreline');
    near(a.x, -b.x, 0.001, 'mirrored hub spacing');
    for (const w of axle) {
      const hub = w.getWorldPosition(new Vector3());
      const radius = car.radii[front ? 0 : 1];
      near(hub.z, ((front ? -1 : 1) * car.wheelbase) / 2, 0.001, 'axle station');
      near(hub.y, radius, 0.001, 'hub height');
      near(w.userData.radius, radius, 0.001, 'wheel rotation radius');
      const bounds = new Box3().setFromObject(w, true);
      near(bounds.min.y, 0, 0.002, 'tyre contact');
      near(bounds.max.y, 2 * radius, 0.002, 'tyre diameter');
    }
  }
}

function checkMeshData(model, car, paint, { Vector3 }) {
  let triangles = 0;
  const materials = new Set(),
    vertex = new Vector3();
  const widths = [0, 0];
  model.traverse((part) => {
    if (!part.isMesh) return;
    materials.add(part.material);
    const { attributes, index } = part.geometry;
    const count = attributes.position.count;
    for (const [key, attr] of Object.entries(attributes)) {
      assert.equal(attr.count, count, `mismatched ${key} attribute`);
      assert.ok(attr.array.every(Number.isFinite), `non-finite ${key} attribute`);
    }
    if (index)
      assert.ok(
        index.array.every((i) => i < count),
        'invalid triangle index',
      );
    const vertices = index ? index.count : count;
    assert.equal(vertices % 3, 0);
    triangles += vertices / 3;

    // A distinctive input colour isolates the painted shell from the wing,
    // wheels, livery and mirrors. Measure in world space after node transforms.
    if (part.material.color.getHex() === paint) {
      for (let i = 0; i < count; i++) {
        vertex.fromBufferAttribute(attributes.position, i).applyMatrix4(part.matrixWorld);
        const end = vertex.z < 0 ? 0 : 1;
        widths[end] = Math.max(widths[end], 2 * Math.abs(vertex.x));
      }
    }
  });
  assert.ok(
    widths.every((w) => w > 0),
    'paint is applied at both ends',
  );
  if (car.module === 'porsche') {
    near(widths[0], 1.92, 0.002, 'width over front arches');
    near(widths[1], 1.902, 0.002, 'width over rear arches');
  }
  const lights = model.userData[car.lights];
  assert.ok(
    lights.length && lights.every((m) => m.emissive && materials.has(m)),
    'animated light materials must be attached to visible geometry',
  );
  return triangles;
}

cars.forEach((car, id) => {
  test(`${car.module} player and rival geometry agree with the handling model`, async () => {
    const three = await import('three');
    const make = (await import(`../src/${car.module}.js`))[car.factory];
    const { specs } = await import('../src/sim.mjs');
    near(specs[id].base, car.wheelbase, 0.001, 'simulation wheelbase');
    near(specs[id].len, car.length, 0.01, 'simulation length');
    const paint = 0x349178;
    const [player, rival] = [true, false].map((detail) => {
      const model = make(paint, 47, detail);
      const bounds = new three.Box3().setFromObject(model, true);
      const size = bounds.getSize(new three.Vector3());
      near(size.z, car.length, 0.01, 'nose-to-tail length');
      near(size.x, car.width, 0.02, 'overall width');
      near(size.y, car.height, 0.025, 'overall height');
      near(bounds.min.y, 0, 0.002, 'ground plane');
      checkWheels(model, car, three);
      return checkMeshData(model, car, paint, three);
    });
    assert.ok(
      rival > 0 && rival < player / 2,
      `expected a lower-cost rival mesh, got ${rival} vs ${player} triangles`,
    );
  });
});
