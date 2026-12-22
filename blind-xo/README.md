# Game Hub · v1.2.0-rc.1

Three browser games with solo computer opponents and private two-player rooms. Visit
the hub at `/`, Blind XO at `/blind-xo`, Battleship at `/battleship`, or Connect Four at `/connect-four`.

## Run locally

Use Node.js 18 or newer with npm. From the repository root:

```sh
cd blind-xo
npm start
```

Open `http://localhost:3000`. The same process serves all three games, their assets
and their APIs. There are no external packages or build steps. Run `npm test`
from the same directory. The suite covers all game engines, AI simulations,
routes and authoritative multiplayer flows.

## Blind XO

Choose an AI difficulty or create a private room. X starts. Place up to three
pieces, then move one of your pieces on each turn. Opposing pieces stay hidden
until the match ends. A collision keeps your turn and the clock running. Complete
a row, column or diagonal, or outlast your opponent's cumulative clock, to win.
Old invitations such as `/?room=ABCDEF` still open Blind XO.

## Battleship

Deploy ships of lengths 5, 4, 3, 3 and 2. Place them on the 10×10 board using
click, touch, keyboard arrows and Enter, or desktop drag-and-drop. Rotate with
**R** or the Rotate button. Randomize for a quick start. Ships can touch.
Both players must ready up before combat. Each turn allows one shot. Sink all
five opposing ships to win. The match reveals both fleets and shows shot totals
and accuracy when it ends.

Defaults are 30 seconds per turn and 3 minutes for deployment. Both timers
can be disabled. A deployment deadline fills missing ships, preserving existing
placements when possible. A turn timeout skips your turn. Three consecutive
timeouts by the same player forfeit the game, and a valid shot resets that
player's count. Solo play has three difficulties and a configurable thinking
delay. Sound can be muted. Battleship results and the guest name are stored
locally in the browser.

For online play, send your friend the invitation link or room code. Use
separate browser tabs or devices for the two players. The same tab can refresh
and rejoin while its session and the room still exist. Both players must accept
an online rematch.

## Connect Four

Play the computer, share a device with a second player, or send a private room
invitation. Take turns dropping discs into seven columns and connect four in
any direction. A full board without a winning line is a draw. Red starts by
default and rematches alternate the starter. The turn timer defaults to 30
seconds and can be disabled. Running out of time forfeits the match.

Hard AI uses a bounded alpha-beta search in a browser worker. The room API
independently validates turns, deadlines and match revisions. Refresh an
online game in the same tab to recover your seat while the room still exists.
Statistics belong to this browser.

## Architecture and multiplayer

- `server.js` serves all three games and the original Blind XO API.
- `battleship.js` owns Battleship rooms and the `/api/battleship/` namespace.
- `public/engine.js` and `public/fleet.js` hold the game rules. Battleship's AI
  accepts its shot history as input. `public/app.js` and `public/naval.js`
  handle rendering and client interaction.
- `connect-rooms.js` serves `/api/connect-four/`. The server and browser share
  `public/connect-engine.js`.
- `public/hub.js` registers games on the homepage. To add a game, give it a
  dedicated page, engine and API namespace and register its card there.

Rooms use authenticated HTTP polling. Private tokens stay in tab session
storage and requests. Invite links carry only the room code. Server-side
deadlines and state versions decide shot races. Active Battleship snapshots
include your own fleet, public turns and shots, and the opponent's readiness
and connection status. The first time an opponent's ship identity and cells
become public is when that ship sinks or the match ends.

## Render deployment

Use the existing web service with root directory `blind-xo`, start command
`npm start`, and no required build step. Keep the service's current build
setting and use a supported Node LTS release. The server honors Render's
`PORT` and binds to `0.0.0.0`. `GET /api/health` returns `{"ok":true}`.

Rooms and tokens are held in memory on one server. Restarts, sleeping hosts
and redeploys can remove rooms, and rooms expire after an hour of inactivity.
Separate instances do not share game state. There are no accounts, public
matchmaking, shared cross-game lobbies or verified rankings. Reconnection
requires the original tab session. The release candidate still needs
real-world multiplayer testing on the deployed service and physical devices.
