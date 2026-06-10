// ============================================================
// AGE OF PIXELS — map generation & tile queries
// Point-symmetric map: every resource near player 0's corner is
// mirrored for player 1, so both sides start fair.
// ============================================================

const GameMap = {
  size: CFG.MAP_SIZE,
  terrainVariant: null, // Uint8 per tile: grass variant 0..2
  blocked: null,        // Uint8 per tile: 1 = not walkable
  resources: [],        // {id, type:'tree'|'gold'|'berry', x, y, amount}
  resGrid: null,        // tile index -> resource (or undefined)
  startPositions: [{ x: 7, y: 7 }, { x: 39, y: 39 }],

  idx(x, y) { return y * this.size + x; },
  inBounds(x, y) { return x >= 0 && y >= 0 && x < this.size && y < this.size; },
  isBlocked(x, y) { return !this.inBounds(x, y) || this.blocked[this.idx(x, y)] === 1; },
  resourceAt(x, y) { return this.resGrid[this.idx(x, y)]; },

  generate() {
    const N = this.size;
    this.terrainVariant = new Uint8Array(N * N);
    this.decor = new Uint8Array(N * N);   // 0 none, 1 flowers, 2 grass tuft, 3 pebbles
    this.blocked = new Uint8Array(N * N);
    this.resources = [];
    this.resGrid = new Array(N * N);
    let nextId = 1;

    // pseudo-noise shading: large light/dark grass patches instead of uniform green
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const n = Math.sin(x * 0.31 + 1.7) + Math.cos(y * 0.27 + 0.5) +
                  Math.sin((x + y) * 0.13) + Math.sin(x * 0.71 + y * 0.53) * 0.5;
        let shade = Math.round((n + 3) / 6 * 3 + (Math.random() - 0.5) * 0.7);
        shade = Math.max(0, Math.min(3, shade));
        this.terrainVariant[this.idx(x, y)] = shade * 2 + ((Math.random() * 2) | 0); // 0..7
        const r = Math.random();
        this.decor[this.idx(x, y)] = r < 0.045 ? 1 : r < 0.10 ? 2 : r < 0.13 ? 3 : 0;
      }
    }

    const mirror = (x, y) => ({ x: N - 1 - x, y: N - 1 - y });

    const place = (type, x, y, amount) => {
      if (!this.inBounds(x, y) || this.isBlocked(x, y)) return;
      // keep clear of both start areas
      for (const sp of this.startPositions) {
        if (Math.abs(x - sp.x) <= 3 && Math.abs(y - sp.y) <= 3) return;
      }
      const r = { id: nextId++, type, x, y, amount };
      this.resources.push(r);
      this.resGrid[this.idx(x, y)] = r;
      this.blocked[this.idx(x, y)] = 1;
    };

    // mirrored placement helper
    const placeSym = (type, x, y, amount) => {
      place(type, x, y, amount);
      const m = mirror(x, y);
      place(type, m.x, m.y, amount);
    };

    // --- vital resources FIRST so forests can never wall them in ---
    // berries (food)
    for (const [bx, by] of [[12, 5], [12, 6], [13, 5], [13, 6], [5, 12], [6, 12]]) {
      placeSym('berry', bx, by, 150);
    }
    // gold cluster
    for (const [gx, gy] of [[15, 11], [16, 11], [15, 12], [16, 12]]) {
      placeSym('gold', gx, gy, 600);
    }
    // contested center gold (the strategic prize)
    const c = (N / 2) | 0;
    for (const [gx, gy] of [[c - 1, c - 1], [c, c - 1], [c - 1, c], [c, c]]) {
      place('gold', gx, gy, 800);
    }

    // keep a breathing ring around berries & gold free of trees
    const protectedTiles = new Set();
    for (const r of this.resources) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (this.resGrid[this.idx(r.x, r.y)] === r && (dx || dy)) {
            protectedTiles.add(this.idx(r.x + dx, r.y + dy));
          }
        }
      }
    }
    const placeTree = (x, y) => {
      if (!this.inBounds(x, y) || protectedTiles.has(this.idx(x, y))) return;
      place('tree', x, y, 75);
    };
    const placeTreeSym = (x, y) => {
      placeTree(x, y);
      const m = mirror(x, y);
      placeTree(m.x, m.y);
    };

    // --- forests: a few blobs per half, mirrored ---
    const blob = (cx, cy, count) => {
      for (let i = 0; i < count; i++) {
        const x = cx + ((Math.random() * 7) | 0) - 3;
        const y = cy + ((Math.random() * 7) | 0) - 3;
        placeTreeSym(x, y);
      }
    };
    blob(14, 4, 14);
    blob(4, 16, 14);
    blob(20, 12, 10);
    blob(10, 28, 12);
    blob(30, 6, 12);

    // a personal mini-forest right next to base
    for (const [tx, ty] of [[3, 3], [4, 2], [2, 4], [3, 2], [2, 3], [4, 3], [2, 2]]) {
      placeTreeSym(tx, ty);
    }

    // --- scattered lone trees, mirrored ---
    for (let i = 0; i < 26; i++) {
      const x = (Math.random() * N) | 0, y = (Math.random() * (N / 2)) | 0;
      placeTreeSym(x, y);
    }
  },

  // Called when a resource is exhausted
  removeResource(r) {
    const i = this.resources.indexOf(r);
    if (i >= 0) this.resources.splice(i, 1);
    this.resGrid[this.idx(r.x, r.y)] = undefined;
    this.blocked[this.idx(r.x, r.y)] = 0;
    if (r.type === 'tree') {
      Game.stumps.push({ x: r.x, y: r.y });
      if (Game.stumps.length > 60) Game.stumps.shift();
    }
  },

  // Find the nearest resource of a type around (x, y), within maxDist
  nearestResource(type, x, y, maxDist = 10) {
    let best = null, bestD = maxDist * maxDist;
    for (const r of this.resources) {
      if (r.type !== type) continue;
      if (r.unreachableUntil && r.unreachableUntil > Game.time) continue;
      const d = (r.x - x) * (r.x - x) + (r.y - y) * (r.y - y);
      if (d < bestD) { bestD = d; best = r; }
    }
    return best;
  },

  setBlockedRect(x, y, size, val) {
    for (let dy = 0; dy < size; dy++) {
      for (let dx = 0; dx < size; dx++) {
        if (this.inBounds(x + dx, y + dy)) this.blocked[this.idx(x + dx, y + dy)] = val;
      }
    }
  },

  // Is a size x size building footprint placeable at (x, y)?
  canPlaceBuilding(x, y, size) {
    for (let dy = 0; dy < size; dy++) {
      for (let dx = 0; dx < size; dx++) {
        if (this.isBlocked(x + dx, y + dy)) return false;
        // don't allow building on top of units
        for (const u of Game.units) {
          if ((u.x | 0) === x + dx && (u.y | 0) === y + dy) return false;
        }
      }
    }
    // farms are walkable, so check building footprints explicitly
    for (const b of Game.buildings) {
      if (b.dead) continue;
      if (x < b.x + b.size && x + size > b.x && y < b.y + b.size && y + size > b.y) return false;
    }
    return true;
  },

  // Spiral-search the nearest free tile around (x, y)
  findFreeTile(x, y, maxR = 8) {
    if (!this.isBlocked(x, y)) return { x, y };
    for (let r = 1; r <= maxR; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          if (!this.isBlocked(x + dx, y + dy)) return { x: x + dx, y: y + dy };
        }
      }
    }
    return null;
  },
};
