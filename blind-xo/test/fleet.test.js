'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const F = require('../public/fleet');

const fleet = Object.fromEntries(F.ids.map((id, index) => [id, { start: index * 10, direction: 'h' }]));
function match(options, now = 1000) {
  const game = F.create(options, now);
  F.deploy(game, now);
  for (const player of [0, 1]) assert.equal(F.place(game, player, fleet, true, now, () => 0), null);
  return game;
}
test('fleet validates touching ships, boundaries, overlaps, direction and composition', () => {
  assert.equal(F.validate(fleet).carrier.cells.length, 5);
  assert.equal(Object.values(F.validate(fleet)).flatMap(ship => ship.cells).length, 17);
  assert.deepEqual(F.segment(9, 'v', 5), [9, 19, 29, 39, 49]);
  assert.deepEqual(F.segment(6, 'h', 5), []);
  assert.deepEqual(F.segment(69, 'v', 5), []);
  assert.deepEqual(F.segment(-1, 'h', 2), []);
  assert.deepEqual(F.segment(0, 'diagonal', 3), []);
  assert.equal(F.validate({ ...fleet, destroyer: { start: 4, direction: 'v' } }), null);
  assert.equal(F.validate({ ...fleet, constructor: fleet.carrier }), null);
  assert.equal(F.validate({ carrier: fleet.carrier }), null);
  assert.ok(F.validate({ carrier: fleet.carrier }, false));
});
test('random fleets are legal and preserve partial placements when possible', () => {
  const results = new Set();
  for (let i = 0; i < 120; i++) {
    const generated = F.randomFleet({ carrier: fleet.carrier });
    assert.ok(F.validate(generated));
    assert.deepEqual(generated.carrier.cells, [0, 1, 2, 3, 4]);
    results.add(JSON.stringify(generated));
  }
  assert.ok(results.size > 100);
});
test('hits alternate turns, duplicates and stale shots fail, sinking reveals identity only when public', () => {
  const game = match({ turn: 0, deploy: 0 });
  let enemyShot = 99;
  for (const target of Object.values(F.validate(fleet)).flatMap(ship => ship.cells)) {
    assert.equal(F.shoot(game, 1, 99, game.version, 1000), 'It is not your turn.');
    assert.equal(F.shoot(game, 0, target, game.version - 1, 1000), 'The turn has changed.');
    assert.equal(F.shoot(game, 0, target, game.version, 1000), null);
    const shot = F.observe(game, 0).at(-1);
    if ([4, 13, 22, 32, 41].includes(target)) {
      assert.equal(shot.result, 'sunk');
      assert.ok(F.ids.includes(shot.ship));
      assert.ok(shot.cells.includes(target));
    } else assert.deepEqual(shot, { cell: target, result: 'hit' });
    if (game.phase === 'complete') break;
    assert.equal(game.turn, 1);
    assert.equal(F.shoot(game, 1, enemyShot--, game.version, 1000), null);
    assert.equal(F.observe(game, 1).at(-1).result, 'miss');
    assert.equal(F.shoot(game, 0, target, game.version, 1000), 'Choose an untargeted coordinate.');
    assert.equal(F.view(game, 0).enemy, null);
  }
  assert.equal(game.winner, 0);
  assert.equal(game.reason, 'fleet');
  assert.deepEqual(F.view(game, 0).enemy, F.validate(fleet));
  assert.ok(F.shoot(game, 0, 99, game.version, 1000));
});
test('deployment timeout completes partial fleet, readiness locks and can be canceled', () => {
  const game = F.create({ turn: 15, deploy: 120 }, 1000);
  F.deploy(game, 1000);
  assert.equal(F.place(game, 0, fleet, true, 1500), null);
  assert.equal(game.phase, 'waiting');
  assert.ok(F.place(game, 0, {}, false, 1500));
  assert.equal(F.unready(game, 0, 1500), null);
  assert.equal(F.place(game, 0, { carrier: fleet.carrier }, false, 1600), null);
  assert.equal(F.view(game, 1).enemy, null);
  F.advance(game, 121000, () => 0);
  assert.equal(game.phase, 'battle');
  assert.deepEqual(game.fleets[0].carrier.cells, [0, 1, 2, 3, 4]);
  assert.ok(game.fleets.every(value => F.validate(value)));
  assert.ok(F.unready(game, 0, 121000));
});
test('a shot at the deadline loses the race, valid shot resets timeouts, rematch resets state', () => {
  const game = match({ turn: 15, deploy: 120 });
  assert.ok(F.shoot(game, 0, 0, game.version, 16000));
  assert.deepEqual(game.timeouts, [1, 0]);
  assert.equal(F.shoot(game, 1, 99, game.version, 16000), null);
  assert.equal(F.shoot(game, 0, 99, game.version, 16000), null);
  assert.deepEqual(game.timeouts, [0, 0]);
  for (let turn = 1; turn <= 5; turn++) F.advance(game, 16000 + turn * 15000);
  assert.equal(game.reason, 'timeouts');
  assert.equal(game.winner, 0);
  assert.equal(F.again(game, 0, 1), null);
  assert.equal(game.phase, 'rematch');
  assert.equal(F.again(game, 1, 1), null);
  assert.equal(game.round, 2);
  assert.equal(game.phase, 'deployment');
  assert.deepEqual(game.fleets, [{}, {}]);
  assert.deepEqual(game.shots, [[], []]);
  assert.deepEqual(game.timeouts, [0, 0]);
  assert.ok(game.deadline);
});
test('AI uses visible hits, follows their orientation and updates after sinking', () => {
  const observed = [{ cell: 44, result: 'hit' }, { cell: 45, result: 'hit' }];
  for (const difficulty of ['medium', 'hard']) {
    assert.ok([43, 46].includes(F.choose(observed, difficulty, () => 0)));
  }
  const sunk = [{ cell: 44, result: 'hit' }, { cell: 45, result: 'sunk', ship: 'destroyer', cells: [44, 45] }];
  assert.ok(![44, 45].includes(F.choose(sunk, 'hard', () => 0)));
  const a = match(F.defaults);
  const b = match(F.defaults);
  b.fleets[1] = F.randomFleet();
  assert.notDeepEqual(a.fleets[1], b.fleets[1]);
  assert.deepEqual(F.observe(a, 0), F.observe(b, 0));
  assert.equal(F.choose(F.observe(a, 0), 'hard', () => 0.5), F.choose(F.observe(b, 0), 'hard', () => 0.5));
});
test('54 complete AI games across all difficulty pairings fire only legal nonrepeated shots', () => {
  const levels = ['easy', 'medium', 'hard'];
  for (const left of levels) for (const right of levels) for (let run = 0; run < 6; run++) {
    const game = F.create({ turn: 0, deploy: 0 });
    F.deploy(game);
    for (const player of [0, 1]) assert.equal(F.place(game, player, F.randomFleet(), true), null);
    for (let turn = 0; turn < 200 && game.phase === 'battle'; turn++) {
      const player = game.turn;
      const observations = F.observe(game, player);
      const cell = F.choose(observations, player === 0 ? left : right);
      assert.ok(Number.isInteger(cell) && cell >= 0 && cell < 100);
      assert.ok(!observations.some(shot => shot.cell === cell));
      assert.equal(F.shoot(game, player, cell, game.version), null);
    }
    assert.equal(game.phase, 'complete');
    assert.equal(game.reason, 'fleet');
  }
});
