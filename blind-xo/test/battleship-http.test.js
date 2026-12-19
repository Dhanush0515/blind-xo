'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const { once } = require('node:events');
const { createBattleship } = require('../battleship');
const { server } = require('../server');
const F = require('../public/fleet');

async function listen(server, context) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  context.after(() => new Promise(resolve => server.close(resolve)));
  return 'http://127.0.0.1:' + server.address().port;
}
async function post(base, route, body) {
  const response = await fetch(base + route, { method: 'POST', body: JSON.stringify(body) });
  return { status: response.status, ...await response.json() };
}
test('online room lifecycle, privacy, versioned requests, reconnect, timeouts and cleanup', async context => {
  let time = 1000;
  const api = createBattleship({ now: () => time, random: () => 0 });
  const base = await listen(createServer((req, res) => api.handle(req, res, req.url.slice(1), (res, status, data) => {
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(data));
  })), context);
  const call = (route, fields = {}) => post(base, '/' + route, fields);
  assert.equal((await call('create', { name: 'x'.repeat(25), settings: F.defaults })).status, 400);
  assert.equal((await call('create', { name: 'A', settings: { turn: 1, deploy: 0 } })).status, 400);
  assert.equal((await call('create', { name: 'x'.repeat(4100) })).status, 413);
  assert.equal((await fetch(base + '/create', { method: 'POST', body: '{' })).status, 400);
  const host = await call('create', { name: 'Host', settings: { turn: 15, deploy: 120 } });
  assert.equal(host.phase, 'lobby');
  assert.match(host.token, /^[a-f0-9]{48}$/);
  const code = host.code;
  assert.equal((await call('join', { code: 'O00000', name: 'Guest' })).status, 400);
  const guest = await call('join', { code, name: 'Guest' });
  assert.equal(guest.phase, 'deployment');
  assert.ok(!JSON.stringify(guest).includes(host.token));
  assert.equal((await call('join', { code, name: 'Extra' })).status, 409);
  const x = { code, token: host.token, round: 1 };
  const y = { code, token: guest.token, round: 1 };
  assert.equal((await call('state', { ...y, token: 'wrong' })).status, 403);
  const hiddenFleet = Object.fromEntries(F.ids.map((id, row) => [id, { start: row * 10, direction: 'h' }]));
  assert.equal((await call('fleet', { ...x, fleetVersion: 0, ready: true, fleet: {} })).status, 409);
  assert.equal((await call('fleet', { ...x, fleetVersion: 0, ready: true, fleet: hiddenFleet })).phase, 'waiting');
  const masked = await call('state', y);
  assert.deepEqual(masked.own, {});
  assert.equal(masked.enemy, null);
  assert.equal(masked.token, undefined);
  assert.ok(!JSON.stringify(masked).includes('"carrier"'));
  assert.equal((await call('fleet', { ...x, fleetVersion: 0, ready: false, fleet: {} })).status, 409);
  assert.equal((await call('unready', { ...x, fleetVersion: 1 })).phase, 'deployment');
  assert.equal((await call('fleet', { ...x, fleetVersion: 2, ready: true, fleet: hiddenFleet })).phase, 'waiting');
  const battle = await call('fleet', { ...y, fleetVersion: 0, ready: true, fleet: hiddenFleet });
  assert.equal(battle.phase, 'battle');
  assert.equal(battle.turn, 0);
  assert.equal((await call('shot', { ...y, version: battle.version, cell: 0 })).status, 409);
  const hit = await call('shot', { ...x, version: battle.version, cell: 0 });
  assert.deepEqual(hit.shots[0], [{ cell: 0, result: 'hit' }]);
  assert.equal(hit.enemy, null);
  time = hit.deadline;
  const late = await call('shot', { ...y, version: hit.version, cell: 0 });
  assert.equal(late.status, 409);
  assert.equal(late.turn, 0);
  assert.deepEqual(late.shots[1], []);
  assert.equal(late.connected[0], false);
  assert.equal((await call('state', x)).connected[0], true);
  const recovered = await call('state', y);
  assert.deepEqual(recovered.own, F.validate(hiddenFleet));
  assert.deepEqual(recovered.shots[0], hit.shots[0]);
  assert.equal(recovered.token, undefined);
  const ended = await call('resign', y);
  assert.equal(ended.winner, 0);
  assert.deepEqual(ended.enemy, F.validate(hiddenFleet));
  assert.equal((await call('shot', { ...x, version: ended.version, cell: 5 })).status, 409);
  assert.equal((await call('rematch', x)).phase, 'rematch');
  const next = await call('rematch', y);
  assert.equal(next.round, 2);
  assert.deepEqual(next.own, {});
  assert.deepEqual(next.shots, [[], []]);
  assert.equal(next.enemy, null);
  assert.equal((await call('resign', x)).status, 409);
  time += 3600001;
  api.tick();
  assert.equal((await call('state', y)).status, 404);
});
test('hub, game menus, legacy invitations and cross-game isolation', async context => {
  const base = await listen(server, context);
  for (const [path, title] of [['/', 'Game Hub'], ['/index.html', 'Game Hub'], ['/blind-xo', 'Blind XO'], ['/?room=ABCDEF', 'Blind XO'], ['/index.html?room=ABCDEF', 'Blind XO'], ['/battleship/?room=ABCDEF', 'Battleship']]) {
    const response = await fetch(base + path);
    assert.equal(response.status, 200);
    assert.ok((await response.text()).includes('<title>' + title));
  }
  const xo = await post(base, '/api/create', { seconds: 60 });
  const naval = await post(base, '/api/battleship/create', { name: 'Captain', settings: F.defaults });
  assert.equal(xo.status, 200);
  assert.equal(naval.status, 200);
  assert.equal((await post(base, '/api/battleship/state', { code: naval.code, token: xo.token })).status, 403);
  assert.equal((await post(base, '/api/state', { code: xo.code, token: naval.token })).status, 403);
  assert.equal((await post(base, '/api/state', { code: naval.code, token: naval.token })).status, 404);
  assert.equal((await post(base, '/api/battleship/state', { code: xo.code, token: xo.token })).status, 404);
});
