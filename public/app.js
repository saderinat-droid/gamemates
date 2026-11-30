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
  // חשבון בלי שם: קודם בוחרים שם לאתר
  if (!state.account.display) return showNameScreen('first');
  $('acct-label').textContent = state.account.label;
  $('games-name').textContent = state.account.display;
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
    state.account = { label: data.label, google: data.google, display: data.display, suggest: data.suggest };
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
    state.account = { label: data.label, google: data.google, display: data.display, suggest: data.suggest };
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

// בחירת משחק: נכנסים ישר, עם השם של האתר
function chooseGame(name) {
  state.game = name;
  join(name);
}

// ---------- מסך השם באתר ----------
// mode: 'first' = חשבון חדש בלי שם, 'rename' = החלפת שם (חוזרים למסך שהיינו בו)
let nameMode = 'first', nameReturn = 'games';
function showNameScreen(mode) {
  nameMode = mode;
  nameReturn = document.querySelector('.screen.active')?.id === 'screen-lobby' ? 'lobby' : 'games';
  $('name-title').textContent = mode === 'first' ? 'בחר את השם שלך באתר' : 'שנה את השם שלך באתר';
  $('name-input').value = state.account.display || state.account.suggest || '';
  $('name-error').textContent = '';
  $('btn-back').classList.toggle('hidden', mode === 'first');
  show('name');
  $('name-input').focus();
}
$('btn-back').onclick = () => show(nameReturn);
$('btn-rename').onclick = () => showNameScreen('rename');
$('btn-rename-g').onclick = () => showNameScreen('rename');
$('name-input').onkeydown = e => { if (e.key === 'Enter') saveName(); };
$('btn-join').onclick = () => saveName();
async function saveName() {
  const name = $('name-input').value.trim();
  if (!name) { $('name-error').textContent = 'צריך לכתוב שם'; return; }
  $('btn-join').disabled = true;
  try {
    const r = await post('name', { session: state.session, name });
    state.account.display = r.display;
    $('games-name').textContent = r.display;
    if (nameMode === 'first' || nameReturn === 'games') goGames();
    else { setMyName(r.display); show('lobby'); }
  } catch (e) {
    if (e.status === 401) { store.del('auth'); state.session = null; showLogin(); return; }
    $('name-error').textContent = e.message;
  } finally { $('btn-join').disabled = false; }
}
function setMyName(n) {
  state.myName = n;
  $('my-name').textContent = n;
  if (state.current && !state.current.startsWith('g:')) $('chat-me').textContent = n;
}

async function join(game = state.game) {
  try {
    const data = await post('join', { session: state.session, game });
    store.set('lastGame', { game });
    Object.assign(state, { game, me: data.id, token: data.token, myName: data.name, chats: {}, unread: {}, current: null, players: [], groups: [], social: null });
    connect();
    $('lobby-game').textContent = game;
    $('my-name').textContent = data.name;
    $('chat-box').classList.add('hidden');
    $('chat-empty').classList.remove('hidden');
    show('lobby');
    return true;
  } catch (e) {
    if (e.status === 401) { store.del('auth'); state.session = null; showLogin(); return false; }
    if (state.account) state.account.display = state.account.display || '';
    alertBox(e.message || 'שגיאה בחיבור לשרת');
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
  es.addEventListener('groups', e => { state.groups = JSON.parse(e.data); renderGroups(); syncGroupVoice(); updateHeader(); });
  es.addEventListener('gring', e => showGroupRing(JSON.parse(e.data)));
  es.addEventListener('rooms', e => { state.rooms = JSON.parse(e.data); renderRooms(); syncGroupVoice(); });
  es.addEventListener('myname', e => setMyName(JSON.parse(e.data).name));
  es.addEventListener('social', e => { state.social = JSON.parse(e.data); renderPlayers(); renderGroups(); updateHeader(); });
  es.addEventListener('blockwarn', e => showBlockWarn(JSON.parse(e.data)));
  es.addEventListener('left', e => {
    const d = JSON.parse(e.data), gid = d.group;
    if (d.reason === 'kicked') alertBox(`הוציאו אותך מהקבוצה "${d.groupName}".`);
    else if (d.reason === 'deleted') alertBox(`הקבוצה "${d.groupName}" נמחקה על ידי מי שפתח אותה.`);
    $('manage').classList.add('hidden');
    delete state.chats['g:' + gid];
    if (gcall && gcall.gid === gid) leaveGroupVoice(true);
    if (state.current === 'g:' + gid) closeChat();
  });
}

function addToChat(m, fromHistory) {
  const other = m.group ? 'g:' + m.group : (m.from === state.me ? m.to : m.from);
  (state.chats[other] ||= []).push(m);
  if (other === state.current) {
    store.set(readKey(other), m.time);
    if (!fromHistory) renderMessages();
  } else if (m.from !== state.me && m.kind !== 'system' && m.time > (store.get(readKey(other)) || 0)) {
    state.unread[other] = (state.unread[other] || 0) + 1;
  }
  if (m.group && !fromHistory) renderGroups();
}

function lastMsg(id) { const c = state.chats[id]; return c && c[c.length - 1]; }

const social = () => state.social || { friends: [], incoming: [], outgoing: [], blocked: [] };

function playerLi(p, opts = {}) {
  const li = document.createElement('li');
  if (p.id === state.current) li.classList.add('selected');
  const n = document.createElement('span');
  n.innerHTML = `<span class="dot ${p.online ? '' : 'off'}"></span>`;
  n.append(p.name);
  if (opts.star) { const st = document.createElement('span'); st.className = 'star'; st.textContent = '★'; n.append(st); }
  const lm = lastMsg(p.id);
  if (lm && !opts.noPreview) {
    const pr = document.createElement('span');
    pr.className = 'preview';
    pr.textContent = (lm.from === state.me ? 'אתה: ' : '') + lm.text;
    n.append(pr);
  }
  li.append(n);
  if (opts.request) {
    // בקשת חברות: אישור או דחייה ישר מהרשימה
    const b = document.createElement('span');
    b.className = 'req-btns';
    b.innerHTML = '<button class="ok">✓ אשר</button><button class="no">✕ דחה</button>';
    b.querySelector('.ok').onclick = e => { e.stopPropagation(); socialAct('accept', p.id); };
    b.querySelector('.no').onclick = e => { e.stopPropagation(); socialAct('decline', p.id); };
    li.append(b);
  } else if (state.unread[p.id]) {
    const b = document.createElement('span');
    b.className = 'badge'; b.textContent = state.unread[p.id];
    li.append(b);
  }
  li.onclick = () => openChat(p.id);
  return li;
}

function renderPlayers() {
  const so = social();
  // מחוברים קודם, ואחר כך לפי ההודעה האחרונה
  const sorted = [...state.players].sort((a, b) =>
    (b.online - a.online) || ((lastMsg(b.id)?.time || 0) - (lastMsg(a.id)?.time || 0)));
  const blocked = sorted.filter(p => so.blocked.includes(p.id));
  const requests = sorted.filter(p => so.incoming.includes(p.id) && !so.blocked.includes(p.id));
  const friends = sorted.filter(p => so.friends.includes(p.id) && !so.blocked.includes(p.id));
  // מי שלא חבר שלי מופיע רק כשהוא מחובר (או אם יש ממנו הודעה שעוד לא קראתי, או שהשיחה איתו פתוחה עכשיו)
  const others = sorted.filter(p => !so.blocked.includes(p.id) && !so.friends.includes(p.id) && !so.incoming.includes(p.id)
    && (p.online || state.unread[p.id] || p.id === state.current));
  const fill = (id, list, opts) => { const ul = $(id); ul.innerHTML = ''; list.forEach(p => ul.append(playerLi(p, opts))); };
  fill('requests', requests, { request: true, noPreview: true });
  fill('friends', friends, { star: true });
  fill('players', others);
  fill('blocked', blocked, { noPreview: true });
  $('req-sec').classList.toggle('hidden', !requests.length);
  $('req-count').textContent = requests.length;
  $('no-friends').classList.toggle('hidden', friends.length > 0);
  $('no-players').classList.toggle('hidden', others.length > 0);
  $('blocked-sec').classList.toggle('hidden', !blocked.length);
  $('blocked-count').textContent = blocked.length;
  updateHeader();
}

function updateHeader() {
  if (!state.current) return;
  if (state.current.startsWith('g:')) return updateGroupHeader();
  const p = state.players.find(x => x.id === state.current);
  const on = !!p?.online;
  $('chat-status').textContent = on ? '● מחובר' : '● לא מחובר';
  $('chat-status').className = 'status' + (on ? ' on' : '');
  $('btn-call').disabled = !on || !!call;
  $('msg-input').placeholder = on ? 'כתוב הודעה...' : 'כתוב הודעה – הוא יראה אותה כשיתחבר';
  // חברים וחסימה
  const so = social(), id = state.current, isBlocked = so.blocked.includes(id), fb = $('btn-friend');
  fb.classList.toggle('hidden', isBlocked);
  fb.classList.toggle('is-friend', so.friends.includes(id));
  fb.textContent = so.friends.includes(id) ? '✓ חברים' : so.outgoing.includes(id) ? 'בקשה נשלחה · בטל' : so.incoming.includes(id) ? '✓ אשר חברות' : '+ הוסף לחברים';
  $('btn-block').textContent = isBlocked ? 'בטל חסימה' : 'חסום';
  $('btn-block').classList.toggle('is-blocked', isBlocked);
  $('btn-call').classList.toggle('hidden', isBlocked);
  $('blocked-bar').classList.toggle('hidden', !isBlocked);
  $('msg-form').classList.toggle('hidden', isBlocked);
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
  showChatMode('dm');
  renderMessages();
  renderPlayers();
  renderGroups();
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
  const inGroup = state.current?.startsWith('g:');
  (state.chats[state.current] || []).forEach(m => {
    const d = document.createElement('div');
    d.className = 'msg' + (m.kind === 'system' ? ' system' : m.kind === 'call' ? ' call-log' : m.from === state.me ? ' mine' : '');
    // בקבוצה: שם השולח מעל ההודעה (השם שלו באתר)
    if (inGroup && m.kind === 'text' && m.from !== state.me) {
      const f = document.createElement('div');
      f.className = 'from'; f.textContent = m.fromName || '';
      d.append(f);
    }
    d.append((m.kind === 'call' ? '📞 ' : '') + m.text);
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
  const target = state.current.startsWith('g:') ? { group: state.current.slice(2) } : { to: state.current };
  try { await api('message', { ...target, text }); }
  catch (err) { $('msg-input').value = text; alertBox(err.message); }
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
  if (gcall) leaveGroupVoice();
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
  if (ringing) startRing(incoming ? 'in' : 'out', call.name); else stopRing();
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
  if (gcall) { alertBox('קודם צא מהשיחה הקולית שאתה נמצא בה'); return; }
  call = { peer: p.id, name: p.name, caller: true, ice: [] };
  showCall('מבקש גישה למיקרופון...');
  try {
    call.stream = await getMic();
    call.pc = makePeer();
    const offer = await call.pc.createOffer();
    await call.pc.setLocalDescription(offer);
    const r = await api('signal', { to: p.id, type: 'offer', data: offer });
    if (r.blocked) return endCall('לא ניתן להתקשר לשחקן הזה');
    if (!r.delivered) return endCall('השחקן לא מחובר');
    showCall('מתקשר...', { ringing: true });
    call.ringTimer = setTimeout(() => { api('signal', { to: p.id, type: 'hangup' }).catch(() => {}); endCall('אין מענה', true); }, 30000);
  } catch (e) {
    endCall(e.name === 'NotAllowedError' ? 'לא אישרת גישה למיקרופון' : (e.message || 'שגיאה'));
  }
};

async function onSignal(s) {
  if (s.type.startsWith('g-')) return onGroupSignal(s);
  if (s.type === 'offer') {
    if (call || gcall) { api('signal', { to: s.from, type: 'busy' }).catch(() => {}); return; }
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
  stopRing();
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
    $('games-name').textContent = state.account.display || '';
    if (!state.account.display) return showNameScreen('first');
    state.game = s.game;
    await join(s.game);
  }
})();

// ================= קבוצות וחדרים =================
const esc = t => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const curGroup = () => state.current?.startsWith('g:') ? state.groups.find(g => g.id === state.current.slice(2)) : null;

function alertBox(text) {
  $('confirm-text').textContent = text;
  $('confirm-no').textContent = 'סגור';
  $('confirm-yes').classList.add('hidden');
  $('confirm').classList.remove('hidden');
}
// מחזירים את חלון האישור למצב הרגיל כשסוגרים אותו
$('confirm-no').addEventListener('click', () => { $('confirm-no').textContent = 'ביטול'; $('confirm-yes').classList.remove('hidden'); });

function showChatMode(mode) {
  $('lobby').classList.add('chatting');   // בטלפון: השיחה על כל המסך
  $('chat-empty').classList.add('hidden');
  $('chat-box').classList.remove('hidden');
  $('dm-header').classList.toggle('hidden', mode !== 'dm');
  $('group-header').classList.toggle('hidden', mode !== 'group');
  $('group-warn').classList.add('hidden');
  $('blocked-bar').classList.add('hidden');
  if (mode === 'dm') { $('voice-bar').classList.add('hidden'); $('join-room').classList.add('hidden'); $('msg-form').classList.remove('hidden'); }
}
function closeChat() {
  state.current = null;
  $('lobby').classList.remove('chatting');
  $('chat-box').classList.add('hidden');
  $('chat-empty').classList.remove('hidden');
  renderPlayers(); renderGroups();
}

function renderGroups() {
  const ul = $('groups');
  ul.innerHTML = '';
  const last = g => lastMsg('g:' + g.id)?.time || 0;
  // שלי קודם, ואחר כך חדרים פתוחים שעוד לא הצטרפתי אליהם
  const list = [...state.groups].sort((a, b) => (b.member - a.member) || (last(b) - last(a)));
  $('no-groups').classList.toggle('hidden', list.length > 0);
  for (const g of list) {
    const li = document.createElement('li');
    if (state.current === 'g:' + g.id) li.classList.add('selected');
    const online = g.members.filter(m => m.online).length;
    const lm = lastMsg('g:' + g.id);
    const preview = !g.member ? 'חדר פתוח · לחץ כדי להצטרף' :
      lm ? (lm.kind === 'system' ? lm.text : (lm.from === state.me ? 'אתה' : lm.fromName) + ': ' + lm.text) : `${g.members.length} חברים`;
    li.innerHTML = `<span><span class="gicon ${g.open ? 'open' : ''}">${g.open ? '#' : '👥'}</span>${esc(g.name)}
      <span class="preview">${esc(preview)}</span></span>
      <span>${g.voice.length ? `<span class="live">🔊 ${g.voice.length}</span> ` : ''}${state.unread['g:' + g.id] ? `<span class="badge">${state.unread['g:' + g.id]}</span>` : (g.member ? `<span class="muted small">${online}/${g.members.length}</span>` : '')}</span>`;
    li.onclick = () => openGroup(g.id);
    ul.append(li);
  }
}

function openGroup(gid) {
  state.current = 'g:' + gid;
  state.unread[state.current] = 0;
  const lm = lastMsg(state.current);
  if (lm) store.set(readKey(state.current), lm.time);
  showChatMode('group');
  renderMessages();
  renderGroups(); renderPlayers();
  updateGroupHeader();
}

function updateGroupHeader() {
  const g = curGroup();
  if (!g) return closeChat();
  $('group-name').textContent = g.name;
  $('group-type').textContent = g.open ? 'חדר פתוח' : 'קבוצה פרטית';
  $('group-type').className = 'tag' + (g.open ? ' open' : '');
  const names = g.members.map(m => (m.id === g.ownerId ? '👑 ' : '') + (m.id === state.me ? 'אתה' : m.name) + (m.online ? ' ●' : ''));
  $('group-members').textContent = `${g.members.length} חברים: ${names.join(', ')}`;
  const inVoice = gcall && gcall.gid === g.id;
  ['btn-gvoice', 'btn-gadd', 'btn-gleave'].forEach(id => $(id).classList.toggle('hidden', !g.member));
  $('btn-gmanage').classList.toggle('hidden', !g.owner);
  if (!$('manage').classList.contains('hidden')) renderManage();
  $('btn-gvoice').classList.toggle('hidden', !g.member || inVoice);
  const blockedHere = g.members.filter(m => social().blocked.includes(m.id)).map(m => m.name);
  $('group-warn').classList.toggle('hidden', !g.member || !blockedHere.length);
  $('group-warn-names').textContent = blockedHere.join(', ');
  $('btn-gvoice').textContent = g.voice.length ? `🎧 הצטרף לשיחה קולית (${g.voice.length})` : '🎧 התחל שיחה קולית';
  $('join-room').classList.toggle('hidden', g.member);
  $('msg-form').classList.toggle('hidden', !g.member);
  $('messages').classList.toggle('hidden', !g.member);
  // פס השיחה הקולית: מי מדבר עכשיו
  const voiceNames = g.voice.map(id => id === state.me ? 'אתה' : (g.members.find(m => m.id === id)?.name || '')).filter(Boolean);
  $('voice-bar').classList.toggle('hidden', !g.voice.length || !g.member);
  $('voice-names').textContent = voiceNames.join(', ');
  $('btn-gmute').classList.toggle('hidden', !inVoice);
  $('btn-gvoice-leave').classList.toggle('hidden', !inVoice);
}

// ----- חלון יצירה / הוספה -----
let gmodalMode = 'create';
function peoplePicker(exclude = []) {
  const so = social();
  const list = state.players.filter(p => !exclude.includes(p.id) && !so.blocked.includes(p.id))
    .sort((a, b) => (so.friends.includes(b.id) - so.friends.includes(a.id)) || (b.online - a.online));
  $('gm-people').innerHTML = list.length ? list.map(p =>
    `<label><input type="checkbox" value="${esc(p.id)}"> <span class="dot ${p.online ? '' : 'off'}"></span>${esc(p.name)}</label>`).join('') :
    '<p class="muted small">אין עדיין שחקנים להוסיף. כשמישהו ייכנס למשחק הזה הוא יופיע כאן.</p>';
}
$('btn-new-group').onclick = () => {
  gmodalMode = 'create';
  $('gm-title').textContent = 'קבוצה או חדר חדש';
  $('gm-create').classList.remove('hidden');
  $('gm-name').value = '';
  $('gm-ok').textContent = 'צור';
  $('gm-pick-title').textContent = 'אפשר כבר להוסיף אנשים (לא חובה):';
  $('gm-error').textContent = '';
  peoplePicker();
  $('gmodal').classList.remove('hidden');
  $('gm-name').focus();
};
$('btn-gadd').onclick = () => {
  const g = curGroup(); if (!g) return;
  gmodalMode = 'add';
  $('gm-title').textContent = `הוסף אנשים ל${g.name}`;
  $('gm-create').classList.add('hidden');
  $('gm-ok').textContent = 'הוסף';
  $('gm-pick-title').textContent = 'בחר אנשים:';
  $('gm-error').textContent = '';
  peoplePicker(g.members.map(m => m.id));
  $('gmodal').classList.remove('hidden');
};
$('gm-cancel').onclick = () => $('gmodal').classList.add('hidden');
$('gform').onsubmit = async e => {
  e.preventDefault();
  const members = [...$('gm-people').querySelectorAll('input:checked')].map(i => i.value);
  try {
    if (gmodalMode === 'create') {
      const open = document.querySelector('input[name=gtype]:checked').value === 'open';
      const r = await api('group/create', { name: $('gm-name').value, open, members });
      $('gmodal').classList.add('hidden');
      if (r.skipped?.length) alertBox(`לא ניתן להוסיף את ${r.skipped.join(', ')}`);
      // הקבוצה תגיע עם עדכון 'groups' מהשרת
      const wait = setInterval(() => { if (state.groups.find(g => g.id === r.group)) { clearInterval(wait); openGroup(r.group); } }, 100);
      setTimeout(() => clearInterval(wait), 5000);
      document.querySelector('input[name=gtype][value=private]').checked = true;
    } else {
      const r = await api('group/add', { group: curGroup().id, members });
      $('gmodal').classList.add('hidden');
      if (r.skipped?.length) alertBox(`לא ניתן להוסיף את ${r.skipped.join(', ')}`);
    }
  } catch (err) { $('gm-error').textContent = err.message; }
};
$('btn-gjoin').onclick = async () => {
  const g = curGroup(); if (!g) return;
  try { await api('group/join', { group: g.id }); } catch (err) { alertBox(err.message); }
};
$('btn-gleave').onclick = () => {
  const g = curGroup(); if (!g) return;
  $('confirm-text').textContent = `לצאת מ${g.name}? ${g.members.length === 1 ? 'אתה האחרון בה, אז היא תימחק.' : 'תוכל לחזור רק אם מישהו יוסיף אותך' + (g.open ? ' או אם תצטרף לחדר שוב.' : '.')}`;
  $('confirm-yes').textContent = 'צא';
  $('confirm').classList.remove('hidden');
  confirmAction = async () => { await api('group/leave', { group: g.id }).catch(err => alertBox(err.message)); };
};
// חלון האישור משמש גם למחיקת שיחה וגם ליציאה מקבוצה
let confirmAction = null;
$('confirm-yes').addEventListener('click', e => {
  if (confirmAction) { e.stopImmediatePropagation(); $('confirm').classList.add('hidden'); const a = confirmAction; confirmAction = null; $('confirm-yes').textContent = 'מחק'; $('confirm-no').textContent = 'ביטול'; a(); }
}, true);
$('confirm-no').addEventListener('click', () => { confirmAction = null; $('confirm-yes').textContent = 'מחק'; });

// ----- שיחה קולית קבוצתית: כל אחד מחובר ישירות לכל אחד (עד 8 אנשים) -----
let gcall = null; // { gid, stream, peers: Map(userId -> { pc, ice:[], audio }) }

function groupPeer(uid) {
  const pc = new RTCPeerConnection({ iceServers: ICE });
  const peer = { pc, ice: [], audio: document.createElement('audio') };
  peer.audio.autoplay = true;
  $('group-audio').append(peer.audio);
  pc.onicecandidate = e => { if (e.candidate && gcall) api('signal', { to: uid, type: 'g-ice', data: { group: gcall.gid, c: e.candidate } }).catch(() => {}); };
  pc.ontrack = e => { peer.audio.srcObject = e.streams[0]; };
  pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed') dropPeer(uid); };
  gcall.stream.getTracks().forEach(t => pc.addTrack(t, gcall.stream));
  gcall.peers.set(uid, peer);
  return peer;
}
function dropPeer(uid) {
  const p = gcall?.peers.get(uid);
  if (!p) return;
  p.pc.close(); p.audio.srcObject = null; p.audio.remove();
  gcall.peers.delete(uid);
}

// כניסה לשיחה קולית של קבוצה או של חדר שיחה. אם כבר בשיחה אחרת, יוצאים ממנה קודם
async function joinVoice(id) {
  if (call) { alertBox('קודם סיים את השיחה הקולית הפרטית'); return; }
  if (gcall && gcall.gid === id) return;
  if (gcall) leaveGroupVoice();
  const isRoom = id.startsWith('room:');
  try {
    const stream = await getMic();
    gcall = { gid: id, stream, peers: new Map(), room: isRoom, confirmed: false };
    const r = isRoom ? await api('room/join', { room: id }) : await api('group/voice', { group: id, join: true });
    // מי שמצטרף מתקשר לכל מי שכבר בשיחה
    for (const uid of r.peers) {
      const p = groupPeer(uid);
      const offer = await p.pc.createOffer();
      await p.pc.setLocalDescription(offer);
      api('signal', { to: uid, type: 'g-offer', data: { group: id, sdp: offer } }).catch(() => {});
    }
    updateHeader(); renderRooms();
  } catch (e) {
    if (gcall && gcall.gid === id) leaveGroupVoice(true);
    renderRooms();
    alertBox(e.name === 'NotAllowedError' ? 'לא אישרת גישה למיקרופון' : (e.message || 'שגיאה'));
  }
}
$('btn-gvoice').onclick = () => { const g = curGroup(); if (g) joinVoice(g.id); };

async function onGroupSignal(s) {
  if (!gcall || s.data?.group !== gcall.gid) return;
  if (s.type === 'g-offer') {
    dropPeer(s.from);
    const p = groupPeer(s.from);
    await p.pc.setRemoteDescription(s.data.sdp);
    for (const c of p.ice) await p.pc.addIceCandidate(c).catch(() => {});
    p.ice = [];
    const answer = await p.pc.createAnswer();
    await p.pc.setLocalDescription(answer);
    api('signal', { to: s.from, type: 'g-answer', data: { group: gcall.gid, sdp: answer } }).catch(() => {});
  } else if (s.type === 'g-answer') {
    const p = gcall.peers.get(s.from); if (!p) return;
    await p.pc.setRemoteDescription(s.data.sdp);
    for (const c of p.ice) await p.pc.addIceCandidate(c).catch(() => {});
    p.ice = [];
  } else if (s.type === 'g-ice') {
    const p = gcall.peers.get(s.from);
    if (!p) return;
    if (p.pc.remoteDescription) await p.pc.addIceCandidate(s.data.c).catch(() => {});
    else p.ice.push(s.data.c);
  }
}

// כשמישהו יוצא מהשיחה (או מתנתק), סוגרים את החיבור אליו
function syncGroupVoice() {
  // אם השיחה הקבוצתית שצלצלה כבר נגמרה, מסתירים את ההתראה
  if (gringGroup) { const g = state.groups.find(x => x.id === gringGroup); if (!g || !g.voice.length) hideGroupRing(); }
  if (!gcall) return;
  if (gcall.room) {
    const r = (state.rooms || []).find(x => x.id === gcall.gid);
    const ids = r ? r.people.map(p => p.id) : [];
    if (ids.includes(state.me)) gcall.confirmed = true;
    else if (gcall.confirmed) return leaveGroupVoice(true);   // השרת הוציא אותי (למשל נכנסתי לשיחה אחרת)
    for (const uid of [...gcall.peers.keys()]) if (!ids.includes(uid)) dropPeer(uid);
    return;
  }
  const g = state.groups.find(x => x.id === gcall.gid);
  if (!g || !g.member) return leaveGroupVoice(true);
  for (const uid of [...gcall.peers.keys()]) if (!g.voice.includes(uid)) dropPeer(uid);
}

function leaveGroupVoice(silent) {
  if (!gcall) return;
  const c = gcall;
  for (const uid of [...c.peers.keys()]) dropPeer(uid);
  c.stream.getTracks().forEach(t => t.stop());
  gcall = null;
  if (!silent) (c.room ? api('room/leave', { room: c.gid }) : api('group/voice', { group: c.gid, join: false })).catch(() => {});
  renderRooms();
  $('btn-gmute').textContent = 'השתק';
  $('btn-gmute').classList.remove('muted-on');
  updateHeader();
}
$('btn-gvoice-leave').onclick = () => leaveGroupVoice();
$('btn-gmute').onclick = () => {
  if (!gcall) return;
  const t = gcall.stream.getAudioTracks()[0];
  t.enabled = !t.enabled;
  $('btn-gmute').textContent = t.enabled ? 'השתק' : 'בטל השתקה';
  $('btn-gmute').classList.toggle('muted-on', !t.enabled);
};

// ================= צלצול =================
// הצלילים נוצרים בדפדפן (בלי קובץ שמע). דפדפנים מרשים להשמיע צליל רק אחרי שלחצו פעם אחת על הדף
let actx = null, ringLoop = null, titleLoop = null, gringGroup = null, gringStop = null;
const baseTitle = document.title;
function audioCtx() {
  if (!actx) { try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch { return null; } }
  if (actx.state === 'suspended') actx.resume().catch(() => {});
  return actx;
}
document.addEventListener('pointerdown', audioCtx, { capture: true });
document.addEventListener('keydown', audioCtx, { capture: true });

function tone(freq, delay, dur, vol = 0.18) {
  const ctx = audioCtx(); if (!ctx) return;
  const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + delay;
  o.type = 'sine'; o.frequency.value = freq;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.02);
  g.gain.setValueAtTime(vol, t + dur - 0.05);
  g.gain.linearRampToValueAtTime(0, t + dur);
  o.connect(g).connect(ctx.destination);
  o.start(t); o.stop(t + dur + 0.02);
}
// 'in': צלצול למי שמתקשרים אליו. 'out': טוּ... טוּ... למי שמתקשר
function startRing(kind, name) {
  if (document.body.dataset.ringing === kind) return;
  stopRing();
  document.body.dataset.ringing = kind;
  const play = kind === 'in'
    ? () => { tone(880, 0, 0.35); tone(660, 0.4, 0.35); tone(880, 0.8, 0.35); tone(660, 1.2, 0.35); }
    : () => tone(425, 0, 1.0, 0.08);
  play();
  ringLoop = setInterval(play, kind === 'in' ? 3000 : 4000);
  if (kind === 'in') {
    navigator.vibrate?.([400, 200, 400]);
    // אם האתר פתוח בלשונית אחרת, הכותרת מהבהבת
    let on = false;
    titleLoop = setInterval(() => { on = !on; document.title = on ? `📞 ${name} מתקשר אליך` : baseTitle; }, 1000);
  }
}
function stopRing() {
  clearInterval(ringLoop); clearInterval(titleLoop);
  ringLoop = titleLoop = null;
  document.title = baseTitle;
  delete document.body.dataset.ringing;
}

// שיחה קבוצתית התחילה: צלצול קצר והתראה עם כפתור הצטרפות
function showGroupRing(d) {
  if (gcall || call) return;   // כבר בשיחה
  // אם אני כבר בתוך הקבוצה הזו, כפתור ההצטרפות כבר מול העיניים: רק צלצול קצר, בלי חלון
  if (state.current === 'g:' + d.group) { tone(784, 0, 0.25); tone(988, 0.3, 0.35); return; }
  gringGroup = d.group;
  $('gring-name').textContent = d.fromName;
  $('gring-group').textContent = d.groupName;
  $('gring').classList.remove('hidden');
  document.body.dataset.gring = d.group;
  let n = 0;
  const play = () => { tone(784, 0, 0.25); tone(988, 0.3, 0.35); };
  play();
  clearInterval(gringStop);
  gringStop = setInterval(() => { if (++n >= 3) clearInterval(gringStop); else play(); }, 2500);
  setTimeout(() => { if (gringGroup === d.group) hideGroupRing(); }, 45000);
}
function hideGroupRing() {
  gringGroup = null;
  clearInterval(gringStop);
  $('gring').classList.add('hidden');
  delete document.body.dataset.gring;
}
$('gring-no').onclick = hideGroupRing;
$('gring-yes').onclick = () => {
  const gid = gringGroup;
  hideGroupRing();
  if (!gid) return;
  openGroup(gid);
  $('btn-gvoice').click();
};

// ================= חברים וחסימות =================
async function socialAct(action, other) {
  try { await api('social/' + action, { other }); }
  catch (err) { alertBox(err.message); }
}
function ask(text, yesLabel, noLabel, action) {
  $('confirm-text').textContent = text;
  $('confirm-yes').textContent = yesLabel;
  $('confirm-no').textContent = noLabel;
  $('confirm-yes').classList.remove('hidden');
  $('confirm').classList.remove('hidden');
  confirmAction = action;
}
$('btn-friend').onclick = () => {
  const so = social(), id = state.current, p = state.players.find(x => x.id === id);
  if (!p) return;
  if (so.friends.includes(id)) ask(`להסיר את ${p.name} מהחברים?`, 'הסר', 'ביטול', () => socialAct('unfriend', id));
  else if (so.outgoing.includes(id)) socialAct('cancel', id);
  else if (so.incoming.includes(id)) socialAct('accept', id);
  else socialAct('request', id);
};
$('btn-block').onclick = () => {
  const id = state.current, p = state.players.find(x => x.id === id);
  if (!p) return;
  if (social().blocked.includes(id)) return socialAct('unblock', id);
  ask(`לחסום את ${p.name}? הוא לא יוכל לשלוח לך הודעות, להתקשר אליך או להוסיף אותך לקבוצות. הוא גם יוסר מהחברים שלך.`, 'חסום', 'ביטול', () => {
    if (call && call.peer === id) { api('signal', { to: id, type: 'hangup' }).catch(() => {}); endCall(); }
    socialAct('block', id);
  });
};
$('btn-unblock').onclick = () => socialAct('unblock', state.current);
$('btn-gwarn-leave').onclick = () => $('btn-gleave').click();

// נכנסתי לקבוצה שיש בה מישהו שחסמתי: להישאר או לעזוב?
function showBlockWarn(d) {
  const who = d.names.length === 1 ? `השחקן שחסמת, ${d.names[0]},` : `השחקנים שחסמת, ${d.names.join(', ')},`;
  ask(`${who} נמצא בקבוצה "${d.groupName}". תרצה להישאר או לעזוב?`, 'עזוב', 'הישאר', async () => {
    if (gcall && gcall.gid === d.group) leaveGroupVoice();
    await api('group/leave', { group: d.group }).catch(err => alertBox(err.message));
  });
}

// ================= ניהול קבוצה (בעל הכתר) =================
function renderManage() {
  const g = curGroup();
  if (!g || !g.owner) { $('manage').classList.add('hidden'); return; }
  $('mg-name').textContent = g.name;
  const ul = $('mg-list');
  ul.innerHTML = '';
  for (const m of g.members) {
    const li = document.createElement('li');
    const n = document.createElement('span');
    n.innerHTML = `<span class="dot ${m.online ? '' : 'off'}"></span>`;
    n.append((m.id === g.ownerId ? '👑 ' : '') + (m.id === state.me ? 'אתה' : m.name));
    li.append(n);
    if (m.id !== state.me) {
      const k = document.createElement('button');
      k.className = 'kick'; k.textContent = 'הוצא';
      k.onclick = () => {
        $('manage').classList.add('hidden');
        ask(`להוציא את ${m.name} מ${g.name}?${g.open ? ' הוא לא יוכל להצטרף שוב לבד, רק אם מישהו יוסיף אותו.' : ''}`, 'הוצא', 'ביטול',
          () => api('group/kick', { group: g.id, member: m.id }).catch(err => alertBox(err.message)));
      };
      li.append(k);
    }
    ul.append(li);
  }
}
$('btn-gmanage').onclick = () => { renderManage(); $('manage').classList.remove('hidden'); };
$('mg-close').onclick = () => $('manage').classList.add('hidden');
$('mg-delete').onclick = () => {
  const g = curGroup(); if (!g) return;
  $('manage').classList.add('hidden');
  ask(`למחוק את "${g.name}"? כל ההודעות יימחקו, והקבוצה תיעלם אצל כל ${g.members.length} החברים. אי אפשר לבטל את זה.`, 'מחק', 'ביטול', () => {
    if (gcall && gcall.gid === g.id) leaveGroupVoice(true);
    api('group/delete', { group: g.id }).catch(err => alertBox(err.message));
  });
};

// ================= חדרי שיחה (6 בכל משחק, עם מקסימום אנשים) =================
function renderRooms() {
  const ul = $('rooms');
  ul.innerHTML = '';
  for (const r of state.rooms || []) {
    const inside = gcall && gcall.gid === r.id;
    const full = r.people.length >= r.cap && !inside;
    const li = document.createElement('li');
    li.className = (inside ? 'in' : '') + (full ? ' full' : '');
    const info = document.createElement('span');
    info.className = 'rinfo';
    const title = document.createElement('span');
    title.innerHTML = `🔊 <b></b> <span class="cap">${r.people.length}/${r.cap}</span>`;
    title.querySelector('b').textContent = r.name;
    info.append(title);
    const who = document.createElement('span');
    who.className = 'preview';
    who.textContent = r.people.length ? r.people.map(p => p.id === state.me ? 'אתה' : p.name).join(', ') : 'ריק';
    info.append(who);
    li.append(info);
    const btns = document.createElement('span');
    btns.className = 'rbtns';
    if (inside) {
      const m = document.createElement('button');
      const muted = !gcall.stream.getAudioTracks()[0]?.enabled;
      m.className = 'rb mute' + (muted ? ' on' : ''); m.textContent = muted ? 'בטל השתקה' : 'השתק';
      m.onclick = () => { const t = gcall.stream.getAudioTracks()[0]; t.enabled = !t.enabled; renderRooms(); };
      const l = document.createElement('button');
      l.className = 'rb leave'; l.textContent = 'צא';
      l.onclick = () => leaveGroupVoice();
      btns.append(m, l);
    } else {
      const j = document.createElement('button');
      j.className = 'rb join'; j.disabled = full;
      j.textContent = full ? 'מלא' : 'היכנס';
      j.onclick = () => joinVoice(r.id);
      btns.append(j);
    }
    li.append(btns);
    ul.append(li);
  }
}

// בטלפון: חזרה מהשיחה לרשימה
document.querySelectorAll('.back-list').forEach(b => b.onclick = () => closeChat());
