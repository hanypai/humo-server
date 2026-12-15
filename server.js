const http = require('http');
const { WebSocketServer } = require('ws');

const MAPS = ['meadow', 'parkour', 'ragdoll'];
const ANIMS = ['Idle', 'Walk', 'Jump', 'Fall', 'Land'];
const LIMIT = 16; // игроков на карту

const server = http.createServer((req, res) => res.end('humo server is alive'));
const wss = new WebSocketServer({ server, maxPayload: 4096 });
let nextId = 1;

const send = (ws, msg) => ws.readyState === 1 && ws.send(JSON.stringify(msg));
const roommates = (me) => [...wss.clients].filter((c) => c !== me && c.map === me.map);
const num = (v) => (Number.isFinite(v) ? v : 0);

wss.on('connection', (ws) => {
  ws.id = nextId++;
  ws.alive = true;
  ws.on('pong', () => (ws.alive = true));
  ws.on('error', () => {});
  ws.on('message', (data) => {
    let m;
    try { m = JSON.parse(data); } catch { return; }
    if (!m) return;
    if (m.t === 'join' && !ws.map && MAPS.includes(m.map)) {
      ws.map = m.map;
      if (roommates(ws).length >= LIMIT) { ws.map = null; return send(ws, { t: 'full' }); }
      ws.nick = String(m.name || 'Humo').slice(0, 16);
      for (const c of roommates(ws)) {
        send(ws, { t: 'join', id: c.id, name: c.nick });
        if (c.last) send(ws, c.last);
        send(c, { t: 'join', id: ws.id, name: ws.nick });
      }
    } else if (m.t === 's' && ws.map && Array.isArray(m.p) && ANIMS.includes(m.a)) {
      ws.last = { t: 's', id: ws.id, p: m.p.slice(0, 3).map(num), r: num(m.r), a: m.a, k: num(m.k) };
      for (const c of roommates(ws)) send(c, ws.last);
    } else if (m.t === 'r' && ws.map && Array.isArray(m.p) && m.p.length === 60) {
      ws.last = { t: 'r', id: ws.id, p: m.p.map(num) };
      for (const c of roommates(ws)) send(c, ws.last);
    } else if (m.t === 'hit' && ws.map) {
      const to = roommates(ws).find((c) => c.id === m.to);
      if (!to) return;
      const v3 = (a) => Array.isArray(a) && a.length === 3 ? a.map((x) => Math.max(-25, Math.min(25, num(x)))) : null;
      const out = { t: 'hit', id: ws.id };
      if (v3(m.g)) out.g = v3(m.g);
      else if (v3(m.f)) { out.f = v3(m.f); out.l = Number.isInteger(m.l) && m.l >= 0 && m.l <= 4 ? m.l : -1; }
      else return;
      send(to, out);
    }
  });
  ws.on('close', () => {
    if (ws.map) for (const c of roommates(ws)) send(c, { t: 'leave', id: ws.id });
  });
});

// выкидываем отвалившихся
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.alive) { ws.terminate(); continue; }
    ws.alive = false;
    ws.ping();
  }
}, 15000);

server.listen(process.env.PORT || 10000, '0.0.0.0');
