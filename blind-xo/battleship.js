'use strict';
const { randomBytes, randomInt } = require('node:crypto');
const Fleet = require('./public/fleet');
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const roomCode = /^[A-HJ-NP-Z2-9]{6}$/;
const lifetime = 60 * 60 * 1000;
const offlineAfter = 12_000;
const routes = new Set(['create', 'join', 'state', 'fleet', 'unready', 'shot', 'resign', 'rematch']);

function readBody(req) {
  return new Promise((resolve, reject) => {
    let bytes = 0;
    const chunks = [];
    req.on('data', chunk => {
      bytes += chunk.length;
      if (bytes <= 4096) chunks.push(chunk);
      else reject(413);
    });
    req.on('end', () => {
      if (bytes > 4096) return;
      try {
        const value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (!value || Array.isArray(value) || typeof value !== 'object') return reject(400);
        resolve(value);
      } catch { reject(400); }
    });
    req.on('error', () => reject(400));
  });
}

function createBattleship({ now = Date.now, random = Math.random } = {}) {
  const rooms = new Map();
  const limits = new Map();
  function limited(key, time, max) {
    const entry = limits.get(key);
    if (!entry || time >= entry.until) {
      if (!entry && limits.size >= 4000) return true;
      limits.set(key, { count: 1, until: time + 10_000 });
      return false;
    }
    return ++entry.count > max;
  }
  function snapshot(room, player, time) {
    return {
      ...Fleet.view(room.game, player), code: room.code, serverTime: time,
      names: room.players.map(entry => entry?.name ?? null),
      connected: room.players.map(entry => Boolean(entry && time - entry.seen < offlineAfter)),
    };
  }
  function identity(name, time) {
    const clean = typeof name === 'string' ? name.trim() : '';
    if (!clean || clean.length > 24 || /[\p{C}]/u.test(clean)) return null;
    return { name: clean, token: randomBytes(24).toString('hex'), seen: time };
  }
  function tick(time = now()) {
    for (const [code, room] of rooms) {
      if (time - room.touched >= lifetime) rooms.delete(code);
      else Fleet.advance(room.game, time, random);
    }
    for (const [key, entry] of limits) if (time >= entry.until) limits.delete(key);
  }
  async function handle(req, res, route, json) {
    const send = (status, data) => json(res, status, data);
    const error = (status, message) => send(status, { error: message });
    if (!routes.has(route)) return error(404, 'Unknown Battleship endpoint.');
    if (req.method !== 'POST') return error(405, 'Use POST.');
    if (Number(req.headers['content-length']) > 4096) {
      req.resume();
      return error(413, 'Request too large.');
    }
    let body;
    try { body = await readBody(req); }
    catch (status) { return error(status, status === 413 ? 'Request too large.' : 'Invalid JSON request.'); }
    const time = now();
    if (route === 'create' || route === 'join') {
      if (limited('guest:' + req.socket.remoteAddress, time, 80)) return error(429, 'Too many room requests.');
      const identityValue = identity(body.name, time);
      if (!identityValue) return error(400, 'Enter a guest name of 1–24 characters.');
      if (route === 'create') {
        const options = Fleet.settings(body.settings);
        if (!options) return error(400, 'Invalid match settings.');
        if (rooms.size >= 500) return error(503, 'Room limit reached.');
        let code;
        do {
          code = Array.from({ length: 6 }, () => alphabet[randomInt(alphabet.length)]).join('');
        } while (rooms.has(code));
        const room = { code, game: Fleet.create(options, time), players: [identityValue, null], touched: time };
        rooms.set(code, room);
        return send(200, { ...snapshot(room, 0, time), token: identityValue.token });
      }
      if (typeof body.code !== 'string' || !roomCode.test(body.code)) return error(400, 'Invalid room code.');
      const room = rooms.get(body.code);
      if (!room || time - room.touched >= lifetime) return error(404, 'Room not found or expired.');
      if (room.players[1]) return error(409, 'Room is full.');
      room.players[1] = identityValue;
      room.touched = time;
      Fleet.deploy(room.game, time);
      return send(200, { ...snapshot(room, 1, time), token: identityValue.token });
    }
    if (typeof body.code !== 'string' || !roomCode.test(body.code)) return error(400, 'Invalid room code.');
    const room = rooms.get(body.code);
    if (!room || time - room.touched >= lifetime) return error(404, 'Room not found or expired.');
    const player = room.players.findIndex(entry => entry && typeof body.token === 'string' && entry.token === body.token);
    if (player === -1) return error(403, 'Invalid player session.');
    if (limited('player:' + room.code + ':' + player, time, 100)) return error(429, 'Too many requests.');
    const game = room.game;
    room.players[player].seen = room.touched = time;
    Fleet.advance(game, time, random);
    let problem;
    if (route !== 'state' && body.round !== game.round) problem = 'This round has ended.';
    else if ((route === 'fleet' || route === 'unready') && body.fleetVersion !== game.fleetVersions[player]) problem = 'Your fleet has changed.';
    else if (route === 'fleet') problem = Fleet.place(game, player, body.fleet, body.ready, time, random);
    else if (route === 'unready') problem = Fleet.unready(game, player, time);
    else if (route === 'shot') problem = Fleet.shoot(game, player, body.cell, body.version, time);
    else if (route === 'resign') problem = Fleet.resign(game, player, time, random);
    else if (route === 'rematch') problem = Fleet.again(game, player, body.round, time);
    const state = snapshot(room, player, time);
    return send(problem ? 409 : 200, problem ? { ...state, error: problem } : state);
  }
  return { handle, tick };
}
module.exports = { createBattleship };
