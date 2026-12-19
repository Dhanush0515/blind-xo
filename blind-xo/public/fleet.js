'use strict';
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Fleet = factory();
})(globalThis, () => {
  const ships = Object.freeze({ carrier: 5, battleship: 4, cruiser: 3, submarine: 3, destroyer: 2 });
  const names = Object.freeze({ carrier: 'Aircraft Carrier', battleship: 'Battleship', cruiser: 'Cruiser', submarine: 'Submarine', destroyer: 'Destroyer' });
  const ids = Object.keys(ships);
  const cells = Array.from({ length: 100 }, (_, index) => index);
  const defaults = Object.freeze({ turn: 30, deploy: 180 });
  const other = player => 1 - player;
  const coord = cell => 'ABCDEFGHIJ'[Math.floor(cell / 10)] + (cell % 10 + 1);
  function segment(start, direction, length) {
    if (!Number.isInteger(start) || start < 0 || start >= 100 || !['h', 'v'].includes(direction)) return [];
    if (direction === 'h' ? start % 10 + length > 10 : Math.floor(start / 10) + length > 10) return [];
    return Array.from({ length }, (_, i) => start + i * (direction === 'h' ? 1 : 10));
  }
  const placements = Object.fromEntries([2, 3, 4, 5].map(length => [
    length, cells.flatMap(start => ['h', 'v'].map(direction => ({
      start, direction, cells: segment(start, direction, length),
    })).filter(placement => placement.cells.length)),
  ]));
  function validate(fleet, complete = true) {
    if (!fleet || typeof fleet !== 'object' || Array.isArray(fleet)) return null;
    const entries = Object.entries(fleet);
    if (complete && entries.length !== ids.length) return null;
    const result = {};
    const occupied = new Set();
    for (const [id, placement] of entries) {
      if (!Object.hasOwn(ships, id) || !placement || typeof placement !== 'object' || Array.isArray(placement)) return null;
      const { start, direction } = placement;
      const squares = segment(start, direction, ships[id]);
      if (!squares.length || squares.some(cell => occupied.has(cell))) return null;
      squares.forEach(cell => occupied.add(cell));
      result[id] = { start, direction, cells: squares };
    }
    return result;
  }
  function randomFleet(partial = {}, random = Math.random) {
    const result = validate(partial, false);
    if (!result) return randomFleet({}, random);
    const occupied = new Set(Object.values(result).flatMap(ship => ship.cells));
    for (const id of ids) {
      if (result[id]) continue;
      const candidates = placements[ships[id]].filter(ship => ship.cells.every(cell => !occupied.has(cell)));
      if (!candidates.length) {
        const result = {};
        const rows = Array.from({ length: 10 }, (_, row) => row);
        for (const ship of ids) {
          const [row] = rows.splice(Math.floor(random() * rows.length), 1);
          const start = row * 10 + Math.floor(random() * (11 - ships[ship]));
          result[ship] = { start, direction: 'h', cells: segment(start, 'h', ships[ship]) };
        }
        return result;
      }
      const chosen = candidates[Math.floor(random() * candidates.length)];
      result[id] = { ...chosen, cells: [...chosen.cells] };
      chosen.cells.forEach(cell => occupied.add(cell));
    }
    return result;
  }
  function settings(value) {
    if (!value || ![0, 15, 30, 60].includes(value.turn) || ![0, 120, 180, 300].includes(value.deploy)) return null;
    return { turn: value.turn, deploy: value.deploy };
  }
  const deadline = (now, seconds) => seconds ? now + seconds * 1000 : null;
  function create(options = defaults, now = Date.now()) {
    return {
      phase: 'lobby', round: 1, version: 0, settings: settings(options) || { ...defaults },
      fleets: [{}, {}], ready: [false, false], rematch: [false, false], shots: [[], []],
      timeouts: [0, 0], fleetVersions: [0, 0], replacements: [false, false], turn: null, deadline: null,
      started: null, ended: null, winner: null, reason: null, log: [], created: now,
    };
  }
  function event(game, type, fields = {}) {
    game.version++;
    game.log.push({ type, ...fields, id: game.version });
    if (game.log.length > 24) game.log.shift();
  }
  function deploy(game, now = Date.now()) {
    if (game.phase !== 'lobby' && game.phase !== 'rematch') return false;
    game.phase = 'deployment';
    game.deadline = deadline(now, game.settings.deploy);
    event(game, 'deployment');
    return true;
  }
  function begin(game, now, random) {
    if (!game.ready.every(Boolean)) return;
    game.phase = 'battle';
    game.started = now;
    game.turn = random() < 0.5 ? 0 : 1;
    game.deadline = deadline(now, game.settings.turn);
    event(game, 'battle', { player: game.turn });
  }
  function finish(game, winner, reason, now) {
    game.phase = 'complete';
    game.winner = winner;
    game.reason = reason;
    game.ended = now;
    game.deadline = null;
    event(game, 'complete', { player: winner, reason });
  }
  function advance(game, now = Date.now(), random = Math.random) {
    if (game.deadline === null || now < game.deadline) return;
    if (game.phase === 'deployment' || game.phase === 'waiting') {
      for (const player of [0, 1]) {
        if (game.ready[player]) continue;
        const partial = game.fleets[player];
        game.fleets[player] = randomFleet(partial, random);
        game.replacements[player] = Object.entries(partial).some(([id, ship]) =>
          ship.start !== game.fleets[player][id].start || ship.direction !== game.fleets[player][id].direction);
        game.ready[player] = true;
        event(game, 'auto', { player });
      }
      begin(game, now, random);
    } else if (game.phase === 'battle') {
      const player = game.turn;
      game.timeouts[player]++;
      event(game, 'timeout', { player });
      if (game.timeouts[player] >= 3) finish(game, other(player), 'timeouts', now);
      else {
        game.turn = other(player);
        game.deadline = deadline(now, game.settings.turn);
      }
    }
  }
  function place(game, player, fleet, ready, now = Date.now(), random = Math.random) {
    advance(game, now, random);
    if (!['deployment', 'waiting'].includes(game.phase)) return 'Deployment has closed.';
    if (game.ready[player]) return 'Cancel readiness before editing.';
    if (typeof ready !== 'boolean') return 'Invalid readiness flag.';
    const valid = validate(fleet, ready);
    if (!valid) return 'Invalid fleet placement.';
    game.fleets[player] = valid;
    game.fleetVersions[player]++;
    if (ready) {
      game.ready[player] = true;
      game.phase = 'waiting';
      event(game, 'ready', { player });
      begin(game, now, random);
    }
    return null;
  }
  function unready(game, player, now = Date.now()) {
    advance(game, now);
    if (game.phase !== 'waiting' || !game.ready[player]) return 'Readiness can no longer be canceled.';
    game.ready[player] = false;
    game.fleetVersions[player]++;
    game.phase = 'deployment';
    event(game, 'unready', { player });
    return null;
  }
  function shoot(game, player, cell, version, now = Date.now()) {
    advance(game, now);
    if (game.phase !== 'battle' || game.turn !== player) return 'It is not your turn.';
    if (version !== game.version) return 'The turn has changed.';
    const shots = game.shots[player];
    if (!Number.isInteger(cell) || cell < 0 || cell >= 100 || shots.some(shot => shot.cell === cell)) return 'Choose an untargeted coordinate.';
    const fleet = game.fleets[other(player)];
    const id = ids.find(id => fleet[id].cells.includes(cell));
    const sunk = id && fleet[id].cells.every(square => square === cell || shots.some(shot => shot.cell === square));
    const shot = { cell, result: sunk ? 'sunk' : id ? 'hit' : 'miss' };
    if (sunk) {
      shot.ship = id;
      shot.cells = [...fleet[id].cells];
    }
    shots.push(shot);
    game.timeouts[player] = 0;
    event(game, 'shot', { player, ...shot });
    if (shots.filter(entry => entry.result === 'sunk').length === ids.length) finish(game, player, 'fleet', now);
    else {
      game.turn = other(player);
      game.deadline = deadline(now, game.settings.turn);
    }
    return null;
  }
  function resign(game, player, now = Date.now(), random = Math.random) {
    advance(game, now, random);
    if (!['deployment', 'waiting', 'battle'].includes(game.phase)) return 'There is no active match.';
    for (const side of [0, 1]) game.fleets[side] = randomFleet(game.fleets[side], random);
    finish(game, other(player), 'resigned', now);
    return null;
  }
  function again(game, player, round, now = Date.now()) {
    if (!['complete', 'rematch'].includes(game.phase) || round !== game.round) return 'Rematch unavailable.';
    if (game.rematch[player]) return null;
    game.rematch[player] = true;
    game.phase = 'rematch';
    event(game, 'rematch', { player });
    if (game.rematch.every(Boolean)) {
      const next = create(game.settings, now);
      Object.assign(game, next, { phase: 'rematch', round: game.round + 1 });
      deploy(game, now);
    }
    return null;
  }
  function observe(game, player) {
    return game.shots[player].map(shot => ({ ...shot, ...(shot.cells ? { cells: [...shot.cells] } : {}) }));
  }
  function view(game, player) {
    const revealed = ['complete', 'rematch'].includes(game.phase);
    const { phase, round, version, settings, ready, rematch, timeouts, turn, deadline, started, ended, winner, reason, log } = game;
    return {
      phase, round, version, settings, ready, rematch, timeouts, turn, deadline, started, ended, winner, reason, log,
      you: player, fleetVersion: game.fleetVersions[player], own: game.fleets[player], enemy: revealed ? game.fleets[other(player)] : null,
      replaced: game.replacements[player], shots: [observe(game, 0), observe(game, 1)],
    };
  }
  function choose(shots, difficulty, random = Math.random) {
    const tried = new Set(shots.map(shot => shot.cell));
    const free = cells.filter(cell => !tried.has(cell));
    const pick = options => options[Math.floor(random() * options.length)];
    if (!free.length || difficulty === 'easy') return pick(free);
    const sunk = shots.filter(shot => shot.result === 'sunk');
    const sunkCells = new Set(sunk.flatMap(shot => shot.cells));
    const hits = new Set(shots.filter(shot => shot.result === 'hit' && !sunkCells.has(shot.cell)).map(shot => shot.cell));
    const misses = new Set(shots.filter(shot => shot.result === 'miss').map(shot => shot.cell));
    const scores = new Map(free.map(cell => [cell, 0]));
    for (const id of ids.filter(id => !sunk.some(shot => shot.ship === id))) {
      for (const { cells: line } of placements[ships[id]]) {
        if (line.some(cell => misses.has(cell) || sunkCells.has(cell))) continue;
        const count = line.filter(cell => hits.has(cell)).length;
        if (difficulty === 'medium' && !count) continue;
        for (const cell of line) {
          if (tried.has(cell)) continue;
          const adjacent = line.some((neighbor, index) => hits.has(neighbor) && Math.abs(index - line.indexOf(cell)) === 1);
          if (difficulty === 'medium' && !adjacent) continue;
          scores.set(cell, scores.get(cell) + (count ? 20 ** count : 1));
        }
      }
    }
    const high = Math.max(...scores.values());
    return pick(free.filter(cell => scores.get(cell) === high));
  }
  return { ships, names, ids, defaults, other, coord, segment, validate, randomFleet, settings, create, deploy, advance, place, unready, shoot, resign, again, observe, view, choose };
});
