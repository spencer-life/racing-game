import * as THREE from 'three';

// Linear HDR light rig for metallic surfaces. The softboxes and horizon are
// integrated at every roughness level by Three's prefiltered radiance map.
function reflections(renderer, studio) {
  const w = 512,
    h = 256,
    pixels = new Uint16Array(w * h * 4);
  for (let j = 0, k = 0; j < h; ++j)
    for (let i = 0; i < w; ++i) {
      const a = (i / w - 0.5) * Math.PI * 2,
        b = (j / h - 0.5) * Math.PI;
      const x = Math.cos(a) * Math.cos(b),
        y = Math.sin(b),
        z = Math.sin(a) * Math.cos(b);
      let r, g, l;
      if (studio) {
        const base = y < 0 ? 0.044 : 0.095 + 0.16 * y;
        r = base;
        g = base * 1.09;
        l = base * 1.25;
        if (y > 0.92 || (y > 0.49 && y < 0.65 && x > 0.1) || (y > 0.16 && y < 0.22 && x < -0.5)) {
          r = 6;
          g = 6.35;
          l = 7;
        }
        if ((x < -0.4 && z < 0 && y > 0.42 && y < 0.87) || (z > 0.68 && y > 0.24 && y < 0.43)) {
          r = 4.6;
          g = 4.3;
          l = 4;
        }
        if (Math.abs(y - 0.04) < 0.025 && z > -0.65) {
          r = 1.5;
          g = 1.65;
          l = 1.9;
        }
        if (y > 0.1 && y < 0.64 && Math.abs(z - 0.23) < 0.085 && x > 0) {
          r = 3.5;
          g = 3.7;
          l = 4;
        }
      } else {
        const rim = Math.pow(1 - Math.abs(y), 6);
        const peak = 0.065 + 0.027 * Math.sin(a * 9) + 0.014 * Math.cos(a * 21);
        const glint = Math.pow(Math.max(0, -0.678 * x + 0.565 * y - 0.47 * z), 100);
        r = y > peak ? 0.29 + 0.8 * rim + glint * 6 : 0.14 + rim * 0.15;
        g = y > peak ? 0.48 + 0.54 * rim + glint * 5 : 0.12 + rim * 0.08;
        l = y > peak ? 0.79 + 0.19 * rim + glint * 4 : 0.1 + rim * 0.045;
      }
      for (const value of [r, g, l, 1]) pixels[k++] = THREE.DataUtils.toHalfFloat(value);
    }
  const map = new THREE.DataTexture(pixels, w, h, THREE.RGBAFormat, THREE.HalfFloatType);
  map.mapping = THREE.EquirectangularReflectionMapping;
  map.needsUpdate = true;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const target = pmrem.fromEquirectangular(map);
  map.dispose();
  pmrem.dispose();
  return target;
}

function sky() {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: `varying vec3 dir;
      void main(){ dir=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `varying vec3 dir;
    float hash(vec2 p) { return fract(52.982*fract(dot(p, vec2(.06711056,.00583715)))); }
    float cloud(vec2 p){
      vec2 i=floor(p),u=fract(p); u=u*u*(3.-2.*u);
      return mix(mix(hash(i),hash(i+vec2(1,0)),u.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),u.x),u.y);
    }
    void main() {
      vec3 d=normalize(dir);
      float h=clamp(d.y,0.,1.);
      float sun=max(0.,dot(normalize(vec3(-.65,.54,-.45)),d));
      vec3 air=mix(vec3(1.4,1.07,.81),vec3(.21,.55,1.),smoothstep(-.06,.26,h));
      air=mix(air,vec3(.032,.144,.417),smoothstep(.1,.78,h));
      vec2 p=d.xz/(h+.025)*vec2(1.6,4.9);
      float n=.52*cloud(p)+.28*cloud(p*2.18)+.14*cloud(p*4.56)+.06*cloud(p*9.);
      air=mix(air,vec3(1.5,1.38,1.23),smoothstep(.50,.79,n)*smoothstep(.015,.21,h)*.58);
      air+=vec3(1.,.79,.54)*(.57*pow(sun,8.)+2.5*pow(sun,185.)+16.*smoothstep(.99974,.99987,sun));
      gl_FragColor=vec4(air,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(2300, 40, 24), material);
  dome.renderOrder = -50;
  return dome;
}

export function lighting(r, s, studio = false) {
  r.toneMapping = THREE.ACESFilmicToneMapping;
  r.toneMappingExposure = studio ? 1.04 : 1.02;
  const env = reflections(r, studio);
  s.environment = env.texture;
  s.environmentIntensity = studio ? 0.78 : 0.68;
  s.background = new THREE.Color(studio ? 0x171a20 : 0xa9b8c4);
  const sun = new THREE.DirectionalLight(studio ? 0xfff8ee : 0xffe5c7, studio ? 1.35 : 2.85);
  sun.position.set(-65, 54, -45);
  s.add(sun, sun.target);
  const radius = studio ? 3.8 : 44;
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, {
    left: -radius,
    right: radius,
    bottom: -radius,
    top: radius,
    near: 0.5,
    far: 190,
  });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.normalBias = studio ? 0.003 : 0.026;
  sun.shadow.bias = -0.00008;
  if (studio) {
    const rim = new THREE.DirectionalLight(0xdfeaff, 1.1);
    rim.position.set(1, 1, 2);
    s.add(rim, new THREE.HemisphereLight(0xe7f0ff, 0x574d44, 0.17));
  } else {
    s.fog = new THREE.FogExp2(0xf3d7bf, 0.00078);
    s.add(new THREE.HemisphereLight(0xe2efff, 0xd89d74, 0.68), sky());
  }
  return { sun, env };
}
