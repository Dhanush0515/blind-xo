'use strict';
window.Arcade = (() => {
  const title = 'Game Hub';
  const soundKey = 'game-hub-sound';
  function get(key) {
    try { return localStorage.getItem(key); } catch { return null; }
  }
  function set(key, value) {
    try { localStorage.setItem(key, value); } catch {}
  }
  function theme(value) { document.documentElement.dataset.theme = value; }
  theme(get('game-hub-theme') === 'light' ? 'light' : 'dark');
  document.addEventListener('DOMContentLoaded', () => {
    for (const node of document.querySelectorAll('[data-arcade-title]')) node.textContent = title;
    const button = document.querySelector('[data-theme-toggle]');
    function update() {
      const light = document.documentElement.dataset.theme === 'light';
      button.textContent = light ? 'Theme · Light' : 'Theme · Dark';
      button.setAttribute('aria-pressed', String(light));
    }
    button.addEventListener('click', () => {
      const value = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
      theme(value);
      set('game-hub-theme', value);
      update();
    });
    update();
    const audio = document.querySelector('[data-global-sound]');
    if (audio) {
      const render = () => {
        const preference = get(soundKey);
        audio.textContent = preference === null ? 'Sound · Game defaults' : preference === 'true' ? 'Sound · On' : 'Sound · Off';
        audio.setAttribute('aria-pressed', preference === null ? 'mixed' : String(preference === 'true'));
      };
      audio.onclick = () => { set(soundKey, String(get(soundKey) !== 'true')); render(); };
      render();
    }
  });
  return {title, sound: fallback => get(soundKey) === null ? fallback : get(soundKey) === 'true', setSound: value => set(soundKey, String(value))};
})();
