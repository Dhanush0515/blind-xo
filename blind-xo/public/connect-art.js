'use strict';
window.ConnectArt = (() => {
  const discs = Array.from({ length: 42 }, (_, cell) => {
    const x = 105 + cell % 7 * 45;
    const y = 31 + Math.floor(cell / 7) * 31;
    const red = [24, 29, 30, 31, 38, 39].includes(cell);
    const gold = [28, 32, 33, 34, 35, 36, 37, 40].includes(cell);
    const winner = cell >= 31 && cell <= 34;
    return `<circle cx="${x}" cy="${y}" r="12" fill="${winner || gold ? '#ffd470' : red ? '#f7758f' : '#182448'}"${winner ? ' stroke="#fff1bd" stroke-width="2"' : ''}/>`;
  }).join('');
  return `<svg viewBox="0 0 480 220" aria-hidden="true"><rect x="76" y="10" width="328" height="198" rx="18" fill="#334d9e" stroke="#728ce0"/><rect x="82" y="16" width="316" height="186" rx="14" fill="#283e85"/>${discs}<path d="M240 155h135" stroke="#fff1bd" opacity=".75" stroke-linecap="round" stroke-width="2"/></svg>`;
})();
