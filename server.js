// 烤乳猪之夜 —— 静态文件 + WebSocket 权威游戏服务器
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import * as C from './public/shared.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const PUBLIC = path.join(__dirname, 'public');
const THREE_DIR = path.join(__dirname, 'node_modules', 'three', 'build');
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.json': 'application/json',
  '.ico': 'image/x-icon', '.svg': 'image/svg+xml',
};

function serveFile(res, base, rel) {
  const file = path.normalize(path.join(base, rel));
  if (!file.startsWith(base)) { res.writeHead(403); res.end(); return; }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); res.end('not found'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
}

const server = http.createServer((req, res) => {
  let url;
  try { url = decodeURIComponent((req.url || '/').split('?')[0]); } catch { res.writeHead(400); res.end(); return; }
  if (url.startsWith('/vendor/three/')) return serveFile(res, THREE_DIR, url.slice('/vendor/three/'.length));
  if (url === '/') url = '/index.html';
  serveFile(res, PUBLIC, url);
});

// ---------- 工具 ----------
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const r2 = (v) => Math.round(v * 100) / 100;
const rid = () => Math.random().toString(36).slice(2, 9);
const newStats = () => ({ grabs: 0, wrong: 0, bonked: 0, bread: 0, escapes: 0 });
const cleanName = (n) => String(n || '').replace(/[<>]/g, '').trim().slice(0, 12) || '路人' + Math.floor(Math.random() * 1000);

const rooms = new Map();
function makeCode() {
  const L = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let c;
  do { c = Array.from({ length: 4 }, () => L[Math.floor(Math.random() * L.length)]).join(''); } while (rooms.has(c));
  return c;
}

// ---------- 房间 ----------
class Room {
  constructor(code) {
    this.code = code;
    this.players = new Map();
    this.phase = 'lobby';
    this.chefs = new Map();
    this.pigs = new Map();
    this.breadRespawn = [];
    this.breadEaten = 0;
    this.breadGoal = C.BREAD_GOAL;
    this.baits = [];
    this.roombas = [];
    this.oils = [];
    this.barrels = [];
    this.barrelRespawnAt = [];
    this.blackoutUntil = 0;
    this.nextEventAt = 0;
    this.oven = null;
    this.timeLeft = 0;
    this.phaseT = 0;
    this.time = 0;
    this.tickN = 0;
    this.stampedeUntil = 0;
    this.realPigId = null;
    this.aiChefs = 0;
    this.botChefs = [];
    this.realBotStats = newStats();
    this.interval = setInterval(() => this.tick(), 1000 / C.TICK);
  }

  get host() { for (const p of this.players.values()) if (p.isHost) return p; return null; }
  get pigPlayer() { for (const p of this.players.values()) if (p.role === 'pig') return p; return null; }

  send(p, msg) { if (p.ws.readyState === 1) p.ws.send(JSON.stringify(msg)); }
  broadcast(msg) { const s = JSON.stringify(msg); for (const p of this.players.values()) if (p.ws.readyState === 1) p.ws.send(s); }
  broadcastRoster() {
    const players = [...this.players.values()].map((p) => ({ id: p.id, name: p.name, isHost: p.isHost, role: p.role, job: p.job }));
    for (const b of this.botChefs) players.push({ id: b.id, name: b.name, isHost: false, isBot: true, role: 'chef', job: b.job });
    this.broadcast({ t: 'roster', phase: this.phase, aiChefs: this.aiChefs, players });
  }

  addPlayer(ws, name, isHost) {
    const p = { id: rid(), ws, name, isHost, role: isHost ? 'pig' : 'chef', job: 'baker', input: { mx: 0, mz: 0 }, mash: [], stats: newStats() };
    this.players.set(p.id, p);
    this.send(p, { t: 'joined', code: this.code, id: p.id, isHost, phase: this.phase });
    if (!isHost && (this.phase === 'hide' || this.phase === 'play')) {
      this.spawnChef(p, this.chefs.size);
      this.send(p, { t: 'role', role: 'chef', entityId: p.id });
      this.send(p, { t: 'bread', list: this.activeBread(), eaten: this.breadEaten, goal: this.breadGoal });
      this.send(p, { t: 'phase', phase: this.phase });
    }
    this.broadcastRoster();
    return p;
  }

  removePlayer(p) {
    if (p.isHost) {
      this.players.delete(p.id);
      this.broadcast({ t: 'closed', reason: '主播离开了房间' });
      this.destroy();
      return;
    }
    const e = this.chefs.get(p.id);
    if (e && e.carrying) {
      const pg = this.pigs.get(e.carrying);
      if (pg) { pg.carriedBy = null; pg.thrown = 1; pg.thrownAt = this.time; pg.vy = 4; }
    }
    this.chefs.delete(p.id);
    this.players.delete(p.id);
    if (this.players.size === 0) this.destroy(); else this.broadcastRoster();
  }

  destroy() { clearInterval(this.interval); rooms.delete(this.code); }

  makeEntity(kind, x, z) {
    return {
      id: rid(), kind, pid: null, ai: null,
      x, y: 0, z, vx: 0, vy: 0, vz: 0, ry: rand(0, Math.PI * 2), onGround: true,
      stun: 0, dash: null, anim: 0, animUntil: 0, animLock: 0, smoke: 0, mark: 0,
      trapped: 0, slow: 0, wet: 0, slip: 0, slipCd: 0, onFire: 0, fireCd: 0, bonkCd: 0,
      carriedBy: null, carrying: null, inOven: false, thrown: 0, thrownAt: 0, lastThrower: null,
      grabImmune: 0, struggle: 0, cd: {},
    };
  }

  activeBread() {
    const out = [];
    for (let i = 0; i < this.breadRespawn.length; i++) if (this.breadRespawn[i] <= this.time) out.push(i);
    return out;
  }

  broadcastBread() {
    this.broadcast({ t: 'bread', list: this.activeBread(), eaten: this.breadEaten, goal: this.breadGoal });
  }

  eatBreadAt(e, id, isReal) {
    if (id < 0 || id >= this.breadRespawn.length || this.breadRespawn[id] > this.time) return false;
    this.breadRespawn[id] = this.time + C.BREAD_RESPAWN;
    e.anim = 1; e.animUntil = this.time + 1.5; e.animLock = this.time + 1.5;
    if (isReal) {
      this.breadEaten++;
      const pp = this.pigPlayer;
      if (pp) pp.stats.bread++; else this.realBotStats.bread++;
    }
    this.broadcastBread();
    this.broadcast({ t: 'fx', k: 'eat', x: e.x, z: e.z });
    if (isReal && this.breadEaten >= this.breadGoal) this.endRound('pig', `猪猪偷吃满 ${this.breadGoal} 个面包，吃饱跑路啦！`);
    return true;
  }

  spawnChef(p, i) {
    const s = C.MAP.chefSpawns[i % C.MAP.chefSpawns.length];
    const e = this.makeEntity('chef', s[0] + rand(-0.3, 0.3), s[1]);
    e.id = p.id; e.pid = p.id; e.ry = Math.PI;
    this.chefs.set(e.id, e);
  }

  randomFreePoint(minChefDist = 0) {
    const M = C.MAP;
    for (let i = 0; i < 300; i++) {
      const x = rand(M.minX + 1.2, M.maxX - 1.2), z = rand(M.minZ + 1.2, M.maxZ - 1.2);
      if (z > 10) continue;
      if (C.inAnyBox(x, z, 1.0)) continue;
      if (Math.hypot(x - M.ovenZone.x, z - M.ovenZone.z) < 1.5) continue;
      if (minChefDist) {
        let ok = true;
        for (const c of this.chefs.values()) if (Math.hypot(c.x - x, c.z - z) < minChefDist) { ok = false; break; }
        if (!ok) continue;
      }
      return { x, z };
    }
    return { x: 0, z: -12 };
  }

  newAIPig(minChefDist = 0) {
    const pt = this.randomFreePoint(minChefDist);
    const e = this.makeEntity('pig', pt.x, pt.z);
    e.ai = { state: 'idle', t: rand(0, 2), tx: 0, tz: 0, speed: 0, dir: 0, lx: pt.x, lz: pt.z, stuckT: 0, bold: Math.random() < 0.3, fartT: rand(10, 45), toBread: false };
    return e;
  }

  startRound() {
    if (this.phase !== 'lobby') return;
    this.chefs.clear(); this.pigs.clear(); this.botChefs = []; this.baits = []; this.oven = null; this.stampedeUntil = 0;
    this.roombas = C.MAP.roombas.map((r) => ({ x: r.x, z: r.z, vx: r.vx, vz: r.vz, ry: Math.atan2(r.vx, r.vz) }));
    // 每局随机刷 2 滩初始油污 + 3 个可打翻的食用油桶
    const spots = [...C.MAP.oilSpots].sort(() => Math.random() - 0.5);
    this.oils = spots.slice(0, 2).map(([x, z]) => ({ id: rid(), x, z, r: 1.65, fireUntil: 0, expiresAt: this.time + 90 }));
    this.barrels = spots.slice(2, 5).map(([x, z]) => ({ id: rid(), x, z }));
    this.barrelRespawnAt = [];
    this.realBotStats = newStats();
    this.breadRespawn = new Array(C.MAP.bread.length).fill(0);
    this.breadEaten = 0;
    this.blackoutUntil = 0;
    this.nextEventAt = this.time + rand(42, 58);
    let i = 0;
    for (const p of this.players.values()) {
      p.stats = newStats(); p.input = { mx: 0, mz: 0, walk: 0 }; p.mash = [];
      if (p.role === 'chef') this.spawnChef(p, i++);
    }
    const jobKeys = Object.keys(C.JOBS);
    for (let k = 0; k < this.aiChefs; k++) {
      const bot = { id: 'bot_' + rid(), name: `🤖 店员${k + 1}`, job: jobKeys[k % jobKeys.length], stats: newStats() };
      this.botChefs.push(bot);
      const s = C.MAP.chefSpawns[i++ % C.MAP.chefSpawns.length];
      const e = this.makeEntity('chef', s[0] + rand(-0.3, 0.3), s[1]);
      e.id = bot.id; e.isBot = true; e.bot = bot; e.ry = Math.PI;
      e.ai = { targetId: null, t: 0, lx: e.x, lz: e.z, stuckT: 0, wx: 0, wz: 0 };
      this.chefs.set(e.id, e);
    }
    // 按观众人数动态缩放面包胜利目标（1-2人=8个，4人=10个，8人+=13个）
    this.breadGoal = clamp(7 + Math.floor(Math.max(1, this.chefs.size) * 0.8), 8, 14);
    const list = [];
    const n = C.aiPigCount(this.chefs.size);
    for (let k = 0; k < n; k++) list.push(this.newAIPig());
    const pp = this.pigPlayer;
    const pt = this.randomFreePoint();
    const real = this.makeEntity('pig', pt.x, pt.z);
    if (pp) real.pid = pp.id;
    else {
      real.isRealBot = true;
      real.ai = { state: 'idle', t: rand(0.2, 1), tx: 0, tz: 0, speed: 0, dir: 0, lx: pt.x, lz: pt.z, stuckT: 0, bold: false, mashT: 0, toBread: false };
    }
    list.splice(Math.floor(Math.random() * (list.length + 1)), 0, real); // 随机插入，避免顺序暴露真猪
    for (const e of list) this.pigs.set(e.id, e);
    this.realPigId = real.id;
    this.phase = 'hide'; this.phaseT = pp ? C.HIDE_TIME : 2; this.timeLeft = C.ROUND_TIME;
    this.broadcastRoster();
    for (const p of this.players.values()) {
      this.send(p, p.role === 'pig' ? { t: 'role', role: 'pig', entityId: real.id } : { t: 'role', role: 'chef', entityId: p.id });
    }
    this.broadcast({ t: 'phase', phase: 'hide' });
    this.broadcastBread();
  }

  endRound(winner, reason) {
    if (this.phase !== 'play' && this.phase !== 'hide') return;
    this.sendSnapshot();
    this.phase = 'end';
    this.oven = null;
    const pp = this.pigPlayer;
    const chefs = [
      ...[...this.players.values()].filter((p) => p.role === 'chef').map((p) => ({ name: p.name, job: p.job, ...p.stats })),
      ...this.botChefs.map((b) => ({ name: b.name, job: b.job, ...b.stats })),
    ];
    this.broadcast({ t: 'phase', phase: 'end' });
    this.broadcast({ t: 'result', winner, reason, pigName: pp ? pp.name : '🤖 机器人猪猪', pig: pp ? pp.stats : this.realBotStats, chefs });
  }

  toLobby() {
    this.phase = 'lobby';
    this.chefs.clear(); this.pigs.clear(); this.botChefs = []; this.oven = null;
    this.broadcast({ t: 'phase', phase: 'lobby' });
    this.broadcastRoster();
  }

  onMessage(p, m) {
    switch (m.t) {
      case 'in': {
        let mx = clamp(Number(m.mx) || 0, -1, 1), mz = clamp(Number(m.mz) || 0, -1, 1);
        const l = Math.hypot(mx, mz); if (l > 1) { mx /= l; mz /= l; }
        p.input.mx = mx; p.input.mz = mz; p.input.walk = m.walk ? 1 : 0;
        break;
      }
      case 'act': this.onAction(p, String(m.a), m.n); break;
      case 'job': if (C.JOBS[m.job] && p.role === 'chef') { p.job = m.job; this.broadcastRoster(); } break;
      case 'role':
        if (p.isHost && this.phase === 'lobby' && (m.role === 'pig' || m.role === 'chef')) {
          p.role = m.role; this.broadcastRoster();
        }
        break;
      case 'bots':
        if (p.isHost && this.phase === 'lobby') {
          this.aiChefs = clamp(Number(m.count) | 0, 0, 6);
          this.broadcastRoster();
        }
        break;
      case 'start': if (p.isHost) this.startRound(); break;
      case 'restart': if (p.isHost && this.phase === 'end') this.toLobby(); break;
      case 'ping': this.send(p, { t: 'pong', ts: m.ts }); break;
    }
  }

  // ---------- 动作 ----------
  onAction(p, a, n) {
    const now = this.time;
    if (this.phase !== 'play' && this.phase !== 'hide') return;
    if (p.role === 'pig') {
      const e = this.pigs.get(this.realPigId); if (!e) return;
      if (a === 'jump') {
        if (e.carriedBy || e.inOven) { this.mash(p, e); return; }
        if (e.onGround && !(e.stun > 0) && !e.thrown && !(e.trapped > now)) { e.vy = C.JUMP; e.anim = 0; }
        return;
      }
      // 被扛着或关进烤箱时，也可以召唤猪群救场！
      if (a === 'stampede' && !(e.cd.stampede > now) && this.phase === 'play') {
        this.stampedeUntil = now + 4.5; e.cd.stampede = now + C.CD.stampede;
        this.broadcast({ t: 'fx', k: 'stampede' });
        return;
      }
      if (e.carriedBy || e.inOven || e.thrown || e.stun > 0 || e.trapped > now) return;
      const { mx, mz } = p.input;
      if (a === 'fart' && !(e.cd.fart > now) && !e.dash) {
        let dx = mx, dz = mz; if (!dx && !dz) { dx = Math.sin(e.ry); dz = Math.cos(e.ry); }
        const l = Math.hypot(dx, dz) || 1;
        e.dash = { t: 0.65, vx: dx / l * 11.5, vz: dz / l * 11.5, type: 'fart', hit: new Set() };
        e.smoke = now + 3; e.cd.fart = now + C.CD.fart; e.anim = 0;
        this.broadcast({ t: 'fx', k: 'fart', x: e.x, z: e.z });
      } else if (a === 'eat') {
        let best = -1, bd = 1.7 * 1.7;
        for (const id of this.activeBread()) {
          const b = C.MAP.bread[id]; const d = (b[0] - e.x) ** 2 + (b[1] - e.z) ** 2;
          if (d < bd) { bd = d; best = id; }
        }
        if (best >= 0) this.eatBreadAt(e, best, true);
      } else if (a === 'emote') {
        const k = n | 0;
        if (k === 1) { e.anim = 1; e.animUntil = now + 2.5; }
        else if (k === 2) { e.anim = 2; e.animUntil = now + 9999; }
        else if (k === 3) { e.anim = 3; e.animUntil = now + 1.2; }
        else if (k === 4) { e.anim = 4; e.animUntil = now + 3.5; }
      }
      return;
    }
    // 观众
    const e = this.chefs.get(p.id); if (!e) return;
    if (a === 'emote') { this.broadcast({ t: 'emote', id: e.id, n: n | 0 }); return; }
    if (this.phase !== 'play' || e.stun > 0 || e.dash) return;
    if (a === 'jump') { if (e.onGround) e.vy = C.JUMP; }
    else if (a === 'grab') this.chefGrab(p, e);
    else if (a === 'skill') this.chefSkill(p, e);
    else if (a === 'dive') {
      if (e.carrying || e.cd.dive > now) return;
      let dx = p.input.mx, dz = p.input.mz; if (!dx && !dz) { dx = Math.sin(e.ry); dz = Math.cos(e.ry); }
      const l = Math.hypot(dx, dz) || 1;
      e.dash = { t: 0.35, vx: dx / l * 12, vz: dz / l * 12, type: 'dive', hit: false };
      e.vy = 3; e.ry = Math.atan2(dx, dz); e.cd.dive = now + C.CD.dive;
    } else if (a === 'mark') {
      const t = this.findPig(e, 12, 0.6);
      if (t) t.mark = now + 6;
    }
  }

  chefSkill(p, e) {
    const now = this.time;
    const job = p.job || 'baker';
    const cfg = C.JOBS[job] || C.JOBS.baker;
    if (e.cd.skill > now || e.carrying) return;
    e.cd.skill = now + cfg.cd;
    const fx = Math.sin(e.ry), fz = Math.cos(e.ry);
    if (job === 'baker') {
      // 擀面杖敲头：验真假猪，不爆面粉
      const t = this.findPig(e, 2.6, 0.2, 1.6);
      this.broadcast({ t: 'fx', k: 'bonk', x: e.x + fx * 1.1, z: e.z + fz * 1.1 });
      if (t) {
        if (t.id === this.realPigId) {
          t.smoke = Math.max(t.smoke, now + 2.5);
          t.mark = Math.max(t.mark, now + 4);
          this.broadcast({ t: 'fx', k: 'spark', x: t.x, z: t.z });
        } else if (t.ai) {
          t.ai.state = 'flee'; t.ai.t = 1.6; t.ai.dir = Math.atan2(t.x - e.x, t.z - e.z); t.ai.speed = C.PIG_SPEED; t.anim = 0;
          this.broadcast({ t: 'fx', k: 'oink', x: t.x, z: t.z });
        }
      }
    } else if (job === 'rider') {
      // 电动车冲刺 + 外卖箱罩猪
      let dx = p.input.mx, dz = p.input.mz; if (!dx && !dz) { dx = fx; dz = fz; }
      const l = Math.hypot(dx, dz) || 1;
      e.dash = { t: 0.55, vx: dx / l * 11.5, vz: dz / l * 11.5, type: 'rider', hit: false };
      e.ry = Math.atan2(dx, dz);
    } else if (job === 'manager') {
      // 大喇叭：范围内 AI 假猪全部立刻直立敬礼 3.5 秒
      this.broadcast({ t: 'fx', k: 'megaphone', x: e.x, z: e.z });
      for (const pg of this.pigs.values()) {
        if (pg.carriedBy || pg.inOven || pg.id === this.realPigId || !pg.ai) continue;
        if (Math.hypot(pg.x - e.x, pg.z - e.z) < 10.5) {
          pg.ai.state = 'salute'; pg.ai.t = 3.5; pg.anim = 4; pg.vx = pg.vz = 0;
        }
      }
    } else if (job === 'cashier') {
      // 撒小饼干：吸引范围内假猪过来吃
      const bx = clamp(e.x + fx * 1.8, C.MAP.minX + 1, C.MAP.maxX - 1);
      const bz = clamp(e.z + fz * 1.8, C.MAP.minZ + 1, C.MAP.maxZ - 1);
      this.baits.push({ x: bx, z: bz, until: now + 5.5 });
      this.broadcast({ t: 'fx', k: 'cookie', x: bx, z: bz });
      for (const pg of this.pigs.values()) {
        if (pg.carriedBy || pg.inOven || pg.id === this.realPigId || !pg.ai) continue;
        if (Math.hypot(pg.x - bx, pg.z - bz) < 9.5) {
          pg.ai.state = 'walk'; pg.ai.tx = bx + rand(-0.9, 0.9); pg.ai.tz = bz + rand(-0.9, 0.9);
          pg.ai.speed = C.PIG_SPEED * 0.95; pg.ai.t = 5; pg.ai.toBread = -1; pg.anim = 0;
        }
      }
    } else if (job === 'firefighter') {
      // 高压灭火器：吹飞暴走猪群 + 浇灭假猪火苗 + 扑灭燃烧油污！
      this.broadcast({ t: 'fx', k: 'spray', x: e.x + fx * 2.5, z: e.z + fz * 2.5, fx, fz });
      for (const o of this.oils) {
        if (!(o.fireUntil > now)) continue;
        const dx = o.x - e.x, dz = o.z - e.z, d = Math.hypot(dx, dz);
        if (d < 8.2 && (d < 2.2 || (dx * fx + dz * fz) / d > 0.2)) {
          o.fireUntil = 0;
          this.broadcast({ t: 'fx', k: 'extinguish', x: o.x, z: o.z });
        }
      }
      for (const pg of this.pigs.values()) {
        if (pg.carriedBy || pg.inOven) continue;
        const dx = pg.x - e.x, dz = pg.z - e.z, d = Math.hypot(dx, dz);
        if (d < 7.5 && (d < 1.5 || (dx * fx + dz * fz) / d > 0.25)) {
          const nx = d > 0.01 ? dx / d : fx, nz = d > 0.01 ? dz / d : fz;
          pg.vx = nx * 9; pg.vz = nz * 9; pg.vy = 3.2; pg.dash = null;
          pg.slow = now + 3.5;
          if (pg.id === this.realPigId) {
            pg.smoke = Math.max(pg.smoke, now + 3);
            pg.mark = Math.max(pg.mark, now + 3);
            this.broadcast({ t: 'fx', k: 'truefire', x: pg.x, z: pg.z });
          } else {
            pg.smoke = 0; pg.wet = now + 5.5;
            this.broadcast({ t: 'fx', k: 'wet', x: pg.x, z: pg.z });
          }
        }
      }
    }
  }

  findPig(e, range, minDot, nearAny = 0.9) {
    let best = null, bs = 1e9;
    const fx = Math.sin(e.ry), fz = Math.cos(e.ry);
    for (const pg of this.pigs.values()) {
      if (pg.carriedBy || pg.inOven) continue;
      const dx = pg.x - e.x, dz = pg.z - e.z, d = Math.hypot(dx, dz);
      if (d > range) continue;
      const dot = d > 0.01 ? (dx * fx + dz * fz) / d : 1;
      if (d > nearAny && dot < minDot) continue;
      const score = d * (1.5 - dot);
      if (score < bs) { bs = score; best = pg; }
    }
    return best;
  }

  chefGrab(p, e) {
    const now = this.time;
    if (e.carrying) {
      const pg = this.pigs.get(e.carrying);
      if (!pg) { e.carrying = null; return; }
      const z = C.MAP.ovenZone;
      if (!this.oven && Math.hypot(e.x - z.x, e.z - z.z) < z.r + 0.4) this.putInOven(e, pg);
      else this.throwPig(e, pg);
      return;
    }
    const real = this.pigs.get(this.realPigId);
    if (real && real.thrown && !(real.grabImmune > now) && !(real.lastThrower === e.id && now - real.thrownAt < 0.5)
      && Math.hypot(real.x - e.x, real.z - e.z) < 2.0 && Math.abs(real.y - e.y) < 2.5) {
      this.attemptGrab(e, real); return;
    }
    const t = this.findPig(e, C.GRAB_RANGE, 0.15, 1.35);
    if (t) this.attemptGrab(e, t);
  }

  attemptGrab(chef, pig) {
    const now = this.time;
    const p = this.players.get(chef.pid);
    const stats = p ? p.stats : chef.bot?.stats;
    const cname = p ? p.name : (chef.bot?.name || '');
    if (pig.carriedBy || pig.inOven || pig.grabImmune > now || chef.carrying) return;
    if (Math.abs(pig.y - chef.y) > 2.5) return;
    if (pig.id !== this.realPigId) {
      // 抓错假猪：全局扣时间 + 额外多刷 1 只假猪（防人多无脑乱抓）
      this.timeLeft = Math.max(0, this.timeLeft - C.WRONG_TIME_PENALTY);
      this.broadcast({ t: 'fx', k: 'poof', x: pig.x, z: pig.z, pen: C.WRONG_TIME_PENALTY });
      this.pigs.delete(pig.id);
      const np = this.newAIPig(6); this.pigs.set(np.id, np);
      if (this.pigs.size < C.MAX_AI_PIGS) { const extra = this.newAIPig(6); this.pigs.set(extra.id, extra); }
      chef.stun = C.WRONG_STUN; chef.dash = null; chef.vx = chef.vz = 0;
      if (stats) stats.wrong++;
      if (p) this.send(p, { t: 'blind', d: C.WRONG_STUN });
      if (this.timeLeft <= 0) this.endRound('pig', '观众抓错太多假猪，天亮打烊啦！');
      return;
    }
    pig.carriedBy = chef.id; chef.carrying = pig.id;
    pig.thrown = 0; pig.dash = null; pig.anim = 0; pig.stun = 0; pig.vx = pig.vy = pig.vz = 0;
    if (stats) stats.grabs++;
    this.broadcast({ t: 'fx', k: 'caught', x: pig.x, z: pig.z, name: cname });
  }

  throwPig(chef, pig) {
    chef.carrying = null; pig.carriedBy = null;
    pig.thrown = 1; pig.thrownAt = this.time; pig.lastThrower = chef.id; pig.grabImmune = 0;
    const fx = Math.sin(chef.ry), fz = Math.cos(chef.ry);
    pig.x = chef.x + fx * 0.6; pig.z = chef.z + fz * 0.6; pig.y = chef.y + 1.5;
    pig.vx = fx * C.THROW_SPEED + chef.vx * 0.3; pig.vz = fz * C.THROW_SPEED + chef.vz * 0.3; pig.vy = 5;
  }

  putInOven(chef, pig) {
    this.oven = { pigId: pig.id, progress: 0, door: 0, mash: 0, holders: 0 };
    chef.carrying = null; pig.carriedBy = null; pig.inOven = true;
    pig.x = C.MAP.oven.x; pig.z = C.MAP.oven.z; pig.y = 0.5; pig.struggle = 0;
    this.broadcast({ t: 'fx', k: 'oven' });
  }

  mash(p, e) {
    const now = this.time;
    p.mash = p.mash.filter((t) => now - t < 1);
    if (p.mash.length >= C.MASH_MAX_PER_SEC) return;
    p.mash.push(now);
    const nChefs = Math.max(1, this.chefs.size);
    const strPerMash = nChefs <= 2 ? 2.8 : (nChefs >= 6 ? 4.4 : C.STRUGGLE_PER_MASH);
    if (e.carriedBy) { e.struggle += strPerMash; if (e.struggle >= 100) this.escape(e); }
    else if (e.inOven && this.oven) this.oven.mash++;
  }

  escape(pig) {
    const chef = this.chefs.get(pig.carriedBy);
    if (chef) { chef.carrying = null; chef.stun = 1.2; }
    pig.carriedBy = null; pig.struggle = 0;
    const ang = rand(0, Math.PI * 2);
    pig.vx = Math.sin(ang) * 7; pig.vz = Math.cos(ang) * 7; pig.vy = 6; pig.y += 0.2;
    pig.thrown = 1; pig.thrownAt = this.time; pig.lastThrower = null; pig.grabImmune = this.time + 2.5;
    const pp = this.pigPlayer; if (pp) pp.stats.escapes++; else this.realBotStats.escapes++;
    this.broadcast({ t: 'fx', k: 'escape', x: pig.x, z: pig.z });
  }

  burstOven() {
    const o = this.oven; this.oven = null;
    const pg = this.pigs.get(o.pigId); const z = C.MAP.ovenZone; const ov = C.MAP.oven;
    if (pg) {
      pg.inOven = false; pg.x = z.x; pg.z = ov.z + ov.hz + 0.7; pg.y = 0.5;
      pg.vx = rand(-3, 3); pg.vz = 9; pg.vy = 6;
      pg.thrown = 1; pg.thrownAt = this.time; pg.lastThrower = null; pg.grabImmune = this.time + 3;
    }
    for (const c of this.chefs.values()) {
      const dx = c.x - z.x, dz = c.z - (ov.z + ov.hz), d = Math.hypot(dx, dz);
      if (d < z.r + 1.2) {
        const nx = d > 0.01 ? dx / d : 0, nz = d > 0.01 ? dz / d : 1;
        c.vx = nx * 9; c.vz = nz * 9; c.vy = 5; c.stun = 1.2; c.dash = null;
      }
    }
    const pp = this.pigPlayer; if (pp) pp.stats.escapes++; else this.realBotStats.escapes++;
    this.broadcast({ t: 'fx', k: 'burst', x: z.x, z: ov.z + ov.hz });
  }

  // ---------- 模拟 ----------
  tick() {
    const dt = 1 / C.TICK;
    this.time += dt; this.tickN++;
    if (this.phase === 'hide' || this.phase === 'play') {
      this.step(dt);
      if (this.phase === 'hide') {
        this.phaseT -= dt;
        if (this.phaseT <= 0) { this.phase = 'play'; this.broadcast({ t: 'phase', phase: 'play' }); }
      } else if (this.phase === 'play') {
        this.timeLeft -= dt;
        if (this.timeLeft <= 0) this.endRound('pig', '天亮了！猪猪撑到了打烊');
      }
      if ((this.phase === 'hide' || this.phase === 'play') && this.tickN % 2 === 0) this.sendSnapshot();
    }
  }

  accel(e, tx, tz, dt) {
    const rate = e.slip > this.time ? 1.1 : (e.stun > 0 ? 2.5 : C.ACCEL);
    const k = Math.min(1, rate * dt);
    e.vx += (tx - e.vx) * k; e.vz += (tz - e.vz) * k;
  }

  runDash(e, dt) {
    e.vx = e.dash.vx; e.vz = e.dash.vz; e.dash.t -= dt;
    if (e.dash.t <= 0) {
      const d = e.dash; e.dash = null;
      if (d.type === 'dive' && !d.hit) e.stun = C.FACEPLANT;
    }
  }

  controlChef(e, p, dt, frozen) {
    if (e.dash) { this.runDash(e, dt); return; }
    const speed = e.carrying ? C.CARRY_SPEED : C.CHEF_SPEED;
    if (frozen || e.stun > 0 || !p) this.accel(e, 0, 0, dt);
    else this.accel(e, p.input.mx * speed, p.input.mz * speed, dt);
  }

  controlRealPig(e, p, dt) {
    const now = this.time;
    if (e.carriedBy || e.inOven || e.thrown) return;
    if (e.dash) { this.runDash(e, dt); return; }
    if (e.anim && e.animUntil < now) e.anim = 0;
    let mx = p ? p.input.mx : 0, mz = p ? p.input.mz : 0;
    if (e.stun > 0 || e.animLock > now || e.trapped > now) { mx = 0; mz = 0; }
    if ((mx || mz) && e.anim) e.anim = 0;
    let speed = now < this.stampedeUntil ? C.STAMPEDE_SPEED : (p && p.input.walk ? C.PIG_WALK_SPEED : C.PIG_SPEED);
    if (e.onFire > now) speed *= 1.45;
    if (e.slow > now) speed *= 0.5;
    this.accel(e, mx * speed, mz * speed, dt);
  }

  aiTarget(e) {
    const a = e.ai; a.toBread = -1;
    const avail = this.activeBread();
    if (Math.random() < 0.32 && avail.length) {
      const id = avail[Math.floor(Math.random() * avail.length)];
      const b = C.MAP.bread[id];
      a.toBread = id;
      return { x: b[0] + rand(-0.6, 0.6), z: b[1] + rand(-0.6, 0.6) };
    }
    // 自然往真猪周围聚集掩护（不紧贴，形成猪群感）
    const real = this.pigs.get(this.realPigId);
    if (real && !real.inOven && e.id !== this.realPigId && Math.random() < 0.28) {
      for (let i = 0; i < 8; i++) {
        const ang = rand(0, Math.PI * 2), dist = rand(2.2, 5.5);
        const x = clamp(real.x + Math.cos(ang) * dist, C.MAP.minX + 1, C.MAP.maxX - 1);
        const z = clamp(real.z + Math.sin(ang) * dist, C.MAP.minZ + 1, C.MAP.maxZ - 1);
        if (!C.inAnyBox(x, z, 0.8)) return { x, z };
      }
    }
    for (let i = 0; i < 20; i++) {
      const x = clamp(e.x + rand(-9, 9), C.MAP.minX + 1, C.MAP.maxX - 1);
      const z = clamp(e.z + rand(-9, 9), C.MAP.minZ + 1, C.MAP.maxZ - 1);
      if (!C.inAnyBox(x, z, 0.8)) return { x, z };
    }
    return { x: e.x, z: e.z };
  }

  aiPick(e) {
    const a = e.ai, r = Math.random();
    e.anim = 0; a.bold = Math.random() < 0.3;
    if (r < 0.45) {
      const t = this.aiTarget(e);
      a.state = 'walk'; a.tx = t.x; a.tz = t.z; a.speed = rand(2, C.PIG_SPEED); a.t = 8; a.stuckT = 0; a.lx = e.x; a.lz = e.z;
    } else if (r < 0.65) { a.state = 'idle'; a.t = rand(0.8, 3); }
    else if (r < 0.8) { a.state = 'eat'; a.t = rand(2, 4); e.anim = 1; }
    else if (r < 0.88) { a.state = 'sleep'; a.t = rand(4, 9); e.anim = 2; }
    else if (r < 0.94) { a.state = 'roll'; a.t = 1.2; e.anim = 3; }
    else { a.state = 'idle'; a.t = rand(0.5, 1.5); if (e.onGround) e.vy = C.JUMP * rand(0.6, 1); }
  }

  aiThink(e, dt) {
    const a = e.ai, now = this.time;
    if (e.dash) { this.runDash(e, dt); return; }
    if (e.stun > 0 || e.trapped > now) { this.accel(e, 0, 0, dt); return; }
    const slowK = (e.slow > now ? 0.5 : 1) * (e.onFire > now ? 1.45 : 1);
    if (e.onFire > now) {
      e.anim = 0;
      if (a.state !== 'hot' || a.t <= 0) { a.state = 'hot'; a.t = rand(0.35, 0.7); a.dir = rand(0, Math.PI * 2); }
      a.t -= dt;
      this.accel(e, Math.sin(a.dir) * C.PIG_SPEED * slowK, Math.cos(a.dir) * C.PIG_SPEED * slowK, dt);
      return;
    } else if (a.state === 'hot') this.aiPick(e);
    a.fartT -= dt;
    if (a.fartT <= 0) {
      a.fartT = rand(20, 50);
      if (a.state !== 'sleep') {
        const ang = rand(0, Math.PI * 2);
        e.dash = { t: rand(0.3, 0.8), vx: Math.sin(ang) * 8, vz: Math.cos(ang) * 8, type: 'fart' };
        e.smoke = now + rand(1.5, 3); e.anim = 0;
        return;
      }
    }
    if (now < this.stampedeUntil) {
      // 猪群号令：主动冲撞扛猪/顶门的观众！
      e.anim = 0; a.state = 'stampede';
      let targetChef = null, bestD = 1e9;
      for (const c of this.chefs.values()) {
        if (c.bonkCd > now) continue;
        const d = Math.hypot(c.x - e.x, c.z - e.z);
        const pri = c.carrying ? d * 0.25 : (this.oven && Math.hypot(c.x - C.MAP.ovenZone.x, c.z - C.MAP.ovenZone.z) < C.MAP.ovenZone.r + 1 ? d * 0.3 : d);
        if (pri < bestD) { bestD = pri; targetChef = c; }
      }
      if (targetChef) {
        const ang = Math.atan2(targetChef.x - e.x, targetChef.z - e.z);
        this.accel(e, Math.sin(ang) * C.STAMPEDE_SPEED * slowK, Math.cos(ang) * C.STAMPEDE_SPEED * slowK, dt);
      } else {
        if (a.t <= 0) { a.t = rand(0.5, 1); a.dir = rand(0, Math.PI * 2); }
        a.t -= dt;
        this.accel(e, Math.sin(a.dir) * C.STAMPEDE_SPEED * slowK, Math.cos(a.dir) * C.STAMPEDE_SPEED * slowK, dt);
      }
      return;
    } else if (a.state === 'stampede') this.aiPick(e);

    if (this.phase === 'play' && a.state !== 'flee' && a.state !== 'salute' && !a.bold) {
      let near = null, nd = 1e9;
      for (const c of this.chefs.values()) { const d = (c.x - e.x) ** 2 + (c.z - e.z) ** 2; if (d < nd) { nd = d; near = c; } }
      const fleeR = a.state === 'sleep' ? 1.8 : 3.2;
      if (near && nd < fleeR * fleeR) {
        a.state = 'flee'; a.t = rand(0.8, 1.8); e.anim = 0;
        a.dir = Math.atan2(e.x - near.x, e.z - near.z) + rand(-0.6, 0.6);
        a.speed = rand(3.8, C.PIG_SPEED);
      }
    }
    a.t -= dt;
    switch (a.state) {
      case 'flee':
        this.accel(e, Math.sin(a.dir) * a.speed * slowK, Math.cos(a.dir) * a.speed * slowK, dt);
        if (a.t <= 0) this.aiPick(e);
        break;
      case 'walk': {
        const dx = a.tx - e.x, dz = a.tz - e.z, d = Math.hypot(dx, dz);
        if (d < 0.7 || a.t <= 0) {
          if (a.toBread >= 0 && d < 0.7 && this.phase === 'play' && e.id !== this.realPigId) {
            // AI 假猪也能真的把面包吃掉（不计入真猪胜负进度）
            this.eatBreadAt(e, a.toBread, false);
            a.state = 'eat'; a.t = rand(1.6, 2.8); a.toBread = -1; this.accel(e, 0, 0, dt);
          } else this.aiPick(e);
          break;
        }
        this.accel(e, dx / d * a.speed * slowK, dz / d * a.speed * slowK, dt);
        a.stuckT += dt;
        if (a.stuckT > 1.2) {
          if (Math.hypot(e.x - a.lx, e.z - a.lz) < 0.4) this.aiPick(e);
          a.stuckT = 0; a.lx = e.x; a.lz = e.z;
        }
        break;
      }
      default:
        this.accel(e, 0, 0, dt);
        if (a.t <= 0) this.aiPick(e);
    }
  }

  integrate(e, dt) {
    e.vy -= C.GRAVITY * dt; e.y += e.vy * dt;
    if (e.y <= 0) { e.y = 0; if (e.vy < 0) e.vy = 0; e.onGround = true; } else e.onGround = false;
    e.x += e.vx * dt; e.z += e.vz * dt;
    this.collide(e);
    if (Math.hypot(e.vx, e.vz) > 0.4 && !(e.stun > 0) && !e.thrown) e.ry = Math.atan2(e.vx, e.vz);
  }

  collide(e) {
    const r = e.kind === 'pig' ? C.PIG_R : C.CHEF_R;
    for (const b of C.SOLIDS) {
      // 小猪可以直接钻过前排镂空柜台底，观众必须绕路！
      if (b.crawlUnder && e.kind === 'pig' && !e.carriedBy) continue;
      const cx = clamp(e.x, b.x - b.hx, b.x + b.hx), cz = clamp(e.z, b.z - b.hz, b.z + b.hz);
      const dx = e.x - cx, dz = e.z - cz, d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      if (d2 > 1e-8) {
        const d = Math.sqrt(d2), nx = dx / d, nz = dz / d;
        e.x += nx * (r - d); e.z += nz * (r - d);
        const vn = e.vx * nx + e.vz * nz;
        if (vn < 0) { e.vx -= vn * nx; e.vz -= vn * nz; }
      } else {
        const ox1 = b.x + b.hx - e.x, ox2 = e.x - (b.x - b.hx), oz1 = b.z + b.hz - e.z, oz2 = e.z - (b.z - b.hz);
        const m = Math.min(ox1, ox2, oz1, oz2);
        if (m === ox1) e.x = b.x + b.hx + r; else if (m === ox2) e.x = b.x - b.hx - r;
        else if (m === oz1) e.z = b.z + b.hz + r; else e.z = b.z - b.hz - r;
      }
    }
  }

  separate() {
    const list = [];
    for (const e of this.chefs.values()) list.push(e);
    for (const e of this.pigs.values()) if (!e.carriedBy && !e.inOven) list.push(e);
    for (let i = 0; i < list.length; i++) {
      const a = list[i], ra = a.kind === 'pig' ? C.PIG_R : C.CHEF_R;
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j], rb = b.kind === 'pig' ? C.PIG_R : C.CHEF_R;
        if (Math.abs(a.y - b.y) > 1.2) continue;
        const dx = b.x - a.x, dz = b.z - a.z, d2 = dx * dx + dz * dz, m = ra + rb;
        if (d2 >= m * m || d2 < 1e-6) continue;
        const d = Math.sqrt(d2), push = (m - d) / 2, nx = dx / d, nz = dz / d;
        a.x -= nx * push; a.z -= nz * push; b.x += nx * push; b.z += nz * push;
      }
    }
    for (const e of list) this.collide(e);
  }

  aiRealPigThink(e, dt) {
    const a = e.ai, now = this.time;
    if (e.carriedBy || e.inOven) {
      a.mashT -= dt;
      if (a.mashT <= 0) {
        a.mashT = rand(0.18, 0.28);
        if (e.carriedBy) { e.struggle += C.STRUGGLE_PER_MASH; if (e.struggle >= 100) this.escape(e); }
        else if (e.inOven && this.oven) this.oven.mash++;
      }
      return;
    }
    if (e.thrown) return;
    if (e.dash) { this.runDash(e, dt); return; }
    if (e.stun > 0 || e.animLock > now) { this.accel(e, 0, 0, dt); return; }
    let near = null, nd = 1e9;
    for (const c of this.chefs.values()) { const d = (c.x - e.x) ** 2 + (c.z - e.z) ** 2; if (d < nd) { nd = d; near = c; } }
    if (this.phase === 'play' && near && nd < 3.6 * 3.6) {
      const ang = Math.atan2(e.x - near.x, e.z - near.z) + rand(-0.4, 0.4);
      if (nd < 2.2 * 2.2 && !(e.cd.fart > now)) {
        e.dash = { t: 0.65, vx: Math.sin(ang) * 11.5, vz: Math.cos(ang) * 11.5, type: 'fart', hit: new Set() };
        e.smoke = now + 3; e.cd.fart = now + C.CD.fart; e.anim = 0;
        return;
      }
      a.state = 'flee'; a.t = rand(0.8, 1.5); a.dir = ang; a.speed = C.PIG_SPEED; e.anim = 0;
    }
    if (this.phase === 'play' && a.state !== 'flee' && (!near || nd > 4.5 * 4.5)) {
      for (const id of this.activeBread()) {
        const b = C.MAP.bread[id];
        if ((b[0] - e.x) ** 2 + (b[1] - e.z) ** 2 < 1.6 * 1.6) {
          this.eatBreadAt(e, id, true);
          return;
        }
      }
    }
    this.aiThink(e, dt);
  }

  aiChefThink(e, dt, frozen) {
    const a = e.ai, now = this.time;
    if (e.dash) { this.runDash(e, dt); return; }
    if (frozen || e.stun > 0) { this.accel(e, 0, 0, dt); return; }
    const steer = (tx, tz, speed) => {
      const dx = tx - e.x, dz = tz - e.z, d = Math.hypot(dx, dz);
      if (d < 0.25) { this.accel(e, 0, 0, dt); return d; }
      a.stuckT += dt;
      if (a.stuckT > 0.8) {
        if (Math.hypot(e.x - a.lx, e.z - a.lz) < 0.3) { a.wx = rand(-1, 1); a.wz = rand(-1, 1); a.t = 0.6; }
        else { a.wx = 0; a.wz = 0; }
        a.stuckT = 0; a.lx = e.x; a.lz = e.z;
      }
      if (a.wx || a.wz) {
        a.t -= dt; if (a.t <= 0) { a.wx = 0; a.wz = 0; }
        const l = Math.hypot(a.wx, a.wz) || 1;
        this.accel(e, a.wx / l * speed, a.wz / l * speed, dt);
      } else this.accel(e, dx / d * speed, dz / d * speed, dt);
      return d;
    };
    const oz = C.MAP.ovenZone;
    if (e.carrying) {
      const pg = this.pigs.get(e.carrying);
      if (!pg) { e.carrying = null; return; }
      const d = steer(oz.x, oz.z, C.CARRY_SPEED);
      if (!this.oven && d < oz.r + 0.2) this.putInOven(e, pg);
      return;
    }
    if (this.oven) { steer(oz.x + rand(-0.6, 0.6), oz.z + rand(-0.6, 0.6), C.CHEF_SPEED); return; }
    let tgt = a.targetId ? this.pigs.get(a.targetId) : null;
    if (!tgt || tgt.carriedBy || tgt.inOven || a.t <= 0) {
      const cands = [...this.pigs.values()].filter((pg) => !pg.carriedBy && !pg.inOven && !(pg.grabImmune > now));
      if (!cands.length) { this.accel(e, 0, 0, dt); return; }
      const hot = cands.filter((pg) => pg.mark > now || pg.smoke > now);
      tgt = (hot.length && Math.random() < 0.7) ? hot[Math.floor(Math.random() * hot.length)] : cands[Math.floor(Math.random() * cands.length)];
      a.targetId = tgt.id; a.t = rand(3, 6);
    }
    a.t -= dt;
    const d = steer(tgt.x, tgt.z, C.CHEF_SPEED * 0.92);
    if (d < C.GRAB_RANGE - 0.15) {
      e.ry = Math.atan2(tgt.x - e.x, tgt.z - e.z);
      this.attemptGrab(e, tgt);
      a.targetId = null;
    } else if (d < 3.4 && d > 1.8 && !(e.cd.dive > now) && Math.random() < 0.03) {
      const dx = tgt.x - e.x, dz = tgt.z - e.z, l = Math.hypot(dx, dz) || 1;
      e.dash = { t: 0.35, vx: dx / l * 12, vz: dz / l * 12, type: 'dive', hit: false };
      e.vy = 3; e.ry = Math.atan2(dx, dz); e.cd.dive = now + C.CD.dive;
    }
  }

  step(dt) {
    const now = this.time, frozen = this.phase === 'hide';
    for (const e of this.chefs.values()) {
      e.stun = Math.max(0, e.stun - dt);
      if (e.isBot) this.aiChefThink(e, dt, frozen); else this.controlChef(e, this.players.get(e.pid), dt, frozen);
    }
    for (const e of this.pigs.values()) {
      e.stun = Math.max(0, e.stun - dt);
      if (e.isRealBot) this.aiRealPigThink(e, dt);
      else if (e.ai) this.aiThink(e, dt);
      else this.controlRealPig(e, this.players.get(e.pid), dt);
    }
    for (const e of this.chefs.values()) this.integrate(e, dt);
    for (const e of this.pigs.values()) if (!e.carriedBy && !e.inOven) this.integrate(e, dt);
    this.separate();

    for (const e of this.chefs.values()) {
      if (!e.carrying) continue;
      const pg = this.pigs.get(e.carrying);
      if (!pg) { e.carrying = null; continue; }
      pg.x = e.x; pg.z = e.z; pg.y = e.y + 1.5; pg.ry = e.ry; pg.vx = pg.vy = pg.vz = 0;
      pg.struggle = Math.max(0, pg.struggle - C.STRUGGLE_DECAY * dt);
    }

    // 飞扑 / 外卖箱冲刺命中（不仅抓猪，还会把挡路的队友铲翻！）
    for (const e of this.chefs.values()) {
      if (!e.dash || (e.dash.type !== 'dive' && e.dash.type !== 'rider') || e.dash.hit) continue;
      let hit = false;
      for (const pg of this.pigs.values()) {
        if (pg.carriedBy || pg.inOven) continue;
        if (Math.hypot(pg.x - e.x, pg.z - e.z) < 1.15 && Math.abs(pg.y - e.y) < 1.5) {
          const dtype = e.dash.type;
          e.dash.hit = true; e.dash = null; hit = true;
          if (dtype === 'rider') {
            pg.trapped = now + 3; pg.vx = pg.vz = 0; pg.dash = null;
            this.broadcast({ t: 'fx', k: 'box', x: pg.x, z: pg.z });
          } else this.attemptGrab(e, pg);
          break;
        }
      }
      if (hit) continue;
      // 误伤队友：把队友铲飞，如果队友扛着猪还会把猪撞掉！
      for (const c of this.chefs.values()) {
        if (c.id === e.id || c.bonkCd > now) continue;
        const dx = c.x - e.x, dz = c.z - e.z, d = Math.hypot(dx, dz);
        if (d < 0.98 && Math.abs(c.y - e.y) < 1.2) {
          const nx = d > 0.01 ? dx / d : Math.sin(e.ry), nz = d > 0.01 ? dz / d : Math.cos(e.ry);
          c.vx = nx * 9; c.vz = nz * 9; c.vy = 4.2; c.stun = 1.0; c.bonkCd = now + 1.6; c.dash = null;
          e.dash.hit = true; e.dash = null;
          if (c.carrying) { const pg = this.pigs.get(c.carrying); if (pg) this.escape(pg); }
          const cp = this.players.get(c.pid);
          if (cp) cp.stats.bonked++; else if (c.bot) c.bot.stats.bonked++;
          this.broadcast({ t: 'fx', k: 'teambonk', x: c.x, z: c.z });
          break;
        }
      }
    }

    // 猪群暴走撞飞观众（打断扛猪和顶门！）
    if (now < this.stampedeUntil) {
      for (const pg of this.pigs.values()) {
        if (pg.carriedBy || pg.inOven || pg.id === this.realPigId) continue;
        for (const c of this.chefs.values()) {
          if (c.bonkCd > now) continue;
          const dx = c.x - pg.x, dz = c.z - pg.z, d = Math.hypot(dx, dz);
          if (d < 1.15 && Math.abs(c.y - pg.y) < 1.2) {
            const nx = d > 0.01 ? dx / d : Math.sin(pg.ry), nz = d > 0.01 ? dz / d : Math.cos(pg.ry);
            c.vx = nx * 9.5; c.vz = nz * 9.5; c.vy = 4.5; c.stun = 1.1; c.bonkCd = now + 2.2; c.dash = null;
            if (c.carrying) {
              const carried = this.pigs.get(c.carrying);
              if (carried) this.escape(carried);
            }
            const cp = this.players.get(c.pid);
            if (cp) cp.stats.bonked++; else if (c.bot) c.bot.stats.bonked++;
            this.broadcast({ t: 'fx', k: 'bonk', x: c.x, z: c.z });
          }
        }
      }
    }

    // 面包定时重新烤出来
    let respawned = false;
    for (let i = 0; i < this.breadRespawn.length; i++) {
      if (this.breadRespawn[i] > 0 && this.breadRespawn[i] <= now) { this.breadRespawn[i] = 0; respawned = true; }
    }
    if (respawned) this.broadcastBread();
    this.baits = this.baits.filter((b) => b.until > now);

    // 慌张火屁冲撞命中
    const real = this.pigs.get(this.realPigId);
    if (real && real.dash && real.dash.type === 'fart' && real.dash.hit) {
      for (const c of this.chefs.values()) {
        if (real.dash.hit.has(c.id)) continue;
        const dx = c.x - real.x, dz = c.z - real.z, d = Math.hypot(dx, dz);
        if (d < 1.25 && Math.abs(c.y - real.y) < 1.2) {
          real.dash.hit.add(c.id);
          const nx = d > 0.01 ? dx / d : Math.sin(real.ry), nz = d > 0.01 ? dz / d : Math.cos(real.ry);
          c.vx = nx * 10; c.vz = nz * 10; c.vy = 5; c.stun = 1.2; c.dash = null;
          const cp = this.players.get(c.pid);
          if (cp) cp.stats.bonked++; else if (c.bot) c.bot.stats.bonked++;
          this.broadcast({ t: 'fx', k: 'bonk', x: c.x, z: c.z });
        }
      }
    }

    // 被扔出去落地
    if (real && real.thrown && real.onGround && now - real.thrownAt > 0.15) {
      real.thrown = 0; real.stun = 0.4; real.vx *= 0.3; real.vz *= 0.3;
    }

    if (this.phase === 'play') {
      this.stepRoombas(dt);
      this.stepOils();
      if (now >= this.nextEventAt) this.triggerRandomEvent();
    }

    if (this.oven) this.updateOven(dt);
  }

  triggerRandomEvent() {
    const now = this.time;
    this.nextEventAt = now + rand(48, 65);
    const r = Math.random();
    if (r < 0.48) {
      // 突发事件1：烘焙店停电 15 秒！
      this.blackoutUntil = now + 15;
      this.broadcast({ t: 'fx', k: 'blackout' });
    } else if (r < 0.78) {
      // 突发事件2：油桶大促销！瞬间多刷 4 个油桶
      const spots = [...C.MAP.oilSpots].sort(() => Math.random() - 0.5);
      let added = 0;
      for (const [x, z] of spots) {
        if (added >= 4) break;
        if (this.barrels.some((b) => Math.hypot(b.x - x, b.z - z) < 2)) continue;
        this.barrels.push({ id: rid(), x, z }); added++;
      }
      this.broadcast({ t: 'fx', k: 'oilrush' });
    } else {
      // 突发事件3：新鲜面包出炉！补满全场面包
      this.breadRespawn.fill(0);
      this.broadcastBread();
      this.broadcast({ t: 'fx', k: 'breadrush' });
    }
  }

  stepRoombas(dt) {
    const now = this.time, R = 0.62;
    for (const rm of this.roombas) {
      rm.x += rm.vx * dt; rm.z += rm.vz * dt;
      for (const b of C.SOLIDS) {
        const cx = clamp(rm.x, b.x - b.hx, b.x + b.hx), cz = clamp(rm.z, b.z - b.hz, b.z + b.hz);
        const dx = rm.x - cx, dz = rm.z - cz, d2 = dx * dx + dz * dz;
        if (d2 >= R * R) continue;
        if (d2 > 1e-8) {
          const d = Math.sqrt(d2), nx = dx / d, nz = dz / d;
          rm.x += nx * (R - d); rm.z += nz * (R - d);
          const vn = rm.vx * nx + rm.vz * nz;
          if (vn < 0) { rm.vx -= 2 * vn * nx; rm.vz -= 2 * vn * nz; }
        }
      }
      rm.ry = Math.atan2(rm.vx, rm.vz);
      const bump = (e) => {
        if (e.carriedBy || e.inOven || e.bonkCd > now || e.y > 0.7) return;
        const dx = e.x - rm.x, dz = e.z - rm.z, d = Math.hypot(dx, dz);
        if (d < R + (e.kind === 'pig' ? C.PIG_R : C.CHEF_R)) {
          const nx = d > 0.01 ? dx / d : Math.sin(rm.ry), nz = d > 0.01 ? dz / d : Math.cos(rm.ry);
          e.vx = nx * 8.5; e.vz = nz * 8.5; e.vy = 4.2; e.stun = 0.7; e.bonkCd = now + 1.8; e.dash = null;
          if (e.carrying) {
            const pg = this.pigs.get(e.carrying);
            if (pg) { pg.struggle += 22; if (pg.struggle >= 100) this.escape(pg); }
          }
          this.broadcast({ t: 'fx', k: 'roomba', x: e.x, z: e.z });
        }
      };
      for (const c of this.chefs.values()) bump(c);
      for (const pg of this.pigs.values()) bump(pg);
    }
  }

  stepOils() {
    const now = this.time;
    // 清理过期油污
    this.oils = this.oils.filter((o) => o.expiresAt > now || o.fireUntil > now);
    // 重刷被打翻的油桶
    for (let i = this.barrelRespawnAt.length - 1; i >= 0; i--) {
      if (this.barrelRespawnAt[i] <= now) {
        this.barrelRespawnAt.splice(i, 1);
        const cands = C.MAP.oilSpots.filter(([x, z]) => !this.barrels.some((b) => Math.hypot(b.x - x, b.z - z) < 2));
        const pick = cands.length ? cands[Math.floor(Math.random() * cands.length)] : [rand(-12, 12), rand(-8, 6)];
        this.barrels.push({ id: rid(), x: pick[0], z: pick[1] });
      }
    }
    // 撞翻食用油桶 → 当场泼出一滩新油污！
    const tipCheck = (e) => {
      if (e.carriedBy || e.inOven || e.y > 0.8) return;
      for (let i = this.barrels.length - 1; i >= 0; i--) {
        const b = this.barrels[i];
        if ((e.x - b.x) ** 2 + (e.z - b.z) ** 2 < 0.88 * 0.88) {
          this.barrels.splice(i, 1);
          this.barrelRespawnAt.push(now + 16);
          const oil = { id: rid(), x: b.x, z: b.z, r: 1.65, fireUntil: 0, expiresAt: now + 28 };
          if (e.kind === 'pig' && (e.smoke > now || e.onFire > now || (e.dash && e.dash.type === 'fart'))) {
            oil.fireUntil = now + 14;
            this.broadcast({ t: 'fx', k: 'ignite', x: b.x, z: b.z });
          } else {
            this.broadcast({ t: 'fx', k: 'barrel', x: b.x, z: b.z });
          }
          this.oils.push(oil);
        }
      }
    };
    for (const c of this.chefs.values()) tipCheck(c);
    for (const pg of this.pigs.values()) tipCheck(pg);

    // 扫地机器人经过未点燃的油污时慢慢吸干
    for (const rm of this.roombas) {
      for (const o of this.oils) {
        if (!(o.fireUntil > now) && (rm.x - o.x) ** 2 + (rm.z - o.z) ** 2 < o.r * o.r) {
          o.expiresAt = Math.min(o.expiresAt, now + 1.2);
        }
      }
    }

    // 冒烟/火屁/着火的猪经过油污会点燃它！
    for (const pg of this.pigs.values()) {
      if (pg.carriedBy || pg.inOven) continue;
      const fiery = pg.smoke > now || pg.onFire > now || (pg.dash && pg.dash.type === 'fart');
      if (!fiery) continue;
      for (const o of this.oils) {
        if ((pg.x - o.x) ** 2 + (pg.z - o.z) ** 2 < (o.r + 0.55) ** 2) {
          if (!(o.fireUntil > now)) this.broadcast({ t: 'fx', k: 'ignite', x: o.x, z: o.z });
          o.fireUntil = now + 14;
        }
      }
    }

    const check = (e) => {
      if (e.carriedBy || e.inOven || e.y > 0.25) return;
      for (const o of this.oils) {
        if ((e.x - o.x) ** 2 + (e.z - o.z) ** 2 >= o.r * o.r) continue;
        // 燃烧中的油污
        if (o.fireUntil > now) {
          if (e.kind === 'chef' && !(e.bonkCd > now)) {
            const dx = e.x - o.x, dz = e.z - o.z, d = Math.hypot(dx, dz) || 1;
            e.vx = dx / d * 8.5; e.vz = dz / d * 8.5; e.vy = 4.6; e.stun = 0.75; e.bonkCd = now + 1.5; e.dash = null;
            this.broadcast({ t: 'fx', k: 'burn', x: e.x, z: e.z });
          } else if (e.kind === 'pig' && !(e.fireCd > now)) {
            // 着火小猪「风火轮」：弹起 + 屁股着火 2.5s + 移速暴涨且打滑失控！
            e.onFire = now + 2.5; e.fireCd = now + 3.2; e.slip = now + 2.5;
            e.smoke = Math.max(e.smoke, now + 3.2); e.vy = 4.2; e.anim = 0;
            const ang = Math.hypot(e.vx, e.vz) > 0.5 ? Math.atan2(e.vx, e.vz) : rand(0, Math.PI * 2);
            e.vx = Math.sin(ang) * 7.8; e.vz = Math.cos(ang) * 7.8;
            this.broadcast({ t: 'fx', k: 'hotpig', x: e.x, z: e.z });
          }
          break;
        }
        // 未点燃的油污：踩上去打滑
        if (e.slipCd > now) break;
        const spd = Math.hypot(e.vx, e.vz);
        if (spd < 1.8) break;
        e.slip = now + 0.85; e.slipCd = now + 2.2;
        const nx = e.vx / spd, nz = e.vz / spd;
        e.vx = nx * Math.max(spd * 1.45, 7.2); e.vz = nz * Math.max(spd * 1.45, 7.2);
        this.broadcast({ t: 'fx', k: 'slip', x: e.x, z: e.z });
        break;
      }
    };
    for (const c of this.chefs.values()) check(c);
    for (const pg of this.pigs.values()) check(pg);
  }

  updateOven(dt) {
    const o = this.oven, z = C.MAP.ovenZone;
    let h = 0;
    for (const c of this.chefs.values()) if (!(c.stun > 0) && !c.carrying && Math.hypot(c.x - z.x, c.z - z.z) < z.r) h++;
    o.holders = h;
    // 按观众人数动态缩放顶门压力（1-2人能顶住，6+人时猪群救场也能撞开）
    const nChefs = Math.max(1, this.chefs.size);
    const holdPerChef = nChefs <= 2 ? 15 : C.DOOR_HOLD_RATE;
    const effHolders = Math.min(h, 3);
    o.door += o.mash * C.DOOR_PER_MASH; o.mash = 0;
    o.door += (effHolders === 0 ? C.DOOR_FREE_RATE : -holdPerChef * effHolders) * dt;
    o.door = clamp(o.door, 0, 100);
    o.progress += dt;
    if (o.door >= 100) this.burstOven();
    else if (o.progress >= C.ROAST_TIME) this.endRound('chefs', '猪猪被烤成了香喷喷的烤乳猪！');
  }

  sendSnapshot() {
    const now = this.time;
    const pigs = [];
    for (const p of this.pigs.values()) {
      const st = p.carriedBy ? 1 : p.inOven ? 2 : p.thrown ? 4 : p.trapped > now ? 5 : p.wet > now ? 6 : p.stun > 0 ? 3 : 0;
      pigs.push([p.id, r2(p.x), r2(p.y), r2(p.z), r2(p.ry), p.anim, p.smoke > now ? 1 : 0, p.mark > now ? 1 : 0, st]);
    }
    const chefs = [];
    for (const c of this.chefs.values()) {
      const st = c.dash && c.dash.type === 'dive' ? 2 : c.stun > 0 ? 1 : c.carrying ? 3 : 0;
      chefs.push([c.id, r2(c.x), r2(c.y), r2(c.z), r2(c.ry), st]);
    }
    const real = this.pigs.get(this.realPigId);
    this.broadcast({
      t: 's', ph: this.phase, tl: Math.ceil(this.timeLeft), ht: Math.ceil(this.phaseT),
      pigs, chefs,
      ov: this.oven ? [r2(this.oven.progress / C.ROAST_TIME), r2(this.oven.door / 100), this.oven.holders] : null,
      sg: real && real.carriedBy ? r2(real.struggle / 100) : -1,
      st: now < this.stampedeUntil ? 1 : 0,
      rm: this.roombas.map((r) => [r2(r.x), r2(r.z), r2(r.ry)]),
      oils: this.oils.map((o) => [o.id, r2(o.x), r2(o.z), r2(o.r), o.fireUntil > now ? 1 : 0]),
      brl: this.barrels.map((b) => [b.id, r2(b.x), r2(b.z)]),
      bo: now < this.blackoutUntil ? 1 : 0,
    });
    const pp = this.pigPlayer;
    if (pp && real) {
      const cd = (k) => Math.max(0, Math.round(((real.cd[k] || 0) - now) * 10) / 10);
      this.send(pp, { t: 'me', cd: { fart: cd('fart'), stampede: cd('stampede') } });
    }
    for (const p of this.players.values()) {
      if (p.role !== 'chef') continue;
      const ce = this.chefs.get(p.id); if (!ce) continue;
      const cd = (k) => Math.max(0, Math.round(((ce.cd[k] || 0) - now) * 10) / 10);
      this.send(p, { t: 'me', cd: { dive: cd('dive'), skill: cd('skill') } });
    }
  }
}

// ---------- 连接 ----------
const wss = new WebSocketServer({ server });
wss.on('connection', (ws) => {
  let room = null, player = null;
  ws.on('message', (raw) => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m !== 'object') return;
    if (m.t === 'create' && !room) {
      const code = makeCode(); room = new Room(code); rooms.set(code, room);
      player = room.addPlayer(ws, cleanName(m.name), true);
      return;
    }
    if (m.t === 'join' && !room) {
      const r = rooms.get(String(m.code || '').toUpperCase().trim());
      if (!r) { ws.send(JSON.stringify({ t: 'error', msg: '找不到这个房间码' })); return; }
      if (r.players.size >= C.MAX_PLAYERS) { ws.send(JSON.stringify({ t: 'error', msg: '房间已满' })); return; }
      room = r; player = r.addPlayer(ws, cleanName(m.name), false);
      return;
    }
    if (room && player && rooms.has(room.code)) room.onMessage(player, m);
  });
  ws.on('close', () => { if (room && player && rooms.has(room.code)) room.removePlayer(player); });
});

server.listen(PORT, () => {
  console.log(`\n🐷 烤乳猪之夜 服务器已启动`);
  console.log(`   本机:   http://localhost:${PORT}`);
  for (const list of Object.values(os.networkInterfaces())) {
    for (const i of list || []) if (i.family === 'IPv4' && !i.internal) console.log(`   局域网: http://${i.address}:${PORT}`);
  }
});
