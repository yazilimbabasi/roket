import * as THREE from 'three';

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---------------------------------------------------------------- sabitler
const G = 9.81 * 10;      // 10 g yerçekimi
const RHO = 1.225;        // sabit hava yoğunluğu: düşerken yükseklik yüzünden hız kaybı olmaz
const L = 0.8;            // roket boyu (m), s=0 burun ucu
const R = 0.03;           // gövde yarıçapı
const XCP = 0.6;          // basınç merkezi (burundan, m)
const NOZ = 0.03;         // meme uzunluğu
const PADH = 0.02;        // rampa yüksekliği
const ROD = 1.0;          // fırlatma çubuğu boyu (m)
const AREF = Math.PI * R * R;
const CNA = 12;           // normal kuvvet eğimi
const CD0 = 0.25;         // gövde sürükleme katsayısı
const ASIDE = 0.05;       // yandan akışta ek sürükleme alanı
const CTRL = 0.01;        // kanatçık kumanda gücü
const H = 1 / 900;        // fizik adımı
const HIT_R = 12;         // hedef yarıçapı (m)

// ---------------------------------------------------------------- sahne
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xc9d3df, 150, 5000);

const camera = new THREE.PerspectiveCamera(45, 1, 0.2, 30000);

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

scene.add(new THREE.HemisphereLight(0xdfe8f5, 0x58604c, 1.8));
const sun = new THREE.DirectionalLight(0xfff1dc, 2.4);
sun.position.set(-3, 5, 4);
scene.add(sun);

// ---------------------------------------------------------------- gökyüzü
const skyCanvas = document.createElement('canvas');
skyCanvas.width = 2;
skyCanvas.height = 256;
const skyCtx = skyCanvas.getContext('2d');
const skyTex = new THREE.CanvasTexture(skyCanvas);
skyTex.colorSpace = THREE.SRGBColorSpace;
const sky = new THREE.Mesh(
  new THREE.SphereGeometry(12000, 32, 16),
  new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false, depthWrite: false })
);
sky.renderOrder = -1;
sky.frustumCulled = false;
scene.add(sky);

const cTopLo = new THREE.Color('#6a88b3');
const cTopHi = new THREE.Color('#0e1b36');
const cHorLo = new THREE.Color('#c9d3df');
const cHorHi = new THREE.Color('#5f7aa0');
let lastSkyK = -1;

function updateSky(alt) {
  const k = Math.min(alt / 5000, 1);
  if (Math.abs(k - lastSkyK) < 0.003) return;
  lastSkyK = k;
  const top = cTopLo.clone().lerp(cTopHi, k);
  const hor = cHorLo.clone().lerp(cHorHi, k);
  const g = skyCtx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, top.getStyle());
  g.addColorStop(0.5, hor.getStyle());
  g.addColorStop(1, hor.getStyle());
  skyCtx.fillStyle = g;
  skyCtx.fillRect(0, 0, 2, 256);
  skyTex.needsUpdate = true;
  scene.fog.color.copy(hor);
}

// ---------------------------------------------------------------- zemin
function makeGridTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const x = c.getContext('2d');
  x.fillStyle = '#59684f';
  x.fillRect(0, 0, 256, 256);
  x.strokeStyle = '#74856a';
  x.lineWidth = 4;
  x.strokeRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1000, 1000);
  t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return t;
}
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(20000, 20000),
  new THREE.MeshStandardMaterial({ map: makeGridTexture(), roughness: 1 })
);
ground.rotation.x = -Math.PI / 2;
scene.add(ground);

const pad = new THREE.Mesh(
  new THREE.CylinderGeometry(0.3, 0.3, PADH, 24),
  new THREE.MeshStandardMaterial({ color: 0x3a3f46, roughness: 0.9 })
);
pad.position.y = PADH / 2;
scene.add(pad);

const rod = new THREE.Mesh(
  new THREE.CylinderGeometry(0.003, 0.003, 1.3, 8),
  new THREE.MeshStandardMaterial({ color: 0x8a8f96, roughness: 0.6 })
);
rod.position.set(R + 0.012, 0.65 + PADH, 0);
scene.add(rod);

// hız hissi için ağaçlar
const trees = [];
{
  const geo = new THREE.ConeGeometry(1, 1, 6);
  const mat = new THREE.MeshStandardMaterial({ color: 0x3f5a3a, flatShading: true, roughness: 1 });
  for (let i = 0; i < 170; i++) {
    const h = 2 + Math.random() * 3;
    const m = new THREE.Mesh(geo, mat);
    let x, z;
    do {
      x = (Math.random() - 0.5) * 1300;
      z = (Math.random() - 0.5) * 1300;
    } while (Math.hypot(x, z) < 15);
    m.scale.set(h * 0.3, h, h * 0.3);
    m.position.set(x, h / 2, z);
    scene.add(m);
    trees.push(m);
  }
}

// bulutlar
{
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,0.9)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.8 });
  for (let i = 0; i < 90; i++) {
    const s = new THREE.Sprite(mat);
    const size = 120 + Math.random() * 350;
    s.scale.set(size, size * 0.45, 1);
    s.position.set(
      (Math.random() - 0.5) * 5000,
      150 + Math.pow(Math.random(), 1.5) * 4500,
      (Math.random() - 0.5) * 5000
    );
    scene.add(s);
  }
}

// ---------------------------------------------------------------- hedef
const targetGroup = new THREE.Group();
{
  const mk = (geo, color) => {
    const m = new THREE.Mesh(
      geo,
      new THREE.MeshBasicMaterial({
        color,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2
      })
    );
    m.rotation.x = -Math.PI / 2;
    return m;
  };
  const outer = mk(new THREE.CircleGeometry(HIT_R, 48), 0xffffff);
  outer.position.y = 0.15;
  const ring = mk(new THREE.RingGeometry(HIT_R * 0.62, HIT_R * 0.88, 48), 0xe5412d);
  ring.position.y = 0.2;
  const dot = mk(new THREE.CircleGeometry(HIT_R * 0.3, 32), 0xe5412d);
  dot.position.y = 0.25;
  const beacon = new THREE.Mesh(
    new THREE.CylinderGeometry(0.6, 0.6, 120, 12, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0xff6a3d, transparent: true, opacity: 0.45, depthWrite: false, side: THREE.DoubleSide
    })
  );
  beacon.position.y = 60;
  targetGroup.add(outer, ring, dot, beacon);
}
scene.add(targetGroup);

let tx = 0, tz = 0;
function newTarget() {
  const ang = Math.random() * Math.PI * 2;
  const dist = 250 + Math.random() * 650;
  tx = Math.sin(ang) * dist;
  tz = -Math.cos(ang) * dist;
  targetGroup.position.set(tx, 0, tz);
  for (const m of trees) {
    m.visible = Math.hypot(m.position.x - tx, m.position.z - tz) > HIT_R + 4;
  }
}

// ---------------------------------------------------------------- roket modeli
const white = new THREE.MeshStandardMaterial({ color: 0xf4f4f2, roughness: 0.45, side: THREE.DoubleSide });
const dark = new THREE.MeshStandardMaterial({ color: 0x33363b, roughness: 0.6 });

const pivot = new THREE.Group();      // dünya konumu = ağırlık merkezi, +y = burun yönü
const rollGroup = new THREE.Group();  // kendi ekseni etrafında dönüş
const model = new THREE.Group();      // burundan kuyruğa, y = -s
pivot.add(rollGroup);
rollGroup.add(model);
scene.add(pivot);

const finHinges = [];
{
  // burun konisi
  const noseLen = 0.18;
  const pts = [];
  for (let i = 0; i <= 20; i++) {
    const x = i / 20;
    pts.push(new THREE.Vector2(R * Math.sqrt(1 - (1 - x) * (1 - x)), -x * noseLen));
  }
  model.add(new THREE.Mesh(new THREE.LatheGeometry(pts, 32), white));

  // gövde
  const bodyLen = 0.62;
  const body = new THREE.Mesh(new THREE.CylinderGeometry(R, R, bodyLen, 32, 1, true), white);
  body.position.y = -(noseLen + bodyLen / 2);
  model.add(body);

  // kanatçıklar (her biri kendi eksenine menteşeli)
  const shape = new THREE.Shape();
  shape.moveTo(R * 0.9, -0.58);
  shape.lineTo(R * 0.9, -0.8);
  shape.lineTo(R + 0.07, -0.83);
  shape.lineTo(R + 0.07, -0.72);
  shape.closePath();
  const finGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.004, bevelEnabled: false });
  finGeo.translate(0, 0.72, -0.002);
  for (let i = 0; i < 4; i++) {
    const holder = new THREE.Group();
    holder.rotation.y = (i * Math.PI) / 2;
    const hinge = new THREE.Group();
    hinge.position.y = -0.72;
    hinge.add(new THREE.Mesh(finGeo, white));
    holder.add(hinge);
    model.add(holder);
    finHinges.push(hinge);
  }

  // meme
  const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, NOZ, 16), dark);
  nozzle.position.y = -(L + NOZ / 2);
  model.add(nozzle);
}

// alev
const flame = new THREE.Group();
const flameOuter = new THREE.Mesh(
  new THREE.ConeGeometry(0.03, 0.35, 16),
  new THREE.MeshBasicMaterial({ color: 0xff8a1f, transparent: true, opacity: 0.85, fog: false })
);
const flameInner = new THREE.Mesh(
  new THREE.ConeGeometry(0.017, 0.22, 16),
  new THREE.MeshBasicMaterial({ color: 0xffe27a, fog: false })
);
flameOuter.rotation.x = Math.PI;
flameInner.rotation.x = Math.PI;
flameOuter.position.y = -0.175;
flameInner.position.y = -0.11;
flame.add(flameOuter, flameInner);
flame.position.y = -(L + NOZ);
flame.visible = false;
model.add(flame);

// ağırlık merkezi işareti
const cgRing = new THREE.Mesh(
  new THREE.TorusGeometry(R * 1.03, 0.003, 8, 32),
  new THREE.MeshBasicMaterial({ color: 0x2b2f36 })
);
cgRing.rotation.x = Math.PI / 2;
pivot.add(cgRing);

// ---------------------------------------------------------------- durum
const params = { thrust: 50, mass: 0.3, cg: 0.5 * L };
// konum, hız, eksen (burun yönü, birim vektör), açısal hız
const S = { px: 0, py: 0, pz: 0, vx: 0, vy: 0, vz: 0, ax: 0, ay: 1, az: 0, wx: 0, wy: 0, wz: 0 };
let state = 'pad';        // 'pad' | 'flying' | 'landed'
let t = 0;
let y0 = 0;
let onRod = false;
let rodS = 0, rodU = 0;
let rodX0 = 0, rodY0 = 0, rodZ0 = 0;
let a0x = 0, a0y = 1, a0z = 0;
let windX = 0, windZ = 0;
let rollAngle = 0;
let resultText = '';
let inX = 0, inY = 0;     // yön girişi: x = sağ, y = ileri (haritada yukarı)

const padY = () => L - params.cg + NOZ + PADH;

function readUI() {
  params.thrust = +$('sT').value;
  params.mass = +$('sW').value / 1000;
  params.cg = (+$('sC').value / 100) * L;
  $('vT').textContent = $('sT').value + ' N';
  $('vW').textContent = $('sW').value + ' g';
  $('vC').textContent = '%' + $('sC').value;
  model.position.y = params.cg;
  if (state === 'pad') S.py = padY();
}
['sT', 'sW', 'sC'].forEach((id) => $(id).addEventListener('input', readUI));

function reset() {
  state = 'pad';
  t = 0;
  onRod = false;
  resultText = '';
  Object.assign(S, { px: 0, py: padY(), pz: 0, vx: 0, vy: 0, vz: 0, ax: 0, ay: 1, az: 0, wx: 0, wy: 0, wz: 0 });
  newTarget();
}

function launch() {
  state = 'flying';
  t = 0;
  onRod = true;
  rodX0 = S.px; rodY0 = S.py; rodZ0 = S.pz;
  y0 = S.py;
  let x = (Math.random() - 0.5) * 0.03;
  let z = (Math.random() - 0.5) * 0.03;
  const n = Math.hypot(x, 1, z);
  a0x = x / n; a0y = 1 / n; a0z = z / n;
  S.ax = a0x; S.ay = a0y; S.az = a0z;
  rodS = 0; rodU = 0;
  windX = (Math.random() - 0.5) * 3;
  windZ = (Math.random() - 0.5) * 3;
}

function land() {
  state = 'landed';
  S.vx = S.vy = S.vz = 0;
  S.wx = S.wy = S.wz = 0;
  const d = Math.hypot(S.px - tx, S.pz - tz);
  resultText = d <= HIT_R
    ? `Hedef vuruldu! (${d.toFixed(1)} m)`
    : `Iskaladın: hedefe ${Math.round(d)} m`;
}

// ---------------------------------------------------------------- fizik
function step(dt) {
  t += dt;
  const m = params.mass;
  const T = params.thrust; // yakıt bitmez

  // fırlatma çubuğu üzerinde
  if (onRod) {
    const acc = T / m - G * a0y;
    if (rodS <= 0 && acc <= 0) {
      rodU = 0;
      return;
    }
    rodU += acc * dt;
    rodS += rodU * dt;
    if (rodS < 0) {
      rodS = 0;
      rodU = Math.max(rodU, 0);
    }
    S.px = rodX0 + a0x * rodS;
    S.py = rodY0 + a0y * rodS;
    S.pz = rodZ0 + a0z * rodS;
    S.vx = a0x * rodU; S.vy = a0y * rodU; S.vz = a0z * rodU;
    if (rodS >= ROD) {
      onRod = false;
      // küçük rahatsızlık
      let wx = Math.random() - 0.5, wy = Math.random() - 0.5, wz = Math.random() - 0.5;
      const dp = wx * a0x + wy * a0y + wz * a0z;
      S.wx = (wx - dp * a0x) * 0.8;
      S.wy = (wy - dp * a0y) * 0.8;
      S.wz = (wz - dp * a0z) * 0.8;
    }
    return;
  }

  // serbest uçuş
  let { px, py, pz, vx, vy, vz, ax, ay, az, wx, wy, wz } = S;
  const windVx = windX + 1.0 * Math.sin(t * 0.9);
  const windVz = windZ + 1.0 * Math.cos(t * 0.7);
  const rx = vx - windVx, ry = vy, rz = vz - windVz;
  const s = Math.hypot(rx, ry, rz);
  const I = (m * L * L) / 12;

  let Fx = T * ax, Fy = T * ay - m * G, Fz = T * az;
  let tqx = 0, tqy = 0, tqz = 0;

  if (s > 0.3) {
    const q = 0.5 * RHO * s * s;
    const rd = rx * ax + ry * ay + rz * az;
    const lx = rx - rd * ax, ly = ry - rd * ay, lz = rz - rd * az; // eksene dik akış
    const kN = (q * AREF * CNA) / s;
    const Nx = -kN * lx, Ny = -kN * ly, Nz = -kN * lz;              // normal kuvvet
    const sin2 = (lx * lx + ly * ly + lz * lz) / (s * s);
    const D = q * (CD0 * AREF + ASIDE * sin2);
    Fx += Nx - (D * rx) / s;
    Fy += Ny - (D * ry) / s;
    Fz += Nz - (D * rz) / s;

    // basınç merkezindeki kuvvetin ağırlık merkezine göre momenti
    const d = XCP - params.cg; // >0: kararlı
    tqx = -d * (ay * Nz - az * Ny);
    tqy = -d * (az * Nx - ax * Nz);
    tqz = -d * (ax * Ny - ay * Nx);

    // kanatçık kumandası: burnu (inX, 0, -inY) yönüne çevirir
    const ux = inX, uz = -inY;
    const kc = q * AREF * CNA * CTRL;
    tqx += kc * (ay * uz);
    tqy += kc * (az * ux - ax * uz);
    tqz += kc * (-ay * ux);

    // sönümleme
    const K = d * q * AREF * CNA;
    const c = (K > 0 ? 2 * 0.25 * Math.sqrt(K * I) : 0) + 0.002;
    tqx -= c * wx; tqy -= c * wy; tqz -= c * wz;
  } else {
    tqx -= 0.002 * wx; tqy -= 0.002 * wy; tqz -= 0.002 * wz;
  }

  // açısal hız ve eksen
  wx += (tqx / I) * dt;
  wy += (tqy / I) * dt;
  wz += (tqz / I) * dt;
  const wd = wx * ax + wy * ay + wz * az;
  wx -= wd * ax; wy -= wd * ay; wz -= wd * az;
  const wm = Math.hypot(wx, wy, wz);
  if (wm > 80) { const k = 80 / wm; wx *= k; wy *= k; wz *= k; }

  ax += (wy * az - wz * ay) * dt;
  ay += (wz * ax - wx * az) * dt;
  az += (wx * ay - wy * ax) * dt;
  const an = Math.hypot(ax, ay, az);
  ax /= an; ay /= an; az /= an;

  // konum ve hız
  vx += (Fx / m) * dt;
  vy += (Fy / m) * dt;
  vz += (Fz / m) * dt;
  px += vx * dt;
  py += vy * dt;
  pz += vz * dt;

  Object.assign(S, { px, py, pz, vx, vy, vz, ax, ay, az, wx, wy, wz });

  const yTail = py - (L - params.cg + NOZ) * ay;
  const yNose = py + params.cg * ay;
  if (Math.min(yTail, yNose) <= 0) land();
}

// ---------------------------------------------------------------- ses
let audio = null;
function initAudio() {
  if (audio) {
    if (audio.ctx.state === 'suspended') audio.ctx.resume();
    return;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  const ctx = new AC();
  const makeNoise = (brown) => {
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      if (brown) {
        last = (last + 0.02 * w) / 1.02;
        d[i] = last * 3.5;
      } else {
        d[i] = w;
      }
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    return src;
  };
  const roar = makeNoise(true);
  const hiss = makeNoise(false);
  const roarLP = ctx.createBiquadFilter();
  roarLP.type = 'lowpass';
  roarLP.frequency.value = 300;
  const hissBP = ctx.createBiquadFilter();
  hissBP.type = 'bandpass';
  hissBP.frequency.value = 2500;
  hissBP.Q.value = 0.6;
  const roarG = ctx.createGain();
  const hissG = ctx.createGain();
  const oscG = ctx.createGain();
  roarG.gain.value = hissG.gain.value = oscG.gain.value = 0;
  const osc = ctx.createOscillator();
  osc.type = 'sawtooth';
  osc.frequency.value = 40;
  const master = ctx.createGain();
  master.gain.value = 0.8;
  roar.connect(roarLP).connect(roarG).connect(master);
  hiss.connect(hissBP).connect(hissG).connect(master);
  osc.connect(oscG).connect(master);
  master.connect(ctx.destination);
  roar.start();
  hiss.start();
  osc.start();
  audio = { ctx, roarLP, roarG, hissBP, hissG, osc, oscG };
  ctx.resume();
}

function updateAudio(thr) {
  if (!audio) return;
  const now = audio.ctx.currentTime;
  const k = 0.08;
  audio.roarG.gain.setTargetAtTime(thr * 0.9, now, k);
  audio.roarLP.frequency.setTargetAtTime(200 + thr * 1800, now, k);
  audio.hissG.gain.setTargetAtTime(thr * thr * 0.25, now, k);
  audio.hissBP.frequency.setTargetAtTime(1500 + thr * 2500, now, k);
  audio.oscG.gain.setTargetAtTime(thr * 0.12, now, k);
  audio.osc.frequency.setTargetAtTime(35 + thr * 45, now, k);
}

document.addEventListener('visibilitychange', () => {
  if (!audio) return;
  if (document.hidden) audio.ctx.suspend();
  else audio.ctx.resume();
});

// ---------------------------------------------------------------- yön kumandası (X / Y)
const stick = $('stick');
const knob = $('knob');
let stickId = null;
function setStick(e) {
  const r = stick.getBoundingClientRect();
  const cx = r.left + r.width / 2;
  const cy = r.top + r.height / 2;
  const maxR = r.width / 2 - 23;
  let dx = e.clientX - cx;
  let dy = e.clientY - cy;
  const len = Math.hypot(dx, dy);
  if (len > maxR) {
    dx *= maxR / len;
    dy *= maxR / len;
  }
  knob.style.transform = `translate(${dx}px, ${dy}px)`;
  inX = dx / maxR;
  inY = -dy / maxR;
}
stick.addEventListener('pointerdown', (e) => {
  initAudio();
  stickId = e.pointerId;
  stick.setPointerCapture(e.pointerId);
  setStick(e);
});
stick.addEventListener('pointermove', (e) => {
  if (e.pointerId === stickId) setStick(e);
});
const releaseStick = (e) => {
  if (e.pointerId !== stickId) return;
  stickId = null;
  inX = inY = 0;
  knob.style.transform = 'translate(0px, 0px)';
};
stick.addEventListener('pointerup', releaseStick);
stick.addEventListener('pointercancel', releaseStick);

// ---------------------------------------------------------------- kamera: döndür + yakınlaştır
let camYaw = 0.21;
let camPitch = 0.1;
let camDist = 2.8;
const pts = new Map();
let moved = 0;
let multi = false;
let lastPinch = 0;
const pinchDist = () => {
  const [a, b] = [...pts.values()];
  return Math.hypot(a.x - b.x, a.y - b.y);
};

function onTap() {
  initAudio();
  if (state === 'pad') launch();
  else reset(); // uçuşta veya inişte dokun: başa dön, yeni hedef
}

canvas.addEventListener('pointerdown', (e) => {
  initAudio();
  pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
  canvas.setPointerCapture(e.pointerId);
  if (pts.size === 1) {
    moved = 0;
    multi = false;
  } else {
    multi = true;
    lastPinch = pinchDist();
  }
});
canvas.addEventListener('pointermove', (e) => {
  const p = pts.get(e.pointerId);
  if (!p) return;
  const dx = e.clientX - p.x;
  const dy = e.clientY - p.y;
  p.x = e.clientX;
  p.y = e.clientY;
  if (pts.size === 1) {
    moved += Math.abs(dx) + Math.abs(dy);
    camYaw -= dx * 0.008;
    camPitch = clamp(camPitch + dy * 0.008, -0.3, 1.5);
  } else {
    const d = pinchDist();
    if (lastPinch > 0 && d > 0) camDist = clamp((camDist * lastPinch) / d, 1, 120);
    lastPinch = d;
    moved += 100;
  }
});
function endPointer(e, cancelled) {
  if (!pts.has(e.pointerId)) return;
  const tap = !cancelled && pts.size === 1 && !multi && moved <= 10;
  pts.delete(e.pointerId);
  lastPinch = 0;
  if (tap) onTap();
}
canvas.addEventListener('pointerup', (e) => endPointer(e, false));
canvas.addEventListener('pointercancel', (e) => endPointer(e, true));
canvas.addEventListener(
  'wheel',
  (e) => {
    camDist = clamp(camDist * Math.exp(e.deltaY * 0.001), 1, 120);
    e.preventDefault();
  },
  { passive: false }
);

// ---------------------------------------------------------------- mini harita
const mm = $('map');
const mctx = mm.getContext('2d');
const MS = 224;
mm.width = mm.height = MS;

function drawMap() {
  const c = MS / 2;
  mctx.clearRect(0, 0, MS, MS);
  const range = Math.max(Math.hypot(tx, tz) * 1.3, Math.hypot(S.px, S.pz) * 1.15, 80);
  const k = (c - 14) / range;

  mctx.strokeStyle = 'rgba(255,255,255,0.18)';
  mctx.lineWidth = 1;
  for (const f of [0.5, 1]) {
    mctx.beginPath();
    mctx.arc(c, c, (c - 14) * f, 0, Math.PI * 2);
    mctx.stroke();
  }
  mctx.beginPath();
  mctx.moveTo(c, 6); mctx.lineTo(c, MS - 6);
  mctx.moveTo(6, c); mctx.lineTo(MS - 6, c);
  mctx.stroke();

  // rampa
  mctx.fillStyle = '#ffffff';
  mctx.fillRect(c - 4, c - 4, 8, 8);

  // hedef
  const mx = c + tx * k;
  const my = c + tz * k;
  mctx.strokeStyle = '#ff4d3d';
  mctx.lineWidth = 3;
  mctx.beginPath();
  mctx.arc(mx, my, Math.max(HIT_R * k, 7), 0, Math.PI * 2);
  mctx.stroke();
  mctx.fillStyle = '#ff4d3d';
  mctx.beginPath();
  mctx.arc(mx, my, 3, 0, Math.PI * 2);
  mctx.fill();

  // roket
  mctx.save();
  mctx.translate(c + S.px * k, c + S.pz * k);
  mctx.fillStyle = '#ffe27a';
  if (Math.hypot(S.ax, S.az) > 0.08) {
    mctx.rotate(Math.atan2(S.az, S.ax));
    mctx.beginPath();
    mctx.moveTo(10, 0);
    mctx.lineTo(-7, -6);
    mctx.lineTo(-7, 6);
    mctx.closePath();
    mctx.fill();
  } else {
    mctx.beginPath();
    mctx.arc(0, 0, 4, 0, Math.PI * 2);
    mctx.fill();
  }
  mctx.restore();
}

// ---------------------------------------------------------------- döngü
const UP = new THREE.Vector3(0, 1, 0);
const _a = new THREE.Vector3();
const _c = new THREE.Vector3();
const _q = new THREE.Quaternion();
let last = performance.now();
let acc = 0;
let lastHint = null;

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;

  if (state === 'flying') {
    acc += dt;
    while (acc >= H) {
      step(H);
      acc -= H;
      if (state !== 'flying') {
        acc = 0;
        break;
      }
    }
    rollAngle += dt * 1.5;
  } else if (state === 'landed') {
    // yan yatıp yere otur
    const k = 1 - Math.exp(-dt * 8);
    const hl = Math.hypot(S.ax, S.az);
    const hx = hl > 1e-3 ? S.ax / hl : 1;
    const hz = hl > 1e-3 ? S.az / hl : 0;
    S.ax += (hx - S.ax) * k;
    S.ay += (0 - S.ay) * k;
    S.az += (hz - S.az) * k;
    const n = Math.hypot(S.ax, S.ay, S.az);
    S.ax /= n; S.ay /= n; S.az /= n;
    S.py += (R - S.py) * k;
  }

  // roket
  _a.set(S.ax, S.ay, S.az);
  pivot.position.set(S.px, S.py, S.pz);
  pivot.quaternion.setFromUnitVectors(UP, _a);
  rollGroup.rotation.y = rollAngle;

  // kanatçık açıları: istenen yöne çevirecek şekilde
  const ux = inX, uz = -inY;
  _c.set(S.ay * uz, S.az * ux - S.ax * uz, -S.ay * ux);
  _c.applyQuaternion(_q.copy(pivot.quaternion).invert());
  _c.applyAxisAngle(UP, -rollAngle);
  for (let i = 0; i < 4; i++) {
    const phi = (i * Math.PI) / 2;
    const target = clamp(-(_c.x * Math.cos(phi) - _c.z * Math.sin(phi)) * 0.5, -0.5, 0.5);
    const h = finHinges[i];
    h.rotation.x += (target - h.rotation.x) * Math.min(1, dt * 15);
  }

  // alev
  const burning = state === 'flying';
  flame.visible = burning;
  if (burning) {
    const base = 0.4 + (params.thrust / 200) * 1.1;
    flame.scale.set(1 + Math.random() * 0.15, base * (0.85 + Math.random() * 0.3), 1);
  }

  // ses: itkiyle orantılı
  updateAudio(burning ? params.thrust / 200 : 0);

  // kamera
  const ty = S.py + 0.05;
  const cp = Math.cos(camPitch);
  camera.position.set(
    S.px + camDist * Math.sin(camYaw) * cp,
    Math.max(ty + camDist * Math.sin(camPitch), 0.25),
    S.pz + camDist * Math.cos(camYaw) * cp
  );
  camera.lookAt(S.px, ty, S.pz);
  sky.position.copy(camera.position);

  // gösterge
  const alt = state === 'pad' ? 0 : Math.max(0, S.py - y0);
  const spd = Math.hypot(S.vx, S.vy, S.vz);
  $('alt').textContent = Math.round(alt);
  $('spd').textContent = Math.round(spd);
  $('tgt').textContent = Math.round(Math.hypot(S.px - tx, S.pz - tz));
  updateSky(alt);
  drawMap();

  const hint =
    state === 'pad'
      ? 'Fırlatmak için dokun'
      : state === 'landed'
      ? resultText + '\nYeniden başlamak için dokun'
      : '';
  if (hint !== lastHint) {
    lastHint = hint;
    $('hint').textContent = hint;
  }

  renderer.render(scene, camera);
}

readUI();
reset();
requestAnimationFrame(frame);
