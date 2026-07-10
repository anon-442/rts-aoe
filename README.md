# Age of Pixels

A retro pixel-art real-time strategy game inspired by Age of Empires IV — pure HTML/JS/Canvas, no frameworks, no build step, no image assets (all sprites are drawn in code).

**Play:** open `index.html` in a browser, or host the folder on any static host (Netlify, GitHub Pages, …).

## Features

- **Isometric pixel-art world** with fog of war, a minimap, terrain (lakes, rivers, mountains) and mouse-wheel zoom
- **3 civilizations** with distinct bonuses: English (archers, cheap farms), French (knights, better trade), Mongols (cheap siege, faster armies)
- **3 resources**: food (berries & farms), wood (forests), gold (mines)
- **Economy**: villagers gather, build, and work farms; **Trade Carts** auto-shuttle gold from a Market to your Town Hall (farther Market = more gold per trip)
- **7 units**: Villager, Man-at-Arms, Archer, Knight, Battering Ram, Catapult, Trade Cart — combat units counter each other (archers beat infantry, infantry beats knights, knights beat archers & siege, rams shrug off arrows)
- **8 buildings**: Town Hall, Barracks, Stable, Siege Workshop, Farm, Defense Tower, Market, Stone Wall (shift-click to build a line of walls)
- **Single-player** vs a bot with 3 difficulties (Easy / Normal / Hard)
- **Online 1v1** peer-to-peer over WebRTC/PeerJS — host a room, share the 5-character code, no server required
- **Win condition**: destroy the enemy Town Hall

## Controls

| Action | Input |
|---|---|
| Select | Left click / drag a box |
| Order (move, gather, attack, build) | Right click |
| Pan camera | WASD / ZQSD / arrows / screen edges / middle drag |
| Zoom | Mouse wheel (or + / -) |
| Jump to Town Hall | H |
| Set rally point | Select a building, right-click the ground |
| Chain-build walls | Hold Shift while placing |
| Cancel / deselect | Esc |
| Pause (single-player) | P |

## Play online with a friend

1. One player clicks **PLAY ONLINE 1v1 → Create room** and shares the 5-character code.
2. The other clicks **PLAY ONLINE 1v1 → Join**, enters the code.
3. The host picks civilizations and starts the match.

The host runs the authoritative simulation and streams the game state; the
guest sends its orders and renders the result. Play from anywhere the site is
reachable (e.g. the deployed Netlify URL).

## Architecture (brief)

- `js/config.js` — balance data (units, buildings, civs, difficulties)
- `js/sprites.js` — procedural pixel-art sprite generation (zero image assets)
- `js/map.js` — deterministic, seeded map generation
- `js/pathfinding.js` — A* on the tile grid
- `js/entities.js` — Unit / Building / Projectile logic
- `js/game.js` — central state & simulation loop
- `js/ai.js` — bot opponent
- `js/net.js` / `js/sync.js` / `js/commands.js` — online play (connection, host→guest state streaming, command routing)
- `js/render.js` / `js/input.js` / `js/ui.js` — rendering, input, HUD
- `js/main.js` — boot, menu, lobby, game loop

## Deploy

Push the folder to a Git repo and connect it to a static host:

- **Netlify**: import the repo (build command: none, publish directory: root). Every `git push` redeploys automatically.
- **GitHub Pages**: Settings → Pages → deploy from branch `main`, folder `/ (root)`.
