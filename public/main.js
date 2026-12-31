// 烤乳猪之夜 —— 浏览器客户端
import * as THREE from 'three';
import * as C from './shared.js';
import * as SFX from './sfx.js';

const $ = (id) => document.getElementById(id);

// ================= 状态 =================
let ws = null;
let myId = null, isHost = false, myRole = null, myEntityId = null;
let phase = 'lobby', roster = [], roomCode = '', aiChefs = 0;
let breadList = [], breadEaten = 0, breadGoal = C.BREAD_GOAL;
let camMode = 'follow';
let roastFocus = null;
const ents = new Map();

// ================= 渲染基础 =================
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
$('game').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x2b1d2e);
scene.fog = new THREE.Fog(0x2b1d2e, 45, 80);
const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 200);
camera.position.set(0, 30, 26);
camera.lookAt(0, 0, 0);

scene.add(new THREE.HemisphereLight(0xfff1e0, 0x4a3040, 1.1));
const sun = new THREE.DirectionalLight(0xffe2c0, 1.8);
sun.position.set(10, 28, 14);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 20, bottom: -20, near: 1, far: 80 });
scene.add(sun);
const ovenLight = new THREE.PointLight(0xff7a2a, 0, 12);
ovenLight.position.set(C.MAP.oven.x, 2, C.MAP.oven.z + C.MAP.oven.hz + 1);
scene.add(ovenLight);

addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
});

const matCache = new Map();
function mat(color, extra) {
  if (extra) return new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.85, ...extra });
  if (!matCache.has(color)) matCache.set(color, new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.85 }));
  return matCache.get(color);
}
function mesh(geo, material, x = 0, y = 0, z = 0, shadow = true) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = shadow; m.receiveShadow = true;
  return m;
}

function textSprite(text, { size = 48, color = '#ffffff', bg = 'rgba(20,10,22,0.6)', scale = 1 } = {}) {
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d');
  const font = `bold ${size}px "Microsoft YaHei", sans-serif`;
  ctx.font = font;
  const w = Math.ceil(ctx.measureText(text).width + size * 0.7);
  const h = Math.ceil(size * 1.45);
  c.width = w; c.height = h;
  ctx.font = font;
  if (bg) {
    ctx.fillStyle = bg;
    const r = h / 2.4;
    ctx.beginPath();
    ctx.moveTo(r, 0); ctx.lineTo(w - r, 0); ctx.quadraticCurveTo(w, 0, w, r); ctx.lineTo(w, h - r);
    ctx.quadraticCurveTo(w, h, w - r, h); ctx.lineTo(r, h); ctx.quadraticCurveTo(0, h, 0, h - r); ctx.lineTo(0, r);
    ctx.quadraticCurveTo(0, 0, r, 0); ctx.fill();
  }
  ctx.fillStyle = color; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, w / 2, h / 2 + size * 0.04);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  sp.renderOrder = 10;
  const sh = 0.45 * scale;
  sp.scale.set(sh * w / h, sh, 1);
  return sp;
}

// ================= 地图 =================
function buildMap() {
  const M = C.MAP;
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const ctx = c.getContext('2d');
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    ctx.fillStyle = (i + j) % 2 ? '#c49a74' : '#b48a66';
    ctx.fillRect(i * 64, j * 64, 64, 64);
    ctx.strokeStyle = 'rgba(80,50,30,.25)'; ctx.strokeRect(i * 64, j * 64, 64, 64);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(10, 7); tex.colorSpace = THREE.SRGBColorSpace;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(M.maxX - M.minX, M.maxZ - M.minZ), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
  scene.add(floor);
  const outside = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshStandardMaterial({ color: 0x1f1624 }));
  outside.rotation.x = -Math.PI / 2; outside.position.y = -0.02; scene.add(outside);

  for (const w of M.walls) {
    const m = mesh(new THREE.BoxGeometry(w.hx * 2, w.h, w.hz * 2), mat(0xe9d8c4), w.x, w.h / 2, w.z);
    scene.add(m);
    const trim = mesh(new THREE.BoxGeometry(w.hx * 2 + 0.02, 0.25, w.hz * 2 + 0.02), mat(0x7a2a35), w.x, w.h - 0.12, w.z, false);
    scene.add(trim);
  }
  const colors = { counter: [0x8d5a3b, 0xe8d5b5], shelf: [0x6b4430, 0x8d5a3b], table: [0xa0704d, 0xc9946a], sacks: [0xeee6d6, 0xd8ccb4] };
  for (const b of M.boxes) {
    const [base, top] = colors[b.type] || [0x888888, 0xaaaaaa];
    if (b.type === 'sacks') {
      for (let i = 0; i < 4; i++) {
        const s = mesh(new THREE.BoxGeometry(b.hx * 0.95, 0.6, b.hz * 0.95), mat(i % 2 ? base : top),
          b.x + (i % 2 ? 0.5 : -0.5) * b.hx, 0.3, b.z + (i < 2 ? -0.5 : 0.5) * b.hz);
        s.rotation.y = (i - 1.5) * 0.15; scene.add(s);
      }
      const s = mesh(new THREE.BoxGeometry(b.hx, 0.6, b.hz), mat(top), b.x, 0.9, b.z); s.rotation.y = 0.3; scene.add(s);
      continue;
    }
    scene.add(mesh(new THREE.BoxGeometry(b.hx * 2, b.h - 0.12, b.hz * 2), mat(base), b.x, (b.h - 0.12) / 2, b.z));
    scene.add(mesh(new THREE.BoxGeometry(b.hx * 2 + 0.1, 0.12, b.hz * 2 + 0.1), mat(top), b.x, b.h - 0.06, b.z));
    if (b.type === 'counter' || b.type === 'table') {
      // 柜台上的装饰面包
      for (let i = -1; i <= 1; i++) {
        const loaf = mesh(new THREE.CapsuleGeometry(0.15, 0.3, 3, 6), mat(0xd68a3c), b.x + i * (b.hx * 0.6), b.h + 0.15, b.z);
        loaf.rotation.z = Math.PI / 2; scene.add(loaf);
      }
    }
  }
  // 大烤箱
  const o = M.oven;
  scene.add(mesh(new THREE.BoxGeometry(o.hx * 2, o.h, o.hz * 2), mat(0x8e3b2f), o.x, o.h / 2, o.z));
  scene.add(mesh(new THREE.BoxGeometry(o.hx * 2 + 0.2, 0.3, o.hz * 2 + 0.2), mat(0x5a2620), o.x, o.h + 0.15, o.z));
  scene.add(mesh(new THREE.CylinderGeometry(0.3, 0.35, 1.6, 8), mat(0x4a2020), o.x + 1, o.h + 1, o.z - 0.5));
  const front = o.z + o.hz;
  scene.add(mesh(new THREE.BoxGeometry(2.4, 1.6, 0.12), mat(0x2a1a1a), o.x, 1.1, front + 0.06));
  ovenWindowMat = new THREE.MeshStandardMaterial({ color: 0x331100, emissive: 0xff5a00, emissiveIntensity: 0.15, flatShading: true });
  ovenWindow = mesh(new THREE.BoxGeometry(1.9, 1.15, 0.06), ovenWindowMat, o.x, 1.1, front + 0.14, false);
  scene.add(ovenWindow);
  scene.add(mesh(new THREE.BoxGeometry(1.2, 0.12, 0.12), mat(0xc9a24a), o.x, 2.05, front + 0.2));
  const sign = textSprite('🔥 招牌烤乳猪 🔥', { size: 64, color: '#ffd27a', bg: 'rgba(122,42,53,0.9)', scale: 2.2 });
  sign.position.set(o.x, o.h + 1.6, o.z); scene.add(sign);
  // 烤箱区域提示圈
  const z = M.ovenZone;
  const ring = new THREE.Mesh(new THREE.RingGeometry(z.r - 0.15, z.r, 40), new THREE.MeshBasicMaterial({ color: 0xff8a3c, transparent: true, opacity: 0.35 }));
  ring.rotation.x = -Math.PI / 2; ring.position.set(z.x, 0.02, z.z); scene.add(ring);
  ovenRing = ring;
function makeOilTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const ctx = c.getContext('2d');
  // 不规则油渍主体（多层有机融合油滴）
  const blobs = [
    [128, 128, 72], [96, 114, 52], [162, 138, 48], [120, 166, 44], [152, 96, 40],
    [76, 152, 30], [184, 110, 26], [62, 96, 14], [198, 162, 12], [142, 206, 10], [92, 62, 9],
  ];
  // 外层金棕色煎炸油边缘
  ctx.fillStyle = 'rgba(128, 78, 18, 0.72)';
  for (const [x, y, r] of blobs) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); }
  // 内层深琥珀粘稠油面
  const grad = ctx.createRadialGradient(118, 116, 12, 128, 128, 88);
  grad.addColorStop(0, 'rgba(54, 32, 10, 0.94)');
  grad.addColorStop(0.65, 'rgba(32, 18, 6, 0.92)');
  grad.addColorStop(1, 'rgba(84, 48, 12, 0.78)');
  ctx.fillStyle = grad;
  for (const [x, y, r] of blobs) { ctx.beginPath(); ctx.arc(x, y, r * 0.86, 0, Math.PI * 2); ctx.fill(); }
  // 油面高光反光弧
  ctx.strokeStyle = 'rgba(255, 226, 150, 0.42)'; ctx.lineWidth = 7; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(118, 120, 42, Math.PI * 1.08, Math.PI * 1.48); ctx.stroke();
  ctx.strokeStyle = 'rgba(255, 245, 210, 0.55)'; ctx.lineWidth = 3.5;
  ctx.beginPath(); ctx.arc(154, 134, 24, Math.PI * 1.15, Math.PI * 1.55); ctx.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

  // 油污贴图预生成（动态油污和油桶按快照创建）
  oilTex = makeOilTexture();
  // 扫地机器人（低阶魔导傀儡）
  for (const r of M.roombas) {
    const rg = new THREE.Group();
    rg.add(mesh(new THREE.CylinderGeometry(0.62, 0.64, 0.18, 16), mat(0x2a2433), 0, 0.09, 0));
    rg.add(mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.04, 16), mat(0x523c66), 0, 0.19, 0, false));
    rg.add(mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.05, 6), mat(0x7dff9a, { emissive: 0x44cc77, emissiveIntensity: 0.8 }), 0, 0.21, 0, false));
    rg.add(mesh(new THREE.BoxGeometry(0.32, 0.08, 0.12), mat(0xff6b8b, { emissive: 0xff3d6a, emissiveIntensity: 0.5 }), 0, 0.11, 0.58, false));
    rg.position.set(r.x, 0, r.z);
    scene.add(rg);
    roombaMeshes.push(rg);
  }
  // 可吃的面包
  M.bread.forEach(([x, bz], i) => {
    const g = new THREE.Group();
    const plate = mesh(new THREE.CylinderGeometry(0.42, 0.38, 0.06, 12), mat(0xf4f0e8), 0, 0.03, 0);
    const loaf = mesh(new THREE.CapsuleGeometry(0.18, 0.32, 3, 8), mat(0xd68a3c), 0, 0.22, 0);
    loaf.rotation.z = Math.PI / 2;
    const loaf2 = mesh(new THREE.SphereGeometry(0.17, 8, 6), mat(0xe0a050), 0.12, 0.2, 0.18);
    g.add(plate, loaf, loaf2);
    g.position.set(x, 0, bz);
    scene.add(g);
    breadMeshes[i] = g;
  });
}
const JOB_ICONS = { baker: '🥖', rider: '🛵', manager: '📢', cashier: '🍪', firefighter: '🧯' };
const JOB_MAX_CD = { dive: C.CD.dive, fart: C.CD.fart, stampede: C.CD.stampede };
// 大厅预览小猪（让大厅左侧的 3D 烘焙店活起来！）
const previewPigs = [];
function initPreviewPigs() {
  for (let i = 0; i < 6; i++) {
    const p = makePig();
    const ang = (i / 6) * Math.PI * 2;
    p.homeX = Math.cos(ang) * 5.2 - 3; p.homeZ = Math.sin(ang) * 4.2 + 1;
    p.phase = i * 1.3; p.group.position.set(p.homeX, 0, p.homeZ);
    scene.add(p.group);
    previewPigs.push(p);
  }
}
initPreviewPigs();
let ovenWindowMat = null, ovenWindow = null, ovenRing = null, oilTex = null;
const breadMeshes = [];
const roombaMeshes = [];
const oilObjs = new Map();
const barrelObjs = new Map();
buildMap();

function makeOilObj(x, z, r) {
  const g = new THREE.Group();
  const size = r * 2.55;
  const puddle = new THREE.Mesh(
    new THREE.PlaneGeometry(size, size),
    new THREE.MeshStandardMaterial({ map: oilTex, transparent: true, roughness: 0.08, metalness: 0.45, depthWrite: false })
  );
  puddle.rotation.x = -Math.PI / 2; puddle.rotation.z = (x * 1.3 + z) % 6.28;
  puddle.position.y = 0.02; g.add(puddle);
  const fire = new THREE.Group();
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2, d = i === 0 ? 0 : r * 0.45;
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(0.28 + (i % 2) * 0.1, 0.9 + (i % 3) * 0.25, 6),
      new THREE.MeshBasicMaterial({ color: i % 2 ? 0xff6a1a : 0xffc83d, transparent: true, opacity: 0.9 })
    );
    cone.position.set(Math.cos(a) * d, 0.45, Math.sin(a) * d);
    fire.add(cone);
  }
  const glow = new THREE.PointLight(0xff6a1a, 8, 6); glow.position.y = 0.8; fire.add(glow);
  fire.visible = false; g.add(fire);
  g.position.set(x, 0, z);
  scene.add(g);
  return { group: g, fire, x, z, r };
}

function makeBarrelObj(x, z) {
  const g = new THREE.Group();
  // 亮黄色食用油桶（带红盖子和油滴腰带）
  g.add(mesh(new THREE.CylinderGeometry(0.36, 0.38, 0.88, 12), mat(0xf4b938), 0, 0.44, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.39, 0.39, 0.12, 12), mat(0xc97b18), 0, 0.44, 0, false));
  g.add(mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.14, 8), mat(0xd63031), 0, 0.94, 0));
  g.position.set(x, 0, z);
  scene.add(g);
  return g;
}

// ================= 角色模型 =================
function makePig({ roast = false } = {}) {
  const g = new THREE.Group();
  const m = new THREE.Group(); g.add(m);
  const skin = mat(roast ? 0xc47a2c : 0xf4a6b8), snoutM = mat(roast ? 0xa85f1f : 0xe8899f), dark = mat(0x1a1a1a);
  const body = mesh(new THREE.SphereGeometry(0.55, 10, 8), skin, 0, 0.55, 0); body.scale.set(1, 0.85, 1.2); m.add(body);
  m.add(mesh(new THREE.SphereGeometry(0.38, 10, 8), skin, 0, 0.78, 0.6));
  const snout = mesh(new THREE.CylinderGeometry(0.16, 0.17, 0.14, 10), snoutM, 0, 0.72, 0.95); snout.rotation.x = Math.PI / 2; m.add(snout);
  m.add(mesh(new THREE.SphereGeometry(0.03, 5, 4), dark, -0.05, 0.73, 1.02, false));
  m.add(mesh(new THREE.SphereGeometry(0.03, 5, 4), dark, 0.05, 0.73, 1.02, false));
  if (!roast) {
    m.add(mesh(new THREE.SphereGeometry(0.05, 6, 5), dark, -0.15, 0.88, 0.9, false));
    m.add(mesh(new THREE.SphereGeometry(0.05, 6, 5), dark, 0.15, 0.88, 0.9, false));
  } else {
    // 闭眼 + 苹果
    m.add(mesh(new THREE.BoxGeometry(0.1, 0.02, 0.02), dark, -0.15, 0.88, 0.93, false));
    m.add(mesh(new THREE.BoxGeometry(0.1, 0.02, 0.02), dark, 0.15, 0.88, 0.93, false));
    m.add(mesh(new THREE.SphereGeometry(0.15, 8, 6), mat(0xd62828), 0, 0.68, 1.12));
    m.add(mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.1, 4), mat(0x5a3a1a), 0, 0.85, 1.12, false));
  }
  for (const s of [-1, 1]) {
    const ear = mesh(new THREE.ConeGeometry(0.1, 0.2, 4), skin, s * 0.24, 1.05, 0.5); ear.rotation.z = -s * 0.4; m.add(ear);
  }
  const legs = [];
  for (const [lx, lz] of [[-0.28, 0.38], [0.28, 0.38], [-0.28, -0.38], [0.28, -0.38]]) {
    const pivot = new THREE.Group(); pivot.position.set(lx, 0.3, lz);
    pivot.add(mesh(new THREE.CylinderGeometry(0.09, 0.08, 0.3, 6), skin, 0, -0.15, 0));
    m.add(pivot); legs.push(pivot);
  }
  const tail = mesh(new THREE.TorusGeometry(0.07, 0.025, 5, 10), skin, 0, 0.62, -0.68); tail.rotation.y = Math.PI / 2; m.add(tail);
  // 烧焦小斗篷
  const cape = mesh(new THREE.BoxGeometry(0.78, 0.04, 0.75), mat(0x2a2326), 0, 0.98, -0.25); cape.rotation.x = -0.15; m.add(cape);
  m.add(mesh(new THREE.BoxGeometry(0.6, 0.045, 0.55), mat(0x6e1a2a), 0, 0.985, -0.22, false));
  // 太阳六边形红宝石
  const gem = mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.04, 6), mat(0xd7263d, { emissive: 0x8a0f1f, emissiveIntensity: 0.6 }), 0, 0.42, 0.7, false);
  gem.rotation.x = Math.PI / 2; m.add(gem);
  // 魔女帽 + 小火苗
  const hat = new THREE.Group(); hat.position.set(0, 1.12, 0.52); hat.rotation.x = -0.18;
  hat.add(mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.04, 12), mat(0x161216), 0, 0, 0));
  hat.add(mesh(new THREE.CylinderGeometry(0.26, 0.27, 0.08, 12), mat(0x7a1a2a), 0, 0.06, 0));
  const cone = mesh(new THREE.ConeGeometry(0.26, 0.62, 10), mat(0x161216), 0, 0.35, 0); cone.rotation.x = -0.15; hat.add(cone);
  const flame = new THREE.Group(); flame.position.set(0, 0.72, -0.06);
  flame.add(new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.22, 6), new THREE.MeshBasicMaterial({ color: 0xff7a1a })));
  const inner = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.13, 6), new THREE.MeshBasicMaterial({ color: 0xffe066 })); inner.position.y = -0.02; flame.add(inner);
  hat.add(flame);
  m.add(hat);
  return { group: g, model: m, legs, flame, kind: 'pig' };
}

const SKIN = 0xffd9b3;
function makeChef(job, name, isMe) {
  const g = new THREE.Group();
  const m = new THREE.Group(); g.add(m);
  const color = (C.JOBS[job] || C.JOBS.baker).color;
  m.add(mesh(new THREE.CapsuleGeometry(0.33, 0.5, 4, 10), mat(color), 0, 0.72, 0));
  m.add(mesh(new THREE.BoxGeometry(0.5, 0.45, 0.05), mat(0xffffff), 0, 0.7, 0.32)); // 围裙
  m.add(mesh(new THREE.SphereGeometry(0.3, 10, 8), mat(SKIN), 0, 1.42, 0));
  m.add(mesh(new THREE.SphereGeometry(0.04, 5, 4), mat(0x1a1a1a), -0.1, 1.46, 0.27, false));
  m.add(mesh(new THREE.SphereGeometry(0.04, 5, 4), mat(0x1a1a1a), 0.1, 1.46, 0.27, false));
  const arms = [];
  for (const s of [-1, 1]) {
    const pivot = new THREE.Group(); pivot.position.set(s * 0.42, 1.05, 0);
    pivot.add(mesh(new THREE.CapsuleGeometry(0.09, 0.38, 3, 6), mat(color), 0, -0.25, 0));
    pivot.add(mesh(new THREE.SphereGeometry(0.1, 6, 5), mat(SKIN), 0, -0.52, 0));
    m.add(pivot); arms.push(pivot);
  }
  const hat = new THREE.Group(); hat.position.y = 1.62; m.add(hat);
  if (job === 'baker') {
    hat.add(mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.25, 10), mat(0xffffff), 0, 0.1, 0));
    const top = mesh(new THREE.SphereGeometry(0.3, 10, 8), mat(0xffffff), 0, 0.32, 0); top.scale.y = 0.7; hat.add(top);
  } else if (job === 'rider') {
    hat.add(mesh(new THREE.SphereGeometry(0.34, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), mat(0xffc312), 0, -0.12, 0));
    hat.add(mesh(new THREE.BoxGeometry(0.4, 0.06, 0.15), mat(0x222222), 0, -0.05, 0.3));
  } else if (job === 'manager') {
    hat.add(mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.04, 12), mat(0x2d3436), 0, -0.05, 0));
    hat.add(mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.3, 10), mat(0x2d3436), 0, 0.12, 0));
    hat.add(mesh(new THREE.CylinderGeometry(0.245, 0.245, 0.06, 10), mat(0xc9a24a), 0, 0.0, 0));
  } else if (job === 'cashier') {
    hat.add(mesh(new THREE.CylinderGeometry(0.31, 0.31, 0.08, 12), mat(0xfd79a8), 0, -0.08, 0));
    const visor = mesh(new THREE.BoxGeometry(0.4, 0.04, 0.25), mat(0xfd79a8), 0, -0.1, 0.32); hat.add(visor);
  } else {
    hat.add(mesh(new THREE.SphereGeometry(0.34, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), mat(0xd63031), 0, -0.12, 0));
    hat.add(mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.04, 12), mat(0xd63031), 0, -0.12, 0));
  }
  const tag = textSprite(name || '观众', { size: 40, color: isMe ? '#ffd27a' : '#ffffff', scale: 1 });
  tag.position.y = 2.45; g.add(tag);
  return { group: g, model: m, arms, kind: 'chef' };
}

function createEnt(id, kind) {
  let e;
  if (kind === 'pig') e = makePig();
  else {
    const r = roster.find((p) => p.id === id);
    e = makeChef(r ? r.job : 'baker', r ? r.name : '', id === myId);
  }
  e.id = id; e.target = { x: 0, y: 0, z: 0, ry: 0 }; e.speed = 0; e.last = new THREE.Vector3();
  e.anim = 0; e.st = 0; e.smoke = 0; e.mark = 0; e.puffT = 0; e.phase = Math.random() * 10;
  e.group.traverse((o) => { o.frustumCulled = false; });
  scene.add(e.group);
  ents.set(id, e);
  return e;
}

function clearEnts() {
  for (const e of ents.values()) scene.remove(e.group);
  ents.clear();
  for (const o of oilObjs.values()) scene.remove(o.group);
  oilObjs.clear();
  for (const b of barrelObjs.values()) scene.remove(b);
  barrelObjs.clear();
  if (roastFocus) { scene.remove(roastFocus.obj); roastFocus = null; }
}

// 只有主播自己看得到的标记（脚下的圈）
const meRing = new THREE.Mesh(new THREE.RingGeometry(0.7, 0.85, 32), new THREE.MeshBasicMaterial({ color: 0x7dff9a, transparent: true, opacity: 0.8 }));
meRing.rotation.x = -Math.PI / 2; meRing.visible = false; scene.add(meRing);
// 观众面前可抓目标提示圈
const aimRing = new THREE.Mesh(new THREE.RingGeometry(0.65, 0.82, 24), new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.85 }));
aimRing.rotation.x = -Math.PI / 2; aimRing.visible = false; scene.add(aimRing);

// ================= 粒子与飘字 =================
const particles = [];
const puffGeo = new THREE.SphereGeometry(0.2, 6, 5);
function spawnPuff(x, y, z, { color = 0x888888, size = 1, vx = 0, vy = 0.6, vz = 0, life = 1.2, grow = 1.5, opacity = 0.8 } = {}) {
  if (particles.length > 500) return;
  const m = new THREE.Mesh(puffGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
  m.position.set(x, y, z); m.scale.setScalar(size); scene.add(m);
  particles.push({ m, vx, vy, vz, life, max: life, size, grow, opacity });
}
function burst(x, y, z, color, n = 24, speed = 4, size = 1.2) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, s = speed * (0.4 + Math.random() * 0.8);
    spawnPuff(x, y, z, { color, size: size * (0.6 + Math.random() * 0.6), vx: Math.cos(a) * s, vz: Math.sin(a) * s, vy: Math.random() * speed * 0.8, life: 0.8 + Math.random() * 0.5, grow: 2 });
  }
}
const floaters = [];
function floatText(text, x, y, z, color = '#ffffff') {
  const sp = textSprite(text, { size: 48, color, scale: 1.3 });
  sp.position.set(x, y, z); scene.add(sp);
  floaters.push({ sp, life: 1.6 });
}
const waves = [];
function spawnWave(x, z, maxR = 10.5, color = 0xffd27a) {
  const m = new THREE.Mesh(new THREE.RingGeometry(0.85, 1.0, 48), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, side: THREE.DoubleSide }));
  m.rotation.x = -Math.PI / 2; m.position.set(x, 0.08, z); scene.add(m);
  waves.push({ m, life: 0.85, max: 0.85, maxR });
}
function updateFx(dt) {
  for (let i = waves.length - 1; i >= 0; i--) {
    const w = waves[i]; w.life -= dt;
    if (w.life <= 0) { scene.remove(w.m); w.m.geometry.dispose(); w.m.material.dispose(); waves.splice(i, 1); continue; }
    const k = 1 - w.life / w.max;
    w.m.scale.setScalar(0.5 + k * w.maxR);
    w.m.material.opacity = 0.85 * (1 - k);
  }
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life -= dt;
    if (p.life <= 0) { scene.remove(p.m); p.m.material.dispose(); particles.splice(i, 1); continue; }
    p.m.position.x += p.vx * dt; p.m.position.y += p.vy * dt; p.m.position.z += p.vz * dt;
    p.vx *= 0.94; p.vz *= 0.94;
    const k = 1 - p.life / p.max;
    p.m.scale.setScalar(p.size * (1 + k * p.grow));
    p.m.material.opacity = p.opacity * (p.life / p.max);
  }
  for (let i = floaters.length - 1; i >= 0; i--) {
    const f = floaters[i];
    f.life -= dt; f.sp.position.y += dt * 1.2;
    f.sp.material.opacity = Math.min(1, f.life * 2);
    if (f.life <= 0) { scene.remove(f.sp); f.sp.material.map.dispose(); f.sp.material.dispose(); floaters.splice(i, 1); }
  }
}

let bannerTimer = 0;
function banner(text, dur = 2) {
  const b = $('banner');
  b.textContent = text; b.classList.remove('hidden');
  b.style.animation = 'none'; void b.offsetWidth; b.style.animation = '';
  bannerTimer = dur;
}

// ================= 网络 =================
function send(m) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(m)); }

function connect(onOpen) {
  if (ws && ws.readyState === 1) { onOpen(); return; }
  if (ws && ws.readyState === 0) { ws.addEventListener('open', onOpen, { once: true }); return; }
  ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host);
  ws.addEventListener('open', onOpen, { once: true });
  ws.onmessage = (ev) => handle(JSON.parse(ev.data));
  ws.onclose = () => {
    if (phase !== 'closed') { showLobbyError('与服务器的连接断开了，请刷新页面'); }
  };
}

function showLobbyError(msg) {
  showOnly('lobby');
  $('lobbyErr').textContent = msg;
}

function handle(m) {
  switch (m.t) {
    case 'error': $('lobbyErr').textContent = m.msg; break;
    case 'joined':
      myId = m.id; isHost = m.isHost; roomCode = m.code; phase = m.phase;
      history.replaceState(null, '', '?room=' + roomCode);
      if (phase === 'lobby') showOnly('room');
      break;
    case 'roster': roster = m.players; if (m.aiChefs != null) aiChefs = m.aiChefs; renderRoster(); break;
    case 'role':
      myRole = m.role; myEntityId = m.entityId;
      setupHud();
      break;
    case 'phase': onPhase(m.phase); break;
    case 's': onSnapshot(m); break;
    case 'me': updateCds(m.cd); break;
    case 'bread': breadList = m.list; if (m.eaten != null) breadEaten = m.eaten; if (m.goal != null) breadGoal = m.goal; updateBread(); break;
    case 'blind': {
      const b = $('blind'); b.style.transition = 'none'; b.style.opacity = '0.95';
      setTimeout(() => { b.style.transition = `opacity ${m.d}s ease-in`; b.style.opacity = '0'; }, 120);
      banner('噗！眼前一片面粉…', 1.6);
      break;
    }
    case 'fx': onFx(m); break;
    case 'emote': {
      const e = ents.get(m.id); if (!e) break;
      const em = ['', '🎉', '😂', '🤷'][m.n] || '❗';
      floatText(em, e.group.position.x, 2.9, e.group.position.z);
      break;
    }
    case 'result': showResult(m); break;
    case 'closed': phase = 'closed'; clearEnts(); showLobbyError(m.reason || '房间已关闭'); break;
  }
}

function onPhase(p) {
  phase = p;
  for (const pp of previewPigs) pp.group.visible = (p === 'lobby');
  if (p === 'lobby') {
    clearEnts(); myRole = null; myEntityId = null;
    showOnly('room'); renderRoster();
    camMode = 'follow';
  } else if (p === 'hide') {
    showOnly('hud');
    if (myRole === 'chef') $('curtain').classList.remove('hidden');
    else banner('混进猪群！学 AI 猪的样子', 3);
  } else if (p === 'play') {
    $('curtain').classList.add('hidden');
    banner(myRole === 'pig' ? '观众来抓你了！别露馅！' : '开始找真猪猪！', 2);
  } else if (p === 'end') {
    $('curtain').classList.add('hidden');
  }
}

function showOnly(which) {
  for (const id of ['lobby', 'room', 'hud', 'result']) $(id).classList.toggle('hidden', id !== which);
  if (which !== 'hud') { $('curtain').classList.add('hidden'); $('banner').classList.add('hidden'); }
}

function onFx(m) {
  const y = 1.5;
  switch (m.k) {
    case 'poof': SFX.play('poof'); burst(m.x, 0.6, m.z, 0xfffaf0, 30, 4, 1.6); floatText('噗！', m.x, 2.2, m.z, '#ffffff'); break;
    case 'caught': SFX.play('caught'); floatText('抓到了！', m.x, 2.6, m.z, '#ffd27a'); banner(`🐷 ${m.name} 抓到了猪猪！`, 2); break;
    case 'escape': SFX.play('escape'); burst(m.x, 1.2, m.z, 0xffb3c6, 16, 3); floatText('挣脱了！', m.x, 2.6, m.z, '#ffb3c6'); banner('猪猪挣脱了！', 1.5); break;
    case 'oven': SFX.play('oven'); banner('🔥 猪猪被塞进烤箱！快顶住门！', 2.2); break;
    case 'burst': SFX.play('burst'); burst(m.x, 1.2, m.z, 0xff7a1a, 40, 6, 1.4); banner('💥 烤箱门被撞开了！', 2); break;
    case 'bonk': SFX.play('bonk'); floatText('砰！', m.x, y + 1, m.z, '#ff8fab'); burst(m.x, 1, m.z, 0xffffff, 8, 2, 0.6); break;
    case 'fart': SFX.play('fart'); break;
    case 'spark': SFX.play('spark'); floatText('✨ 冒火星！', m.x, 2.5, m.z, '#ffd27a'); burst(m.x, 1, m.z, 0xff8a3c, 26, 4.5, 0.9); break;
    case 'oink': SFX.play('oink'); floatText('哼！', m.x, 2.1, m.z, '#cfe8ff'); break;
    case 'box': SFX.play('box'); floatText('📦 罩住了！', m.x, 2.4, m.z, '#ffd27a'); burst(m.x, 1, m.z, 0xffc312, 12, 3, 0.7); break;
    case 'megaphone': SFX.play('megaphone'); spawnWave(m.x, m.z, 10.5, 0xffd27a); floatText('📢 全体立正！', m.x, 2.8, m.z, '#ffd27a'); banner('📢 店长：全体立正！', 2); break;
    case 'cookie': SFX.play('cookie'); floatText('🍪 撒小饼干！', m.x, 2.0, m.z, '#ffd27a'); burst(m.x, 0.5, m.z, 0xd68a3c, 16, 3, 0.6); break;
    case 'spray': {
      SFX.play('spray');
      const fx = m.fx || 0, fz = m.fz || 1;
      for (let i = 0; i < 34; i++) {
        const spread = (Math.random() - 0.5) * 0.9;
        const ca = Math.cos(spread), sa = Math.sin(spread);
        const dx = fx * ca - fz * sa, dz = fx * sa + fz * ca;
        const sp = 5 + Math.random() * 8;
        spawnPuff(m.x - fx * 1.5, 0.8 + Math.random() * 0.4, m.z - fz * 1.5, { color: 0xe8f6ff, size: 0.9 + Math.random() * 0.7, vx: dx * sp, vz: dz * sp, vy: 0.3, life: 0.75, grow: 2.2 });
      }
      floatText('🧯 滋——', m.x, 2.2, m.z, '#cfe8ff');
      break;
    }
    case 'truefire': SFX.play('spark'); floatText('🔥 灭不掉！', m.x, 2.7, m.z, '#ff8a3c'); burst(m.x, 1.4, m.z, 0xff5a1a, 28, 5, 1.0); break;
    case 'wet': SFX.play('wet'); floatText('💧 灭了！', m.x, 2.1, m.z, '#9ad8ff'); break;
    case 'stampede': SFX.play('stampede'); banner('🐷 猪群暴走！快躲开！', 2); break;
    case 'eat': SFX.play('eat'); floatText('啊呜', m.x, 1.8, m.z, '#ffd27a'); break;
    case 'slip': SFX.play('slip'); floatText('💦 打滑！', m.x, 2.0, m.z, '#ffd27a'); break;
    case 'roomba': SFX.play('roomba'); burst(m.x, 0.6, m.z, 0x7dff9a, 10, 2.5, 0.6); break;
    case 'ignite': SFX.play('ignite'); burst(m.x, 0.5, m.z, 0xff6a1a, 24, 4, 1.0); floatText('🔥 油着火了！', m.x, 2.2, m.z, '#ff9a3c'); break;
    case 'burn': SFX.play('burn'); burst(m.x, 0.8, m.z, 0xff5a1a, 12, 3, 0.7); floatText('🔥 烫！', m.x, 2.1, m.z, '#ff8a3c'); break;
    case 'extinguish': SFX.play('extinguish'); burst(m.x, 0.6, m.z, 0xe8f6ff, 26, 3.5, 1.2); floatText('💨 扑灭！', m.x, 2.2, m.z, '#cfe8ff'); break;
    case 'barrel': SFX.play('barrel'); burst(m.x, 0.5, m.z, 0xd49428, 18, 3.5, 0.9); floatText('🛢️ 油泼了！', m.x, 2.0, m.z, '#ffd27a'); break;
    case 'hotpig': SFX.play('hotpig'); burst(m.x, 0.7, m.z, 0xff6a1a, 16, 3.5, 0.8); floatText('🔥 烫屁股！', m.x, 2.2, m.z, '#ff9a3c'); break;
  }
}

// ================= 快照 =================
let lastSnap = null;
function onSnapshot(s) {
  lastSnap = s;
  const seen = new Set();
  for (const p of s.pigs) {
    const [id, x, y, z, ry, anim, smoke, mark, st] = p;
    seen.add(id);
    let e = ents.get(id);
    if (!e) { e = createEnt(id, 'pig'); e.group.position.set(x, y, z); e.group.rotation.y = ry; }
    e.target.x = x; e.target.y = y; e.target.z = z; e.target.ry = ry;
    e.anim = anim; e.smoke = smoke; e.mark = mark; e.st = st;
  }
  for (const c of s.chefs) {
    const [id, x, y, z, ry, st] = c;
    seen.add(id);
    let e = ents.get(id);
    if (!e) { e = createEnt(id, 'chef'); e.group.position.set(x, y, z); e.group.rotation.y = ry; }
    e.target.x = x; e.target.y = y; e.target.z = z; e.target.ry = ry; e.st = st;
  }
  for (const [id, e] of ents) if (!seen.has(id)) { scene.remove(e.group); ents.delete(id); }

  const tl = Math.max(0, s.tl);
  $('timer').textContent = s.ph === 'hide' ? `${s.ht}s` : `${String(Math.floor(tl / 60)).padStart(2, '0')}:${String(tl % 60).padStart(2, '0')}`;
  $('curtainCount').textContent = s.ht;

  if (s.sg >= 0) { $('struggleWrap').classList.remove('hidden'); $('struggleBar').style.width = (s.sg * 100) + '%'; }
  else $('struggleWrap').classList.add('hidden');
  if (s.ov) {
    $('ovenWrap').classList.remove('hidden');
    $('roastBar').style.width = Math.min(100, s.ov[0] * 100) + '%';
    $('doorBar').style.width = Math.min(100, s.ov[1] * 100) + '%';
    $('holders').textContent = s.ov[2] ? `（${s.ov[2]} 人顶门）` : '（没人顶门！）';
  } else $('ovenWrap').classList.add('hidden');
}

function updateBread() {
  breadMeshes.forEach((m, i) => { m.visible = breadList.includes(i); });
  $('breadCount').textContent = `${breadEaten}/${breadGoal}`;
}

function updateCds(cd) {
  const r = roster.find((p) => p.id === myId);
  const jobCd = (C.JOBS[r?.job] || C.JOBS.baker).cd;
  const set = (id, v, maxCd) => {
    const el = $(id); if (!el || v == null) return;
    const cooling = v > 0;
    el.classList.toggle('cooling', cooling);
    const num = el.querySelector('.med-cd-num');
    if (num) num.textContent = cooling ? Math.ceil(v) : '';
    const sw = el.querySelector('.med-sweep');
    if (sw) sw.style.setProperty('--p', cooling ? `${Math.min(100, (v / maxCd) * 100)}%` : '0%');
  };
  if (myRole === 'pig') { set('cdFart', cd.fart, C.CD.fart); set('cdStampede', cd.stampede, C.CD.stampede); }
  else { set('cdDive', cd.dive, C.CD.dive); set('cdSkill', cd.skill, jobCd); }
}

function setupHud() {
  if (myRole === 'pig') {
    $('portraitIcon').textContent = '🐷';
    $('roleTag').textContent = '真猪猪';
    $('cds').classList.remove('hidden');
    $('chefCds').classList.add('hidden');
    $('help').innerHTML = '<kbd>WASD</kbd> 移动 · <kbd>空格</kbd> 跳/挣扎 · <kbd>E</kbd> 吃面包 · <kbd>1</kbd>吃 <kbd>2</kbd>睡 <kbd>3</kbd>滚 <kbd>4</kbd>立正 · <kbd>C</kbd> 镜头';
  } else {
    const r = roster.find((p) => p.id === myId);
    const jk = r?.job || 'baker';
    const job = C.JOBS[jk] || C.JOBS.baker;
    $('portraitIcon').textContent = JOB_ICONS[jk] || '👨‍🍳';
    $('roleTag').textContent = job.name;
    $('skillIcon').textContent = JOB_ICONS[jk] || '🥖';
    $('skillName').textContent = job.skill;
    $('cds').classList.add('hidden');
    $('chefCds').classList.remove('hidden');
    $('help').innerHTML = `<kbd>WASD</kbd> 移动 · <kbd>E</kbd> 抓/扔/进烤箱 · <kbd>F</kbd> 标记 · <kbd>1</kbd><kbd>2</kbd><kbd>3</kbd> 表情 · <kbd>C</kbd> 镜头`;
  }
}

// ================= 结果 =================
function showResult(m) {
  showOnly('result');
  const chefsWin = m.winner === 'chefs';
  SFX.play(chefsWin ? 'ding' : 'pigwin');
  $('resultTitle').textContent = chefsWin ? '🍖 烤乳猪出炉啦！' : '🐷 猪猪胜利！';
  $('resultReason').textContent = m.reason;
  let html = '';
  if (m.chefs.length) {
    const best = [...m.chefs].sort((a, b) => b.grabs - a.grabs)[0];
    const worst = [...m.chefs].sort((a, b) => (b.bonked + b.wrong) - (a.bonked + a.wrong))[0];
    if (chefsWin) html += `<div class="award">👑 主厨名单：${m.chefs.map((c) => c.name).join('、')}</div>`;
    if (best.grabs > 0) html += `<div class="award">🥇 最佳主厨：${best.name}（抓到真猪 ${best.grabs} 次）</div>`;
    if (worst.bonked + worst.wrong > 0) html += `<div class="award">🤕 最惨店员：${worst.name}（被撞飞 ${worst.bonked} 次，抓错假猪 ${worst.wrong} 次）</div>`;
    html += '<table><tr><th>观众</th><th>职业</th><th>抓到真猪</th><th>抓错假猪</th><th>被撞飞</th></tr>';
    for (const c of m.chefs) html += `<tr><td>${esc(c.name)}</td><td>${C.JOBS[c.job]?.name || ''}</td><td>${c.grabs}</td><td>${c.wrong}</td><td>${c.bonked}</td></tr>`;
    html += '</table>';
  }
  if (m.pig) html += `<div class="award">🐷 ${esc(m.pigName)}：吃掉面包 ${m.pig.bread} 个，逃脱 ${m.pig.escapes} 次</div>`;
  $('resultBody').innerHTML = html;
  $('btnRestart').classList.toggle('hidden', !isHost);
  $('resultWait').classList.toggle('hidden', isHost);

  if (chefsWin) {
    // 烤乳猪上桌
    const g = new THREE.Group();
    const table = mesh(new THREE.CylinderGeometry(1.4, 1.4, 0.12, 16), mat(0x8d5a3b), 0, 0.9, 0);
    const leg = mesh(new THREE.CylinderGeometry(0.15, 0.25, 0.9, 8), mat(0x6b4430), 0, 0.45, 0);
    const plate = mesh(new THREE.CylinderGeometry(1.0, 0.9, 0.06, 16), mat(0xf4f0e8), 0, 0.99, 0);
    const pig = makePig({ roast: true });
    pig.group.position.y = 1.0; pig.group.rotation.y = 0.4;
    g.add(table, leg, plate, pig.group);
    g.position.set(0, 0, 4.2);
    scene.add(g);
    roastFocus = { obj: g, pos: new THREE.Vector3(0, 1, 4.2), t: 0 };
    for (const e of ents.values()) if (e.st === 2) e.group.visible = false;
  }
}
function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

// ================= 大厅 UI =================
const params = new URLSearchParams(location.search);
if (params.get('room')) $('code').value = params.get('room').toUpperCase();
$('name').value = localStorage.getItem('rpn_name') || '';
function getName() { const n = $('name').value.trim(); localStorage.setItem('rpn_name', n); return n; }

$('btnCreate').onclick = () => {
  const name = getName(); if (!name) { $('lobbyErr').textContent = '先输入昵称哦'; return; }
  connect(() => send({ t: 'create', name }));
};
$('btnJoin').onclick = () => {
  const name = getName(); if (!name) { $('lobbyErr').textContent = '先输入昵称哦'; return; }
  const code = $('code').value.trim().toUpperCase(); if (code.length !== 4) { $('lobbyErr').textContent = '房间码是 4 位'; return; }
  connect(() => send({ t: 'join', name, code }));
};
$('code').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('btnJoin').click(); });
$('btnStart').onclick = () => send({ t: 'start' });
$('btnRestart').onclick = () => send({ t: 'restart' });
$('btnAsPig').onclick = () => send({ t: 'role', role: 'pig' });
$('btnAsChef').onclick = () => send({ t: 'role', role: 'chef' });
$('btnBotMinus').onclick = () => send({ t: 'bots', count: Math.max(0, aiChefs - 1) });
$('btnBotPlus').onclick = () => send({ t: 'bots', count: Math.min(6, aiChefs + 1) });
$('btnMute').textContent = SFX.isMuted() ? '🔇' : '🔊';
$('btnMute').onclick = () => { $('btnMute').textContent = SFX.toggleMute() ? '🔇' : '🔊'; };
$('btnCopy').onclick = () => {
  navigator.clipboard?.writeText($('inviteLink').textContent);
  $('btnCopy').innerHTML = '✅<small>已复制</small>';
  setTimeout(() => { $('btnCopy').innerHTML = '📋<small>复制</small>'; }, 1500);
};

function renderRoster() {
  if (phase !== 'lobby') return;
  const me = roster.find((p) => p.id === myId);
  const amChef = me ? me.role === 'chef' : !isHost;
  $('roomCode').textContent = roomCode;
  $('inviteLink').textContent = `${location.origin}/?room=${roomCode}`;
  const listHtml = roster.map((p) => {
    const ico = p.role === 'pig' ? '🐷' : (JOB_ICONS[p.job] || '👨‍🍳');
    const tagCls = p.role === 'pig' ? 'tag pig' : 'tag';
    const tagTxt = p.role === 'pig' ? '主播猪猪' : `✓ ${C.JOBS[p.job]?.name || '准备就绪'}`;
    return `<li><span class="p-left"><span class="p-ava">${ico}</span>${esc(p.name)}${p.id === myId ? '（你）' : ''}</span><span class="${tagCls}">${tagTxt}</span></li>`;
  }).join('');
  const botHint = aiChefs > 0 ? `<li><span class="p-left"><span class="p-ava">🤖</span>AI 观众 × ${aiChefs}</span><span class="tag">✓ 陪玩就绪</span></li>` : '';
  $('playerList').innerHTML = listHtml + botHint;
  $('hostOpts').classList.toggle('hidden', !isHost);
  if (isHost) {
    $('btnAsPig').classList.toggle('sel', !amChef);
    $('btnAsChef').classList.toggle('sel', amChef);
    $('botCount').textContent = aiChefs;
  }
  $('btnStart').classList.toggle('hidden', !isHost);
  $('waitHint').textContent = isHost ? '可以切身份或加 AI 观众单人试玩，也可以把小票房间码发给朋友' : '等待房主点击开始游戏…';
  $('jobBox').classList.toggle('hidden', !amChef);
  if (amChef) {
    const curJob = me?.job || 'baker';
    $('jobs').innerHTML = Object.entries(C.JOBS).map(([k, j]) =>
      `<button data-job="${k}" class="${curJob === k ? 'sel' : ''}"><span class="job-ico">${JOB_ICONS[k] || '👨‍🍳'}</span><span class="job-name">${j.name}</span><span class="job-skill">${j.skill} · ${j.cd}s</span></button>`).join('');
    $('jobs').querySelectorAll('button').forEach((b) => { b.onclick = () => send({ t: 'job', job: b.dataset.job }); });
    const cj = C.JOBS[curJob] || C.JOBS.baker;
    $('jobDesc').textContent = `【${cj.name} · ${cj.skill}】${cj.desc}`;
  }
}

// ================= 输入 =================
const keys = new Set();
let lastIn = { mx: 9, mz: 9 };
function readMove() {
  let mx = 0, mz = 0;
  if (keys.has('KeyW') || keys.has('ArrowUp')) mz -= 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) mz += 1;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) mx -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) mx += 1;
  const l = Math.hypot(mx, mz); if (l > 0) { mx /= l; mz /= l; }
  return { mx: Math.round(mx * 100) / 100, mz: Math.round(mz * 100) / 100 };
}
function sendInput(force) {
  if (phase !== 'hide' && phase !== 'play') return;
  const v = readMove();
  if (force || v.mx !== lastIn.mx || v.mz !== lastIn.mz) { send({ t: 'in', ...v }); lastIn = v; }
}
setInterval(() => sendInput(true), 250);

addEventListener('keydown', (e) => {
  if (document.activeElement && document.activeElement.tagName === 'INPUT') return;
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
  if (!e.repeat) onKeyAction(e.code);
  keys.add(e.code); sendInput();
});
addEventListener('keyup', (e) => { keys.delete(e.code); sendInput(); });
addEventListener('blur', () => { keys.clear(); sendInput(); });

function onKeyAction(code) {
  if (phase !== 'hide' && phase !== 'play') return;
  const pig = myRole === 'pig';
  const act = (a, n) => send({ t: 'act', a, n });
  switch (code) {
    case 'Space': act('jump'); break;
    case 'ShiftLeft': case 'ShiftRight': act(pig ? 'fart' : 'dive'); break;
    case 'KeyE': act(pig ? 'eat' : 'grab'); break;
    case 'KeyR': if (!pig) act('skill'); break;
    case 'KeyF': if (!pig) act('mark'); break;
    case 'KeyQ': if (pig) act('stampede'); break;
    case 'Digit1': act('emote', 1); break;
    case 'Digit2': act('emote', 2); break;
    case 'Digit3': act('emote', 3); break;
    case 'Digit4': if (pig) act('emote', 4); break;
    case 'KeyC': camMode = camMode === 'follow' ? 'overview' : 'follow'; break;
  }
}

// ================= 动画循环 =================
const markSprite = () => { const s = textSprite('?', { size: 64, color: '#ffd27a', bg: 'rgba(163,34,63,0.9)', scale: 1.1 }); return s; };
const zzzSprite = () => textSprite('Zzz', { size: 40, color: '#cfe8ff', bg: null, scale: 1 });
const saluteSprite = () => textSprite('🫡 立正!', { size: 44, color: '#ffd27a', bg: 'rgba(108,92,231,0.88)', scale: 1.15 });
const camTarget = new THREE.Vector3();
const tmp = new THREE.Vector3();
let time = 0;
const clock = new THREE.Clock();

function lerpAngle(a, b, t) {
  let d = ((b - a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
  return a + d * t;
}

function animatePig(e, dt) {
  const m = e.model, t = time + e.phase;
  m.rotation.set(0, 0, 0); m.position.set(0, 0, 0);
  e.group.visible = e.st !== 2;
  const walk = Math.min(1, e.speed / 4);
  let legSwing = Math.sin(t * 16) * 0.7 * walk;
  if (e.st === 1) { // 被扛着：四脚朝天乱蹬
    m.rotation.z = Math.PI; m.position.y = 1.1;
    legSwing = Math.sin(t * 30) * 0.9;
  } else if (e.st === 4) { // 被扔飞
    m.rotation.x = t * 12; m.position.y = 0.5;
  } else if (e.st === 3) {
    m.rotation.z = Math.sin(t * 8) * 0.35;
  } else if (e.anim === 1) {
    m.rotation.x = 0.35 + Math.sin(t * 10) * 0.08;
  } else if (e.anim === 2) {
    m.rotation.z = Math.PI / 2 * 0.95; m.position.y = 0.05;
  } else if (e.anim === 3) {
    m.rotation.z = (t * 9) % (Math.PI * 2); m.position.y = 0.45;
  } else if (e.anim === 4) {
    // 全体立正：直立坐起敬礼！
    m.rotation.x = -0.75; m.position.y = 0.32 + Math.abs(Math.sin(t * 10)) * 0.06;
    legSwing = 0;
  } else {
    m.position.y = Math.abs(Math.sin(t * 16)) * 0.08 * walk;
    m.rotation.z = Math.sin(t * 8) * 0.05 * walk;
  }
  e.legs[0].rotation.x = e.anim === 4 ? -1.1 : legSwing; e.legs[3].rotation.x = legSwing;
  e.legs[1].rotation.x = e.anim === 4 ? -1.1 : -legSwing; e.legs[2].rotation.x = -legSwing;
  // 被灭火器浇灭的假猪：帽尖火苗消失
  e.flame.visible = e.st !== 6;
  e.flame.scale.set(1, 1 + Math.sin(t * 22) * 0.25, 1);
  // 火屁烟雾
  if (e.smoke && e.group.visible) {
    e.puffT -= dt;
    if (e.puffT <= 0) {
      e.puffT = 0.05;
      const ry = e.group.rotation.y, p = e.group.position;
      spawnPuff(p.x - Math.sin(ry) * 0.7, p.y + 0.5, p.z - Math.cos(ry) * 0.7, { color: Math.random() < 0.3 ? 0xff8a3c : 0x777777, size: 0.9, life: 1.1 });
    }
  }
  // 问号标记
  if (e.mark && !e.markSp) { e.markSp = markSprite(); e.markSp.position.y = 2.4; e.group.add(e.markSp); }
  if (!e.mark && e.markSp) { e.group.remove(e.markSp); e.markSp = null; }
  if (e.markSp) e.markSp.position.y = 2.4 + Math.sin(time * 5) * 0.1;
  // 睡觉 Zzz
  const sleeping = e.anim === 2 && e.st === 0;
  if (sleeping && !e.zzz) { e.zzz = zzzSprite(); e.group.add(e.zzz); }
  if (!sleeping && e.zzz) { e.group.remove(e.zzz); e.zzz = null; }
  if (e.zzz) e.zzz.position.set(0.3, 1.5 + (time % 1.5) * 0.4, 0);
  // 立正敬礼标记
  const saluting = e.anim === 4 && e.st === 0;
  if (saluting && !e.saluteSp) { e.saluteSp = saluteSprite(); e.group.add(e.saluteSp); }
  if (!saluting && e.saluteSp) { e.group.remove(e.saluteSp); e.saluteSp = null; }
  if (e.saluteSp) e.saluteSp.position.set(0, 2.55 + Math.sin(time * 8) * 0.08, 0);
  // 外卖箱罩住
  const trapped = e.st === 5;
  if (trapped && !e.trapBox) {
    e.trapBox = mesh(new THREE.BoxGeometry(1.3, 1.3, 1.3), mat(0xffc312, { transparent: true, opacity: 0.72 }), 0, 0.75, 0, false);
    e.group.add(e.trapBox);
  }
  if (!trapped && e.trapBox) { e.group.remove(e.trapBox); e.trapBox = null; }
}

function animateChef(e) {
  const m = e.model, t = time + e.phase;
  m.rotation.set(0, 0, 0); m.position.set(0, 0, 0);
  const walk = Math.min(1, e.speed / 4);
  let armA = Math.sin(t * 14) * 0.8 * walk, armB = -armA;
  if (e.st === 1) { m.rotation.x = -Math.PI / 2; m.position.y = 0.35; m.rotation.z = Math.sin(t * 6) * 0.2; }
  else if (e.st === 2) { m.rotation.x = Math.PI / 2 * 0.9; m.position.y = 0.4; armA = armB = -Math.PI; }
  else if (e.st === 3) { armA = armB = -Math.PI * 0.95; m.position.y = Math.abs(Math.sin(t * 14)) * 0.06 * walk; }
  else { m.rotation.x = walk * 0.15; m.position.y = Math.abs(Math.sin(t * 14)) * 0.08 * walk; m.rotation.z = Math.sin(t * 7) * 0.06 * walk; }
  e.arms[0].rotation.x = armA; e.arms[1].rotation.x = armB;
}

function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, clock.getDelta());
  time += dt;
  const k = 1 - Math.exp(-dt * 14);
  for (const e of ents.values()) {
    e.last.copy(e.group.position);
    e.group.position.x += (e.target.x - e.group.position.x) * k;
    e.group.position.y += (e.target.y - e.group.position.y) * k;
    e.group.position.z += (e.target.z - e.group.position.z) * k;
    e.group.rotation.y = lerpAngle(e.group.rotation.y, e.target.ry, k);
    const sp = Math.hypot(e.group.position.x - e.last.x, e.group.position.z - e.last.z) / Math.max(dt, 1e-3);
    e.speed += (sp - e.speed) * 0.25;
    if (e.kind === 'pig') animatePig(e, dt); else animateChef(e);
  }

  // 主播自己的圈
  const me = ents.get(myEntityId);
  meRing.visible = !!(me && myRole === 'pig' && me.group.visible && phase !== 'end');
  if (meRing.visible) { meRing.position.set(me.group.position.x, 0.03, me.group.position.z); meRing.material.opacity = 0.5 + Math.sin(time * 4) * 0.3; }
  // 观众面前的抓猪目标提示圈
  aimRing.visible = false;
  if (me && myRole === 'chef' && me.st !== 3 && phase === 'play') {
    const fx = Math.sin(me.group.rotation.y), fz = Math.cos(me.group.rotation.y);
    let best = null, bs = 1e9;
    for (const pg of ents.values()) {
      if (pg.kind !== 'pig' || !pg.group.visible || pg.st === 1 || pg.st === 2) continue;
      const dx = pg.group.position.x - me.group.position.x, dz = pg.group.position.z - me.group.position.z, d = Math.hypot(dx, dz);
      if (d > C.GRAB_RANGE + 0.2) continue;
      const dot = d > 0.01 ? (dx * fx + dz * fz) / d : 1;
      if (d > 1.35 && dot < 0.15) continue;
      const sc = d * (1.5 - dot); if (sc < bs) { bs = sc; best = pg; }
    }
    if (best) { aimRing.visible = true; aimRing.position.set(best.group.position.x, 0.04, best.group.position.z); }
  }

  // 烤箱
  const roasting = !!(lastSnap && lastSnap.ov && phase === 'play');
  if (lastSnap && lastSnap.rm) {
    lastSnap.rm.forEach(([x, z, ry], i) => {
      const rm = roombaMeshes[i]; if (!rm) return;
      rm.position.x += (x - rm.position.x) * k;
      rm.position.z += (z - rm.position.z) * k;
      rm.rotation.y = lerpAngle(rm.rotation.y, ry, k);
    });
  }
  if (lastSnap && lastSnap.oils) {
    const seen = new Set();
    for (const [id, x, z, r, on] of lastSnap.oils) {
      seen.add(id);
      let o = oilObjs.get(id);
      if (!o) { o = makeOilObj(x, z, r); oilObjs.set(id, o); }
      o.fire.visible = !!on;
      if (on) {
        o.fire.children.forEach((ch, idx) => {
          if (ch.isMesh) ch.scale.set(1 + Math.sin(time * 16 + idx) * 0.15, 0.85 + Math.sin(time * 22 + idx * 2) * 0.3, 1);
        });
        if (Math.random() < 0.22) {
          spawnPuff(o.x + (Math.random() - 0.5) * o.r, 0.7, o.z + (Math.random() - 0.5) * o.r, { color: Math.random() < 0.5 ? 0xff7a1a : 0x555555, size: 0.7, vy: 1.6, life: 0.9 });
        }
      }
    }
    for (const [id, o] of oilObjs) if (!seen.has(id)) { scene.remove(o.group); oilObjs.delete(id); }
  }
  if (lastSnap && lastSnap.brl) {
    const seen = new Set();
    for (const [id, x, z] of lastSnap.brl) {
      seen.add(id);
      let b = barrelObjs.get(id);
      if (!b) { b = makeBarrelObj(x, z); barrelObjs.set(id, b); }
      b.position.y = Math.sin(time * 3 + x) * 0.04;
    }
    for (const [id, b] of barrelObjs) if (!seen.has(id)) { scene.remove(b); barrelObjs.delete(id); }
  }
  ovenWindowMat.emissiveIntensity = roasting ? 1.2 + Math.sin(time * 12) * 0.4 : 0.15;
  ovenLight.intensity = roasting ? 25 + Math.sin(time * 10) * 8 : 0;
  ovenRing.material.opacity = roasting ? 0.6 + Math.sin(time * 8) * 0.3 : 0.3;
  if (roasting && Math.random() < 0.3) spawnPuff(C.MAP.oven.x + 1, C.MAP.oven.h + 1.8, C.MAP.oven.z - 0.5, { color: 0x555555, size: 1.2, vy: 1.5, life: 2 });
  if (roastFocus && Math.random() < 0.2) spawnPuff(roastFocus.pos.x, 2.4, roastFocus.pos.z + 0.4, { color: 0xaaaaaa, size: 0.6, vy: 1, life: 1.5, opacity: 0.5 });

  // 大厅预览小猪悠闲转圈
  if (phase === 'lobby') {
    for (const p of previewPigs) {
      const a = time * 0.55 + p.phase;
      const nx = p.homeX + Math.cos(a) * 1.6, nz = p.homeZ + Math.sin(a) * 1.2;
      p.group.rotation.y = Math.atan2(nx - p.group.position.x, nz - p.group.position.z);
      p.group.position.set(nx, Math.abs(Math.sin(time * 9 + p.phase)) * 0.08, nz);
      const sw = Math.sin(time * 12 + p.phase) * 0.5;
      p.legs[0].rotation.x = p.legs[3].rotation.x = sw;
      p.legs[1].rotation.x = p.legs[2].rotation.x = -sw;
      p.flame.scale.set(1, 1 + Math.sin(time * 20 + p.phase) * 0.25, 1);
    }
  }

  // 镜头
  let offset;
  if (roastFocus) { camTarget.lerp(roastFocus.pos, 1 - Math.exp(-dt * 3)); offset = tmp.set(0, 4.5, 6.5); }
  else if (phase === 'lobby') {
    // 大厅把烘焙店和烤箱偏左展示，给右侧排班板留出舒适空间
    camTarget.lerp(tmp.set(3.5, 0.5, 0.5), 1 - Math.exp(-dt * 3));
    offset = new THREE.Vector3(Math.sin(time * 0.15) * 2.5 - 2, 13.5, 15.5);
  }
  else if (camMode === 'overview' || !me) { camTarget.lerp(tmp.set(0, 0, 0), 1 - Math.exp(-dt * 3)); offset = new THREE.Vector3(0, 30, 24); }
  else { camTarget.lerp(me.group.position, 1 - Math.exp(-dt * 6)); offset = tmp.set(0, 14, 11.5); }
  const desired = new THREE.Vector3().copy(camTarget).add(offset);
  camera.position.lerp(desired, 1 - Math.exp(-dt * 5));
  camera.lookAt(camTarget.x, camTarget.y + 0.5, camTarget.z);

  if (bannerTimer > 0) { bannerTimer -= dt; if (bannerTimer <= 0) $('banner').classList.add('hidden'); }
  updateFx(dt);
  renderer.render(scene, camera);
}
frame();
