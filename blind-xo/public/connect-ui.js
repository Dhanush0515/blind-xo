'use strict';
(() => {
  const C = window.Connect;
  const $ = id => document.getElementById(id);
  const colors = ['', 'Red', 'Yellow'];
  const slots = [];
  const buttons = [];
  const sessionKey = 'connect-four-session';
  const statsKey = 'connect-four-local-stats';
  let mode = null;
  let game = null;
  let session = null;
  let online = null;
  let names = [];
  let difficulty = 'medium';
  let busy = false;
  let timeout;
  let worker;
  let retry = 900;
  let pollAt = 0;
  let offset = 0;
  let localId;
  let audio;
  let hover = -1;
  let ghost = null;

  function get(storage, key, fallback) {
    try { return JSON.parse(window[storage].getItem(key)) ?? fallback; } catch { return fallback; }
  }
  function put(storage, key, value) {
    try { window[storage].setItem(key, JSON.stringify(value)); } catch {}
  }
  const initialCode = new URLSearchParams(location.search).get('room');
  $('code').value = (initialCode || '').toUpperCase().slice(0, 6);
  $('name').value = get('localStorage', 'game-hub-name', 'Red');
  $('illustration').innerHTML = window.ConnectArt;
  $('how').onclick = () => $('rules').showModal();
  const notice = (message = '') => { $('notice').textContent = message; };

  function prime() {
    if (!Arcade.sound(true)) return;
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    audio ??= new Audio();
    audio.resume().catch(() => {});
  }
  document.addEventListener('pointerdown', prime);
  document.addEventListener('keydown', prime);
  function tone(kind) {
    if (!Arcade.sound(true) || audio?.state !== 'running') return;
    const notes = { drop: [210], invalid: [130, 105], turn: [340], win: [330, 440, 550, 660], loss: [310, 230, 155], draw: [295, 350, 295] };
    notes[kind].forEach((frequency, index) => {
      const at = audio.currentTime + index * .075;
      const oscillator = audio.createOscillator();
      const gain = audio.createGain();
      oscillator.type = kind === 'drop' ? 'triangle' : 'sine';
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(.075, at);
      gain.gain.exponentialRampToValueAtTime(.001, at + .15);
      oscillator.connect(gain).connect(audio.destination);
      oscillator.start(at);
      oscillator.stop(at + .16);
    });
  }
  const you = () => mode === 'online' ? online?.you : 1;
  const playable = () => game?.phase === 'playing' && (mode === 'local' || game.turn === you());
  const canPlay = () => !busy && playable();
  const modeName = () => mode === 'solo' ? 'Computer · ' + difficulty[0].toUpperCase() + difficulty.slice(1) : mode === 'local' ? 'Local two-player' : 'Online multiplayer';

  for (let column = 0; column < C.columns; column++) {
    const control = document.createElement('button');
    control.type = 'button';
    control.className = 'column';
    control.tabIndex = column ? -1 : 0;
    const number = document.createElement('span');
    number.textContent = column + 1;
    number.setAttribute('aria-hidden', 'true');
    control.append(number);
    for (let row = 0; row < C.rows; row++) {
      const slot = document.createElement('span');
      slot.className = 'slot';
      slot.setAttribute('aria-hidden', 'true');
      slots[row * C.columns + column] = slot;
      control.append(slot);
    }
    control.onclick = () => drop(column);
    control.onpointerenter = event => { if (event.pointerType !== 'touch') preview(column); };
    control.onpointerleave = () => preview(-1);
    control.onfocus = () => {
      buttons.forEach(button => { button.tabIndex = button === control ? 0 : -1; });
      preview(column);
    };
    control.onblur = () => preview(-1);
    control.onkeydown = event => {
      if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const target = { ArrowRight: Math.min(6, column + 1), ArrowLeft: Math.max(0, column - 1), Home: 0, End: 6 }[event.key];
      buttons[target].focus();
    };
    buttons.push(control);
    $('board').append(control);
  }
  function preview(column) {
    hover = column;
    if (ghost !== null) slots[ghost].classList.remove('ghost');
    ghost = canPlay() ? C.landing(game.board, column) : -1;
    if (ghost < 0) { ghost = null; return; }
    $('board').classList.toggle('yellow-preview', game.turn === 2);
    slots[ghost].classList.add('ghost');
  }
  function animate(element, name) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    element.classList.remove(name);
    void element.offsetWidth;
    element.classList.add(name);
    element.addEventListener('animationend', () => element.classList.remove(name), { once: true });
  }
  function renderBoard() {
    const wins = new Set(game.lines.flatMap(line => line.cells));
    slots.forEach((slot, cell) => {
      const player = game.board[cell];
      slot.classList.toggle('red', player === 1);
      slot.classList.toggle('yellow', player === 2);
      slot.classList.toggle('win', wins.has(cell));
      slot.textContent = player ? colors[player][0] : '';
    });
    buttons.forEach((button, column) => {
      const full = C.landing(game.board, column) < 0;
      const cells = Array.from({ length: 6 }, (_, row) => colors[game.board[row * 7 + column]] || 'empty');
      button.setAttribute('aria-label', 'Column ' + (column + 1) + (full ? ', full' : '') + '. ' + cells.join(', ') + '.');
      button.setAttribute('aria-disabled', String(!canPlay() || full));
    });
    preview(hover);
  }
  function showTime() {
    if (!game) return;
    for (const [index, id] of ['red', 'yellow'].entries()) {
      const remaining = game.phase === 'playing' && game.turn === index + 1 && game.deadline !== null
        ? Math.max(0, Math.ceil((game.deadline - Date.now() - offset) / 1000)) + 's' : '';
      $(id).querySelector('.timer').textContent = remaining;
    }
  }
  function resultText() {
    if (!game.winner) return 'Draw';
    return colors[game.winner] + ' wins';
  }
  function render() {
    const lobby = Boolean(online && !game);
    $('menu').hidden = Boolean(game || lobby);
    $('lobby').hidden = !lobby;
    $('match').hidden = !game;
    $('leave').hidden = !mode;
    $('create').disabled = $('solo').disabled = $('local').disabled = busy;
    $('join').querySelector('button').disabled = busy;
    if (lobby) {
      $('room').textContent = online.code;
      $('invite').value = new URL('/connect-four?room=' + online.code, location.origin).href;
    }
    if (!game) { showStats(); return; }
    $('mode').textContent = modeName();
    const done = game.phase === 'complete';
    const status = done ? resultText() : mode === 'local' ? colors[game.turn] + ' to move' :
      game.turn === you() ? 'Your turn' : mode === 'solo' ? 'Computer is thinking' : 'Opponent’s turn';
    $('status').textContent = status;
    for (const [index, id] of ['red', 'yellow'].entries()) {
      const player = index + 1;
      $(id).classList.toggle('active', !done && game.turn === player);
      $(id).querySelector('strong').textContent = names[index] +
        (mode !== 'local' && player === you() ? ' (you)' : '') +
        (online?.connected[index] === false ? ' · disconnected' : '');
    }
    $('result').hidden = !done;
    $('restart').hidden = mode === 'online' || done;
    $('resign').hidden = done;
    $('resign').disabled = busy;
    $('rematch').disabled = busy || Boolean(online?.rematch[you() - 1]);
    $('rematch').textContent = online?.rematch[you() - 1] ? 'Waiting for opponent' : 'Rematch';
    if (done) {
      $('result-title').textContent = mode === 'local' || !game.winner ? resultText() : game.winner === you() ? 'Victory' : 'Defeat';
      const details = { four: game.lines.map(line => line.direction).join(' + '), timeout: 'Turn timeout', resigned: 'Resignation', draw: 'Board filled' };
      $('summary').textContent = [
        details[game.reason], Math.floor((game.ended - game.started) / 1000) + ' seconds',
        game.board.filter(Boolean).length + ' discs', modeName(),
      ].join(' · ');
    }
    renderBoard();
    showTime();
  }

  function showStats() {
    const data = get('localStorage', statsKey, {});
    const lines = ['solo', 'local', 'online'].map(kind => {
      const item = data[kind];
      const row = document.createElement('p');
      row.textContent = kind[0].toUpperCase() + kind.slice(1) + (kind === 'local' ? ' (Red)' : '') + (item ?
        ' · ' + item.played + ' played · ' + item.wins + ' wins · ' + item.losses + ' losses · ' +
        item.draws + ' draws · streak ' + item.streak + ' · best ' + item.best : ' · No results');
      if (kind === 'solo' && item) row.textContent += ' · AI wins ' + ['easy', 'medium', 'hard'].map(level => level + ' ' + (item.ai[level] || 0)).join(', ');
      return row;
    });
    $('stats').replaceChildren(...lines);
  }
  function record() {
    const data = get('localStorage', statsKey, {});
    const stats = data[mode] ??= { played: 0, wins: 0, losses: 0, draws: 0, streak: 0, best: 0, ai: {}, recorded: [] };
    const id = (online ? online.code + ':' + you() + ':' + game.started : localId) + ':' + game.round;
    if (stats.recorded.includes(id)) return;
    stats.recorded.push(id);
    stats.played++;
    if (!game.winner) stats.draws++;
    else if (game.winner === you()) {
      stats.wins++;
      if (mode === 'solo') stats.ai[difficulty] = (stats.ai[difficulty] || 0) + 1;
    } else stats.losses++;
    stats.streak = game.winner === you() ? stats.streak + 1 : 0;
    stats.best = Math.max(stats.best, stats.streak);
    put('localStorage', statsKey, data);
  }
  function apply(previous) {
    render();
    if (game && previous?.round === game.round && game.last !== null && previous.last !== game.last) {
      tone('drop');
      animate(slots[game.last], 'drop');
      if (mode !== 'local' && game.phase === 'playing' && game.turn === you()) tone('turn');
    }
    if (game?.phase === 'complete' && previous?.phase !== 'complete') {
      record();
      tone(!game.winner ? 'draw' : mode === 'local' || game.winner === you() ? 'win' : 'loss');
    }
    scheduleAI();
  }
  function cancelAI() {
    clearTimeout(timeout);
    timeout = undefined;
    worker?.terminate();
    worker = undefined;
  }
  function scheduleAI() {
    if (mode !== 'solo' || game?.phase !== 'playing' || game.turn !== 2) {
      cancelAI();
      return;
    }
    if (timeout !== undefined || worker) return;
    const current = game;
    const revision = game.revision;
    function finish(column) {
      cancelAI();
      if (game !== current || game.revision !== revision) return;
      const previous = C.view(game);
      C.drop(game, 2, column);
      apply(previous);
    }
    timeout = setTimeout(() => {
      timeout = undefined;
      if (difficulty !== 'hard' || typeof Worker !== 'function') {
        finish(C.choose(current.board, 2, difficulty));
        return;
      }
      try {
        worker = new Worker('/connect-worker.js');
        worker.onmessage = event => finish(event.data);
        worker.onerror = () => finish(C.choose(current.board, 2, 'medium'));
        worker.postMessage({ board: current.board, difficulty });
        timeout = setTimeout(() => finish(C.choose(current.board, 2, 'hard')), 1100);
      } catch { finish(C.choose(current.board, 2, 'hard')); }
    }, 315);
  }

  const guest = () => $('name').value.trim() || 'Red';
  const seconds = () => Number($('seconds').value);
  function start(kind) {
    mode = kind;
    difficulty = $('difficulty').value.toLowerCase();
    names = [guest(), kind === 'solo' ? 'Computer' : $('second').value.trim() || 'Yellow'];
    put('localStorage', 'game-hub-name', names[0]);
    localId = globalThis.crypto?.randomUUID?.() || String(Date.now()) + Math.random();
    game = C.create(seconds(), $('random-start').checked && Math.random() >= .5 ? 2 : 1);
    notice();
    apply(null);
  }
  $('solo').onclick = () => start('solo');
  $('local').onclick = () => start('local');
  async function drop(column) {
    if (!canPlay()) return;
    if (C.landing(game.board, column) < 0) {
      notice('Column is full.');
      tone('invalid');
      animate(buttons[column], 'invalid');
      return;
    }
    notice();
    if (mode === 'online') { await request('drop', { column }); return; }
    const previous = C.view(game);
    const error = C.drop(game, game.turn, column);
    if (error) notice(error);
    apply(previous);
  }
  function restart() {
    cancelAI();
    notice();
    game = C.reset(game);
    apply(null);
    animate($('board'), 'reset');
  }
  $('restart').onclick = () => { if (window.confirm('Restart this match?')) restart(); };
  $('rematch').onclick = () => mode === 'online' ? request('rematch') : restart();
  $('resign').onclick = () => {
    if (mode === 'online') { request('resign'); return; }
    const previous = C.view(game);
    C.resign(game, mode === 'local' ? game.turn : 1);
    apply(previous);
  };

  function updateUrl(code) {
    const url = new URL(location.href);
    if (code) url.searchParams.set('room', code);
    else url.searchParams.delete('room');
    history.replaceState(null, '', url);
  }
  function leave() {
    cancelAI();
    mode = game = online = session = null;
    offset = 0;
    retry = 900;
    pollAt = 0;
    hover = -1;
    put('sessionStorage', sessionKey, null);
    updateUrl(null);
    render();
  }
  $('leave').onclick = async () => {
    if (busy) return;
    if (mode === 'online' && game?.phase === 'playing') {
      if (!window.confirm('Leave and resign this match?')) return;
      if (!await request('resign')) return;
    }
    leave();
    notice();
  };
  $('copy').onclick = async () => {
    $('invite').select();
    try { await navigator.clipboard.writeText($('invite').value); notice('Invitation copied.'); }
    catch { notice('Copy the selected invitation link.'); }
  };
  async function request(action, fields = {}) {
    if (busy) return false;
    busy = true;
    const polling = action === 'state';
    if (!polling) render();
    const previous = game;
    try {
      const response = await fetch('/api/connect-four/' + action, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...session, round: game?.round, revision: game?.revision, ...fields }),
        signal: AbortSignal.timeout(6000),
      });
      const { token, error, ...state } = await response.json();
      if (token) {
        session = { code: state.code, token };
        mode = 'online';
        put('sessionStorage', sessionKey, session);
        put('localStorage', 'game-hub-name', guest());
        updateUrl(state.code);
      } else if (session && [403, 404].includes(response.status)) leave();
      if (state.code) {
        const changed = !online || previous?.round !== state.game?.round || previous?.revision !== state.game?.revision ||
          online.rematch.some((ready, i) => ready !== state.rematch[i]) ||
          online.connected.some((connected, i) => connected !== state.connected[i]);
        game = state.game;
        online = state;
        names = state.players;
        offset = state.serverTime - Date.now();
        if (retry > 900) notice('Connection restored.');
        else if (!polling) notice();
        retry = 900;
        busy = false;
        if (changed || !polling) apply(previous);
      }
      if (error) notice(error);
      return response.ok;
    } catch {
      notice(session ? 'Connection interrupted. Reconnecting…' : 'Could not reach the server. Try again.');
      retry = Math.min(7500, retry * 2);
      return false;
    } finally {
      busy = false;
      pollAt = Date.now() + (document.hidden ? Math.max(retry, 4000) : retry);
      if (!polling || !online) render();
    }
  }
  $('create').onclick = () => request('create', { name: guest(), seconds: seconds(), randomStart: $('random-start').checked });
  $('join').onsubmit = event => {
    event.preventDefault();
    request('join', { name: guest(), code: $('code').value.trim().toUpperCase() });
  };
  const saved = get('sessionStorage', sessionKey, null);
  if (saved && (!initialCode || initialCode.toUpperCase() === saved.code)) {
    session = saved;
    mode = 'online';
    updateUrl(session.code);
    notice('Reconnecting…');
    request('state').then(ok => { if (ok) notice(); });
  } else render();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) pollAt = 0; });
  window.addEventListener('pagehide', cancelAI);
  window.addEventListener('pageshow', scheduleAI);
  setInterval(() => {
    if (session && !busy && Date.now() >= pollAt) request('state');
    if (game && mode !== 'online' && game.deadline !== null && Date.now() >= game.deadline) {
      const previous = C.view(game);
      if (C.tick(game)) apply(previous);
    }
    showTime();
  }, 200);
})();
