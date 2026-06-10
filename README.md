# Age of Pixels

A retro pixel-art real-time strategy game inspired by Age of Empires IV — pure HTML/JS/Canvas, no frameworks, no build step, no image assets (all sprites are drawn in code).

**Play:** open `index.html` in a browser, or host it on GitHub Pages.

## Features

- **Isometric pixel-art world** with fog of war and a minimap
- **3 civilizations** with distinct bonuses: English (archers, cheap farms), French (knights, better trade), Mongols (cheap siege, faster armies)
- **3 resources**: food (berries & farms), wood (forests), gold (mines)
- **Economy**: villagers gather, build, and work farms; trade resources at the Market
- **6 unit types**: Villager, Man-at-Arms, Archer, Knight, Battering Ram, Catapult — with counters (archers beat infantry, infantry beats knights, knights beat archers & siege, rams shrug off arrows)
- **7 buildings**: Town Hall, Barracks, Stable, Siege Workshop, Farm, Defense Tower, Market
- **Bot opponent** with 3 difficulties (Easy / Normal / Hard)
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
| Cancel / deselect | Esc |
| Pause | P |

## Roadmap

- [ ] Online 1v1 multiplayer (peer-to-peer via WebRTC/PeerJS)
- [ ] Sound effects
- [ ] More maps

## Publish on GitHub Pages

1. Push this folder to a GitHub repository
2. Repo **Settings → Pages → Source**: deploy from branch `main`, folder `/ (root)`
3. Your game is live at `https://<username>.github.io/<repo>/`
