import * as THREE from 'three';

const $ = (s) => document.querySelector(s);

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));
const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

const IS_COARSE = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
const QUALITY_KEY = 'offroad-expedition-quality';
const QUALITY_PRESETS = {
  minimal: {
    label: 'Eski telefon grafiği',
    detail: 1,
    maxPixelRatio: 0.7,
    shadows: false,
    shadowSize: 512,
    env: false,
    bump: 0,
    terrainMap: false,
    bushes: 0.15,
    puddles: false,
    clouds: false,
    anisotropy: 1,
  },
  low: {
    label: 'Düşük grafik',
    detail: 1,
    maxPixelRatio: 1,
    shadows: false,
    shadowSize: 1024,
    env: false,
    bump: 0,
    terrainMap: true,
    bushes: 0.45,
    puddles: false,
    clouds: true,
    anisotropy: 1,
  },
  medium: {
    label: 'Orta grafik',
    detail: 1,
    maxPixelRatio: 1.5,
    shadows: true,
    shadowSize: 1024,
    env: true,
    bump: 0.2,
    terrainMap: true,
    bushes: 0.75,
    puddles: true,
    clouds: true,
    anisotropy: 2,
  },
  high: {
    label: 'Yüksek grafik',
    detail: 2,
    maxPixelRatio: 2,
    shadows: true,
    shadowSize: 2048,
    env: true,
    bump: 0.35,
    terrainMap: true,
    bushes: 1,
    puddles: true,
    clouds: true,
    anisotropy: 8,
  },
};
let qualityId = IS_COARSE ? 'low' : 'high';
try {
  const savedQuality = localStorage.getItem(QUALITY_KEY);
  if (savedQuality && QUALITY_PRESETS[savedQuality]) qualityId = savedQuality;
} catch (err) {
  void err;
}
const initialQuality = QUALITY_PRESETS[qualityId];

const CP_COUNT = 10;
const WORLD_LIMIT = 400;
const BEST_KEY = 'offroad-expedition-best';
const SMALL_ROCK_MAX_SCALE = 1.15;
const SMALL_ROCK_PASS_SPEED = 24.7;
const BOUNCE_GRAVITY = 16;
const GRAVITY_CAR = 24;
const STICK_GAP = 0.12;
const GARAGE_PAD = { x0: -17, x1: 6, z0: -3, z1: 16 };
const DEALER_PAD = { x0: -98.5, x1: -81.5, z0: 39.5, z1: 60.5 };
const DEALER = { x: -90, z: 50, y: 0.18 };
const MUD_PATCHES = [
  { x: -32, z: -80, r: 20 },
  { x: 40, z: -144, r: 24 },
  { x: -32, z: 200, r: 26 },
  { x: 200, z: -72, r: 26 },
  { x: 88, z: 176, r: 24 },
  { x: -160, z: -200, r: 30 },
  { x: 240, z: -8, r: 26 },
];

function inPad(pad, x, z, margin = 0) {
  return x > pad.x0 - margin && x < pad.x1 + margin && z > pad.z0 - margin && z < pad.z1 + margin;
}

function inStructurePad(x, z, margin = 0) {
  return inPad(GARAGE_PAD, x, z, margin) || inPad(DEALER_PAD, x, z, margin);
}

function hash2(x, y) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}

function noise2(x, y) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi);
  const b = hash2(xi + 1, yi);
  const c = hash2(xi, yi + 1);
  const d = hash2(xi + 1, yi + 1);
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}

function fbm(x, y, oct = 4) {
  let amp = 0.5;
  let f = 1;
  let sum = 0;
  let norm = 0;
  for (let i = 0; i < oct; i++) {
    sum += amp * noise2(x * f + i * 17.3, y * f + i * 9.7);
    norm += amp;
    amp *= 0.5;
    f *= 2.03;
  }
  return sum / norm;
}

function terrainHeight(x, z) {
  const r = Math.hypot(x, z);
  let h = (fbm(x * 0.012 + 11.2, z * 0.012 + 7.7, 4) - 0.5) * 22;
  h += (fbm(x * 0.045 + 3.1, z * 0.045 + 8.5, 3) - 0.5) * 6;
  h += (fbm(x * 0.15 + 1.7, z * 0.15 + 4.2, 2) - 0.5) * 1.4;
  h *= smoothstep(10, 70, r);
  const edge = smoothstep(330, 470, r);
  h += edge * edge * (60 + (fbm(x * 0.02, z * 0.02, 3) - 0.3) * 45);
  return h;
}

function terrainSlope(x, z, d = 2.5) {
  const hx = terrainHeight(x + d, z) - terrainHeight(x - d, z);
  const hz = terrainHeight(x, z + d) - terrainHeight(x, z - d);
  return Math.hypot(hx, hz) / (2 * d);
}

function mudAt(x, z) {
  if (inStructurePad(x, z)) return 0;
  let best = 0;
  for (const p of MUD_PATCHES) {
    const d = Math.hypot(x - p.x, z - p.z);
    if (d > p.r * 1.5) continue;
    const edge = p.r * (0.78 + noise2(x * 0.08 + 7.1, z * 0.08 + 3.4) * 0.4);
    const w = smoothstep(edge, edge * 0.55, d);
    if (w > best) best = w;
  }
  if (best <= 0.001) return 0;
  return best * smoothstep(0.5, 0.22, terrainSlope(x, z, 2.2));
}

const dom = {
  hud: $('#hud'),
  timer: $('#timer'),
  cpCount: $('#cp-count'),
  cpTotal: $('#cp-total'),
  labelTime: $('#label-time'),
  labelCp: $('#label-cp'),
  statBest: $('#stat-best'),
  cpRace: $('#cp-race'),
  cpFree: $('#cp-free'),
  best: $('#best'),
  toast: $('#toast'),
  speedo: $('#speedo'),
  minimap: $('#minimap'),
  mute: $('#btn-mute'),
  btnCamera: $('#btn-camera'),
  btnFullscreen: $('#btn-fullscreen'),
  btnFullscreenMenu: $('#btn-fullscreen-menu'),
  pause: $('#btn-pause'),
  overlayStart: $('#overlay-start'),
  overlayPause: $('#overlay-pause'),
  overlayEnd: $('#overlay-end'),
  overlayGarage: $('#overlay-garage'),
  overlayDealer: $('#overlay-dealer'),
  startBest: $('#start-best'),
  endTime: $('#end-time'),
  endBest: $('#end-best'),
  endCoins: $('#end-coins'),
  endTag: $('#end-tag'),
  record: $('#record'),
  btnStartRace: $('#btn-start-race'),
  btnStartFree: $('#btn-start-free'),
  btnResume: $('#btn-resume'),
  btnRestartPause: $('#btn-restart-pause'),
  btnMenuPause: $('#btn-menu-pause'),
  btnAgain: $('#btn-again'),
  btnFreeEnd: $('#btn-free-end'),
  btnMenuEnd: $('#btn-menu-end'),
  btnGarageClose: $('#btn-garage-close'),
  btnDealerClose: $('#btn-dealer-close'),
};

function formatTime(sec) {
  const total = Math.max(0, sec);
  const m = Math.floor(total / 60);
  const s = Math.floor(total % 60);
  const cs = Math.floor((total * 100) % 100);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

class GameAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.lastImpact = 0;
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.55;
    this.master.connect(this.ctx.destination);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    filter.Q.value = 0.8;

    const gain = this.ctx.createGain();
    gain.gain.value = 0;

    const osc1 = this.ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc1.frequency.value = 45;
    const osc2 = this.ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.value = 90;

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    osc1.start();
    osc2.start();

    this.osc1 = osc1;
    this.osc2 = osc2;
    this.filter = filter;
    this.engineGain = gain;
  }

  setEngine(ratio, throttle, active) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const f = 42 + ratio * 125;
    this.osc1.frequency.setTargetAtTime(f, t, 0.06);
    this.osc2.frequency.setTargetAtTime(f * 2.02, t, 0.06);
    this.filter.frequency.setTargetAtTime(260 + ratio * 1300, t, 0.1);
    const vol = active ? (0.028 + ratio * 0.045) * (throttle ? 1 : 0.62) : 0;
    this.engineGain.gain.setTargetAtTime(vol, t, 0.12);
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.55, this.ctx.currentTime, 0.05);
    }
    return this.muted;
  }

  tone(freq, dur, type, vol, delay = 0) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
    o.connect(g);
    g.connect(this.master);
    o.start(t0);
    o.stop(t0 + dur + 0.05);
  }

  chime() {
    this.tone(880, 0.22, 'sine', 0.16);
    this.tone(1320, 0.3, 'sine', 0.12, 0.09);
    this.tone(1760, 0.4, 'triangle', 0.08, 0.18);
  }

  fanfare() {
    [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.45, 'triangle', 0.14, i * 0.13));
  }

  impact() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - this.lastImpact < 0.25) return;
    this.lastImpact = now;
    const o = this.ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(110, now);
    o.frequency.exponentialRampToValueAtTime(38, now + 0.16);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.3, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    o.connect(g);
    g.connect(this.master);
    o.start(now);
    o.stop(now + 0.25);
  }

  click() {
    this.tone(520, 0.08, 'square', 0.05);
  }
}

const audio = new GameAudio();

function radialTexture(stops) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [o, col] of stops) grad.addColorStop(o, col);
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
} catch (err) {
  const panel = document.querySelector('#overlay-start .panel');
  if (panel) {
    panel.innerHTML =
      '<div class="panel-tag">HATA</div><h2>WEBGL AÇILAMADI</h2>' +
      '<p class="lead">Tarayıcınız WebGL başlatamadı. Lütfen donanım hızlandırmayı açın ya da güncel bir tarayıcı kullanın.</p>';
  }
  throw err;
}
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, initialQuality.maxPixelRatio));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.02;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
$('#app').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xd7e7ee, 270, 900);

const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 2200);
camera.position.set(0, 8, -12);

const sunDir = new THREE.Vector3(0.5, 0.55, 0.35).normalize();

const skyUniforms = {
  topColor: { value: new THREE.Color(0x2a6cb4) },
  midColor: { value: new THREE.Color(0x7db4e0) },
  horizonColor: { value: new THREE.Color(0xf1e4cf) },
  sunColor: { value: new THREE.Color(0xfff1cc) },
  sunDir: { value: sunDir.clone() },
  offset: { value: 160 },
};

function buildSky() {
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: skyUniforms,
    vertexShader: `
      varying vec3 vWorldPosition;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPosition = wp.xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 midColor;
      uniform vec3 horizonColor;
      uniform vec3 sunColor;
      uniform vec3 sunDir;
      uniform float offset;
      varying vec3 vWorldPosition;
      void main() {
        vec3 dir = normalize(vWorldPosition + vec3(0.0, offset, 0.0));
        float h = max(dir.y, 0.0);
        vec3 col = mix(horizonColor, midColor, smoothstep(0.0, 0.24, h));
        col = mix(col, topColor, smoothstep(0.16, 0.82, h));
        float sunAmt = max(dot(dir, sunDir), 0.0);
        col += sunColor * (pow(sunAmt, 18.0) * 0.16 + pow(sunAmt, 160.0) * 0.55);
        col = mix(col, horizonColor, exp(-h * 16.0) * 0.28);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1300, 40, 20), skyMat);
  scene.add(sky);

  const sunPos = sunDir.clone().multiplyScalar(900);
  const sun = new THREE.Mesh(
    new THREE.SphereGeometry(22, 16, 16),
    new THREE.MeshBasicMaterial({ color: 0xfff6cc, fog: false }),
  );
  sun.position.copy(sunPos);
  scene.add(sun);

  const glow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: radialTexture([
        [0, 'rgba(255,248,215,1)'],
        [0.22, 'rgba(255,226,150,0.6)'],
        [0.55, 'rgba(255,205,120,0.18)'],
        [1, 'rgba(255,190,110,0)'],
      ]),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    }),
  );
  glow.position.copy(sunPos);
  glow.scale.set(360, 360, 1);
  scene.add(glow);

  const halo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: radialTexture([
        [0, 'rgba(255,224,170,0.35)'],
        [0.45, 'rgba(255,205,140,0.12)'],
        [1, 'rgba(255,190,110,0)'],
      ]),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    }),
  );
  halo.position.copy(sunPos);
  halo.scale.set(860, 860, 1);
  scene.add(halo);
}

let envTexture = null;

function buildEnvironmentMap() {
  if (typeof document === 'undefined') return;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const envMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      topColor: { value: new THREE.Color(0x2a6cb4) },
      midColor: { value: new THREE.Color(0x9ac8ec) },
      groundColor: { value: new THREE.Color(0x8a7a55) },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 midColor;
      uniform vec3 groundColor;
      varying vec3 vDir;
      void main() {
        float h = vDir.y;
        vec3 col = mix(groundColor, midColor, smoothstep(-0.25, 0.08, h));
        col = mix(col, topColor, smoothstep(0.05, 0.8, h));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const envSky = new THREE.Mesh(new THREE.SphereGeometry(60, 24, 12), envMat);
  envScene.add(envSky);
  const envGround = new THREE.Mesh(
    new THREE.CircleGeometry(60, 24),
    new THREE.MeshBasicMaterial({ color: 0x5f6a3c }),
  );
  envGround.rotation.x = -Math.PI / 2;
  envGround.position.y = -3;
  envScene.add(envGround);
  const envSun = new THREE.Mesh(
    new THREE.SphereGeometry(5, 12, 8),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(14, 11, 7) }),
  );
  envSun.position.copy(sunDir).multiplyScalar(38);
  envScene.add(envSun);
  const rt = pmrem.fromScene(envScene, 0.05, 0.1, 120);
  envTexture = rt.texture;
  scene.environment = envTexture;
  pmrem.dispose();
  envSky.geometry.dispose();
  envMat.dispose();
  envGround.geometry.dispose();
  envGround.material.dispose();
  envSun.geometry.dispose();
  envSun.material.dispose();
}

function buildClouds() {
  const mat = new THREE.MeshBasicMaterial({ color: 0xfff7ea, transparent: true, opacity: 0.82, depthWrite: false });
  const geo = new THREE.SphereGeometry(1, 10, 8);
  const clouds = new THREE.Group();
  for (let i = 0; i < 16; i++) {
    const a = Math.random() * TAU;
    const rad = 280 + Math.random() * 480;
    const cloud = new THREE.Group();
    const parts = 3 + Math.floor(Math.random() * 4);
    for (let j = 0; j < parts; j++) {
      const m = new THREE.Mesh(geo, mat);
      const s = 22 + Math.random() * 26;
      m.position.set((j - parts / 2) * 26 + Math.random() * 12, Math.random() * 8, Math.random() * 16);
      m.scale.set(s * 1.5, s * 0.5, s);
      cloud.add(m);
    }
    cloud.position.set(Math.cos(a) * rad, 130 + Math.random() * 70, Math.sin(a) * rad);
    clouds.add(cloud);
  }
  scene.add(clouds);
  return clouds;
}

buildSky();
buildEnvironmentMap();
const clouds = buildClouds();

const hemiLight = new THREE.HemisphereLight(0xbcdcff, 0x5c4a34, 0.52);
scene.add(hemiLight);
const sunLight = new THREE.DirectionalLight(0xfff0d2, 2.35);
sunLight.position.copy(sunDir).multiplyScalar(150);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(initialQuality.shadowSize, initialQuality.shadowSize);
const shadowCam = sunLight.shadow.camera;
shadowCam.left = -55;
shadowCam.right = 55;
shadowCam.top = 55;
shadowCam.bottom = -55;
shadowCam.near = 1;
shadowCam.far = 330;
shadowCam.updateProjectionMatrix();
sunLight.shadow.bias = -0.0006;
sunLight.shadow.normalBias = 0.06;
sunLight.shadow.radius = 2.5;
scene.add(sunLight);
scene.add(sunLight.target);

function updateSunFollow() {
  const p = carGroup.position;
  sunLight.target.position.copy(p);
  sunLight.position.copy(p).addScaledVector(sunDir, 150);
  sunLight.target.updateMatrixWorld();
}

function makeGroundDetailTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = 'rgb(242,242,238)';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 420; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const r = 8 + Math.random() * 28;
    const hue = 70 + Math.random() * 40;
    const sat = 8 + Math.random() * 16;
    const lum = 70 + Math.random() * 24;
    g.fillStyle = `hsla(${hue}, ${sat}%, ${lum}%, 0.08)`;
    g.beginPath();
    g.arc(x, y, r, 0, TAU);
    g.fill();
  }
  for (let i = 0; i < 900; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const w = 1 + Math.random() * 2.5;
    const h = 1 + Math.random() * 3.5;
    const tone = Math.random();
    if (tone < 0.45) g.fillStyle = `rgba(120,128,90,${0.1 + Math.random() * 0.14})`;
    else if (tone < 0.75) g.fillStyle = `rgba(255,255,250,${0.14 + Math.random() * 0.2})`;
    else g.fillStyle = `rgba(96,82,58,${0.08 + Math.random() * 0.12})`;
    g.fillRect(x, y, w, h);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(96, 96);
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return tex;
}

let terrainMat = null;
let terrainDetailTex = null;

function buildTerrain() {
  const size = 900;
  const seg = 200;
  const geo = new THREE.PlaneGeometry(size, size, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);

  const cGrass = new THREE.Color(0x4d6d2e);
  const cGrass2 = new THREE.Color(0x728a3a);
  const cDirt = new THREE.Color(0x8b6a43);
  const cRock = new THREE.Color(0x6d6a62);
  const cMountain = new THREE.Color(0x8d8a84);
  const cMud = new THREE.Color(0x4a3521);
  const c = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const h = terrainHeight(x, z);
    pos.setY(i, h);

    const slope = terrainSlope(x, z, 2);
    const n = noise2(x * 0.08 + 31, z * 0.08 + 17);
    const n2 = fbm(x * 0.025 + 5, z * 0.025 + 2, 2);

    if (h > 30) {
      c.copy(cMountain);
    } else if (slope > 0.95 || h > 18) {
      c.copy(cRock).lerp(cDirt, 0.3);
    } else if (slope > 0.42) {
      c.copy(cDirt).lerp(cRock, clamp((slope - 0.42) * 1.6, 0, 1));
    } else {
      c.copy(cGrass).lerp(cGrass2, clamp(n * 0.7 + n2 * 0.6, 0, 1));
      c.lerp(cDirt, clamp((slope - 0.16) * 1.6, 0, 0.75));
    }
    c.offsetHSL(0, 0, (n - 0.5) * 0.06);
    const mud = mudAt(x, z);
    if (mud > 0.02) {
      c.lerp(cMud, clamp(mud * 0.85, 0, 0.82));
      c.offsetHSL(0.008, 0.03, -0.03 * mud);
    }
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const groundTex = makeGroundDetailTexture();
  terrainDetailTex = groundTex;
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: groundTex,
    bumpMap: groundTex,
    bumpScale: 0.35,
    roughness: 0.96,
    metalness: 0,
  });
  terrainMat = mat;
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.userData.skipShadowCast = true;
  scene.add(mesh);
}

const puddleMeshes = [];

function buildPuddles() {
  const puddleMat = new THREE.MeshStandardMaterial({
    color: 0x2a1c10,
    roughness: 0.16,
    metalness: 0.15,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    envMapIntensity: 1.4,
  });
  for (const patch of MUD_PATCHES) {
    const rings = Math.max(6, Math.ceil(patch.r / 2.2));
    const segs = 36;
    const positions = [];
    const indices = [];
    for (let ri = 0; ri <= rings; ri++) {
      const rr = (ri / rings) * patch.r * 0.92;
      for (let si = 0; si <= segs; si++) {
        const ang = (si / segs) * TAU;
        const edgeNoise =
          0.82 + noise2(patch.x * 0.11 + Math.cos(ang) * 2.3, patch.z * 0.11 + Math.sin(ang) * 2.3) * 0.3;
        const r = rr * edgeNoise;
        const x = patch.x + Math.cos(ang) * r;
        const z = patch.z + Math.sin(ang) * r;
        const h = terrainHeight(x, z);
        positions.push(Math.cos(ang) * r, h + 0.055, Math.sin(ang) * r);
      }
    }
    for (let ri = 0; ri < rings; ri++) {
      for (let si = 0; si < segs; si++) {
        const a = ri * (segs + 1) + si;
        const b = a + segs + 1;
        indices.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, puddleMat);
    mesh.position.set(patch.x, 0, patch.z);
    mesh.renderOrder = 1;
    scene.add(mesh);
    puddleMeshes.push(mesh);
  }
}

buildTerrain();
buildPuddles();

const colliders = [];
const colliderGrid = new Map();
const GRID_CELL = 10;

function addCollider(x, z, r, extra) {
  const idx = colliders.length;
  const collider = { x, z, r };
  if (extra) Object.assign(collider, extra);
  colliders.push(collider);
  const x0 = Math.floor((x - r) / GRID_CELL);
  const x1 = Math.floor((x + r) / GRID_CELL);
  const z0 = Math.floor((z - r) / GRID_CELL);
  const z1 = Math.floor((z + r) / GRID_CELL);
  for (let ix = x0; ix <= x1; ix++) {
    for (let iz = z0; iz <= z1; iz++) {
      const key = ix + ',' + iz;
      let arr = colliderGrid.get(key);
      if (!arr) {
        arr = [];
        colliderGrid.set(key, arr);
      }
      arr.push(idx);
    }
  }
}

function queryColliders(x, z) {
  const out = [];
  const seen = new Set();
  const cx = Math.floor(x / GRID_CELL);
  const cz = Math.floor(z / GRID_CELL);
  for (let a = -1; a <= 1; a++) {
    for (let b = -1; b <= 1; b++) {
      const arr = colliderGrid.get(cx + a + ',' + (cz + b));
      if (!arr) continue;
      for (const i of arr) {
        if (!seen.has(i)) {
          seen.add(i);
          out.push(colliders[i]);
        }
      }
    }
  }
  return out;
}

function buildTrees() {
  const count = 430;
  const trunkGeo = new THREE.CylinderGeometry(0.18, 0.3, 1.8, 6);
  trunkGeo.translate(0, 0.9, 0);
  const pineGeo = new THREE.ConeGeometry(1.55, 4.4, 7);
  pineGeo.translate(0, 3.5, 0);
  const roundGeo = new THREE.IcosahedronGeometry(1.85, 1);
  roundGeo.translate(0, 4.0, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5b4028, roughness: 1 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true });
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, count);
  const pines = new THREE.InstancedMesh(pineGeo, leafMat, count);
  const rounds = new THREE.InstancedMesh(roundGeo, leafMat, count);
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  let placed = 0;
  let pineCount = 0;
  let roundCount = 0;
  let attempts = 0;
  while (placed < count && attempts < count * 30) {
    attempts++;
    const a = Math.random() * TAU;
    const r = 32 + Math.pow(Math.random(), 0.75) * 370;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const h = terrainHeight(x, z);
    if (inStructurePad(x, z, 4)) continue;
    if (h > 24) continue;
    if (terrainSlope(x, z, 2) > 0.85) continue;
    if (mudAt(x, z) > 0.3) continue;
    const s = 0.8 + Math.random() * 1.2;
    dummy.position.set(x, h - 0.1, z);
    dummy.rotation.set(0, Math.random() * TAU, 0);
    const isRound = Math.random() < 0.36;
    if (isRound) {
      dummy.scale.set(s * (0.85 + Math.random() * 0.3), s * (0.8 + Math.random() * 0.35), s * (0.85 + Math.random() * 0.3));
      dummy.updateMatrix();
      rounds.setMatrixAt(roundCount, dummy.matrix);
      col.setHSL(0.2 + Math.random() * 0.075, 0.4 + Math.random() * 0.18, 0.26 + Math.random() * 0.12);
      rounds.setColorAt(roundCount, col);
      roundCount++;
    } else {
      dummy.scale.set(s, s * (0.9 + Math.random() * 0.5), s);
      dummy.updateMatrix();
      pines.setMatrixAt(pineCount, dummy.matrix);
      col.setHSL(0.27 + Math.random() * 0.06, 0.42 + Math.random() * 0.16, 0.21 + Math.random() * 0.1);
      pines.setColorAt(pineCount, col);
      pineCount++;
    }
    dummy.scale.set(s, s * (0.9 + Math.random() * 0.4), s);
    dummy.updateMatrix();
    trunks.setMatrixAt(placed, dummy.matrix);
    addCollider(x, z, 0.55 * s);
    placed++;
  }
  trunks.count = placed;
  pines.count = pineCount;
  rounds.count = roundCount;
  trunks.instanceMatrix.needsUpdate = true;
  pines.instanceMatrix.needsUpdate = true;
  rounds.instanceMatrix.needsUpdate = true;
  if (pines.instanceColor) pines.instanceColor.needsUpdate = true;
  if (rounds.instanceColor) rounds.instanceColor.needsUpdate = true;
  trunks.castShadow = true;
  pines.castShadow = true;
  rounds.castShadow = true;
  scene.add(trunks, pines, rounds);
}

let bushesMesh = null;
let bushPlaced = 0;

function buildBushes() {
  const count = 650;
  const geo = new THREE.IcosahedronGeometry(0.75, 0);
  geo.translate(0, 0.42, 0);
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true });
  const bushes = new THREE.InstancedMesh(geo, mat, count);
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  let placed = 0;
  let attempts = 0;
  while (placed < count && attempts < count * 25) {
    attempts++;
    const a = Math.random() * TAU;
    const r = 20 + Math.pow(Math.random(), 0.65) * 300;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (inStructurePad(x, z, 4)) continue;
    const h = terrainHeight(x, z);
    if (h > 23) continue;
    if (terrainSlope(x, z, 2) > 0.72) continue;
    if (mudAt(x, z) > 0.18) continue;
    const s = 0.6 + Math.random() * 1.25;
    dummy.position.set(x, h - 0.08, z);
    dummy.rotation.set(0, Math.random() * TAU, 0);
    dummy.scale.set(s * (0.8 + Math.random() * 0.5), s * (0.55 + Math.random() * 0.45), s * (0.8 + Math.random() * 0.5));
    dummy.updateMatrix();
    bushes.setMatrixAt(placed, dummy.matrix);
    col.setHSL(0.23 + Math.random() * 0.09, 0.36 + Math.random() * 0.2, 0.23 + Math.random() * 0.12);
    bushes.setColorAt(placed, col);
    placed++;
  }
  bushes.count = placed;
  bushesMesh = bushes;
  bushPlaced = placed;
  bushes.instanceMatrix.needsUpdate = true;
  if (bushes.instanceColor) bushes.instanceColor.needsUpdate = true;
  bushes.castShadow = true;
  scene.add(bushes);
}

function buildRocks() {
  const count = 280;
  const geo = new THREE.IcosahedronGeometry(1, 0);
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true });
  const rocks = new THREE.InstancedMesh(geo, mat, count);
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  let placed = 0;
  let attempts = 0;
  while (placed < count && attempts < count * 20) {
    attempts++;
    const a = Math.random() * TAU;
    const r = 24 + Math.pow(Math.random(), 0.8) * 380;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const h = terrainHeight(x, z);
    if (inStructurePad(x, z, 3)) continue;
    if (h > 26) continue;
    const s = 0.55 + Math.random() * Math.random() * 2.1;
    dummy.position.set(x, h + s * 0.28, z);
    dummy.rotation.set(Math.random() * TAU, Math.random() * TAU, Math.random() * TAU);
    dummy.scale.set(s * (0.8 + Math.random() * 0.5), s * (0.6 + Math.random() * 0.5), s * (0.8 + Math.random() * 0.5));
    dummy.updateMatrix();
    rocks.setMatrixAt(placed, dummy.matrix);
    col.setHSL(0.08 + Math.random() * 0.05, 0.06 + Math.random() * 0.14, 0.36 + Math.random() * 0.2);
    rocks.setColorAt(placed, col);
    addCollider(x, z, s * 0.8, s <= SMALL_ROCK_MAX_SCALE ? { passSpeed: SMALL_ROCK_PASS_SPEED } : null);
    placed++;
  }
  rocks.count = placed;
  rocks.instanceMatrix.needsUpdate = true;
  if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true;
  rocks.castShadow = true;
  rocks.receiveShadow = true;
  scene.add(rocks);
}


const GARAGE = { x: -12, z: 12, y: 0.18, rot: -Math.PI / 4 };

function garageLocalToWorld(lx, lz) {
  const c = Math.cos(GARAGE.rot);
  const s = Math.sin(GARAGE.rot);
  return {
    x: GARAGE.x + lx * c + lz * s,
    z: GARAGE.z - lx * s + lz * c,
  };
}

function garageWorldToLocal(x, z) {
  const dx = x - GARAGE.x;
  const dz = z - GARAGE.z;
  const c = Math.cos(GARAGE.rot);
  const s = Math.sin(GARAGE.rot);
  return { lx: dx * c - dz * s, lz: dx * s + dz * c };
}

function inGarageZone(x, z) {
  const { lx, lz } = garageWorldToLocal(x, z);
  return Math.abs(lx) <= 3.2 && lz <= -5.2 && lz >= -7.8;
}

function inDealerZone(x, z) {
  return x >= -94.3 && x <= -85.7 && z >= 54.8 && z <= 59.0;
}

function makeGarageSignTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 300;
  const g = canvas.getContext('2d');
  g.fillStyle = '#12211c';
  g.fillRect(0, 0, 1024, 300);
  g.strokeStyle = '#ff8b3d';
  g.lineWidth = 14;
  g.strokeRect(18, 18, 988, 264);
  g.fillStyle = '#ffb24a';
  g.font = '900 168px "Trebuchet MS", Arial, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('GARAJ', 512, 122);
  g.fillStyle = '#5fffe9';
  g.font = '800 46px "Trebuchet MS", Arial, sans-serif';
  g.fillText('OFFROAD EXPEDITION', 512, 242);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildGarage() {
  const g = new THREE.Group();
  g.position.set(GARAGE.x, GARAGE.y, GARAGE.z);
  g.rotation.y = GARAGE.rot;
  scene.add(g);

  const box = (w, h, d, mat, x, y, z, rx = 0, rz = 0) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.rotation.x = rx;
    m.rotation.z = rz;
    g.add(m);
    return m;
  };

  const wallMat = new THREE.MeshStandardMaterial({ color: 0xd2bd95, roughness: 0.92, side: THREE.DoubleSide });
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x9c8d72, roughness: 0.95 });
  const concreteMat = new THREE.MeshStandardMaterial({ color: 0x8d8f88, roughness: 0.96 });
  const timberMat = new THREE.MeshStandardMaterial({ color: 0x553a24, roughness: 0.86 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x414d53, roughness: 0.55, metalness: 0.45, flatShading: true });
  const roofRibMat = new THREE.MeshStandardMaterial({ color: 0x333c41, roughness: 0.6, metalness: 0.4 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xd36a28, roughness: 0.55, metalness: 0.2 });
  const doorMat = new THREE.MeshStandardMaterial({ color: 0x8e989c, roughness: 0.5, metalness: 0.55 });
  const doorSlatMat = new THREE.MeshStandardMaterial({ color: 0x6c7578, roughness: 0.55, metalness: 0.5 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0xffd58a, emissive: 0x9a5a1e, emissiveIntensity: 0.75, roughness: 0.25, metalness: 0.2 });
  const lampMat = new THREE.MeshStandardMaterial({ color: 0xfff3cf, emissive: 0xffc26a, emissiveIntensity: 2.4, roughness: 0.3 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x1b1d1f, roughness: 0.95 });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x8a6238, roughness: 0.88 });
  const woodDarkMat = new THREE.MeshStandardMaterial({ color: 0x6a4726, roughness: 0.9 });
  const metalMat = new THREE.MeshStandardMaterial({ color: 0x6d7579, roughness: 0.5, metalness: 0.6 });
  const redMat = new THREE.MeshStandardMaterial({ color: 0xb83d2f, roughness: 0.55, metalness: 0.25 });
  const blueMat = new THREE.MeshStandardMaterial({ color: 0x2f6fa8, roughness: 0.55, metalness: 0.25 });
  const coneMat = new THREE.MeshStandardMaterial({ color: 0xff7a2f, roughness: 0.7 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf0efe8, roughness: 0.8 });

  // --- concrete apron in front of / around the garage, conforming to terrain ---
  const { x0: padX0, x1: padX1, z0: padZ0, z1: padZ1 } = GARAGE_PAD;
  const padGeo = new THREE.PlaneGeometry(padX1 - padX0, padZ1 - padZ0, 23, 19);
  padGeo.rotateX(-Math.PI / 2);
  const padPos = padGeo.attributes.position;
  const padColors = new Float32Array(padPos.count * 3);
  const padCx = (padX0 + padX1) / 2;
  const padCz = (padZ0 + padZ1) / 2;
  const cA = new THREE.Color(0x8e918a);
  const cB = new THREE.Color(0x7c7f79);
  const pc = new THREE.Color();
  for (let i = 0; i < padPos.count; i++) {
    const x = padPos.getX(i) + padCx;
    const z = padPos.getZ(i) + padCz;
    padPos.setX(i, x);
    padPos.setZ(i, z);
    padPos.setY(i, terrainHeight(x, z) + 0.05);
    const n = noise2(x * 0.3 + 11, z * 0.3 + 5);
    pc.copy(cA).lerp(cB, clamp((n - 0.3) * 1.4, 0, 1));
    pc.offsetHSL(0, 0, (noise2(x * 1.6 + 2, z * 1.6 + 7) - 0.5) * 0.035);
    padColors[i * 3] = pc.r;
    padColors[i * 3 + 1] = pc.g;
    padColors[i * 3 + 2] = pc.b;
  }
  padGeo.setAttribute('color', new THREE.BufferAttribute(padColors, 3));
  padGeo.computeVertexNormals();
  const padMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.96,
    metalness: 0,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  scene.add(new THREE.Mesh(padGeo, padMat));

  const lineMat = new THREE.MeshStandardMaterial({
    color: 0xd9c56b,
    roughness: 0.9,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  for (const sx of [-1, 1]) {
    const line = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.02, 5.6), lineMat);
    line.position.set(sx * 2.35, terrainHeight(sx * 2.35, 2) + 0.085, 2);
    scene.add(line);
  }
  const stopLine = new THREE.Mesh(new THREE.BoxGeometry(4.86, 0.02, 0.16), lineMat);
  stopLine.position.set(0, terrainHeight(0, 4.9) + 0.085, 4.9);
  scene.add(stopLine);

  // --- building shell ---
  const HALF_W = 6;
  const HALF_D = 4.5;
  const WALL_H = 4.6;
  const RIDGE_H = 2.6;
  const WALL_T = 0.5;
  const WALL_BOTTOM = -0.8;
  const WALL_FULL_H = WALL_H - WALL_BOTTOM;
  const WALL_MID_Y = (WALL_H + WALL_BOTTOM) / 2;

  box(HALF_W * 2 + 0.5, 0.95, HALF_D * 2 + 0.5, baseMat, 0, -0.45, 0);

  box(HALF_W * 2 - 0.06, WALL_FULL_H, WALL_T, wallMat, 0, WALL_MID_Y, -HALF_D + WALL_T / 2);
  box(HALF_W * 2 - 0.06, WALL_FULL_H, WALL_T, wallMat, 0, WALL_MID_Y, HALF_D - WALL_T / 2);
  box(WALL_T, WALL_FULL_H, HALF_D * 2 - WALL_T * 2, wallMat, -HALF_W + WALL_T / 2, WALL_MID_Y, 0);
  box(WALL_T, WALL_FULL_H, HALF_D * 2 - WALL_T * 2, wallMat, HALF_W - WALL_T / 2, WALL_MID_Y, 0);

  const gableShape = new THREE.Shape();
  gableShape.moveTo(-HALF_W + 0.05, 0);
  gableShape.lineTo(HALF_W - 0.05, 0);
  gableShape.lineTo(0, RIDGE_H);
  gableShape.closePath();
  const gableGeo = new THREE.ShapeGeometry(gableShape);
  for (const side of [-1, 1]) {
    const gable = new THREE.Mesh(gableGeo, wallMat);
    gable.position.set(0, WALL_H, side * (HALF_D - 0.045));
    g.add(gable);
  }

  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      box(0.36, WALL_FULL_H + 0.1, 0.36, timberMat, sx * (HALF_W - 0.18), WALL_MID_Y, sz * (HALF_D - 0.18));
    }
    box(0.62, 0.3, HALF_D * 2 + 0.25, timberMat, sx * (HALF_W - 0.25), WALL_H - 0.18, 0);
  }
  for (const sz of [-1, 1]) {
    box(HALF_W * 2 + 0.22, 0.3, 0.62, timberMat, 0, WALL_H - 0.18, sz * (HALF_D - 0.25));
  }

  // --- roll-up garage door on the front wall ---
  const DOOR_W = 5.6;
  const DOOR_H = 3.5;
  const doorZ = -HALF_D - 0.05;
  box(DOOR_W, DOOR_H, 0.1, doorMat, 0, 0.1 + DOOR_H / 2, doorZ);
  for (let i = 0; i < 6; i++) {
    box(DOOR_W - 0.04, 0.06, 0.05, doorSlatMat, 0, 0.5 + i * 0.46, doorZ - 0.075);
  }
  for (const wx of [-1.65, -0.55, 0.55, 1.65]) {
    box(0.82, 0.52, 0.05, glassMat, wx, 3.12, doorZ - 0.075);
  }
  box(0.6, 0.12, 0.09, metalMat, 0, 0.42, doorZ - 0.1);
  for (const sx of [-1, 1]) {
    box(0.28, DOOR_H + 0.5, 0.36, timberMat, sx * (DOOR_W / 2 + 0.16), 0.1 + (DOOR_H + 0.5) / 2 - 0.25, -HALF_D - 0.08);
  }
  box(DOOR_W + 0.66, 0.3, 0.36, timberMat, 0, 3.78, -HALF_D - 0.08);

  // concrete threshold ramp down to the apron
  const rampAngle = Math.atan2(GARAGE.y, 1.8);
  box(4.9, 0.16, Math.hypot(1.8, GARAGE.y) + 0.1, concreteMat, 0, -0.175, -5.4, -rampAngle);

  // front wall lamps
  for (const sx of [-1, 1]) {
    box(0.3, 0.44, 0.12, metalMat, sx * 2.2, 4.25, -HALF_D - 0.08);
    box(0.26, 0.18, 0.28, lampMat, sx * 2.2, 4.16, -HALF_D - 0.24);
  }
  const porchLight = new THREE.PointLight(0xffc27a, 26, 18, 2);
  porchLight.position.set(0, 3.4, -5.6);
  g.add(porchLight);

  // --- side windows + side door ---
  for (const sx of [-1, 1]) {
    const wx = sx * 6.03;
    box(0.14, 0.14, 2.16, timberMat, wx, 3.3, 0.4);
    box(0.14, 0.14, 2.16, timberMat, wx, 2.1, 0.4);
    box(0.14, 1.34, 0.14, timberMat, wx, 2.7, -0.61);
    box(0.14, 1.34, 0.14, timberMat, wx, 2.7, 1.41);
    box(0.08, 1.06, 1.88, glassMat, wx + sx * 0.01, 2.7, 0.4);
    box(0.12, 1.06, 0.08, timberMat, sx * 6.09, 2.7, 0.4);
    box(0.12, 0.08, 1.88, timberMat, sx * 6.09, 2.7, 0.4);
  }
  box(0.1, 2.15, 1.1, woodDarkMat, 6.03, 1.08, -2.6);
  box(0.14, 2.3, 0.14, timberMat, 6.06, 1.15, -3.2);
  box(0.14, 2.3, 0.14, timberMat, 6.06, 1.15, -2.0);
  box(0.14, 0.14, 1.34, timberMat, 6.06, 2.3, -2.6);
  box(0.06, 0.5, 0.5, glassMat, 6.09, 1.75, -2.6);
  box(0.1, 0.14, 0.08, metalMat, 6.11, 1.05, -2.2);

  // --- roof ---
  const eaveX = HALF_W + 0.7;
  const eaveY = WALL_H - 0.05;
  const ridgeY = WALL_H + RIDGE_H;
  const roofDrop = ridgeY - eaveY;
  const roofAngle = Math.atan2(roofDrop, eaveX);
  const slopeLen = Math.hypot(eaveX, roofDrop) + 0.35;
  for (const side of [-1, 1]) {
    const panel = new THREE.Mesh(new THREE.BoxGeometry(slopeLen, 0.2, 10.4), roofMat);
    panel.position.set(side * (eaveX / 2), (ridgeY + eaveY) / 2 + 0.06, 0);
    panel.rotation.z = side === 1 ? -roofAngle : roofAngle;
    g.add(panel);
    for (const rz of [-3.9, -1.95, 0, 1.95, 3.9]) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(slopeLen - 0.2, 0.07, 0.18), roofRibMat);
      rib.position.set(0, 0.135, rz);
      panel.add(rib);
    }
  }
  box(0.55, 0.2, 10.5, trimMat, 0, ridgeY + 0.14, 0);
  for (const side of [-1, 1]) {
    box(0.2, 0.34, 10.5, trimMat, side * (eaveX - 0.02), eaveY + 0.02, 0);
  }

  // stove pipe chimney
  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 2.0, 12), metalMat);
  pipe.position.set(3.2, 6.6, 2.4);
  g.add(pipe);
  const pipeCap = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.28, 12), metalMat);
  pipeCap.position.set(3.2, 7.72, 2.4);
  g.add(pipeCap);

  // --- GARAJ sign on the front gable ---
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 1.3), new THREE.MeshBasicMaterial({ map: makeGarageSignTexture() }));
  sign.position.set(0, WALL_H + 0.78, -HALF_D - 0.085);
  sign.rotation.y = Math.PI;
  g.add(sign);

  // --- wall colliders (circles spaced along the walls) ---
  for (const lz of [-4.3, 4.3]) {
    for (let lx = -5.4; lx <= 5.41; lx += 2.16) {
      const p = garageLocalToWorld(lx, lz);
      addCollider(p.x, p.z, 0.4);
    }
  }
  for (const lx of [-5.75, 5.75]) {
    for (let lz = -3.6; lz <= 3.61; lz += 1.8) {
      const p = garageLocalToWorld(lx, lz);
      addCollider(p.x, p.z, 0.4);
    }
  }

  // --- exterior props ---
  const placeOnGround = (lx, lz) => {
    const p = garageLocalToWorld(lx, lz);
    return { x: p.x, y: terrainHeight(p.x, p.z), z: p.z };
  };

  const tireGeo = new THREE.TorusGeometry(0.52, 0.25, 10, 18);
  tireGeo.rotateX(Math.PI / 2);
  const tireStack = (lx, lz, count) => {
    const p = placeOnGround(lx, lz);
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(tireGeo, tireMat);
      m.position.set(p.x, p.y + 0.25 + i * 0.5, p.z);
      m.rotation.y = Math.random() * TAU;
      scene.add(m);
    }
    addCollider(p.x, p.z, 0.85);
  };
  tireStack(-4.9, -5.7, 4);
  tireStack(5.1, -5.5, 3);

  const barrelGeo = new THREE.CylinderGeometry(0.4, 0.4, 1.1, 14);
  const barrelBandGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.07, 14);
  const barrel = (lx, lz, mat) => {
    const p = placeOnGround(lx, lz);
    const body = new THREE.Mesh(barrelGeo, mat);
    body.position.set(p.x, p.y + 0.55, p.z);
    scene.add(body);
    for (const by of [0.28, 0.82]) {
      const band = new THREE.Mesh(barrelBandGeo, metalMat);
      band.position.set(p.x, p.y + by, p.z);
      scene.add(band);
    }
    addCollider(p.x, p.z, 0.5);
  };
  barrel(6.1, -6.2, redMat);
  barrel(6.9, -5.6, blueMat);

  const crateStack = (lx, lz) => {
    const p = placeOnGround(lx, lz);
    const a = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.05, 1.15), woodMat);
    a.position.set(p.x, p.y + 0.53, p.z);
    a.rotation.y = 0.2;
    scene.add(a);
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.72, 0.8), woodDarkMat);
    b.position.set(p.x + 0.08, p.y + 1.42, p.z - 0.05);
    b.rotation.y = -0.35;
    scene.add(b);
    addCollider(p.x, p.z, 0.9);
  };
  crateStack(7.1, 1.6);

  // --- traffic cones flanking the ramp ---
  const coneBodyGeo = new THREE.ConeGeometry(0.26, 0.72, 12);
  const coneBaseGeo = new THREE.BoxGeometry(0.56, 0.06, 0.56);
  const coneBandGeo = new THREE.CylinderGeometry(0.15, 0.19, 0.12, 12);
  for (const lx of [-3.2, 3.2]) {
    const p = placeOnGround(lx, -6.5);
    const base = new THREE.Mesh(coneBaseGeo, coneMat);
    base.position.set(p.x, p.y + 0.03, p.z);
    scene.add(base);
    const cone = new THREE.Mesh(coneBodyGeo, coneMat);
    cone.position.set(p.x, p.y + 0.42, p.z);
    scene.add(cone);
    const band = new THREE.Mesh(coneBandGeo, whiteMat);
    band.position.set(p.x, p.y + 0.46, p.z);
    scene.add(band);
  }
}

function makeDealerSignTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const bg = ctx.createLinearGradient(0, 0, 0, canvas.height);
  bg.addColorStop(0, '#102825');
  bg.addColorStop(1, '#071411');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = '#2ee6cf';
  ctx.lineWidth = 10;
  ctx.strokeRect(12, 12, canvas.width - 24, canvas.height - 24);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#7affed';
  ctx.font = '900 132px Arial Black, Arial, sans-serif';
  ctx.shadowColor = '#1dd7c2';
  ctx.shadowBlur = 26;
  ctx.fillText('GALERİ', canvas.width / 2, 104);
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#ffd166';
  ctx.font = '800 42px Arial, sans-serif';
  ctx.fillText('A R A Ç   S A T I Ş', canvas.width / 2, 208);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function buildShowroomCar(parent, x, z, color) {
  const car = new THREE.Group();
  car.position.set(x, 0.38, z);
  const paint = new THREE.MeshStandardMaterial({ color, roughness: 0.4, metalness: 0.45 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1a2022, roughness: 0.75, metalness: 0.3 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x20383f, roughness: 0.18, metalness: 0.72 });
  const tire = new THREE.MeshStandardMaterial({ color: 0x111314, roughness: 0.95 });
  const hub = new THREE.MeshStandardMaterial({ color: 0xc3c9cc, roughness: 0.35, metalness: 0.8 });
  const lamp = new THREE.MeshStandardMaterial({
    color: 0xfff2b0,
    emissive: 0xffdd7a,
    emissiveIntensity: 1.8,
    roughness: 0.25,
  });
  const part = (w, h, d, mat, px, py, pz) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(px, py, pz);
    car.add(mesh);
    return mesh;
  };
  part(1.9, 0.55, 3.65, paint, 0, 0.63, 0);
  part(1.8, 0.28, 3.5, dark, 0, 0.36, 0);
  part(1.6, 0.58, 1.66, glass, 0, 1.17, 0.1);
  part(1.66, 0.12, 1.76, paint, 0, 1.5, 0.1);
  part(1.38, 0.09, 0.13, lamp, 0, 0.71, 1.86);
  part(1.48, 0.12, 0.14, dark, 0, 0.46, 1.88);
  part(1.48, 0.12, 0.14, dark, 0, 0.46, -1.88);
  const tireGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.26, 14);
  tireGeo.rotateZ(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.275, 12);
  hubGeo.rotateZ(Math.PI / 2);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const wheel = new THREE.Mesh(tireGeo, tire);
      wheel.position.set(sx * 0.98, 0.36, sz * 1.16);
      car.add(wheel);
      const center = new THREE.Mesh(hubGeo, hub);
      center.position.copy(wheel.position);
      car.add(center);
    }
  }
  parent.add(car);
}

function buildDealer() {
  const padW = DEALER_PAD.x1 - DEALER_PAD.x0;
  const padD = DEALER_PAD.z1 - DEALER_PAD.z0;
  const padGeo = new THREE.PlaneGeometry(padW, padD, 18, 22);
  padGeo.rotateX(-Math.PI / 2);
  const padPos = padGeo.attributes.position;
  const padCx = (DEALER_PAD.x0 + DEALER_PAD.x1) / 2;
  const padCz = (DEALER_PAD.z0 + DEALER_PAD.z1) / 2;
  for (let i = 0; i < padPos.count; i++) {
    const x = padPos.getX(i) + padCx;
    const z = padPos.getZ(i) + padCz;
    padPos.setX(i, x);
    padPos.setZ(i, z);
    padPos.setY(i, terrainHeight(x, z) + 0.06);
  }
  padGeo.computeVertexNormals();
  const padMat = new THREE.MeshStandardMaterial({
    color: 0x7f8781,
    roughness: 0.95,
    metalness: 0,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const pad = new THREE.Mesh(padGeo, padMat);
  pad.receiveShadow = true;
  scene.add(pad);

  const g = new THREE.Group();
  g.position.set(DEALER.x, terrainHeight(DEALER.x, DEALER.z) + DEALER.y, DEALER.z);
  scene.add(g);

  const W = 11;
  const D = 7;
  const H = 4.4;
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x252d2c, roughness: 0.85 });
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xd7d4c8, roughness: 0.82 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x27302f, roughness: 0.6, metalness: 0.35 });
  const floorMat = new THREE.MeshStandardMaterial({ color: 0x454f4e, roughness: 0.55, metalness: 0.15 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x1b2322, roughness: 0.5, metalness: 0.45 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0xa8ebe3,
    roughness: 0.08,
    metalness: 0.15,
    transparent: true,
    opacity: 0.24,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const box = (w, h, d, mat, px, py, pz) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(px, py, pz);
    g.add(mesh);
    return mesh;
  };

  box(W + 0.5, 3.2, D + 0.5, baseMat, 0, -1.42, 0);
  box(W - 0.1, 0.22, D - 0.1, floorMat, 0, 0.11, 0);
  box(W, H, 0.35, wallMat, 0, 2.42, -D / 2 + 0.18);
  box(0.35, H, D, wallMat, -W / 2 + 0.18, 2.42, 0);
  box(0.35, H, D, wallMat, W / 2 - 0.18, 2.42, 0);
  box(W + 0.8, 0.26, D + 0.8, roofMat, 0, H + 0.36, 0);
  box(W + 0.2, 0.18, 0.28, trimMat, 0, H + 0.16, D / 2 + 0.12);
  box(W - 0.5, 0.24, 0.32, trimMat, 0, 0.3, D / 2 - 0.02);
  for (const lx of [-W / 2 + 0.28, -3.35, 0, 3.35, W / 2 - 0.28]) {
    box(0.14, H - 0.2, 0.2, trimMat, lx, 2.38, D / 2 - 0.02);
  }
  box(W - 1.1, 2.9, 0.07, glassMat, 0, 2.05, D / 2 - 0.03);

  const signPoleGeo = new THREE.BoxGeometry(0.16, 0.9, 0.16);
  for (const lx of [-2.5, 2.5]) {
    const pole = new THREE.Mesh(signPoleGeo, trimMat);
    pole.position.set(lx, H + 0.86, D / 2 - 0.1);
    g.add(pole);
  }
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(7.8, 1.72), new THREE.MeshBasicMaterial({ map: makeDealerSignTexture() }));
  sign.position.set(0, H + 1.55, D / 2 - 0.02);
  g.add(sign);
  const signBack = new THREE.Mesh(new THREE.BoxGeometry(8, 1.9, 0.14), roofMat);
  signBack.position.set(0, H + 1.55, D / 2 - 0.12);
  g.add(signBack);

  for (const lx of [-3.5, 0, 3.5]) {
    box(2.55, 0.16, 4.25, trimMat, lx, 0.3, -0.35);
  }
  buildShowroomCar(g, -3.5, -0.35, 0x2f6fa8);
  buildShowroomCar(g, 0, -0.35, 0xe8752a);
  buildShowroomCar(g, 3.5, -0.35, 0xb83d2f);

  const interiorLight = new THREE.PointLight(0xc9f4ff, 30, 18, 2);
  interiorLight.position.set(0, 3.7, 0.4);
  g.add(interiorLight);
  const porchLight = new THREE.PointLight(0x2ee6cf, 18, 14, 2);
  porchLight.position.set(0, 3.2, D / 2 + 1.3);
  g.add(porchLight);

  for (let lx = -4.9; lx <= 4.91; lx += 1.96) {
    addCollider(DEALER.x + lx, DEALER.z + D / 2 - 0.05, 0.45);
    addCollider(DEALER.x + lx, DEALER.z - D / 2 + 0.05, 0.45);
  }
  for (const lx of [-W / 2 + 0.1, W / 2 - 0.1]) {
    for (let lz = -3.1; lz <= 3.11; lz += 1.55) {
      addCollider(DEALER.x + lx, DEALER.z + lz, 0.45);
    }
  }
}

buildTrees();
buildBushes();
buildRocks();
buildGarage();
buildDealer();

function enableStaticShadows() {
  scene.traverse((obj) => {
    if (!obj.isMesh || obj.userData.skipShadowCast) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    if (mats.some((m) => !m || m.isShaderMaterial || m.isMeshBasicMaterial || m.transparent)) return;
    obj.castShadow = true;
    obj.receiveShadow = true;
  });
}

enableStaticShadows();

const wheels = [];

function makeSteeringWheel(detail, rimMat, accentMat, opts) {
  const g = new THREE.Group();
  const r = opts.radius;
  const tube = detail >= 2 ? 0.034 : 0.028;
  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(r, tube, detail >= 2 ? 8 : 6, detail >= 2 ? 24 : 16),
    rimMat,
  );
  g.add(rim);

  if (detail >= 2) {
    const spokeGeo = new THREE.BoxGeometry(r * 0.92, 0.032, 0.045);
    for (const sx of [-1, 1]) {
      const spoke = new THREE.Mesh(spokeGeo, rimMat);
      spoke.position.x = sx * r * 0.48;
      g.add(spoke);
    }
    const spokeV = new THREE.Mesh(new THREE.BoxGeometry(0.042, r * 0.9, 0.045), rimMat);
    spokeV.position.y = -r * 0.46;
    g.add(spokeV);

    const hubGeo = new THREE.CylinderGeometry(r * 0.34, r * 0.4, 0.075, 16);
    hubGeo.rotateX(Math.PI / 2);
    g.add(new THREE.Mesh(hubGeo, accentMat));

    const hornGeo = new THREE.CylinderGeometry(r * 0.16, r * 0.16, 0.08, 12);
    hornGeo.rotateX(Math.PI / 2);
    const horn = new THREE.Mesh(hornGeo, rimMat);
    horn.position.z = 0.012;
    g.add(horn);

    const colGeo = new THREE.CylinderGeometry(0.045, 0.062, 0.5, 10);
    colGeo.rotateX(Math.PI / 2);
    const col = new THREE.Mesh(colGeo, rimMat);
    col.position.z = 0.26;
    g.add(col);

    if (opts.stalks) {
      const stalkGeo = new THREE.BoxGeometry(0.16, 0.025, 0.03);
      const sl = new THREE.Mesh(stalkGeo, rimMat);
      sl.position.set(-r - 0.08, 0.02, 0.06);
      g.add(sl);
      const sr = new THREE.Mesh(stalkGeo, rimMat);
      sr.position.set(r + 0.08, -0.02, 0.06);
      g.add(sr);
    }
  } else {
    const hubGeo = new THREE.CylinderGeometry(r * 0.3, r * 0.3, 0.06, 10);
    hubGeo.rotateX(Math.PI / 2);
    g.add(new THREE.Mesh(hubGeo, accentMat));
  }

  g.position.set(opts.x, opts.y, opts.z);
  g.rotation.x = opts.tilt;
  return g;
}

function buildBuggy(group, detail = 1) {
  const low = detail <= 0;
  const high = detail >= 2;
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xe8752a, roughness: 0.45, metalness: 0.35 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1d2426, roughness: 0.7, metalness: 0.4 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x1b3038, roughness: 0.2, metalness: 0.7 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x16181a, roughness: 0.95 });
  const hubMat = new THREE.MeshStandardMaterial({ color: 0xffb24a, roughness: 0.4, metalness: 0.7 });
  const lightMat = new THREE.MeshStandardMaterial({
    color: 0xfff2b0,
    emissive: 0xffe27a,
    emissiveIntensity: 1.6,
    roughness: 0.3,
  });
  const tailMat = new THREE.MeshStandardMaterial({
    color: 0xff3b2f,
    emissive: 0xff2211,
    emissiveIntensity: 1.2,
    roughness: 0.4,
  });

  const addBox = (w, h, d, mat, x, y, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    group.add(m);
    return m;
  };

  addBox(2.0, 0.5, 3.5, bodyMat, 0, 1.02, 0.05);
  addBox(1.78, 0.32, 3.3, darkMat, 0, 0.72, 0.05);
  addBox(2.08, 0.22, 0.3, darkMat, 0, 0.86, 1.78);
  addBox(2.08, 0.22, 0.3, darkMat, 0, 0.86, -1.72);
  addBox(1.55, 0.62, 1.45, glassMat, 0, 1.56, -0.25);
  addBox(1.72, 0.12, 1.72, bodyMat, 0, 1.88, -0.25);
  if (!low) {
    addBox(0.1, 0.62, 0.1, darkMat, 0.78, 1.6, 0.5);
    addBox(0.1, 0.62, 0.1, darkMat, -0.78, 1.6, 0.5);
    addBox(0.1, 0.62, 0.1, darkMat, 0.78, 1.6, -1.0);
    addBox(0.1, 0.62, 0.1, darkMat, -0.78, 1.6, -1.0);
    addBox(2.3, 0.16, 0.2, darkMat, 0, 2.02, 0.72);
    for (let i = 0; i < 4; i++) addBox(0.26, 0.16, 0.2, lightMat, -0.72 + i * 0.48, 2.14, 0.72);
  }
  addBox(0.34, 0.2, 0.1, lightMat, 0.62, 1.18, 1.83);
  addBox(0.34, 0.2, 0.1, lightMat, -0.62, 1.18, 1.83);
  addBox(0.3, 0.14, 0.08, tailMat, 0.62, 1.12, -1.72);
  addBox(0.3, 0.14, 0.08, tailMat, -0.62, 1.12, -1.72);
  if (!low) {
    addBox(0.42, 0.42, 0.24, darkMat, 0.76, 1.55, 1.16);
    addBox(0.42, 0.42, 0.24, darkMat, -0.76, 1.55, 1.16);
  }
  addBox(0.9, 0.3, 0.9, darkMat, 0, 1.36, -1.5);
  addBox(0.5, 0.5, 0.3, hubMat, 0, 1.36, -1.98);
  addBox(1.25, 0.16, 0.26, darkMat, 0, 1.42, 0.38);
  group.add(
    makeSteeringWheel(detail, darkMat, hubMat, {
      radius: 0.16,
      x: 0.34,
      y: 1.44,
      z: 0.22,
      tilt: -0.38,
      stalks: true,
    }),
  );
  if (high) {
    const gaugeGeo = new THREE.CylinderGeometry(0.05, 0.05, 0.025, 14);
    gaugeGeo.rotateX(Math.PI / 2);
    for (const gx of [0.24, 0.42]) {
      const gauge = new THREE.Mesh(gaugeGeo, lightMat);
      gauge.position.set(gx, 1.47, 0.246);
      group.add(gauge);
    }
    addBox(0.22, 0.14, 0.05, hubMat, 0, 1.4, 0.246);
  }

  if (high) {
    for (const sx of [-1, 1]) {
      addBox(0.32, 0.12, 1.22, darkMat, sx * 1.12, 1.3, 1.28);
      addBox(0.32, 0.12, 1.22, darkMat, sx * 1.12, 1.3, -1.28);
      addBox(0.08, 0.4, 0.1, darkMat, sx * 1.14, 1.12, 1.86);
      addBox(0.08, 0.4, 0.1, darkMat, sx * 1.14, 1.12, -1.86);
      addBox(0.06, 0.05, 0.2, darkMat, sx * 0.86, 1.64, 0.68);
      addBox(0.16, 0.12, 0.08, bodyMat, sx * 0.97, 1.68, 0.76);
      addBox(0.05, 0.26, 1.0, darkMat, sx * 1.01, 1.04, 0.0);
      addBox(0.16, 0.16, 0.14, lightMat, sx * 1.02, 1.86, 0.72);
      addBox(0.5, 0.32, 0.06, darkMat, sx * 1.08, 0.5, -1.82);
      const bar = addBox(0.07, 0.07, 1.82, darkMat, sx * 0.78, 1.8, -0.12);
      bar.rotation.x = -0.24;
    }
    addBox(2.06, 0.09, 0.09, darkMat, 0, 0.7, 2.04);
    addBox(2.06, 0.09, 0.09, darkMat, 0, 0.96, 2.04);
    for (const sx of [-0.8, 0, 0.8]) addBox(0.09, 0.4, 0.09, darkMat, sx, 0.84, 2.04);
    addBox(1.1, 0.06, 0.8, hubMat, 0, 0.66, 1.0);
    addBox(0.07, 0.07, 0.6, darkMat, 0.45, 0.78, -2.05);
    addBox(0.025, 0.8, 0.025, darkMat, -0.84, 2.05, -1.25);
    addBox(0.16, 0.12, 0.2, hubMat, 0.45, 0.74, -1.92);
  }

  const tireSeg = low ? 10 : high ? 24 : 16;
  const hubSeg = low ? 7 : high ? 14 : 10;
  const treadCount = low ? 3 : high ? 10 : 6;
  const tireGeo = new THREE.CylinderGeometry(0.64, 0.64, 0.54, tireSeg);
  tireGeo.rotateZ(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(0.3, 0.3, 0.56, hubSeg);
  hubGeo.rotateZ(Math.PI / 2);
  const treadGeo = new THREE.BoxGeometry(0.6, 0.1, 0.32);
  const rimGeo = high ? new THREE.TorusGeometry(0.4, 0.035, 6, 20) : null;
  if (rimGeo) rimGeo.rotateY(Math.PI / 2);
  const positions = [
    [-1.08, 0.64, 1.28, true],
    [1.08, 0.64, 1.28, true],
    [-1.08, 0.64, -1.28, false],
    [1.08, 0.64, -1.28, false],
  ];
  for (const [x, y, z, front] of positions) {
    const steerGroup = new THREE.Group();
    steerGroup.position.set(x, y, z);
    const spin = new THREE.Group();
    spin.add(new THREE.Mesh(tireGeo, tireMat));
    spin.add(new THREE.Mesh(hubGeo, hubMat));
    for (let i = 0; i < treadCount; i++) {
      const t = new THREE.Mesh(treadGeo, tireMat);
      const ang = (i / treadCount) * TAU;
      t.position.set(0, Math.cos(ang) * 0.64, Math.sin(ang) * 0.64);
      t.rotation.x = ang;
      spin.add(t);
    }
    if (high) {
      for (const side of [-1, 1]) {
        const rim = new THREE.Mesh(rimGeo, hubMat);
        rim.position.x = side * 0.272;
        spin.add(rim);
      }
    }
    steerGroup.add(spin);
    group.add(steerGroup);
    wheels.push({ steer: steerGroup, spin, front, baseX: x, baseY: y, baseZ: z, suspY: 0 });
  }
}


function makeWagonBadgeTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 96;
  const g = canvas.getContext('2d');
  g.clearRect(0, 0, 256, 96);
  g.fillStyle = '#3b4042';
  g.font = '900 60px "Trebuchet MS", Arial, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('240', 128, 52);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildWagon(group, detail = 1) {
  const low = detail <= 0;
  const high = detail >= 2;
  const paintMat = new THREE.MeshStandardMaterial({ color: 0xd8d1b8, roughness: 0.55, metalness: 0.25 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x262b2d, roughness: 0.8, metalness: 0.2 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xc3c8cc, roughness: 0.3, metalness: 0.85 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x1b3038, roughness: 0.18, metalness: 0.7 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x16181a, roughness: 0.95 });
  const hubMat = new THREE.MeshStandardMaterial({ color: 0xc3c8cc, roughness: 0.35, metalness: 0.8 });
  const lightMat = new THREE.MeshStandardMaterial({
    color: 0xfff2b0,
    emissive: 0xffe27a,
    emissiveIntensity: 1.5,
    roughness: 0.3,
  });
  const indicatorMat = new THREE.MeshStandardMaterial({
    color: 0xffa63a,
    emissive: 0xff8a1e,
    emissiveIntensity: 1.1,
    roughness: 0.4,
  });
  const tailMat = new THREE.MeshStandardMaterial({
    color: 0xd23a2c,
    emissive: 0xff2211,
    emissiveIntensity: 1.0,
    roughness: 0.4,
  });
  const plateMat = new THREE.MeshStandardMaterial({ color: 0xe8e6da, roughness: 0.7 });

  const addBox = (w, h, d, mat, x, y, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    group.add(m);
    return m;
  };

  addBox(1.78, 0.3, 4.3, trimMat, 0, 0.68, 0);
  addBox(1.92, 0.56, 4.5, paintMat, 0, 1.04, 0);
  addBox(1.86, 0.16, 1.2, paintMat, 0, 1.36, 1.62);
  addBox(1.72, 0.6, 3.0, glassMat, 0, 1.64, -0.45);
  addBox(1.8, 0.14, 3.12, paintMat, 0, 1.99, -0.45);
  addBox(1.86, 0.6, 0.3, paintMat, 0, 1.64, -2.1);
  addBox(1.46, 0.4, 0.06, glassMat, 0, 1.7, -2.26);

  for (const sx of [-1, 1]) {
    addBox(0.07, 0.6, 0.1, trimMat, sx * 0.855, 1.64, 1.0);
    if (!low) {
      for (const pz of [-0.3, -1.9]) {
        addBox(0.07, 0.6, 0.1, trimMat, sx * 0.855, 1.64, pz);
      }
      addBox(0.05, 0.07, 4.2, chromeMat, sx * 0.965, 1.0, 0);
      addBox(0.16, 0.05, 0.07, chromeMat, sx * 0.975, 1.3, 0.25);
      addBox(0.16, 0.05, 0.07, chromeMat, sx * 0.975, 1.3, -0.85);
      addBox(0.06, 0.12, 0.06, trimMat, sx * 0.98, 1.46, 0.98);
      addBox(0.18, 0.12, 0.1, trimMat, sx * 1.03, 1.5, 0.95);
      addBox(0.34, 0.34, 0.05, trimMat, sx * 0.98, 0.42, 0.95);
      addBox(0.34, 0.34, 0.05, trimMat, sx * 0.98, 0.42, -2.0);
    }
    for (const wz of [1.48, -1.48]) {
      addBox(0.18, 0.26, 0.95, trimMat, sx * 0.98, 1.16, wz);
    }
    addBox(0.1, 0.18, 3.0, trimMat, sx * 0.94, 0.78, 0);
  }

  if (!low) {
    for (const sx of [-1, 1]) {
      addBox(0.07, 0.08, 2.7, chromeMat, sx * 0.66, 2.08, -0.5);
    }
    for (const rz of [-1.7, -0.6, 0.5]) {
      addBox(1.45, 0.06, 0.1, chromeMat, 0, 2.12, rz);
    }
  }

  addBox(1.5, 0.36, 0.14, trimMat, 0, 1.13, 2.27);
  if (!low) {
    for (const gy of [1.02, 1.12, 1.22]) {
      addBox(1.4, 0.045, 0.05, chromeMat, 0, gy, 2.35);
    }
  }
  for (const hx of [-0.63, -0.3, 0.3, 0.63]) {
    addBox(0.3, 0.22, 0.07, lightMat, hx, 1.22, 2.34);
  }
  for (const ix of [-0.85, 0.85]) {
    addBox(0.16, 0.12, 0.07, indicatorMat, ix, 1.0, 2.34);
  }
  addBox(2.02, 0.2, 0.24, chromeMat, 0, 0.84, 2.34);
  addBox(0.44, 0.13, 0.03, plateMat, 0, 0.84, 2.47);

  for (const tx of [-0.75, 0.75]) {
    addBox(0.22, 0.5, 0.08, tailMat, tx, 1.14, -2.27);
  }
  addBox(2.02, 0.2, 0.24, chromeMat, 0, 0.84, -2.34);
  addBox(0.44, 0.13, 0.03, plateMat, 0, 0.84, -2.47);
  addBox(1.45, 0.18, 0.24, trimMat, 0, 1.42, 0.72);
  group.add(
    makeSteeringWheel(detail, trimMat, chromeMat, {
      radius: 0.17,
      x: 0.42,
      y: 1.44,
      z: 0.52,
      tilt: -0.36,
      stalks: true,
    }),
  );
  if (high) {
    const gaugeGeo = new THREE.CylinderGeometry(0.05, 0.05, 0.025, 14);
    gaugeGeo.rotateX(Math.PI / 2);
    for (const gx of [0.3, 0.54]) {
      const gauge = new THREE.Mesh(gaugeGeo, lightMat);
      gauge.position.set(gx, 1.47, 0.592);
      group.add(gauge);
    }
    addBox(0.3, 0.14, 0.04, chromeMat, 0, 1.4, 0.592);
    addBox(0.24, 0.09, 0.045, trimMat, 0, 1.4, 0.588);
    for (const sx of [-1, 1]) addBox(0.1, 0.06, 0.04, trimMat, sx * 0.62, 1.4, 0.592);
  }

  if (!low) {
    const badge = new THREE.Mesh(
      new THREE.PlaneGeometry(0.55, 0.2),
      new THREE.MeshBasicMaterial({ map: makeWagonBadgeTexture(), transparent: true, depthWrite: false }),
    );
    badge.position.set(0, 1.14, -2.29);
    badge.rotation.y = Math.PI;
    group.add(badge);
  }

  if (high) {
    for (const sx of [-1, 1]) {
      addBox(0.06, 0.06, 3.1, chromeMat, sx * 0.68, 2.26, -0.45);
      for (const rz of [-1.85, -0.45, 0.95]) {
        addBox(0.05, 0.16, 0.05, chromeMat, sx * 0.68, 2.17, rz);
      }
      addBox(0.16, 0.05, 0.05, chromeMat, sx * 0.99, 1.44, 1.0);
      addBox(0.1, 0.13, 0.2, trimMat, sx * 1.1, 1.46, 1.0);
      addBox(0.04, 0.04, 2.95, chromeMat, sx * 0.86, 1.92, -0.45);
      for (const hz of [0.35, -0.85]) {
        addBox(0.05, 0.05, 0.24, chromeMat, sx * 0.975, 1.3, hz);
      }
      addBox(0.16, 0.1, 0.07, lightMat, sx * 0.72, 0.96, 2.36);
      addBox(0.36, 0.36, 0.05, trimMat, sx * 0.98, 0.5, -1.98);
      addBox(0.03, 0.07, 1.6, chromeMat, sx * 0.97, 0.9, -0.3);
    }
    for (const rz of [-1.85, -0.45, 0.95]) {
      addBox(1.3, 0.06, 0.06, chromeMat, 0, 2.26, rz);
    }
    addBox(0.95, 0.26, 1.75, trimMat, 0, 2.4, -0.5);
    addBox(0.99, 0.05, 0.08, chromeMat, 0, 2.55, -1.15);
    addBox(0.99, 0.05, 0.08, chromeMat, 0, 2.55, 0.15);
    addBox(0.08, 0.08, 0.55, chromeMat, 0.55, 0.6, -2.32);
    addBox(0.12, 0.14, 0.3, trimMat, 0, 0.66, -2.44);
    addBox(0.02, 0.75, 0.02, trimMat, -0.72, 2.32, -1.85);
    addBox(0.46, 0.03, 0.04, trimMat, 0.05, 1.44, -2.29);
  }

  const tireSeg = low ? 12 : high ? 28 : 18;
  const hubSeg = low ? 8 : high ? 16 : 12;
  const treadCount = low ? 4 : high ? 10 : 7;
  const tireGeo = new THREE.CylinderGeometry(0.7, 0.7, 0.55, tireSeg);
  tireGeo.rotateZ(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.57, hubSeg);
  hubGeo.rotateZ(Math.PI / 2);
  const treadGeo = new THREE.BoxGeometry(0.58, 0.1, 0.34);
  const rimGeo = high ? new THREE.TorusGeometry(0.44, 0.035, 6, 20) : null;
  if (rimGeo) rimGeo.rotateY(Math.PI / 2);
  const positions = [
    [-1.03, 0.7, 1.48, true],
    [1.03, 0.7, 1.48, true],
    [-1.03, 0.7, -1.48, false],
    [1.03, 0.7, -1.48, false],
  ];
  for (const [x, y, z, front] of positions) {
    const steerGroup = new THREE.Group();
    steerGroup.position.set(x, y, z);
    const spin = new THREE.Group();
    spin.add(new THREE.Mesh(tireGeo, tireMat));
    spin.add(new THREE.Mesh(hubGeo, hubMat));
    for (let i = 0; i < treadCount; i++) {
      const t = new THREE.Mesh(treadGeo, tireMat);
      const ang = (i / treadCount) * TAU;
      t.position.set(0, Math.cos(ang) * 0.7, Math.sin(ang) * 0.7);
      t.rotation.x = ang;
      spin.add(t);
    }
    if (high) {
      for (const side of [-1, 1]) {
        const rim = new THREE.Mesh(rimGeo, hubMat);
        rim.position.x = side * 0.277;
        spin.add(rim);
      }
    }
    steerGroup.add(spin);
    group.add(steerGroup);
    wheels.push({ steer: steerGroup, spin, front, baseX: x, baseY: y, baseZ: z, suspY: 0 });
  }
}

function buildPickup(group, detail = 1) {
  const low = detail <= 0;
  const high = detail >= 2;
  const paintMat = new THREE.MeshStandardMaterial({ color: 0x2f6f8a, roughness: 0.5, metalness: 0.3 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x23282a, roughness: 0.82, metalness: 0.2 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xc3c8cc, roughness: 0.32, metalness: 0.82 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x1b3038, roughness: 0.18, metalness: 0.7 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x16181a, roughness: 0.95 });
  const hubMat = new THREE.MeshStandardMaterial({ color: 0xc3c8cc, roughness: 0.36, metalness: 0.78 });
  const lightMat = new THREE.MeshStandardMaterial({
    color: 0xfff2b0,
    emissive: 0xffe27a,
    emissiveIntensity: 1.55,
    roughness: 0.3,
  });
  const indicatorMat = new THREE.MeshStandardMaterial({
    color: 0xffa63a,
    emissive: 0xff8a1e,
    emissiveIntensity: 1.05,
    roughness: 0.4,
  });
  const tailMat = new THREE.MeshStandardMaterial({
    color: 0xd23a2c,
    emissive: 0xff2211,
    emissiveIntensity: 1.0,
    roughness: 0.4,
  });
  const plateMat = new THREE.MeshStandardMaterial({ color: 0xe8e6da, roughness: 0.7 });

  const addBox = (w, h, d, mat, x, y, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    group.add(m);
    return m;
  };

  addBox(1.86, 0.3, 4.3, trimMat, 0, 0.68, 0);
  addBox(1.98, 0.56, 4.4, paintMat, 0, 1.04, 0);
  addBox(1.86, 0.16, 1.3, paintMat, 0, 1.4, 1.5);
  addBox(1.84, 0.12, 1.7, paintMat, 0, 1.34, 0.16);
  addBox(1.82, 0.62, 1.66, glassMat, 0, 1.68, 0.16);
  addBox(1.86, 0.14, 1.78, paintMat, 0, 2.05, 0.16);
  addBox(1.82, 0.62, 0.12, paintMat, 0, 1.7, -0.72);
  addBox(1.64, 0.04, 1.56, trimMat, 0, 1.965, 0.16);
  addBox(1.62, 0.09, 0.1, trimMat, 0, 1.95, 0.94);
  for (const sx of [-1, 1]) {
    addBox(0.08, 0.62, 0.1, trimMat, sx * 0.86, 1.69, 0.9);
    addBox(0.08, 0.64, 0.14, trimMat, sx * 0.86, 1.69, -0.54);
    addBox(0.06, 0.26, 1.34, paintMat, sx * 0.86, 1.48, 0.18);
    addBox(0.06, 0.05, 1.4, trimMat, sx * 0.86, 1.965, 0.18);
    addBox(0.05, 0.06, 0.26, trimMat, sx * 0.82, 1.58, 0.3);
    if (!low) addBox(0.04, 0.05, 0.18, chromeMat, sx * 0.82, 1.56, 0.66);
  }
  addBox(1.8, 0.08, 1.86, trimMat, 0, 1.34, -1.5);
  addBox(0.1, 0.4, 1.9, paintMat, 0.9, 1.55, -1.5);
  addBox(0.1, 0.4, 1.9, paintMat, -0.9, 1.55, -1.5);
  addBox(1.8, 0.4, 0.1, paintMat, 0, 1.55, -0.62);
  addBox(1.8, 0.44, 0.1, paintMat, 0, 1.55, -2.38);
  addBox(0.52, 0.05, 0.04, chromeMat, 0, 1.65, -2.45);
  addBox(0.86, 0.34, 0.12, trimMat, 0, 1.1, 2.24);
  addBox(2.06, 0.22, 0.26, chromeMat, 0, 0.82, 2.3);
  addBox(2.04, 0.2, 0.24, chromeMat, 0, 0.84, -2.36);
  addBox(0.44, 0.13, 0.03, plateMat, 0, 0.84, 2.45);
  addBox(0.44, 0.13, 0.03, plateMat, 0, 0.84, -2.49);

  for (const hx of [-0.6, 0.6]) {
    addBox(0.34, 0.22, 0.08, lightMat, hx, 1.2, 2.25);
  }
  for (const ix of [-0.88, 0.88]) {
    addBox(0.16, 0.12, 0.07, indicatorMat, ix, 1.0, 2.25);
  }
  for (const tx of [-0.78, 0.78]) {
    addBox(0.2, 0.42, 0.06, tailMat, tx, 1.2, -2.44);
  }

  for (const sx of [-1, 1]) {
    for (const wz of [1.55, -1.55]) {
      addBox(0.16, 0.28, 1.16, trimMat, sx * 1.02, 1.12, wz);
    }
    addBox(0.16, 0.1, 2.0, chromeMat, sx * 1.02, 0.74, 0.0);
    addBox(0.07, 0.06, 0.2, chromeMat, sx * 0.995, 1.48, 0.42);
    addBox(0.06, 0.12, 0.06, trimMat, sx * 0.98, 1.74, 0.92);
    addBox(0.18, 0.12, 0.1, trimMat, sx * 1.1, 1.76, 0.92);
  }

  if (!low) {
    addBox(2.06, 0.09, 0.09, trimMat, 0, 0.7, 2.45);
    addBox(2.06, 0.09, 0.09, trimMat, 0, 1.0, 2.45);
    for (const bx of [-0.8, 0.8]) {
      addBox(0.09, 0.4, 0.09, trimMat, bx, 0.85, 2.45);
    }
    for (const sx of [-1, 1]) {
      addBox(0.05, 0.07, 4.2, chromeMat, sx * 0.995, 1.0, 0);
      addBox(0.18, 0.05, 0.07, chromeMat, sx * 0.99, 1.3, 0.25);
      addBox(0.18, 0.05, 0.07, chromeMat, sx * 0.99, 1.3, -0.65);
    }
    for (const gy of [1.04, 1.14, 1.24]) {
      addBox(0.78, 0.045, 0.05, chromeMat, 0, gy, 2.31);
    }
  }

  addBox(1.5, 0.18, 0.24, trimMat, 0, 1.46, 0.72);
  group.add(
    makeSteeringWheel(detail, trimMat, chromeMat, {
      radius: 0.17,
      x: 0.42,
      y: 1.48,
      z: 0.52,
      tilt: -0.36,
      stalks: true,
    }),
  );

  if (high) {
    const gaugeGeo = new THREE.CylinderGeometry(0.05, 0.05, 0.025, 14);
    gaugeGeo.rotateX(Math.PI / 2);
    for (const gx of [0.3, 0.54]) {
      const gauge = new THREE.Mesh(gaugeGeo, lightMat);
      gauge.position.set(gx, 1.53, 0.592);
      group.add(gauge);
    }
    addBox(0.3, 0.14, 0.04, chromeMat, 0, 1.46, 0.592);
    addBox(0.24, 0.09, 0.045, trimMat, 0, 1.46, 0.588);

    for (const sx of [-1, 1]) {
      addBox(0.08, 0.8, 0.08, trimMat, sx * 0.8, 1.75, -1.0);
      addBox(0.05, 0.18, 2.1, chromeMat, sx * 0.68, 2.18, 0.16);
      for (const rz of [-0.58, 0.16, 0.9]) {
        addBox(0.05, 0.08, 0.05, chromeMat, sx * 0.68, 2.09, rz);
      }
      addBox(0.06, 0.06, 1.85, chromeMat, sx * 0.92, 1.77, -1.5);
      addBox(0.06, 0.42, 0.06, chromeMat, sx * 0.92, 1.42, -2.45);
    }
    addBox(1.68, 0.08, 0.08, trimMat, 0, 2.2, -1.0);
    addBox(1.4, 0.06, 1.6, trimMat, 0, 2.18, 0.16);
    for (const rz of [-0.58, 0.16, 0.9]) {
      addBox(1.4, 0.05, 0.06, trimMat, 0, 2.2, rz);
    }
    for (const lx of [-0.5, 0, 0.5]) {
      addBox(0.06, 0.12, 0.06, trimMat, lx, 2.2, 0.94);
      addBox(0.18, 0.12, 0.12, lightMat, lx, 2.3, 0.94);
    }
    for (const sx of [-1, 1]) {
      addBox(0.32, 0.4, 0.05, trimMat, sx * 1.0, 0.42, -2.05);
      addBox(0.04, 0.04, 2.95, chromeMat, sx * 0.86, 1.92, -0.45);
      addBox(0.16, 0.05, 0.05, chromeMat, sx * 0.99, 1.44, 1.0);
      addBox(0.1, 0.13, 0.2, trimMat, sx * 1.1, 1.46, 1.0);
      addBox(0.16, 0.1, 0.07, lightMat, sx * 0.72, 0.96, 2.36);
    }
  }

  const tireSeg = low ? 12 : high ? 28 : 18;
  const hubSeg = low ? 8 : high ? 16 : 12;
  const treadCount = low ? 4 : high ? 10 : 7;
  const tireGeo = new THREE.CylinderGeometry(0.72, 0.72, 0.56, tireSeg);
  tireGeo.rotateZ(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.58, hubSeg);
  hubGeo.rotateZ(Math.PI / 2);
  const treadGeo = new THREE.BoxGeometry(0.59, 0.1, 0.34);
  const rimGeo = high ? new THREE.TorusGeometry(0.45, 0.035, 6, 20) : null;
  if (rimGeo) rimGeo.rotateY(Math.PI / 2);
  const positions = [
    [-1.04, 0.72, 1.55, true],
    [1.04, 0.72, 1.55, true],
    [-1.04, 0.72, -1.55, false],
    [1.04, 0.72, -1.55, false],
  ];
  for (const [x, y, z, front] of positions) {
    const steerGroup = new THREE.Group();
    steerGroup.position.set(x, y, z);
    const spin = new THREE.Group();
    spin.add(new THREE.Mesh(tireGeo, tireMat));
    spin.add(new THREE.Mesh(hubGeo, hubMat));
    for (let i = 0; i < treadCount; i++) {
      const t = new THREE.Mesh(treadGeo, tireMat);
      const ang = (i / treadCount) * TAU;
      t.position.set(0, Math.cos(ang) * 0.72, Math.sin(ang) * 0.72);
      t.rotation.x = ang;
      spin.add(t);
    }
    if (high) {
      for (const side of [-1, 1]) {
        const rim = new THREE.Mesh(rimGeo, hubMat);
        rim.position.x = side * 0.282;
        spin.add(rim);
      }
    }
    steerGroup.add(spin);
    group.add(steerGroup);
    wheels.push({ steer: steerGroup, spin, front, baseX: x, baseY: y, baseZ: z, suspY: 0 });
  }
}

const VEHICLES = {
  buggy: {
    id: 'buggy',
    name: 'BUGGY',
    tag: 'Hafif ve çevik',
    price: 0,
    stats: {
      maxSpeed: 40,
      handMax: 16,
      accel: 14.5,
      gripBase: 7.5,
      gripDrift: 1.6,
      handGrip: 1.9,
      turn: 2.9,
      driftMin: 24,
      driftMax: 37,
      cargoPenalty: 0.12,
      radius: 1.7,
      wheelRadius: 0.64,
    },
    shadow: { w: 5.4, d: 7.4 },
    cockpit: { x: 0.34, y: 1.69, z: -0.18 },
    hood: { x: 0, y: 1.58, z: 1.12 },
    build: buildBuggy,
  },
  wagon240: {
    id: 'wagon240',
    name: '240 WAGON',
    tag: 'Ağır ve stabil',
    price: 300,
    stats: {
      maxSpeed: 35,
      handMax: 15,
      accel: 12.2,
      gripBase: 8.4,
      gripDrift: 2.2,
      handGrip: 2.2,
      turn: 2.5,
      driftMin: 26,
      driftMax: 38,
      cargoPenalty: 0.05,
      radius: 1.85,
      wheelRadius: 0.7,
    },
    shadow: { w: 5.9, d: 8.4 },
    cockpit: { x: 0.42, y: 1.7, z: -0.15 },
    hood: { x: 0, y: 1.6, z: 1.18 },
    build: buildWagon,
  },
  pickup: {
    id: 'pickup',
    name: 'KAMYONET',
    tag: 'Ağır yük · sağlam',
    price: 700,
    stats: {
      maxSpeed: 34,
      handMax: 14,
      accel: 11.6,
      gripBase: 8.9,
      gripDrift: 2.0,
      handGrip: 2.1,
      turn: 2.3,
      driftMin: 25,
      driftMax: 36,
      cargoPenalty: 0.02,
      radius: 1.9,
      wheelRadius: 0.72,
    },
    shadow: { w: 6.0, d: 8.6 },
    cockpit: { x: 0.42, y: 1.74, z: -0.05 },
    hood: { x: 0, y: 1.62, z: 1.35 },
    crate: { x: 0, y: 2.15, z: -1.5 },
    build: buildPickup,
  },
};

const VEHICLE_KEY = 'offroad-expedition-vehicle';
const COIN_KEY = 'offroad-expedition-coins';
const OWNED_KEY = 'offroad-expedition-owned';
const UPGRADE_KEY = 'offroad-expedition-upgrades';
const UPGRADE_MAX_LEVEL = 3;
const UPGRADE_DEFS = {
  engine: { name: 'MOTOR', tag: 'Hız ve ivmelenme', costs: [100, 200, 350] },
  grip: { name: 'YOL TUTUŞU', tag: 'Viraj ve çamur tutuşu', costs: [100, 200, 350] },
  brakes: { name: 'FREN', tag: 'Daha kısa fren mesafesi', costs: [100, 200, 350] },
};
let coinBalance = 0;
let selectedVehicleId = 'buggy';
const ownedVehicles = new Set(['buggy']);
const upgradeLevels = {};
for (const id of Object.keys(VEHICLES)) upgradeLevels[id] = { engine: 0, grip: 0, brakes: 0 };
try {
  const storedCoins = parseInt(localStorage.getItem(COIN_KEY) || '0', 10);
  if (Number.isFinite(storedCoins) && storedCoins > 0) coinBalance = storedCoins;
} catch (err) {
  void err;
}
let ownedRaw = null;
try {
  ownedRaw = localStorage.getItem(OWNED_KEY);
} catch (err) {
  void err;
}
if (ownedRaw !== null) {
  try {
    const storedOwned = JSON.parse(ownedRaw);
    if (Array.isArray(storedOwned)) {
      for (const id of storedOwned) if (VEHICLES[id]) ownedVehicles.add(id);
    }
  } catch (err) {
    void err;
  }
}
try {
  const savedVehicle = localStorage.getItem(VEHICLE_KEY);
  if (ownedRaw === null && savedVehicle && VEHICLES[savedVehicle]) ownedVehicles.add(savedVehicle);
  if (savedVehicle && VEHICLES[savedVehicle] && ownedVehicles.has(savedVehicle)) selectedVehicleId = savedVehicle;
} catch (err) {
  void err;
}
try {
  const raw = localStorage.getItem(UPGRADE_KEY);
  if (raw !== null) {
    const stored = JSON.parse(raw);
    for (const id of Object.keys(VEHICLES)) {
      const saved = stored && stored[id];
      if (!saved || typeof saved !== 'object') continue;
      for (const key of Object.keys(UPGRADE_DEFS)) {
        const lvl = Number(saved[key]);
        if (!Number.isFinite(lvl)) continue;
        upgradeLevels[id][key] = Math.min(UPGRADE_MAX_LEVEL, Math.max(0, Math.trunc(lvl)));
      }
    }
  }
} catch (err) {
  void err;
}

function getVehicleStats(vehicleId) {
  const spec = VEHICLES[vehicleId] || VEHICLES.buggy;
  const base = spec.stats;
  const levels = upgradeLevels[spec.id] || { engine: 0, grip: 0, brakes: 0 };
  const engine = levels.engine || 0;
  const grip = levels.grip || 0;
  const brakes = levels.brakes || 0;
  return {
    ...base,
    maxSpeed: base.maxSpeed * (1 + 0.03 * engine),
    handMax: base.handMax * (1 + 0.025 * engine),
    accel: base.accel * (1 + 0.07 * engine),
    gripBase: base.gripBase * (1 + 0.06 * grip),
    gripDrift: base.gripDrift * (1 + 0.05 * grip),
    handGrip: base.handGrip * (1 + 0.05 * grip),
    turn: base.turn * (1 + 0.025 * grip),
    mudGrip: 0.12 * grip,
    brake: 1 + 0.15 * brakes,
  };
}

const carGroup = new THREE.Group();
carGroup.rotation.order = 'YXZ';
scene.add(carGroup);
const initialVehicle = VEHICLES[selectedVehicleId];
const initialStats = getVehicleStats(selectedVehicleId);
let carDetail = initialQuality.detail;
initialVehicle.build(carGroup, carDetail);

function enableCarShadows() {
  carGroup.traverse((obj) => {
    if (!obj.isMesh) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    if (mats.some((m) => !m || m.transparent)) return;
    obj.castShadow = true;
    obj.receiveShadow = true;
  });
}

enableCarShadows();

const car = {
  pos: new THREE.Vector3(),
  heading: 0,
  vel: new THREE.Vector2(),
  speed: 0,
  slip: 0,
  drift: 0,
  totalSpeed: 0,
  lateral: 0,
  steer: 0,
  wheelSpin: 0,
  pitch: 0,
  roll: 0,
  bounce: 0,
  bounceVel: 0,
  bumpCooldown: 0,
  vy: 0,
  airborne: false,
  suspY: 0,
  suspVy: 0,
  mud: 0,
  sink: 0,
  climbSlope: 0,
  crestCooldown: 0,
  spec: initialVehicle,
  stats: initialStats,
  radius: initialStats.radius,
  wheelRadius: initialStats.wheelRadius,
};

const carShadow = new THREE.Mesh(
  new THREE.PlaneGeometry(5.4, 7.4),
  new THREE.MeshBasicMaterial({
    map: radialTexture([
      [0, 'rgba(0,0,0,0.62)'],
      [0.55, 'rgba(0,0,0,0.34)'],
      [1, 'rgba(0,0,0,0)'],
    ]),
    transparent: true,
    depthWrite: false,
    opacity: 0.5,
  }),
);
carShadow.rotation.x = -Math.PI / 2;
carShadow.renderOrder = 1;
carShadow.scale.set(initialVehicle.shadow.w / 5.4, initialVehicle.shadow.d / 7.4, 1);
scene.add(carShadow);

function disposeCarGroup() {
  carGroup.traverse((obj) => {
    if (!obj.isMesh) return;
    obj.geometry.dispose();
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const m of mats) {
      if (m.map) m.map.dispose();
      m.dispose();
    }
  });
  while (carGroup.children.length) carGroup.remove(carGroup.children[0]);
}

function saveCoins() {
  try {
    localStorage.setItem(COIN_KEY, String(coinBalance));
  } catch (err) {
    void err;
  }
}

function saveOwnedVehicles() {
  try {
    localStorage.setItem(OWNED_KEY, JSON.stringify([...ownedVehicles]));
  } catch (err) {
    void err;
  }
}

function saveUpgradeLevels() {
  try {
    localStorage.setItem(UPGRADE_KEY, JSON.stringify(upgradeLevels));
  } catch (err) {
    void err;
  }
}

function updateCoinLabels() {
  const label = coinBalance.toLocaleString('tr-TR');
  for (const el of document.querySelectorAll('[data-coins]')) el.textContent = label;
}

function addCoins(amount, label = '', silent = false) {
  const delta = Math.trunc(amount);
  if (delta <= 0) return;
  coinBalance += delta;
  saveCoins();
  updateCoinLabels();
  if (!silent) toast(label ? `${label} +${delta} COIN` : `+${delta} COIN`, 1300);
}

function spendCoins(amount) {
  const cost = Math.trunc(amount);
  if (cost <= 0 || coinBalance < cost) return false;
  coinBalance -= cost;
  saveCoins();
  updateCoinLabels();
  return true;
}

const DEV_PICKUP_COINS = 750;
let menuCheatArrows = [];

function devGrantPickupCoins() {
  addCoins(DEV_PICKUP_COINS, 'Geliştirici');
  audio.init();
  audio.chime();
}

function refreshUpgradePanels() {
  const spec = car.spec;
  const levels = upgradeLevels[spec.id] || {};
  for (const el of document.querySelectorAll('[data-upgrade-vehicle]')) el.textContent = spec.name;
  const markup = Object.entries(UPGRADE_DEFS)
    .map(([id, def]) => {
      const level = levels[id] || 0;
      const maxed = level >= UPGRADE_MAX_LEVEL;
      const cost = maxed ? 0 : def.costs[level];
      return `<button class="upgrade-btn${maxed ? ' maxed' : ''}" data-upgrade="${id}" type="button"${maxed ? ' disabled' : ''}>
        <span class="upgrade-top"><span class="upgrade-name">${def.name}</span><span class="upgrade-level">SV. ${level}/${UPGRADE_MAX_LEVEL}</span></span>
        <span class="upgrade-desc">${def.tag}</span>
        <span class="upgrade-cost">${maxed ? 'MAKS SEVİYE' : `${cost} COIN`}</span>
      </button>`;
    })
    .join('');
  for (const panel of document.querySelectorAll('[data-upgrade-panel]')) panel.innerHTML = markup;
}

function buyUpgrade(id) {
  const def = UPGRADE_DEFS[id];
  const spec = car.spec;
  if (!def || !spec) return;
  const levels = upgradeLevels[spec.id];
  if (!levels) return;
  const level = levels[id] || 0;
  if (level >= UPGRADE_MAX_LEVEL) return;
  const cost = def.costs[level];
  if (!spendCoins(cost)) {
    toast(`${spec.name} ${def.name} için ${cost - coinBalance} coin daha gerekli`, 1900);
    audio.tone(220, 0.18, 'sawtooth', 0.06, 0.05);
    return;
  }
  levels[id] = level + 1;
  saveUpgradeLevels();
  car.stats = getVehicleStats(spec.id);
  refreshUpgradePanels();
  audio.chime();
  toast(`${spec.name} · ${def.name} SV. ${level + 1}!`, 1700);
}

function devResetCoins() {
  coinBalance = 0;
  saveCoins();
  updateCoinLabels();
  toast('Geliştirici: coinler sıfırlandı', 1700);
  audio.init();
  audio.chime();
}

function devResetUpgrades(notify = true) {
  for (const id of Object.keys(upgradeLevels)) {
    for (const key of Object.keys(UPGRADE_DEFS)) upgradeLevels[id][key] = 0;
  }
  saveUpgradeLevels();
  if (car.spec) car.stats = getVehicleStats(car.spec.id);
  refreshUpgradePanels();
  if (notify) {
    toast('Geliştirici: geliştirmeler sıfırlandı', 1700);
    audio.init();
    audio.chime();
  }
}

function devResetVehicles() {
  ownedVehicles.clear();
  ownedVehicles.add('buggy');
  devResetUpgrades(false);
  saveOwnedVehicles();
  if (selectedVehicleId !== 'buggy') {
    applyVehicle('buggy');
  } else {
    refreshVehicleButtons();
  }
  try {
    localStorage.setItem(VEHICLE_KEY, 'buggy');
  } catch (err) {
    void err;
  }
  toast('Geliştirici: araçlar ve geliştirmeler sıfırlandı', 1700);
  audio.init();
  audio.chime();
}

function handleMenuCheat(code) {
  if (state !== 'menu') {
    menuCheatArrows = [];
    return false;
  }
  if (code === 'ArrowLeft' || code === 'ArrowRight' || code === 'ArrowUp' || code === 'ArrowDown') {
    if (menuCheatArrows.length === 1 && menuCheatArrows[0] !== code) menuCheatArrows.push(code);
    else menuCheatArrows = [code];
    return false;
  }
  if (code === 'Enter') {
    const arrows = menuCheatArrows.join(' ');
    menuCheatArrows = [];
    if (arrows === 'ArrowUp ArrowDown') {
      devResetVehicles();
      return true;
    }
    if (arrows === 'ArrowRight ArrowLeft') {
      devGrantPickupCoins();
      return true;
    }
    if (arrows === 'ArrowLeft ArrowRight') {
      devResetCoins();
      return true;
    }
    return false;
  }
  menuCheatArrows = [];
  return false;
}

function refreshVehicleButtons() {
  for (const btn of document.querySelectorAll('[data-vehicle]')) {
    const spec = VEHICLES[btn.dataset.vehicle];
    if (!spec) continue;
    const owned = ownedVehicles.has(spec.id);
    btn.classList.toggle('locked', !owned);
    btn.classList.toggle('selected', owned && spec.id === selectedVehicleId);
    btn.dataset.price = spec.price ? String(spec.price) : '';
    btn.title = owned ? `${spec.name} seç` : `${spec.name} · galeriden satın al`;
  }
  refreshUpgradePanels();
  refreshDealerPanels();
}

function refreshDealerPanels() {
  const markup = Object.values(VEHICLES)
    .map((spec) => {
      const owned = ownedVehicles.has(spec.id);
      const status = owned ? (spec.price > 0 ? 'SATIN ALINDI' : 'BAŞLANGIÇ ARACI') : `${spec.price} COIN`;
      return `<button class="garage-card dealer-card${owned ? ' owned' : ''}" data-buy-vehicle="${spec.id}" type="button"${owned ? ' disabled' : ''}>
        <span class="garage-card-head">
          <span class="garage-name">${spec.name}</span>
          <span class="garage-nick">${spec.tag}</span>
        </span>
        <span class="dealer-card-foot">
          <span class="dealer-price">${status}</span>
          <span class="dealer-status">${owned ? 'GARAJDA' : 'SATIN AL'}</span>
        </span>
      </button>`;
    })
    .join('');
  for (const panel of document.querySelectorAll('[data-dealer-panel]')) panel.innerHTML = markup;
}

function buyVehicle(id) {
  const spec = VEHICLES[id];
  if (!spec || ownedVehicles.has(id)) return false;
  if (coinBalance < spec.price) {
    toast(`${spec.name} için ${spec.price - coinBalance} coin daha gerekli`, 1900);
    audio.tone(220, 0.18, 'sawtooth', 0.06, 0.05);
    return false;
  }
  spendCoins(spec.price);
  ownedVehicles.add(id);
  saveOwnedVehicles();
  updateCoinLabels();
  refreshVehicleButtons();
  audio.chime();
  toast(`${spec.name} satın alındı! Ana menüden veya garajdan seçebilirsin.`, 2100);
  return true;
}

function refreshQualityButtons() {
  for (const btn of document.querySelectorAll('[data-quality]')) {
    btn.classList.toggle('selected', btn.dataset.quality === qualityId);
  }
}

function applyQuality(id, announce = false) {
  const q = QUALITY_PRESETS[id];
  if (!q) return;
  qualityId = id;

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.maxPixelRatio));
  renderer.setSize(window.innerWidth, window.innerHeight);

  sunLight.castShadow = q.shadows;
  if (sunLight.shadow.mapSize.x !== q.shadowSize) {
    sunLight.shadow.mapSize.set(q.shadowSize, q.shadowSize);
    if (sunLight.shadow.map) {
      sunLight.shadow.map.dispose();
      sunLight.shadow.map = null;
    }
  }

  if (envTexture && scene.environment !== (q.env ? envTexture : null)) {
    scene.environment = q.env ? envTexture : null;
    scene.traverse((obj) => {
      if (!obj.isMesh) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) if (m && m.isMeshStandardMaterial) m.needsUpdate = true;
    });
  }

  if (terrainMat && terrainDetailTex) {
    const wantBump = q.bump > 0 ? terrainDetailTex : null;
    if (terrainMat.bumpMap !== wantBump) {
      terrainMat.bumpMap = wantBump;
      terrainMat.needsUpdate = true;
    }
    const wantMap = q.terrainMap ? terrainDetailTex : null;
    if (terrainMat.map !== wantMap) {
      terrainMat.map = wantMap;
      terrainMat.needsUpdate = true;
    }
    terrainMat.bumpScale = q.bump;
    terrainDetailTex.anisotropy = Math.min(q.anisotropy, renderer.capabilities.getMaxAnisotropy());
  }

  if (bushesMesh) bushesMesh.count = Math.max(0, Math.round(bushPlaced * q.bushes));
  for (const m of puddleMeshes) m.visible = q.puddles;
  if (clouds) clouds.visible = q.clouds;

  if (carDetail !== q.detail) {
    carDetail = q.detail;
    rebuildCarModel();
  }

  try {
    localStorage.setItem(QUALITY_KEY, id);
  } catch (err) {
    void err;
  }
  refreshQualityButtons();
  if (announce) toast(q.label, 1100);
}

const DEFAULT_CRATE_CARRY = { x: 0, y: 2.75, z: -0.55 };

function attachCrateToCar(spec = car.spec) {
  const carry = (spec && spec.crate) || DEFAULT_CRATE_CARRY;
  carGroup.add(crateGroup);
  crateGroup.position.set(carry.x, carry.y, carry.z);
  crateGroup.rotation.set(0, 0, 0);
}

function applyVehicle(id, announce = false) {
  const spec = VEHICLES[id];
  if (!spec) return;
  if (!ownedVehicles.has(id)) {
    toast(`${spec.name} haritadaki galeriden satın alınabilir`, 1700);
    audio.tone(220, 0.18, 'sawtooth', 0.06, 0.05);
    return;
  }
  if (spec === car.spec) {
    refreshVehicleButtons();
    return;
  }
  const carrying = crateGroup.parent === carGroup;
  if (carrying) carGroup.remove(crateGroup);
  disposeCarGroup();
  wheels.length = 0;
  spec.build(carGroup, carDetail);
  enableCarShadows();
  if (carrying) attachCrateToCar(spec);
  const stats = getVehicleStats(spec.id);
  car.spec = spec;
  car.stats = stats;
  car.radius = stats.radius;
  car.wheelRadius = stats.wheelRadius;
  carShadow.scale.set(spec.shadow.w / 5.4, spec.shadow.d / 7.4, 1);
  selectedVehicleId = spec.id;
  refreshVehicleButtons();
  try {
    localStorage.setItem(VEHICLE_KEY, spec.id);
  } catch (err) {
    void err;
  }
  if (announce) toast(`${spec.name} seçildi`, 1200);
}

function rebuildCarModel() {
  const carrying = crateGroup.parent === carGroup;
  if (carrying) carGroup.remove(crateGroup);
  disposeCarGroup();
  wheels.length = 0;
  car.spec.build(carGroup, carDetail);
  enableCarShadows();
  if (carrying) attachCrateToCar(car.spec);
}

const dustMax = 240;
const dustPos = new Float32Array(dustMax * 3);
const dustCol = new Float32Array(dustMax * 3);
const dustVel = [];
const dustLife = new Float32Array(dustMax);
const DUST_TAN = 0xd8c6a0;
const DUST_MUD = 0x553b24;
const dustTmpColor = new THREE.Color();
for (let i = 0; i < dustMax; i++) {
  dustPos[i * 3 + 1] = -999;
  dustVel.push({ x: 0, y: 0, z: 0 });
  dustTmpColor.setHex(DUST_TAN);
  dustCol[i * 3] = dustTmpColor.r;
  dustCol[i * 3 + 1] = dustTmpColor.g;
  dustCol[i * 3 + 2] = dustTmpColor.b;
}
const dustGeo = new THREE.BufferGeometry();
dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
dustGeo.setAttribute('color', new THREE.BufferAttribute(dustCol, 3));
const dustMat = new THREE.PointsMaterial({
  size: 1.2,
  vertexColors: true,
  transparent: true,
  opacity: 0.55,
  depthWrite: false,
  sizeAttenuation: true,
});
const dust = new THREE.Points(dustGeo, dustMat);
dust.frustumCulled = false;
scene.add(dust);
let dustCursor = 0;
let dustAcc = 0;

function emitDust(x, y, z, vx, vy, vz, color = DUST_TAN) {
  const i = dustCursor;
  dustCursor = (dustCursor + 1) % dustMax;
  dustPos[i * 3] = x;
  dustPos[i * 3 + 1] = y;
  dustPos[i * 3 + 2] = z;
  dustTmpColor.setHex(color);
  dustCol[i * 3] = dustTmpColor.r;
  dustCol[i * 3 + 1] = dustTmpColor.g;
  dustCol[i * 3 + 2] = dustTmpColor.b;
  const v = dustVel[i];
  v.x = vx;
  v.y = vy;
  v.z = vz;
  dustLife[i] = 0.5 + Math.random() * 0.6;
}

function updateDust(dt) {
  for (let i = 0; i < dustMax; i++) {
    if (dustLife[i] <= 0) continue;
    dustLife[i] -= dt;
    if (dustLife[i] <= 0) {
      dustPos[i * 3 + 1] = -999;
      continue;
    }
    const v = dustVel[i];
    dustPos[i * 3] += v.x * dt;
    dustPos[i * 3 + 1] += v.y * dt;
    dustPos[i * 3 + 2] += v.z * dt;
    v.y -= 2.6 * dt;
    v.x *= 1 - 1.2 * dt;
    v.z *= 1 - 1.2 * dt;
  }
  dustGeo.attributes.position.needsUpdate = true;
  dustGeo.attributes.color.needsUpdate = true;
}

const cpsGroup = new THREE.Group();
scene.add(cpsGroup);
const checkpoints = [];
let currentCP = 0;
let collectedCount = 0;
let lastRespawn = { x: 0, z: 0, heading: 0 };
let state = 'menu';
let garageLatch = false;
let dealerLatch = false;
let garageOpenedVehicle = 'buggy';
let mode = 'race';
let elapsed = 0;
let lastBoundaryMsg = -10;
let bestTime = null;

try {
  const stored = parseFloat(localStorage.getItem(BEST_KEY) || '');
  if (Number.isFinite(stored) && stored > 0) bestTime = stored;
} catch (e) {
  bestTime = null;
}

const ringGeo = new THREE.TorusGeometry(6, 0.42, 10, 40);
const innerRingGeo = new THREE.TorusGeometry(5.35, 0.09, 6, 40);
const beaconGeo = new THREE.CylinderGeometry(2.6, 5.2, 46, 16, 1, true);
const beaconCoreGeo = new THREE.CylinderGeometry(0.35, 0.9, 46, 8, 1, true);

function createCheckpoint(x, z, index) {
  const y = terrainHeight(x, z);
  const group = new THREE.Group();
  group.position.set(x, y, z);

  const mat = new THREE.MeshStandardMaterial({
    color: 0x1ad6c0,
    emissive: 0x0c8f80,
    emissiveIntensity: 1.4,
    roughness: 0.35,
    metalness: 0.55,
  });
  const ring = new THREE.Mesh(ringGeo, mat);
  ring.position.y = 6.4;

  const inner = new THREE.Mesh(
    innerRingGeo,
    new THREE.MeshBasicMaterial({
      color: 0xa6fff0,
      transparent: true,
      opacity: 0.7,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  inner.position.y = 6.4;

  const beacon = new THREE.Mesh(
    beaconGeo,
    new THREE.MeshBasicMaterial({
      color: 0x3ef0d8,
      transparent: true,
      opacity: 0.12,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    }),
  );
  beacon.position.y = 23;

  const beaconCore = new THREE.Mesh(
    beaconCoreGeo,
    new THREE.MeshBasicMaterial({
      color: 0x9dfff2,
      transparent: true,
      opacity: 0.35,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    }),
  );
  beaconCore.position.y = 23;

  group.add(ring, inner, beacon, beaconCore);
  cpsGroup.add(group);

  return {
    x,
    z,
    pos: new THREE.Vector3(x, y, z),
    group,
    ring,
    inner,
    beacon,
    beaconCore,
    collected: false,
    active: false,
    index,
  };
}

function setCheckpointActive(cp, active) {
  cp.active = active;
  cp.ring.material.color.setHex(active ? 0x1ad6c0 : 0x5f6f6b);
  cp.ring.material.emissive.setHex(active ? 0x0c8f80 : 0x0c1110);
  cp.ring.material.emissiveIntensity = active ? 1.4 : 0.25;
  cp.inner.visible = active;
  cp.beacon.visible = active;
  cp.beaconCore.visible = active;
}

function clearCourse() {
  for (const cp of checkpoints) {
    cpsGroup.remove(cp.group);
    cp.ring.material.dispose();
    cp.inner.material.dispose();
    cp.beacon.material.dispose();
    cp.beaconCore.material.dispose();
  }
  checkpoints.length = 0;
}

function generateCourse() {
  clearCourse();
  const chosen = [];
  for (let i = 0; i < CP_COUNT; i++) {
    let pick = null;
    for (let t = 0; t < 160; t++) {
      const a = i === 0 ? (Math.random() - 0.5) * 1.5 : Math.random() * TAU;
      const r = i === 0 ? 60 + Math.random() * 50 : 60 + Math.random() * 285;
      const x = Math.sin(a) * r;
      const z = Math.cos(a) * r;
      let ok = true;
      for (const p of chosen) {
        if (Math.hypot(p.x - x, p.z - z) < 66) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;
      for (const c of colliders) {
        if (Math.hypot(c.x - x, c.z - z) < c.r + 14) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;
      if (inStructurePad(x, z, 10)) continue;
      if (terrainSlope(x, z, 3) > 0.55) continue;
      if (terrainHeight(x, z) > 15) continue;
      pick = { x, z };
      break;
    }
    if (!pick) {
      const a = i * 2.4;
      const r = 80 + i * 14;
      pick = { x: Math.sin(a) * r, z: Math.cos(a) * r };
    }
    chosen.push(pick);
  }
  chosen.forEach((p, i) => checkpoints.push(createCheckpoint(p.x, p.z, i)));
  currentCP = 0;
  collectedCount = 0;
  setCheckpointActive(checkpoints[0], true);
  dom.cpCount.textContent = '0';
  dom.cpTotal.textContent = String(CP_COUNT);
}

function updateCheckpointVisuals(time) {
  for (const cp of checkpoints) {
    if (cp.collected || !cp.active) continue;
    cp.ring.rotation.z = time * 0.55;
    cp.inner.rotation.z = -time * 0.9;
    const pulse = 0.5 + 0.5 * Math.sin(time * 2.2);
    cp.beacon.material.opacity = 0.07 + pulse * 0.08;
    cp.beaconCore.material.opacity = 0.2 + pulse * 0.2;
    cp.group.position.y = cp.pos.y + Math.sin(time * 1.6) * 0.15;
    const s = 1 + Math.sin(time * 3.1) * 0.025;
    cp.inner.scale.set(s, s, s);
  }
}

const missionRingGeo = new THREE.RingGeometry(2.3, 4.4, 30);
const missionBeaconGeo = new THREE.CylinderGeometry(1.7, 3.2, 34, 14, 1, true);
const missionCoreGeo = new THREE.CylinderGeometry(0.24, 0.7, 34, 8, 1, true);
const missionBoxGeo = new THREE.BoxGeometry(1.45, 1.45, 1.45);
const missionDiamondGeo = new THREE.OctahedronGeometry(1.15, 0);

const markerColors = { pickup: 0xffb24a, drop: 0x2ee6cf, scout: 0xb48cff };

const free = {
  active: false,
  completed: 0,
  type: 'delivery',
  phase: 'pickup',
  carrying: false,
  pickup: null,
  drop: null,
  nextTimer: 0,
};

const crateGroup = new THREE.Group();
{
  const wood = new THREE.MeshStandardMaterial({ color: 0xb07a3f, roughness: 0.85 });
  const strap = new THREE.MeshStandardMaterial({ color: 0x4a3521, roughness: 0.9 });
  crateGroup.add(new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.5, 1.5), wood));
  const bands = [
    [1.58, 0.24, 1.58, 0, 0.42, 0],
    [1.58, 0.24, 1.58, 0, -0.42, 0],
    [0.24, 1.58, 1.58, 0.42, 0, 0],
    [0.24, 1.58, 1.58, -0.42, 0, 0],
  ];
  for (const [w, h, d, x, y, z] of bands) {
    const band = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), strap);
    band.position.set(x, y, z);
    crateGroup.add(band);
  }
  crateGroup.visible = false;
  scene.add(crateGroup);
}

function colorWithAlpha(hex, alpha) {
  const r = (hex >> 16) & 255;
  const g = (hex >> 8) & 255;
  const b = hex & 255;
  return `rgba(${r},${g},${b},${alpha})`;
}

function createMissionMarker(x, z, kind) {
  const y = terrainHeight(x, z);
  const color = markerColors[kind] || markerColors.pickup;
  const group = new THREE.Group();
  group.position.set(x, y, z);

  const ring = new THREE.Mesh(
    missionRingGeo,
    new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.22;

  const beacon = new THREE.Mesh(
    missionBeaconGeo,
    new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.12,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    }),
  );
  beacon.position.y = 17;

  const core = new THREE.Mesh(
    missionCoreGeo,
    new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.32,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    }),
  );
  core.position.y = 17;

  const icon = new THREE.Mesh(
    kind === 'scout' ? missionDiamondGeo : missionBoxGeo,
    new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: 0.9,
      roughness: 0.4,
      metalness: 0.3,
    }),
  );
  icon.position.y = 5.4;

  group.add(ring, beacon, core, icon);
  scene.add(group);
  return { x, z, kind, color, group, ring, beacon, core, icon };
}

function removeMissionMarker(marker) {
  if (!marker) return;
  scene.remove(marker.group);
  marker.ring.material.dispose();
  marker.beacon.material.dispose();
  marker.core.material.dispose();
  marker.icon.material.dispose();
}

function animateMissionMarker(marker, t) {
  if (!marker || !marker.group.visible) return;
  marker.icon.rotation.y = t * 1.1;
  marker.icon.position.y = 5.4 + Math.sin(t * 2.2 + marker.x * 0.1) * 0.35;
  const pulse = 0.5 + 0.5 * Math.sin(t * 2.6);
  marker.beacon.material.opacity = 0.08 + pulse * 0.08;
  marker.core.material.opacity = 0.22 + pulse * 0.2;
  marker.ring.scale.setScalar(1 + Math.sin(t * 3.1) * 0.05);
  marker.group.position.y = terrainHeight(marker.x, marker.z) + Math.sin(t * 1.7) * 0.1;
}

function findMissionSpot(cx, cz, minDist, maxDist, avoid = [], minAvoid = 0) {
  for (let t = 0; t < 240; t++) {
    const a = Math.random() * TAU;
    const r = minDist + Math.random() * (maxDist - minDist);
    const x = cx + Math.cos(a) * r;
    const z = cz + Math.sin(a) * r;
    if (Math.hypot(x, z) > 330) continue;
    if (terrainSlope(x, z, 3) > 0.55) continue;
    if (terrainHeight(x, z) > 15) continue;
    let ok = true;
    for (const c of colliders) {
      if (Math.hypot(c.x - x, c.z - z) < c.r + 11) {
        ok = false;
        break;
      }
    }
    if (!ok) continue;
    for (const p of avoid) {
      if (Math.hypot(p.x - x, p.z - z) < minAvoid) {
        ok = false;
        break;
      }
    }
    if (!ok) continue;
    return { x, z };
  }
  const a = Math.random() * TAU;
  return {
    x: clamp(cx + Math.cos(a) * minDist, -320, 320),
    z: clamp(cz + Math.sin(a) * minDist, -320, 320),
  };
}

function startNextMission(first = false) {
  removeMissionMarker(free.pickup);
  removeMissionMarker(free.drop);
  free.pickup = null;
  free.drop = null;
  free.nextTimer = 0;
  free.carrying = false;
  if (crateGroup.parent) crateGroup.parent.remove(crateGroup);
  crateGroup.visible = false;

  const delivery = first || Math.random() < 0.62;
  if (delivery) {
    const p = findMissionSpot(car.pos.x, car.pos.z, 45, 120);
    const d = findMissionSpot(p.x, p.z, 60, 160, [p], 55);
    free.type = 'delivery';
    free.phase = 'pickup';
    free.pickup = createMissionMarker(p.x, p.z, 'pickup');
    free.drop = createMissionMarker(d.x, d.z, 'drop');
    free.drop.group.visible = false;
    scene.add(crateGroup);
    crateGroup.position.set(p.x, terrainHeight(p.x, p.z) + 0.85, p.z);
    crateGroup.rotation.set(0, Math.random() * TAU, 0);
    crateGroup.visible = true;
    dom.cpFree.textContent = 'KUTU AL';
    toast('Kutu taşıma görevi: kutuyu al ve işaretli yere götür.', 2400);
  } else {
    const p = findMissionSpot(car.pos.x, car.pos.z, 50, 150);
    free.type = 'scout';
    free.phase = 'scout';
    free.pickup = createMissionMarker(p.x, p.z, 'scout');
    dom.cpFree.textContent = 'KEŞFET';
    toast('Keşif görevi: işaretli noktaya ulaş.', 2200);
  }
}

function pickUpCrate() {
  free.carrying = true;
  free.phase = 'drop';
  removeMissionMarker(free.pickup);
  free.pickup = null;
  if (free.drop) free.drop.group.visible = true;
  attachCrateToCar();
  crateGroup.visible = true;
  dom.cpFree.textContent = 'TESLİM ET';
  audio.chime();
  shake = Math.max(shake, 0.16);
  toast('Kutu alındı! Teslim noktasına götür.', 1800);
}

function completeMission() {
  free.completed++;
  free.carrying = false;
  if (crateGroup.parent) crateGroup.parent.remove(crateGroup);
  crateGroup.visible = false;
  removeMissionMarker(free.pickup);
  removeMissionMarker(free.drop);
  free.pickup = null;
  free.drop = null;
  dom.timer.textContent = String(free.completed);
  dom.cpFree.textContent = 'TAMAM';
  addCoins(MISSION_REWARD, '', true);
  audio.chime();
  audio.tone(1568, 0.3, 'triangle', 0.1, 0.1);
  toast(`Görev tamamlandı! +${MISSION_REWARD} COIN · Toplam ${free.completed} görev.`, 2200);
  free.nextTimer = 1.6;
}

function updateFreestyle(dt) {
  if (!free.active) return;
  const t = performance.now() * 0.001;
  animateMissionMarker(free.pickup, t);
  animateMissionMarker(free.drop, t + 1.4);

  if (free.nextTimer > 0) {
    free.nextTimer -= dt;
    if (free.nextTimer <= 0) startNextMission(false);
    return;
  }

  if (free.type === 'delivery') {
    if (free.phase === 'pickup' && free.pickup) {
      if (Math.hypot(car.pos.x - free.pickup.x, car.pos.z - free.pickup.z) < 5.6) pickUpCrate();
    } else if (free.phase === 'drop' && free.drop) {
      if (Math.hypot(car.pos.x - free.drop.x, car.pos.z - free.drop.z) < 6.4) completeMission();
    }
  } else if (free.type === 'scout' && free.pickup) {
    if (Math.hypot(car.pos.x - free.pickup.x, car.pos.z - free.pickup.z) < 6.4) completeMission();
  }
}

function clearFreestyle() {
  free.active = false;
  free.carrying = false;
  free.nextTimer = 0;
  removeMissionMarker(free.pickup);
  removeMissionMarker(free.drop);
  free.pickup = null;
  free.drop = null;
  if (crateGroup.parent) crateGroup.parent.remove(crateGroup);
  crateGroup.visible = false;
}

const COIN_VALUE = 5;
const COIN_COUNT = 30;
const RACE_REWARD = 100;
const MISSION_REWARD = 35;
const coinGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.1, 18);
coinGeo.rotateX(Math.PI / 2);
const coinRingGeo = new THREE.TorusGeometry(0.48, 0.045, 6, 20);
const coinMat = new THREE.MeshStandardMaterial({
  color: 0xffcf4a,
  emissive: 0xff9d1e,
  emissiveIntensity: 0.9,
  roughness: 0.24,
  metalness: 0.85,
});
const coinRingMat = new THREE.MeshBasicMaterial({
  color: 0xfff2a8,
  transparent: true,
  opacity: 0.7,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
});
const coinsGroup = new THREE.Group();
scene.add(coinsGroup);
const coinPickups = [];

function clearCoins() {
  for (const c of coinPickups) {
    if (c.group.parent) c.group.parent.remove(c.group);
  }
  coinPickups.length = 0;
}

function coinSpotOk(x, z, spots, avoid) {
  if (Math.hypot(x, z) > 330) return false;
  if (inStructurePad(x, z, 5)) return false;
  if (terrainSlope(x, z, 3) > 0.55 || terrainHeight(x, z) > 15) return false;
  for (const c of colliders) {
    if (Math.hypot(c.x - x, c.z - z) < c.r + 9) return false;
  }
  for (const p of spots) {
    if (Math.hypot(p.x - x, p.z - z) < 13) return false;
  }
  for (const p of avoid) {
    if (Math.hypot(p.x - x, p.z - z) < 7) return false;
  }
  return true;
}

function createCoin(x, z, phase) {
  const y = terrainHeight(x, z);
  const group = new THREE.Group();
  const spin = new THREE.Group();
  spin.add(new THREE.Mesh(coinGeo, coinMat));
  spin.add(new THREE.Mesh(coinRingGeo, coinRingMat));
  group.add(spin);
  group.position.set(x, y + 1.25, z);
  coinsGroup.add(group);
  return { x, z, baseY: y + 1.25, phase, group, spin, collected: false };
}

function spawnCoins() {
  clearCoins();
  const spots = [];
  const avoid = [];
  if (mode === 'race') {
    for (const cp of checkpoints) avoid.push(cp);
  } else {
    if (free.pickup) avoid.push(free.pickup);
    if (free.drop) avoid.push(free.drop);
  }

  for (let i = 0; i < COIN_COUNT; i++) {
    let pick = null;
    for (let t = 0; t < 160; t++) {
      let x;
      let z;
      if (i < 6) {
        const a = Math.random() * TAU;
        const r = 16 + Math.random() * 34;
        x = Math.cos(a) * r;
        z = Math.sin(a) * r;
      } else if (mode === 'race' && checkpoints.length && i < 6 + checkpoints.length * 2) {
        const cp = checkpoints[Math.floor((i - 6) / 2)];
        const a = Math.random() * TAU;
        const r = 7 + Math.random() * 9;
        x = cp.x + Math.cos(a) * r;
        z = cp.z + Math.sin(a) * r;
      } else {
        const a = Math.random() * TAU;
        const r = 38 + Math.random() * 260;
        x = Math.cos(a) * r;
        z = Math.sin(a) * r;
      }
      if (!coinSpotOk(x, z, spots, avoid)) continue;
      pick = { x, z };
      break;
    }
    if (!pick) {
      const a = Math.random() * TAU;
      const r = 45 + Math.random() * 220;
      pick = { x: Math.cos(a) * r, z: Math.sin(a) * r };
    }
    spots.push(pick);
    coinPickups.push(createCoin(pick.x, pick.z, Math.random() * TAU));
  }
}

function collectCoin(c) {
  c.collected = true;
  c.group.visible = false;
  addCoins(COIN_VALUE);
  audio.chime();
  shake = Math.max(shake, 0.04);
}

function updateCoins(time) {
  for (const c of coinPickups) {
    if (c.collected) continue;
    c.spin.rotation.y = time * 2.1 + c.phase;
    c.group.position.y = c.baseY + Math.sin(time * 2.4 + c.phase) * 0.2;
    const s = 1 + Math.sin(time * 4.1 + c.phase) * 0.06;
    c.spin.scale.setScalar(s);
    if (state === 'playing' && Math.hypot(car.pos.x - c.x, car.pos.z - c.z) < 3.4) {
      collectCoin(c);
    }
  }
}

function configureHudForMode() {
  const race = mode === 'race';
  dom.labelTime.textContent = race ? 'ZAMAN' : 'GÖREV';
  dom.labelCp.textContent = race ? 'KONTROL' : 'DURUM';
  dom.statBest.classList.toggle('hidden', !race);
  dom.cpRace.classList.toggle('hidden', !race);
  dom.cpFree.classList.toggle('hidden', race);
  if (race) {
    dom.cpCount.textContent = '0';
    dom.cpTotal.textContent = String(CP_COUNT);
  } else {
    dom.timer.textContent = '0';
    dom.cpFree.textContent = 'HAZIR';
  }
}

let toastTimer = 0;
function toast(msg, ms = 1500) {
  dom.toast.textContent = msg;
  dom.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => dom.toast.classList.remove('show'), ms);
}

function updateBestLabels() {
  const label = bestTime ? formatTime(bestTime) : '--:--.--';
  dom.best.textContent = label;
  dom.startBest.textContent = label;
}

updateBestLabels();
generateCourse();

const keys = Object.create(null);
const virtual = { throttle: false, brake: false, left: false, right: false, hand: false };

const inputThrottle = () => !!(keys['ArrowUp'] || keys['KeyW'] || virtual.throttle);
const inputBrake = () => !!(keys['ArrowDown'] || keys['KeyS'] || virtual.brake);
const inputLeft = () => !!(keys['ArrowLeft'] || keys['KeyA'] || virtual.left);
const inputRight = () => !!(keys['ArrowRight'] || keys['KeyD'] || virtual.right);
const inputHand = () => !!(keys['Space'] || virtual.hand);

const camRig = { yaw: 0, elev: 0, zoom: 1, dragging: false, pointerId: null, lastX: 0, lastY: 0 };
const CAMERA_VIEWS = [
  { id: 'chase', label: 'Takip' },
  { id: 'hood', label: 'Kaput' },
  { id: 'cockpit', label: 'İç kamera' },
  { id: 'far', label: 'Uzak' },
];
let cameraViewIndex = 0;
const camTmpPos = new THREE.Vector3();
const camTmpDir = new THREE.Vector3();
const camTmpUp = new THREE.Vector3();

function cycleCameraView() {
  cameraViewIndex = (cameraViewIndex + 1) % CAMERA_VIEWS.length;
  camRig.yaw = 0;
  camRig.elev = 0;
  camRig.zoom = 1;
  toast(`Kamera: ${CAMERA_VIEWS[cameraViewIndex].label}`, 1000);
}

function resetCameraRig(notify) {
  camRig.yaw = 0;
  camRig.elev = 0;
  camRig.zoom = 1;
  if (notify) toast('Kamera sıfırlandı', 900);
}

function resetCarTo(x, z, heading) {
  car.pos.set(x, terrainHeight(x, z), z);
  car.heading = heading;
  car.vel.set(0, 0);
  car.speed = 0;
  car.slip = 0;
  car.drift = 0;
  car.totalSpeed = 0;
  car.lateral = 0;
  car.steer = 0;
  car.wheelSpin = 0;
  car.pitch = 0;
  car.roll = 0;
  car.bounce = 0;
  car.bounceVel = 0;
  car.bumpCooldown = 0;
  car.vy = 0;
  car.airborne = false;
  car.suspY = 0;
  car.suspVy = 0;
  car.mud = 0;
  car.sink = 0;
  car.climbSlope = 0;
  car.crestCooldown = 0;
  dustAcc = 0;
  for (const w of wheels) {
    w.steer.rotation.y = 0;
    w.steer.position.y = w.baseY;
    w.spin.rotation.x = 0;
    w.suspY = 0;
  }
  const fwdX = Math.sin(heading);
  const fwdZ = Math.cos(heading);
  const viewYaw = heading + camRig.yaw;
  const snapDist = 10 * camRig.zoom;
  const fx = x - Math.sin(viewYaw) * snapDist;
  const fz = z - Math.cos(viewYaw) * snapDist;
  const groundY = terrainHeight(x, z);
  const camY = Math.max(
    terrainHeight(fx, fz) + 2.1,
    groundY + 6.5 + camRig.elev + (camRig.zoom - 1) * 2.5,
  );
  camera.position.set(fx, camY, fz);
  const lookAhead = 5 * Math.cos(camRig.yaw);
  smoothLook.set(x + fwdX * lookAhead, groundY + 1.8, z + fwdZ * lookAhead);
  camera.lookAt(smoothLook);
}

const smoothLook = new THREE.Vector3();

function respawn() {
  if (state !== 'playing') return;
  if (mode === 'freestyle') {
    resetCarTo(car.pos.x, car.pos.z, car.heading);
    shake = 0;
    toast('Araç kurtarıldı', 1100);
    return;
  }
  resetCarTo(lastRespawn.x, lastRespawn.z, lastRespawn.heading);
  shake = 0;
  toast('Araç kurtarıldı', 1100);
}

function startGame(selectedMode = 'race') {
  mode = selectedMode === 'freestyle' ? 'freestyle' : 'race';
  audio.init();
  audio.click();
  clearFreestyle();
  configureHudForMode();
  lastRespawn = { x: 0, z: 0, heading: 0 };
  resetCameraRig(false);
  resetCarTo(0, 0, 0);
  elapsed = 0;
  lastBoundaryMsg = -10;
  shake = 0;
  state = 'playing';
  garageLatch = false;
  dealerLatch = false;
  document.body.classList.remove('paused', 'finished', 'garage', 'dealer');
  document.body.classList.add('playing');
  dom.overlayStart.classList.add('hidden');
  dom.overlayPause.classList.add('hidden');
  dom.overlayEnd.classList.add('hidden');
  dom.overlayGarage.classList.add('hidden');
  dom.overlayDealer.classList.add('hidden');
  dom.timer.textContent = mode === 'race' ? '00:00.00' : '0';
  dom.cpCount.textContent = '0';

  if (mode === 'race') {
    cpsGroup.visible = true;
    generateCourse();
    spawnCoins();
    toast('Kontrol noktalarını topla!', 1700);
  } else {
    cpsGroup.visible = false;
    free.active = true;
    free.completed = 0;
    startNextMission(true);
    spawnCoins();
  }
}

function goToMenu() {
  clearFreestyle();
  clearCoins();
  cpsGroup.visible = false;
  state = 'menu';
  garageLatch = false;
  dealerLatch = false;
  document.body.classList.remove('playing', 'paused', 'finished', 'garage', 'dealer');
  dom.overlayStart.classList.remove('hidden');
  dom.overlayPause.classList.add('hidden');
  dom.overlayEnd.classList.add('hidden');
  dom.overlayGarage.classList.add('hidden');
  dom.overlayDealer.classList.add('hidden');
  dom.toast.classList.remove('show');
  resetCameraRig(false);
  resetCarTo(0, 0, 0);
  updateBestLabels();
  audio.setEngine(0, false, false);
}

function togglePause() {
  if (state === 'playing') {
    state = 'paused';
    document.body.classList.remove('playing');
    document.body.classList.add('paused');
    dom.overlayPause.classList.remove('hidden');
    audio.setEngine(0, false, false);
  } else if (state === 'paused') {
    state = 'playing';
    document.body.classList.remove('paused');
    document.body.classList.add('playing');
    dom.overlayPause.classList.add('hidden');
  }
}

function openGarage() {
  if (state !== 'playing') return;
  state = 'garage';
  garageLatch = true;
  garageOpenedVehicle = car.spec.id;
  car.vel.set(0, 0);
  car.speed = 0;
  car.lateral = 0;
  car.slip = 0;
  car.drift = 0;
  car.steer = 0;
  for (const k of Object.keys(virtual)) virtual[k] = false;
  document.querySelectorAll('.tbtn.active').forEach((b) => b.classList.remove('active'));
  document.body.classList.remove('playing');
  document.body.classList.add('garage');
  dom.overlayGarage.classList.remove('hidden');
  dom.toast.classList.remove('show');
  refreshVehicleButtons();
  audio.setEngine(0, false, false);
  audio.click();
}

function closeGarage() {
  if (state !== 'garage') return;
  state = 'playing';
  document.body.classList.remove('garage');
  document.body.classList.add('playing');
  dom.overlayGarage.classList.add('hidden');
  audio.click();
  if (garageOpenedVehicle !== car.spec.id) toast(`${car.spec.name} hazır`, 1300);
}

function checkGarageZone() {
  const inside = inGarageZone(car.pos.x, car.pos.z);
  if (!inside) {
    garageLatch = false;
    return;
  }
  if (!garageLatch) openGarage();
}

function openDealer() {
  if (state !== 'playing') return;
  state = 'dealer';
  dealerLatch = true;
  car.vel.set(0, 0);
  car.speed = 0;
  car.lateral = 0;
  car.slip = 0;
  car.drift = 0;
  car.steer = 0;
  for (const k of Object.keys(virtual)) virtual[k] = false;
  document.querySelectorAll('.tbtn.active').forEach((b) => b.classList.remove('active'));
  document.body.classList.remove('playing');
  document.body.classList.add('dealer');
  dom.overlayDealer.classList.remove('hidden');
  dom.toast.classList.remove('show');
  refreshDealerPanels();
  audio.setEngine(0, false, false);
  audio.click();
}

function closeDealer() {
  if (state !== 'dealer') return;
  state = 'playing';
  document.body.classList.remove('dealer');
  document.body.classList.add('playing');
  dom.overlayDealer.classList.add('hidden');
  audio.click();
}

function checkDealerZone() {
  const inside = inDealerZone(car.pos.x, car.pos.z);
  if (!inside) {
    dealerLatch = false;
    return;
  }
  if (!dealerLatch) openDealer();
}

function collectCheckpoint(cp) {
  cp.collected = true;
  setCheckpointActive(cp, false);
  cp.ring.material.color.setHex(0x8a9b96);
  cp.ring.material.emissive.setHex(0x0a0d0c);
  cp.ring.material.emissiveIntensity = 0.1;
  cp.inner.visible = false;
  cp.beacon.visible = false;
  cp.beaconCore.visible = false;
  cp.group.position.y = cp.pos.y;
  collectedCount++;
  dom.cpCount.textContent = String(collectedCount);
  audio.chime();

  const next = checkpoints[currentCP + 1];
  if (next) {
    lastRespawn = {
      x: cp.x,
      z: cp.z,
      heading: Math.atan2(next.x - cp.x, next.z - cp.z),
    };
    currentCP++;
    setCheckpointActive(next, true);
    toast(`Kontrol noktası ${collectedCount}/${CP_COUNT}`, 1400);
  } else {
    finishRun(cp);
  }
}

function finishRun(cp) {
  state = 'finished';
  car.speed = 0;
  car.lateral = 0;
  car.vel.set(0, 0);
  car.steer = 0;
  lastRespawn = { x: cp.x, z: cp.z, heading: car.heading };
  const isRecord = !bestTime || elapsed < bestTime;
  if (isRecord) {
    bestTime = elapsed;
    try {
      localStorage.setItem(BEST_KEY, String(bestTime));
    } catch (e) {
      bestTime = elapsed;
    }
  }
  updateBestLabels();
  dom.endTime.textContent = formatTime(elapsed);
  dom.endBest.textContent = formatTime(bestTime);
  dom.endCoins.textContent = `+${RACE_REWARD}`;
  dom.record.classList.toggle('hidden', !isRecord);
  dom.endTag.textContent = isRecord ? 'YENİ REKOR' : 'GÖREV TAMAM';
  addCoins(RACE_REWARD, 'Yarış ödülü');
  dom.overlayEnd.classList.remove('hidden');
  document.body.classList.remove('playing');
  document.body.classList.add('finished');
  audio.fanfare();
  audio.setEngine(0, false, false);
}

let shake = 0;

function queryColliderNearby(x, z) {
  return queryColliders(x, z);
}

function wheelGroundInfo() {
  const sh = Math.sin(car.heading);
  const ch = Math.cos(car.heading);
  let sum = 0;
  let mud = 0;
  for (const w of wheels) {
    const wx = car.pos.x + sh * w.baseZ + ch * w.baseX;
    const wz = car.pos.z + ch * w.baseZ - sh * w.baseX;
    sum += terrainHeight(wx, wz);
    const m = mudAt(wx, wz);
    if (m > mud) mud = m;
  }
  return { y: sum / (wheels.length || 1), mud };
}

function updateCar(dt) {
  const throttle = inputThrottle() ? 1 : 0;
  const brake = inputBrake() ? 1 : 0;
  const hand = inputHand();
  const st = car.stats || getVehicleStats('buggy');
  const steerInput = (inputLeft() ? 1 : 0) - (inputRight() ? 1 : 0);
  car.bumpCooldown = Math.max(0, car.bumpCooldown - dt);
  car.crestCooldown = Math.max(0, car.crestCooldown - dt);

  const supportNow = wheelGroundInfo();
  car.mud = damp(car.mud, supportNow.mud, 7, dt);
  car.sink = damp(car.sink, car.mud * 0.2, 6, dt);
  const mud = car.mud;
  const mudGrip = st.mudGrip || 0;
  const air = car.airborne;
  let slopeNow = 0;

  const fwd = new THREE.Vector2(Math.sin(car.heading), Math.cos(car.heading));
  const right = new THREE.Vector2(Math.cos(car.heading), -Math.sin(car.heading));

  let vF = car.vel.dot(fwd);
  let vL = car.vel.dot(right);

  const steerTarget = steerInput * (0.52 - Math.min(Math.abs(vF) / 130, 0.16));
  car.steer = damp(car.steer, steerTarget, 7, dt);

  const cargo = mode === 'freestyle' && free.carrying ? 1 - st.cargoPenalty : 1;
  const maxSpeed = (hand ? st.handMax : st.maxSpeed) * cargo;
  if (!air && throttle && vF < maxSpeed) {
    vF += st.accel * (1 - 0.35 * mud * (1 - mudGrip)) * dt;
  }
  if (!air && brake) {
    const brakePower = (1 - 0.3 * mud * (1 - mudGrip)) * (st.brake || 1);
    if (vF > 0.6) vF -= 28 * brakePower * dt;
    else vF -= 8.5 * brakePower * dt;
  }

  if (air) {
    vF -= vF * 0.05 * dt;
    car.climbSlope = damp(car.climbSlope, 0, 2, dt);
  } else {
    vF -= vF * 0.22 * dt;
    vF -= vF * Math.abs(vF) * 0.0045 * dt;
    if (hand) vF -= vF * 1.2 * dt;
    if (mode === 'freestyle' && free.carrying) vF -= vF * (st.cargoPenalty * 0.4) * dt;
    if (mud > 0.01) {
      vF -= vF * 1.15 * mud * dt;
      const resist = 2.1 * mud * dt;
      if (Math.abs(vF) <= resist) vF = 0;
      else vF -= Math.sign(vF) * resist;
    }

    const hF = terrainHeight(car.pos.x + fwd.x * 1.6, car.pos.z + fwd.y * 1.6);
    const hB = terrainHeight(car.pos.x - fwd.x * 1.6, car.pos.z - fwd.y * 1.6);
    slopeNow = (hF - hB) / 3.2;
    car.climbSlope = Math.min(1, Math.max(slopeNow, car.climbSlope - 0.18 * dt));
    vF -= slopeNow * 11 * dt;
  }

  vF = clamp(vF, -10, maxSpeed + 4);

  const drift = smoothstep(st.driftMin, st.driftMax, Math.abs(vF));
  let grip = hand ? st.handGrip : lerp(st.gripBase, st.gripDrift, drift);
  if (air) grip = 0.25;
  else grip *= 1 - 0.55 * mud * (1 - mudGrip);
  vL *= Math.exp(-grip * dt);
  vL = clamp(vL, -18, 18);

  const speedAuth = clamp(Math.abs(vF) / 5, 0, 1) * (1 - 0.35 * clamp(Math.abs(vF) / 42, 0, 1));
  const turnRate =
    car.steer * st.turn * speedAuth * (vF >= 0 ? 1 : -1) * (hand && !air ? 1.2 : 1) * (1 + drift * 0.35) *
    (air ? 0.35 : 1 - 0.25 * mud * (1 - mudGrip));
  car.heading += turnRate * dt;

  const nf = new THREE.Vector2(Math.sin(car.heading), Math.cos(car.heading));
  const nr = new THREE.Vector2(Math.cos(car.heading), -Math.sin(car.heading));
  car.vel.copy(fwd).multiplyScalar(vF).addScaledVector(right, vL);

  car.speed = vF;
  car.lateral = vL;
  car.slip = vL;
  car.drift = drift;
  car.totalSpeed = Math.hypot(car.vel.x, car.vel.y);

  car.pos.x += car.vel.x * dt;
  car.pos.z += car.vel.y * dt;

  const rr = Math.hypot(car.pos.x, car.pos.z);
  if (rr > WORLD_LIMIT) {
    const nx = car.pos.x / rr;
    const nz = car.pos.z / rr;
    const over = rr - WORLD_LIMIT;
    car.pos.x -= nx * over;
    car.pos.z -= nz * over;
    car.vel.multiplyScalar(0.92);
    if (elapsed - lastBoundaryMsg > 3) {
      lastBoundaryMsg = elapsed;
      toast('Harita sınırı! Geri dön.', 1500);
    }
  }
  const support = wheelGroundInfo();
  if (car.airborne) {
    car.vy -= GRAVITY_CAR * dt;
    car.pos.y += car.vy * dt;
    if (car.pos.y <= support.y) {
      const impact = Math.max(0, -car.vy);
      car.pos.y = support.y;
      car.airborne = false;
      car.vy = 0;
      car.suspVy = clamp(car.suspVy - impact * 0.3, -8, 4);
      if (impact > 4.5) {
        shake = Math.max(shake, Math.min(0.25 + impact * 0.025, 0.8));
        audio.impact();
        const count = impact > 11 ? 14 : 8;
        const sh = Math.sin(car.heading);
        const ch = Math.cos(car.heading);
        for (let i = 0; i < count; i++) {
          const w = wheels[i % wheels.length];
          const wx = car.pos.x + sh * w.baseZ + ch * w.baseX + (Math.random() - 0.5) * 0.8;
          const wz = car.pos.z + ch * w.baseZ - sh * w.baseX + (Math.random() - 0.5) * 0.8;
          const muddy = mudAt(wx, wz) > 0.25;
          emitDust(
            wx,
            terrainHeight(wx, wz) + 0.3,
            wz,
            (Math.random() - 0.5) * 4,
            1.5 + Math.random() * 3 + impact * 0.08,
            (Math.random() - 0.5) * 4,
            muddy ? DUST_MUD : DUST_TAN,
          );
        }
      }
    }
  } else {
    const groundVy = (support.y - car.pos.y) / Math.max(dt, 1e-4);
    const ballistic = car.pos.y + car.vy * dt - 0.5 * GRAVITY_CAR * dt * dt;
    const stick = STICK_GAP + clamp(Math.abs(vF) * 0.004, 0, 0.3);
    if (ballistic > support.y + stick) {
      car.airborne = true;
      car.pos.y = ballistic;
      car.vy -= GRAVITY_CAR * dt;
      car.crestCooldown = 1.0;
    } else {
      car.pos.y = support.y;
      car.vy = damp(car.vy, clamp(groundVy, -30, 30), 14, dt);
      const absV = Math.abs(vF);
      if (
        car.crestCooldown <= 0 &&
        absV > 14 &&
        car.climbSlope > 0.15 &&
        slopeNow < 0.1 &&
        slopeNow < car.climbSlope * 0.45
      ) {
        car.airborne = true;
        car.vy = Math.max(car.vy, car.climbSlope * absV * 1.35 + absV * 0.05);
        car.pos.y = support.y + 0.02;
        car.crestCooldown = 1.2;
        car.climbSlope = 0;
      }
    }
  }

  car.suspVy += (-120 * car.suspY - 14 * car.suspVy) * dt;
  car.suspY = clamp(car.suspY + car.suspVy * dt, -0.35, 0.22);
  if ((car.suspY <= -0.35 && car.suspVy < 0) || (car.suspY >= 0.22 && car.suspVy > 0)) {
    car.suspVy *= 0.4;
  }

  const passingSpeed = car.totalSpeed;
  const nearby = queryColliderNearby(car.pos.x, car.pos.z);
  for (const c of nearby) {
    const dx = car.pos.x - c.x;
    const dz = car.pos.z - c.z;
    const d = Math.hypot(dx, dz);
    const minD = c.r + car.radius;
    if (d < minD && d > 0.0001) {
      if (c.passSpeed) {
        if (passingSpeed >= c.passSpeed) {
          if (car.bumpCooldown <= 0) {
            const ratio = clamp(passingSpeed / 40, 0, 1);
            car.bumpCooldown = 0.34;
            car.bounceVel = Math.max(car.bounceVel, 3.4 + ratio * 2.2);
            car.vel.multiplyScalar(0.97);
            shake = Math.max(shake, 0.22 + ratio * 0.2);
            audio.impact();
            for (let i = 0; i < 4; i++) {
              emitDust(
                c.x + (Math.random() - 0.5) * 1.6,
                terrainHeight(c.x, c.z) + 0.4,
                c.z + (Math.random() - 0.5) * 1.6,
                (Math.random() - 0.5) * 3.5,
                1.4 + Math.random() * 2.2,
                (Math.random() - 0.5) * 3.5,
              );
            }
          }
          continue;
        }
        if (car.bumpCooldown > 0) continue;
      }
      const nx = dx / d;
      const nz = dz / d;
      car.pos.x = c.x + nx * minD;
      car.pos.z = c.z + nz * minD;
      const vn = car.vel.x * nx + car.vel.y * nz;
      if (vn < 0) {
        car.vel.x -= nx * vn * 1.55;
        car.vel.y -= nz * vn * 1.55;
        car.vel.multiplyScalar(0.8);
        car.speed *= 0.55;
        shake = Math.max(shake, 0.38);
        audio.impact();
      }
    }
  }

  if (car.bounce > 0 || car.bounceVel > 0) {
    car.bounceVel -= BOUNCE_GRAVITY * dt;
    car.bounce += car.bounceVel * dt;
    if (car.bounce <= 0) {
      car.bounce = 0;
      car.bounceVel = 0;
    }
  }

  car.totalSpeed = Math.hypot(car.vel.x, car.vel.y);

  const spinFactor = car.airborne ? 0.9 : 1 + car.mud * 1.4;
  car.wheelSpin += (vF * dt / car.wheelRadius) * spinFactor;
  for (const w of wheels) {
    w.spin.rotation.x = car.wheelSpin;
    w.steer.rotation.y = w.front ? car.steer * 0.95 : 0;
  }

  if (!car.airborne && car.totalSpeed > 6) {
    const sliding = hand || Math.abs(vL) > 4;
    const muddy = car.mud > 0.25;
    dustAcc += dt * (6 + car.totalSpeed * 2.1) * (sliding ? 1.9 : 1) * (1 + car.mud * 1.6);
    while (dustAcc > 1) {
      dustAcc -= 1;
      const side = Math.random() < 0.5 ? -1 : 1;
      const bx = car.pos.x - nf.x * 1.35 + nr.x * side * 1.0;
      const bz = car.pos.z - nf.y * 1.35 + nr.y * side * 1.0;
      emitDust(
        bx,
        terrainHeight(bx, bz) + 0.35,
        bz,
        -nf.x * (1.5 + Math.random() * 3) - nr.x * vL * 0.35 + nr.x * side * Math.random() * 1.6 + (Math.random() - 0.5) * 1.4,
        1.4 + Math.random() * 1.8 + (muddy ? 0.8 : 0),
        -nf.y * (1.5 + Math.random() * 3) - nr.y * vL * 0.35 + nr.y * side * Math.random() * 1.6 + (Math.random() - 0.5) * 1.4,
        muddy ? DUST_MUD : DUST_TAN,
      );
    }
  }
}

function updateCarVisual(dt) {
  const fwdX = Math.sin(car.heading);
  const fwdZ = Math.cos(car.heading);
  const rightX = Math.cos(car.heading);
  const rightZ = -Math.sin(car.heading);
  const p = car.pos;
  const grounded = !car.airborne;

  const hF = terrainHeight(p.x + fwdX * 1.6, p.z + fwdZ * 1.6);
  const hB = terrainHeight(p.x - fwdX * 1.6, p.z - fwdZ * 1.6);
  const hR = terrainHeight(p.x + rightX * 1.1, p.z + rightZ * 1.1);
  const hL = terrainHeight(p.x - rightX * 1.1, p.z - rightZ * 1.1);

  const speedPitch = clamp(-car.speed * 0.0035, -0.045, 0.045);
  const pitchT = grounded
    ? Math.atan2(hB - hF, 3.2) + speedPitch + clamp(-car.bounceVel * 0.02 - car.suspVy * 0.02, -0.14, 0.14)
    : clamp(-car.vy * 0.022, -0.3, 0.3) + speedPitch * 0.5;
  const rollT = grounded
    ? Math.atan2(hR - hL, 2.2) +
      clamp(-car.steer * car.totalSpeed * 0.0022, -0.07, 0.07) +
      clamp(car.slip * 0.006, -0.1, 0.1)
    : clamp(car.slip * 0.004 - car.steer * 0.08, -0.12, 0.12);

  const damping = grounded ? 9 : 3.5;
  car.pitch = damp(car.pitch, pitchT, damping, dt);
  car.roll = damp(car.roll, rollT, damping, dt);

  const bodyY = car.pos.y + car.suspY + car.bounce - car.sink;
  carGroup.position.set(p.x, bodyY, p.z);
  carGroup.rotation.set(car.pitch, car.heading, car.roll);

  for (const w of wheels) {
    let target = -0.1;
    if (grounded) {
      const wx = p.x + fwdX * w.baseZ + rightX * w.baseX;
      const wz = p.z + fwdZ * w.baseZ + rightZ * w.baseX;
      target = clamp(terrainHeight(wx, wz) - car.pos.y, -0.15, 0.15) * 0.85;
    }
    w.suspY = damp(w.suspY, target, 16, dt);
    w.steer.position.y = w.baseY + w.suspY;
  }

  const groundAtCenter = terrainHeight(p.x, p.z);
  carShadow.position.set(p.x, groundAtCenter + 0.14, p.z);
  const camDist = camera.position.distanceTo(carGroup.position);
  const airFade = clamp(1 - Math.max(0, car.pos.y - groundAtCenter) * 0.16, 0.12, 1);
  carShadow.material.opacity = clamp((1.1 - camDist * 0.006) * airFade, 0.1, 0.9);
}

function updateCamera(dt) {
  const t = performance.now() * 0.001;
  if (state === 'menu') {
    camera.up.set(0, 1, 0);
    const cx = Math.cos(t * 0.16) * 15;
    const cz = Math.sin(t * 0.16) * 15;
    const desired = new THREE.Vector3(carGroup.position.x + cx, carGroup.position.y + 7 + Math.sin(t * 0.4) * 1.2, carGroup.position.z + cz);
    camera.position.lerp(desired, 1 - Math.exp(-dt * 2));
    smoothLook.lerp(new THREE.Vector3(carGroup.position.x, carGroup.position.y + 1.7, carGroup.position.z), 1 - Math.exp(-dt * 4));
    camera.lookAt(smoothLook);
    camera.fov = damp(camera.fov, 55, 2, dt);
    camera.updateProjectionMatrix();
    return;
  }

  const view = CAMERA_VIEWS[cameraViewIndex].id;
  const fwdX = Math.sin(car.heading);
  const fwdZ = Math.cos(car.heading);
  const ratio = clamp(car.totalSpeed / 40, 0, 1);

  if (view === 'hood' || view === 'cockpit') {
    const anchor = view === 'cockpit' ? car.spec.cockpit : car.spec.hood;
    carGroup.updateMatrixWorld(true);
    camTmpPos.set(anchor.x, anchor.y, anchor.z);
    carGroup.localToWorld(camTmpPos);
    camera.position.copy(camTmpPos);
    if (shake > 0) {
      camera.position.x += (Math.random() - 0.5) * shake;
      camera.position.y += (Math.random() - 0.5) * shake;
      camera.position.z += (Math.random() - 0.5) * shake;
      shake = Math.max(0, shake - dt * 2.4);
    }
    const lookYaw = camRig.yaw;
    const lookPitch = clamp(camRig.elev * 0.06, -0.45, 0.5);
    camTmpDir.set(
      Math.sin(lookYaw) * Math.cos(lookPitch),
      -Math.sin(lookPitch),
      Math.cos(lookYaw) * Math.cos(lookPitch),
    );
    camTmpDir.applyQuaternion(carGroup.quaternion);
    smoothLook.copy(camera.position).addScaledVector(camTmpDir, 12);
    camTmpUp.set(0, 1, 0).applyQuaternion(carGroup.quaternion);
    camera.up.copy(camTmpUp);
    camera.lookAt(smoothLook);
    camera.fov = damp(camera.fov, (view === 'cockpit' ? 68 : 63) + ratio * 9, 6, dt);
    camera.updateProjectionMatrix();
    return;
  }

  camera.up.set(0, 1, 0);
  const isFar = view === 'far';
  const viewYaw = car.heading + camRig.yaw;
  const dist = ((isFar ? 17 : 9.5) + ratio * (isFar ? 5.5 : 3.8)) * camRig.zoom;
  const height = (isFar ? 8.2 : 4.6) + ratio * (isFar ? 1.6 : 1.1) + camRig.elev + (camRig.zoom - 1) * 2.5;

  const desired = new THREE.Vector3(
    car.pos.x - Math.sin(viewYaw) * dist,
    car.pos.y + height,
    car.pos.z - Math.cos(viewYaw) * dist,
  );
  const ground = terrainHeight(desired.x, desired.z) + 2.1;
  if (desired.y < ground) desired.y = ground;

  const follow = camRig.dragging ? 16 : 3.6 + ratio * 2;
  camera.position.lerp(desired, 1 - Math.exp(-dt * follow));
  if (shake > 0) {
    camera.position.x += (Math.random() - 0.5) * shake;
    camera.position.y += (Math.random() - 0.5) * shake;
    camera.position.z += (Math.random() - 0.5) * shake;
    shake = Math.max(0, shake - dt * 2.4);
  }

  const lookAhead = 6 * Math.cos(camRig.yaw);
  const look = new THREE.Vector3(car.pos.x + fwdX * lookAhead, car.pos.y + 1.8, car.pos.z + fwdZ * lookAhead);
  smoothLook.lerp(look, 1 - Math.exp(-dt * 6));
  camera.lookAt(smoothLook);
  camera.fov = damp(camera.fov, (isFar ? 52 : 60) + ratio * (isFar ? 7 : 9), 3, dt);
  camera.updateProjectionMatrix();
}

function updateCourse() {
  if (state !== 'playing') return;
  const cp = checkpoints[currentCP];
  if (!cp || cp.collected) return;
  const dx = car.pos.x - cp.x;
  const dz = car.pos.z - cp.z;
  if (Math.hypot(dx, dz) < 6.3 && Math.abs(car.pos.y - cp.pos.y) < 9) {
    collectCheckpoint(cp);
  }
}

const speedoCtx = dom.speedo.getContext('2d');
function drawSpeedo() {
  const ctx = speedoCtx;
  const w = dom.speedo.width;
  const h = dom.speedo.height;
  const cx = w / 2;
  const cy = h / 2 + 6;
  const r = 76;
  const start = Math.PI * 0.75;
  const end = Math.PI * 2.25;
  const kmh = car.totalSpeed * 3.6;
  const ratio = clamp(kmh / 160, 0, 1);

  ctx.clearRect(0, 0, w, h);
  ctx.beginPath();
  ctx.arc(cx, cy, 92, 0, TAU);
  ctx.fillStyle = 'rgba(8, 18, 15, 0.62)';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.stroke();

  ctx.lineCap = 'round';
  ctx.lineWidth = 11;
  ctx.beginPath();
  ctx.arc(cx, cy, r, start, end);
  ctx.strokeStyle = 'rgba(255,255,255,0.1)';
  ctx.stroke();

  if (ratio > 0.005) {
    const grad = ctx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, '#2ee6cf');
    grad.addColorStop(0.6, '#ffb24a');
    grad.addColorStop(1, '#ff5a3c');
    ctx.beginPath();
    ctx.arc(cx, cy, r, start, start + (end - start) * ratio);
    ctx.strokeStyle = grad;
    ctx.stroke();
  }

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 42px ui-monospace, Menlo, Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(Math.round(kmh)), cx, cy - 2);
  ctx.fillStyle = 'rgba(169,189,178,0.95)';
  ctx.font = '800 11px "Trebuchet MS", system-ui, sans-serif';
  ctx.fillText('KM/SA', cx, cy + 30);

  const drifting = car.drift > 0.25 && Math.abs(car.slip) > 2.5;
  if (drifting) {
    ctx.fillStyle = Math.sin(performance.now() * 0.02) > 0 ? '#ff9b4d' : '#ffd08a';
    ctx.font = '800 11px "Trebuchet MS", system-ui, sans-serif';
    ctx.fillText('DRİFT', cx, cy + 64);
  } else if (inputHand() && Math.abs(car.speed) > 1) {
    ctx.fillStyle = '#ffb24a';
    ctx.font = '800 10px "Trebuchet MS", system-ui, sans-serif';
    ctx.fillText('EL FRENİ', cx, cy + 64);
  }
}

const minimapCtx = dom.minimap.getContext('2d');
function drawMinimap(time) {
  const ctx = minimapCtx;
  const size = dom.minimap.width;
  const c = size / 2;
  const range = 380;
  const scale = (c - 8) / range;
  const mx = (x) => c - x * scale;
  const my = (z) => c - z * scale;

  ctx.clearRect(0, 0, size, size);
  const bg = ctx.createRadialGradient(c, c, 4, c, c, c);
  bg.addColorStop(0, 'rgba(26, 48, 38, 0.92)');
  bg.addColorStop(1, 'rgba(7, 16, 13, 0.95)');
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.arc(c, c, c - 1, 0, TAU);
  ctx.fill();

  ctx.strokeStyle = 'rgba(255,255,255,0.07)';
  ctx.lineWidth = 1;
  for (const rr of [130, 260]) {
    ctx.beginPath();
    ctx.arc(c, c, rr * scale, 0, TAU);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(c, 6);
  ctx.lineTo(c, size - 6);
  ctx.moveTo(6, c);
  ctx.lineTo(size - 6, c);
  ctx.stroke();

  ctx.save();
  ctx.fillStyle = 'rgba(74,53,33,0.6)';
  for (const m of MUD_PATCHES) {
    ctx.beginPath();
    ctx.arc(mx(m.x), my(m.z), m.r * scale, 0, TAU);
    ctx.fill();
  }
  ctx.restore();

  ctx.save();
  ctx.translate(mx(GARAGE.x), my(GARAGE.z));
  ctx.rotate(Math.PI / 4);
  ctx.fillStyle = 'rgba(255,139,61,0.9)';
  ctx.fillRect(-3.4, -3.4, 6.8, 6.8);
  ctx.strokeStyle = 'rgba(8,18,14,0.9)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(-3.4, -3.4, 6.8, 6.8);
  ctx.restore();

  ctx.save();
  ctx.translate(mx(DEALER.x), my(DEALER.z));
  ctx.fillStyle = 'rgba(46,230,207,0.9)';
  ctx.fillRect(-3.6, -2.4, 7.2, 4.8);
  ctx.strokeStyle = 'rgba(8,18,14,0.9)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(-3.6, -2.4, 7.2, 4.8);
  ctx.restore();

  for (const c of coinPickups) {
    if (c.collected) continue;
    ctx.fillStyle = '#ffd166';
    ctx.beginPath();
    ctx.arc(mx(c.x), my(c.z), 2.2, 0, TAU);
    ctx.fill();
  }

  if (mode === 'race') {
    for (const cp of checkpoints) {
      if (cp.collected) {
        ctx.fillStyle = 'rgba(138,155,150,0.55)';
        ctx.beginPath();
        ctx.arc(mx(cp.x), my(cp.z), 2.5, 0, TAU);
        ctx.fill();
      } else if (!cp.active) {
        ctx.fillStyle = 'rgba(46,230,207,0.45)';
        ctx.beginPath();
        ctx.arc(mx(cp.x), my(cp.z), 3, 0, TAU);
        ctx.fill();
      }
    }

    const active = checkpoints[currentCP];
    if (active && !active.collected) {
      const px = mx(active.x);
      const py = my(active.z);
      const pulse = 5 + Math.sin(time * 5) * 2;
      ctx.strokeStyle = 'rgba(46,230,207,0.9)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(px, py, pulse + 3, 0, TAU);
      ctx.stroke();
      ctx.fillStyle = '#5ffff0';
      ctx.beginPath();
      ctx.arc(px, py, 4.2, 0, TAU);
      ctx.fill();
    }
  } else if (free.active) {
    for (const m of [free.pickup, free.drop]) {
      if (!m || !m.group.visible) continue;
      const px = mx(m.x);
      const py = my(m.z);
      const pulse = 5 + Math.sin(time * 5 + (m.kind === 'drop' ? 1.5 : 0)) * 2;
      ctx.strokeStyle = colorWithAlpha(m.color, 0.85);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(px, py, pulse + 3, 0, TAU);
      ctx.stroke();
      ctx.fillStyle = colorWithAlpha(m.color, 1);
      ctx.beginPath();
      ctx.arc(px, py, 4.2, 0, TAU);
      ctx.fill();
    }
  }

  const px = mx(car.pos.x);
  const py = my(car.pos.z);
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(-car.heading);
  ctx.fillStyle = '#ff9b4d';
  ctx.strokeStyle = 'rgba(0,0,0,0.6)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, -8);
  ctx.lineTo(5.5, 6);
  ctx.lineTo(0, 3);
  ctx.lineTo(-5.5, 6);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  ctx.strokeStyle = 'rgba(46,230,207,0.3)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(c, c, c - 2, 0, TAU);
  ctx.stroke();
}

function updateHudTimer() {
  dom.timer.textContent = formatTime(elapsed);
}

const canFullscreen = !!(
  document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen
);

function isFullscreen() {
  return !!(document.fullscreenElement || document.webkitFullscreenElement);
}

function refreshFullscreenButtons() {
  const active = isFullscreen();
  if (dom.btnFullscreen) dom.btnFullscreen.textContent = active ? 'ÇIK' : 'TAM';
  if (dom.btnFullscreenMenu) dom.btnFullscreenMenu.textContent = active ? 'TAM EKRANDAN ÇIK' : 'TAM EKRAN';
  if (dom.btnFullscreen) dom.btnFullscreen.classList.toggle('active', active);
}

async function toggleFullscreen() {
  if (!canFullscreen) return;
  try {
    if (isFullscreen()) {
      if (document.exitFullscreen) await document.exitFullscreen();
      else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
    } else {
      const el = document.documentElement;
      if (el.requestFullscreen) await el.requestFullscreen({ navigationUI: 'hide' });
      else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen();
    }
  } catch (err) {
    void err;
    toast('Tam ekran açılamadı', 1400);
  }
  refreshFullscreenButtons();
}

if (!canFullscreen) {
  if (dom.btnFullscreen) dom.btnFullscreen.style.display = 'none';
  if (dom.btnFullscreenMenu) dom.btnFullscreenMenu.style.display = 'none';
} else {
  document.addEventListener('fullscreenchange', refreshFullscreenButtons);
  document.addEventListener('webkitfullscreenchange', refreshFullscreenButtons);
}

function bindInputs() {
  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    keys[e.code] = true;
    if (e.repeat) return;
    if (handleMenuCheat(e.code)) return;
    if (e.code === 'KeyR') respawn();
    if (e.code === 'KeyC' && (state === 'playing' || state === 'paused')) resetCameraRig(true);
    if (e.code === 'KeyV') cycleCameraView();
    if (e.code === 'KeyF') toggleFullscreen();
    if (e.code === 'KeyP' || e.code === 'Escape') {
      if (state === 'garage') closeGarage();
      else if (state === 'dealer') closeDealer();
      else togglePause();
    }
    if (e.code === 'Enter') {
      if (state === 'menu' || state === 'finished') startGame('race');
      else if (state === 'paused') togglePause();
      else if (state === 'garage') closeGarage();
      else if (state === 'dealer') closeDealer();
    }
  });
  window.addEventListener('keyup', (e) => {
    keys[e.code] = false;
  });
  window.addEventListener('blur', () => {
    for (const k of Object.keys(keys)) keys[k] = false;
  });

  const touchBtns = document.querySelectorAll('[data-act]');
  touchBtns.forEach((btn) => {
    const act = btn.dataset.act;
    const on = (e) => {
      e.preventDefault();
      virtual[act] = true;
      btn.classList.add('active');
      if (btn.setPointerCapture && e.pointerId !== undefined) {
        try {
          btn.setPointerCapture(e.pointerId);
        } catch (err) {
          void err;
        }
      }
    };
    const off = (e) => {
      e.preventDefault();
      virtual[act] = false;
      btn.classList.remove('active');
    };
    btn.addEventListener('pointerdown', on);
    btn.addEventListener('pointerup', off);
    btn.addEventListener('pointercancel', off);
    btn.addEventListener('lostpointercapture', off);
    btn.addEventListener('contextmenu', (e) => e.preventDefault());
  });

  const view = renderer.domElement;

  const endCameraDrag = (e) => {
    if (camRig.pointerId !== e.pointerId) return;
    camRig.pointerId = null;
    camRig.dragging = false;
    document.body.classList.remove('dragging');
    if (view.hasPointerCapture && view.hasPointerCapture(e.pointerId)) {
      try {
        view.releasePointerCapture(e.pointerId);
      } catch (err) {
        void err;
      }
    }
  };

  view.addEventListener('pointerdown', (e) => {
    if (state !== 'playing') return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (camRig.pointerId !== null) return;
    camRig.pointerId = e.pointerId;
    camRig.lastX = e.clientX;
    camRig.lastY = e.clientY;
    camRig.dragging = true;
    document.body.classList.add('dragging');
    try {
      view.setPointerCapture(e.pointerId);
    } catch (err) {
      void err;
    }
    e.preventDefault();
  });

  view.addEventListener('pointermove', (e) => {
    if (camRig.pointerId !== e.pointerId) return;
    const dx = e.clientX - camRig.lastX;
    const dy = e.clientY - camRig.lastY;
    camRig.lastX = e.clientX;
    camRig.lastY = e.clientY;
    camRig.yaw -= dx * 0.006;
    camRig.elev = clamp(camRig.elev + dy * 0.028, -2.2, 9);
    e.preventDefault();
  });

  view.addEventListener('pointerup', endCameraDrag);
  view.addEventListener('pointercancel', endCameraDrag);
  view.addEventListener('lostpointercapture', (e) => {
    if (camRig.pointerId !== e.pointerId) return;
    camRig.pointerId = null;
    camRig.dragging = false;
    document.body.classList.remove('dragging');
  });

  view.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      camRig.zoom = clamp(camRig.zoom + e.deltaY * 0.0009, 0.55, 2.2);
    },
    { passive: false },
  );

  view.addEventListener('dblclick', () => {
    if (state === 'playing' || state === 'paused') resetCameraRig(true);
  });
  view.addEventListener('contextmenu', (e) => e.preventDefault());

  document.querySelectorAll('[data-vehicle]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const inOverlay = state === 'garage' || state === 'menu';
      applyVehicle(btn.dataset.vehicle, !inOverlay);
    });
  });
  document.querySelectorAll('[data-upgrade-panel]').forEach((panel) => {
    panel.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-upgrade]');
      if (!btn || btn.disabled) return;
      buyUpgrade(btn.dataset.upgrade);
    });
  });
  document.querySelectorAll('[data-dealer-panel]').forEach((panel) => {
    panel.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-buy-vehicle]');
      if (!btn || btn.disabled) return;
      buyVehicle(btn.dataset.buyVehicle);
    });
  });
  document.querySelectorAll('[data-quality]').forEach((btn) => {
    btn.addEventListener('click', () => applyQuality(btn.dataset.quality, state === 'playing'));
  });
  dom.btnGarageClose.addEventListener('click', closeGarage);
  dom.btnDealerClose.addEventListener('click', closeDealer);
  if (dom.btnCamera) dom.btnCamera.addEventListener('click', cycleCameraView);
  if (dom.btnFullscreen) dom.btnFullscreen.addEventListener('click', toggleFullscreen);
  if (dom.btnFullscreenMenu) dom.btnFullscreenMenu.addEventListener('click', toggleFullscreen);
  dom.btnStartRace.addEventListener('click', () => startGame('race'));
  dom.btnStartFree.addEventListener('click', () => startGame('freestyle'));
  dom.btnAgain.addEventListener('click', () => startGame('race'));
  dom.btnFreeEnd.addEventListener('click', () => startGame('freestyle'));
  dom.btnMenuEnd.addEventListener('click', goToMenu);
  dom.btnMenuPause.addEventListener('click', goToMenu);
  dom.btnResume.addEventListener('click', togglePause);
  dom.btnRestartPause.addEventListener('click', () => startGame(mode));
  dom.pause.addEventListener('click', togglePause);
  dom.mute.addEventListener('click', () => {
    audio.init();
    const muted = audio.toggleMute();
    dom.mute.textContent = muted ? 'SESSİZ' : 'SES';
  });

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, QUALITY_PRESETS[qualityId].maxPixelRatio));
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && state === 'playing') togglePause();
  });
}

const touchCapable = (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) || 'ontouchstart' in window;
if (touchCapable) document.body.classList.add('touch-device');
if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) document.body.classList.add('coarse');

bindInputs();
refreshVehicleButtons();
updateCoinLabels();
refreshFullscreenButtons();
applyQuality(qualityId);
resetCarTo(0, 0, 0);

const clock = new THREE.Clock();

function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(clock.getDelta(), 0.05);
  const time = performance.now() * 0.001;

  if (state === 'playing') {
    elapsed += dt;
    updateCar(dt * 0.5);
    updateCar(dt * 0.5);
    if (mode === 'race') {
      updateCourse();
      updateHudTimer();
    } else {
      updateFreestyle(dt);
    }
    checkGarageZone();
    checkDealerZone();
  }

  updateCarVisual(state === 'playing' ? dt : Math.min(dt, 0.05));
  updateSunFollow();
  updateDust(dt);
  updateCheckpointVisuals(time);
  updateCoins(time);
  updateCamera(dt);
  drawSpeedo();
  drawMinimap(time);

  clouds.rotation.y += dt * 0.004;
  document.documentElement.style.setProperty('--speed', clamp(car.totalSpeed / 38, 0, 1).toFixed(2));

  audio.setEngine(clamp(car.totalSpeed / 40, 0, 1), inputThrottle(), state === 'playing');

  renderer.render(scene, camera);
}

frame();
