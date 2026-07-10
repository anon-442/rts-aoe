// ============================================================
// AGE OF PIXELS — host→guest state streaming (online Phase 2a)
// The host is authoritative: it runs the real simulation and broadcasts
// a compact snapshot ~15x/s. The guest doesn't simulate — it applies the
// snapshot onto its Game and interpolates entity positions for smoothness.
// ============================================================

const Sync = (() => {
  const SNAP_HZ = 15;
  let acc = 0;

  // ---- host: build a compact snapshot of the whole world ----
  function serialize() {
    const g = Game;
    return {
      t: 'state',
      time: +g.time.toFixed(2),
      res: g.players.map(p => [p.res.food | 0, p.res.wood | 0, p.res.gold | 0]),
      rally: g.players.map(p => p.rally ? [+p.rally.x.toFixed(2), +p.rally.y.toFixed(2)] : 0),
      units: g.units.map(u => [
        u.id, u.owner, u.key,
        Math.round(u.x * 100), Math.round(u.y * 100),
        Math.round(u.hp), u.flip ? 1 : 0,
        (u.path || u.state === 'move' || u.state === 'trade') ? 1 : 0,
      ]),
      builds: g.buildings.map(b => [
        b.id, b.owner, b.key, b.x, b.y,
        Math.round(b.hp), b.done ? 1 : 0, +b.progress.toFixed(2),
        b.queue.slice(), b.rally ? [+b.rally.x.toFixed(2), +b.rally.y.toFixed(2)] : 0,
      ]),
      // projectiles are cosmetic on the guest — send position + aim point
      proj: g.projectiles.map(p => {
        const stone = p.type === 'stone';
        const live = p.target && !p.target.dead;
        const ax = stone ? p.tx : (live ? entityX(p.target) : p.x);
        const ay = stone ? p.ty : (live ? entityY(p.target) : p.y);
        return [stone ? 1 : 0,
          Math.round(p.x * 100), Math.round(p.y * 100),
          Math.round(ax * 100), Math.round(ay * 100),
          Math.round(p.startX * 100), Math.round(p.startY * 100)];
      }),
    };
  }

  // host: called each frame; emits a snapshot at SNAP_HZ
  function hostTick(dt) {
    acc += dt;
    if (acc >= 1 / SNAP_HZ) { acc = 0; Net.send(serialize()); }
  }

  // ---- guest: reconcile local Game with a received snapshot ----
  function apply(s) {
    const g = Game;
    g.time = s.time;

    for (let p = 0; p < 2; p++) {
      const r = g.players[p].res, rr = s.res[p];
      r.food = rr[0]; r.wood = rr[1]; r.gold = rr[2];
      g.players[p].rally = s.rally[p] ? { x: s.rally[p][0], y: s.rally[p][1] } : null;
    }

    // units: update-or-create by id, then drop those no longer present
    const byId = new Map(g.units.map(u => [u.id, u]));
    const seen = new Set();
    for (const a of s.units) {
      const id = a[0], owner = a[1], key = a[2];
      const nx = a[3] / 100, ny = a[4] / 100;
      seen.add(id);
      let u = byId.get(id);
      if (!u) { u = new Unit(owner, key, nx, ny); u.id = id; g.units.push(u); }
      u.owner = owner; u.hp = a[5]; u.flip = !!a[6];
      u.tx = nx; u.ty = ny;               // interpolation target
      u._netMoving = !!a[7];
    }
    for (const u of g.units) if (!seen.has(u.id)) { u.dead = true; Input.selection.delete(u); }
    g.units = g.units.filter(u => !u.dead);

    // buildings
    const bById = new Map(g.buildings.map(b => [b.id, b]));
    const seenB = new Set();
    for (const a of s.builds) {
      const id = a[0], owner = a[1], key = a[2], x = a[3], y = a[4];
      seenB.add(id);
      let b = bById.get(id);
      if (!b) { b = new Building(owner, key, x, y, a[6] === 1); b.id = id; g.buildings.push(b); }
      b.owner = owner; b.hp = a[5]; b.done = a[6] === 1; b.progress = a[7];
      b.queue = a[8].slice();
      b.rally = a[9] ? { x: a[9][0], y: a[9][1] } : null;
    }
    for (const b of g.buildings) {
      if (seenB.has(b.id)) continue;
      if (b.key !== 'farm') GameMap.setBlockedRect(b.x, b.y, b.size, 0); // unblock razed tiles
      Game.addFx('death', b.cx, b.cy, 0.7);
      b.dead = true; Input.selection.delete(b);
    }
    g.buildings = g.buildings.filter(b => !b.dead);

    // projectiles: render-only puppets, interpolated toward their aim point
    g.projectiles = (s.proj || []).map(a => ({
      type: a[0] ? 'stone' : 'arrow',
      x: a[1] / 100, y: a[2] / 100, tx: a[3] / 100, ty: a[4] / 100,
      startX: a[5] / 100, startY: a[6] / 100,
      speed: a[0] ? 5 : 12, target: null,
    }));
  }

  return { serialize, hostTick, apply };
})();
