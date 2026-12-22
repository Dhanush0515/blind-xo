'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const { once } = require('node:events');
const C = require('../public/connect-engine');
const { createConnectRooms } = require('../connect-rooms');
const { server } = require('../server');

function play(moves) {
  const game = C.create(0, 1, 0);
  for (const column of moves) assert.equal(C.drop(game, game.turn, Number(column), 0), null);
  return game;
}
test('Connect Four board dimensions, gravity, turn alternation and invalid moves', () => {
  const game = C.create();
  assert.equal(C.rows * C.columns, 42);
  assert.deepEqual(game.board, Array(42).fill(0));
  assert.ok(C.drop(game, 2, 0));
  assert.ok(C.drop(game, 1, '0'));
  assert.ok(C.drop(game, 1, 7));
  assert.equal(game.revision, 0);
  for (let i = 0; i < 6; i++) assert.equal(C.drop(game, game.turn, 0), null);
  assert.equal(game.board[35], 1);
  assert.equal(game.board[28], 2);
  assert.equal(game.turn, 1);
  assert.equal(C.drop(game, 1, 0), 'Column is full.');
  assert.ok(!C.legal(game.board).includes(0));
  assert.equal(game.revision, 6);
});
test('Connect Four wins horizontally, vertically and diagonally in both directions', () => {
  assert.deepEqual(play('0011223').lines, [{ direction: 'Horizontal', cells: [35, 36, 37, 38] }]);
  assert.deepEqual(play('0101010').lines, [{ direction: 'Vertical', cells: [14, 21, 28, 35] }]);
  const diagonal = '0112422343533';
  assert.equal(play(diagonal).lines[0].direction, 'Diagonal ↙');
  assert.equal(play([...diagonal].map(column => 6 - Number(column))).lines[0].direction, 'Diagonal ↘');
  const board = Array(42).fill(0);
  for (const square of [35, 36, 37, 38, 39, 30, 23, 16]) board[square] = 1;
  assert.deepEqual(C.winningLines(board, 37), [
    { direction: 'Horizontal', cells: [35, 36, 37, 38, 39] },
    { direction: 'Vertical', cells: [16, 23, 30, 37] },
  ]);
});
test('full-board draw, winning final drop and completed-state immutability', () => {
  const draw = play('363663534441055063350266544115242000222111');
  assert.equal(draw.reason, 'draw');
  assert.equal(draw.winner, null);
  const lastWin = play('341351530541450416554204116066332020223662');
  assert.equal(lastWin.reason, 'four');
  assert.ok(lastWin.winner);
  const result = C.view(lastWin);
  assert.ok(C.drop(lastWin, lastWin.turn, 0));
  assert.ok(C.resign(lastWin, lastWin.turn));
  assert.deepEqual(C.view(lastWin), result);
  result.board[0] = 99;
  assert.notEqual(lastWin.board[0], 99);
});
test('deadline wins a simultaneous move, resignation and alternate-start rematch reset', () => {
  const game = C.create(15, 1, 100);
  assert.ok(C.drop(game, 1, 0, 15100));
  assert.equal(game.reason, 'timeout');
  assert.equal(game.winner, 2);
  assert.equal(game.last, null);
  assert.equal(C.tick(game, 20000), false);
  const next = C.reset(game, 22000);
  assert.equal(next.round, 2);
  assert.equal(next.turn, 2);
  assert.equal(next.deadline, 37000);
  assert.deepEqual(next.board, Array(42).fill(0));
  assert.equal(next.revision, 0);
  assert.equal(C.resign(next, 2, 22001), null);
  assert.equal(next.winner, 1);
});
test('AI takes and blocks immediate wins, ignores full columns and searches beyond Medium', () => {
  for (const difficulty of ['medium', 'hard']) {
    assert.equal(C.choose(play('010101').board, 1, difficulty), 0);
    assert.equal(C.choose(play('161626').board, 1, difficulty), 6);
  }
  const full = play('000000');
  for (const level of ['easy', 'medium', 'hard']) {
    const selected = C.choose(full.board, full.turn, level, () => 0);
    assert.ok(selected > 0);
  }
  const position = play('303042');
  assert.equal(C.choose(position.board, position.turn, 'medium', () => 0), 3);
  assert.equal(C.choose(position.board, position.turn, 'hard'), 4);
  assert.equal(C.choose(Array(42).fill(1), 1, 'hard'), undefined);
});
test('18 complete AI matches across every difficulty pairing finish with legal moves', { timeout: 10000 }, () => {
  let seed = 17291;
  const random = () => ((seed = Math.imul(seed, 1664525) + 1013904223 | 0) >>> 0) / 2 ** 32;
  const levels = ['easy', 'medium', 'hard'];
  for (const red of levels) for (const yellow of levels) for (const starter of [1, 2]) {
    const game = C.create(0, starter);
    for (let turn = 0; turn < 42 && game.phase === 'playing'; turn++) {
      const column = C.choose(game.board, game.turn, game.turn === 1 ? red : yellow, random);
      assert.ok(C.legal(game.board).includes(column));
      assert.equal(C.drop(game, game.turn, column), null);
    }
    assert.equal(game.phase, 'complete');
  }
});

async function listen(instance, context) {
  instance.listen(0, '127.0.0.1');
  await once(instance, 'listening');
  context.after(() => new Promise(resolve => instance.close(resolve)));
  return 'http://127.0.0.1:' + instance.address().port;
}
async function post(base, route, body) {
  const response = await fetch(base + route, { method: 'POST', body: JSON.stringify(body) });
  return { status: response.status, ...await response.json() };
}
test('Connect Four authoritative room flow, private credentials, timeout race, rematch and cleanup', async context => {
  let now = 1000;
  const api = createConnectRooms({ now: () => now });
  const instance = createServer((req, res) => api.handle(req, res, req.url.slice(1), (res, status, data) => {
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(data));
  }));
  const base = await listen(instance, context);
  const call = (action, body) => post(base, '/' + action, body);
  assert.equal((await call('create', { name: 'x'.repeat(4100) })).status, 413);
  assert.equal((await call('create', [])).status, 400);
  assert.equal((await call('join', { name: 'Guest', code: '0' })).status, 400);
  const host = await call('create', { name: 'Host', seconds: 15, randomStart: false });
  assert.equal(host.status, 200);
  assert.equal(host.game, null);
  assert.equal(host.you, 1);
  assert.match(host.token, /^[a-f0-9]{48}$/);
  const guest = await call('join', { name: 'Guest', code: host.code });
  assert.equal(guest.you, 2);
  assert.equal(guest.game.deadline, 16000);
  assert.ok(!JSON.stringify(guest).includes(host.token));
  const red = { code: host.code, token: host.token, round: 1, revision: 0 };
  const yellow = { ...red, token: guest.token };
  assert.equal((await call('join', { name: 'Extra', code: red.code })).status, 409);
  assert.equal((await call('drop', { ...red, token: 'wrong', column: 3 })).status, 403);
  assert.match((await call('drop', { ...yellow, column: 3 })).error, /turn/);
  assert.equal((await call('drop', { ...red, column: -1 })).status, 409);
  const move = await call('drop', { ...red, column: 3 });
  assert.equal(move.game.board[38], 1);
  assert.equal(move.token, undefined);
  assert.equal((await call('drop', { ...red, column: 3 })).status, 409);
  const restored = await call('state', yellow);
  assert.equal(restored.you, 2);
  assert.deepEqual(restored.game, move.game);
  now = move.game.deadline;
  const late = await call('drop', { ...yellow, revision: 1, column: 3 });
  assert.equal(late.status, 409);
  assert.equal(late.game.reason, 'timeout');
  assert.equal(late.game.winner, 1);
  assert.deepEqual(late.game.board, move.game.board);
  assert.equal(late.connected[0], false);
  assert.equal((await call('state', red)).connected[0], true);
  assert.deepEqual((await call('rematch', red)).rematch, [true, false]);
  assert.deepEqual((await call('rematch', red)).rematch, [true, false]);
  const rematch = await call('rematch', yellow);
  assert.equal(rematch.game.round, 2);
  assert.equal(rematch.game.turn, 2);
  assert.deepEqual(rematch.game.board, Array(42).fill(0));
  assert.equal((await call('drop', { ...yellow, column: 3 })).status, 409);
  assert.equal((await call('resign', { ...yellow, round: 2 })).game.reason, 'resigned');
  now += 3_600_000;
  api.prune();
  assert.equal((await call('state', yellow)).status, 404);
});
test('Connect Four route and session namespace are separate from the original games', async context => {
  const base = await listen(server, context);
  for (const path of ['/connect-four', '/connect-four/?room=ABCDEF']) {
    const response = await fetch(base + path);
    assert.match(response.headers.get('content-security-policy'), /default-src 'self'/);
    assert.match(await response.text(), /<title>Connect Four/);
  }
  const match = await post(base, '/api/connect-four/create', { name: 'Host', seconds: 30, randomStart: false });
  const xo = await post(base, '/api/create', { seconds: 60 });
  const naval = await post(base, '/api/battleship/create', { name: 'Captain', settings: { turn: 30, deploy: 180 } });
  for (const token of [xo.token, naval.token]) {
    assert.equal((await post(base, '/api/connect-four/state', { code: match.code, token })).status, 403);
  }
  for (const [route, room] of [['/api/state', xo], ['/api/battleship/state', naval]]) {
    assert.equal((await post(base, route, { code: room.code, token: match.token })).status, 403);
  }
});
