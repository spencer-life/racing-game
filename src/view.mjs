import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { makePorsche } from './porsche.js';
import { makeAston } from './aston.js';
import { buildTrack } from './track.js';
import { clamp, mix, sampleLap, specs } from './sim.mjs';
import { lighting } from './light.mjs';
import { stage } from './studio.mjs';

const V = T.Vector3;
const constructors = [makePorsche, makeAston];
const gridColors = ['#e74720', '#f0d148', '#234b91', '#494853', '#f6f6f5', null, '#138575', '#762653'];
const gridNumbers = [27, 53, 77, 22, 8, 0, 19, 36];

function release(group) {
  const resources = new Set();
  group.traverse((o) => {
    if (o.geometry) resources.add(o.geometry);
    if (o.isReflector || o.isInstancedMesh) resources.add(o);
    if (o.shadow) resources.add(o.shadow);
    for (const m of [].concat(o.material || [])) {
      resources.add(m);
      for (const key in m) if (m[key]?.isTexture) resources.add(m[key]);
    }
  });
  for (const o of resources) o.dispose();
  group.removeFromParent();
}

// Keep the four rotating assemblies independent. Combine static pieces sharing
// paint and vertex layout to avoid a draw call for every fastener and spoke.
function batch(root, wheels) {
  root.updateWorldMatrix(true, true);
  const inv = root.matrixWorld.clone().invert(),
    sets = new Map();
  function visit(o) {
    if (wheels.includes(o)) return;
    if (
      o.isMesh &&
      !o.isInstancedMesh &&
      !Array.isArray(o.material) &&
      !o.material.transparent &&
      o.geometry?.attributes.position &&
      o.matrixWorld.determinant() > 0
    ) {
      const key = [
        o.material.uuid,
        o.renderOrder,
        !!o.geometry.index,
        ...Object.keys(o.geometry.attributes).sort(),
      ].join('/');
      if (!sets.has(key)) sets.set(key, []);
      sets.get(key).push(o);
    }
    for (const child of o.children) visit(child);
  }
  for (const c of root.children) visit(c);
  for (const list of sets.values()) {
    if (list.length < 2 || list.some((m) => m.children.length)) continue;
    const parts = list.map((m) =>
      m.geometry.clone().applyMatrix4(new T.Matrix4().multiplyMatrices(inv, m.matrixWorld)),
    );
    const geo = mergeGeometries(parts);
    for (const p of parts) p.dispose();
    if (!geo) continue;
    const mesh = new T.Mesh(geo, list[0].material);
    mesh.renderOrder = list[0].renderOrder;
    mesh.castShadow = list.some((m) => m.castShadow);
    mesh.receiveShadow = true;
    root.add(mesh);
    for (const m of list) m.removeFromParent();
  }
}

function contactShadow(car, kind) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d'),
    scale = 256 / 3.6;
  ctx.translate(128, 256);
  ctx.fillStyle = '#000';
  for (let i = 0; i < 2; ++i) {
    ctx.filter = 'blur(' + (i ? 6 : 16) + 'px)';
    ctx.globalAlpha = i ? 0.79 : 0.64;
    ctx.beginPath();
    ctx.roundRect(
      -scale * (kind ? 0.72 : 0.93),
      -scale * (kind ? 2.49 : 2.23),
      scale * (kind ? 1.44 : 1.86),
      scale * (kind ? 4.86 : 4.5),
      scale * 0.44,
    );
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.filter = 'blur(3px)';
  for (const w of car.userData.wheels) {
    ctx.beginPath();
    ctx.ellipse(w.position.x * scale, w.position.z * scale, 17, 18, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  const m = new T.Mesh(
    new T.PlaneGeometry(3.6, 7.2),
    new T.MeshBasicMaterial({
      map: new T.CanvasTexture(canvas),
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    }),
  );
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.009;
  return m;
}

export function vehicle(kind, paint, id = 5, ghost = false) {
  const full = id === 5 && !ghost,
    model = constructors[kind](paint, gridNumbers[id] || (kind ? 14 : 92), full);
  const group = new T.Group(),
    wheels = model.userData.wheels;
  const { cockpit, cabin } = model.userData;
  batch(model, [...wheels, cockpit, cabin]);
  if (cockpit) {
    batch(cabin, []);
    const { yoke } = cockpit.userData;
    batch(cockpit, [yoke]);
    batch(yoke, []);
  }
  for (const w of wheels) batch(w, []);
  const ghostMat = ghost
    ? new T.MeshBasicMaterial({ color: 0x91eaff, transparent: true, opacity: 0.14, depthWrite: false })
    : null;
  model.traverse((o) => {
    if (!o.isMesh) return;
    if (ghost) o.material = ghostMat;
    o.castShadow =
      !ghost &&
      !o.material.transparent &&
      !o.material.alphaTest &&
      (full || o.geometry.attributes.position.count > 75);
    o.receiveShadow = !ghost;
  });
  group.add(model);
  if (!ghost) group.add(contactShadow(model, kind));
  return { group, model, wheels, ghost, kind };
}

function pose(obj, c, track, time) {
  const { group, model, wheels, kind } = obj;
  const a = track.at(c.s),
    yaw = a.yaw + c.yaw;
  const hill = Math.atan((track.at(c.s + 1).y - track.at(c.s - 1).y) / 2);
  const rumble = c.kerb ? 0.024 * Math.sin(c.s * 4) : c.off ? 0.009 * Math.sin(c.s * 7) : 0;
  group.position.set(
    a.x + Math.cos(a.yaw) * c.d,
    a.y + 0.012 + Math.max(0, rumble),
    a.z + Math.sin(a.yaw) * c.d,
  );
  group.rotation.set(hill, -yaw, 0, 'YXZ');
  model.rotation.set((c.pitch || 0) * 0.35, 0, (c.roll || 0) * 0.44);
  const steer = clamp(((c.rate || 0) * specs[kind].base) / Math.max(3, c.v), -0.48, 0.48);
  for (const w of wheels) {
    w.rotation.set(-(c.wheel ?? c.s) / w.userData.radius, w.userData.front ? -steer : 0, 0, 'YXZ');
  }
  for (const m of model.userData.brakeLights || []) {
    m.userData.base ??= m.emissiveIntensity;
    m.emissiveIntensity = c.brake > 0.08 ? 4 : m.userData.base;
  }
  for (const m of model.userData.energyLights || [])
    m.emissiveIntensity = c.brake > 0.4 && (time * 5) % 1 < 0.5 ? 3 : 0.06;
}

// Distance markers are in world space and share the same braking envelope as AI.
function guide(scene) {
  const mesh = new T.InstancedMesh(
    new T.PlaneGeometry(0.32, 2.25).rotateX(-Math.PI / 2),
    new T.MeshBasicMaterial({ transparent: true, opacity: 0.68, depthWrite: false }),
    48,
  );
  mesh.frustumCulled = false;
  scene.add(mesh);
  const dummy = new T.Object3D(),
    color = new T.Color();
  return (race, replay) => {
    mesh.visible = !replay;
    if (replay) return;
    const c = race.player,
      from = Math.floor(c.s / 4) * 4;
    for (let i = 0; i < mesh.count; i++) {
      const s = from + i * 4,
        a = race.track.at(s);
      dummy.position.set(a.x, a.y + 0.049, a.z);
      dummy.rotation.set(Math.atan((race.track.at(s + 2).y - a.y) / 2), -a.yaw, 0, 'YXZ');
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      const dv = c.v - race.target(s);
      color.setHex(dv > 1 ? 0xff3916 : dv > -4 ? 0xffc447 : 0x5ce7c8);
      mesh.setColorAt(i, color);
    }
    mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true;
  };
}

export class View {
  constructor(canvas) {
    this.renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.type = T.PCFSoftShadowMap;
    this.camera = new T.PerspectiveCamera(30, 1, 0.055, 2700);
    this.scale = 1;
    this.yaw = 1.03;
    this.elevation = 0.205;
    this.zoom = 1;
    this.targetYaw = this.yaw;
    this.targetEl = this.elevation;
    this.targetZoom = 1;
    this.resize();
  }
  resize() {
    const aspect = innerWidth / innerHeight;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    const cap = this.low ? 1080 : 2050;
    this.renderer.setPixelRatio(
      Math.min(devicePixelRatio, cap / Math.max(innerWidth, innerHeight)) * this.scale,
    );
    this.renderer.setSize(innerWidth, innerHeight, false);
  }
  switchScene(studio, low) {
    if (this.scene) {
      release(this.scene);
      this.lights.env.dispose();
    }
    this.studio = studio;
    this.low = low;
    this.scale = 1;
    this.resize();
    this.renderer.shadowMap.enabled = !low;
    this.renderer.shadowMap.autoUpdate = !studio;
    this.scene = new T.Scene();
    this.lights = lighting(this.renderer, this.scene, studio);
    this.objects = [];
    this.ghost = null;
    this.hero = null;
    this.line = null;
    this.partner = null;
    this.renderer.info.reset();
  }
  showroom(options) {
    if (!this.studio || this.low !== options.low) {
      this.switchScene(true, options.low);
      stage(this.scene, this.low);
    }
    if (this.hero) release(this.hero.group);
    this.hero = vehicle(options.car, options.paint);
    this.scene.add(this.hero.group);
    this.renderer.shadowMap.needsUpdate = true;
    this.frame();
  }
  pair(enabled, paint) {
    if (!!this.partner === enabled) return;
    if (enabled) {
      this.partner = vehicle(1 - this.hero.kind, paint);
      this.scene.add(this.partner.group);
      for (const { group, kind } of [this.hero, this.partner]) {
        group.position.set(kind ? 2.45 : -2.18, 0, kind ? -0.14 : -0.12);
        group.rotation.y = kind ? 0.67 : -0.73;
      }
    } else {
      release(this.partner.group);
      this.partner = null;
      this.hero.group.position.set(0, 0, 0);
      this.hero.group.rotation.y = 0;
    }
    const radius = enabled ? 6 : 3.8,
      cam = this.lights.sun.shadow.camera;
    Object.assign(cam, { left: -radius, right: radius, top: radius, bottom: -radius });
    cam.updateProjectionMatrix();
    this.renderer.shadowMap.needsUpdate = true;
  }
  frame(dt = 1, inspect = false) {
    const ease = 1 - Math.exp(-15 * dt);
    this.yaw = mix(this.yaw, this.targetYaw, ease);
    this.elevation = mix(this.elevation, this.targetEl, ease);
    this.zoom = mix(this.zoom, this.targetZoom, ease);
    const camera = this.camera,
      a = camera.aspect,
      kind = this.hero.kind;
    const theta = this.yaw,
      el = this.elevation,
      margin = a < 1 ? 0.9 : 0.73;
    const range = (kind ? 5.95 : 5.02) / Math.min(a * margin, 1.5);
    const distance = this.partner
      ? (10.42 * this.zoom * 2) / Math.min(2.1, a)
      : (range / (2 * Math.tan(0.248))) * this.zoom * (inspect ? 0.91 : 1);
    const target = new V(0, (kind ? 0.48 : 0.58) + (inspect ? 0 : 0.02), kind ? -0.15 : 0);
    if (this.partner) target.set(0.09, 0.56, 0.05);
    camera.fov = 28;
    camera.far = 90;
    camera.clearViewOffset();
    camera.position.set(Math.sin(theta) * Math.cos(el), Math.sin(el), -Math.cos(theta) * Math.cos(el));
    camera.position.multiplyScalar(distance).add(target);
    camera.lookAt(target);
    if (!inspect)
      camera.setViewOffset(
        innerWidth,
        innerHeight,
        0,
        -innerHeight * (a < 1 ? 0.003 : 0.013),
        innerWidth,
        innerHeight,
      );
    camera.updateProjectionMatrix();
    this.renderer.render(this.scene, camera);
  }
  circuit(options, race) {
    this.switchScene(false, options.low);
    this.camera.clearViewOffset();
    this.camera.far = 2700;
    const t = buildTrack(this.scene, options.layout);
    this.mph = options.mph;
    this.objects = race.cars.map((c) => {
      const m = vehicle(options.car, gridColors[c.id] || options.paint, c.id);
      this.scene.add(m.group);
      return m;
    });
    if (options.trial && options.ghost) {
      this.ghost = vehicle(options.car, options.paint, 5, true);
      this.scene.add(this.ghost.group);
    }
    this.startLights = t.startLights || [];
    this.line = options.guide ? guide(this.scene) : null;
    this.follow = null;
  }
  drive(race, dt, mode, behind, count, replay = false) {
    const c = race.player,
      t = race.track,
      cam = this.camera;
    const player = this.objects[race.cars.indexOf(c)];
    const a = t.at(c.s),
      focus = player.group;
    const { cockpit, cabin } = player.model.userData;
    if (cockpit) {
      cockpit.visible = mode === 4 && !behind;
      cabin.visible = !cockpit.visible;
      if (cockpit.visible) cockpit.userData.update(c, this.mph);
    }
    for (let i = 0; i < this.objects.length; i++) {
      const o = this.objects[i],
        driver = race.cars[i];
      o.group.visible = driver === c || Math.abs(race.gap(driver, c)) < 440;
      if (o.group.visible) pose(o, driver, t, race.time);
    }
    if (this.ghost) {
      const g = race.player.line === null ? null : sampleLap(race.ghost?.samples, race.clock);
      this.ghost.group.visible = !!g && Math.hypot(c.d - g.d, (c.s % t.length) - g.s) > 0.9;
      if (g) pose(this.ghost, g, t, race.time);
    }
    for (const [i, m] of this.startLights.entries())
      m.emissiveIntensity = count > 0 && count < (5 - i) * 0.62 + 0.1 ? 2 : 0.01;
    if (this.line) this.line(race, replay);
    const sun = this.lights.sun,
      at = focus.position;
    // Quantize to reduce shadow shimmer at racing speeds.
    sun.target.position.set(Math.round(at.x * 10) / 10, at.y, Math.round(at.z * 10) / 10);
    sun.position.copy(sun.target.position).add(new V(-65, 54, -45));
    const pitch = Math.atan((t.at(c.s + 4).y - t.at(c.s - 4).y) / 8);
    const shake =
      c.v > 1 ? ((c.kerb ? 0.022 : c.off ? 0.013 : 0.0015) + race.hit * 0.091) * Math.sin(race.time * 87) : 0;
    let yaw = a.yaw + c.yaw;
    if (mode === 0 || mode === 1) {
      if (this.follow === null) this.follow = yaw;
      const diff = yaw - this.follow;
      this.follow += Math.atan2(Math.sin(diff), Math.cos(diff)) * (1 - Math.exp(-11 * dt));
      yaw = this.follow;
    } else this.follow = null;
    if (behind) yaw += Math.PI;
    const fwd = new V(Math.sin(yaw), behind ? -pitch : pitch, -Math.cos(yaw));
    const look = at.clone(),
      sp = clamp(c.v / 88, 0, 1);
    cam.fov = (mode === 1 ? 56 : mode === 2 ? 73 : 63) + sp * 10 + (cam.aspect < 1 ? 12 : 0);
    focus.visible = true;
    if (mode === 3 && !behind) {
      const anchor = Math.floor((c.s + 17) / 80) * 80 + 68;
      const v = t.at(anchor),
        edge = v.curve > 0 ? 10.6 : -10.6;
      cam.position.set(v.x + edge * Math.cos(v.yaw), v.y + 2.15, v.z + edge * Math.sin(v.yaw));
      look.y += 0.65;
      cam.fov = clamp(560 / at.distanceTo(cam.position), 10, 55);
    } else if (mode === 4 && !behind && cockpit) {
      player.model.localToWorld(cam.position.set(-0.325, 1.043, 0.092));
      player.model.localToWorld(look.set(-0.325, 1.043 - 5.5, -50));
      cam.fov = 64 + sp * 2;
    } else if (mode === 4 && !behind) {
      cam.position.copy(at).addScaledVector(fwd, 0.013);
      cam.position.y += 1.072 + shake;
      look.addScaledVector(fwd, 50);
      look.y += 0.38;
      cam.fov = 78 + sp * 6;
    } else if (mode === 2 && !behind) {
      cam.position.copy(at).addScaledVector(fwd, race.spec.len * 0.5 + 0.08);
      cam.position.y += 0.83 + shake;
      look.addScaledVector(fwd, 50);
      look.y += 0.38;
    } else {
      const near = mode === 1,
        follow = (near ? 4.97 : 6.6) + Math.max(0, 0.65 - cam.aspect) * 5 + (race.spec === specs[1] ? 0.62 : 0);
      cam.position.copy(at).addScaledVector(fwd, -follow - 0.64 * sp);
      cam.position.y += (near ? 1.76 : 2.78) + shake;
      look.addScaledVector(fwd, near ? 6 : 8);
      look.y += near ? 0.8 : 0.79;
    }
    cam.lookAt(look);
    cam.rotateZ(c.roll * 0.32);
    cam.updateProjectionMatrix();
    this.renderer.render(this.scene, cam);
  }
}
