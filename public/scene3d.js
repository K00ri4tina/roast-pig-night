// 烤乳猪之夜 —— 高性能 3D 烘焙店场景与共享几何体圆润角色建模
import * as THREE from 'three';
import * as C from './shared.js';

const matCache = new Map();
export function mat(color, extra) {
  if (extra) return new THREE.MeshStandardMaterial({ color, roughness: 0.78, ...extra });
  if (!matCache.has(color)) matCache.set(color, new THREE.MeshStandardMaterial({ color, roughness: 0.78 }));
  return matCache.get(color);
}
export function mesh(geo, material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  return m;
}

export function textSprite(text, { size = 48, color = '#ffffff', bg = 'rgba(74,38,18,0.82)', scale = 1 } = {}) {
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d');
  const font = `900 ${size}px "PingFang SC", "Microsoft YaHei", sans-serif`;
  ctx.font = font;
  const w = Math.ceil(ctx.measureText(text).width + size * 0.8);
  const h = Math.ceil(size * 1.48);
  c.width = w; c.height = h;
  ctx.font = font;
  if (bg) {
    ctx.fillStyle = bg;
    const r = h / 2.2;
    ctx.beginPath();
    ctx.moveTo(r, 0); ctx.lineTo(w - r, 0); ctx.quadraticCurveTo(w, 0, w, r); ctx.lineTo(w, h - r);
    ctx.quadraticCurveTo(w, h, w - r, h); ctx.lineTo(r, h); ctx.quadraticCurveTo(0, h, 0, h - r); ctx.lineTo(0, r);
    ctx.quadraticCurveTo(0, 0, r, 0); ctx.fill();
    ctx.strokeStyle = 'rgba(255,220,160,0.45)'; ctx.lineWidth = Math.max(2, size * 0.06); ctx.stroke();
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

// 共享的柔和卡通接触阴影（替代昂贵的实时 ShadowMap，流畅 60fps！）
function makeShadowTex() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
  g.addColorStop(0, 'rgba(38, 18, 8, 0.48)');
  g.addColorStop(0.65, 'rgba(38, 18, 8, 0.22)');
  g.addColorStop(1, 'rgba(38, 18, 8, 0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
const SHADOW_MAT = new THREE.MeshBasicMaterial({ map: makeShadowTex(), transparent: true, depthWrite: false });
const SHADOW_GEO = new THREE.PlaneGeometry(1, 1);
function blobShadow(sx, sz = sx) {
  const m = new THREE.Mesh(SHADOW_GEO, SHADOW_MAT);
  m.rotation.x = -Math.PI / 2; m.position.y = 0.014; m.scale.set(sx, sz, 1);
  return m;
}

// ================= 程序化贴图 =================
function makeFloorTex() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const ctx = c.getContext('2d');
  const cols = ['#d8a97e', '#cc996d', '#dfb489', '#c48f62'];
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    ctx.fillStyle = cols[(i + j * 2 + ((i * j) % 2)) % cols.length];
    ctx.fillRect(i * 64, j * 64, 64, 64);
    ctx.fillStyle = 'rgba(255,240,215,0.12)';
    ctx.fillRect(i * 64 + 3, j * 64 + 3, 58, 5);
    ctx.strokeStyle = 'rgba(92,54,28,0.34)'; ctx.lineWidth = 2;
    ctx.strokeRect(i * 64 + 1, j * 64 + 1, 62, 62);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(10, 7); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeBrickTex() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#5c3324'; ctx.fillRect(0, 0, 128, 128);
  const shades = ['#b45238', '#a34630', '#c25e40', '#963d29'];
  for (let row = 0; row < 8; row++) {
    const off = (row % 2) * 16;
    for (let col = -1; col < 5; col++) {
      ctx.fillStyle = shades[(row * 3 + col + 8) % shades.length];
      ctx.fillRect(col * 32 + off + 1.5, row * 16 + 1.5, 29, 13);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeWoodTex(base = '#9a6037', grain = '#7c4824') {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = base; ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = grain; ctx.lineWidth = 2;
  for (let y = 0; y < 128; y += 16) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(128, y); ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeWindowTex() {
  const c = document.createElement('canvas'); c.width = 160; c.height = 96;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#243259'; ctx.fillRect(0, 0, 160, 96);
  ctx.fillStyle = '#fff0a8';
  for (const [x, y, r] of [[28, 24, 2.5], [64, 18, 2], [110, 26, 2.5], [96, 62, 2], [44, 68, 2]]) {
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = '#ffe484'; ctx.beginPath(); ctx.arc(130, 26, 11, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#8d5228'; ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, 154, 90);
  ctx.beginPath(); ctx.moveTo(80, 0); ctx.lineTo(80, 96); ctx.moveTo(0, 48); ctx.lineTo(160, 48); ctx.stroke();
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function makeOilTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 192;
  const ctx = c.getContext('2d');
  const sc = 192 / 256;
  const blobs = [
    [128, 128, 72], [96, 114, 52], [162, 138, 48], [120, 166, 44], [152, 96, 40],
    [76, 152, 30], [184, 110, 26], [62, 96, 14], [198, 162, 12], [142, 206, 10], [92, 62, 9],
  ];
  ctx.fillStyle = 'rgba(145, 92, 22, 0.72)';
  for (const [x, y, r] of blobs) { ctx.beginPath(); ctx.arc(x * sc, y * sc, r * sc, 0, Math.PI * 2); ctx.fill(); }
  const grad = ctx.createRadialGradient(118 * sc, 116 * sc, 10 * sc, 128 * sc, 128 * sc, 88 * sc);
  grad.addColorStop(0, 'rgba(66, 38, 12, 0.94)');
  grad.addColorStop(0.65, 'rgba(38, 22, 7, 0.92)');
  grad.addColorStop(1, 'rgba(98, 56, 14, 0.78)');
  ctx.fillStyle = grad;
  for (const [x, y, r] of blobs) { ctx.beginPath(); ctx.arc(x * sc, y * sc, r * 0.86 * sc, 0, Math.PI * 2); ctx.fill(); }
  ctx.strokeStyle = 'rgba(255, 226, 150, 0.48)'; ctx.lineWidth = 5; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(118 * sc, 120 * sc, 42 * sc, Math.PI * 1.08, Math.PI * 1.48); ctx.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ================= 共享角色几何体池（30只猪零重复建Buffer） =================
const PG = {
  body: new THREE.SphereGeometry(0.56, 12, 10),
  head: new THREE.SphereGeometry(0.41, 12, 10),
  snout: new THREE.CylinderGeometry(0.17, 0.19, 0.14, 10),
  eye: new THREE.SphereGeometry(0.06, 6, 6),
  cheek: new THREE.SphereGeometry(0.072, 6, 5),
  ear: new THREE.ConeGeometry(0.12, 0.24, 6),
  leg: new THREE.CylinderGeometry(0.085, 0.075, 0.28, 6),
  cape: new THREE.SphereGeometry(0.58, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.42),
  gem: new THREE.CylinderGeometry(0.085, 0.085, 0.045, 6),
  hatBrim: new THREE.CylinderGeometry(0.46, 0.48, 0.05, 12),
  hatBand: new THREE.CylinderGeometry(0.26, 0.28, 0.1, 12),
  hatCone: new THREE.ConeGeometry(0.26, 0.6, 10),
  flame: new THREE.ConeGeometry(0.085, 0.24, 6),
  apple: new THREE.SphereGeometry(0.16, 8, 8),
};
const CG = {
  body: new THREE.CapsuleGeometry(0.35, 0.46, 4, 10),
  apron: new THREE.BoxGeometry(0.48, 0.46, 0.08),
  head: new THREE.SphereGeometry(0.34, 12, 10),
  eye: new THREE.SphereGeometry(0.048, 6, 5),
  arm: new THREE.CapsuleGeometry(0.095, 0.36, 3, 6),
};
const MAT_PIG_SKIN = mat(0xffb3c6, { roughness: 0.62 });
const MAT_PIG_ROAST = mat(0xc87a28, { roughness: 0.38 });
const MAT_PIG_SNOUT = mat(0xff8fab, { roughness: 0.55 });
const MAT_PIG_SNOUT_ROAST = mat(0xa85d1c, { roughness: 0.45 });
const MAT_CHEEK = mat(0xff7096, { roughness: 0.6 });
const MAT_DARK = mat(0x1f1218, { roughness: 0.25 });
const MAT_CAPE = mat(0x2d2430, { roughness: 0.85, side: THREE.DoubleSide });
const MAT_GEM = mat(0xe62945, { emissive: 0x990f24, emissiveIntensity: 0.65, roughness: 0.2 });
const MAT_HAT = mat(0x26202c);
const MAT_HAT_BAND = mat(0x8e2236);
const MAT_FLAME = new THREE.MeshBasicMaterial({ color: 0xff8c24 });
const MAT_SKIN = mat(0xffdfc2, { roughness: 0.6 });

// ================= 烘焙店精细场景（低 DrawCall 版） =================
export function buildBakeryScene(scene) {
  const M = C.MAP;
  const woodMat = new THREE.MeshStandardMaterial({ map: makeWoodTex('#9f643b', '#7b4724'), roughness: 0.72 });
  const darkWoodMat = new THREE.MeshStandardMaterial({ map: makeWoodTex('#6e4124', '#4f2d18'), roughness: 0.78 });
  const counterTopMat = new THREE.MeshStandardMaterial({ color: 0xf4e3c8, roughness: 0.55 });
  const brickMat = new THREE.MeshStandardMaterial({ map: makeBrickTex(), roughness: 0.85 });

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(M.maxX - M.minX, M.maxZ - M.minZ), new THREE.MeshStandardMaterial({ map: makeFloorTex(), roughness: 0.82 }));
  floor.rotation.x = -Math.PI / 2; scene.add(floor);
  const outside = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshBasicMaterial({ color: 0x241620 }));
  outside.rotation.x = -Math.PI / 2; outside.position.y = -0.04; scene.add(outside);

  for (const w of M.walls) {
    const isLow = w.h < 1.2;
    scene.add(mesh(new THREE.BoxGeometry(w.hx * 2, w.h, w.hz * 2), isLow ? darkWoodMat : mat(0xf2e2c9, { roughness: 0.88 }), w.x, w.h / 2, w.z));
    if (!isLow) scene.add(mesh(new THREE.BoxGeometry(w.hx * 2 + 0.08, 1.25, w.hz * 2 + 0.08), woodMat, w.x, 0.625, w.z));
    scene.add(mesh(new THREE.BoxGeometry(w.hx * 2 + 0.14, 0.22, w.hz * 2 + 0.14), darkWoodMat, w.x, w.h + 0.05, w.z));
  }

  // 后墙夜景星空窗 × 3（单张贴图，极省 DrawCall）
  const winMat = new THREE.MeshBasicMaterial({ map: makeWindowTex() });
  const winGeo = new THREE.PlaneGeometry(3.1, 1.85);
  for (const wx of [-12, 0, 12]) scene.add(mesh(winGeo, winMat, wx, 2.25, -13.94));

  // 挂在后墙的暖黄小彩灯（用 InstancedMesh，30 颗灯只需 1 次 DrawCall！）
  const bulbCoords = [];
  for (let i = -18; i <= 18; i += 2.6) bulbCoords.push([i, 3.02 - Math.abs(Math.sin(i * 0.45)) * 0.32, -13.8]);
  for (const sx of [-19.8, 19.8]) for (let z = -12; z <= 12; z += 4) bulbCoords.push([sx, 2.98 - Math.abs(Math.sin(z * 0.4)) * 0.28, z]);
  const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.11, 6, 6), new THREE.MeshBasicMaterial({ color: 0xffe28a }), bulbCoords.length);
  const dummy = new THREE.Object3D();
  bulbCoords.forEach(([x, y, z], i) => { dummy.position.set(x, y, z); dummy.updateMatrix(); bulbs.setMatrixAt(i, dummy.matrix); });
  scene.add(bulbs);

  // 四角木桶
  const barrelGeo = new THREE.CylinderGeometry(0.56, 0.5, 1.12, 10);
  for (const [bx, bz] of [[-18.8, -12.6], [18.8, -12.6], [-18.8, 12.2], [18.8, 12.2]]) {
    scene.add(mesh(barrelGeo, woodMat, bx, 0.56, bz));
  }

  // 精细家具（低 DrawCall）
  const sackGeo = new THREE.SphereGeometry(0.58, 10, 8);
  const flourMat = new THREE.MeshBasicMaterial({ color: 0xfaf4e8, transparent: true, opacity: 0.58, depthWrite: false });
  const loafGeo = new THREE.CapsuleGeometry(0.16, 0.36, 4, 8);
  const loafMat = mat(0xdf8f38);
  for (const b of M.boxes) {
    if (b.type === 'sacks') {
      const fp = new THREE.Mesh(new THREE.CircleGeometry(1.4, 12), flourMat);
      fp.rotation.x = -Math.PI / 2; fp.position.set(b.x, 0.012, b.z); scene.add(fp);
      for (const [ox, oz, sc] of [[-0.5, 0.32, 1.0], [0.52, 0.2, 0.94], [0.04, -0.46, 1.1]]) {
        const s = mesh(sackGeo, mat(0xe6d3b1), b.x + ox, 0.48 * sc, b.z + oz);
        s.scale.set(sc, 1.15 * sc, 0.92 * sc); scene.add(s);
      }
      continue;
    }
    if (b.type === 'shelf') {
      const g = new THREE.Group(); g.position.set(b.x, 0, b.z);
      for (const sx of [-b.hx + 0.08, b.hx - 0.08]) for (const sz of [-b.hz + 0.1, b.hz - 0.1]) {
        g.add(mesh(new THREE.BoxGeometry(0.14, b.h, 0.14), darkWoodMat, sx, b.h / 2, sz));
      }
      for (const sy of [0.24, 1.15, 2.0, b.h - 0.06]) g.add(mesh(new THREE.BoxGeometry(b.hx * 2, 0.1, b.hz * 2), woodMat, 0, sy, 0));
      for (let z = -b.hz + 0.8; z <= b.hz - 0.8; z += 1.6) {
        const l = mesh(loafGeo, loafMat, 0, 2.2, z); l.rotation.x = Math.PI / 2; g.add(l);
      }
      scene.add(g);
      continue;
    }
    const g = new THREE.Group(); g.position.set(b.x, 0, b.z);
    if (b.crawlUnder) {
      for (const lx of [-b.hx + 0.16, b.hx - 0.16]) for (const lz of [-b.hz + 0.14, b.hz - 0.14]) {
        g.add(mesh(new THREE.BoxGeometry(0.24, b.h - 0.14, 0.24), darkWoodMat, lx, (b.h - 0.14) / 2, lz));
      }
      g.add(mesh(new THREE.BoxGeometry(b.hx * 2, 0.2, b.hz * 2), woodMat, 0, b.h - 0.22, 0));
    } else {
      g.add(mesh(new THREE.BoxGeometry(b.hx * 2, b.h - 0.14, b.hz * 2), woodMat, 0, (b.h - 0.14) / 2, 0));
    }
    g.add(mesh(new THREE.BoxGeometry(b.hx * 2 + 0.16, 0.16, b.hz * 2 + 0.16), counterTopMat, 0, b.h - 0.07, 0));
    for (const tx of [-b.hx * 0.55, b.hx * 0.55]) {
      const l = mesh(loafGeo, loafMat, tx, b.h + 0.15, 0); l.rotation.z = Math.PI / 2; g.add(l);
    }
    scene.add(g);
  }

  // 中央拱门红砖大烤炉
  const o = M.oven;
  const ov = new THREE.Group(); ov.position.set(o.x, 0, o.z);
  ov.add(mesh(new THREE.BoxGeometry(o.hx * 2, 1.05, o.hz * 2), brickMat, 0, 0.525, 0));
  ov.add(mesh(new THREE.BoxGeometry(o.hx * 2 + 0.24, 0.2, o.hz * 2 + 0.24), mat(0xd8c3a5), 0, 1.12, 0));
  const dome = mesh(new THREE.CylinderGeometry(o.hx * 0.94, o.hx * 0.98, o.hz * 1.9, 14, 1, false, 0, Math.PI), brickMat, 0, 1.2, 0);
  dome.rotation.z = Math.PI / 2; dome.rotation.y = Math.PI / 2; ov.add(dome);
  ov.add(mesh(new THREE.CylinderGeometry(0.36, 0.44, 1.6, 10), brickMat, 0.95, 2.95, -0.45));
  const front = o.hz;
  ov.add(mesh(new THREE.BoxGeometry(2.15, 1.25, 0.16), mat(0x3a1c14), 0, 1.68, front - 0.02));
  const ovenWindowMat = new THREE.MeshStandardMaterial({ color: 0xff6a1a, emissive: 0xff5a00, emissiveIntensity: 0.9, roughness: 0.3 });
  ov.add(mesh(new THREE.PlaneGeometry(1.75, 0.96), ovenWindowMat, 0, 1.66, front + 0.08));
  ov.add(mesh(new THREE.BoxGeometry(1.7, 0.58, 0.12), mat(0x28140d), 0, 0.45, front + 0.01));
  const sign = textSprite('🔥 招牌烤乳猪 🔥', { size: 54, color: '#ffe599', bg: 'rgba(138,34,44,0.92)', scale: 2.0 });
  sign.position.set(0, 3.65, 0.2); ov.add(sign);
  scene.add(ov);

  const z = M.ovenZone;
  const ovenRing = new THREE.Mesh(new THREE.RingGeometry(z.r - 0.16, z.r, 36), new THREE.MeshBasicMaterial({ color: 0xff9a3c, transparent: true, opacity: 0.42 }));
  ovenRing.rotation.x = -Math.PI / 2; ovenRing.position.set(z.x, 0.025, z.z); scene.add(ovenRing);

  const roombaMeshes = [];
  for (const r of M.roombas) {
    const rg = new THREE.Group();
    rg.add(mesh(new THREE.CylinderGeometry(0.62, 0.64, 0.18, 14), mat(0x2a2433), 0, 0.09, 0));
    rg.add(mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.05, 8), mat(0x7dff9a, { emissive: 0x44cc77, emissiveIntensity: 0.9 }), 0, 0.2, 0));
    rg.position.set(r.x, 0, r.z); scene.add(rg); roombaMeshes.push(rg);
  }

  // 可吃面包盘（每盘仅 2 个共享几何体）
  const plateGeo = new THREE.CylinderGeometry(0.45, 0.38, 0.06, 10);
  const plateMat = mat(0xfff9ee);
  const breadMeshes = [];
  M.bread.forEach(([x, bz], i) => {
    const g = new THREE.Group();
    g.add(mesh(plateGeo, plateMat, 0, 0.03, 0));
    const loaf = mesh(loafGeo, loafMat, 0, 0.22, 0); loaf.rotation.z = Math.PI / 2; g.add(loaf);
    g.position.set(x, 0, bz); scene.add(g); breadMeshes[i] = g;
  });

  return { ovenWindowMat, ovenRing, breadMeshes, roombaMeshes, oilTex: makeOilTexture() };
}

// ================= 高性能圆润小猪（共享几何体 + 卡通接触阴影） =================
export function makePig({ roast = false } = {}) {
  const g = new THREE.Group();
  const m = new THREE.Group(); g.add(m);
  g.add(blobShadow(1.35, 1.55));
  const skin = roast ? MAT_PIG_ROAST : MAT_PIG_SKIN;
  const snoutM = roast ? MAT_PIG_SNOUT_ROAST : MAT_PIG_SNOUT;

  const body = mesh(PG.body, skin, 0, 0.55, 0); body.scale.set(1.02, 0.88, 1.18); m.add(body);
  m.add(mesh(PG.head, skin, 0, 0.8, 0.58));
  const snout = mesh(PG.snout, snoutM, 0, 0.73, 0.96); snout.rotation.x = Math.PI / 2; m.add(snout);

  if (!roast) {
    for (const s of [-1, 1]) {
      m.add(mesh(PG.eye, MAT_DARK, s * 0.17, 0.88, 0.92));
      const cheek = mesh(PG.cheek, MAT_CHEEK, s * 0.27, 0.76, 0.84); cheek.scale.set(1.2, 0.7, 0.4); m.add(cheek);
    }
  } else {
    m.add(mesh(PG.apple, mat(0xd92638), 0, 0.68, 1.14));
  }
  for (const s of [-1, 1]) {
    const ear = mesh(PG.ear, skin, s * 0.27, 1.09, 0.52); ear.rotation.z = -s * 0.48; m.add(ear);
  }
  const legs = [];
  for (const [lx, lz] of [[-0.28, 0.36], [0.28, 0.36], [-0.28, -0.36], [0.28, -0.36]]) {
    const pivot = new THREE.Group(); pivot.position.set(lx, 0.3, lz);
    pivot.add(mesh(PG.leg, skin, 0, -0.15, 0));
    m.add(pivot); legs.push(pivot);
  }

  const cape = mesh(PG.cape, MAT_CAPE, 0, 0.56, -0.05);
  cape.scale.set(1.02, 0.88, 1.18); cape.rotation.x = -0.22; m.add(cape);
  const gem = mesh(PG.gem, MAT_GEM, 0, 0.44, 0.72); gem.rotation.x = Math.PI / 2; m.add(gem);

  const hat = new THREE.Group(); hat.position.set(0, 1.15, 0.54); hat.rotation.x = -0.16;
  hat.add(mesh(PG.hatBrim, MAT_HAT, 0, 0, 0));
  hat.add(mesh(PG.hatBand, MAT_HAT_BAND, 0, 0.07, 0));
  const cone = mesh(PG.hatCone, MAT_HAT, 0, 0.36, -0.02); cone.rotation.x = -0.18; hat.add(cone);
  const flame = mesh(PG.flame, MAT_FLAME, 0, 0.72, -0.08);
  hat.add(flame);
  m.add(hat);
  return { group: g, model: m, legs, flame, kind: 'pig' };
}

export function makeChef(job, name, isMe) {
  const g = new THREE.Group();
  const m = new THREE.Group(); g.add(m);
  g.add(blobShadow(1.05, 1.05));
  const color = (C.JOBS[job] || C.JOBS.baker).color;
  const colMat = mat(color);

  m.add(mesh(CG.body, colMat, 0, 0.72, 0));
  m.add(mesh(CG.apron, mat(0xfffaf0), 0, 0.68, 0.33));
  m.add(mesh(CG.head, MAT_SKIN, 0, 1.44, 0));
  for (const s of [-1, 1]) m.add(mesh(CG.eye, MAT_DARK, s * 0.11, 1.47, 0.3));
  const arms = [];
  for (const s of [-1, 1]) {
    const pivot = new THREE.Group(); pivot.position.set(s * 0.43, 1.05, 0);
    pivot.add(mesh(CG.arm, colMat, 0, -0.24, 0));
    m.add(pivot); arms.push(pivot);
  }
  const hat = new THREE.Group(); hat.position.y = 1.68; m.add(hat);
  if (job === 'baker') {
    hat.add(mesh(new THREE.CylinderGeometry(0.24, 0.23, 0.24, 10), mat(0xffffff), 0, 0.08, 0));
    const top = mesh(new THREE.SphereGeometry(0.32, 10, 8), mat(0xffffff), 0, 0.32, 0); top.scale.y = 0.72; hat.add(top);
  } else if (job === 'rider') {
    hat.add(mesh(new THREE.SphereGeometry(0.36, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), mat(0xffc312), 0, -0.14, 0));
  } else if (job === 'manager') {
    hat.add(mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.05, 10), mat(0x3a2a4d), 0, -0.06, 0));
    hat.add(mesh(new THREE.CylinderGeometry(0.24, 0.26, 0.32, 10), mat(0x3a2a4d), 0, 0.12, 0));
  } else if (job === 'cashier') {
    hat.add(mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.09, 10), mat(0xff7aa2), 0, -0.09, 0));
  } else {
    hat.add(mesh(new THREE.SphereGeometry(0.36, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), mat(0xe03232), 0, -0.14, 0));
    hat.add(mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.05, 10), mat(0xe03232), 0, -0.14, 0));
  }
  const tag = textSprite(name || '观众', { size: 38, color: isMe ? '#ffd25a' : '#fff8ea', scale: 1 });
  tag.position.y = 2.52; g.add(tag);
  return { group: g, model: m, arms, kind: 'chef' };
}
