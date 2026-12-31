// 烤乳猪之夜 —— 程序化贴图、精细烘焙店 3D 场景与圆润角色建模
import * as THREE from 'three';
import * as C from './shared.js';

const matCache = new Map();
export function mat(color, extra) {
  if (extra) return new THREE.MeshStandardMaterial({ color, roughness: 0.78, ...extra });
  if (!matCache.has(color)) matCache.set(color, new THREE.MeshStandardMaterial({ color, roughness: 0.78 }));
  return matCache.get(color);
}
export function mesh(geo, material, x = 0, y = 0, z = 0, shadow = true) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = shadow; m.receiveShadow = true;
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

// ================= 程序化贴图 =================
function makeFloorTex() {
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const ctx = c.getContext('2d');
  const cols = ['#d8a97e', '#cc996d', '#dfb489', '#c48f62'];
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    ctx.fillStyle = cols[(i + j * 2 + ((i * j) % 2)) % cols.length];
    ctx.fillRect(i * 128, j * 128, 128, 128);
    // 瓷砖暖色内高光和柔边
    ctx.fillStyle = 'rgba(255,240,215,0.12)';
    ctx.fillRect(i * 128 + 6, j * 128 + 6, 116, 10);
    ctx.strokeStyle = 'rgba(92,54,28,0.34)'; ctx.lineWidth = 4;
    ctx.strokeRect(i * 128 + 2, j * 128 + 2, 124, 124);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(10, 7); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeBrickTex() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#5c3324'; ctx.fillRect(0, 0, 256, 256);
  const shades = ['#b45238', '#a34630', '#c25e40', '#963d29'];
  for (let row = 0; row < 8; row++) {
    const off = (row % 2) * 32;
    for (let col = -1; col < 5; col++) {
      ctx.fillStyle = shades[(row * 3 + col + 8) % shades.length];
      ctx.fillRect(col * 64 + off + 3, row * 32 + 3, 58, 26);
      ctx.fillStyle = 'rgba(255,215,175,0.12)';
      ctx.fillRect(col * 64 + off + 5, row * 32 + 5, 54, 5);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeWoodTex(base = '#9a6037', grain = '#7c4824') {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = base; ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = grain; ctx.lineWidth = 3;
  for (let y = 0; y < 256; y += 32) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(256, y); ctx.stroke();
    ctx.fillStyle = 'rgba(255,230,190,0.08)';
    ctx.fillRect(0, y + 2, 256, 6);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function makeOilTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const ctx = c.getContext('2d');
  const blobs = [
    [128, 128, 72], [96, 114, 52], [162, 138, 48], [120, 166, 44], [152, 96, 40],
    [76, 152, 30], [184, 110, 26], [62, 96, 14], [198, 162, 12], [142, 206, 10], [92, 62, 9],
  ];
  ctx.fillStyle = 'rgba(145, 92, 22, 0.72)';
  for (const [x, y, r] of blobs) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); }
  const grad = ctx.createRadialGradient(118, 116, 12, 128, 128, 88);
  grad.addColorStop(0, 'rgba(66, 38, 12, 0.94)');
  grad.addColorStop(0.65, 'rgba(38, 22, 7, 0.92)');
  grad.addColorStop(1, 'rgba(98, 56, 14, 0.78)');
  ctx.fillStyle = grad;
  for (const [x, y, r] of blobs) { ctx.beginPath(); ctx.arc(x, y, r * 0.86, 0, Math.PI * 2); ctx.fill(); }
  ctx.strokeStyle = 'rgba(255, 226, 150, 0.45)'; ctx.lineWidth = 7; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(118, 120, 42, Math.PI * 1.08, Math.PI * 1.48); ctx.stroke();
  ctx.strokeStyle = 'rgba(255, 245, 210, 0.6)'; ctx.lineWidth = 3.5;
  ctx.beginPath(); ctx.arc(154, 134, 24, Math.PI * 1.15, Math.PI * 1.55); ctx.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ================= 烘焙店精细场景 =================
export function buildBakeryScene(scene) {
  const M = C.MAP;
  const woodMat = new THREE.MeshStandardMaterial({ map: makeWoodTex('#9f643b', '#7b4724'), roughness: 0.72 });
  const darkWoodMat = new THREE.MeshStandardMaterial({ map: makeWoodTex('#6e4124', '#4f2d18'), roughness: 0.78 });
  const counterTopMat = new THREE.MeshStandardMaterial({ color: 0xf4e3c8, roughness: 0.55 });
  const brickMat = new THREE.MeshStandardMaterial({ map: makeBrickTex(), roughness: 0.85 });

  // 地板 + 外部深暖地基
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(M.maxX - M.minX, M.maxZ - M.minZ), new THREE.MeshStandardMaterial({ map: makeFloorTex(), roughness: 0.82 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
  const outside = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshStandardMaterial({ color: 0x241620, roughness: 1 }));
  outside.rotation.x = -Math.PI / 2; outside.position.y = -0.04; scene.add(outside);

  // 墙面（下半截木护墙板 + 上半截暖奶油墙 + 木梁顶边）
  for (const w of M.walls) {
    const isLow = w.h < 1.2;
    scene.add(mesh(new THREE.BoxGeometry(w.hx * 2, w.h, w.hz * 2), isLow ? darkWoodMat : mat(0xf2e2c9, { roughness: 0.88 }), w.x, w.h / 2, w.z));
    if (!isLow) {
      const wainH = 1.25;
      scene.add(mesh(new THREE.BoxGeometry(w.hx * 2 + 0.08, wainH, w.hz * 2 + 0.08), woodMat, w.x, wainH / 2, w.z));
      scene.add(mesh(new THREE.BoxGeometry(w.hx * 2 + 0.14, 0.14, w.hz * 2 + 0.14), darkWoodMat, w.x, wainH, w.z, false));
    }
    scene.add(mesh(new THREE.BoxGeometry(w.hx * 2 + 0.16, 0.24, w.hz * 2 + 0.16), darkWoodMat, w.x, w.h + 0.06, w.z, false));
  }

  // 后墙夜景星空木窗 × 3
  for (const wx of [-12, 0, 12]) {
    const win = new THREE.Group(); win.position.set(wx, 2.25, -13.95);
    win.add(mesh(new THREE.BoxGeometry(3.2, 1.85, 0.16), darkWoodMat, 0, 0, 0, false));
    win.add(mesh(new THREE.PlaneGeometry(2.85, 1.5), new THREE.MeshBasicMaterial({ color: 0x26345c }), 0, 0, 0.09, false));
    // 窗外小星星和弯月
    for (const [sx, sy] of [[-0.9, 0.35], [-0.3, 0.45], [0.7, 0.4], [0.4, -0.2], [-0.6, -0.3]]) {
      win.add(mesh(new THREE.SphereGeometry(0.045, 6, 6), new THREE.MeshBasicMaterial({ color: 0xfff0a8 }), sx, sy, 0.11, false));
    }
    win.add(mesh(new THREE.CircleGeometry(0.22, 14), new THREE.MeshBasicMaterial({ color: 0xffe484 }), 0.95, 0.35, 0.11, false));
    // 窗格十字木条
    win.add(mesh(new THREE.BoxGeometry(0.12, 1.6, 0.18), woodMat, 0, 0, 0.06, false));
    win.add(mesh(new THREE.BoxGeometry(3.0, 0.12, 0.18), woodMat, 0, 0, 0.06, false));
    win.add(mesh(new THREE.BoxGeometry(3.45, 0.14, 0.3), darkWoodMat, 0, -0.95, 0.12, false));
    scene.add(win);
  }

  // 挂在后墙和侧墙的暖黄小彩灯串
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffe28a });
  for (let i = -18; i <= 18; i += 2.2) {
    const sag = Math.abs(Math.sin(i * 0.45)) * 0.35;
    scene.add(mesh(new THREE.SphereGeometry(0.11, 8, 8), bulbMat, i, 3.05 - sag, -13.8, false));
  }
  for (const sx of [-19.8, 19.8]) {
    for (let z = -12; z <= 12; z += 3.0) {
      const sag = Math.abs(Math.sin(z * 0.4)) * 0.3;
      scene.add(mesh(new THREE.SphereGeometry(0.11, 8, 8), bulbMat, sx, 3.0 - sag, z, false));
    }
  }
  // 两侧墙角木桶装饰
  for (const [bx, bz] of [[-18.8, -12.6], [18.8, -12.6], [-18.8, 12.2], [18.8, 12.2]]) {
    const br = new THREE.Group(); br.position.set(bx, 0, bz);
    br.add(mesh(new THREE.CylinderGeometry(0.58, 0.52, 1.15, 14), woodMat, 0, 0.58, 0));
    br.add(mesh(new THREE.TorusGeometry(0.58, 0.04, 6, 16), mat(0x3a2c2c, { metalness: 0.6 }), 0, 0.32, 0, false));
    br.children[1].rotation.x = Math.PI / 2;
    const hoop2 = br.children[1].clone(); hoop2.position.y = 0.85; br.add(hoop2);
    scene.add(br);
  }

  // 精细家具：柜台、三层木货架、工作台、扎口麻布面粉袋
  for (const b of M.boxes) {
    if (b.type === 'sacks') {
      // 3 个圆鼓鼓扎口的麻布面粉袋 + 撒落面粉
      const flourPool = new THREE.Mesh(new THREE.CircleGeometry(1.45, 16), new THREE.MeshStandardMaterial({ color: 0xfaf4e8, roughness: 1, transparent: true, opacity: 0.65 }));
      flourPool.rotation.x = -Math.PI / 2; flourPool.position.set(b.x, 0.012, b.z); scene.add(flourPool);
      for (const [ox, oz, sc, ry] of [[-0.5, 0.35, 1.0, 0.3], [0.55, 0.2, 0.95, -0.5], [0.05, -0.48, 1.12, 0.8]]) {
        const sack = new THREE.Group(); sack.position.set(b.x + ox, 0, b.z + oz); sack.rotation.y = ry;
        const body = mesh(new THREE.SphereGeometry(0.58 * sc, 14, 12), mat(0xe6d3b1, { roughness: 0.95 }), 0, 0.48 * sc, 0);
        body.scale.set(1.0, 1.15, 0.92); sack.add(body);
        sack.add(mesh(new THREE.TorusGeometry(0.24 * sc, 0.045, 6, 12), mat(0x9b5a2e), 0, 0.96 * sc, 0, false));
        sack.children[1].rotation.x = Math.PI / 2;
        const top = mesh(new THREE.ConeGeometry(0.28 * sc, 0.34 * sc, 10), mat(0xeddcc0), 0, 1.12 * sc, 0);
        top.rotation.x = Math.PI; sack.add(top);
        scene.add(sack);
      }
      continue;
    }

    if (b.type === 'shelf') {
      // 真正的三层镂空烘焙木货架 + 摆满面包和面粉罐
      const g = new THREE.Group(); g.position.set(b.x, 0, b.z);
      for (const sx of [-b.hx + 0.08, b.hx - 0.08]) for (const sz of [-b.hz + 0.1, b.hz - 0.1]) {
        g.add(mesh(new THREE.BoxGeometry(0.14, b.h, 0.14), darkWoodMat, sx, b.h / 2, sz));
      }
      for (const sy of [0.22, 1.05, 1.85, b.h - 0.06]) {
        g.add(mesh(new THREE.BoxGeometry(b.hx * 2, 0.1, b.hz * 2), woodMat, 0, sy, 0));
      }
      // 货架上的装饰法棍、罐子、蛋糕盒
      for (let z = -b.hz + 0.6; z <= b.hz - 0.6; z += 1.15) {
        g.add(mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.45, 10), mat(0xf6efe2), 0, 1.32, z));
        g.add(mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.08, 10), mat(0xc93b4b), 0, 1.56, z, false));
        const loaf = mesh(new THREE.CapsuleGeometry(0.16, 0.42, 4, 10), mat(0xdc8c3a), 0, 2.08, z);
        loaf.rotation.x = Math.PI / 2; g.add(loaf);
      }
      scene.add(g);
      continue;
    }

    // 柜台 & 烘焙工作台（crawlUnder 的柜台做成镂空高腿架，小猪可以从底下钻过！）
    const g = new THREE.Group(); g.position.set(b.x, 0, b.z);
    if (b.crawlUnder) {
      // 四角粗木腿 + 顶部厚台面，底部完全镂空给小猪钻！
      for (const lx of [-b.hx + 0.16, b.hx - 0.16]) for (const lz of [-b.hz + 0.14, b.hz - 0.14]) {
        g.add(mesh(new THREE.BoxGeometry(0.24, b.h - 0.14, 0.24), darkWoodMat, lx, (b.h - 0.14) / 2, lz));
      }
      g.add(mesh(new THREE.BoxGeometry(b.hx * 2, 0.2, b.hz * 2), woodMat, 0, b.h - 0.22, 0));
      g.add(mesh(new THREE.BoxGeometry(b.hx * 2 + 0.18, 0.16, b.hz * 2 + 0.18), counterTopMat, 0, b.h - 0.07, 0));
    } else {
      g.add(mesh(new THREE.BoxGeometry(b.hx * 2, b.h - 0.14, b.hz * 2), woodMat, 0, (b.h - 0.14) / 2, 0));
      g.add(mesh(new THREE.BoxGeometry(b.hx * 2 + 0.18, 0.16, b.hz * 2 + 0.18), counterTopMat, 0, b.h - 0.07, 0));
      const doors = Math.max(2, Math.round(b.hx));
      const dw = (b.hx * 2 - 0.4) / doors;
      for (let i = 0; i < doors; i++) {
        const dx = -b.hx + 0.2 + dw * (i + 0.5);
        for (const side of [-1, 1]) {
          g.add(mesh(new THREE.BoxGeometry(dw - 0.14, b.h - 0.34, 0.05), darkWoodMat, dx, (b.h - 0.14) / 2, side * (b.hz + 0.01), false));
          g.add(mesh(new THREE.SphereGeometry(0.045, 8, 8), mat(0xffd25a, { metalness: 0.5 }), dx + dw * 0.26, (b.h - 0.14) / 2, side * (b.hz + 0.06), false));
        }
      }
    }
    // 台面烤盘、牛角包/小圆面包、擀面杖
    for (let i = -1; i <= 1; i++) {
      const tx = i * (b.hx * 0.58);
      if (i === 0 && b.type === 'counter') {
        // 擀面杖 + 砧板
        g.add(mesh(new THREE.BoxGeometry(1.1, 0.05, 0.72), mat(0xe3bd8b), tx, b.h + 0.03, 0));
        const pin = mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.7, 10), mat(0xc7894a), tx, b.h + 0.12, 0.05);
        pin.rotation.z = Math.PI / 2; pin.rotation.y = 0.25; g.add(pin);
      } else {
        g.add(mesh(new THREE.BoxGeometry(0.95, 0.05, 0.68), mat(0x6e6a73, { metalness: 0.55 }), tx, b.h + 0.03, 0));
        for (const [bx, bz] of [[-0.22, -0.12], [0.22, -0.12], [0, 0.14]]) {
          const bun = mesh(new THREE.SphereGeometry(0.16, 10, 8), mat(0xdf8f38), tx + bx, b.h + 0.13, bz);
          bun.scale.set(1.2, 0.7, 0.9); g.add(bun);
        }
      }
    }
    scene.add(g);
  }

  // 中央拱门红砖大烤炉（参考概念图！）
  const o = M.oven;
  const ov = new THREE.Group(); ov.position.set(o.x, 0, o.z);
  ov.add(mesh(new THREE.BoxGeometry(o.hx * 2, 1.05, o.hz * 2), brickMat, 0, 0.525, 0));
  ov.add(mesh(new THREE.BoxGeometry(o.hx * 2 + 0.26, 0.2, o.hz * 2 + 0.26), mat(0xd8c3a5), 0, 1.12, 0));
  // 拱形砖穹顶
  const dome = mesh(new THREE.CylinderGeometry(o.hx * 0.94, o.hx * 0.98, o.hz * 1.9, 18, 1, false, 0, Math.PI), brickMat, 0, 1.2, 0);
  dome.rotation.z = Math.PI / 2; dome.rotation.y = Math.PI / 2; ov.add(dome);
  // 烟囱
  ov.add(mesh(new THREE.CylinderGeometry(0.36, 0.44, 1.6, 12), brickMat, 0.95, 2.95, -0.45));
  ov.add(mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.18, 12), darkWoodMat, 0.95, 3.75, -0.45));
  // 炉口深暗拱门 + 发光炉火玻璃 + 木柴
  const front = o.hz;
  ov.add(mesh(new THREE.BoxGeometry(2.15, 1.25, 0.16), mat(0x3a1c14), 0, 1.68, front - 0.02));
  const ovenWindowMat = new THREE.MeshStandardMaterial({ color: 0xff6a1a, emissive: 0xff5a00, emissiveIntensity: 0.9, roughness: 0.3 });
  ov.add(mesh(new THREE.PlaneGeometry(1.75, 0.96), ovenWindowMat, 0, 1.66, front + 0.08, false));
  // 底部柴火槽
  ov.add(mesh(new THREE.BoxGeometry(1.7, 0.65, 0.12), mat(0x28140d), 0, 0.45, front + 0.01, false));
  for (const lx of [-0.45, -0.15, 0.15, 0.45]) {
    const log = mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.45, 8), darkWoodMat, lx, 0.32, front + 0.08, false);
    log.rotation.x = Math.PI / 2; ov.add(log);
  }
  ov.add(mesh(new THREE.BoxGeometry(1.1, 0.1, 0.14), mat(0xe6b54a, { metalness: 0.5 }), 0, 2.38, front + 0.12, false));
  const sign = textSprite('🔥 招牌烤乳猪 🔥', { size: 58, color: '#ffe599', bg: 'rgba(138,34,44,0.92)', scale: 2.0 });
  sign.position.set(0, 3.65, 0.2); ov.add(sign);
  scene.add(ov);

  // 烤箱顶门红圈
  const z = M.ovenZone;
  const ovenRing = new THREE.Mesh(new THREE.RingGeometry(z.r - 0.16, z.r, 48), new THREE.MeshBasicMaterial({ color: 0xff9a3c, transparent: true, opacity: 0.42 }));
  ovenRing.rotation.x = -Math.PI / 2; ovenRing.position.set(z.x, 0.025, z.z); scene.add(ovenRing);

  // 扫地机器人
  const roombaMeshes = [];
  for (const r of M.roombas) {
    const rg = new THREE.Group();
    rg.add(mesh(new THREE.CylinderGeometry(0.62, 0.64, 0.18, 20), mat(0x2a2433, { roughness: 0.35 }), 0, 0.09, 0));
    rg.add(mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.04, 20), mat(0x523c66), 0, 0.19, 0, false));
    rg.add(mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.05, 8), mat(0x7dff9a, { emissive: 0x44cc77, emissiveIntensity: 0.9 }), 0, 0.21, 0, false));
    rg.add(mesh(new THREE.BoxGeometry(0.32, 0.08, 0.12), mat(0xff6b8b, { emissive: 0xff3d6a, emissiveIntensity: 0.5 }), 0, 0.11, 0.58, false));
    rg.position.set(r.x, 0, r.z); scene.add(rg); roombaMeshes.push(rg);
  }

  // 可吃面包盘
  const breadMeshes = [];
  M.bread.forEach(([x, bz], i) => {
    const g = new THREE.Group();
    g.add(mesh(new THREE.CylinderGeometry(0.45, 0.38, 0.06, 16), mat(0xfff9ee, { roughness: 0.4 }), 0, 0.03, 0));
    const loaf = mesh(new THREE.CapsuleGeometry(0.18, 0.34, 6, 12), mat(0xe3943c), 0, 0.22, 0);
    loaf.rotation.z = Math.PI / 2; g.add(loaf);
    const bun = mesh(new THREE.SphereGeometry(0.16, 12, 10), mat(0xebb052), 0.14, 0.19, 0.17);
    bun.scale.y = 0.78; g.add(bun);
    g.position.set(x, 0, bz); scene.add(g); breadMeshes[i] = g;
  });

  return { ovenWindowMat, ovenRing, breadMeshes, roombaMeshes, oilTex: makeOilTexture() };
}

// ================= 圆润可爱角色建模 =================
export function makePig({ roast = false } = {}) {
  const g = new THREE.Group();
  const m = new THREE.Group(); g.add(m);
  const skin = mat(roast ? 0xc87a28 : 0xffb3c6, { roughness: roast ? 0.38 : 0.62 });
  const snoutM = mat(roast ? 0xa85d1c : 0xff8fab, { roughness: 0.55 });
  const cheekM = mat(0xff7096, { roughness: 0.6 });
  const dark = mat(0x1f1218, { roughness: 0.25 });
  const white = new THREE.MeshBasicMaterial({ color: 0xffffff });

  const body = mesh(new THREE.SphereGeometry(0.56, 20, 16), skin, 0, 0.55, 0); body.scale.set(1.02, 0.88, 1.18); m.add(body);
  m.add(mesh(new THREE.SphereGeometry(0.41, 20, 16), skin, 0, 0.8, 0.58));
  const snout = mesh(new THREE.CylinderGeometry(0.17, 0.19, 0.14, 16), snoutM, 0, 0.73, 0.96); snout.rotation.x = Math.PI / 2; m.add(snout);
  m.add(mesh(new THREE.SphereGeometry(0.032, 8, 8), dark, -0.055, 0.74, 1.03, false));
  m.add(mesh(new THREE.SphereGeometry(0.032, 8, 8), dark, 0.055, 0.74, 1.03, false));

  if (!roast) {
    for (const s of [-1, 1]) {
      // 水灵大眼睛 + 白色高光点 + 粉红腮红
      m.add(mesh(new THREE.SphereGeometry(0.062, 12, 10), dark, s * 0.17, 0.88, 0.92, false));
      m.add(mesh(new THREE.SphereGeometry(0.022, 8, 8), white, s * 0.155, 0.905, 0.975, false));
      const cheek = mesh(new THREE.SphereGeometry(0.075, 10, 8), cheekM, s * 0.27, 0.76, 0.84, false);
      cheek.scale.set(1.2, 0.7, 0.4); m.add(cheek);
    }
  } else {
    m.add(mesh(new THREE.BoxGeometry(0.12, 0.025, 0.025), dark, -0.17, 0.88, 0.95, false));
    m.add(mesh(new THREE.BoxGeometry(0.12, 0.025, 0.025), dark, 0.17, 0.88, 0.95, false));
    m.add(mesh(new THREE.SphereGeometry(0.16, 14, 12), mat(0xd92638, { roughness: 0.3 }), 0, 0.68, 1.14));
    m.add(mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.12, 6), mat(0x5a3a1a), 0, 0.86, 1.14, false));
  }
  for (const s of [-1, 1]) {
    const ear = mesh(new THREE.ConeGeometry(0.12, 0.24, 10), skin, s * 0.27, 1.09, 0.52);
    ear.rotation.z = -s * 0.48; ear.rotation.x = 0.2; m.add(ear);
  }
  const legs = [];
  for (const [lx, lz] of [[-0.28, 0.36], [0.28, 0.36], [-0.28, -0.36], [0.28, -0.36]]) {
    const pivot = new THREE.Group(); pivot.position.set(lx, 0.3, lz);
    pivot.add(mesh(new THREE.CapsuleGeometry(0.09, 0.16, 6, 10), skin, 0, -0.15, 0));
    m.add(pivot); legs.push(pivot);
  }
  const tail = mesh(new THREE.TorusGeometry(0.075, 0.028, 8, 14), snoutM, 0, 0.64, -0.68); tail.rotation.y = Math.PI / 2; m.add(tail);

  // 贴合背部的弧形哥特小斗篷（不再是平木板！）
  const cape = mesh(new THREE.SphereGeometry(0.585, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.42), mat(0x2d2430, { roughness: 0.85, side: THREE.DoubleSide }), 0, 0.56, -0.05);
  cape.scale.set(1.02, 0.88, 1.18); cape.rotation.x = -0.22; m.add(cape);
  // 太阳六边形红宝石胸针
  const gem = mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.045, 6), mat(0xe62945, { emissive: 0x990f24, emissiveIntensity: 0.65, roughness: 0.2 }), 0, 0.44, 0.72, false);
  gem.rotation.x = Math.PI / 2; m.add(gem);

  // 圆润魔女帽 + 金扣帽带 + 跳动小火苗
  const hat = new THREE.Group(); hat.position.set(0, 1.15, 0.54); hat.rotation.x = -0.16;
  hat.add(mesh(new THREE.CylinderGeometry(0.46, 0.48, 0.05, 20), mat(0x26202c), 0, 0, 0));
  hat.add(mesh(new THREE.CylinderGeometry(0.26, 0.28, 0.1, 20), mat(0x8e2236), 0, 0.07, 0));
  hat.add(mesh(new THREE.BoxGeometry(0.11, 0.09, 0.05), mat(0xffd25a, { metalness: 0.5 }), 0, 0.07, 0.27, false));
  const cone = mesh(new THREE.ConeGeometry(0.26, 0.6, 16), mat(0x26202c), 0, 0.36, -0.02); cone.rotation.x = -0.18; hat.add(cone);
  const flame = new THREE.Group(); flame.position.set(0, 0.72, -0.08);
  flame.add(new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.24, 10), new THREE.MeshBasicMaterial({ color: 0xff7a1a })));
  const inner = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.14, 10), new THREE.MeshBasicMaterial({ color: 0xffe46b })); inner.position.y = -0.02; flame.add(inner);
  hat.add(flame);
  m.add(hat);
  return { group: g, model: m, legs, flame, kind: 'pig' };
}

const SKIN = 0xffdfc2;
export function makeChef(job, name, isMe) {
  const g = new THREE.Group();
  const m = new THREE.Group(); g.add(m);
  const color = (C.JOBS[job] || C.JOBS.baker).color;
  const dark = mat(0x231410, { roughness: 0.25 });
  const white = new THREE.MeshBasicMaterial({ color: 0xffffff });

  m.add(mesh(new THREE.CapsuleGeometry(0.35, 0.46, 8, 16), mat(color), 0, 0.72, 0));
  m.add(mesh(new THREE.BoxGeometry(0.48, 0.46, 0.08), mat(0xfffaf0), 0, 0.68, 0.33));
  // 领结
  m.add(mesh(new THREE.SphereGeometry(0.07, 8, 8), mat(0xe6394e), 0, 1.06, 0.33, false));
  // 圆润 Q 版大头 + 眼睛高光 + 腮红
  m.add(mesh(new THREE.SphereGeometry(0.34, 18, 16), mat(SKIN, { roughness: 0.6 }), 0, 1.44, 0));
  for (const s of [-1, 1]) {
    m.add(mesh(new THREE.SphereGeometry(0.048, 10, 8), dark, s * 0.11, 1.47, 0.3, false));
    m.add(mesh(new THREE.SphereGeometry(0.018, 6, 6), white, s * 0.1, 1.49, 0.345, false));
    const ck = mesh(new THREE.SphereGeometry(0.055, 8, 8), mat(0xff8fa3), s * 0.2, 1.38, 0.26, false);
    ck.scale.set(1.2, 0.7, 0.4); m.add(ck);
  }
  const arms = [];
  for (const s of [-1, 1]) {
    const pivot = new THREE.Group(); pivot.position.set(s * 0.43, 1.05, 0);
    pivot.add(mesh(new THREE.CapsuleGeometry(0.095, 0.36, 6, 10), mat(color), 0, -0.24, 0));
    pivot.add(mesh(new THREE.SphereGeometry(0.11, 10, 8), mat(SKIN), 0, -0.5, 0));
    m.add(pivot); arms.push(pivot);
  }
  const hat = new THREE.Group(); hat.position.y = 1.68; m.add(hat);
  if (job === 'baker') {
    hat.add(mesh(new THREE.CylinderGeometry(0.24, 0.23, 0.24, 16), mat(0xffffff), 0, 0.08, 0));
    const top = mesh(new THREE.SphereGeometry(0.33, 16, 12), mat(0xffffff), 0, 0.32, 0); top.scale.y = 0.72; hat.add(top);
  } else if (job === 'rider') {
    hat.add(mesh(new THREE.SphereGeometry(0.37, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat(0xffc312, { roughness: 0.3 }), 0, -0.14, 0));
    hat.add(mesh(new THREE.BoxGeometry(0.42, 0.06, 0.16), mat(0x2a2228), 0, -0.06, 0.33));
  } else if (job === 'manager') {
    hat.add(mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.05, 16), mat(0x3a2a4d), 0, -0.06, 0));
    hat.add(mesh(new THREE.CylinderGeometry(0.24, 0.26, 0.32, 16), mat(0x3a2a4d), 0, 0.12, 0));
    hat.add(mesh(new THREE.CylinderGeometry(0.265, 0.265, 0.06, 16), mat(0xffd25a), 0, -0.01, 0));
  } else if (job === 'cashier') {
    hat.add(mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.09, 16), mat(0xff7aa2), 0, -0.09, 0));
    hat.add(mesh(new THREE.BoxGeometry(0.42, 0.04, 0.26), mat(0xff7aa2), 0, -0.11, 0.34));
  } else {
    hat.add(mesh(new THREE.SphereGeometry(0.37, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat(0xe03232, { roughness: 0.35 }), 0, -0.14, 0));
    hat.add(mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.05, 16), mat(0xe03232), 0, -0.14, 0));
    hat.add(mesh(new THREE.BoxGeometry(0.14, 0.14, 0.05), mat(0xffd25a), 0, 0.04, 0.35, false));
  }
  const tag = textSprite(name || '观众', { size: 40, color: isMe ? '#ffd25a' : '#fff8ea', scale: 1 });
  tag.position.y = 2.52; g.add(tag);
  return { group: g, model: m, arms, kind: 'chef' };
}
