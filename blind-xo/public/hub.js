'use strict';
const title = 'Game Hub';
const games = [
  { name: 'Blind XO', route: '/blind-xo', art: 'xo', marks: ['×', '', '○', '', '×', '', '○', '', '×'], description: 'Three pieces, nine squares, and an opponent whose moves you can’t see.' },
  { name: 'Battleship', route: '/battleship', art: 'naval', marks: [], description: 'Deploy five ships and hunt down an enemy fleet one shot at a time.' },
];
document.title = document.getElementById('title').textContent = title;
for (const game of games) {
  const card = document.createElement('article');
  const art = document.createElement('div');
  art.className = 'art ' + game.art;
  art.setAttribute('aria-hidden', 'true');
  for (const mark of game.marks) {
    const tile = document.createElement('span');
    tile.textContent = mark;
    art.append(tile);
  }
  const body = document.createElement('div');
  body.className = 'details';
  const name = document.createElement('h2');
  name.textContent = game.name;
  const description = document.createElement('p');
  description.textContent = game.description;
  const availability = document.createElement('p');
  availability.className = 'availability';
  availability.textContent = '1–2 players · Solo or online';
  const play = document.createElement('a');
  play.href = game.route;
  play.textContent = 'Play ' + game.name;
  body.append(name, description, availability, play);
  card.append(art, body);
  document.getElementById('games').append(card);
}
