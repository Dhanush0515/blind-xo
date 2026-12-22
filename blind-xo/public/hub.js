'use strict';
const games = [
  {
    name:'Blind XO', route:'/blind-xo', art:'xo', genre:'Strategy',
    description:'Three pieces, nine squares, and an opponent whose moves you can’t see.',
    illustration:`<svg viewBox="0 0 480 220" aria-hidden="true">
      <g class="xo-grid" transform="translate(240 112) rotate(-13) skewX(-10)">
        <rect x="-91" y="-91" width="182" height="182" rx="18" fill="#29214a" stroke="#8773dc"/>
        <path d="M-30-90V90M30-90V90M-90-30H90M-90 30H90" stroke="#7964c0" fill="none"/>
        <path d="m-73-73 26 26m0-26-26 26m60 60 26 26m0-26-26 26" stroke="#c4adff" fill="none" stroke-width="6" stroke-linecap="round"/>
        <circle cx="60" cy="-60" r="15" stroke="#ffbd78" fill="none" stroke-width="5"/>
        <rect x="-83" y="37" width="46" height="46" rx="9" fill="#201932" stroke="#8a77ca" stroke-dasharray="4 4"/>
        <text x="-60" y="67" fill="#a89aca" text-anchor="middle" font-size="22">?</text>
        <circle cx="61" cy="61" r="16" fill="none" stroke="#f788a0" stroke-dasharray="3 4"/><circle cx="61" cy="61" r="5" fill="#f788a0"/>
      </g></svg>`,
  },
  {
    name:'Battleship', route:'/battleship', art:'naval', genre:'Naval strategy',
    description:'Deploy five ships and hunt down an enemy fleet one shot at a time.',
    illustration:`<svg viewBox="0 0 480 220" aria-hidden="true">
      <g fill="none" stroke="#328076" opacity=".65"><circle cx="240" cy="110" r="44"/><circle cx="240" cy="110" r="80"/><circle cx="240" cy="110" r="109"/><path d="M240 0v220M105 110h270M125 49h16m-8-8v16m218 101h16m-8-8v16"/></g>
      <path class="sweep" d="M240 110V1a109 109 0 0 1 77 32Z" fill="#6af3d7" opacity=".18"/>
      <g transform="translate(240 112) rotate(31)" stroke="#92eadb">
        <path d="M0-79Q18-65 19-35v86l-8 16h-22l-8-16v-86Q-18-65 0-79Z" fill="#26565c"/>
        <path d="M0-65Q12-54 13-33v76l-5 15H-8l-5-15v-76Q-12-54 0-65Z" fill="#488784"/>
        <path d="M-8-43H8v13H-8ZM-9-15H9v30H-9ZM-8 32H8v12H-8Z" fill="#153f4a"/>
        <path d="M0-55v12m0 87v10m-7-51H7m-7-14v22M-6 21H6" stroke-width="2"/>
      </g>
      <path d="M110 140v-12h12m237-56v12h-12" stroke="#97eee4" stroke-width="2" fill="none"/>
    </svg>`,
  },
  {
    name:'Connect Four', route:'/connect-four', art:'connect', genre:'Strategy', modes:'Solo / Local / Online',
    description:'Drop your discs, build your strategy and connect four before your opponent.',
    illustration:window.ConnectArt,
  },
];
document.title = Arcade.title;
document.getElementById('count').textContent = games.length + ' games available';
for (const game of games) {
  const card = document.createElement('article');
  card.className = game.art + ' card';
  card.innerHTML = `<div class="art">${game.illustration}</div><div class="details">
    <p class="meta">${game.genre} <span>·</span> ${game.modes || 'Solo / Online'} <span>·</span> 1–2 players</p>
    <h3>${game.name}</h3><p class="description">${game.description}</p>
    <a href="${game.route}">Play ${game.name} <span aria-hidden="true">↗</span></a>
  </div>`;
  document.getElementById('games').append(card);
}
