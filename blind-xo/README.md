# Blind XO · v1.0

A hidden-information, three-piece tic-tac-toe game for mobile and desktop browsers. Includes computer matches and two-player private online rooms.

## Run locally

1. Install Node.js 18 or newer (a supported LTS version is recommended): https://nodejs.org/.
2. Extract the ZIP. Open the `blind-xo` folder in VS Code or your terminal.
3. Run `npm start` (no external npm packages are required).
4. Open http://localhost:3000 in your browser. Keep the terminal running.
5. For multiplayer testing, create a room in one browser tab and join using its six-character code in another tab or private window. For a second device on your Wi-Fi, use your computer's LAN IP address and port 3000; allow inbound traffic through your firewall if needed. `localhost` on your phone refers to the phone, not your computer.

Use `npm test` to run the automated tests. Use Ctrl+C in the terminal to stop the server. You can change the port with the `PORT` environment variable.

## Rules

- X starts. In computer mode you are X. In private rooms the host is X, including rematches.
- Each side can see its own pieces, the opponent's piece count, and both clocks, but not the opponent's locations.
- Place up to three pieces. After that, select one of your three pieces and move it to any other unoccupied square.
- Colliding with a hidden opponent piece causes a brief red flash (550 ms); no piece moves and the turn does not change. The clock continues.
- Complete a row, column or diagonal to win. If your total allotted thinking time expires, you lose. Resigning also ends a match. The full board is revealed afterward.
- Choose 1, 2 or 3 minutes per player before a match. The default is 2 minutes. Clocks are cumulative, not reset per turn. No automatic draw rule is used.
- In an online game both players must accept a rematch. Refreshing the same tab can restore its session while the server still has the room.

## Source map

| File | Responsibility |
|---|---|
| `public/index.html` | Menu, lobby, match screen, tutorial and accessible controls |
| `public/style.css` | Responsive modern styling, marks, collision and victory animations, reduced-motion support |
| `public/engine.js` | Shared deterministic game state, winning lines, validation, clocks, masked views and AI |
| `public/app.js` | Browser interactions, rendering, selection, sound, computer scheduling and online polling |
| `server.js` | Authoritative multiplayer state, room creation, join, player tokens, move validation, rematches and cleanup |
| `test/game.test.js` | Engine and HTTP integration tests |
| `package.json` | Node commands and runtime requirement |

This edition uses vanilla JavaScript, CSS, HTML and Node's built-in HTTP server instead of the earlier suggested React/TypeScript/Vite/Socket.IO stack. That keeps setup simple: no dependencies, build step or package download. The frontend and engine can later be migrated to React if needed.

## How the engine works

The real board is an array of nine entries (`null`, `X` or `O`). `move()` validates the active side and move source. It checks whether the destination belongs to the other side before changing anything. A successful move clears the previous square when applicable, places the piece, and tests the eight possible winning lines. Otherwise the clock is settled and the turn switches. `view()` masks opponent-owned squares until the game ends.

The computer calls `choose()` with a masked view and only its current-turn collision evidence. Easy uses more randomness; Medium favors winning lines and potential threats; Hard also scores plausible opponent board configurations. The AI does not receive hidden opponent coordinates. Collisions are discovered by attempting moves through the same validation rules as the human.

In multiplayer, the server stores the real board and issues private random session tokens. Every move is validated on the server. Players poll the server approximately every 450 ms for their individual masked state. The server tracks authoritative cumulative clocks. A browser does not get the opponent's actual positions while a game is active.

## Hosting on the public internet

The game is not deployed yet. Deploy this complete folder to a Node-capable host that runs a persistent web service; use `npm start` as the start command and the host-provided `PORT`. Use a public HTTPS URL for sharing invites. A static-only host cannot run this multiplayer server. For a single-instance prototype, no database is necessary.

Important limitations: rooms live in RAM and expire after an hour of inactivity; a server restart wipes them. Do not run multiple independent instances without shared room storage and synchronization. The clock continues during disconnections. Private rooms do not have account authentication, rate limiting, public matchmaking or rankings. A production launch should add abuse protection, persistence, reconnect/abandonment policy, monitoring, load testing and cross-device testing. Offline computer games run entirely on the client and are not designed to resist local inspection.

## Verification

`npm test`: seven passing tests, including all winning lines, collision privacy, movement and piece limits, timer expiry, AI legal moves, 60 simulated games, HTTP room authentication and rematches. Browser smoke tests ran with Chromium for offline play and a two-client online flow using a test bridge to the actual local HTTP server (direct browser navigation was blocked by the test environment). No public internet deployment or real-device network test has been performed.
