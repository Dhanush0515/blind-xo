# Game Hub

- Repository root contains the Render app in `blind-xo/`. Run `npm start` and `npm test` there with Node.js 18+. There is no installation or build step. Keep the Render root, start command, PORT support and all-interface binding compatible.
- The browser uses static HTML, CSS and JavaScript. Node's HTTP server serves the hub and both games. Keep game rules in independently testable engines and register new games in the hub with their own routes and API namespace.
- Preserve Blind XO's legacy root invitation query and API. Keep room stores and client session keys distinct by game.
- Validate inputs and advance deadlines server-side before mutations. Send only player-scoped snapshots, never raw room state, rival tokens or hidden enemy coordinates. Keep secrets out of invitation URLs and logs. AI uses the same public shot observations as a player.
- Run the entire Node test suite before release. Cover rules, timers, room recovery, hidden information and legacy routes. Smoke-test keyboard and touch layouts for UI changes.
