// ============================================================
// AGE OF PIXELS — networking (PeerJS / WebRTC) for online 1v1
// Phase 0: open a peer-to-peer data channel between two players.
// Host authoritative model: later the host simulates and the guest
// sends inputs + renders the state it receives.
// ============================================================

const Net = (() => {
  const PREFIX = 'aop1-';        // namespace on the shared PeerJS broker
  const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; // no ambiguous 0/O/1/I
  const PROTO = 1;               // handshake version — both builds must match

  const state = {
    peer: null,
    conn: null,
    isHost: false,
    connected: false,
    code: null,
  };

  // callbacks the lobby / game layer plugs into (set via Net.on('Open', fn) …)
  const cb = {};

  function fire(name, arg) { if (cb['on' + name]) cb['on' + name](arg); }
  function status(t) { fire('Status', t); }

  function genCode() {
    let s = '';
    for (let i = 0; i < 5; i++) s += ALPHABET[(Math.random() * ALPHABET.length) | 0];
    return s;
  }

  function ensureLib() {
    if (typeof Peer === 'undefined') {
      status('PeerJS failed to load — check your internet connection.');
      return false;
    }
    return true;
  }

  // wire up a DataConnection (same on host and guest sides)
  function bind(conn) {
    state.conn = conn;
    conn.on('open', () => conn.send({ t: 'hello', proto: PROTO }));
    conn.on('data', (msg) => {
      if (msg && msg.t === 'hello') {
        if (msg.proto !== PROTO) {
          status('Version mismatch — both players need the same game build.');
          disconnect();
          return;
        }
        state.connected = true;
        status('Connected!');
        fire('Open');
        return;
      }
      fire('Message', msg);
    });
    conn.on('close', () => { state.connected = false; status('Disconnected.'); fire('Close'); });
    conn.on('error', (e) => { status('Connection error.'); fire('Error', e); });
  }

  function host() {
    if (!ensureLib()) return;
    state.isHost = true;
    state.code = genCode();
    status('Creating room…');
    state.peer = new Peer(PREFIX + state.code.toLowerCase());
    state.peer.on('open', () => fire('Ready', state.code));
    state.peer.on('connection', (conn) => { status('Friend joining…'); bind(conn); });
    state.peer.on('error', onPeerError);
  }

  function join(code) {
    if (!ensureLib()) return;
    code = (code || '').trim().toUpperCase();
    if (code.length !== 5) { status('Enter the 5-character code.'); return; }
    state.isHost = false;
    state.code = code;
    status('Connecting…');
    state.peer = new Peer();
    state.peer.on('open', () => bind(state.peer.connect(PREFIX + code.toLowerCase(), { reliable: true })));
    state.peer.on('error', onPeerError);
  }

  function onPeerError(e) {
    const t = e && e.type;
    if (t === 'peer-unavailable') status('No room found with that code.');
    else if (t === 'unavailable-id') status('That code is taken — create a new room.');
    else status('Network error (' + (t || 'unknown') + ').');
    fire('Error', e);
  }

  function send(msg) { if (state.conn && state.connected) state.conn.send(msg); }

  function disconnect() {
    try { if (state.conn) state.conn.close(); } catch (e) { /* ignore */ }
    try { if (state.peer) state.peer.destroy(); } catch (e) { /* ignore */ }
    state.conn = null; state.peer = null; state.connected = false;
  }

  return {
    host, join, send, disconnect,
    on(name, fn) { cb['on' + name] = fn; },   // Open, Message, Close, Error, Status, Ready
    get isHost() { return state.isHost; },
    get connected() { return state.connected; },
    get code() { return state.code; },
  };
})();
