// 烤乳猪之夜 —— 浏览器客户端
import * as THREE from 'three';
import * as C from './shared.js';
import * as SFX from './sfx.js';
import { Room, cleanName } from './engine.js';
import { mat, mesh, textSprite, buildBakeryScene, makePig, makeChef } from './scene3d.js';

const $ = (id) => document.getElementById(id);

// ================= 状态 =================
let ws = null, localRoom = null, localPlayer = null, isLocal = false;
let myId = null, isHost = false, myRole = null, myEntityId = null;
let phase = 'lobby', roster = [], roomCode = '', aiChefs = 0;
let breadList = [], breadEaten = 0, breadGoal = C.BREAD_GOAL;
let camMode = 'follow';
let roastFocus = null;
const ents = new Map();

const isMobilePerf = matchMedia('(pointer: coarse)').matches || innerWidth < 900;
// ================= 渲染基础（关闭昂贵实时ShadowMap，改用卡通接触阴影 -> 稳60FPS！） =================
const renderer = new THREE.WebGLRenderer({ antialias: !isMobilePerf, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, isMobilePerf ? 1.15 : 1.5));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = false;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
$('game').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x281a24);
scene.fog = new THREE.Fog(0x281a24, 48, 86);
const camera = new THREE.PerspectiveCamera(46, innerWidth / innerHeight, 0.1, 200);
camera.position.set(0, 30, 26);
camera.lookAt(0, 0, 0);

// 温暖烘焙店灯光：暖奶油天光 + 柔暖斜射主光 + 烤炉常亮暖橘炉火
const hemiLight = new THREE.HemisphereLight(0xfff1d6, 0x6b4135, 1.4);
scene.add(hemiLight);
const sun = new THREE.DirectionalLight(0xffdfb8, 1.55);
sun.position.set(12, 26, 16);
scene.add(sun);
const ovenLight = new THREE.PointLight(0xff7e26, 10, 14);
ovenLight.position.set(C.MAP.oven.x, 2.2, C.MAP.oven.z + C.MAP.oven.hz + 1.2);
scene.add(ovenLight);

addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
});

const { ovenWindowMat, ovenRing, breadMeshes, roombaMeshes, oilTex } = buildBakeryScene(scene);
const oilObjs = new Map();
const barrelObjs = new Map();
const JOB_ICONS = { baker: '🥖', rider: '🛵', manager: '📢', cashier: '🍪', firefighter: '🧯' };

// 大厅预览小猪（让大厅左侧的 3D 烘焙店活起来！）
const previewPigs = [];
function initPreviewPigs() {
  for (let i = 0; i < 6; i++) {
    const p = makePig();
    const ang = (i / 6) * Math.PI * 2;
    p.homeX = Math.cos(ang) * 4.5 - 2.2; p.homeZ = Math.sin(ang) * 3.8 + 1.2;
    p.phase = i * 1.3; p.group.position.set(p.homeX, 0, p.homeZ);
    scene.add(p.group);
    previewPigs.push(p);
  }
}
initPreviewPigs();

const OIL_CONE_GEO = new THREE.ConeGeometry(0.3, 0.95, 6);
const OIL_FIRE_MAT1 = new THREE.MeshBasicMaterial({ color: 0xff6a1a, transparent: true, opacity: 0.9 });
const OIL_FIRE_MAT2 = new THREE.MeshBasicMaterial({ color: 0xffc83d, transparent: true, opacity: 0.9 });
const OIL_GLOW_MAT = new THREE.MeshBasicMaterial({ color: 0xff7a1a, transparent: true, opacity: 0.35, depthWrite: false });
const BARREL_GEO1 = new THREE.CylinderGeometry(0.36, 0.38, 0.88, 10);
const BARREL_GEO2 = new THREE.CylinderGeometry(0.14, 0.16, 0.14, 8);

function makeOilObj(x, z, r) {
  const g = new THREE.Group();
  const size = r * 2.55;
  const puddle = new THREE.Mesh(
    new THREE.PlaneGeometry(size, size),
    new THREE.MeshBasicMaterial({ map: oilTex, transparent: true, depthWrite: false })
  );
  puddle.rotation.x = -Math.PI / 2; puddle.rotation.z = (x * 1.3 + z) % 6.28;
  puddle.position.y = 0.02; g.add(puddle);
  // 用发光地面光晕替代 PointLight，着火零卡顿！
  const fire = new THREE.Group();
  const glow = new THREE.Mesh(new THREE.CircleGeometry(r * 1.25, 14), OIL_GLOW_MAT);
  glow.rotation.x = -Math.PI / 2; glow.position.y = 0.03; fire.add(glow);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2, d = i === 0 ? 0 : r * 0.42;
    const cone = new THREE.Mesh(OIL_CONE_GEO, i % 2 ? OIL_FIRE_MAT1 : OIL_FIRE_MAT2);
    cone.position.set(Math.cos(a) * d, 0.45, Math.sin(a) * d);
    fire.add(cone);
  }
  fire.visible = false; g.add(fire);
  g.position.set(x, 0, z);
  scene.add(g);
  return { group: g, fire, x, z, r };
}

function makeBarrelObj(x, z) {
  const g = new THREE.Group();
  g.add(mesh(BARREL_GEO1, mat(0xf4b938), 0, 0.44, 0));
  g.add(mesh(BARREL_GEO2, mat(0xd63031), 0, 0.94, 0));
  g.position.set(x, 0, z);
  scene.add(g);
  return g;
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
const MAX_PARTICLES = isMobilePerf ? 160 : 420;
function spawnPuff(x, y, z, { color = 0x888888, size = 1, vx = 0, vy = 0.6, vz = 0, life = 1.2, grow = 1.5, opacity = 0.8 } = {}) {
  if (particles.length > MAX_PARTICLES) return;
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

let bannerTimer = 0, penTimer = 0;
function banner(text, dur = 2) {
  const b = $('banner');
  b.textContent = text; b.classList.remove('hidden');
  b.style.animation = 'none'; void b.offsetWidth; b.style.animation = '';
  bannerTimer = dur;
}
function showTimePenalty(sec) {
  const el = $('timePenalty');
  el.textContent = `-${sec}s`; el.classList.remove('hidden');
  el.style.animation = 'none'; void el.offsetWidth; el.style.animation = '';
  penTimer = 1.4;
}

// ================= 网络 =================
function send(m) {
  if (isLocal && localRoom && localPlayer) {
    if (m.t === 'ping') { lastPingMs = 0; updatePerfTag(); return; }
    localRoom.onMessage(localPlayer, m);
    return;
  }
  if (ws && ws.readyState === 1) ws.send(JSON.stringify(m));
}

function startLocalSolo(name) {
  if (localRoom) { localRoom.destroy(); localRoom = null; localPlayer = null; }
  if (ws) { try { ws.close(); } catch {} ws = null; }
  isLocal = true; lastPingMs = 0;
  localRoom = new Room('SOLO');
  localRoom.aiChefs = 3; // 默认带 3 个 AI 观众，点开直接就能玩！
  const mockWs = { readyState: 1, send: (s) => queueMicrotask(() => handle(JSON.parse(s))) };
  localPlayer = localRoom.addPlayer(mockWs, cleanName(name), true);
}

function getWsUrl() {
  const h = location.hostname;
  const sameHost = h === 'localhost' || h === '127.0.0.1' || /^\d+\.\d+\.\d+\.\d+$/.test(h)
    || h === 'roast-pig-night.onrender.com';
  return sameHost
    ? (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host
    : 'wss://roast-pig-night.onrender.com';
}

function connect(onOpen) {
  if (ws && ws.readyState === 1) { onOpen(); return; }
  if (ws && ws.readyState === 0) { ws.addEventListener('open', onOpen, { once: true }); return; }
  ws = new WebSocket(getWsUrl());
  ws.addEventListener('open', onOpen, { once: true });
  ws.onmessage = (ev) => handle(JSON.parse(ev.data));
  ws.onclose = () => {
    if (!isLocal && phase !== 'closed') { showLobbyError('与服务器的连接断开了，请刷新页面'); }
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
      if (!isLocal) { try { location.hash = 'room=' + roomCode; } catch {} }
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
      const em = ['', '👉 在这边！', '🔥 快顶门！', '🐷 是真的！', '😂 别撞我！'][m.n] || '❗';
      SFX.play('callout');
      floatText(em, e.group.position.x, 3.0, e.group.position.z, '#ffe37a');
      break;
    }
    case 'result': showResult(m); break;
    case 'pong': {
      lastPingMs = Math.max(1, Math.round(performance.now() - m.ts));
      updatePerfTag();
      break;
    }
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
  $('lobbyBackdrop').classList.toggle('hidden', which !== 'lobby' && which !== 'room');
  if (which !== 'hud') { $('curtain').classList.add('hidden'); $('banner').classList.add('hidden'); }
}

function onFx(m) {
  const y = 1.5;
  switch (m.k) {
    case 'poof': SFX.play('poof'); burst(m.x, 0.6, m.z, 0xfffaf0, 30, 4, 1.6); floatText('噗！', m.x, 2.2, m.z, '#ffffff'); if (m.pen) showTimePenalty(m.pen); break;
    case 'teambonk': SFX.play('bonk'); burst(m.x, 1, m.z, 0xffe066, 12, 2.5, 0.7); floatText('💥 误伤队友！', m.x, 2.4, m.z, '#ffd25a'); break;
    case 'blackout': SFX.play('blackout'); banner('⚡ 突然停电 15 秒！只剩炉火和猪头小火苗！', 2.8); break;
    case 'oilrush': SFX.play('barrel'); banner('🛢️ 进货啦！店里多了一批食用油桶！', 2.4); break;
    case 'breadrush': SFX.play('ding'); banner('🍞 新鲜面包出炉！全场补满！', 2.4); break;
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
    $('touchPigActs').classList.remove('hidden');
    $('touchChefActs').classList.add('hidden');
    $('help').innerHTML = '<kbd>WASD</kbd> 移动(可钻前柜台底) · <kbd>Ctrl</kbd> 慢走装AI · <kbd>空格</kbd> 跳/挣扎 · <kbd>E</kbd> 吃面包 · <kbd>1</kbd>吃 <kbd>2</kbd>睡 <kbd>3</kbd>滚 <kbd>4</kbd>立正';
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
    $('touchPigActs').classList.add('hidden');
    $('touchChefActs').classList.remove('hidden');
    $('help').innerHTML = '<kbd>WASD</kbd> 移动 · <kbd>E</kbd> 抓/扔 · <kbd>Shift</kbd> 飞扑 · <kbd>R</kbd> 职业技能 · <kbd>F</kbd> 标记 · <kbd>1-4</kbd> 喊话 · <kbd>C</kbd> 镜头';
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
const hashRoom = (location.hash.match(/room=([A-Za-z0-9]{4})/) || [])[1];
const initRoom = hashRoom || params.get('room');
if (initRoom) $('code').value = initRoom.toUpperCase();
$('name').value = localStorage.getItem('rpn_name') || '';
function getName() { const n = $('name').value.trim(); localStorage.setItem('rpn_name', n); return n; }

async function checkNickname(name) {
  try {
    if (window.toy && typeof window.toy.checkInputSafety === 'function') {
      const res = await Promise.race([
        Promise.resolve(window.toy.checkInputSafety({ content: name })).catch(() => window.toy.checkInputSafety(name)),
        new Promise((r) => setTimeout(() => r(true), 1200)),
      ]);
      if (res === false || (res && (res.safe === false || res.pass === false || res.isSafe === false))) {
        $('lobbyErr').textContent = '昵称包含不支持的内容，换一个试试哦';
        return false;
      }
    }
  } catch {}
  return true;
}

$('btnSolo').onclick = async () => {
  const raw = getName();
  const name = raw || '小猪玩家';
  if (raw && !(await checkNickname(name))) return;
  startLocalSolo(name);
};
$('btnCreate').onclick = async () => {
  isLocal = false; if (localRoom) { localRoom.destroy(); localRoom = null; localPlayer = null; }
  const name = getName(); if (!name) { $('lobbyErr').textContent = '先输入昵称哦'; return; }
  if (!(await checkNickname(name))) return;
  connect(() => send({ t: 'create', name }));
};
$('btnJoin').onclick = async () => {
  isLocal = false; if (localRoom) { localRoom.destroy(); localRoom = null; localPlayer = null; }
  const name = getName(); if (!name) { $('lobbyErr').textContent = '先输入昵称哦'; return; }
  const code = $('code').value.trim().toUpperCase(); if (code.length !== 4) { $('lobbyErr').textContent = '房间码是 4 位'; return; }
  if (!(await checkNickname(name))) return;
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
  const txt = $('inviteLink').textContent;
  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(txt).catch(() => fallbackCopy(txt));
  } else fallbackCopy(txt);
  $('btnCopy').textContent = '✅';
  setTimeout(() => { $('btnCopy').textContent = '📋'; }, 1500);
};
function fallbackCopy(txt) {
  const ta = document.createElement('textarea'); ta.value = txt; ta.style.position = 'fixed'; ta.style.opacity = '0';
  document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); } catch {} document.body.removeChild(ta);
}
$('btnLeave').onclick = () => { location.hash = ''; location.reload(); };

function renderRoster() {
  if (phase !== 'lobby') return;
  const me = roster.find((p) => p.id === myId);
  const amChef = me ? me.role === 'chef' : !isHost;
  $('roomCode').textContent = isLocal ? '单机' : roomCode;
  $('inviteLink').textContent = isLocal ? '⚡ 本地单机模式（0ms 零延迟，不连服务器）' : `${location.origin}${location.pathname}#room=${roomCode}`;
  $('onlineCount').textContent = isLocal ? `本地单机 · 0ms` : `多人在线 · ${roster.length + aiChefs}/${C.MAX_PLAYERS}`;
  const listHtml = roster.map((p) => {
    const ico = p.role === 'pig' ? '🐷' : (JOB_ICONS[p.job] || '👨‍🍳');
    const tagCls = p.role === 'pig' ? 'tag pig' : 'tag';
    const tagTxt = p.role === 'pig' ? '✓ 主播猪猪' : `✓ 准备就绪`;
    return `<li><span class="p-left"><span class="p-ava">${ico}</span>${esc(p.name)}${p.isHost ? '（房主）' : ''}${p.id === myId && !p.isHost ? '（你）' : ''}</span><span class="${tagCls}">${tagTxt}</span></li>`;
  }).join('');
  const botHint = aiChefs > 0 ? `<li><span class="p-left"><span class="p-ava">🤖</span>AI 观众 × ${aiChefs}</span><span class="tag">✓ 准备就绪</span></li>` : '';
  $('playerList').innerHTML = listHtml + botHint;
  $('hostOpts').classList.toggle('hidden', !isHost);
  if (isHost) {
    $('btnAsPig').classList.toggle('sel', !amChef);
    $('btnAsChef').classList.toggle('sel', amChef);
    $('botCount').textContent = aiChefs;
  }
  $('btnStart').classList.toggle('hidden', !isHost);
  $('btnStart').parentElement.classList.toggle('hidden', !isHost);
  $('readyLine').classList.toggle('hidden', !isHost);
  $('waitHint').textContent = isHost ? '全员已就绪！点击开始或分享房间码给朋友' : '等待房主点击开始游戏…';
  $('jobBox').classList.toggle('hidden', !amChef);
  if (amChef) {
    const curJob = me?.job || 'baker';
    $('jobs').innerHTML = Object.entries(C.JOBS).map(([k, j]) =>
      `<button data-job="${k}" class="${curJob === k ? 'sel' : ''}"><div class="job-top"><span class="job-ico">${JOB_ICONS[k] || '👨‍🍳'}</span><span class="job-name">${j.name}</span></div><span class="job-skill">${j.skill} · ${j.cd}s</span></button>`).join('');
    $('jobs').querySelectorAll('button').forEach((b) => { b.onclick = () => send({ t: 'job', job: b.dataset.job }); });
    const cj = C.JOBS[curJob] || C.JOBS.baker;
    $('jobDesc').textContent = `【${cj.name} · ${cj.skill}】${cj.desc}`;
  }
}

// ================= 输入 =================
const keys = new Set();
let joyIn = { mx: 0, mz: 0, active: false };
let lastIn = { mx: 9, mz: 9, walk: 0 };
function readMove() {
  let mx = 0, mz = 0;
  if (joyIn.active) {
    mx = joyIn.mx; mz = joyIn.mz;
  } else {
    if (keys.has('KeyW') || keys.has('ArrowUp')) mz -= 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) mz += 1;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) mx -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) mx += 1;
    const l = Math.hypot(mx, mz); if (l > 0) { mx /= l; mz /= l; }
  }
  const walk = (keys.has('ControlLeft') || keys.has('ControlRight')) ? 1 : 0;
  return { mx: Math.round(mx * 100) / 100, mz: Math.round(mz * 100) / 100, walk };
}
function sendInput(force) {
  if (phase !== 'hide' && phase !== 'play') return;
  const v = readMove();
  if (force || v.mx !== lastIn.mx || v.mz !== lastIn.mz || v.walk !== lastIn.walk) { send({ t: 'in', ...v }); lastIn = v; }
}
setInterval(() => sendInput(true), 250);
setInterval(() => { if (ws && ws.readyState === 1) send({ t: 'ping', ts: performance.now() }); }, 2500);

// ================= 手机触屏摇杆 & 按钮绑定 =================
let isTouch = matchMedia('(pointer: coarse)').matches;
if (isTouch) document.body.classList.add('is-touch');
addEventListener('touchstart', () => { if (!isTouch) { isTouch = true; document.body.classList.add('is-touch'); } }, { once: true, passive: true });

let joyTouchId = null;
const joyEl = $('touchJoy'), joyKnob = $('joyKnob');
function updateJoy(touch) {
  const rect = joyEl.querySelector('.joy-base').getBoundingClientRect();
  const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
  const maxR = rect.width * 0.38;
  let dx = touch.clientX - cx, dy = touch.clientY - cy;
  const d = Math.hypot(dx, dy);
  if (d > maxR) { dx = dx / d * maxR; dy = dy / d * maxR; }
  joyKnob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
  joyIn.active = d > 6;
  joyIn.mx = joyIn.active ? dx / maxR : 0;
  joyIn.mz = joyIn.active ? dy / maxR : 0;
  sendInput();
}
function resetJoy() {
  joyTouchId = null; joyIn.active = false; joyIn.mx = 0; joyIn.mz = 0;
  joyKnob.style.transform = 'translate(-50%, -50%)';
  sendInput(true);
}
joyEl.addEventListener('touchstart', (e) => {
  e.preventDefault();
  if (joyTouchId === null && e.changedTouches.length) { joyTouchId = e.changedTouches[0].identifier; updateJoy(e.changedTouches[0]); }
}, { passive: false });
joyEl.addEventListener('touchmove', (e) => {
  e.preventDefault();
  for (const t of e.changedTouches) if (t.identifier === joyTouchId) { updateJoy(t); break; }
}, { passive: false });
joyEl.addEventListener('touchend', (e) => { for (const t of e.changedTouches) if (t.identifier === joyTouchId) resetJoy(); });
joyEl.addEventListener('touchcancel', resetJoy);

function bindTap(el, fn) {
  if (!el) return;
  el.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); fn(); });
}
bindTap($('cdFart'), () => send({ t: 'act', a: 'fart' }));
bindTap($('cdStampede'), () => send({ t: 'act', a: 'stampede' }));
bindTap($('cdDive'), () => send({ t: 'act', a: 'dive' }));
bindTap($('cdSkill'), () => send({ t: 'act', a: 'skill' }));
document.querySelectorAll('#touchActions .touch-btn').forEach((btn) => {
  bindTap(btn, () => send({ t: 'act', a: btn.dataset.act, n: btn.dataset.n ? Number(btn.dataset.n) : undefined }));
});

addEventListener('keydown', (e) => {
  if (document.activeElement && document.activeElement.tagName === 'INPUT') return;
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
  if (!e.repeat) onKeyAction(e.code, e.key);
  keys.add(e.code); sendInput();
});
addEventListener('keyup', (e) => { keys.delete(e.code); sendInput(); });
addEventListener('blur', () => { keys.clear(); sendInput(); });

function onKeyAction(code, key = '') {
  if (phase !== 'hide' && phase !== 'play') return;
  const pig = myRole === 'pig';
  const k = key.toLowerCase();
  const act = (a, n) => send({ t: 'act', a, n });
  if (code === 'KeyR' || k === 'r') { if (!pig) act('skill'); return; }
  switch (code) {
    case 'Space': act('jump'); break;
    case 'ShiftLeft': case 'ShiftRight': act(pig ? 'fart' : 'dive'); break;
    case 'KeyE': act(pig ? 'eat' : 'grab'); break;
    case 'KeyF': if (!pig) act('mark'); break;
    case 'KeyQ': if (pig) act('stampede'); break;
    case 'Digit1': act('emote', 1); break;
    case 'Digit2': act('emote', 2); break;
    case 'Digit3': act('emote', 3); break;
    case 'Digit4': act('emote', 4); break;
    case 'KeyC': camMode = camMode === 'follow' ? 'overview' : 'follow'; break;
  }
}

// ================= 动画循环 =================
// 全局共享状态贴图（不再每只猪新建 CanvasTexture）
const SHARED_MARK = textSprite('?', { size: 56, color: '#ffd27a', bg: 'rgba(163,34,63,0.9)', scale: 1.1 });
const SHARED_ZZZ = textSprite('Zzz', { size: 36, color: '#cfe8ff', bg: null, scale: 1 });
const SHARED_SALUTE = textSprite('🫡 立正!', { size: 40, color: '#ffd27a', bg: 'rgba(108,92,231,0.88)', scale: 1.15 });
const markSprite = () => { const s = new THREE.Sprite(SHARED_MARK.material); s.scale.copy(SHARED_MARK.scale); s.renderOrder = 10; return s; };
const zzzSprite = () => { const s = new THREE.Sprite(SHARED_ZZZ.material); s.scale.copy(SHARED_ZZZ.scale); s.renderOrder = 10; return s; };
const saluteSprite = () => { const s = new THREE.Sprite(SHARED_SALUTE.material); s.scale.copy(SHARED_SALUTE.scale); s.renderOrder = 10; return s; };
const camTarget = new THREE.Vector3();
const tmp = new THREE.Vector3();
let time = 0, lastPingMs = 0, fpsFrames = 0, fpsLast = performance.now(), curFps = 60;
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

function updatePerfTag() {
  const el = $('pingTag'); if (!el) return;
  el.textContent = isLocal ? `${curFps}fps · 本地0ms` : `${curFps}fps · ${lastPingMs || '--'}ms`;
  el.style.color = curFps >= 45 && (isLocal || lastPingMs < 140) ? '#7dffb0' : (curFps >= 28 ? '#ffd25a' : '#ff7a8a');
}

function frame() {
  requestAnimationFrame(frame);
  // 大厅时插画底图盖住屏幕，直接跳过 3D 渲染省电省 GPU！
  if (phase === 'lobby') return;
  fpsFrames++;
  const nowMs = performance.now();
  if (nowMs - fpsLast >= 1000) { curFps = Math.round(fpsFrames * 1000 / (nowMs - fpsLast)); fpsFrames = 0; fpsLast = nowMs; updatePerfTag(); }
  const dt = Math.min(0.05, clock.getDelta());
  time += dt;
  const k = 1 - Math.exp(-dt * 14);
  const localMove = (phase === 'play' || (phase === 'hide' && myRole === 'pig')) ? readMove() : { mx: 0, mz: 0, walk: 0 };
  for (const e of ents.values()) {
    e.last.copy(e.group.position);
    if (e.id === myEntityId && e.st === 0 && (localMove.mx || localMove.mz)) {
      // 自己角色 0ms 本地移动预测 + 平滑向服务器权威位置纠偏，高延迟下也不粘滞
      const spd = myRole === 'pig' ? (localMove.walk ? C.PIG_WALK_SPEED : C.PIG_SPEED) : C.CHEF_SPEED;
      const px = e.group.position.x + localMove.mx * spd * dt;
      const pz = e.group.position.z + localMove.mz * spd * dt;
      const rk = 1 - Math.exp(-dt * 8);
      e.group.position.x = px + (e.target.x - px) * rk;
      e.group.position.z = pz + (e.target.z - pz) * rk;
      e.group.position.y += (e.target.y - e.group.position.y) * k;
      e.group.rotation.y = lerpAngle(e.group.rotation.y, Math.atan2(localMove.mx, localMove.mz), 1 - Math.exp(-dt * 18));
    } else {
      e.group.position.x += (e.target.x - e.group.position.x) * k;
      e.group.position.y += (e.target.y - e.group.position.y) * k;
      e.group.position.z += (e.target.z - e.group.position.z) * k;
      e.group.rotation.y = lerpAngle(e.group.rotation.y, e.target.ry, k);
    }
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

  // 停电光影平滑过渡（停电时只剩暖橘烤炉火光、着火油污和猪头小火苗发光！）
  const blackout = !!(lastSnap && lastSnap.bo && phase === 'play');
  const lk = 1 - Math.exp(-dt * 4);
  hemiLight.intensity += ((blackout ? 0.14 : 1.35) - hemiLight.intensity) * lk;
  sun.intensity += ((blackout ? 0.08 : 1.65) - sun.intensity) * lk;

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
  ovenWindowMat.emissiveIntensity = roasting ? 1.6 + Math.sin(time * 12) * 0.45 : 0.85 + Math.sin(time * 6) * 0.15;
  ovenLight.intensity = roasting ? 28 + Math.sin(time * 10) * 8 : 11 + Math.sin(time * 5) * 2.5;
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
    // 大厅近景温暖视角：贴近红砖拱门烤炉和散步小猪
    camTarget.lerp(tmp.set(2.4, 0.8, -0.6), 1 - Math.exp(-dt * 3));
    offset = new THREE.Vector3(Math.sin(time * 0.18) * 2.0 - 1.8, 9.2, 12.2);
  }
  else if (camMode === 'overview' || !me) { camTarget.lerp(tmp.set(0, 0, 0), 1 - Math.exp(-dt * 3)); offset = new THREE.Vector3(0, 30, 24); }
  else { camTarget.lerp(me.group.position, 1 - Math.exp(-dt * 6)); offset = tmp.set(0, 14, 11.5); }
  const desired = new THREE.Vector3().copy(camTarget).add(offset);
  camera.position.lerp(desired, 1 - Math.exp(-dt * 5));
  camera.lookAt(camTarget.x, camTarget.y + 0.5, camTarget.z);

  if (bannerTimer > 0) { bannerTimer -= dt; if (bannerTimer <= 0) $('banner').classList.add('hidden'); }
  if (penTimer > 0) { penTimer -= dt; if (penTimer <= 0) $('timePenalty').classList.add('hidden'); }
  updateFx(dt);
  renderer.render(scene, camera);
}
frame();
