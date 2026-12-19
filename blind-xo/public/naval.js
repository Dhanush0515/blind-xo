'use strict';
const F = window.Fleet;
const $ = id => document.getElementById(id);
const sessionKey = 'game-hub-battleship-session';
let session = read(sessionStorage, sessionKey, null);
let game = null;
let state = null;
let mode = session ? 'online' : null;
let selected = F.ids[0];
let direction = 'h';
let hover = null;
let busy = false;
let nextPoll = 0;
let retryDelay = 900;
let offset = 0;
let aiTimer = null;
let aiDelay = 420;
let difficulty = 'medium';
let soloId;
let sound = read(localStorage, 'game-hub-sound', true);
let audio;
const startedInvite = new URLSearchParams(location.search).get('room');
$('code').value = (startedInvite || '').toUpperCase().slice(0, 6);
$('name').value = read(localStorage, 'game-hub-name', 'Captain');
function read(store, key, fallback) {
  try { return JSON.parse(store.getItem(key)) ?? fallback; } catch { return fallback; }
}
function write(store, key, value) {
  try { store.setItem(key, JSON.stringify(value)); } catch { /* Storage may be disabled. */ }
}
function notice(value = '') { $('notice').textContent = value; }
function tone(type) {
  if (!sound || !audio || audio.state !== 'running') return;
  const notes = { place: [310, 430], rotate: [410, 490], fire: [185], miss: [260, 135], hit: [112, 64], sunk: [220, 155, 82], win: [330, 440, 550, 660], loss: [330, 220, 145] };
  notes[type].forEach((frequency, index) => {
    const begin = audio.currentTime + index * .085;
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    oscillator.type = type === 'hit' || type === 'fire' ? 'triangle' : 'sine';
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(.10, begin);
    gain.gain.exponentialRampToValueAtTime(.001, begin + .16);
    oscillator.connect(gain).connect(audio.destination);
    oscillator.start(begin);
    oscillator.stop(begin + .17);
  });
}
function primeAudio() {
  if (!sound || !window.AudioContext) return;
  audio ??= new AudioContext();
  audio.resume().catch(() => {});
}
document.addEventListener('pointerdown', primeAudio);
document.addEventListener('keydown', primeAudio);
function soundButton() {
  $('sound').textContent = sound ? 'Sound on' : 'Sound off';
  $('sound').setAttribute('aria-pressed', sound);
}
$('sound').onclick = () => {
  sound = !sound;
  write(localStorage, 'game-hub-sound', sound);
  soundButton();
  primeAudio();
};
soundButton();

const buttonSets = {};
for (const board of ['own', 'enemy']) {
  const grid = $(board);
  const buttons = [];
  function axis(text) {
    const element = document.createElement('span');
    element.className = 'axis';
    element.textContent = text;
    element.setAttribute('aria-hidden', 'true');
    grid.append(element);
  }
  axis('');
  for (let col = 1; col <= 10; col++) axis(col);
  for (let row = 0; row < 10; row++) {
    axis('ABCDEFGHIJ'[row]);
    for (let col = 0; col < 10; col++) {
      const cell = row * 10 + col;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'cell';
      button.tabIndex = cell === 0 ? 0 : -1;
      button.onclick = () => board === 'own' ? placeCell(cell) : fire(cell);
      button.onfocus = () => {
        for (const item of buttons) item.tabIndex = item === button ? 0 : -1;
        if (board === 'own') { hover = cell; preview(); }
      };
      button.onkeydown = event => {
        const shifts = { ArrowLeft: col > 0 ? -1 : 0, ArrowRight: col < 9 ? 1 : 0, ArrowUp: row > 0 ? -10 : 0, ArrowDown: row < 9 ? 10 : 0 };
        if (Object.hasOwn(shifts, event.key)) {
          event.preventDefault();
          buttons[cell + shifts[event.key]].focus();
        }
      };
      if (board === 'own') {
        button.onpointerenter = () => { hover = cell; preview(); };
        button.ondragover = event => {
          if (!editing()) return;
          event.preventDefault();
          hover = cell;
          preview();
        };
        button.ondrop = event => {
          event.preventDefault();
          const id = event.dataTransfer.getData('text/plain');
          if (!F.ids.includes(id)) return;
          select(id);
          placeCell(cell);
        };
      }
      buttons.push(button);
      grid.append(button);
    }
  }
  grid.onpointerleave = () => { if (board === 'own') { hover = null; preview(); } };
  grid.onfocusout = event => {
    if (board === 'own' && !grid.contains(event.relatedTarget)) { hover = null; preview(); }
  };
  buttonSets[board] = buttons;
}
const inventory = {};
for (const id of F.ids) {
  const button = document.createElement('button');
  button.onclick = () => select(id);
  button.ondragstart = event => {
    if (!editing()) { event.preventDefault(); return; }
    select(id);
    event.dataTransfer.setData('text/plain', id);
  };
  inventory[id] = button;
  $('inventory').append(button);
}
function select(id) {
  selected = id;
  direction = state?.own[id]?.direction || direction;
  render();
}
function placementPhase() { return state && ['deployment', 'waiting'].includes(state.phase); }
function editing() { return placementPhase() && !state.ready[state.you] && !busy; }
function finished() { return state && ['complete', 'rematch'].includes(state.phase); }
function preview() {
  const cells = hover === null || !editing() || !selected ? [] : F.segment(hover, direction, F.ships[selected]);
  const valid = cells.length && F.validate({ ...state.own, [selected]: { start: hover, direction } }, false);
  buttonSets.own.forEach((button, index) => {
    button.classList.toggle('valid', Boolean(valid && cells.includes(index)));
    button.classList.toggle('invalid', Boolean(!valid && (cells.includes(index) || (editing() && index === hover))));
  });
}
function animate(element, kind) {
  element.classList.remove(kind);
  void element.offsetWidth;
  element.classList.add(kind);
  element.addEventListener('animationend', () => element.classList.remove(kind), { once: true });
}
function placeCell(cell) {
  if (!editing() || !selected) return;
  const existing = F.ids.find(id => state.own[id]?.cells.includes(cell));
  if (existing && existing !== selected && !F.validate({ ...state.own, [selected]: { start: cell, direction } }, false)) {
    select(existing);
    return;
  }
  const fleet = { ...state.own, [selected]: { start: cell, direction } };
  if (!F.validate(fleet, false)) {
    notice('This ship would overlap another ship or extend beyond the board.');
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) animate($('ownPanel'), 'shake');
    return;
  }
  const id = selected;
  mutate('fleet', { fleet, ready: false }).then(success => {
    if (!success) return;
    tone('place');
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      state?.own[id]?.cells.forEach(square => animate(buttonSets.own[square], 'placed'));
    }
    const next = F.ids.find(ship => !state?.own[ship]);
    if (next) select(next);
  });
}
function rotate() {
  if (!editing()) return;
  direction = direction === 'h' ? 'v' : 'h';
  tone('rotate');
  render();
}
$('rotate').onclick = rotate;
document.addEventListener('keydown', event => {
  if (!event.repeat && event.key.toLowerCase() === 'r' && !/INPUT|SELECT|TEXTAREA/.test(event.target.tagName) && !$('rules').open) rotate();
});
$('remove').onclick = () => {
  const fleet = { ...state.own };
  delete fleet[selected];
  mutate('fleet', { fleet, ready: false });
};
$('random').onclick = () => mutate('fleet', { fleet: F.randomFleet(), ready: false });
$('clear').onclick = () => mutate('fleet', { fleet: {}, ready: false });
$('ready').onclick = () => mutate('fleet', { fleet: state.own, ready: true });
$('unready').onclick = () => mutate('unready');
$('resign').onclick = () => mutate('resign');
$('rematch').onclick = () => mutate('rematch');
$('how').onclick = () => $('rules').showModal();
function fire(cell) {
  if (busy || state?.phase !== 'battle' || state.turn !== state.you || state.shots[state.you].some(shot => shot.cell === cell)) return;
  tone('fire');
  mutate('shot', { cell, version: state.version });
}

function playerName(player) { return state.names[player] || 'Opponent'; }
function signedName(player) { return player === state.you ? 'You' : playerName(player); }
function timeText(ms) {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}
function timer() {
  $('timer').textContent = state?.deadline === null || !state ? '' : timeText(state.deadline - Date.now() - offset);
}
function statusText() {
  if (finished()) return state.winner === state.you ? 'Victory' : 'Defeat';
  if (placementPhase()) return state.ready[state.you] ? 'Waiting for opponent' : 'Deploy your fleet';
  return state.turn === state.you ? 'Your turn' : 'Enemy firing';
}
function logText(entry) {
  const actor = entry.player === undefined ? '' : signedName(entry.player);
  if (entry.type === 'shot') {
    const result = entry.result === 'miss' ? 'Miss.' : entry.result === 'hit' ? 'Direct hit!' : entry.player === state.you ? 'Enemy ' + F.names[entry.ship] + ' sunk!' : 'Your ' + F.names[entry.ship] + ' was sunk.';
    return actor + ' → ' + F.coord(entry.cell) + ' · ' + result;
  }
  const lines = {
    deployment: 'Fleet deployment opened.', ready: actor + ' confirmed readiness.', unready: actor + ' resumed deployment.',
    auto: actor + ' reached the deployment deadline.', battle: actor + ' to fire first.',
    timeout: actor + ' missed a turn.', complete: actor + ' won.', rematch: actor + ' accepted a rematch.',
  };
  return lines[entry.type];
}
function boardRender(board) {
  const own = board === 'own';
  const fleet = own ? state.own : state.enemy || {};
  const shots = state.shots[own ? F.other(state.you) : state.you];
  const marks = new Map();
  const sunk = new Set();
  for (const shot of shots) {
    marks.set(shot.cell, shot.result);
    if (shot.result === 'sunk') {
      sunk.add(shot.ship);
      for (const cell of shot.cells) marks.set(cell, 'sunk');
    }
  }
  const ships = new Set(Object.values(fleet).flatMap(ship => ship.cells));
  const canAct = own ? editing() : !busy && state.phase === 'battle' && state.turn === state.you;
  buttonSets[board].forEach((button, cell) => {
    const mark = marks.get(cell) || (ships.has(cell) ? 'ship' : 'water');
    for (const kind of ['ship', 'miss', 'hit', 'sunk']) button.classList.toggle(kind, kind === mark);
    button.textContent = { ship: '▪', miss: '·', hit: '×', sunk: '◆', water: '' }[mark];
    button.setAttribute('aria-label', F.coord(cell) + ' ' + mark);
    button.setAttribute('aria-disabled', !canAct || (!own && marks.has(cell)));
  });
  const list = $(board + 'Status');
  list.replaceChildren(...F.ids.map(id => {
    const element = document.createElement('li');
    element.textContent = F.names[id] + (sunk.has(id) ? ' · sunk' : ' · ' + F.ships[id]);
    return element;
  }));
}
function stats(shots) {
  const misses = shots.filter(shot => shot.result === 'miss').length;
  const hits = shots.length - misses;
  const sunk = shots.filter(shot => shot.result === 'sunk').length;
  return { hits, misses, sunk, total: shots.length };
}
function accuracy(hits, total) { return total ? Math.round(100 * hits / total) + '%' : '0%'; }
function record() {
  if (!finished()) return;
  const key = 'battleship-local-stats';
  const data = read(localStorage, key, { played: 0, wins: 0, hits: 0, total: 0, sunk: 0, streak: 0, best: 0, rounds: {} });
  // Store a public match identifier instead of persisting a session credential.
  const publicId = (session ? state.code + ':' + state.you + ':' + state.ended : soloId) + ':' + state.round;
  if (Object.hasOwn(data.rounds, publicId)) return;
  data.rounds[publicId] = true;
  const result = stats(state.shots[state.you]);
  const win = state.winner === state.you;
  data.played++;
  data.wins += Number(win);
  data.hits += result.hits;
  data.total += result.total;
  data.sunk += result.sunk;
  data.streak = win ? data.streak + 1 : 0;
  data.best = Math.max(data.best, data.streak);
  write(localStorage, key, data);
}
function renderHistory() {
  const data = read(localStorage, 'battleship-local-stats', null);
  $('history').textContent = data ? [
    data.played + ' matches', data.wins + ' wins', (data.played - data.wins) + ' losses',
    data.total + ' shots', data.hits + ' hits', (data.total - data.hits) + ' misses', accuracy(data.hits, data.total) + ' accuracy',
    data.sunk + ' ships sunk', data.streak + ' current streak', data.best + ' best streak',
  ].join(' · ') : 'No matches recorded on this browser yet.';
}
function render() {
  const lobby = state?.phase === 'lobby';
  $('menu').hidden = Boolean(state);
  $('lobby').hidden = !lobby;
  $('match').hidden = !state || lobby;
  $('leaveActions').hidden = !state;
  $('resign').hidden = !state || lobby || finished();
  $('resign').disabled = busy;
  for (const id of ['solo', 'create']) $(id).disabled = busy;
  $('join').querySelector('button').disabled = busy;
  if (!state) { renderHistory(); return; }
  if (lobby) {
    $('room').textContent = state.code;
    $('invite').value = new URL('/battleship?room=' + state.code, location.origin).href;
    return;
  }
  const heading = statusText();
  if ($('phase').textContent !== heading) {
    $('phase').textContent = heading;
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) animate($('phase').closest('.match-head'), 'turn-transition');
  }
  const opponent = F.other(state.you);
  $('players').textContent = playerName(state.you) + ' (you) · ' + playerName(opponent) +
    (state.connected[opponent] ? '' : ' · opponent disconnected') +
    (placementPhase() && state.ready[opponent] ? ' · opponent ready' : '') +
    (state.phase === 'battle' && state.settings.turn ? ' · skipped turns ' +
      state.timeouts[state.you] + '/3 for you, ' + state.timeouts[opponent] + '/3 for opponent' : '');
  $('placement').hidden = !placementPhase();
  $('enemyPanel').hidden = placementPhase();
  $('events').hidden = placementPhase();
  $('enemy').classList.toggle('target', state.phase === 'battle');
  $('boards').classList.toggle('target-first', state.phase === 'battle' && state.turn === state.you);
  for (const id of F.ids) {
    inventory[id].textContent = F.names[id] + ' · ' + F.ships[id] + (state.own[id] ? ' ✓' : '');
    inventory[id].disabled = !editing();
    inventory[id].draggable = editing();
    inventory[id].setAttribute('aria-pressed', selected === id);
  }
  $('rotate').textContent = 'Rotate · ' + (direction === 'h' ? 'Horizontal' : 'Vertical');
  for (const id of ['rotate', 'random', 'clear']) $(id).disabled = !editing();
  $('remove').disabled = !editing() || !state.own[selected];
  $('ready').disabled = !editing() || !F.validate(state.own);
  $('unready').hidden = !state.ready[state.you] || state.phase !== 'waiting';
  $('unready').disabled = busy;
  boardRender('own');
  if (!$('enemyPanel').hidden) boardRender('enemy');
  preview();
  timer();
  $('results').hidden = !finished();
  $('results').classList.toggle('victory', finished() && state.winner === state.you);
  $('results').classList.toggle('defeat', finished() && state.winner !== state.you);
  $('boards').classList.toggle('revealed', Boolean(finished()));
  if (finished()) {
    const reason = { fleet: 'Fleet destroyed.', resigned: 'Match ended by resignation.', timeouts: 'Match ended after three consecutive turn timeouts.' };
    $('summary').textContent = reason[state.reason] + ' Duration ' + timeText(state.ended - (state.started ?? state.ended)) + '. ' +
      [state.you, opponent].map(player => {
        const result = stats(state.shots[player]);
        return signedName(player) + ' · ' + result.total + ' shots · ' + result.hits + ' hits · ' +
          result.misses + ' misses · ' + accuracy(result.hits, result.total) + ' accuracy · ' + result.sunk + ' ships sunk.';
      }).join(' ');
    $('rematch').disabled = busy || state.rematch[state.you];
    $('rematch').textContent = state.rematch[state.you] ? 'Waiting for rematch' : 'Rematch';
  }
  $('log').replaceChildren(...[...state.log].reverse().map(entry => {
    const item = document.createElement('li');
    item.textContent = logText(entry);
    return item;
  }));
}
function apply(next) {
  const previous = state;
  state = next;
  offset = mode === 'online' ? next.serverTime - Date.now() : 0;
  if (previous && previous.round !== state.round) { selected = F.ids[0]; direction = 'h'; hover = null; }
  const changed = !previous || previous.round !== state.round || previous.version !== state.version ||
    JSON.stringify(previous.own) !== JSON.stringify(state.own) ||
    previous.connected.some((value, player) => value !== state.connected[player]);
  if (changed) render();
  const newEvents = previous?.round === state.round ? state.log.filter(item => item.id > previous.version) : [];
  for (const entry of newEvents) {
    if (entry.type === 'shot') {
      const board = entry.player === state.you ? 'enemy' : 'own';
      const squares = entry.cells || [entry.cell];
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) squares.forEach(cell => animate(buttonSets[board][cell], 'impact'));
      tone(entry.result);
      notice(logText(entry));
    }
    if (entry.type === 'auto' && entry.player === state.you) {
      notice(state.replaced ? 'Deployment expired. A new legal fleet replaced your partial fleet.' : 'Deployment expired. Your fleet was completed automatically.');
    }
    if (entry.type === 'complete') tone(state.winner === state.you ? 'win' : 'loss');
  }
  record();
  scheduleAI();
}
function syncSolo() {
  apply({ ...F.view(game, 0), names: [guestName(), 'Computer'], connected: [true, true] });
}
function scheduleAI() {
  if (mode !== 'solo' || !game || game.phase !== 'battle' || game.turn !== 1) {
    clearTimeout(aiTimer);
    aiTimer = null;
    return;
  }
  if (aiTimer !== null) return;
  const { round, version } = game;
  aiTimer = setTimeout(() => {
    aiTimer = null;
    F.advance(game);
    if (game.round === round && game.version === version && game.phase === 'battle' && game.turn === 1) {
      const target = F.choose(F.observe(game, 1), difficulty);
      F.shoot(game, 1, target, version);
    }
    syncSolo();
  }, aiDelay);
}
function guestName() { return $('name').value.trim() || 'Captain'; }
function settings() { return { turn: Number($('turn').value), deploy: Number($('deploy').value) }; }
function readyAI() { F.place(game, 1, F.randomFleet(), true); }
$('solo').onclick = () => {
  mode = 'solo';
  difficulty = $('difficulty').value.toLowerCase();
  aiDelay = Number($('pace').value);
  soloId = globalThis.crypto?.randomUUID?.() || String(Date.now()) + Math.random();
  write(localStorage, 'game-hub-name', guestName());
  game = F.create(settings());
  F.deploy(game);
  readyAI();
  notice();
  syncSolo();
};
async function api(route, body) {
  const response = await fetch('/api/battleship/' + route, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(6000),
  });
  return { status: response.status, data: await response.json() };
}
async function connect(route) {
  if (busy) return;
  busy = true;
  render();
  try {
    const { status, data } = await api(route, { name: guestName(), settings: settings(), code: $('code').value.trim().toUpperCase() });
    if (status !== 200) { notice(data.error); return; }
    const { token, ...next } = data;
    mode = 'online';
    session = { token, code: next.code };
    write(sessionStorage, sessionKey, session);
    write(localStorage, 'game-hub-name', guestName());
    updateRoomUrl(next.code);
    notice();
    apply(next);
  } catch { notice('Could not reach the server. Try again.'); }
  finally { busy = false; render(); }
}
$('create').onclick = () => connect('create');
$('join').onsubmit = event => { event.preventDefault(); connect('join'); };
$('copy').onclick = async () => {
  $('invite').select();
  try { await navigator.clipboard.writeText($('invite').value); notice('Invitation copied.'); }
  catch { notice('Copy the selected invitation link.'); }
};
function updateRoomUrl(code) {
  const url = new URL(location.href);
  if (code) url.searchParams.set('room', code);
  else url.searchParams.delete('room');
  window.history.replaceState(null, '', url);
}
function reset() {
  clearTimeout(aiTimer);
  aiTimer = null;
  session = null;
  write(sessionStorage, sessionKey, null);
  state = game = mode = null;
  selected = F.ids[0];
  direction = 'h';
  hover = null;
  nextPoll = 0;
  retryDelay = 900;
  updateRoomUrl(null);
  render();
}
async function leave() {
  if (busy) { notice('Wait for the current request to finish.'); return; }
  if (state && !finished() && state.phase !== 'lobby') {
    if (!window.confirm('Leave and resign this match?')) return;
    if (!await mutate('resign')) return;
  }
  reset();
  notice();
}
$('leave').onclick = leave;
$('resultLobby').onclick = leave;
async function mutate(route, fields = {}) {
  if (!state || busy) return false;
  notice();
  if (mode === 'solo') {
    let problem;
    if (route === 'fleet') problem = F.place(game, 0, fields.fleet, fields.ready);
    if (route === 'unready') problem = F.unready(game, 0);
    if (route === 'shot') problem = F.shoot(game, 0, fields.cell, fields.version);
    if (route === 'resign') problem = F.resign(game, 0);
    if (route === 'rematch') {
      const round = game.round;
      problem = F.again(game, 0, round);
      if (!problem) { F.again(game, 1, round); readyAI(); }
    }
    syncSolo();
    if (problem) notice(problem);
    return !problem;
  }
  return online(route, fields);
}
async function online(route, fields = {}) {
  if (!session || busy) return false;
  busy = true;
  const polling = route === 'state';
  if (!polling) render();
  try {
    const { status, data } = await api(route, { ...session, round: state?.round, fleetVersion: state?.fleetVersion, ...fields });
    if (status === 404 || status === 403) {
      reset();
      notice(data.error);
      return false;
    }
    if (data.phase) {
      if (retryDelay > 900) notice('Connection restored.');
      retryDelay = 900;
      busy = false;
      apply(data);
    }
    if (status !== 200) notice(data.error || 'The server rejected the request.');
    return status === 200;
  } catch {
    notice('Connection interrupted. Retrying…');
    retryDelay = Math.min(retryDelay * 2, 7500);
    return false;
  } finally {
    busy = false;
    nextPoll = Date.now() + retryDelay;
    if (!polling || !state) render();
  }
}
if (session && startedInvite && startedInvite.toUpperCase() !== session.code) {
  session = null;
  mode = null;
}
if (session) {
  updateRoomUrl(session.code);
  online('state');
} else render();
setInterval(() => {
  if (mode === 'online' && Date.now() >= nextPoll && !busy) online('state');
  if (mode === 'solo' && game) {
    const version = game.version;
    F.advance(game);
    if (game.version !== version) syncSolo();
  }
  timer();
}, 200);
