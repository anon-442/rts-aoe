// ============================================================
// AGE OF PIXELS — central game state & simulation loop
// ============================================================

const Game = {
  players: [],      // [human, bot]
  units: [],
  buildings: [],
  projectiles: [],
  impacts: [],      // catapult impact flashes {x, y, t}
  fx: [],           // short-lived visual effects {type, x, y, t, dur, seed}
  stumps: [],
  nextId: 1,
  time: 0,
  fog: null,        // Uint8 per tile, human player: 0 hidden, 1 explored, 2 visible
  fogT: 0,
  started: false,
  over: false,
  winner: -1,
  paused: false,
  localPlayer: 0,   // which player index is "me" on this machine (guest = 1)
  isOnline: false,  // true in an online match (disables the AI)
  isHost: false,    // in an online match, is this machine the authoritative host
  seed: 0,          // map seed (shared between online players)

  // Find a seed whose two bases can reach each other (water/mountains could
  // seal a path on an unlucky roll). Returns the winning seed.
  _findConnectedSeed() {
    let seed = 1;
    for (let t = 0; t < 20; t++) {
      seed = (Math.random() * 4294967296) >>> 0 || 1;
      GameMap.generate(seed);
      if (Path.find(
        GameMap.startPositions[0].x, GameMap.startPositions[0].y,
        GameMap.startPositions[1].x, GameMap.startPositions[1].y)) return seed;
    }
    return seed; // give up after 20 tries, use the last
  },

  // Build the world deterministically from a seed. civs = [player0, player1].
  _start(seed, civs, opts) {
    this.localPlayer = opts.localPlayer || 0;
    this.isOnline = !!opts.online;
    this.isHost = !!opts.isHost;
    this.seed = seed >>> 0;

    this.players = civs.map((civ) => ({
      civ, res: Object.assign({}, CFG.START_RES), gatherMult: 1, isBot: false, rally: null,
    }));

    this.units = []; this.buildings = []; this.projectiles = [];
    this.impacts = []; this.stumps = []; this.fx = [];
    this.nextId = 1; this.time = 0; this.over = false; this.winner = -1;
    this.paused = false;

    GameMap.generate(this.seed);
    this.fog = new Uint8Array(GameMap.size * GameMap.size);

    // town halls + starting villagers
    for (let p = 0; p < 2; p++) {
      const sp = GameMap.startPositions[p];
      this.buildings.push(new Building(p, 'towncenter', sp.x, sp.y, true));
      for (let i = 0; i < CFG.START_VILLAGERS; i++) {
        // deterministic spread so villagers don't stack (matters while paused online)
        const spot = GameMap.findFreeTile(sp.x + 2 + (i % 2), sp.y + 2 + ((i / 2) | 0), 5);
        this.addUnit(p, 'villager', spot.x + 0.5, spot.y + 0.5);
      }
    }

    this.computeFog();
    this.started = true;
  },

  // Single-player vs bot.
  init(playerCiv, difficulty) {
    const diff = DIFFICULTIES[difficulty];
    const civKeys = Object.keys(CIVS);
    const botCiv = civKeys[(Math.random() * civKeys.length) | 0];
    const seed = this._findConnectedSeed();
    this._start(seed, [playerCiv, botCiv], { localPlayer: 0 });

    // bot handicap/bonus tuning
    const bot = this.players[1];
    bot.isBot = true;
    bot.gatherMult = diff.gatherMult;
    bot.res.food += diff.bonusRes;
    bot.res.wood += diff.bonusRes;
    bot.res.gold += diff.bonusRes / 2 | 0;
    AI.init(diff);
  },

  // Online 1v1. Host and guest call this with the SAME seed and civs; only
  // localPlayer differs (host = 0, guest = 1). No AI runs online.
  initOnline(seed, civs, localPlayer, isHost) {
    this._start(seed, civs, { localPlayer, online: true, isHost });
  },

  get isGuest() { return this.isOnline && !this.isHost; },

  // guest per-frame: no simulation — just smooth toward networked targets,
  // decay effects, and recompute our own fog. State comes from the host.
  updateGuest(dt) {
    if (this.over) return;
    this.time += dt; // smoothed between snapshots; snapped on each state msg
    const k = Math.min(1, dt * 12);
    for (const u of this.units) {
      if (u.tx === undefined) continue;
      u.x += (u.tx - u.x) * k;
      u.y += (u.ty - u.y) * k;
      if (u._netMoving) u.animT += dt;
    }
    // move projectiles toward their aim so they fly smoothly between snapshots
    for (const p of this.projectiles) {
      const d = Math.hypot(p.tx - p.x, p.ty - p.y);
      if (d > 0.01) {
        const step = Math.min(d, p.speed * dt);
        p.x += (p.tx - p.x) / d * step;
        p.y += (p.ty - p.y) / d * step;
      }
    }
    for (const im of this.impacts) im.t -= dt;
    for (const f of this.fx) f.t -= dt;
    this.impacts = this.impacts.filter(im => im.t > 0);
    this.fx = this.fx.filter(f => f.t > 0);
    this.fogT -= dt;
    if (this.fogT <= 0) { this.fogT = CFG.FOG_REFRESH; this.computeFog(); }
  },

  _endMatch(winner) {
    this.over = true; this.winner = winner;
    if (this.isOnline && this.isHost) Net.send({ t: 'over', winner });
    UI.showEnd(winner === this.localPlayer);
  },

  townCenter(owner) {
    return this.buildings.find(b => b.owner === owner && b.key === 'towncenter' && !b.dead);
  },

  // lookup a unit or building by its (network-consistent) id
  entityById(id) {
    for (const u of this.units) if (u.id === id) return u;
    for (const b of this.buildings) if (b.id === id) return b;
    return null;
  },

  addUnit(owner, key, x, y) {
    const u = new Unit(owner, key, x, y);
    this.units.push(u);
    return u;
  },

  // Place a construction site (pays the cost). Returns the building or null.
  placeBuilding(owner, key, x, y) {
    const def = BUILDINGS[key];
    const cost = buildingCost(this.players[owner].civ, key);
    if (!GameMap.canPlaceBuilding(x, y, def.size)) {
      if (owner === this.localPlayer) UI.toast("Can't build there");
      return null;
    }
    if (!this.canAfford(owner, cost)) {
      if (owner === this.localPlayer) UI.toast('Not enough resources');
      return null;
    }
    this.pay(owner, cost);
    const b = new Building(owner, key, x, y, false);
    this.buildings.push(b);
    return b;
  },

  canAfford(owner, cost) {
    const r = this.players[owner].res;
    for (const k in cost) if ((r[k] || 0) < cost[k]) return false;
    return true;
  },
  pay(owner, cost) {
    const r = this.players[owner].res;
    for (const k in cost) r[k] -= cost[k];
  },

  popUsed(owner) {
    let n = 0;
    for (const u of this.units) {
      if (u.owner === owner && !u.dead) n += u.stat.pop;
    }
    for (const b of this.buildings) {
      if (b.owner !== owner || b.dead) continue;
      for (const k of b.queue) n += unitStat(this.players[owner].civ, k).pop;
    }
    return n;
  },

  addFx(type, x, y, dur) {
    if (this.fx.length >= 150) return;
    this.fx.push({ type, x, y, dur, t: dur, seed: Math.random() * 6.28 });
  },

  marketTrade(owner, action, resKey) {
    const rates = marketRates(this.players[owner].civ);
    const r = this.players[owner].res;
    if (action === 'sell') {
      if (r[resKey] < rates.lot) { if (owner === this.localPlayer) UI.toast('Not enough ' + resKey); return; }
      r[resKey] -= rates.lot;
      r.gold += rates.sellGets;
    } else {
      if (r.gold < rates.buyCosts) { if (owner === this.localPlayer) UI.toast('Not enough gold'); return; }
      r.gold -= rates.buyCosts;
      r[resKey] += rates.lot;
    }
  },

  update(dt) {
    if (!this.started || this.over || this.paused) return;
    this.time += dt;

    for (const u of this.units) u.update(dt);
    for (const b of this.buildings) b.update(dt);
    for (const p of this.projectiles) p.update(dt);
    for (const im of this.impacts) im.t -= dt;
    for (const f of this.fx) f.t -= dt;

    resolveUnitCollisions();
    if (!this.isOnline) AI.update(dt);

    // sweep the dead
    for (const u of this.units) {
      if (u.dead) Input.selection.delete(u);
    }
    this.units = this.units.filter(u => !u.dead);
    this.buildings = this.buildings.filter(b => {
      if (b.dead) Input.selection.delete(b);
      return !b.dead;
    });
    this.projectiles = this.projectiles.filter(p => !p.dead);
    this.impacts = this.impacts.filter(im => im.t > 0);
    this.fx = this.fx.filter(f => f.t > 0);

    // fog of war (human player only — the bot peeks, like old-school AI)
    this.fogT -= dt;
    if (this.fogT <= 0) { this.fogT = CFG.FOG_REFRESH; this.computeFog(); }

    // victory: destroy the enemy Town Hall
    if (!this.townCenter(1)) this._endMatch(0);
    else if (!this.townCenter(0)) this._endMatch(1);
  },

  computeFog() {
    const N = GameMap.size, fog = this.fog;
    for (let i = 0; i < fog.length; i++) if (fog[i] === 2) fog[i] = 1;
    const reveal = (cx, cy, r) => {
      const r2 = r * r;
      const x0 = Math.max(0, (cx - r) | 0), x1 = Math.min(N - 1, (cx + r) | 0);
      const y0 = Math.max(0, (cy - r) | 0), y1 = Math.min(N - 1, (cy + r) | 0);
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
          if (dx * dx + dy * dy <= r2) fog[y * N + x] = 2;
        }
      }
    };
    for (const u of this.units) {
      if (u.owner === this.localPlayer && !u.dead) reveal(u.x, u.y, u.stat.sight);
    }
    for (const b of this.buildings) {
      if (b.owner === this.localPlayer && !b.dead) reveal(b.cx, b.cy, b.def.sight || 5);
    }
  },

  fogAt(x, y) {
    if (!GameMap.inBounds(x | 0, y | 0)) return 0;
    return this.fog[(y | 0) * GameMap.size + (x | 0)];
  },
};
