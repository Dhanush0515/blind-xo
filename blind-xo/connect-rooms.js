'use strict';
const { randomBytes, randomInt } = require('node:crypto');
const { readBody, rateLimit } = require('./room-http');
const C = require('./public/connect-engine');
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const codePattern = /^[A-HJ-NP-Z2-9]{6}$/;
const lifetime = 3_600_000;
const routes = new Set(['create', 'join', 'state', 'drop', 'resign', 'rematch']);

function createConnectRooms({ now = Date.now, random = Math.random } = {}) {
  const rooms = new Map();
  const limits = rateLimit();
  function prune(time = now()) {
    limits.prune(time);
    for (const [code, room] of rooms) {
      if (time - room.seen >= lifetime) rooms.delete(code);
      else if (room.game) C.tick(room.game, time);
    }
  }
  function snapshot(room, you, time) {
    return {
      code: room.code, you, serverTime: time, seconds: room.seconds,
      players: room.players.map(player => player?.name ?? null),
      connected: room.players.map(player => Boolean(player && time - player.seen < 12_000)),
      rematch: [...room.rematch], game: room.game ? C.view(room.game) : null,
    };
  }
  async function handle(req, res, route, json) {
    const send = (status, value) => json(res, status, value);
    const fail = (status, error) => send(status, { error });
    if (!routes.has(route)) return fail(404, 'Unknown Connect Four endpoint.');
    if (req.method !== 'POST') return fail(405, 'Use POST.');
    if (Number(req.headers['content-length']) > 4096) {
      req.resume();
      return fail(413, 'Request too large.');
    }
    let body;
    try { body = await readBody(req); }
    catch (status) { return fail(status, status === 413 ? 'Request too large.' : 'Invalid JSON request.'); }
    const time = now();
    const guest = route === 'create' || route === 'join';
    let identity;
    if (guest) {
      if (limits.check('guest:' + req.socket.remoteAddress, time, 80)) return fail(429, 'Too many room requests.');
      const name = typeof body.name === 'string' ? body.name.trim() : '';
      if (!name || name.length > 24 || /[\p{C}]/u.test(name)) return fail(400, 'Use a guest name of 1–24 characters.');
      identity = { name, token: randomBytes(24).toString('hex'), seen: time };
    }
    if (route === 'create') {
      if (![0, 15, 30, 60].includes(body.seconds) || typeof body.randomStart !== 'boolean') return fail(400, 'Invalid match settings.');
      if (rooms.size >= 500) return fail(503, 'Room limit reached.');
      let code;
      do {
        code = Array.from({ length: 6 }, () => alphabet[randomInt(alphabet.length)]).join('');
      } while (rooms.has(code));
      const room = { code, seconds: body.seconds, starter: body.randomStart && random() >= .5 ? 2 : 1,
        players: [identity, null], game: null, rematch: [false, false], seen: time };
      rooms.set(code, room);
      return send(200, { ...snapshot(room, 1, time), token: identity.token });
    }
    if (typeof body.code !== 'string' || !codePattern.test(body.code)) return fail(400, 'Invalid room code.');
    const room = rooms.get(body.code);
    if (!room || time - room.seen >= lifetime) return fail(404, 'Room not found or expired.');
    if (route === 'join') {
      if (room.players[1]) return fail(409, 'Room is full.');
      room.players[1] = identity;
      room.seen = time;
      room.game = C.create(room.seconds, room.starter, time);
      return send(200, { ...snapshot(room, 2, time), token: identity.token });
    }
    const seat = room.players.findIndex(player => player && typeof body.token === 'string' && body.token === player.token);
    if (seat < 0) return fail(403, 'Invalid player session.');
    if (limits.check('player:' + room.code + ':' + seat, time, 100)) return fail(429, 'Too many requests.');
    room.players[seat].seen = room.seen = time;
    const you = seat + 1;
    const game = room.game;
    if (game) C.tick(game, time);
    if (route === 'state') return send(200, snapshot(room, you, time));

    let error;
    if (!game || body.round !== game.round) error = 'This round is unavailable.';
    else if (route === 'rematch') {
      if (game.phase !== 'complete') error = 'Finish the match first.';
      else {
        room.rematch[seat] = true;
        if (room.rematch.every(Boolean)) {
          room.game = C.reset(game, time);
          room.rematch.fill(false);
        }
      }
    } else if (body.revision !== game.revision) error = 'The match has changed.';
    else if (route === 'drop') error = C.drop(game, you, body.column, time);
    else if (route === 'resign') error = C.resign(game, you, time);
    return send(error ? 409 : 200, { ...snapshot(room, you, time), ...(error ? { error } : {}) });
  }
  return { handle, prune };
}
module.exports = { createConnectRooms };
