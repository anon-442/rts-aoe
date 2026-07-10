// ============================================================
// AGE OF PIXELS — player commands (online Phase 2b)
// Every player action becomes a small serializable command. The host and
// single-player execute it locally; the guest sends it to the host, which
// executes it on the guest's behalf (host stays authoritative). exec()
// re-checks ownership so a guest can only ever command its own units.
// ============================================================

const Commands = (() => {
  // issue a command from the LOCAL player
  function issue(cmd) {
    if (Game.isGuest) Net.send({ t: 'cmd', cmd });   // guest → host
    else exec(cmd, Game.localPlayer);                // host / single-player
  }

  // rebuild the {kind, e} "picked target" from a serialized {id, kind}
  function resolvePick(pick) {
    if (!pick) return null;
    if (pick.kind === 'resource') {
      const r = GameMap.resources.find(x => x.id === pick.id);
      return r ? { kind: 'resource', e: r } : null;
    }
    const e = Game.entityById(pick.id);
    return e ? { kind: pick.kind, e } : null;
  }

  // run a command for `owner` on the authoritative game state
  function exec(cmd, owner) {
    switch (cmd.c) {
      case 'order': {
        const units = cmd.ids.map(id => Game.entityById(id))
          .filter(e => e instanceof Unit && e.owner === owner && !e.dead);
        if (units.length) dispatchCommand(units, cmd.x, cmd.y, resolvePick(cmd.pick));
        break;
      }
      case 'rally': {
        if (cmd.town) {
          const b = Game.entityById(cmd.id);
          if (b instanceof Building && b.owner === owner) b.rally = { x: cmd.x, y: cmd.y };
        } else {
          Game.players[owner].rally = { x: cmd.x, y: cmd.y };
        }
        break;
      }
      case 'place': {
        const b = Game.placeBuilding(owner, cmd.key, cmd.tx, cmd.ty);
        if (b) {
          for (const id of cmd.ids || []) {
            const v = Game.entityById(id);
            if (v instanceof Unit && v.owner === owner && v.stat.isVillager) v.orderBuild(b);
          }
        }
        break;
      }
      case 'train': {
        const b = Game.entityById(cmd.id);
        if (b instanceof Building && b.owner === owner && b.def.trains) b.trainUnit(cmd.key);
        break;
      }
    }
  }

  return { issue, exec };
})();
