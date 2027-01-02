// 烤乳猪之夜 —— 静态文件 + WebSocket 权威游戏服务器
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import * as C from './public/shared.js';
import { Room, cleanName } from './public/engine.js';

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

const rooms = new Map();
function makeCode() {
  const L = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let c;
  do { c = Array.from({ length: 4 }, () => L[Math.floor(Math.random() * L.length)]).join(''); } while (rooms.has(c));
  return c;
}

const wss = new WebSocketServer({ server });
wss.on('connection', (ws) => {
  let room = null, player = null;
  ws.on('message', (raw) => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m !== 'object') return;
    if (m.t === 'create' && !room) {
      const code = makeCode();
      room = new Room(code, (c) => rooms.delete(c));
      rooms.set(code, room);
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
