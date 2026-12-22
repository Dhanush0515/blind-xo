'use strict';
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Connect = factory();
})(globalThis, () => {
  const rows = 6;
  const columns = 7;
  const order = [3, 2, 4, 1, 5, 0, 6];
  const axes = [[0, 1, 'Horizontal'], [1, 0, 'Vertical'], [1, 1, 'Diagonal ↘'], [1, -1, 'Diagonal ↙']];
  const inside = (r, c) => r >= 0 && r < rows && c >= 0 && c < columns;
  const windows = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < columns; c++) {
    for (const [dr, dc] of axes) {
      if (inside(r + dr * 3, c + dc * 3)) windows.push(Array.from({ length: 4 }, (_, i) => (r + dr * i) * columns + c + dc * i));
    }
  }
  const other = player => 3 - player;
  const deadline = (seconds, now) => seconds ? now + seconds * 1000 : null;
  function create(seconds = 30, starter = 1, now = Date.now(), round = 1) {
    return {
      board: Array(rows * columns).fill(0), phase: 'playing', turn: starter, starter, seconds,
      deadline: deadline(seconds, now), started: now, ended: null, round, revision: 0,
      last: null, lines: [], winner: null, reason: null,
    };
  }
  function landing(board, column) {
    if (!Number.isInteger(column) || column < 0 || column >= columns) return -1;
    for (let cell = (rows - 1) * columns + column; cell >= 0; cell -= columns) if (!board[cell]) return cell;
    return -1;
  }
  function legal(board) { return order.filter(column => landing(board, column) !== -1); }
  function winningLines(board, cell) {
    const player = board[cell];
    if (!player) return [];
    const row = Math.floor(cell / columns);
    const col = cell % columns;
    const lines = [];
    for (const [dr, dc, direction] of axes) {
      const cells = [cell];
      for (const sign of [-1, 1]) {
        let r = row + dr * sign;
        let c = col + dc * sign;
        while (inside(r, c) && board[r * columns + c] === player) {
          if (sign < 0) cells.unshift(r * columns + c);
          else cells.push(r * columns + c);
          r += dr * sign;
          c += dc * sign;
        }
      }
      if (cells.length >= 4) lines.push({ direction, cells });
    }
    return lines;
  }
  function finish(game, winner, reason, now) {
    Object.assign(game, { phase: 'complete', winner, reason, ended: now, deadline: null });
  }
  function tick(game, now = Date.now()) {
    if (game.phase !== 'playing' || game.deadline === null || now < game.deadline) return false;
    game.revision++;
    finish(game, other(game.turn), 'timeout', now);
    return true;
  }
  function drop(game, player, column, now = Date.now()) {
    tick(game, now);
    if (game.phase !== 'playing') return 'The match has ended.';
    if (game.turn !== player) return 'It is not your turn.';
    if (!Number.isInteger(column) || column < 0 || column >= columns) return 'Choose a column from 1 to 7.';
    const cell = landing(game.board, column);
    if (cell < 0) return 'Column is full.';
    game.board[cell] = player;
    game.last = cell;
    game.revision++;
    game.lines = winningLines(game.board, cell);
    if (game.lines.length) finish(game, player, 'four', now);
    else if (!game.board.includes(0)) finish(game, null, 'draw', now);
    else {
      game.turn = other(player);
      game.deadline = deadline(game.seconds, now);
    }
    return null;
  }
  function resign(game, player, now = Date.now()) {
    tick(game, now);
    if (game.phase !== 'playing' || ![1, 2].includes(player)) return 'There is no active match.';
    game.revision++;
    finish(game, other(player), 'resigned', now);
    return null;
  }
  function reset(game, now = Date.now()) { return create(game.seconds, other(game.starter), now, game.round + 1); }
  function view(game) {
    const { board, phase, turn, starter, seconds, deadline, started, ended, round, revision, last, lines, winner, reason } = game;
    return {
      board: [...board], phase, turn, starter, seconds, deadline, started, ended, round, revision, last,
      lines: lines.map(line => ({ direction: line.direction, cells: [...line.cells] })), winner, reason,
    };
  }
  function evaluate(board, player) {
    let score = 0;
    for (let cell = 3; cell < 42; cell += 7) score += board[cell] === player ? 5 : board[cell] ? -5 : 0;
    const weights = [0, 1, 7, 34, 1000];
    for (const line of windows) {
      let own = 0;
      let enemy = 0;
      for (const cell of line) {
        if (board[cell] === player) own++;
        else if (board[cell]) enemy++;
      }
      if (!enemy) score += weights[own];
      if (!own) score -= weights[enemy];
    }
    return score;
  }
  function wins(board, moves, player) {
    return moves.filter(column => {
      const cell = landing(board, column);
      board[cell] = player;
      const win = winningLines(board, cell).length;
      board[cell] = 0;
      return win;
    });
  }
  function choose(position, player, difficulty, random = Math.random) {
    const board = [...position];
    const moves = legal(board);
    const pick = values => values[Math.floor(random() * values.length)];
    if (difficulty === 'easy' || moves.length < 2) return pick(moves);
    const immediate = wins(board, moves, player);
    if (immediate.length) return immediate[0];
    const safe = moves.filter(column => {
      const cell = landing(board, column);
      board[cell] = player;
      const risk = wins(board, legal(board), other(player)).length;
      board[cell] = 0;
      return !risk;
    });
    const candidates = safe.length ? safe : moves;
    function withMove(column, side, callback) {
      const cell = landing(board, column);
      board[cell] = side;
      const value = callback(cell);
      board[cell] = 0;
      return value;
    }
    if (difficulty !== 'hard') {
      const values = candidates.map(column => withMove(column, player, () => evaluate(board, player)));
      const best = Math.max(...values);
      return pick(candidates.filter((_, i) => values[i] >= best - 3));
    }
    // Iterative deepening retains the last complete decision if the node budget runs out.
    let budget = 6500;
    let exhausted = false;
    function search(side, depth, alpha, beta, ply) {
      if (--budget < 0) { exhausted = true; return 0; }
      const options = legal(board);
      if (!options.length) return 0;
      if (!depth) return evaluate(board, side);
      let best = -Infinity;
      for (const column of options) {
        const score = withMove(column, side, cell => winningLines(board, cell).length ?
          10000 - ply : -search(other(side), depth - 1, -beta, -alpha, ply + 1));
        if (exhausted) break;
        best = Math.max(best, score);
        alpha = Math.max(alpha, score);
        if (alpha >= beta) break;
      }
      return best;
    }
    let choice = candidates[0];
    for (let depth = 2; depth <= 6; depth++) {
      let best = -Infinity;
      let candidate = choice;
      for (const column of [choice, ...candidates.filter(value => value !== choice)]) {
        const score = withMove(column, player, () => -search(other(player), depth - 1, -Infinity, -best, 1));
        if (exhausted) break;
        if (score > best) { best = score; candidate = column; }
      }
      if (exhausted) break;
      choice = candidate;
      if (Math.abs(best) > 9000) break;
    }
    return choice;
  }
  return { rows, columns, other, create, landing, legal, winningLines, drop, tick, resign, reset, view, choose };
});
