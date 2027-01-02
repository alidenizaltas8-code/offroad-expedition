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
    tireTracks: false,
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
    tireTracks: false,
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
    tireTracks: false,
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
    tireTracks: true,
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

const WORLD_LIMIT = 400;
const BEST_KEY = 'offroad-expedition-best';
const TRAILER_KEY = 'offroad-expedition-trailer';
let trailerEnabled = true;
try {
  const savedTrailer = localStorage.getItem(TRAILER_KEY);
  if (savedTrailer === '0') trailerEnabled = false;
} catch (err) {
  void err;
}
const DETAIL_KEY = 'offroad-expedition-detail-reduce';
let detailReductionEnabled = true;
try {
  const savedDetail = localStorage.getItem(DETAIL_KEY);
  if (savedDetail === '0') detailReductionEnabled = false;
} catch (err) {
  void err;
}
let puddlesQualityEnabled = initialQuality.puddles;
const FPS_KEY = 'offroad-expedition-fps';
let fpsMeterEnabled = false;
try {
  if (localStorage.getItem(FPS_KEY) === '1') fpsMeterEnabled = true;
} catch (err) {
  void err;
}
const CINEMATIC_KEY = 'offroad-expedition-cinematic';
let cinematicEnabled = true;
try {
  if (localStorage.getItem(CINEMATIC_KEY) === '0') cinematicEnabled = false;
} catch (err) {
  void err;
}
const MOTION_BLUR_KEY = 'offroad-expedition-motion-blur';
const MOTION_BLUR_STRENGTH_KEY = 'offroad-expedition-motion-blur-strength';
const MOTION_BLUR_STRENGTH_DEFAULT = 100;
const MOTION_BLUR_STRENGTH_MAX = 200;
const MOTION_BLUR_STRENGTH_STEP = 5;
let motionBlurEnabled = true;
try {
  if (localStorage.getItem(MOTION_BLUR_KEY) === '0') motionBlurEnabled = false;
} catch (err) {
  void err;
}
let motionBlurStrength = MOTION_BLUR_STRENGTH_DEFAULT;
try {
  const storedStrength = localStorage.getItem(MOTION_BLUR_STRENGTH_KEY);
  if (storedStrength !== null) {
    const parsedStrength = Number(storedStrength);
    if (Number.isFinite(parsedStrength)) {
      motionBlurStrength = clamp(
        Math.round(parsedStrength / MOTION_BLUR_STRENGTH_STEP) * MOTION_BLUR_STRENGTH_STEP,
        0,
        MOTION_BLUR_STRENGTH_MAX,
      );
    }
  }
} catch (err) {
  void err;
}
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
const MOUNTAINS = [
  { x: 105, z: 10, radius: 92, height: 52, power: 1.55, ridges: 0.15 },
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

const TERRAIN_SIZE = 900;
const TERRAIN_SEG = 200;
const TERRAIN_HALF = TERRAIN_SIZE / 2;
const TERRAIN_CELL = TERRAIN_SIZE / TERRAIN_SEG;
const TERRAIN_GRID = TERRAIN_SEG + 1;
let terrainHeightGrid = null;

function mountainHeightAt(x, z) {
  let total = 0;
  for (const m of MOUNTAINS) {
    const dx = x - m.x;
    const dz = z - m.z;
    const d = Math.hypot(dx, dz);
    if (d >= m.radius) continue;
    const fall = d / m.radius;
    const warp = (fbm(x * 0.028 + 19, z * 0.028 + 6, 3) - 0.5) * 0.22 * fall;
    const t = clamp(1 - fall + warp, 0, 1);
    const ang = Math.atan2(dz, dx);
    const ridge = 1 - m.ridges
      + (Math.cos(ang * 3 + 0.7) * 0.5 + 0.5) * m.ridges
      + (noise2(x * 0.07 + 5.3, z * 0.07 + 2.1) - 0.5) * 0.14;
    total += m.height * Math.pow(t, m.power) * Math.max(0.6, ridge);
  }
  return total;
}

function terrainAnalyticHeight(x, z) {
  const r = Math.hypot(x, z);
  let h = (fbm(x * 0.012 + 11.2, z * 0.012 + 7.7, 4) - 0.5) * 22;
  h += (fbm(x * 0.045 + 3.1, z * 0.045 + 8.5, 3) - 0.5) * 6;
  h += (fbm(x * 0.15 + 1.7, z * 0.15 + 4.2, 2) - 0.5) * 1.4;
  h *= smoothstep(10, 70, r);
  h += mountainHeightAt(x, z);
  const edge = smoothstep(330, 470, r);
  h += edge * edge * (60 + (fbm(x * 0.02, z * 0.02, 3) - 0.3) * 45);
  return h;
}

function buildTerrainHeightGrid() {
  const grid = new Float32Array(TERRAIN_GRID * TERRAIN_GRID);
  for (let iz = 0; iz < TERRAIN_GRID; iz++) {
    const z = -TERRAIN_HALF + iz * TERRAIN_CELL;
    for (let ix = 0; ix < TERRAIN_GRID; ix++) {
      const x = -TERRAIN_HALF + ix * TERRAIN_CELL;
      grid[iz * TERRAIN_GRID + ix] = terrainAnalyticHeight(x, z);
    }
  }
  terrainHeightGrid = grid;
  return grid;
}

function terrainHeight(x, z) {
  const grid = terrainHeightGrid || buildTerrainHeightGrid();
  const cx = clamp((x + TERRAIN_HALF) / TERRAIN_CELL, 0, TERRAIN_SEG - 1e-6);
  const cz = clamp((z + TERRAIN_HALF) / TERRAIN_CELL, 0, TERRAIN_SEG - 1e-6);
  const ix = Math.floor(cx);
  const iz = Math.floor(cz);
  const u = cx - ix;
  const v = cz - iz;
  const row = iz * TERRAIN_GRID + ix;
  const hA = grid[row];
  const hB = grid[row + TERRAIN_GRID];
  const hC = grid[row + TERRAIN_GRID + 1];
  const hD = grid[row + 1];
  if (u + v <= 1) return hA + (hD - hA) * u + (hB - hA) * v;
  return hC + (hB - hC) * (1 - u) + (hD - hC) * (1 - v);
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

const ROAD_HALF = 4.3;
const ROAD_WAYPOINTS = [
  [0, 26],
  [14, 78],
  [-18, 128],
  [-70, 145],
  [-135, 118],
  [-190, 68],
  [-250, 82],
  [-286, 18],
  [-268, -58],
  [-210, -108],
  [-145, -135],
  [-85, -165],
  [-32, -212],
  [38, -195],
  [98, -222],
  [168, -205],
  [232, -150],
  [268, -85],
  [292, -22],
  [275, 42],
  [215, 62],
  [162, 105],
  [178, 162],
  [150, 218],
  [86, 242],
  [28, 202],
];
const roadCurve = new THREE.CatmullRomCurve3(
  ROAD_WAYPOINTS.map(([x, z]) => new THREE.Vector3(x, 0, z)),
  false,
  'catmullrom',
  0.5,
);
const roadLength = roadCurve.getLength();
const roadSamples = [];
{
  const n = Math.max(4, Math.ceil(roadLength / 3.5));
  const points = roadCurve.getSpacedPoints(n);
  for (let i = 0; i < points.length; i++) {
    const prev = points[Math.max(0, i - 1)];
    const next = points[Math.min(points.length - 1, i + 1)];
    let tx = next.x - prev.x;
    let tz = next.z - prev.z;
    const tl = Math.hypot(tx, tz) || 1;
    tx /= tl;
    tz /= tl;
    roadSamples.push({
      x: points[i].x,
      z: points[i].z,
      tx,
      tz,
      index: i,
      dist: (i / (points.length - 1)) * roadLength,
    });
  }
}
const ROAD_CELL = 20;
const roadGrid = new Map();
for (const sample of roadSamples) {
  const key = `${Math.floor(sample.x / ROAD_CELL)},${Math.floor(sample.z / ROAD_CELL)}`;
  let arr = roadGrid.get(key);
  if (!arr) {
    arr = [];
    roadGrid.set(key, arr);
  }
  arr.push(sample);
}

function roadDistance(x, z) {
  const cx = Math.floor(x / ROAD_CELL);
  const cz = Math.floor(z / ROAD_CELL);
  let best = Infinity;
  for (let a = -1; a <= 1; a++) {
    for (let b = -1; b <= 1; b++) {
      const arr = roadGrid.get(`${cx + a},${cz + b}`);
      if (!arr) continue;
      for (const s of arr) {
        const dx = s.x - x;
        const dz = s.z - z;
        const d2 = dx * dx + dz * dz;
        if (d2 < best) best = d2;
      }
    }
  }
  return best === Infinity ? 999 : Math.sqrt(best);
}

function nearestRoadSample(x, z) {
  let best = roadSamples[0];
  let bestD = Infinity;
  for (const s of roadSamples) {
    const dx = s.x - x;
    const dz = s.z - z;
    const d2 = dx * dx + dz * dz;
    if (d2 < bestD) {
      bestD = d2;
      best = s;
    }
  }
  return best;
}

const roadFirst = roadSamples[0];
const roadLast = roadSamples[roadSamples.length - 1];
const roadStart = {
  x: roadFirst.x,
  z: roadFirst.z,
  heading: Math.atan2(roadFirst.tx, roadFirst.tz),
};
const roadFinish = {
  x: roadLast.x,
  z: roadLast.z,
  heading: Math.atan2(roadLast.tx, roadLast.tz),
};
const roadStartPose = (() => {
  const s = roadSamples[Math.min(2, roadSamples.length - 1)];
  return { x: s.x, z: s.z, heading: Math.atan2(s.tx, s.tz) };
})();

const dom = {
  hud: $('#hud'),
  timer: $('#timer'),
  cpCount: $('#cp-count'),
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
  btnSettingsMenu: $('#btn-settings-menu'),
  btnSettingsPause: $('#btn-settings-pause'),
  btnSettingsClose: $('#btn-settings-close'),
  toggleTrailer: $('#toggle-trailer'),
  toggleDetail: $('#toggle-detail-reduce'),
  toggleFps: $('#toggle-fps'),
  toggleCinematic: $('#toggle-cinematic'),
  toggleMotionBlur: $('#toggle-motion-blur'),
  motionBlurStrengthField: $('#motion-blur-strength-field'),
  motionBlurStrength: $('#motion-blur-strength'),
  motionBlurStrengthValue: $('#motion-blur-strength-value'),
  fpsMeter: $('#fps-meter'),
  fpsValue: $('#fps-value'),
  pause: $('#btn-pause'),
  overlayStart: $('#overlay-start'),
  overlayPause: $('#overlay-pause'),
  overlaySettings: $('#overlay-settings'),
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

const motionBlurSupported = renderer.capabilities.isWebGL2;
const motionBlurHalfFloat =
  renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float');
const motionBlurDepthTexture = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType);
const motionBlurTarget = new THREE.WebGLRenderTarget(1, 1, {
  type: motionBlurHalfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType,
  minFilter: THREE.LinearFilter,
  magFilter: THREE.LinearFilter,
  depthBuffer: true,
  stencilBuffer: false,
  depthTexture: motionBlurDepthTexture,
  samples: Math.min(4, renderer.capabilities.maxSamples),
});
motionBlurTarget.texture.generateMipmaps = false;

const motionBlurUniforms = {
  tColor: { value: motionBlurTarget.texture },
  tDepth: { value: motionBlurDepthTexture },
  uInvViewProj: { value: new THREE.Matrix4() },
  uPrevViewProj: { value: new THREE.Matrix4() },
  uStrength: { value: 0.85 },
  uMaxBlur: { value: 0.04 },
  uExposure: { value: renderer.toneMappingExposure },
};
const motionBlurMaterial = new THREE.ShaderMaterial({
  uniforms: motionBlurUniforms,
  depthTest: false,
  depthWrite: false,
  blending: THREE.NoBlending,
  toneMapped: false,
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = position.xy * 0.5 + 0.5;
      gl_Position = vec4(position.xy, 0.0, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tColor;
    uniform sampler2D tDepth;
    uniform mat4 uInvViewProj;
    uniform mat4 uPrevViewProj;
    uniform float uStrength;
    uniform float uMaxBlur;
    uniform float uExposure;
    varying vec2 vUv;

    vec3 RRTAndODTFit(vec3 v) {
      vec3 a = v * (v + 0.0245786) - 0.000090537;
      vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;
      return a / b;
    }

    vec3 acesFilmic(vec3 color) {
      const mat3 ACESInputMat = mat3(
        vec3(0.59719, 0.07600, 0.02840),
        vec3(0.35458, 0.90834, 0.13383),
        vec3(0.04823, 0.01566, 0.83777)
      );
      const mat3 ACESOutputMat = mat3(
        vec3(1.60475, -0.10208, -0.00327),
        vec3(-0.53108, 1.10813, -0.07276),
        vec3(-0.07367, -0.00605, 1.07602)
      );
      color *= uExposure / 0.6;
      color = ACESInputMat * color;
      color = RRTAndODTFit(color);
      color = ACESOutputMat * color;
      return clamp(color, 0.0, 1.0);
    }

    vec3 linearToSRGB(vec3 value) {
      return mix(
        pow(value, vec3(0.41666)) * 1.055 - vec3(0.055),
        value * 12.92,
        vec3(lessThanEqual(value, vec3(0.0031308)))
      );
    }

    void main() {
      float depth = texture2D(tDepth, vUv).x;
      vec4 world = uInvViewProj * vec4(vUv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
      world /= world.w;
      vec4 prevClip = uPrevViewProj * world;
      vec2 velocity = vec2(0.0);
      if (prevClip.w > 0.0001) {
        vec2 prevUv = (prevClip.xy / prevClip.w) * 0.5 + 0.5;
        velocity = vUv - prevUv;
      }
      vec2 blur = velocity * uStrength;
      float blurLength = length(blur);
      if (blurLength > uMaxBlur) blur *= uMaxBlur / blurLength;
      vec2 edgeFade =
        smoothstep(vec2(0.0), vec2(0.06), vUv) *
        smoothstep(vec2(0.0), vec2(0.06), 1.0 - vUv);
      blur *= edgeFade.x * edgeFade.y;

      float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
      vec3 color = vec3(0.0);
      for (int i = 0; i < 10; i++) {
        float t = (float(i) + jitter) / 10.0;
        color += texture2D(tColor, vUv - blur * t).rgb;
      }
      color /= 10.0;
      color = linearToSRGB(acesFilmic(color));
      gl_FragColor = vec4(color, 1.0);
    }
  `,
});
const motionBlurGeometry = new THREE.BufferGeometry();
motionBlurGeometry.setAttribute(
  'position',
  new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3),
);
const motionBlurMesh = new THREE.Mesh(motionBlurGeometry, motionBlurMaterial);
motionBlurMesh.frustumCulled = false;
const motionBlurScene = new THREE.Scene();
motionBlurScene.add(motionBlurMesh);
const motionBlurCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const motionBlurViewProj = new THREE.Matrix4();
const motionBlurPrevViewProj = new THREE.Matrix4();
const motionBlurSize = new THREE.Vector2();
let motionBlurHasHistory = false;

function resetMotionBlurHistory() {
  motionBlurHasHistory = false;
}

function syncMotionBlurTarget() {
  renderer.getDrawingBufferSize(motionBlurSize);
  const width = Math.max(1, Math.floor(motionBlurSize.x));
  const height = Math.max(1, Math.floor(motionBlurSize.y));
  if (motionBlurTarget.width === width && motionBlurTarget.height === height) return;
  motionBlurTarget.setSize(width, height);
  resetMotionBlurHistory();
}

function renderWithMotionBlur(dt) {
  syncMotionBlurTarget();
  camera.updateMatrixWorld();
  motionBlurViewProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  motionBlurUniforms.uInvViewProj.value.copy(motionBlurViewProj).invert();
  motionBlurUniforms.uPrevViewProj.value.copy(
    motionBlurHasHistory ? motionBlurPrevViewProj : motionBlurViewProj,
  );
  const strengthScale = motionBlurStrength / 100;
  motionBlurUniforms.uStrength.value = clamp(0.85 / Math.max(dt * 60, 0.25), 0.35, 2.2) * strengthScale;
  motionBlurUniforms.uMaxBlur.value = 0.04 * strengthScale;
  motionBlurUniforms.uExposure.value = renderer.toneMappingExposure;

  renderer.setRenderTarget(motionBlurTarget);
  renderer.render(scene, camera);
  renderer.setRenderTarget(null);
  renderer.render(motionBlurScene, motionBlurCamera);

  motionBlurPrevViewProj.copy(motionBlurViewProj);
  motionBlurHasHistory = true;
}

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
  const size = TERRAIN_SIZE;
  const seg = TERRAIN_SEG;
  const geo = new THREE.PlaneGeometry(size, size, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);

  const cGrass = new THREE.Color(0x4d6d2e);
  const cGrass2 = new THREE.Color(0x728a3a);
  const cDirt = new THREE.Color(0x8b6a43);
  const cRock = new THREE.Color(0x6d6a62);
  const cMountain = new THREE.Color(0x8d8a84);
  const cSnow = new THREE.Color(0xe6edef);
  const cSnowBright = new THREE.Color(0xf7faf8);
  const cMud = new THREE.Color(0x4a3521);
  const cRoad = new THREE.Color(0x8a643d);
  const c = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const h = terrainAnalyticHeight(x, z);
    pos.setY(i, h);

    const slope = terrainSlope(x, z, 2);
    const n = noise2(x * 0.08 + 31, z * 0.08 + 17);
    const n2 = fbm(x * 0.025 + 5, z * 0.025 + 2, 2);

    if (h > 30) {
      c.copy(cMountain);
      const snowLine = 41 + (n2 - 0.5) * 6;
      const snow = smoothstep(snowLine, snowLine + 7, h) * clamp(1 - Math.max(0, slope - 0.9) * 0.8, 0.25, 1);
      c.lerp(cSnow, snow * 0.9);
      c.lerp(cSnowBright, snow * n * 0.28);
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
    const rd = roadDistance(x, z);
    if (rd < 10.5) {
      const rw = 1 - smoothstep(ROAD_HALF, 10.5, rd);
      c.lerp(cRoad, rw * 0.92);
      c.offsetHSL(0, 0, (n - 0.5) * 0.04 * rw);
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

function makeRoadTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#7d5c39';
  g.fillRect(0, 0, 256, 512);
  for (let i = 0; i < 260; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 512;
    const r = 10 + Math.random() * 34;
    const tone = Math.random();
    if (tone < 0.4) g.fillStyle = `rgba(62, 44, 26, ${0.05 + Math.random() * 0.1})`;
    else if (tone < 0.75) g.fillStyle = `rgba(176, 139, 92, ${0.06 + Math.random() * 0.12})`;
    else g.fillStyle = `rgba(112, 82, 48, ${0.08 + Math.random() * 0.12})`;
    g.beginPath();
    g.arc(x, y, r, 0, TAU);
    g.fill();
  }
  for (let i = 0; i < 1500; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 512;
    const w = 1 + Math.random() * 2.4;
    const h = 1 + Math.random() * 3.2;
    const tone = Math.random();
    if (tone < 0.45) g.fillStyle = `rgba(54, 38, 22, ${0.16 + Math.random() * 0.2})`;
    else if (tone < 0.8) g.fillStyle = `rgba(186, 151, 102, ${0.14 + Math.random() * 0.2})`;
    else g.fillStyle = `rgba(226, 200, 154, ${0.1 + Math.random() * 0.16})`;
    g.fillRect(x, y, w, h);
  }
  const edge = g.createLinearGradient(0, 0, 256, 0);
  edge.addColorStop(0, 'rgba(47, 35, 20, 0.5)');
  edge.addColorStop(0.14, 'rgba(47, 35, 20, 0.06)');
  edge.addColorStop(0.86, 'rgba(47, 35, 20, 0.06)');
  edge.addColorStop(1, 'rgba(47, 35, 20, 0.5)');
  g.fillStyle = edge;
  g.fillRect(0, 0, 256, 512);
  for (const rx of [0.3, 0.7]) {
    const rut = g.createLinearGradient(rx * 256 - 20, 0, rx * 256 + 20, 0);
    rut.addColorStop(0, 'rgba(52, 36, 20, 0)');
    rut.addColorStop(0.35, 'rgba(52, 36, 20, 0.34)');
    rut.addColorStop(0.65, 'rgba(52, 36, 20, 0.34)');
    rut.addColorStop(1, 'rgba(52, 36, 20, 0)');
    g.fillStyle = rut;
    g.fillRect(rx * 256 - 20, 0, 40, 512);
  }
  const mid = g.createLinearGradient(0.45 * 256, 0, 0.55 * 256, 0);
  mid.addColorStop(0, 'rgba(196, 160, 108, 0)');
  mid.addColorStop(0.5, 'rgba(196, 160, 108, 0.18)');
  mid.addColorStop(1, 'rgba(196, 160, 108, 0)');
  g.fillStyle = mid;
  g.fillRect(0.45 * 256, 0, 0.1 * 256, 512);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return tex;
}

function buildRoadSurface() {
  const cols = [-1, -0.7, -0.38, 0, 0.38, 0.7, 1];
  const N = cols.length;
  const positions = [];
  const uvs = [];
  const indices = [];
  for (let i = 0; i < roadSamples.length; i++) {
    const s = roadSamples[i];
    for (let j = 0; j < N; j++) {
      const lateral = cols[j] * ROAD_HALF;
      const x = s.x - s.tz * lateral;
      const z = s.z + s.tx * lateral;
      positions.push(x, terrainHeight(x, z) + 0.075, z);
      uvs.push((cols[j] + 1) * 0.5, s.dist / 10);
    }
    if (i > 0) {
      for (let j = 0; j < N - 1; j++) {
        const a = (i - 1) * N + j;
        const b = i * N + j;
        indices.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({
    map: makeRoadTexture(),
    roughness: 1,
    metalness: 0,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.userData.skipShadowCast = true;
  scene.add(mesh);
}

function makeGateBannerTexture(label, accent) {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 128;
  const g = canvas.getContext('2d');
  g.fillStyle = '#12211c';
  g.fillRect(0, 0, 640, 128);
  const accentCss = `#${accent.toString(16).padStart(6, '0')}`;
  const sq = 16;
  for (let y = 0; y < 2; y++) {
    for (let x = 0; x < 640 / sq; x++) {
      g.fillStyle = (x + y) % 2 === 0 ? accentCss : '#eef4ef';
      g.fillRect(x * sq, y * sq, sq, sq);
      g.fillRect(x * sq, 128 - (y + 1) * sq, sq, sq);
    }
  }
  g.strokeStyle = accentCss;
  g.lineWidth = 4;
  g.strokeRect(8, 8, 624, 112);
  g.fillStyle = '#ffffff';
  g.font = '900 72px "Trebuchet MS", Arial, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(label, 320, 68);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return tex;
}

function addRoadStripe(sample, isFinish) {
  const cols = 8;
  const depth = 1.1;
  const positions = [];
  const colors = [];
  const indices = [];
  const cA = new THREE.Color(isFinish ? 0xf4f4f4 : 0x2ee6cf);
  const cB = new THREE.Color(0x141a17);
  for (let r = 0; r <= 1; r++) {
    const along = (r - 0.5) * depth;
    const cx = sample.x + sample.tx * along;
    const cz = sample.z + sample.tz * along;
    for (let cix = 0; cix <= cols; cix++) {
      const lateral = (cix / cols - 0.5) * 2 * ROAD_HALF;
      const x = cx - sample.tz * lateral;
      const z = cz + sample.tx * lateral;
      positions.push(x, terrainHeight(x, z) + 0.11, z);
      const col = (cix + r) % 2 === 0 ? cA : cB;
      colors.push(col.r, col.g, col.b);
    }
  }
  for (let r = 0; r < 1; r++) {
    for (let cix = 0; cix < cols; cix++) {
      const a = r * (cols + 1) + cix;
      const b = a + cols + 1;
      indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const mat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });
  const mesh = new THREE.Mesh(geo, mat);
  scene.add(mesh);
}

function buildRaceGates() {
  const postGeo = new THREE.CylinderGeometry(0.28, 0.34, 7.6, 10);
  const stripGeo = new THREE.BoxGeometry(0.12, 4.2, 0.12);
  const beamGeo = new THREE.BoxGeometry(12.0, 0.34, 0.55);
  const bannerGeo = new THREE.PlaneGeometry(10.8, 2.16);
  for (const [kind, sample] of [
    ['start', roadFirst],
    ['finish', roadLast],
  ]) {
    const isFinish = kind === 'finish';
    const accent = isFinish ? 0xff8b3d : 0x2ee6cf;
    const baseY = terrainHeight(sample.x, sample.z);
    const rot = Math.atan2(sample.tx, sample.tz);
    const group = new THREE.Group();
    group.position.set(sample.x, baseY, sample.z);
    group.rotation.y = rot;
    const postMat = new THREE.MeshStandardMaterial({ color: 0x2b312d, roughness: 0.6, metalness: 0.5 });
    const trimMat = new THREE.MeshStandardMaterial({
      color: accent,
      emissive: accent,
      emissiveIntensity: 0.6,
      roughness: 0.4,
      metalness: 0.3,
    });
    let maxH = -Infinity;
    for (const ox of [-5.7, 5.7]) {
      const wx = sample.x + Math.cos(rot) * ox;
      const wz = sample.z - Math.sin(rot) * ox;
      const ph = terrainHeight(wx, wz) - baseY;
      if (ph > maxH) maxH = ph;
      const post = new THREE.Mesh(postGeo, postMat);
      post.position.set(ox, ph + 3.0, 0);
      post.castShadow = true;
      post.receiveShadow = true;
      group.add(post);
      const strip = new THREE.Mesh(stripGeo, trimMat);
      strip.position.set(ox * 0.94, ph + 4.4, 0.32);
      group.add(strip);
      addCollider(wx, wz, 0.65);
    }
    const beamY = maxH + 6.2;
    const beam = new THREE.Mesh(beamGeo, postMat);
    beam.position.y = beamY;
    beam.castShadow = true;
    group.add(beam);
    const banner = new THREE.Mesh(
      bannerGeo,
      new THREE.MeshStandardMaterial({
        map: makeGateBannerTexture(isFinish ? 'FINISH' : 'START', accent),
        roughness: 0.75,
        metalness: 0.05,
        side: THREE.DoubleSide,
      }),
    );
    banner.position.set(0, beamY - 1.22, 0);
    banner.rotation.y = Math.PI;
    group.add(banner);
    scene.add(group);
    addRoadStripe(sample, isFinish);
  }
}

buildTerrain();
buildPuddles();
buildRoadSurface();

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

const PROP_CHUNK_SIZE = 140;
const propChunks = [];
const bushMeshes = [];

function addChunkedProps(geo, mat, entries, kind, opts = {}) {
  if (!entries.length) return [];
  const buckets = new Map();
  for (const entry of entries) {
    const key = `${Math.floor(entry.x / PROP_CHUNK_SIZE)},${Math.floor(entry.z / PROP_CHUNK_SIZE)}`;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = [];
      buckets.set(key, bucket);
    }
    bucket.push(entry);
  }
  const meshes = [];
  for (const list of buckets.values()) {
    const mesh = new THREE.InstancedMesh(geo, mat, list.length);
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      mesh.setMatrixAt(i, item.matrix);
      if (item.color) mesh.setColorAt(i, item.color);
      if (item.x < minX) minX = item.x;
      if (item.x > maxX) maxX = item.x;
      if (item.z < minZ) minZ = item.z;
      if (item.z > maxZ) maxZ = item.z;
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.castShadow = !!opts.castShadow;
    mesh.receiveShadow = !!opts.receiveShadow;
    mesh.userData.baseCount = list.length;
    const centerX = (minX + maxX) / 2;
    const centerZ = (minZ + maxZ) / 2;
    const radius = Math.hypot(maxX - minX, maxZ - minZ) / 2 + 8;
    scene.add(mesh);
    propChunks.push({
      mesh,
      kind,
      centerX,
      centerZ,
      radius,
      baseCastShadow: !!opts.castShadow,
    });
    meshes.push(mesh);
  }
  return meshes;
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
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  const trunkEntries = [];
  const pineEntries = [];
  const roundEntries = [];
  let placed = 0;
  let attempts = 0;
  while (placed < count && attempts < count * 30) {
    attempts++;
    const a = Math.random() * TAU;
    const r = 32 + Math.pow(Math.random(), 0.75) * 370;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const h = terrainHeight(x, z);
    if (inStructurePad(x, z, 4)) continue;
    if (roadDistance(x, z) < 9) continue;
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
      col.setHSL(0.2 + Math.random() * 0.075, 0.4 + Math.random() * 0.18, 0.26 + Math.random() * 0.12);
      roundEntries.push({ x, z, matrix: dummy.matrix.clone(), color: col.clone() });
    } else {
      dummy.scale.set(s, s * (0.9 + Math.random() * 0.5), s);
      dummy.updateMatrix();
      col.setHSL(0.27 + Math.random() * 0.06, 0.42 + Math.random() * 0.16, 0.21 + Math.random() * 0.1);
      pineEntries.push({ x, z, matrix: dummy.matrix.clone(), color: col.clone() });
    }
    dummy.scale.set(s, s * (0.9 + Math.random() * 0.4), s);
    dummy.updateMatrix();
    trunkEntries.push({ x, z, matrix: dummy.matrix.clone() });
    addCollider(x, z, 0.55 * s);
    placed++;
  }
  addChunkedProps(trunkGeo, trunkMat, trunkEntries, 'tree', { castShadow: true });
  addChunkedProps(pineGeo, leafMat, pineEntries, 'tree', { castShadow: true });
  addChunkedProps(roundGeo, leafMat, roundEntries, 'tree', { castShadow: true });
}

function buildBushes() {
  const count = 650;
  const geo = new THREE.IcosahedronGeometry(0.75, 0);
  geo.translate(0, 0.42, 0);
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true });
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  const entries = [];
  let placed = 0;
  let attempts = 0;
  while (placed < count && attempts < count * 25) {
    attempts++;
    const a = Math.random() * TAU;
    const r = 20 + Math.pow(Math.random(), 0.65) * 300;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (inStructurePad(x, z, 4)) continue;
    if (roadDistance(x, z) < 8) continue;
    const h = terrainHeight(x, z);
    if (h > 23) continue;
    if (terrainSlope(x, z, 2) > 0.72) continue;
    if (mudAt(x, z) > 0.18) continue;
    const s = 0.6 + Math.random() * 1.25;
    dummy.position.set(x, h - 0.08, z);
    dummy.rotation.set(0, Math.random() * TAU, 0);
    dummy.scale.set(s * (0.8 + Math.random() * 0.5), s * (0.55 + Math.random() * 0.45), s * (0.8 + Math.random() * 0.5));
    dummy.updateMatrix();
    col.setHSL(0.23 + Math.random() * 0.09, 0.36 + Math.random() * 0.2, 0.23 + Math.random() * 0.12);
    entries.push({ x, z, matrix: dummy.matrix.clone(), color: col.clone() });
    placed++;
  }
  bushMeshes.push(...addChunkedProps(geo, mat, entries, 'bush', { castShadow: true }));
}

function buildRocks() {
  const count = 280;
  const geo = new THREE.IcosahedronGeometry(1, 0);
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true });
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  const entries = [];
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
    if (roadDistance(x, z) < 8) continue;
    if (h > 26) continue;
    const s = 0.55 + Math.random() * Math.random() * 2.1;
    dummy.position.set(x, h + s * 0.28, z);
    dummy.rotation.set(Math.random() * TAU, Math.random() * TAU, Math.random() * TAU);
    dummy.scale.set(s * (0.8 + Math.random() * 0.5), s * (0.6 + Math.random() * 0.5), s * (0.8 + Math.random() * 0.5));
    dummy.updateMatrix();
    col.setHSL(0.08 + Math.random() * 0.05, 0.06 + Math.random() * 0.14, 0.36 + Math.random() * 0.2);
    entries.push({ x, z, matrix: dummy.matrix.clone(), color: col.clone() });
    addCollider(x, z, s * 0.8, s <= SMALL_ROCK_MAX_SCALE ? { passSpeed: SMALL_ROCK_PASS_SPEED } : null);
    placed++;
  }
  addChunkedProps(geo, mat, entries, 'rock', { castShadow: true, receiveShadow: true });
}

let detailUpdateTimer = 0;

function updateDistanceDetail() {
  detailUpdateTimer = 0.25;
  const camX = camera.position.x;
  const camZ = camera.position.z;
  if (!detailReductionEnabled) {
    for (const chunk of propChunks) {
      chunk.mesh.visible = true;
      chunk.mesh.castShadow = chunk.baseCastShadow;
    }
    for (const m of puddleMeshes) m.visible = puddlesQualityEnabled;
    return;
  }
  for (const chunk of propChunks) {
    const edgeDist = Math.hypot(chunk.centerX - camX, chunk.centerZ - camZ) - chunk.radius;
    if (chunk.kind === 'bush') {
      chunk.mesh.visible = edgeDist <= 100;
      chunk.mesh.castShadow = chunk.baseCastShadow && edgeDist <= 55;
    } else if (chunk.kind === 'rock') {
      chunk.mesh.visible = edgeDist <= 190;
      chunk.mesh.castShadow = chunk.baseCastShadow && edgeDist <= 80;
    } else {
      chunk.mesh.visible = true;
      chunk.mesh.castShadow = chunk.baseCastShadow && edgeDist <= 85;
    }
  }
  for (const m of puddleMeshes) {
    if (!puddlesQualityEnabled) {
      m.visible = false;
      continue;
    }
    m.visible = Math.hypot(m.position.x - camX, m.position.z - camZ) <= 140;
  }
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

buildRaceGates();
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
const vehicleGeometryCache = new Map();
const UP_VECTOR = new THREE.Vector3(0, 1, 0);
const vehicleTmpDir = new THREE.Vector3();

function vehicleGeometry(key, create) {
  let geo = vehicleGeometryCache.get(key);
  if (!geo) {
    geo = create();
    vehicleGeometryCache.set(key, geo);
  }
  return geo;
}

function makeRoundedBoxGeometry(w, h, d, r, detail) {
  const bevel = Math.min(r, w * 0.45, h * 0.45, d * 0.45);
  const sw = w - bevel * 2;
  const sh = h - bevel * 2;
  const corner = Math.max(0.001, Math.min(r, sw * 0.5, sh * 0.5));
  const depth = Math.max(0.01, d - bevel * 2);
  const x = -sw / 2;
  const y = -sh / 2;
  const shape = new THREE.Shape();
  shape.moveTo(x + corner, y);
  shape.lineTo(x + sw - corner, y);
  shape.quadraticCurveTo(x + sw, y, x + sw, y + corner);
  shape.lineTo(x + sw, y + sh - corner);
  shape.quadraticCurveTo(x + sw, y + sh, x + sw - corner, y + sh);
  shape.lineTo(x + corner, y + sh);
  shape.quadraticCurveTo(x, y + sh, x, y + sh - corner);
  shape.lineTo(x, y + corner);
  shape.quadraticCurveTo(x, y, x + corner, y);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: detail >= 2 ? 3 : 2,
    curveSegments: detail >= 2 ? 4 : 2,
    steps: 1,
  });
  geo.translate(0, 0, -depth / 2);
  return geo;
}

function makeTaperedPrismGeometry(bw, tw, bd, td, h, frontDrop, backDrop, topShift) {
  const positions = [];
  const b = [
    [-bw / 2, 0, -bd / 2],
    [bw / 2, 0, -bd / 2],
    [bw / 2, 0, bd / 2],
    [-bw / 2, 0, bd / 2],
  ];
  const t = [
    [-tw / 2, h - backDrop, topShift - td / 2],
    [tw / 2, h - backDrop, topShift - td / 2],
    [tw / 2, h - frontDrop, topShift + td / 2],
    [-tw / 2, h - frontDrop, topShift + td / 2],
  ];
  const verts = [...b, ...t];
  const faces = [
    [3, 2, 6, 7],
    [1, 0, 4, 5],
    [4, 7, 6, 5],
    [0, 1, 2, 3],
    [1, 5, 6, 2],
    [0, 3, 7, 4],
  ];
  for (const [a, c, d, e] of faces) {
    const quad = [verts[a], verts[c], verts[d], verts[e]];
    for (const idx of [0, 1, 2, 0, 2, 3]) positions.push(...quad[idx]);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

function addRoundedBox(group, detail, w, h, d, mat, x, y, z, r = 0.1) {
  const geo =
    detail <= 0
      ? new THREE.BoxGeometry(w, h, d)
      : vehicleGeometry(
          `rb:${w.toFixed(3)}:${h.toFixed(3)}:${d.toFixed(3)}:${r.toFixed(3)}:${detail}`,
          () => makeRoundedBoxGeometry(w, h, d, r, detail),
        );
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  group.add(m);
  return m;
}

function addTaperedPrism(
  group,
  mat,
  x,
  y,
  z,
  bw,
  tw,
  bd,
  td,
  h,
  frontDrop = 0,
  backDrop = 0,
  topShift = 0,
) {
  const key = ['tp', bw, tw, bd, td, h, frontDrop, backDrop, topShift]
    .map((n) => (typeof n === 'number' ? n.toFixed(3) : n))
    .join(':');
  const geo = vehicleGeometry(key, () =>
    makeTaperedPrismGeometry(bw, tw, bd, td, h, frontDrop, backDrop, topShift),
  );
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  group.add(m);
  return m;
}

function addVehicleRod(group, a, b, radius, mat, detail) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const dz = b[2] - a[2];
  const len = Math.hypot(dx, dy, dz);
  if (len < 0.001) return null;
  const seg = detail >= 2 ? 8 : 6;
  const geo = vehicleGeometry(`rod:${radius.toFixed(3)}:${len.toFixed(3)}:${seg}`, () =>
    new THREE.CylinderGeometry(radius, radius, len, seg, 1, false),
  );
  const m = new THREE.Mesh(geo, mat);
  m.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  vehicleTmpDir.set(dx / len, dy / len, dz / len);
  m.quaternion.setFromUnitVectors(UP_VECTOR, vehicleTmpDir);
  group.add(m);
  return m;
}

function addVehicleFender(group, x, y, z, radius, tube, mat, detail) {
  const radial = detail >= 2 ? 7 : 5;
  const tubular = detail >= 2 ? 22 : 14;
  const geo = vehicleGeometry(`fender:${radius.toFixed(3)}:${tube.toFixed(3)}:${radial}:${tubular}`, () => {
    const g = new THREE.TorusGeometry(radius, tube, radial, tubular, Math.PI);
    g.rotateY(Math.PI / 2);
    return g;
  });
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  group.add(m);
  return m;
}

function makeSteeringWheel(detail, rimMat, accentMat, opts) {
  const g = new THREE.Group();
  const r = opts.radius;
  const tube = detail >= 2 ? 0.034 : 0.028;
  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(r, tube, detail >= 2 ? 8 : 6, detail >= 2 ? 24 : 16),
    rimMat,
  );
  g.add(rim);

  if (detail >= 1) {
    const spokeGeo = new THREE.BoxGeometry(r * 0.92, 0.032, 0.045);
    for (const sx of [-1, 1]) {
      const spoke = new THREE.Mesh(spokeGeo, rimMat);
      spoke.position.x = sx * r * 0.48;
      g.add(spoke);
    }
    const spokeV = new THREE.Mesh(new THREE.BoxGeometry(0.042, r * 0.9, 0.045), rimMat);
    spokeV.position.y = -r * 0.46;
    g.add(spokeV);

    const hubGeo = new THREE.CylinderGeometry(r * 0.34, r * 0.4, 0.075, detail >= 2 ? 16 : 10);
    hubGeo.rotateX(Math.PI / 2);
    g.add(new THREE.Mesh(hubGeo, accentMat));

    const hornGeo = new THREE.CylinderGeometry(r * 0.16, r * 0.16, 0.08, detail >= 2 ? 12 : 8);
    hornGeo.rotateX(Math.PI / 2);
    const horn = new THREE.Mesh(hornGeo, rimMat);
    horn.position.z = -0.014;
    g.add(horn);

    const colGeo = new THREE.CylinderGeometry(0.045, 0.062, 0.5, detail >= 2 ? 10 : 8);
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

function createCabinMaterials(seatColor, accentColor, panelColor = 0x1b2122, carpetColor = 0x232927) {
  return {
    seat: new THREE.MeshStandardMaterial({ color: seatColor, roughness: 0.9 }),
    seatAccent: new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.82 }),
    panel: new THREE.MeshStandardMaterial({ color: panelColor, roughness: 0.78, metalness: 0.18 }),
    carpet: new THREE.MeshStandardMaterial({ color: carpetColor, roughness: 1 }),
    screen: new THREE.MeshStandardMaterial({
      color: 0x113a38,
      emissive: 0x1f9e91,
      emissiveIntensity: 0.85,
      roughness: 0.3,
    }),
    mirror: new THREE.MeshStandardMaterial({ color: 0xa9c8d2, roughness: 0.08, metalness: 0.9 }),
    glassTint: new THREE.MeshStandardMaterial({
      color: 0x8db6c2,
      transparent: true,
      opacity: 0.24,
      roughness: 0.12,
      metalness: 0.15,
      depthWrite: false,
    }),
  };
}

function addVehicleSeat(group, detail, mats, opts) {
  const { x, y, z, width, depth, backZ, backTop, headrest = 0, stripes = 1 } = opts;
  const cushionTop = y + 0.08;
  const backHeight = Math.max(0.2, backTop - cushionTop);
  addRoundedBox(group, detail, width, 0.16, depth, mats.seat, x, y, z, 0.065);
  addRoundedBox(group, detail, width, backHeight, 0.13, mats.seat, x, cushionTop + backHeight / 2, backZ, 0.06);
  if (detail >= 1) {
    for (const sx of [-1, 1]) {
      addRoundedBox(
        group,
        detail,
        width * 0.16,
        0.13,
        depth * 0.82,
        mats.seat,
        x + sx * width * 0.42,
        y + 0.065,
        z,
        0.035,
      );
    }
    for (let i = 0; i < stripes; i++) {
      const ox = stripes === 1 ? 0 : (i - (stripes - 1) / 2) * (width / Math.max(2, stripes));
      addRoundedBox(
        group,
        detail,
        width * (stripes === 1 ? 0.3 : 0.16),
        backHeight * 0.62,
        0.024,
        mats.seatAccent,
        x + ox,
        cushionTop + backHeight * 0.58,
        backZ + 0.074,
        0.018,
      );
    }
  }
  if (headrest > 0) {
    addRoundedBox(group, detail, width * 0.46, headrest, 0.12, mats.seat, x, backTop + headrest / 2 - 0.01, backZ - 0.015, 0.05);
  }
}

function addCabinMirror(group, detail, mats, opts) {
  const { x = 0, y, z, roofY, width = 0.27 } = opts;
  addRoundedBox(group, detail, width, 0.07, 0.04, mats.panel, x, y, z, 0.025);
  addRoundedBox(group, detail, width * 0.84, 0.046, 0.014, mats.mirror, x, y, z - 0.024, 0.012);
  addVehicleRod(group, [x, y + 0.03, z + 0.012], [x, roofY, z + 0.05], 0.011, mats.panel, detail);
}

function addGaugeCluster(group, detail, mats, opts) {
  const { x, y, faceZ, width = 0.36, height = 0.17, dialMat, dials } = opts;
  addRoundedBox(group, detail, width, height, 0.06, mats.panel, x, y, faceZ + 0.03, 0.03);
  for (const dial of dials) {
    const geo = new THREE.CylinderGeometry(dial.r, dial.r, 0.02, detail >= 2 ? 16 : 10);
    geo.rotateX(Math.PI / 2);
    const m = new THREE.Mesh(geo, dialMat);
    m.position.set(x + dial.dx, y + (dial.dy || 0), faceZ - 0.008);
    group.add(m);
    if (detail >= 1) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(dial.r, 0.008, 5, detail >= 2 ? 16 : 10), mats.panel);
      ring.position.set(x + dial.dx, y + (dial.dy || 0), faceZ - 0.02);
      group.add(ring);
    }
  }
}

function addCabinPedals(group, detail, mats, opts) {
  if (detail <= 0) return;
  const { x, y, z, spread = 0.1 } = opts;
  for (const ox of [-spread, 0, spread]) {
    addRoundedBox(group, detail, 0.07, 0.12, 0.025, mats.panel, x + ox, y, z, 0.02);
  }
}

function addCabinDoorCards(group, detail, mats, opts) {
  const { x, y, z, depth, height } = opts;
  for (const sx of [-1, 1]) {
    addRoundedBox(group, detail, 0.04, height, depth, mats.panel, sx * x, y, z, 0.025);
    if (detail >= 1) {
      addRoundedBox(
        group,
        detail,
        0.09,
        0.07,
        depth * 0.42,
        mats.seat,
        sx * (x - 0.055),
        y - height * 0.12,
        z - depth * 0.08,
        0.03,
      );
      addRoundedBox(group, detail, 0.02, 0.025, depth * 0.18, mats.mirror, sx * (x - 0.025), y + height * 0.18, z + depth * 0.18, 0.01);
    }
  }
}

function buildBuggy(group, detail = 1, bodyHex = 0xe8752a) {
  const low = detail <= 0;
  const high = detail >= 2;
  const bodyMat = new THREE.MeshStandardMaterial({ color: bodyHex, roughness: 0.45, metalness: 0.35 });
  group.userData.bodyMaterial = bodyMat;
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
  const cabin = createCabinMaterials(0x3d332c, bodyHex, 0x1b2122, 0x252a28);

  const addBox = (w, h, d, mat, x, y, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    group.add(m);
    return m;
  };

  addRoundedBox(group, detail, 1.84, 0.28, 3.38, darkMat, 0, 0.7, 0.03, 0.1);
  addTaperedPrism(group, bodyMat, 0, 0.78, 0.05, 1.98, 1.84, 3.42, 3.12, 0.46, 0.05, 0.02, -0.03);
  addTaperedPrism(group, bodyMat, 0, 1.15, 1.12, 1.68, 1.44, 1.06, 0.9, 0.18, 0.1, 0.01, 0.05);
  addRoundedBox(group, detail, 1.76, 0.24, 0.24, bodyMat, 0, 1.06, 1.66, 0.08);
  addRoundedBox(group, detail, 1.9, 0.18, 0.26, darkMat, 0, 0.84, 1.76, 0.07);
  addRoundedBox(group, detail, 1.9, 0.18, 0.26, darkMat, 0, 0.84, -1.7, 0.07);
  addRoundedBox(group, detail, 1.5, 0.05, 1.5, darkMat, 0, 1.25, -0.18, 0.025);
  for (const sx of [-1, 1]) {
    addRoundedBox(group, detail, 0.1, 0.2, 1.62, bodyMat, sx * 0.8, 1.34, -0.18, 0.04);
  }
  addRoundedBox(group, detail, 1.58, 0.2, 0.11, bodyMat, 0, 1.34, 0.555, 0.035);
  addRoundedBox(group, detail, 1.58, 0.2, 0.11, bodyMat, 0, 1.34, -0.94, 0.035);
  addTaperedPrism(group, glassMat, 0, 1.38, -0.2, 1.46, 1.14, 1.48, 1.1, 0.5, 0.015, 0.015, -0.08);
  addRoundedBox(group, detail, 1.32, 0.13, 1.2, bodyMat, 0, 1.91, -0.28, 0.06);
  if (!low) {
    for (const sx of [-1, 1]) {
      addVehicleRod(group, [sx * 0.84, 1.26, 0.62], [sx * 0.7, 1.94, 0.3], 0.042, darkMat, detail);
      addVehicleRod(group, [sx * 0.84, 1.28, -1.08], [sx * 0.7, 1.94, -0.86], 0.042, darkMat, detail);
      addVehicleRod(group, [sx * 0.7, 1.97, -0.86], [sx * 0.7, 1.97, 0.3], 0.045, darkMat, detail);
      addVehicleRod(group, [sx * 1.02, 0.82, -0.55], [sx * 1.02, 0.82, 0.55], 0.052, darkMat, detail);
    }
    addVehicleRod(group, [-0.64, 2.01, 0.33], [0.64, 2.01, 0.33], 0.035, darkMat, detail);
    for (let i = 0; i < 4; i++) {
      addRoundedBox(group, detail, 0.22, 0.14, 0.2, darkMat, -0.51 + i * 0.34, 2.08, 0.35, 0.04);
      addRoundedBox(group, detail, 0.17, 0.1, 0.05, lightMat, -0.51 + i * 0.34, 2.08, 0.465, 0.025);
    }
    for (const sx of [-1, 1]) {
      for (const wz of [1.28, -1.28]) {
        addVehicleFender(group, sx * 1.09, 0.64, wz, 0.72, 0.06, bodyMat, detail);
      }
    }
  }
  addRoundedBox(group, detail, 0.34, 0.18, 0.1, lightMat, 0.62, 1.16, 1.82, 0.055);
  addRoundedBox(group, detail, 0.34, 0.18, 0.1, lightMat, -0.62, 1.16, 1.82, 0.055);
  addRoundedBox(group, detail, 0.3, 0.14, 0.08, tailMat, 0.62, 1.12, -1.63, 0.045);
  addRoundedBox(group, detail, 0.3, 0.14, 0.08, tailMat, -0.62, 1.12, -1.63, 0.045);
  if (!low) {
    addVehicleRod(group, [-0.98, 1.44, 0.58], [-0.88, 1.52, 0.66], 0.026, darkMat, detail);
    addVehicleRod(group, [0.98, 1.44, 0.58], [0.88, 1.52, 0.66], 0.026, darkMat, detail);
    addRoundedBox(group, detail, 0.16, 0.12, 0.12, bodyMat, -1.0, 1.53, 0.67, 0.045);
    addRoundedBox(group, detail, 0.16, 0.12, 0.12, bodyMat, 1.0, 1.53, 0.67, 0.045);
  }
  addRoundedBox(group, detail, 0.88, 0.28, 0.88, darkMat, 0, 1.36, -1.45, 0.08);
  addRoundedBox(group, detail, 0.48, 0.45, 0.28, hubMat, 0, 1.36, -1.92, 0.07);
  addRoundedBox(group, detail, 1.22, 0.14, 0.24, darkMat, 0, 1.42, 0.38, 0.055);
  group.add(
    makeSteeringWheel(detail, darkMat, hubMat, {
      radius: 0.16,
      x: 0.34,
      y: 1.475,
      z: 0.1,
      tilt: 0.38,
      stalks: true,
    }),
  );
  addRoundedBox(group, detail, 1.32, 0.045, 1.38, cabin.carpet, 0, 1.267, -0.22, 0.03);
  addRoundedBox(group, detail, 0.16, 0.16, 0.66, cabin.panel, 0, 1.37, 0.08, 0.04);
  addVehicleRod(group, [0, 1.44, 0.14], [0, 1.57, 0.1], 0.018, cabin.panel, detail);
  addRoundedBox(group, detail, 0.075, 0.075, 0.075, cabin.seatAccent, 0, 1.59, 0.095, 0.035);
  addVehicleSeat(group, detail, cabin, {
    x: 0.34,
    y: 1.32,
    z: -0.27,
    width: 0.47,
    depth: 0.5,
    backZ: -0.54,
    backTop: 1.82,
  });
  addVehicleSeat(group, detail, cabin, {
    x: -0.34,
    y: 1.32,
    z: -0.27,
    width: 0.47,
    depth: 0.5,
    backZ: -0.54,
    backTop: 1.82,
  });
  addGaugeCluster(group, detail, cabin, {
    x: 0.34,
    y: 1.47,
    faceZ: 0.248,
    width: 0.38,
    height: 0.17,
    dialMat: lightMat,
    dials: [
      { dx: -0.115, r: 0.05 },
      { dx: 0.115, r: 0.05 },
    ],
  });
  addRoundedBox(group, detail, 0.2, 0.1, 0.05, cabin.panel, 0, 1.42, 0.285, 0.025);
  addRoundedBox(group, detail, 0.14, 0.05, 0.02, cabin.screen, 0, 1.43, 0.252, 0.012);
  addCabinMirror(group, detail, cabin, { y: 1.805, z: 0.31, roofY: 1.85 });
  addCabinPedals(group, detail, cabin, { x: 0.34, y: 1.3, z: 0.43 });

  if (high) {
    for (const sx of [-1, 1]) {
      addVehicleRod(group, [sx * 0.92, 0.66, 2.02], [sx * 0.92, 1.02, 2.02], 0.05, darkMat, detail);
      addRoundedBox(group, detail, 0.4, 0.3, 0.06, darkMat, sx * 0.98, 0.5, -2.0, 0.04);
    }
    addVehicleRod(group, [-0.98, 0.66, 2.02], [0.98, 0.66, 2.02], 0.055, darkMat, detail);
    addVehicleRod(group, [-0.98, 0.98, 2.02], [0.98, 0.98, 2.02], 0.055, darkMat, detail);
    addVehicleRod(group, [-0.5, 0.82, 2.02], [0.5, 0.82, 2.02], 0.04, darkMat, detail);
    addVehicleRod(group, [0, 0.66, 2.02], [0, 0.98, 2.02], 0.04, darkMat, detail);
    addRoundedBox(group, detail, 1.02, 0.06, 0.64, hubMat, 0, 0.64, 1.06, 0.03);
    addVehicleRod(group, [0.42, 0.76, -1.94], [0.42, 0.76, -2.38], 0.045, darkMat, detail);
    addVehicleRod(group, [-0.84, 1.94, -1.25], [-0.84, 2.58, -1.45], 0.018, darkMat, detail);
    addRoundedBox(group, detail, 0.2, 0.12, 0.3, hubMat, -0.84, 2.59, -1.47, 0.025);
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

function buildWagon(group, detail = 1, bodyHex = 0xd8d1b8) {
  const low = detail <= 0;
  const high = detail >= 2;
  const paintMat = new THREE.MeshStandardMaterial({ color: bodyHex, roughness: 0.55, metalness: 0.25 });
  group.userData.bodyMaterial = paintMat;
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
  const cabin = createCabinMaterials(0x54473a, bodyHex, 0x1d2325, 0x292a27);

  const addBox = (w, h, d, mat, x, y, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    group.add(m);
    return m;
  };

  addRoundedBox(group, detail, 1.76, 0.28, 4.2, trimMat, 0, 0.68, 0, 0.1);
  addRoundedBox(group, detail, 1.9, 0.5, 4.42, paintMat, 0, 1.02, 0, 0.16);
  addTaperedPrism(group, paintMat, 0, 1.26, 1.53, 1.68, 1.5, 1.36, 1.14, 0.17, 0.1, 0.015, 0.04);
  addTaperedPrism(group, glassMat, 0, 1.32, -0.49, 1.76, 1.54, 3.06, 2.6, 0.6, 0.025, 0.01, -0.23);
  addRoundedBox(group, detail, 1.64, 0.12, 2.68, paintMat, 0, 1.96, -0.72, 0.06);
  addRoundedBox(group, detail, 1.8, 0.56, 0.2, paintMat, 0, 1.61, -2.11, 0.07);
  addRoundedBox(group, detail, 1.4, 0.38, 0.05, glassMat, 0, 1.7, -2.225, 0.035);

  for (const sx of [-1, 1]) {
    if (!low) {
      addVehicleRod(group, [sx * 0.88, 1.34, 1.04], [sx * 0.76, 1.91, 0.6], 0.034, trimMat, detail);
      addVehicleRod(group, [sx * 0.88, 1.33, -0.26], [sx * 0.77, 1.92, -0.27], 0.034, trimMat, detail);
      addVehicleRod(group, [sx * 0.87, 1.33, -1.17], [sx * 0.77, 1.92, -1.2], 0.032, trimMat, detail);
      addVehicleRod(group, [sx * 0.86, 1.35, -1.98], [sx * 0.77, 1.93, -2.02], 0.046, paintMat, detail);
      addVehicleRod(group, [sx * 0.9, 1.35, 0.9], [sx * 0.9, 1.35, -1.95], 0.022, chromeMat, detail);
      addRoundedBox(group, detail, 0.06, 0.06, 2.72, chromeMat, sx * 0.64, 2.08, -0.66, 0.025);
      addBox(0.05, 0.07, 4.2, chromeMat, sx * 0.965, 1.0, 0);
      addBox(0.16, 0.05, 0.07, chromeMat, sx * 0.975, 1.3, 0.25);
      addBox(0.16, 0.05, 0.07, chromeMat, sx * 0.975, 1.3, -0.85);
      addBox(0.06, 0.12, 0.06, trimMat, sx * 0.98, 1.46, 0.98);
      addVehicleRod(group, [sx * 0.88, 1.48, 0.93], [sx * 1.0, 1.5, 0.95], 0.022, trimMat, detail);
      addRoundedBox(group, detail, 0.18, 0.12, 0.16, paintMat, sx * 1.04, 1.5, 0.95, 0.045);
      addRoundedBox(group, detail, 0.34, 0.34, 0.05, trimMat, sx * 0.98, 0.42, 0.72, 0.04);
      addRoundedBox(group, detail, 0.34, 0.34, 0.05, trimMat, sx * 0.98, 0.42, -2.22, 0.04);
    }
    addRoundedBox(group, detail, 0.1, 0.18, 2.95, trimMat, sx * 0.94, 0.77, 0, 0.04);
    if (!low) {
      for (const wz of [1.48, -1.48]) {
        addVehicleFender(group, sx * 1.04, 0.7, wz, 0.78, 0.072, paintMat, detail);
      }
    }
  }

  if (!low) {
    for (const rz of [-1.7, -0.65, 0.35]) {
      addRoundedBox(group, detail, 1.28, 0.055, 0.06, chromeMat, 0, 2.09, rz, 0.022);
    }
  }

  addRoundedBox(group, detail, 1.48, 0.34, 0.14, trimMat, 0, 1.12, 2.25, 0.06);
  if (!low) {
    for (const gy of [1.02, 1.12, 1.22]) {
      addRoundedBox(group, detail, 1.38, 0.04, 0.05, chromeMat, 0, gy, 2.34, 0.018);
    }
  }
  for (const hx of [-0.63, -0.3, 0.3, 0.63]) {
    addRoundedBox(group, detail, 0.28, 0.2, 0.08, lightMat, hx, 1.22, 2.34, 0.05);
  }
  for (const ix of [-0.85, 0.85]) {
    addRoundedBox(group, detail, 0.16, 0.12, 0.07, indicatorMat, ix, 1.0, 2.34, 0.035);
  }
  addRoundedBox(group, detail, 1.96, 0.18, 0.24, chromeMat, 0, 0.84, 2.35, 0.07);
  addBox(0.44, 0.13, 0.03, plateMat, 0, 0.84, 2.48);

  for (const tx of [-0.75, 0.75]) {
    addRoundedBox(group, detail, 0.22, 0.46, 0.08, tailMat, tx, 1.17, -2.23, 0.045);
  }
  addRoundedBox(group, detail, 1.96, 0.18, 0.24, chromeMat, 0, 0.84, -2.35, 0.07);
  addBox(0.44, 0.13, 0.03, plateMat, 0, 0.84, -2.48);
  addRoundedBox(group, detail, 1.42, 0.16, 0.22, trimMat, 0, 1.42, 0.72, 0.06);
  group.add(
    makeSteeringWheel(detail, trimMat, chromeMat, {
      radius: 0.17,
      x: 0.42,
      y: 1.495,
      z: 0.44,
      tilt: 0.36,
      stalks: true,
    }),
  );
  addRoundedBox(group, detail, 1.46, 0.045, 2.78, cabin.carpet, 0, 1.279, -0.55, 0.03);
  addCabinDoorCards(group, detail, cabin, { x: 0.785, y: 1.49, z: -0.55, depth: 2.35, height: 0.34 });
  addRoundedBox(group, detail, 0.22, 0.2, 0.94, cabin.panel, 0, 1.4, 0.02, 0.05);
  addVehicleRod(group, [0, 1.49, 0.3], [0, 1.6, 0.27], 0.018, cabin.panel, detail);
  addRoundedBox(group, detail, 0.075, 0.075, 0.075, chromeMat, 0, 1.62, 0.265, 0.035);
  addVehicleSeat(group, detail, cabin, {
    x: 0.42,
    y: 1.34,
    z: -0.16,
    width: 0.5,
    depth: 0.54,
    backZ: -0.5,
    backTop: 1.83,
  });
  addVehicleSeat(group, detail, cabin, {
    x: -0.42,
    y: 1.34,
    z: -0.16,
    width: 0.5,
    depth: 0.54,
    backZ: -0.5,
    backTop: 1.83,
  });
  addVehicleSeat(group, detail, cabin, {
    x: 0,
    y: 1.34,
    z: -1.32,
    width: 1.18,
    depth: 0.5,
    backZ: -1.63,
    backTop: 1.83,
    stripes: 3,
  });
  addGaugeCluster(group, detail, cabin, {
    x: 0.42,
    y: 1.49,
    faceZ: 0.585,
    width: 0.38,
    height: 0.17,
    dialMat: lightMat,
    dials: [
      { dx: -0.115, r: 0.05 },
      { dx: 0.115, r: 0.05 },
    ],
  });
  addRoundedBox(group, detail, 0.3, 0.17, 0.06, cabin.panel, 0, 1.42, 0.61, 0.03);
  addRoundedBox(group, detail, 0.2, 0.075, 0.02, cabin.screen, 0, 1.435, 0.572, 0.012);
  for (const sx of [-1, 1]) {
    addRoundedBox(group, detail, 0.12, 0.05, 0.03, trimMat, sx * 0.56, 1.47, 0.595, 0.02);
  }
  addRoundedBox(group, detail, 0.3, 0.035, 0.035, chromeMat, -0.42, 1.535, 0.595, 0.016);
  addCabinMirror(group, detail, cabin, { y: 1.83, z: 0.48, roofY: 1.9 });
  addCabinPedals(group, detail, cabin, { x: 0.42, y: 1.33, z: 0.8 });

  if (!low) {
    const badge = new THREE.Mesh(
      new THREE.PlaneGeometry(0.55, 0.2),
      new THREE.MeshBasicMaterial({ map: makeWagonBadgeTexture(), transparent: true, depthWrite: false }),
    );
    badge.position.set(0, 1.14, -2.225);
    badge.rotation.y = Math.PI;
    group.add(badge);
  }

  if (high) {
    for (const sx of [-1, 1]) {
      addRoundedBox(group, detail, 0.16, 0.05, 0.05, chromeMat, sx * 0.99, 1.44, 1.0, 0.02);
      addRoundedBox(group, detail, 0.04, 0.04, 2.7, chromeMat, sx * 0.86, 1.86, -0.45, 0.018);
      for (const hz of [0.35, -0.85]) {
        addRoundedBox(group, detail, 0.05, 0.05, 0.24, chromeMat, sx * 0.975, 1.3, hz, 0.02);
      }
      addRoundedBox(group, detail, 0.16, 0.1, 0.07, lightMat, sx * 0.72, 0.96, 2.36, 0.035);
      addRoundedBox(group, detail, 0.36, 0.36, 0.05, trimMat, sx * 0.98, 0.5, -1.98, 0.05);
      addRoundedBox(group, detail, 0.03, 0.07, 1.55, chromeMat, sx * 0.97, 0.9, -0.3, 0.018);
    }
    addRoundedBox(group, detail, 0.95, 0.26, 1.75, trimMat, 0, 2.25, -0.55, 0.1);
    addRoundedBox(group, detail, 0.99, 0.05, 0.08, chromeMat, 0, 2.395, -1.15, 0.02);
    addRoundedBox(group, detail, 0.99, 0.05, 0.08, chromeMat, 0, 2.395, 0.15, 0.02);
    addRoundedBox(group, detail, 0.08, 0.08, 0.55, chromeMat, 0.55, 0.6, -2.32, 0.03);
    addRoundedBox(group, detail, 0.12, 0.14, 0.3, trimMat, 0, 0.66, -2.44, 0.04);
    addVehicleRod(group, [-0.72, 2.05, -1.85], [-0.72, 2.82, -1.9], 0.014, trimMat, detail);
    addRoundedBox(group, detail, 0.44, 0.03, 0.04, trimMat, 0.05, 1.53, -2.258, 0.012);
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

function buildJeep(group, detail = 1, bodyHex = 0x4f6244) {
  const low = detail <= 0;
  const high = detail >= 2;
  const paintMat = new THREE.MeshStandardMaterial({ color: bodyHex, roughness: 0.52, metalness: 0.28 });
  group.userData.bodyMaterial = paintMat;
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x232829, roughness: 0.85, metalness: 0.18 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x9ca19a, roughness: 0.44, metalness: 0.7 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x1b3038,
    roughness: 0.18,
    metalness: 0.7,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
  });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x16181a, roughness: 0.95 });
  const hubMat = new THREE.MeshStandardMaterial({ color: 0x8f958f, roughness: 0.42, metalness: 0.66 });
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
  const cabin = createCabinMaterials(0x4a4337, bodyHex, 0x1c2223, 0x262a27);

  const addBox = (w, h, d, mat, x, y, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    group.add(m);
    return m;
  };

  addRoundedBox(group, detail, 1.7, 0.28, 3.86, trimMat, 0, 0.68, 0, 0.1);
  addRoundedBox(group, detail, 1.84, 0.5, 3.8, paintMat, 0, 1.02, -0.04, 0.14);
  addTaperedPrism(group, paintMat, 0, 1.3, 1.42, 1.58, 1.42, 1.2, 1.06, 0.22, 0.07, 0.02, 0.03);
  if (!low) {
    addRoundedBox(group, detail, 0.36, 0.035, 0.96, paintMat, 0, 1.425, 1.38, 0.016);
  }
  addRoundedBox(group, detail, 1.5, 0.48, 0.12, paintMat, 0, 1.17, 1.99, 0.05);
  if (!low) {
    for (let i = 0; i < 7; i++) {
      const gx = (i - 3) * 0.115;
      addRoundedBox(group, detail, 0.062, 0.24, 0.045, trimMat, gx, 1.23, 2.058, 0.018);
    }
  } else {
    addRoundedBox(group, detail, 0.72, 0.24, 0.045, trimMat, 0, 1.23, 2.058, 0.018);
  }

  const headGeo = new THREE.CylinderGeometry(0.145, 0.145, 0.07, low ? 10 : high ? 20 : 14);
  headGeo.rotateX(Math.PI / 2);
  for (const sx of [-1, 1]) {
    const head = new THREE.Mesh(headGeo, lightMat);
    head.position.set(sx * 0.58, 1.22, 2.07);
    group.add(head);
    if (!low) {
      const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.027, high ? 8 : 6, high ? 22 : 14), steelMat);
      bezel.position.set(sx * 0.58, 1.22, 2.092);
      group.add(bezel);
    }
    addRoundedBox(group, detail, 0.16, 0.075, 0.06, indicatorMat, sx * 0.58, 0.995, 2.06, 0.025);
  }

  addRoundedBox(group, detail, 1.98, 0.18, 0.24, trimMat, 0, 0.81, 2.17, 0.07);
  addBox(0.44, 0.13, 0.03, plateMat, 0, 0.82, 2.3);
  for (const sx of [-1, 1]) {
    addRoundedBox(group, detail, 0.08, 0.46, 1.12, paintMat, sx * 0.94, 1.34, 0.08, 0.035);
    addRoundedBox(group, detail, 0.12, 0.3, 1.42, paintMat, sx * 0.89, 1.42, -1.23, 0.05);
    addRoundedBox(group, detail, 0.16, 0.09, 1.25, trimMat, sx * 1.0, 0.62, 0, 0.04);
    if (!low) {
      for (const wz of [1.38, -1.38]) {
        addVehicleFender(group, sx * 1.04, 0.71, wz, 0.79, 0.075, paintMat, detail);
      }
      addRoundedBox(group, detail, 0.08, 0.05, 0.18, trimMat, sx * 0.975, 1.43, 0.38, 0.025);
      addRoundedBox(group, detail, 0.06, 0.09, 0.06, steelMat, sx * 0.97, 1.34, -0.35, 0.02);
      addRoundedBox(group, detail, 0.1, 0.065, 0.18, trimMat, sx * 0.69, 1.37, 1.78, 0.025);
      addRoundedBox(group, detail, 0.34, 0.32, 0.055, trimMat, sx * 0.98, 0.47, -1.92, 0.04);
      addVehicleRod(group, [sx * 0.76, 1.52, 0.72], [sx * 1.06, 1.62, 0.61], 0.022, trimMat, detail);
      addRoundedBox(group, detail, 0.17, 0.13, 0.08, trimMat, sx * 1.1, 1.66, 0.59, 0.045);
    }
  }

  addRoundedBox(group, detail, 1.64, 0.48, 0.12, paintMat, 0, 1.42, -1.97, 0.045);
  for (const sx of [-1, 1]) {
    addRoundedBox(group, detail, 0.12, 0.26, 0.07, tailMat, sx * 0.85, 1.14, -1.985, 0.035);
    if (!low) {
      addRoundedBox(group, detail, 0.08, 0.1, 0.06, steelMat, sx * 0.76, 1.56, -2.02, 0.025);
    }
  }
  addRoundedBox(group, detail, 1.98, 0.18, 0.22, trimMat, 0, 0.81, -2.08, 0.07);
  addBox(0.44, 0.13, 0.03, plateMat, 0, 0.82, -2.18);

  const spareTireGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.22, low ? 12 : high ? 24 : 16);
  spareTireGeo.rotateX(Math.PI / 2);
  const spareTire = new THREE.Mesh(spareTireGeo, tireMat);
  spareTire.position.set(0, 1.36, -2.17);
  group.add(spareTire);
  const spareHubGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.24, low ? 8 : high ? 16 : 12);
  spareHubGeo.rotateX(Math.PI / 2);
  const spareHub = new THREE.Mesh(spareHubGeo, hubMat);
  spareHub.position.set(0, 1.36, -2.185);
  group.add(spareHub);
  if (!low) {
    const spareTreadGeo = new THREE.BoxGeometry(0.12, 0.18, 0.26);
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * TAU;
      const t = new THREE.Mesh(spareTreadGeo, tireMat);
      t.position.set(Math.cos(ang) * 0.36, 1.36 + Math.sin(ang) * 0.36, -2.17);
      t.rotation.z = ang;
      group.add(t);
    }
  }
  if (high) {
    const spareRing = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.03, 6, 18), steelMat);
    spareRing.position.set(0, 1.36, -2.31);
    group.add(spareRing);
  }

  addRoundedBox(group, detail, 1.5, 0.045, 2.45, cabin.carpet, 0, 1.275, -0.55, 0.03);
  addRoundedBox(group, detail, 1.5, 0.34, 0.24, cabin.panel, 0, 1.44, 0.58, 0.05);
  addCabinDoorCards(group, detail, cabin, { x: 0.79, y: 1.47, z: 0.05, depth: 1.12, height: 0.3 });
  group.add(
    makeSteeringWheel(detail, trimMat, steelMat, {
      radius: 0.17,
      x: 0.4,
      y: 1.56,
      z: 0.34,
      tilt: 0.36,
      stalks: true,
    }),
  );
  addVehicleSeat(group, detail, cabin, {
    x: 0.4,
    y: 1.33,
    z: -0.16,
    width: 0.48,
    depth: 0.5,
    backZ: -0.45,
    backTop: 1.88,
  });
  addVehicleSeat(group, detail, cabin, {
    x: -0.4,
    y: 1.33,
    z: -0.16,
    width: 0.48,
    depth: 0.5,
    backZ: -0.45,
    backTop: 1.88,
  });
  addVehicleSeat(group, detail, cabin, {
    x: 0,
    y: 1.33,
    z: -1.18,
    width: 1.14,
    depth: 0.48,
    backZ: -1.48,
    backTop: 1.84,
    stripes: 3,
  });
  addGaugeCluster(group, detail, cabin, {
    x: 0.4,
    y: 1.54,
    faceZ: 0.43,
    width: 0.38,
    height: 0.17,
    dialMat: lightMat,
    dials: [
      { dx: -0.115, r: 0.05 },
      { dx: 0.115, r: 0.05 },
    ],
  });
  addRoundedBox(group, detail, 0.28, 0.17, 0.06, cabin.panel, 0, 1.52, 0.425, 0.03);
  addRoundedBox(group, detail, 0.2, 0.075, 0.02, cabin.screen, 0, 1.533, 0.392, 0.012);
  addCabinMirror(group, detail, cabin, { y: 1.85, z: 0.5, roofY: 2.03 });
  addCabinPedals(group, detail, cabin, { x: 0.4, y: 1.31, z: 0.68 });

  const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.55, 0.03), glassMat);
  windshield.position.set(0, 1.78, 0.66);
  windshield.rotation.x = -0.42;
  group.add(windshield);
  for (const sx of [-1, 1]) {
    addVehicleRod(group, [sx * 0.73, 1.5, 0.79], [sx * 0.71, 2.06, 0.53], 0.045, paintMat, detail);
  }
  addVehicleRod(group, [-0.71, 2.06, 0.53], [0.71, 2.06, 0.53], 0.045, paintMat, detail);
  addVehicleRod(group, [-0.73, 1.5, 0.79], [0.73, 1.5, 0.79], 0.04, trimMat, detail);
  if (!low) {
    for (const sx of [-1, 1]) {
      addVehicleRod(group, [sx * 0.34, 1.59, 0.765], [sx * 0.16, 1.77, 0.67], 0.014, trimMat, detail);
    }
  }

  for (const sx of [-1, 1]) {
    addVehicleRod(group, [sx * 0.78, 1.3, -0.55], [sx * 0.76, 2.18, -0.58], 0.06, trimMat, detail);
    addVehicleRod(group, [sx * 0.76, 2.18, -0.58], [sx * 0.78, 1.34, -1.82], 0.055, trimMat, detail);
  }
  addVehicleRod(group, [-0.76, 2.18, -0.58], [0.76, 2.18, -0.58], 0.06, trimMat, detail);
  if (high) {
    addRoundedBox(group, detail, 0.28, 0.13, 0.13, trimMat, 0, 2.18, -0.58, 0.035);
  }

  if (!low) {
    addBox(0.42, 0.03, 0.035, trimMat, 0.05, 1.52, -2.035);
    addRoundedBox(group, detail, 0.12, 0.1, 0.5, steelMat, -0.6, 0.76, -2.14, 0.035);
  }
  const fuelCapGeo = new THREE.CylinderGeometry(0.075, 0.075, 0.03, high ? 14 : 8);
  fuelCapGeo.rotateZ(Math.PI / 2);
  const fuelCap = new THREE.Mesh(fuelCapGeo, steelMat);
  fuelCap.position.set(-0.94, 1.12, -1.16);
  group.add(fuelCap);
  if (high) {
    addVehicleRod(group, [-0.88, 1.38, 1.02], [-0.93, 2.32, 0.9], 0.014, trimMat, detail);
    for (const sx of [-1, 1]) {
      addRoundedBox(group, detail, 0.11, 0.12, 0.08, steelMat, sx * 0.55, 0.78, 2.3, 0.03);
    }
    for (const sx of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        addRoundedBox(group, detail, 0.24, 0.025, 0.055, trimMat, sx * 0.4, 1.43, 1.22 + i * 0.13, 0.012);
      }
    }
  }

  const tireSeg = low ? 12 : high ? 28 : 18;
  const hubSeg = low ? 8 : high ? 16 : 12;
  const treadCount = low ? 4 : high ? 10 : 7;
  const tireGeo = new THREE.CylinderGeometry(0.7, 0.7, 0.58, tireSeg);
  tireGeo.rotateZ(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.6, hubSeg);
  hubGeo.rotateZ(Math.PI / 2);
  const treadGeo = new THREE.BoxGeometry(0.62, 0.1, 0.36);
  const rimGeo = high ? new THREE.TorusGeometry(0.44, 0.035, 6, 20) : null;
  if (rimGeo) rimGeo.rotateY(Math.PI / 2);
  const positions = [
    [-1.04, 0.7, 1.38, true],
    [1.04, 0.7, 1.38, true],
    [-1.04, 0.7, -1.38, false],
    [1.04, 0.7, -1.38, false],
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
        rim.position.x = side * 0.292;
        spin.add(rim);
      }
    }
    steerGroup.add(spin);
    group.add(steerGroup);
    wheels.push({ steer: steerGroup, spin, front, baseX: x, baseY: y, baseZ: z, suspY: 0 });
  }
}

function buildPickup(group, detail = 1, bodyHex = 0x2f6f8a) {
  const low = detail <= 0;
  const high = detail >= 2;
  const paintMat = new THREE.MeshStandardMaterial({ color: bodyHex, roughness: 0.5, metalness: 0.3 });
  group.userData.bodyMaterial = paintMat;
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
  const cabin = createCabinMaterials(0x454a43, bodyHex, 0x1a2022, 0x232827);

  const addBox = (w, h, d, mat, x, y, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    group.add(m);
    return m;
  };

  addRoundedBox(group, detail, 1.84, 0.28, 4.28, trimMat, 0, 0.68, 0, 0.1);
  addRoundedBox(group, detail, 1.94, 0.48, 4.36, paintMat, 0, 1.02, 0, 0.16);
  addTaperedPrism(group, paintMat, 0, 1.25, 1.45, 1.64, 1.46, 1.58, 1.34, 0.19, 0.105, 0.015, 0.04);
  addRoundedBox(group, detail, 1.88, 0.18, 1.68, paintMat, 0, 1.29, 0.14, 0.08);
  for (const sx of [-1, 1]) {
    addRoundedBox(group, detail, 0.12, 0.22, 1.56, paintMat, sx * 0.88, 1.46, 0.14, 0.05);
  }
  addRoundedBox(group, detail, 1.76, 0.22, 0.1, paintMat, 0, 1.46, 0.93, 0.05);
  addRoundedBox(group, detail, 1.76, 0.22, 0.1, paintMat, 0, 1.46, -0.65, 0.05);
  addTaperedPrism(group, glassMat, 0, 1.55, 0.14, 1.78, 1.58, 1.58, 1.22, 0.48, 0.02, 0.005, -0.06);
  addRoundedBox(group, detail, 1.66, 0.12, 1.34, paintMat, 0, 2.08, 0.06, 0.06);
  if (!low) {
    for (const sx of [-1, 1]) {
      addVehicleRod(group, [sx * 0.87, 1.56, 0.9], [sx * 0.77, 2.02, 0.67], 0.036, trimMat, detail);
      addVehicleRod(group, [sx * 0.86, 1.56, -0.62], [sx * 0.78, 2.02, -0.52], 0.04, paintMat, detail);
      addVehicleRod(group, [sx * 0.92, 1.57, 0.88], [sx * 0.92, 1.57, -0.62], 0.024, chromeMat, detail);
      addRoundedBox(group, detail, 0.05, 0.08, 0.24, trimMat, sx * 0.955, 1.42, 0.22, 0.02);
      addRoundedBox(group, detail, 0.04, 0.05, 0.18, chromeMat, sx * 0.962, 1.42, 0.22, 0.02);
    }
  }
  addRoundedBox(group, detail, 1.8, 0.08, 1.86, trimMat, 0, 1.34, -1.5, 0.03);
  for (const sx of [-1, 1]) {
    addRoundedBox(group, detail, 0.12, 0.4, 1.86, paintMat, sx * 0.89, 1.55, -1.5, 0.055);
    addRoundedBox(group, detail, 0.14, 0.06, 1.88, trimMat, sx * 0.89, 1.78, -1.5, 0.025);
  }
  addRoundedBox(group, detail, 1.74, 0.38, 0.11, paintMat, 0, 1.54, -0.63, 0.055);
  addRoundedBox(group, detail, 1.74, 0.42, 0.11, paintMat, 0, 1.55, -2.37, 0.06);
  addRoundedBox(group, detail, 0.52, 0.05, 0.04, chromeMat, 0, 1.66, -2.44, 0.02);
  addRoundedBox(group, detail, 0.88, 0.32, 0.12, trimMat, 0, 1.1, 2.24, 0.06);
  addRoundedBox(group, detail, 2.0, 0.18, 0.26, chromeMat, 0, 0.82, 2.32, 0.075);
  addRoundedBox(group, detail, 1.98, 0.18, 0.24, chromeMat, 0, 0.82, -2.38, 0.075);
  addBox(0.44, 0.13, 0.03, plateMat, 0, 0.84, 2.47);
  addBox(0.44, 0.13, 0.03, plateMat, 0, 0.84, -2.52);

  for (const hx of [-0.6, 0.6]) {
    addRoundedBox(group, detail, 0.32, 0.2, 0.08, lightMat, hx, 1.18, 2.25, 0.05);
  }
  for (const ix of [-0.88, 0.88]) {
    addRoundedBox(group, detail, 0.16, 0.12, 0.07, indicatorMat, ix, 1.0, 2.25, 0.035);
  }
  for (const tx of [-0.78, 0.78]) {
    addRoundedBox(group, detail, 0.18, 0.36, 0.06, tailMat, tx, 1.5, -2.44, 0.04);
  }

  for (const sx of [-1, 1]) {
    if (!low) {
      for (const wz of [1.55, -1.55]) {
        addVehicleFender(group, sx * 1.05, 0.72, wz, 0.8, 0.075, paintMat, detail);
      }
    }
    addRoundedBox(group, detail, 0.14, 0.08, 1.5, chromeMat, sx * 1.02, 0.7, 0, 0.035);
    addVehicleRod(group, [sx * 0.9, 1.57, 0.82], [sx * 1.05, 1.64, 0.88], 0.024, trimMat, detail);
    addRoundedBox(group, detail, 0.18, 0.12, 0.14, paintMat, sx * 1.09, 1.65, 0.9, 0.045);
  }

  if (!low) {
    addVehicleRod(group, [-0.9, 0.7, 2.45], [0.9, 0.7, 2.45], 0.052, trimMat, detail);
    addVehicleRod(group, [-0.9, 1.0, 2.45], [0.9, 1.0, 2.45], 0.052, trimMat, detail);
    for (const bx of [-0.8, 0, 0.8]) {
      addVehicleRod(group, [bx, 0.7, 2.45], [bx, 1.02, 2.45], 0.044, trimMat, detail);
    }
    for (const sx of [-1, 1]) {
      addRoundedBox(group, detail, 0.05, 0.06, 4.1, chromeMat, sx * 0.985, 1.0, 0, 0.022);
      addRoundedBox(group, detail, 0.16, 0.05, 0.07, chromeMat, sx * 0.985, 1.26, 0.25, 0.02);
      addRoundedBox(group, detail, 0.16, 0.05, 0.07, chromeMat, sx * 0.985, 1.26, -0.65, 0.02);
    }
    for (const gy of [1.04, 1.14, 1.24]) {
      addRoundedBox(group, detail, 0.76, 0.04, 0.05, chromeMat, 0, gy, 2.31, 0.018);
    }
  }

  addRoundedBox(group, detail, 1.48, 0.16, 0.22, trimMat, 0, 1.46, 0.72, 0.06);
  group.add(
    makeSteeringWheel(detail, trimMat, chromeMat, {
      radius: 0.17,
      x: 0.42,
      y: 1.6,
      z: 0.44,
      tilt: 0.36,
      stalks: true,
    }),
  );
  addRoundedBox(group, detail, 1.5, 0.045, 1.34, cabin.carpet, 0, 1.37, -0.03, 0.03);
  addCabinDoorCards(group, detail, cabin, { x: 0.8, y: 1.49, z: 0.08, depth: 1.25, height: 0.26 });
  addRoundedBox(group, detail, 0.23, 0.18, 0.86, cabin.panel, 0, 1.486, 0.06, 0.045);
  addVehicleRod(group, [0, 1.58, 0.28], [0, 1.7, 0.25], 0.018, cabin.panel, detail);
  addRoundedBox(group, detail, 0.075, 0.075, 0.075, chromeMat, 0, 1.725, 0.245, 0.035);
  addVehicleSeat(group, detail, cabin, {
    x: 0.42,
    y: 1.47,
    z: -0.2,
    width: 0.48,
    depth: 0.52,
    backZ: -0.5,
    backTop: 1.92,
  });
  addVehicleSeat(group, detail, cabin, {
    x: -0.42,
    y: 1.47,
    z: -0.2,
    width: 0.48,
    depth: 0.52,
    backZ: -0.5,
    backTop: 1.92,
  });
  addGaugeCluster(group, detail, cabin, {
    x: 0.42,
    y: 1.54,
    faceZ: 0.59,
    width: 0.38,
    height: 0.17,
    dialMat: lightMat,
    dials: [
      { dx: -0.115, r: 0.05 },
      { dx: 0.115, r: 0.05 },
    ],
  });
  addRoundedBox(group, detail, 0.3, 0.17, 0.06, cabin.panel, 0, 1.5, 0.62, 0.03);
  addRoundedBox(group, detail, 0.2, 0.075, 0.02, cabin.screen, 0, 1.515, 0.582, 0.012);
  for (const sx of [-1, 1]) {
    addRoundedBox(group, detail, 0.12, 0.05, 0.03, trimMat, sx * 0.56, 1.53, 0.605, 0.02);
  }
  addRoundedBox(group, detail, 0.3, 0.035, 0.035, chromeMat, -0.42, 1.58, 0.605, 0.016);
  addCabinMirror(group, detail, cabin, { y: 1.89, z: 0.55, roofY: 2.02 });
  addCabinPedals(group, detail, cabin, { x: 0.42, y: 1.46, z: 0.61 });
  addRoundedBox(group, detail, 1.5, 0.27, 0.06, cabin.panel, 0, 1.51, -0.54, 0.03);
  addRoundedBox(group, detail, 1.28, 0.32, 0.025, cabin.glassTint, 0, 1.81, -0.535, 0.02);
  for (const sx of [-1, 1]) {
    addRoundedBox(group, detail, 0.1, 0.38, 0.05, cabin.panel, sx * 0.69, 1.82, -0.535, 0.02);
  }
  addRoundedBox(group, detail, 1.5, 0.06, 0.05, cabin.panel, 0, 1.99, -0.535, 0.02);

  if (high) {
    for (const sx of [-1, 1]) {
      addVehicleRod(group, [sx * 0.79, 1.36, -0.92], [sx * 0.67, 2.3, -0.82], 0.055, trimMat, detail);
      addVehicleRod(group, [sx * 0.92, 1.82, -0.66], [sx * 0.92, 1.82, -2.4], 0.03, chromeMat, detail);
      addVehicleRod(group, [sx * 0.92, 1.82, -2.4], [sx * 0.92, 1.36, -2.42], 0.03, chromeMat, detail);
      addVehicleRod(group, [sx * 0.66, 2.2, 0.64], [sx * 0.66, 2.2, -0.96], 0.028, chromeMat, detail);
      addVehicleRod(group, [sx * 0.74, 2.16, 0.45], [sx * 0.66, 2.2, 0.45], 0.022, chromeMat, detail);
      addRoundedBox(group, detail, 0.32, 0.4, 0.05, trimMat, sx * 1.0, 0.42, -2.31, 0.04);
      addRoundedBox(group, detail, 0.16, 0.1, 0.07, lightMat, sx * 0.72, 0.96, 2.36, 0.035);
    }
    addVehicleRod(group, [-0.67, 2.3, -0.82], [0.67, 2.3, -0.82], 0.055, trimMat, detail);
    for (const rz of [-0.78, -0.14, 0.5]) {
      addVehicleRod(group, [-0.66, 2.2, rz], [0.66, 2.2, rz], 0.025, chromeMat, detail);
    }
    for (const lx of [-0.46, 0, 0.46]) {
      addRoundedBox(group, detail, 0.2, 0.15, 0.16, trimMat, lx, 2.34, -0.78, 0.04);
      addRoundedBox(group, detail, 0.15, 0.11, 0.05, lightMat, lx, 2.34, -0.695, 0.025);
    }
    for (const sx of [-1, 1]) {
      addRoundedBox(group, detail, 0.2, 0.16, 0.12, trimMat, sx * 0.55, 0.93, 2.52, 0.045);
      addRoundedBox(group, detail, 0.15, 0.11, 0.05, lightMat, sx * 0.55, 0.93, 2.585, 0.025);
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
    cockpit: { x: 0.34, y: 1.72, z: -0.4 },
    hood: { x: 0, y: 1.58, z: 1.12 },
    bodyColor: 0xe8752a,
    trailerHitchZ: -2.24,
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
    bodyColor: 0xd8d1b8,
    trailerHitchZ: -2.64,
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
    bodyColor: 0x2f6f8a,
    crate: { x: 0, y: 2.15, z: -1.5 },
    build: buildPickup,
  },
  jeep: {
    id: 'jeep',
    name: 'JEEP',
    tag: 'Klasik 4x4 · dengeli',
    price: 1000,
    stats: {
      maxSpeed: 36,
      handMax: 15,
      accel: 13,
      gripBase: 8.1,
      gripDrift: 2.0,
      handGrip: 2.05,
      turn: 2.65,
      driftMin: 25,
      driftMax: 37,
      cargoPenalty: 0.055,
      radius: 1.82,
      wheelRadius: 0.7,
    },
    shadow: { w: 5.8, d: 8.0 },
    cockpit: { x: 0.4, y: 1.76, z: -0.05 },
    hood: { x: 0, y: 1.55, z: 1.1 },
    bodyColor: 0x4f6244,
    crate: { x: 0, y: 2.96, z: -0.55 },
    trailerHitchZ: -2.3,
    build: buildJeep,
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

const COLOR_KEY = 'offroad-expedition-colors';
const COLOR_OPTIONS = [
  { id: 'default', name: 'Orijinal' },
  { id: 'red', name: 'Kırmızı', hex: 0xc63b32 },
  { id: 'blue', name: 'Mavi', hex: 0x2f5fae },
  { id: 'green', name: 'Yeşil', hex: 0x3f7a4a },
  { id: 'yellow', name: 'Sarı', hex: 0xd9a72e },
  { id: 'purple', name: 'Mor', hex: 0x7a4fb0 },
  { id: 'white', name: 'Beyaz', hex: 0xe4e6df },
  { id: 'black', name: 'Siyah', hex: 0x2c3133 },
];
const vehicleColorIds = {};
for (const id of Object.keys(VEHICLES)) vehicleColorIds[id] = 'default';
try {
  const raw = localStorage.getItem(COLOR_KEY);
  if (raw !== null) {
    const stored = JSON.parse(raw);
    for (const id of Object.keys(VEHICLES)) {
      const colorId = stored && stored[id];
      if (COLOR_OPTIONS.some((opt) => opt.id === colorId)) vehicleColorIds[id] = colorId;
    }
  }
} catch (err) {
  void err;
}

function getVehicleColorHex(spec = car.spec) {
  const target = spec || VEHICLES.buggy;
  const colorId = vehicleColorIds[target.id] || 'default';
  const opt = COLOR_OPTIONS.find((o) => o.id === colorId);
  return opt && opt.hex != null ? opt.hex : target.bodyColor;
}

function saveVehicleColors() {
  try {
    localStorage.setItem(COLOR_KEY, JSON.stringify(vehicleColorIds));
  } catch (err) {
    void err;
  }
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
initialVehicle.build(carGroup, carDetail, getVehicleColorHex(initialVehicle));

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
  vehicleGeometryCache.clear();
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

function refreshColorButtons() {
  const spec = car.spec || VEHICLES.buggy;
  const selectedId = vehicleColorIds[spec.id] || 'default';
  const markup = COLOR_OPTIONS.map((opt) => {
    const hex = opt.hex != null ? opt.hex : spec.bodyColor;
    const selected = opt.id === selectedId;
    return `<button class="color-swatch${selected ? ' selected' : ''}" data-car-color="${opt.id}" type="button" title="${opt.name}" aria-label="${opt.name}" aria-pressed="${selected}" style="--swatch:#${hex.toString(16).padStart(6, '0')}"></button>`;
  }).join('');
  for (const panel of document.querySelectorAll('[data-color-panel]')) panel.innerHTML = markup;
  const active = COLOR_OPTIONS.find((opt) => opt.id === selectedId);
  for (const label of document.querySelectorAll('[data-color-name]')) label.textContent = active ? active.name : 'Orijinal';
}

function setVehicleColor(colorId) {
  const opt = COLOR_OPTIONS.find((o) => o.id === colorId);
  const spec = car.spec;
  if (!opt || !spec) return;
  vehicleColorIds[spec.id] = opt.id;
  saveVehicleColors();
  const bodyMat = carGroup.userData.bodyMaterial;
  if (bodyMat) bodyMat.color.setHex(getVehicleColorHex(spec));
  refreshColorButtons();
  audio.click();
  toast(`${spec.name} · ${opt.name}`, 1200);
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
  refreshColorButtons();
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

function applyTrailerSetting(enabled, announce = true) {
  trailerEnabled = !!enabled;
  if (dom.toggleTrailer) dom.toggleTrailer.checked = trailerEnabled;
  try {
    localStorage.setItem(TRAILER_KEY, trailerEnabled ? '1' : '0');
  } catch (err) {
    void err;
  }
  if (crateOnVehicle()) attachCrateToCar(car.spec);
  if (announce) toast(trailerEnabled ? 'Römork açık' : 'Römork kapalı', 1300);
}

function applyDetailSetting(enabled, announce = true) {
  detailReductionEnabled = !!enabled;
  if (dom.toggleDetail) dom.toggleDetail.checked = detailReductionEnabled;
  try {
    localStorage.setItem(DETAIL_KEY, detailReductionEnabled ? '1' : '0');
  } catch (err) {
    void err;
  }
  updateDistanceDetail();
  if (announce) {
    toast(detailReductionEnabled ? 'Uzak detay azaltma açık' : 'Uzak detay azaltma kapalı', 1300);
  }
}

let fpsFrames = 0;
let fpsElapsed = 0;

function applyFpsSetting(enabled, announce = true) {
  fpsMeterEnabled = !!enabled;
  if (dom.toggleFps) dom.toggleFps.checked = fpsMeterEnabled;
  if (dom.fpsMeter) dom.fpsMeter.classList.toggle('hidden', !fpsMeterEnabled);
  if (dom.fpsValue) dom.fpsValue.textContent = '--';
  fpsFrames = 0;
  fpsElapsed = 0;
  try {
    localStorage.setItem(FPS_KEY, fpsMeterEnabled ? '1' : '0');
  } catch (err) {
    void err;
  }
  if (announce) toast(fpsMeterEnabled ? 'FPS göstergesi açık' : 'FPS göstergesi kapalı', 1300);
}

function applyCinematicSetting(enabled, announce = true) {
  cinematicEnabled = !!enabled;
  if (dom.toggleCinematic) dom.toggleCinematic.checked = cinematicEnabled;
  try {
    localStorage.setItem(CINEMATIC_KEY, cinematicEnabled ? '1' : '0');
  } catch (err) {
    void err;
  }
  if (!cinematicEnabled && cinematic.active) endCinematic();
  if (announce) {
    toast(cinematicEnabled ? 'Sinematik kamera açık' : 'Sinematik kamera kapalı', 1300);
  }
}

function syncMotionBlurStrengthControl() {
  if (dom.motionBlurStrength) {
    dom.motionBlurStrength.value = String(motionBlurStrength);
    dom.motionBlurStrength.disabled = !motionBlurEnabled;
    dom.motionBlurStrength.style.setProperty('--fill', `${(motionBlurStrength / MOTION_BLUR_STRENGTH_MAX) * 100}%`);
  }
  if (dom.motionBlurStrengthValue) dom.motionBlurStrengthValue.textContent = `%${motionBlurStrength}`;
  if (dom.motionBlurStrengthField) dom.motionBlurStrengthField.classList.toggle('is-disabled', !motionBlurEnabled);
}

function applyMotionBlurStrength(value, persist = true) {
  const parsed = Number(value);
  motionBlurStrength = Number.isFinite(parsed)
    ? clamp(
        Math.round(parsed / MOTION_BLUR_STRENGTH_STEP) * MOTION_BLUR_STRENGTH_STEP,
        0,
        MOTION_BLUR_STRENGTH_MAX,
      )
    : MOTION_BLUR_STRENGTH_DEFAULT;
  syncMotionBlurStrengthControl();
  if (persist) {
    try {
      localStorage.setItem(MOTION_BLUR_STRENGTH_KEY, String(motionBlurStrength));
    } catch (err) {
      void err;
    }
  }
  resetMotionBlurHistory();
}

function applyMotionBlurSetting(enabled, announce = true) {
  motionBlurEnabled = !!enabled;
  if (dom.toggleMotionBlur) dom.toggleMotionBlur.checked = motionBlurEnabled;
  try {
    localStorage.setItem(MOTION_BLUR_KEY, motionBlurEnabled ? '1' : '0');
  } catch (err) {
    void err;
  }
  syncMotionBlurStrengthControl();
  resetMotionBlurHistory();
  if (announce) {
    toast(motionBlurEnabled ? 'Hareket bulanıklığı açık' : 'Hareket bulanıklığı kapalı', 1300);
  }
}

function applyQuality(id, announce = false) {
  const q = QUALITY_PRESETS[id];
  if (!q) return;
  qualityId = id;

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.maxPixelRatio));
  renderer.setSize(window.innerWidth, window.innerHeight);
  syncMotionBlurTarget();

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

  for (const mesh of bushMeshes) {
    mesh.count = Math.max(0, Math.round(mesh.userData.baseCount * q.bushes));
  }
  puddlesQualityEnabled = q.puddles;
  updateDistanceDetail();
  if (clouds) clouds.visible = q.clouds;
  if (tireTrackMesh && tireTrackMesh.visible !== !!q.tireTracks) {
    tireTrackMesh.visible = !!q.tireTracks;
    if (q.tireTracks) clearTireTracks();
    else resetTireTrackAnchors();
  }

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
const TRAILER_BED_Z = -1.9;
const TRAILER_CRATE_Y = 1.64;

function crateOnVehicle() {
  return crateGroup.parent === carGroup || crateGroup.parent === trailerGroup;
}

function detachTrailerFromCar() {
  if (trailerGroup.parent) trailerGroup.parent.remove(trailerGroup);
  trailer.attached = false;
  trailerGroup.visible = false;
}

function detachCrateFromCar() {
  if (!crateOnVehicle()) return false;
  if (crateGroup.parent) crateGroup.parent.remove(crateGroup);
  detachTrailerFromCar();
  return true;
}

function attachCrateToCar(spec = car.spec) {
  if (crateGroup.parent) crateGroup.parent.remove(crateGroup);
  detachTrailerFromCar();
  if (trailerEnabled && spec && spec.id !== 'pickup') {
    const hitchZ = Number.isFinite(spec.trailerHitchZ) ? spec.trailerHitchZ : -2.35;
    trailer.hitchZ = hitchZ;
    trailer.attached = true;
    scene.add(trailerGroup);
    resetTrailerPose();
    trailerGroup.visible = true;
    trailerGroup.add(crateGroup);
    crateGroup.position.set(0, TRAILER_CRATE_Y, TRAILER_BED_Z);
    crateGroup.rotation.set(0, 0, 0);
    return;
  }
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
  const carrying = detachCrateFromCar();
  disposeCarGroup();
  wheels.length = 0;
  spec.build(carGroup, carDetail, getVehicleColorHex(spec));
  enableCarShadows();
  resetTireTrackAnchors();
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
  const carrying = detachCrateFromCar();
  disposeCarGroup();
  wheels.length = 0;
  car.spec.build(carGroup, carDetail, getVehicleColorHex(car.spec));
  enableCarShadows();
  resetTireTrackAnchors();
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

const TIRE_TRACK_WHEELS = 4;
const TIRE_TRACK_SLOTS = 2400;
const TIRE_TRACK_SPACING = 0.34;
const TIRE_TRACK_WIDTH = 0.36;
const TIRE_TRACK_LIFT = 0.09;
const tireTrackPositions = new Float32Array(TIRE_TRACK_WHEELS * TIRE_TRACK_SLOTS * 6 * 3);
const tireTrackUvs = new Float32Array(TIRE_TRACK_WHEELS * TIRE_TRACK_SLOTS * 6 * 2);
for (let i = 1; i < tireTrackPositions.length; i += 3) tireTrackPositions[i] = -1000;

function makeTireTrackTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 128;
  const g = canvas.getContext('2d');
  g.fillStyle = 'rgba(27, 19, 14, 0.82)';
  g.fillRect(7, 0, 50, 128);
  g.globalCompositeOperation = 'destination-out';
  for (let y = -8; y < 136; y += 16) {
    g.beginPath();
    g.moveTo(6, y + 2);
    g.lineTo(32, y + 10);
    g.lineTo(58, y + 2);
    g.lineTo(58, y + 7);
    g.lineTo(32, y + 15);
    g.lineTo(6, y + 7);
    g.closePath();
    g.fillStyle = 'rgba(0, 0, 0, 0.48)';
    g.fill();
  }
  g.fillStyle = 'rgba(0, 0, 0, 0.32)';
  g.fillRect(30, 0, 4, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  return tex;
}

const tireTrackGeo = new THREE.BufferGeometry();
const tireTrackPosAttr = new THREE.BufferAttribute(tireTrackPositions, 3);
const tireTrackUvAttr = new THREE.BufferAttribute(tireTrackUvs, 2);
tireTrackPosAttr.setUsage(THREE.DynamicDrawUsage);
tireTrackUvAttr.setUsage(THREE.DynamicDrawUsage);
tireTrackGeo.setAttribute('position', tireTrackPosAttr);
tireTrackGeo.setAttribute('uv', tireTrackUvAttr);
const tireTrackMesh = new THREE.Mesh(
  tireTrackGeo,
  new THREE.MeshBasicMaterial({
    map: makeTireTrackTexture(),
    transparent: true,
    opacity: 0.86,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  }),
);
tireTrackMesh.frustumCulled = false;
tireTrackMesh.renderOrder = 2;
tireTrackMesh.visible = false;
scene.add(tireTrackMesh);
const tireTrackState = Array.from({ length: TIRE_TRACK_WHEELS }, () => ({
  has: false,
  x: 0,
  z: 0,
  dist: 0,
  cursor: 0,
}));

function resetTireTrackAnchors() {
  for (const st of tireTrackState) st.has = false;
}

function clearTireTracks() {
  tireTrackPositions.fill(0);
  for (let i = 1; i < tireTrackPositions.length; i += 3) tireTrackPositions[i] = -1000;
  tireTrackUvs.fill(0);
  tireTrackPosAttr.needsUpdate = true;
  tireTrackUvAttr.needsUpdate = true;
  for (const st of tireTrackState) {
    st.has = false;
    st.x = 0;
    st.z = 0;
    st.dist = 0;
    st.cursor = 0;
  }
}

function writeTireTrackSegment(wheelIndex, st, ax, az, bx, bz) {
  const dx = bx - ax;
  const dz = bz - az;
  const len = Math.hypot(dx, dz);
  if (len < 1e-4) return false;
  const rx = (dz / len) * TIRE_TRACK_WIDTH * 0.5;
  const rz = (-dx / len) * TIRE_TRACK_WIDTH * 0.5;
  const aLx = ax - rx;
  const aLz = az - rz;
  const aRx = ax + rx;
  const aRz = az + rz;
  const bLx = bx - rx;
  const bLz = bz - rz;
  const bRx = bx + rx;
  const bRz = bz + rz;
  const yAL = terrainHeight(aLx, aLz) + TIRE_TRACK_LIFT;
  const yAR = terrainHeight(aRx, aRz) + TIRE_TRACK_LIFT;
  const yBL = terrainHeight(bLx, bLz) + TIRE_TRACK_LIFT;
  const yBR = terrainHeight(bRx, bRz) + TIRE_TRACK_LIFT;
  const base = (wheelIndex * TIRE_TRACK_SLOTS + st.cursor) * 6;
  const p = tireTrackPositions;
  const u = tireTrackUvs;
  let o = base * 3;
  p[o] = aLx; p[o + 1] = yAL; p[o + 2] = aLz; o += 3;
  p[o] = aRx; p[o + 1] = yAR; p[o + 2] = aRz; o += 3;
  p[o] = bRx; p[o + 1] = yBR; p[o + 2] = bRz; o += 3;
  p[o] = aLx; p[o + 1] = yAL; p[o + 2] = aLz; o += 3;
  p[o] = bRx; p[o + 1] = yBR; p[o + 2] = bRz; o += 3;
  p[o] = bLx; p[o + 1] = yBL; p[o + 2] = bLz;
  const v0 = st.dist / 0.58;
  const v1 = (st.dist + len) / 0.58;
  let q = base * 2;
  u[q] = 0; u[q + 1] = v0; q += 2;
  u[q] = 1; u[q + 1] = v0; q += 2;
  u[q] = 1; u[q + 1] = v1; q += 2;
  u[q] = 0; u[q + 1] = v0; q += 2;
  u[q] = 1; u[q + 1] = v1; q += 2;
  u[q] = 0; u[q + 1] = v1;
  st.dist += len;
  st.cursor = (st.cursor + 1) % TIRE_TRACK_SLOTS;
  return true;
}

function updateTireTracks() {
  if (!tireTrackMesh.visible) return;
  let dirty = false;
  const grounded = !car.airborne;
  const fwdX = Math.sin(car.heading);
  const fwdZ = Math.cos(car.heading);
  const rightX = Math.cos(car.heading);
  const rightZ = -Math.sin(car.heading);
  for (let i = 0; i < TIRE_TRACK_WHEELS; i++) {
    const st = tireTrackState[i];
    if (!grounded || i >= wheels.length) {
      st.has = false;
      continue;
    }
    const w = wheels[i];
    const wx = car.pos.x + fwdX * w.baseZ + rightX * w.baseX;
    const wz = car.pos.z + fwdZ * w.baseZ + rightZ * w.baseX;
    if (!st.has) {
      st.has = true;
      st.x = wx;
      st.z = wz;
      continue;
    }
    const dx = wx - st.x;
    const dz = wz - st.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 4.5) {
      st.x = wx;
      st.z = wz;
      continue;
    }
    if (dist < TIRE_TRACK_SPACING) continue;
    const ox = st.x;
    const oz = st.z;
    const steps = Math.min(10, Math.floor(dist / TIRE_TRACK_SPACING));
    let px = ox;
    let pz = oz;
    for (let k = 1; k <= steps; k++) {
      const t = (k * TIRE_TRACK_SPACING) / dist;
      const nx = ox + dx * t;
      const nz = oz + dz * t;
      if (writeTireTrackSegment(i, st, px, pz, nx, nz)) dirty = true;
      px = nx;
      pz = nz;
    }
    st.x = px;
    st.z = pz;
  }
  if (dirty) {
    tireTrackPosAttr.needsUpdate = true;
    tireTrackUvAttr.needsUpdate = true;
  }
}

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

let lastRespawn = { x: 0, z: 0, heading: 0 };
let state = 'menu';
let settingsReturnState = 'menu';
let garageLatch = false;
let dealerLatch = false;
let garageOpenedVehicle = 'buggy';
let mode = 'race';
let elapsed = 0;
let lastBoundaryMsg = -10;
let bestTime = null;
let raceProgress = 0;
const cinematic = { active: false, t: 0, duration: 7, angle: 0 };

try {
  const stored = parseFloat(localStorage.getItem(BEST_KEY) || '');
  if (Number.isFinite(stored) && stored > 0) bestTime = stored;
} catch (e) {
  bestTime = null;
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

const trailerGroup = new THREE.Group();
{
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x394449, roughness: 0.6, metalness: 0.55 });
  const deckMat = new THREE.MeshStandardMaterial({ color: 0x55605b, roughness: 0.8, metalness: 0.25 });
  const accentMat = new THREE.MeshStandardMaterial({ color: 0xff8b3d, roughness: 0.45, metalness: 0.35 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x16181a, roughness: 0.95 });
  const hubMat = new THREE.MeshStandardMaterial({ color: 0xc3ccc8, roughness: 0.45, metalness: 0.7 });
  const tailMat = new THREE.MeshStandardMaterial({
    color: 0xff3b2f,
    emissive: 0xff2211,
    emissiveIntensity: 1,
    roughness: 0.4,
  });
  const addPart = (w, h, d, mat, x, y, z) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    trailerGroup.add(mesh);
    return mesh;
  };
  addPart(0.16, 0.12, 1.25, frameMat, 0, 0.58, -0.12);
  addPart(0.32, 0.2, 0.3, frameMat, 0, 0.6, 0.28);
  addPart(1.4, 0.14, 2.2, frameMat, 0, 0.66, TRAILER_BED_Z);
  addPart(1.84, 0.14, 2.45, deckMat, 0, 0.82, TRAILER_BED_Z);
  for (const sx of [-1, 1]) {
    addPart(0.08, 0.34, 2.45, accentMat, sx * 0.88, 1.0, TRAILER_BED_Z);
    addPart(0.18, 0.1, 0.06, tailMat, sx * 0.65, 1.0, TRAILER_BED_Z - 1.27);
  }
  addPart(1.84, 0.34, 0.08, accentMat, 0, 1.0, TRAILER_BED_Z + 1.225);
  addPart(1.84, 0.34, 0.08, accentMat, 0, 1.0, TRAILER_BED_Z - 1.225);

  const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1.96, 10), frameMat);
  axle.rotation.z = Math.PI / 2;
  axle.position.set(0, 0.42, -2.0);
  axle.castShadow = true;
  trailerGroup.add(axle);

  const tireGeo = new THREE.CylinderGeometry(0.4, 0.4, 0.24, 14);
  tireGeo.rotateZ(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(0.17, 0.17, 0.26, 10);
  hubGeo.rotateZ(Math.PI / 2);
  for (const sx of [-1, 1]) {
    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.position.set(sx * 0.98, 0.42, -2.0);
    tire.castShadow = true;
    tire.receiveShadow = true;
    trailerGroup.add(tire);
    const hub = new THREE.Mesh(hubGeo, hubMat);
    hub.position.set(sx * 0.99, 0.42, -2.0);
    hub.castShadow = true;
    trailerGroup.add(hub);
  }
  trailerGroup.visible = false;
}

const TRAILER_LINK_LENGTH = 2.0;
const TRAILER_HALF_TRACK = 0.98;
const TRAILER_MAX_ARTIC = 1.15;
const trailer = {
  attached: false,
  hitchZ: -2.35,
  yaw: 0,
  axleX: 0,
  axleZ: 0,
  y: 0,
  pitch: 0,
  roll: 0,
};

function resetTrailerPose() {
  if (!trailer.attached) return;
  const sh = Math.sin(car.heading);
  const ch = Math.cos(car.heading);
  const hx = car.pos.x + sh * trailer.hitchZ;
  const hz = car.pos.z + ch * trailer.hitchZ;
  trailer.yaw = car.heading;
  trailer.axleX = hx - sh * TRAILER_LINK_LENGTH;
  trailer.axleZ = hz - ch * TRAILER_LINK_LENGTH;
  trailer.y = terrainHeight(hx, hz);
  trailer.pitch = 0;
  trailer.roll = 0;
  trailerGroup.position.set(hx, trailer.y, hz);
  trailerGroup.rotation.set(0, trailer.yaw, 0);
}

function updateTrailer(dt) {
  if (!trailer.attached || !trailerGroup.visible || trailerGroup.parent !== scene) return;
  const sh = Math.sin(car.heading);
  const ch = Math.cos(car.heading);
  const hx = car.pos.x + sh * trailer.hitchZ;
  const hz = car.pos.z + ch * trailer.hitchZ;
  const dx = trailer.axleX - hx;
  const dz = trailer.axleZ - hz;
  const linkDist = Math.hypot(dx, dz);
  if (linkDist > 14) {
    resetTrailerPose();
  }
  let yawTarget = linkDist > 1e-4 ? Math.atan2(-dx, -dz) : car.heading;
  let rel = Math.atan2(Math.sin(yawTarget - car.heading), Math.cos(yawTarget - car.heading));
  rel = clamp(rel, -TRAILER_MAX_ARTIC, TRAILER_MAX_ARTIC);
  yawTarget = car.heading + rel;
  const yawDelta = Math.atan2(Math.sin(yawTarget - trailer.yaw), Math.cos(yawTarget - trailer.yaw));
  trailer.yaw += yawDelta * (1 - Math.exp(-16 * dt));

  const tx = Math.sin(trailer.yaw);
  const tz = Math.cos(trailer.yaw);
  const rx = Math.cos(trailer.yaw);
  const rz = -Math.sin(trailer.yaw);
  trailer.axleX = hx - tx * TRAILER_LINK_LENGTH;
  trailer.axleZ = hz - tz * TRAILER_LINK_LENGTH;

  const hAxle = terrainHeight(trailer.axleX, trailer.axleZ);
  const hRight = terrainHeight(trailer.axleX + rx * TRAILER_HALF_TRACK, trailer.axleZ + rz * TRAILER_HALF_TRACK);
  const hLeft = terrainHeight(trailer.axleX - rx * TRAILER_HALF_TRACK, trailer.axleZ - rz * TRAILER_HALF_TRACK);
  const hitchY = carGroup.position.y - Math.cos(car.heading) * trailer.hitchZ * Math.sin(car.pitch);
  let pitchTarget;
  let rollTarget;
  if (car.airborne) {
    const clearGround = Math.asin(clamp((hAxle - hitchY) / TRAILER_LINK_LENGTH, -1, 1));
    pitchTarget = Math.max(clearGround, clamp(car.pitch * 0.65 - 0.04, -0.34, 0.3));
    rollTarget = clamp(car.roll * 0.5, -0.2, 0.2);
  } else {
    pitchTarget = Math.atan2(hAxle - hitchY, TRAILER_LINK_LENGTH);
    rollTarget = Math.atan2(hRight - hLeft, TRAILER_HALF_TRACK * 2);
  }
  trailer.pitch = damp(trailer.pitch, pitchTarget, car.airborne ? 8 : 12, dt);
  trailer.roll = damp(trailer.roll, rollTarget, car.airborne ? 8 : 12, dt);
  trailer.y = hitchY;
  trailerGroup.position.set(hx, trailer.y, hz);
  trailerGroup.rotation.set(trailer.pitch, trailer.yaw, trailer.roll);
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
  detachTrailerFromCar();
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
  detachTrailerFromCar();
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
  detachTrailerFromCar();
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
  if (roadDistance(x, z) < 8.5) return false;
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
  if (mode === 'race') {
    for (let i = 0; i < COIN_COUNT; i++) {
      const t = (i + 0.5) / COIN_COUNT;
      const idx = clamp(Math.round(lerp(8, roadSamples.length - 9, t)), 0, roadSamples.length - 1);
      const s = roadSamples[idx];
      const side = (i % 2 === 0 ? 1 : -1) * (0.9 + ((i * 37) % 10) * 0.13);
      const x = s.x - s.tz * side;
      const z = s.z + s.tx * side;
      coinPickups.push(createCoin(x, z, Math.random() * TAU));
    }
    return;
  }

  const spots = [];
  const avoid = [];
  if (free.pickup) avoid.push(free.pickup);
  if (free.drop) avoid.push(free.drop);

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
  dom.labelCp.textContent = race ? 'YOL' : 'DURUM';
  dom.statBest.classList.toggle('hidden', !race);
  dom.cpRace.classList.toggle('hidden', !race);
  dom.cpFree.classList.toggle('hidden', race);
  if (race) {
    dom.cpCount.textContent = '0';
    raceProgress = 0;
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
  resetMotionBlurHistory();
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
  resetTrailerPose();
  resetTireTrackAnchors();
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
  resetMotionBlurHistory();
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
  clearTireTracks();
  mode = selectedMode === 'freestyle' ? 'freestyle' : 'race';
  audio.init();
  audio.click();
  clearFreestyle();
  configureHudForMode();
  cinematic.active = false;
  const spawn = mode === 'race' ? roadStartPose : { x: 0, z: 0, heading: 0 };
  lastRespawn = { x: spawn.x, z: spawn.z, heading: spawn.heading };
  resetCameraRig(false);
  resetCarTo(spawn.x, spawn.z, spawn.heading);
  elapsed = 0;
  lastBoundaryMsg = -10;
  shake = 0;
  state = 'playing';
  garageLatch = false;
  dealerLatch = false;
  document.body.classList.remove('paused', 'finished', 'garage', 'dealer', 'cinematic');
  document.body.classList.add('playing');
  dom.overlayStart.classList.add('hidden');
  dom.overlayPause.classList.add('hidden');
  dom.overlaySettings.classList.add('hidden');
  dom.overlayEnd.classList.add('hidden');
  dom.overlayGarage.classList.add('hidden');
  dom.overlayDealer.classList.add('hidden');
  dom.timer.textContent = mode === 'race' ? '00:00.00' : '0';
  dom.cpCount.textContent = '0';

  if (mode === 'race') {
    raceProgress = 0;
    spawnCoins();
    toast('Start çizgisinden finish çizgisine yarış!', 1900);
  } else {
    free.active = true;
    free.completed = 0;
    startNextMission(true);
    spawnCoins();
  }
}

function goToMenu() {
  clearFreestyle();
  clearCoins();
  clearTireTracks();
  cinematic.active = false;
  state = 'menu';
  garageLatch = false;
  dealerLatch = false;
  document.body.classList.remove('playing', 'paused', 'finished', 'garage', 'dealer', 'cinematic');
  dom.overlayStart.classList.remove('hidden');
  dom.overlayPause.classList.add('hidden');
  dom.overlaySettings.classList.add('hidden');
  dom.overlayEnd.classList.add('hidden');
  dom.overlayGarage.classList.add('hidden');
  dom.overlayDealer.classList.add('hidden');
  dom.toast.classList.remove('show');
  resetCameraRig(false);
  resetCarTo(0, 0, 0);
  updateBestLabels();
  audio.setEngine(0, false, false);
}

function openSettings(fromState) {
  if (fromState !== 'menu' && fromState !== 'paused') return;
  settingsReturnState = fromState;
  state = 'settings';
  dom.overlayStart.classList.add('hidden');
  dom.overlayPause.classList.add('hidden');
  dom.overlaySettings.classList.remove('hidden');
  refreshQualityButtons();
  audio.click();
}

function closeSettings() {
  if (state !== 'settings') return;
  state = settingsReturnState;
  dom.overlaySettings.classList.add('hidden');
  if (state === 'menu') dom.overlayStart.classList.remove('hidden');
  else dom.overlayPause.classList.remove('hidden');
  audio.click();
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

function startCinematic() {
  cinematic.active = true;
  cinematic.t = 0;
  cinematic.angle = car.heading + 2.4;
  resetMotionBlurHistory();
  document.body.classList.add('cinematic');
  toast('Sinematik kamera · atlamak için dokun', 4200);
}

function endCinematic() {
  if (!cinematic.active) return;
  cinematic.active = false;
  resetMotionBlurHistory();
  document.body.classList.remove('cinematic');
  dom.overlayEnd.classList.remove('hidden');
  dom.toast.classList.remove('show');
}

function finishRun() {
  state = 'finished';
  car.speed = 0;
  car.lateral = 0;
  car.vel.set(0, 0);
  car.steer = 0;
  car.vy = 0;
  car.airborne = false;
  car.bounce = 0;
  car.bounceVel = 0;
  lastRespawn = { x: car.pos.x, z: car.pos.z, heading: car.heading };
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
  dom.overlayEnd.classList.add('hidden');
  document.body.classList.remove('playing');
  document.body.classList.add('finished');
  audio.fanfare();
  audio.setEngine(0, false, false);
  if (cinematicEnabled) startCinematic();
  else dom.overlayEnd.classList.remove('hidden');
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
  if (mode === 'race' && car.airborne) {
    car.airborne = false;
    car.vy = 0;
  }
  const air = car.airborne;
  const allowLaunch = mode !== 'race';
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
    if (allowLaunch && ballistic > support.y + stick) {
      car.airborne = true;
      car.pos.y = ballistic;
      car.vy -= GRAVITY_CAR * dt;
      car.crestCooldown = 1.0;
    } else {
      car.pos.y = support.y;
      car.vy = allowLaunch ? damp(car.vy, clamp(groundVy, -30, 30), 14, dt) : 0;
      const absV = Math.abs(vF);
      if (
        allowLaunch &&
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
  if (cinematic.active) {
    cinematic.t += dt;
    const k = clamp(cinematic.t / cinematic.duration, 0, 1);
    const angle = cinematic.angle + cinematic.t * 0.24 + k * 0.55;
    const radius = lerp(16.5, 9.5, smoothstep(0, 1, k));
    const height = lerp(6.4, 2.6, smoothstep(0, 0.9, k));
    camera.up.set(0, 1, 0);
    const px = car.pos.x + Math.sin(angle) * radius;
    const pz = car.pos.z + Math.cos(angle) * radius;
    const py = Math.max(car.pos.y + height, terrainHeight(px, pz) + 1.6);
    camera.position.lerp(new THREE.Vector3(px, py, pz), 1 - Math.exp(-dt * 3.4));
    const look = new THREE.Vector3(
      car.pos.x + Math.sin(car.heading) * 1.5,
      car.pos.y + 1.1,
      car.pos.z + Math.cos(car.heading) * 1.5,
    );
    smoothLook.lerp(look, 1 - Math.exp(-dt * 4.5));
    camera.lookAt(smoothLook);
    camera.fov = damp(camera.fov, 46, 2.2, dt);
    camera.updateProjectionMatrix();
    if (cinematic.t >= cinematic.duration) endCinematic();
    return;
  }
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
  const sample = nearestRoadSample(car.pos.x, car.pos.z);
  if (sample) {
    const progress = clamp(sample.index / Math.max(1, roadSamples.length - 1), 0, 1);
    const pct = Math.round(progress * 100);
    if (pct !== raceProgress) {
      raceProgress = pct;
      dom.cpCount.textContent = String(pct);
    }
    const off = Math.hypot(car.pos.x - sample.x, car.pos.z - sample.z);
    if (off < 14) {
      lastRespawn = { x: sample.x, z: sample.z, heading: Math.atan2(sample.tx, sample.tz) };
    }
  }
  const dx = car.pos.x - roadFinish.x;
  const dz = car.pos.z - roadFinish.z;
  if (Math.hypot(dx, dz) < 5.5) finishRun();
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
  for (const m of MOUNTAINS) {
    const px = mx(m.x);
    const py = my(m.z);
    const r = m.radius * scale;
    ctx.fillStyle = 'rgba(112, 112, 104, 0.5)';
    ctx.beginPath();
    ctx.arc(px, py, r, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(150, 147, 137, 0.9)';
    ctx.beginPath();
    ctx.moveTo(px + 0.05 * r, py - 0.78 * r);
    ctx.lineTo(px + 0.68 * r, py + 0.38 * r);
    ctx.lineTo(px - 0.62 * r, py + 0.42 * r);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(238, 245, 246, 0.92)';
    ctx.beginPath();
    ctx.moveTo(px + 0.05 * r, py - 0.78 * r);
    ctx.lineTo(px + 0.24 * r, py - 0.32 * r);
    ctx.lineTo(px + 0.1 * r, py - 0.39 * r);
    ctx.lineTo(px - 0.04 * r, py - 0.24 * r);
    ctx.lineTo(px - 0.18 * r, py - 0.35 * r);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const roadPath = () => {
    ctx.beginPath();
    for (let i = 0; i < roadSamples.length; i += 2) {
      const s = roadSamples[i];
      if (i === 0) ctx.moveTo(mx(s.x), my(s.z));
      else ctx.lineTo(mx(s.x), my(s.z));
    }
    const lastS = roadSamples[roadSamples.length - 1];
    ctx.lineTo(mx(lastS.x), my(lastS.z));
  };
  ctx.strokeStyle = 'rgba(42, 30, 17, 0.85)';
  ctx.lineWidth = 5.2;
  roadPath();
  ctx.stroke();
  ctx.strokeStyle = 'rgba(188, 144, 92, 0.95)';
  ctx.lineWidth = 3.2;
  roadPath();
  ctx.stroke();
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
    const sx = mx(roadStart.x);
    const sy = my(roadStart.z);
    ctx.fillStyle = '#5fffc8';
    ctx.strokeStyle = 'rgba(8,18,14,0.9)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(sx, sy, 3.4, 0, TAU);
    ctx.fill();
    ctx.stroke();

    const fx = mx(roadFinish.x);
    const fy = my(roadFinish.z);
    const pulse = 5 + Math.sin(time * 5) * 2;
    ctx.strokeStyle = 'rgba(255,139,61,0.9)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(fx, fy, pulse + 3, 0, TAU);
    ctx.stroke();
    ctx.fillStyle = '#ffb24a';
    ctx.beginPath();
    ctx.arc(fx, fy, 4.2, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(8,18,14,0.9)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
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
    if (cinematic.active) {
      if (['Enter', 'Space', 'Escape', 'KeyP'].includes(e.code)) {
        e.preventDefault();
        endCinematic();
      }
      return;
    }
    if (handleMenuCheat(e.code)) return;
    if (e.code === 'KeyR') respawn();
    if (e.code === 'KeyC' && (state === 'playing' || state === 'paused')) resetCameraRig(true);
    if (e.code === 'KeyV') cycleCameraView();
    if (e.code === 'KeyF') toggleFullscreen();
    if (e.code === 'KeyP' || e.code === 'Escape') {
      if (state === 'settings') closeSettings();
      else if (state === 'garage') closeGarage();
      else if (state === 'dealer') closeDealer();
      else togglePause();
    }
    if (e.code === 'Enter') {
      if (state === 'menu' || state === 'finished') startGame('race');
      else if (state === 'paused') togglePause();
      else if (state === 'settings') closeSettings();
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
    if (cinematic.active) {
      endCinematic();
      return;
    }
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
  document.querySelectorAll('[data-color-panel]').forEach((panel) => {
    panel.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-car-color]');
      if (!btn) return;
      setVehicleColor(btn.dataset.carColor);
    });
  });
  document.querySelectorAll('[data-quality]').forEach((btn) => {
    btn.addEventListener('click', () => applyQuality(btn.dataset.quality, state === 'playing'));
  });
  if (dom.toggleTrailer) {
    dom.toggleTrailer.addEventListener('change', () => applyTrailerSetting(dom.toggleTrailer.checked));
  }
  if (dom.toggleDetail) {
    dom.toggleDetail.addEventListener('change', () => applyDetailSetting(dom.toggleDetail.checked));
  }
  if (dom.toggleFps) {
    dom.toggleFps.addEventListener('change', () => applyFpsSetting(dom.toggleFps.checked));
  }
  if (dom.toggleCinematic) {
    dom.toggleCinematic.addEventListener('change', () => applyCinematicSetting(dom.toggleCinematic.checked));
  }
  if (dom.toggleMotionBlur) {
    dom.toggleMotionBlur.addEventListener('change', () => applyMotionBlurSetting(dom.toggleMotionBlur.checked));
  }
  if (dom.motionBlurStrength) {
    dom.motionBlurStrength.addEventListener('input', () => applyMotionBlurStrength(dom.motionBlurStrength.value));
  }
  dom.btnGarageClose.addEventListener('click', closeGarage);
  dom.btnDealerClose.addEventListener('click', closeDealer);
  if (dom.btnCamera) dom.btnCamera.addEventListener('click', cycleCameraView);
  if (dom.btnFullscreen) dom.btnFullscreen.addEventListener('click', toggleFullscreen);
  if (dom.btnFullscreenMenu) dom.btnFullscreenMenu.addEventListener('click', toggleFullscreen);
  if (dom.btnSettingsMenu) dom.btnSettingsMenu.addEventListener('click', () => openSettings('menu'));
  if (dom.btnSettingsPause) dom.btnSettingsPause.addEventListener('click', () => openSettings('paused'));
  if (dom.btnSettingsClose) dom.btnSettingsClose.addEventListener('click', closeSettings);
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
    syncMotionBlurTarget();
    resetMotionBlurHistory();
  });

  document.addEventListener('visibilitychange', () => {
    resetMotionBlurHistory();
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
applyDetailSetting(detailReductionEnabled, false);
applyFpsSetting(fpsMeterEnabled, false);
applyCinematicSetting(cinematicEnabled, false);
applyMotionBlurSetting(motionBlurEnabled, false);
applyMotionBlurStrength(motionBlurStrength, false);
applyTrailerSetting(trailerEnabled, false);
resetCarTo(0, 0, 0);

const clock = new THREE.Clock();

function frame() {
  requestAnimationFrame(frame);
  const rawDt = clock.getDelta();
  const dt = Math.min(rawDt, 0.05);
  const time = performance.now() * 0.001;

  if (fpsMeterEnabled && dom.fpsValue) {
    if (rawDt > 0 && rawDt < 1) {
      fpsFrames++;
      fpsElapsed += rawDt;
      if (fpsElapsed >= 0.5) {
        dom.fpsValue.textContent = String(Math.round(fpsFrames / fpsElapsed));
        fpsFrames = 0;
        fpsElapsed = 0;
      }
    } else if (rawDt >= 1) {
      fpsFrames = 0;
      fpsElapsed = 0;
    }
  }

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
  updateTireTracks();
  updateTrailer(dt);
  updateSunFollow();
  updateDust(dt);
  updateCoins(time);
  updateCamera(dt);
  detailUpdateTimer -= dt;
  if (detailUpdateTimer <= 0) updateDistanceDetail();
  drawSpeedo();
  drawMinimap(time);

  clouds.rotation.y += dt * 0.004;
  document.documentElement.style.setProperty('--speed', clamp(car.totalSpeed / 38, 0, 1).toFixed(2));

  audio.setEngine(clamp(car.totalSpeed / 40, 0, 1), inputThrottle(), state === 'playing');

  const motionBlurActive =
    motionBlurEnabled &&
    motionBlurStrength > 0 &&
    motionBlurSupported &&
    (state === 'playing' || (state === 'finished' && cinematic.active));
  if (motionBlurActive) {
    renderWithMotionBlur(dt);
  } else {
    resetMotionBlurHistory();
    renderer.setRenderTarget(null);
    renderer.render(scene, camera);
  }
}

frame();
