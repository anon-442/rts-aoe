// ============================================================
// AGE OF PIXELS — boot, main menu, game loop
// ============================================================

(function () {
  let selectedCiv = 'english';
  let selectedDiff = 'normal';
  let tutorialOn = true;
  let remoteCiv = null;      // the opponent's civ, learned over the network
  let netConnected = false;  // data channel open in the current lobby session

  function buildMenu() {
    const civRow = document.getElementById('civ-row');
    for (const key in CIVS) {
      const civ = CIVS[key];
      const card = document.createElement('div');
      card.className = 'civcard' + (key === selectedCiv ? ' selected' : '');
      card.dataset.civ = key;

      const img = Sprites.unit(civ.icon, 0, false);
      const c = document.createElement('canvas');
      c.width = img.width; c.height = img.height;
      c.getContext('2d').drawImage(img, 0, 0);
      card.appendChild(c);

      const h = document.createElement('h3');
      h.textContent = civ.name;
      card.appendChild(h);

      for (const perk of civ.perks) {
        const p = document.createElement('p');
        p.textContent = perk;
        card.appendChild(p);
      }
      card.addEventListener('click', () => {
        selectedCiv = key;
        document.querySelectorAll('.civcard').forEach(el =>
          el.classList.toggle('selected', el.dataset.civ === key));
      });
      civRow.appendChild(card);
    }

    const diffRow = document.getElementById('diff-row');
    for (const key in DIFFICULTIES) {
      const b = document.createElement('button');
      b.className = 'diffbtn' + (key === selectedDiff ? ' selected' : '');
      b.dataset.diff = key;
      b.textContent = DIFFICULTIES[key].name;
      b.addEventListener('click', () => {
        selectedDiff = key;
        document.querySelectorAll('.diffbtn').forEach(el =>
          el.classList.toggle('selected', el.dataset.diff === key));
      });
      diffRow.appendChild(b);
    }

    // tutorial toggle (defaults OFF once completed)
    tutorialOn = !Tutorial.wasCompleted();
    const tut = document.getElementById('tut-toggle');
    const renderTut = () => { tut.textContent = 'Tutorial: ' + (tutorialOn ? 'ON' : 'OFF'); tut.classList.toggle('selected', tutorialOn); };
    renderTut();
    tut.addEventListener('click', () => { tutorialOn = !tutorialOn; renderTut(); });

    document.getElementById('btn-play').addEventListener('click', startGame);
    setupLobby();
  }

  // ---- Online lobby (Phase 0: connect · Phase 1: sync the same match) ----
  function setupLobby() {
    const menu = document.getElementById('menu');
    const lobby = document.getElementById('lobby');
    const statusEl = document.getElementById('lob-status');
    const codeEl = document.getElementById('lob-code');
    const input = document.getElementById('lob-input');
    const startBtn = document.getElementById('lob-start');
    const setStatus = (t) => { statusEl.textContent = t; };

    // the host can launch once the guest is connected and its civ is known
    const maybeShowStart = () => {
      if (Net.isHost && netConnected && remoteCiv) {
        startBtn.classList.remove('hidden');
        setStatus('Friend connected (' + CIVS[remoteCiv].name + '). Press Start when ready!');
      }
    };

    Net.on('Status', setStatus);
    Net.on('Ready', (code) => {
      codeEl.textContent = code;
      codeEl.classList.remove('hidden');
      setStatus('Share this code with your friend. Waiting for them to join…');
    });
    Net.on('Open', () => {
      netConnected = true;
      Net.send({ t: 'civ', civ: selectedCiv }); // tell the other player our civ
      if (!Net.isHost) setStatus('Connected! ✓  Waiting for the host to start the match…');
      maybeShowStart();
    });
    Net.on('Message', (msg) => {
      if (!msg) return;
      if (msg.t === 'civ') { remoteCiv = msg.civ; maybeShowStart(); }
      else if (msg.t === 'start') { launchOnline(msg.seed, msg.civs, 1, false); }
      else if (msg.t === 'state') { Sync.apply(msg); }              // guest: world update
      else if (msg.t === 'cmd' && Game.isHost) { Commands.exec(msg.cmd, 1); } // host: run guest order
      else if (msg.t === 'res') { GameMap.removeById(msg.id); }     // guest: node exhausted
      else if (msg.t === 'over' && !Game.over) {                    // guest: match ended
        Game.over = true; UI.showEnd(msg.winner === Game.localPlayer);
      }
    });
    Net.on('Close', () => {
      netConnected = false;
      startBtn.classList.add('hidden');
      if (Game.started && !Game.over) {          // dropped mid-match
        Game.over = true;
        UI.showEnd(true, { win: true, title: 'OPPONENT LEFT',
          msg: 'Your friend disconnected — the match ended.' });
      } else {
        setStatus('Your friend disconnected.');  // still in the lobby
      }
    });

    document.getElementById('btn-online').addEventListener('click', () => {
      menu.classList.add('hidden');
      lobby.classList.remove('hidden');
      setStatus(''); codeEl.classList.add('hidden'); startBtn.classList.add('hidden');
      input.value = ''; remoteCiv = null; netConnected = false;
    });
    document.getElementById('lob-back').addEventListener('click', () => {
      Net.disconnect();
      lobby.classList.add('hidden');
      menu.classList.remove('hidden');
      startBtn.classList.add('hidden'); remoteCiv = null; netConnected = false;
    });
    document.getElementById('lob-create').addEventListener('click', () => Net.host());
    document.getElementById('lob-join').addEventListener('click', () => Net.join(input.value));
    startBtn.addEventListener('click', () => {
      const civs = [selectedCiv, remoteCiv];        // [host, guest]
      const seed = Game._findConnectedSeed();
      Net.send({ t: 'start', seed, civs });
      launchOnline(seed, civs, 0, true);
    });
    // let the host copy the code with one click
    codeEl.addEventListener('click', () => {
      if (navigator.clipboard) navigator.clipboard.writeText(codeEl.textContent).catch(() => {});
    });
    input.addEventListener('input', () => {
      input.value = input.value.toUpperCase().replace(/[^0-9A-Z]/g, '');
    });
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') Net.join(input.value); });
  }

  // Shared "drop into the game view" used by both single-player and online.
  function enterGame(matchup) {
    document.getElementById('menu').classList.add('hidden');
    document.getElementById('lobby').classList.add('hidden');
    document.getElementById('hud').classList.remove('hidden');
    document.getElementById('endscreen').classList.add('hidden');
    UI.els.matchup.textContent = matchup;
    Input.selection.clear();
    const tc = Game.townCenter(Game.localPlayer);
    if (tc) Input.centerOn(tc.cx, tc.cy);
    UI.refreshPanel();
  }

  function startGame() {
    Game.init(selectedCiv, selectedDiff);
    const botCiv = CIVS[Game.players[1].civ].name;
    enterGame(CIVS[selectedCiv].name + ' vs ' + botCiv + ' (Bot · ' +
      DIFFICULTIES[selectedDiff].name + ')');
    Tutorial.start(tutorialOn);
    UI.toast('Destroy the enemy Town Hall to win!');
  }

  // Online: host and guest build the identical map from the shared seed.
  // The host simulates and streams state; the guest applies it (Phase 2a).
  function launchOnline(seed, civs, localPlayer, isHost) {
    Game.initOnline(seed, civs, localPlayer, isHost);
    const me = CIVS[civs[localPlayer]].name, opp = CIVS[civs[1 - localPlayer]].name;
    enterGame(me + ' vs ' + opp + ' (Online)');
    UI.toast(isHost
      ? 'Match live! Your friend can watch — their controls come next (Phase 2b).'
      : 'Watching the live match — your controls arrive next (Phase 2b).');
  }

  function resize() {
    const c = document.getElementById('game');
    c.width = window.innerWidth;
    c.height = window.innerHeight;
  }

  // ---- simulation step (driven by the background-proof ticker below) ----
  let simLast = performance.now();
  function stepSim() {
    const now = performance.now();
    let dt = (now - simLast) / 1000;
    simLast = now;
    if (dt > 0.1) dt = 0.1;              // clamp big catch-up gaps
    if (!Game.started || Game.over) return;
    if (Game.isGuest) {
      Game.updateGuest(dt);             // guest: interpolate host state, no sim
    } else {
      Game.update(dt);                  // host / single-player: authoritative sim
      if (Game.isHost) Sync.hostTick(dt);
    }
  }

  // Background windows freeze requestAnimationFrame, which would stall the
  // host's simulation whenever its window isn't focused (e.g. two windows on
  // one PC). A Web Worker timer keeps firing regardless of focus, so we step
  // the sim from there and let rAF handle only rendering. Everything still
  // runs on the main thread — the worker just posts ticks.
  let simWorker = null;
  function startTicker() {
    try {
      const src = 'let h=0;onmessage=function(e){clearInterval(h);' +
        'if(e.data!=="stop")h=setInterval(function(){postMessage(0)},e.data);};';
      simWorker = new Worker(URL.createObjectURL(new Blob([src], { type: 'application/javascript' })));
      simWorker.onmessage = stepSim;
      simWorker.postMessage(16);         // ~60 ticks/sec, even in the background
    } catch (err) {
      setInterval(stepSim, 16);          // fallback (throttled in bg, but works)
    }
  }

  // ---- render loop (rAF): visuals + local input only; sim runs on the ticker ----
  let rLast = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - rLast) / 1000);
    rLast = now;
    if (Game.started) {
      Input.update(dt);
      UI.update(dt);
      Tutorial.update(dt);
    }
    Renderer.draw();
    requestAnimationFrame(frame);
  }

  window.addEventListener('resize', resize);
  window.addEventListener('DOMContentLoaded', () => {
    resize();
    const canvas = document.getElementById('game');
    Renderer.init(canvas);
    Input.init(canvas);
    UI.init();
    Tutorial.init();
    buildMenu();
    startTicker();
    requestAnimationFrame(frame);
  });
})();
