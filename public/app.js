const GAMES = [
  ['Minecraft', '⛏️'], ['Fortnite', '🔫'], ['Roblox', '🧱'], ['League of Legends', '⚔️'],
  ['Valorant', '🎯'], ['Counter-Strike 2', '💣'], ['Call of Duty: Warzone', '🪖'], ['Apex Legends', '🏹'],
  ['Overwatch 2', '🛡️'], ['Dota 2', '🧙'], ['Rocket League', '🚗'], ['EA FC', '⚽'],
  ['GTA V Online', '🚓'], ['Among Us', '👾'], ['PUBG', '🪂'], ['Rainbow Six Siege', '🏠'],
  ['World of Warcraft', '🐉'], ['Brawl Stars', '⭐'], ['Clash Royale', '👑'], ['Genshin Impact', '🌸'],
  ['Fall Guys', '🫘'], ['Destiny 2', '🌌'], ['Rust', '🪓'], ['Dead by Daylight', '🔪'],
  ['Terraria', '🌳'], ['Stardew Valley', '🌾'], ['Sea of Thieves', '🏴‍☠️'], ['Hearthstone', '🃏'],
  ['NBA 2K', '🏀'], ['Lethal Company', '👷'], ['Helldivers 2', '🚀'], ['Marvel Rivals', '🦸'],
];
const ICE = [{ urls: 'stun:stun.l.google.com:19302' }];

const $ = id => document.getElementById(id);
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
  del(k) { try { localStorage.removeItem(k); } catch {} },
};
const state = { session: store.get('auth'), account: null, game: null, me: null, token: null, myName: '', players: [], chats: {}, unread: {}, current: null, es: null };

function show(screen) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  $('screen-' + screen).classList.add('active');
}
async function api(path, body) {
  const r = await fetch('/api/' + path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: state.me, token: state.token, ...body }),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || 'שגיאה');
  return data;
}

// ---------- מסך 1 ----------
$('btn-start').onclick = async () => {
  if (await loadAccount()) goGames();
  else showLogin();
};
function goGames() {
  $('acct-label').textContent = state.account.label;
  renderGames(); show('games'); $('game-search').focus();
}

// ---------- התחברות עם שם משתמש וסיסמה ----------
async function post(path, body) {
  const r = await fetch('/api/' + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(data.error || 'שגיאה בחיבור לשרת'); e.status = r.status; throw e; }
  return data;
}
async function loadAccount() {
  if (!state.session) return false;
  try { state.account = await post('me', { session: state.session }); return true; }
  catch (e) { if (e.status === 401) { state.session = null; store.del('auth'); } return false; }
}
let registering = false;
function showLogin() {
  setLoginMode(false);
  $('login-error').textContent = '';
  show('login');
  $('username').focus();
}
function setLoginMode(reg) {
  registering = reg;
  $('login-title').textContent = reg ? 'הרשמה' : 'התחברות';
  $('login-sub').textContent = reg ? 'בחר שם משתמש וסיסמה לאתר. השיחות והנתונים שלך יישמרו בחשבון.' : 'התחבר כדי שהשיחות והנתונים שלך יישמרו';
  $('login-submit').textContent = reg ? 'הירשם' : 'התחבר';
  $('login-toggle').textContent = reg ? 'כבר יש לך חשבון? התחבר' : 'אין לך חשבון? הירשם';
  $('password').autocomplete = reg ? 'new-password' : 'current-password';
  $('username-hint').classList.toggle('hidden', !reg);
}
// ---------- כניסה עם Google ----------
let googleClientId = '';
fetch('/api/config').then(r => r.json()).then(c => { googleClientId = c.googleClientId || ''; setupGoogle(); }).catch(() => {});
function setupGoogle(tries = 0) {
  if (!googleClientId) return;
  if (!window.google?.accounts?.id) { if (tries < 50) setTimeout(() => setupGoogle(tries + 1), 200); return; }
  google.accounts.id.initialize({ client_id: googleClientId, callback: onGoogle });
  google.accounts.id.renderButton($('google-btn'), { theme: 'outline', size: 'large', text: 'continue_with', locale: 'he', width: 320 });
  $('google-area').classList.remove('hidden');
}
async function onGoogle(resp) {
  $('login-error').textContent = '';
  try {
    const data = await post('google', { credential: resp.credential });
    state.session = data.session;
    state.account = { label: data.label, google: data.google, profiles: data.profiles };
    store.set('auth', data.session);
    goGames();
  } catch (err) {
    $('login-error').textContent = err.message;
  }
}

$('login-toggle').onclick = () => { setLoginMode(!registering); $('login-error').textContent = ''; };
$('login-form').onsubmit = async e => {
  e.preventDefault();
  $('login-error').textContent = '';
  $('login-submit').disabled = true;
  try {
    const data = await post(registering ? 'register' : 'login', { username: $('username').value.trim(), password: $('password').value });
    state.session = data.session;
    state.account = { label: data.label, google: data.google, profiles: data.profiles };
    store.set('auth', data.session);
    $('password').value = '';
    goGames();
  } catch (err) {
    $('login-error').textContent = err.message;
  } finally {
    $('login-submit').disabled = false;
  }
};
$('btn-logout').onclick = async () => {
  await post('logout', { session: state.session }).catch(() => {});
  state.session = null; state.account = null;
  store.del('auth'); store.del('lastGame');
  window.google?.accounts?.id?.disableAutoSelect();
  showLogin();
};

// ---------- מסך 2 ----------
function renderGames(filter = '') {
  const list = $('games-list');
  list.innerHTML = '';
  GAMES.filter(([n]) => n.toLowerCase().includes(filter.toLowerCase())).forEach(([name, icon]) => {
    const d = document.createElement('div');
    d.className = 'game';
    d.innerHTML = `<span class="icon">${icon}</span>`;
    d.append(name);
    d.onclick = () => chooseGame(name);
    list.append(d);
  });
}
$('game-search').oninput = e => renderGames(e.target.value);

function chooseGame(name) {
  state.game = name;
  $('chosen-game').textContent = name;
  $('name-error').textContent = '';
  const prof = state.account?.profiles.find(p => p.game.toLowerCase() === name.toLowerCase());
  $('name-input').value = prof ? prof.name : '';
  show('name');
  $('name-input').focus();
}

// ---------- מסך 3 ----------
$('btn-back').onclick = () => show('games');
$('name-input').onkeydown = e => { if (e.key === 'Enter') join(); };
$('btn-join').onclick = () => join();

async function join(game = state.game, name = $('name-input').value.trim()) {
  if (!name) { $('name-error').textContent = 'צריך לכתוב שם משתמש'; return false; }
  try {
    const data = await post('join', { session: state.session, game, name });
    const prof = state.account.profiles.find(p => p.game.toLowerCase() === game.toLowerCase());
    if (prof) prof.name = data.name; else state.account.profiles.push({ game, name: data.name });
    store.set('lastGame', { game, name: data.name });
    Object.assign(state, { game, me: data.id, token: data.token, myName: data.name, chats: {}, unread: {}, current: null, players: [] });
    connect();
    $('lobby-game').textContent = game;
    $('my-name').textContent = data.name;
    $('chat-box').classList.add('hidden');
    $('chat-empty').classList.remove('hidden');
    show('lobby');
    return true;
  } catch (e) {
    if (e.status === 401) { store.del('auth'); state.session = null; showLogin(); return false; }
    $('name-error').textContent = e.message || 'שגיאה בחיבור לשרת';
    show('name');
    return false;
  }
}

// ---------- מסך 4 ----------
const readKey = other => 'read:' + state.me + ':' + other;

function connect() {
  if (state.es) state.es.close();
  const es = new EventSource(`/api/events?id=${state.me}&token=${state.token}`);
  state.es = es;
  es.addEventListener('history', e => {
    state.chats = {};
    state.unread = {};
    for (const m of JSON.parse(e.data)) addToChat(m, true);
    renderPlayers();
    if (state.current) renderMessages();
  });
  es.addEventListener('players', e => {
    state.players = JSON.parse(e.data);
    renderPlayers();
    // אם הצד השני התנתק באמצע שיחה קולית
    if (call && !state.players.find(p => p.id === call.peer && p.online)) endCall('השחקן התנתק');
  });
  es.addEventListener('message', e => { addToChat(JSON.parse(e.data), false); renderPlayers(); });
  es.addEventListener('cleared', e => {
    const other = JSON.parse(e.data).with;
    delete state.chats[other]; state.unread[other] = 0;
    if (state.current === other) renderMessages();
    renderPlayers();
  });
  es.addEventListener('signal', e => onSignal(JSON.parse(e.data)));
}

function addToChat(m, fromHistory) {
  const other = m.from === state.me ? m.to : m.from;
  (state.chats[other] ||= []).push(m);
  if (other === state.current) {
    store.set(readKey(other), m.time);
    if (!fromHistory) renderMessages();
  } else if (m.from !== state.me && m.time > (store.get(readKey(other)) || 0)) {
    state.unread[other] = (state.unread[other] || 0) + 1;
  }
}

function lastMsg(id) { const c = state.chats[id]; return c && c[c.length - 1]; }

function renderPlayers() {
  const ul = $('players');
  ul.innerHTML = '';
  // מחוברים קודם, ואחר כך לפי ההודעה האחרונה
  const list = [...state.players].sort((a, b) =>
    (b.online - a.online) || ((lastMsg(b.id)?.time || 0) - (lastMsg(a.id)?.time || 0)));
  $('no-players').classList.toggle('hidden', list.length > 0);
  list.forEach(p => {
    const li = document.createElement('li');
    if (p.id === state.current) li.classList.add('selected');
    const n = document.createElement('span');
    n.innerHTML = `<span class="dot ${p.online ? '' : 'off'}"></span>`;
    n.append(p.name);
    const lm = lastMsg(p.id);
    if (lm) {
      const pr = document.createElement('span');
      pr.className = 'preview';
      pr.textContent = (lm.from === state.me ? 'אתה: ' : '') + lm.text;
      n.append(pr);
    }
    li.append(n);
    if (state.unread[p.id]) {
      const b = document.createElement('span');
      b.className = 'badge'; b.textContent = state.unread[p.id];
      li.append(b);
    }
    li.onclick = () => openChat(p.id);
    ul.append(li);
  });
  updateHeader();
}

function updateHeader() {
  if (!state.current) return;
  const p = state.players.find(x => x.id === state.current);
  const on = !!p?.online;
  $('chat-status').textContent = on ? '● מחובר' : '● לא מחובר';
  $('chat-status').className = 'status' + (on ? ' on' : '');
  $('btn-call').disabled = !on || !!call;
  $('msg-input').placeholder = on ? 'כתוב הודעה...' : 'כתוב הודעה – הוא יראה אותה כשיתחבר';
}

function openChat(id) {
  const p = state.players.find(x => x.id === id);
  if (!p) return;
  state.current = id;
  state.unread[id] = 0;
  const lm = lastMsg(id);
  if (lm) store.set(readKey(id), lm.time);
  $('chat-with').textContent = p.name;
  $('chat-with-2').textContent = p.name;
  $('chat-me').textContent = state.myName;
  $('chat-empty').classList.add('hidden');
  $('chat-box').classList.remove('hidden');
  renderMessages();
  renderPlayers();
  $('msg-input').focus();
}

function fmtTime(t) {
  const d = new Date(t), now = new Date();
  const hm = d.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' });
  return d.toDateString() === now.toDateString() ? hm : d.toLocaleDateString('he-IL') + ' ' + hm;
}

function renderMessages() {
  const box = $('messages');
  box.innerHTML = '';
  (state.chats[state.current] || []).forEach(m => {
    const d = document.createElement('div');
    d.className = 'msg' + (m.kind === 'call' ? ' call-log' : m.from === state.me ? ' mine' : '');
    d.textContent = (m.kind === 'call' ? '📞 ' : '') + m.text;
    const t = document.createElement('div');
    t.className = 'time';
    t.textContent = fmtTime(m.time);
    d.append(t);
    box.append(d);
  });
  box.scrollTop = box.scrollHeight;
}

$('msg-form').onsubmit = async e => {
  e.preventDefault();
  const text = $('msg-input').value.trim();
  if (!text || !state.current) return;
  $('msg-input').value = '';
  try { await api('message', { to: state.current, text }); }
  catch (err) { $('msg-input').value = text; }
};

$('btn-clear').onclick = () => {
  const p = state.players.find(x => x.id === state.current);
  $('confirm-text').textContent = `למחוק את כל השיחה עם ${p ? p.name : ''}? היא תימחק גם אצלו.`;
  $('confirm').classList.remove('hidden');
};
$('confirm-no').onclick = () => $('confirm').classList.add('hidden');
$('confirm-yes').onclick = async () => {
  $('confirm').classList.add('hidden');
  await api('clear', { with: state.current }).catch(() => {});
};

$('btn-change').onclick = () => {
  if (call) endCall();
  if (state.es) state.es.close();
  state.es = null;
  store.del('lastGame');
  goGames();
};

// ---------- שיחה קולית (WebRTC) ----------
let call = null; // { peer, name, caller, pc, stream, offer, ice:[], start, timer, ringTimer }

function showCall(stateText, { ringing = false, incoming = false, active = false } = {}) {
  $('call').classList.remove('hidden');
  $('call').classList.toggle('ringing', ringing);
  $('call-name').textContent = call.name;
  $('call-avatar').textContent = (call.name[0] || '?').toUpperCase();
  $('call-state').textContent = stateText;
  $('call-accept').classList.toggle('hidden', !incoming);
  $('call-mute').classList.toggle('hidden', !active);
  $('call-hangup').textContent = incoming ? 'דחה' : 'נתק';
  updateHeader();
}

async function getMic() {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('הדפדפן לא מאפשר מיקרופון בכתובת הזו (צריך https)');
  return navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: false });
}

function makePeer() {
  const pc = new RTCPeerConnection({ iceServers: ICE });
  pc.onicecandidate = e => { if (e.candidate && call) api('signal', { to: call.peer, type: 'ice', data: e.candidate }).catch(() => {}); };
  pc.ontrack = e => { $('remote-audio').srcObject = e.streams[0]; };
  pc.onconnectionstatechange = () => {
    if (!call) return;
    if (pc.connectionState === 'connected' && !call.start) startTimer();
    if (pc.connectionState === 'failed') endCall('החיבור נכשל');
  };
  call.stream.getTracks().forEach(t => pc.addTrack(t, call.stream));
  return pc;
}

function startTimer() {
  call.start = Date.now();
  const tick = () => {
    const s = Math.floor((Date.now() - call.start) / 1000);
    $('call-state').textContent = `מחובר · ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  };
  tick();
  call.timer = setInterval(tick, 1000);
}

async function flushIce() {
  for (const c of call.ice) await call.pc.addIceCandidate(c).catch(() => {});
  call.ice = [];
}

$('btn-call').onclick = async () => {
  const p = state.players.find(x => x.id === state.current);
  if (!p || !p.online || call) return;
  call = { peer: p.id, name: p.name, caller: true, ice: [] };
  showCall('מבקש גישה למיקרופון...');
  try {
    call.stream = await getMic();
    call.pc = makePeer();
    const offer = await call.pc.createOffer();
    await call.pc.setLocalDescription(offer);
    const r = await api('signal', { to: p.id, type: 'offer', data: offer });
    if (!r.delivered) return endCall('השחקן לא מחובר');
    showCall('מתקשר...', { ringing: true });
    call.ringTimer = setTimeout(() => { api('signal', { to: p.id, type: 'hangup' }).catch(() => {}); endCall('אין מענה', true); }, 30000);
  } catch (e) {
    endCall(e.name === 'NotAllowedError' ? 'לא אישרת גישה למיקרופון' : (e.message || 'שגיאה'));
  }
};

async function onSignal(s) {
  if (s.type === 'offer') {
    if (call) { api('signal', { to: s.from, type: 'busy' }).catch(() => {}); return; }
    call = { peer: s.from, name: s.fromName, caller: false, offer: s.data, ice: [] };
    showCall('מתקשר אליך...', { ringing: true, incoming: true });
    return;
  }
  if (!call || s.from !== call.peer) return;
  if (s.type === 'answer') {
    clearTimeout(call.ringTimer);
    await call.pc.setRemoteDescription(s.data);
    await flushIce();
    showCall('מתחבר...', { active: true });
  } else if (s.type === 'ice') {
    if (call.pc && call.pc.remoteDescription) await call.pc.addIceCandidate(s.data).catch(() => {});
    else call.ice.push(s.data);
  } else if (s.type === 'reject') endCall('השחקן דחה את השיחה', true);
  else if (s.type === 'busy') endCall('השחקן נמצא בשיחה אחרת', true);
  else if (s.type === 'hangup') endCall(call.start ? 'השיחה הסתיימה' : (call.caller ? 'השיחה בוטלה' : 'שיחה שלא נענתה'));
}

$('call-accept').onclick = async () => {
  if (!call || call.caller) return;
  showCall('מבקש גישה למיקרופון...');
  try {
    call.stream = await getMic();
    call.pc = makePeer();
    await call.pc.setRemoteDescription(call.offer);
    await flushIce();
    const answer = await call.pc.createAnswer();
    await call.pc.setLocalDescription(answer);
    await api('signal', { to: call.peer, type: 'answer', data: answer });
    showCall('מתחבר...', { active: true });
  } catch (e) {
    api('signal', { to: call.peer, type: 'reject' }).catch(() => {});
    endCall(e.name === 'NotAllowedError' ? 'לא אישרת גישה למיקרופון' : (e.message || 'שגיאה'));
  }
};

$('call-hangup').onclick = () => {
  if (!call) return;
  const incoming = !call.caller && !call.pc;
  api('signal', { to: call.peer, type: incoming ? 'reject' : 'hangup' }).catch(() => {});
  endCall();
};

$('call-mute').onclick = () => {
  if (!call?.stream) return;
  const track = call.stream.getAudioTracks()[0];
  track.enabled = !track.enabled;
  $('call-mute').textContent = track.enabled ? 'השתק' : 'בטל השתקה';
  $('call-mute').classList.toggle('muted-on', !track.enabled);
};

function endCall(message, missed = false) {
  if (!call) return;
  const c = call;
  call = null;
  clearTimeout(c.ringTimer);
  clearInterval(c.timer);
  // רק מי שהתקשר רושם את השיחה בהיסטוריה, כדי שלא תירשם פעמיים
  if (c.caller) {
    const seconds = c.start ? (Date.now() - c.start) / 1000 : 0;
    api('calllog', { to: c.peer, seconds, missed: !c.start || missed }).catch(() => {});
  }
  c.pc?.close();
  c.stream?.getTracks().forEach(t => t.stop());
  $('remote-audio').srcObject = null;
  $('call-mute').textContent = 'השתק';
  $('call-mute').classList.remove('muted-on');
  if (message) {
    $('call-state').textContent = message;
    $('call-accept').classList.add('hidden');
    $('call-mute').classList.add('hidden');
    $('call').classList.remove('ringing');
    setTimeout(() => { if (!call) $('call').classList.add('hidden'); }, 1800);
  } else {
    $('call').classList.add('hidden');
  }
  updateHeader();
}

window.addEventListener('beforeunload', () => {
  if (call) navigator.sendBeacon('/api/signal', new Blob([JSON.stringify({ id: state.me, token: state.token, to: call.peer, type: 'hangup' })], { type: 'application/json' }));
});

// ---------- חזרה אוטומטית לחשבון אחרי רענון ----------
(async () => {
  const s = store.get('lastGame');
  if (s && await loadAccount()) {
    $('acct-label').textContent = state.account.label;
    state.game = s.game;
    $('chosen-game').textContent = s.game;
    $('name-input').value = s.name;
    await join(s.game, s.name);
  }
})();
