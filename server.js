// GameMates - שרת
// מגיש את האתר, שומר משתמשים והודעות (במסד נתונים Postgres אם הוגדר DATABASE_URL, אחרת בקובץ data.json),
// מעביר הודעות בזמן אמת (SSE) ומתווך בין שחקנים לשיחות קוליות (WebRTC)
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 3000;
// מזהה הלקוח של Google (מקבלים ב-Google Cloud Console). בלי זה כפתור Google לא יוצג
const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || '';
const PUBLIC = path.join(__dirname, 'public');
const DATA_FILE = process.env.DATA_FILE || path.join(__dirname, 'data.json');
// כתובת מסד נתונים Postgres (למשל מ-Neon, בחינם). אם יש, הנתונים נשמרים שם ולא בקובץ
const DATABASE_URL = process.env.DATABASE_URL || '';

// ---------- שמירת נתונים ----------
// accounts: { id: { id, username, salt, hash, created } } - חשבון עם שם משתמש וסיסמה
//           או { id, googleId, email, created }            - חשבון Google
// sessions: { token: accountId }                         - התחברויות פעילות
// users: { id: { id, token, account, game, name, created } } - השם של החשבון בכל משחק
// groups: { id: { id, game, name, open, owner, members:[userId], created } }  open=true: חדר פתוח, false: קבוצה פרטית
// messages: [ { id, from, to, text, time, kind } ] או הודעה בקבוצה: { id, from, group, text, time, kind }  kind: 'text' | 'call' | 'system'
// friends: { userId: [userId] } חברויות (שני הכיוונים)   requests: [ { from, to, time } ] בקשות חברות
// blocks: { userId: [userId] } את מי המשתמש חסם
let db = { accounts: {}, sessions: {}, users: {}, groups: {}, messages: [], friends: {}, requests: [], blocks: {} };
let pool = null;

async function loadData() {
  if (DATABASE_URL) {
    const { Pool } = require('pg');
    // Neon מוסיף לכתובת channel_binding=require, שספריית pg לא מכירה. מסירים אותו
    let conn = DATABASE_URL;
    try { const u = new URL(DATABASE_URL); u.searchParams.delete('channel_binding'); conn = u.toString(); } catch {}
    pool = new Pool({ connectionString: conn, max: 3 });
    await pool.query('CREATE TABLE IF NOT EXISTS gamemates_store (id INT PRIMARY KEY, data JSONB NOT NULL, updated TIMESTAMPTZ DEFAULT now())');
    const r = await pool.query('SELECT data FROM gamemates_store WHERE id = 1');
    if (r.rows[0]) db = { ...db, ...r.rows[0].data };
    console.log('הנתונים נטענו ממסד הנתונים');
  } else {
    try { db = { ...db, ...JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')) }; } catch { /* קובץ חדש */ }
  }
}

// כתיבה אחת בכל פעם. אם הגיע שינוי בזמן כתיבה, כותבים שוב בסוף
let writing = null, dirtyAgain = false;
async function writeData() {
  if (writing) { dirtyAgain = true; return writing; }
  writing = (async () => {
    do {
      dirtyAgain = false;
      const json = JSON.stringify(db);
      try {
        if (pool) {
          await pool.query('INSERT INTO gamemates_store (id, data) VALUES (1, $1) ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated = now()', [json]);
        } else {
          const tmp = DATA_FILE + '.tmp';
          fs.writeFileSync(tmp, json);
          fs.renameSync(tmp, DATA_FILE);
        }
      } catch (e) {
        console.error('שמירת הנתונים נכשלה, מנסה שוב:', e.message);
        dirtyAgain = true;
        await new Promise(r => setTimeout(r, 2000));
      }
    } while (dirtyAgain);
  })();
  try { await writing; } finally { writing = null; }
}

// ---------- חשבונות ----------
const hashPass = (password, salt) => crypto.scryptSync(password, salt, 64).toString('hex');
const findAccount = username => Object.values(db.accounts).find(a => a.username && a.username.toLowerCase() === username.toLowerCase());
const accountOf = session => db.accounts[db.sessions[session]] || null;
function newSession(accountId) {
  const t = crypto.randomBytes(32).toString('hex');
  db.sessions[t] = accountId;
  save();
  return t;
}
function accountInfo(a) {
  // label: שם ההתחברות (רק אתה רואה אותו). display: השם שכולם רואים, אחד לכל האתר
  // לחשבונות ישנים בלי שם: מציעים את השם שהם כבר השתמשו בו במשחק
  const suggest = a.display ? '' : (Object.values(db.users).filter(u => u.account === a.id).map(u => u.name)
    .find(n => !findDisplay(n) && !(a.username && n.toLowerCase() === a.username.toLowerCase())) || '');
  return { label: a.username || a.email, google: !a.username, display: a.display || '', suggest };
}
// שם לאתר: אחד לכל חשבון, ואף אחד אחר לא יכול לקחת אותו
const findDisplay = name => Object.values(db.accounts).find(a => a.display && a.display.toLowerCase() === name.toLowerCase());
function checkDisplay(a, raw) {
  const n = String(raw || '').trim();
  if (!/^[\p{L}\p{N}_.\- ]{2,20}$/u.test(n) || n !== n.replace(/\s{2,}/g, ' ')) return { error: 'השם צריך להיות 2-20 תווים: אותיות, מספרים, רווח, _ . או -' };
  if (a.username && n.toLowerCase() === a.username.toLowerCase()) return { error: 'השם לא יכול להיות זהה לשם ההתחברות שלך. ככה אף אחד לא יודע איך אתה מתחבר.' };
  const t = findDisplay(n);
  if (t && t.id !== a.id) return { error: 'השם הזה כבר תפוס. בחר שם אחר.' };
  return { name: n };
}
// הגבלת ניסיונות התחברות שגויים
const fails = new Map();
const tooMany = ip => (fails.get(ip) || []).filter(t => Date.now() - t < 10 * 60000).length >= 10;
const addFail = ip => fails.set(ip, [...(fails.get(ip) || []), Date.now()].slice(-20));

let saveTimer = null;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { saveTimer = null; writeData(); }, 300);
}
async function shutdown() {
  if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
  await writeData().catch(() => {});
  if (pool) await pool.end().catch(() => {});
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

const key = (game, name) => game.toLowerCase() + '\u0000' + name.toLowerCase();
function findUser(game, name) {
  const k = key(game, name);
  return Object.values(db.users).find(u => key(u.game, u.name) === k);
}
const publicUser = u => ({ id: u.id, name: u.name, online: online.has(u.id) });

// ---------- חיבורים פעילים ----------
const online = new Map(); // userId -> Set(res)

function send(userId, event, data) {
  const conns = online.get(userId);
  if (!conns) return false;
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of conns) res.write(payload);
  return true;
}

// רשימת שחקנים עבור משתמש: כל המחוברים באותו משחק + מי שדיברו איתו בעבר
// ---------- חברים וחסימות ----------
const blockedBy = (a, b) => (db.blocks[a] || []).includes(b);   // a חסם את b
const eitherBlocked = (a, b) => blockedBy(a, b) || blockedBy(b, a);
const areFriends = (a, b) => (db.friends[a] || []).includes(b);
function socialFor(uid) {
  return {
    friends: db.friends[uid] || [],
    incoming: db.requests.filter(r => r.to === uid).map(r => r.from),
    outgoing: db.requests.filter(r => r.from === uid).map(r => r.to),
    blocked: db.blocks[uid] || [],
  };
}
function unfriend(a, b) {
  db.friends[a] = (db.friends[a] || []).filter(x => x !== b);
  db.friends[b] = (db.friends[b] || []).filter(x => x !== a);
}
function dropRequests(a, b) {
  db.requests = db.requests.filter(r => !((r.from === a && r.to === b) || (r.from === b && r.to === a)));
}
// כשמישהו נכנס לקבוצה (או נוסף אליה) ויש בה מישהו שהוא חסם: מודיעים לו ושואלים אם להישאר
function warnBlocked(g, changed) {
  for (const m of g.members) {
    const names = g.members.filter(x => x !== m && blockedBy(m, x) && (changed.includes(m) || changed.includes(x))).map(x => db.users[x]?.name).filter(Boolean);
    if (names.length) send(m, 'blockwarn', { group: g.id, groupName: g.name, names });
  }
}

function playersFor(user) {
  const ids = new Set();
  for (const id of online.keys()) if (db.users[id]?.game === user.game) ids.add(id);
  for (const m of db.messages) {
    if (m.group) continue;
    if (m.from === user.id) ids.add(m.to);
    if (m.to === user.id) ids.add(m.from);
  }
  // חברים, בקשות וחסומים מופיעים תמיד, גם כשהם לא מחוברים
  const so = socialFor(user.id);
  for (const id of [...so.friends, ...so.incoming, ...so.outgoing, ...so.blocked]) ids.add(id);
  ids.delete(user.id);
  return [...ids].map(id => db.users[id]).filter(Boolean).map(publicUser);
}

function broadcastPlayers(game) {
  for (const id of online.keys()) {
    const u = db.users[id];
    if (u && u.game === game) { send(id, 'players', playersFor(u)); send(id, 'groups', groupsFor(u)); send(id, 'rooms', roomsFor(game)); }
  }
}

// ---------- חדרי שיחה קבועים: 2 בכל משחק, עד 3 אנשים בכל חדר ----------
const ROOMS = [
  { n: 1, name: 'חדר 1', cap: 3 },
  { n: 2, name: 'חדר 2', cap: 3 },
];
const roomId = (game, n) => `room:${game}:${n}`;
function roomsFor(game) {
  return ROOMS.map(r => {
    const id = roomId(game, r.n);
    return { id, name: r.name, cap: r.cap, people: [...(voice.get(id) || [])].map(uid => ({ id: uid, name: db.users[uid]?.name || '' })) };
  });
}
// כל אחד נמצא בשיחה קולית אחת בכל פעם
function leaveAllVoice(uid) { for (const gid of [...voice.keys()]) leaveVoice(gid, uid); }

// ---------- קבוצות וחדרים ----------
const voice = new Map(); // groupId -> Set(userId): מי נמצא עכשיו בשיחה הקולית של הקבוצה
const isMember = (g, uid) => g && g.members.includes(uid);
function groupView(g, uid) {
  return {
    id: g.id, name: g.name, open: g.open, owner: g.owner === uid, ownerId: g.owner, member: isMember(g, uid),
    members: g.members.map(id => db.users[id]).filter(Boolean).map(publicUser),
    voice: [...(voice.get(g.id) || [])],
  };
}
// הקבוצות שאני חבר בהן + כל החדרים הפתוחים של המשחק שלי
function groupsFor(u) {
  return Object.values(db.groups).filter(g => g.game === u.game && (g.open || isMember(g, u.id))).map(g => groupView(g, u.id));
}
function addGroupMessage(g, from, text, kind = 'text') {
  const m = { id: crypto.randomUUID(), from, fromName: db.users[from]?.name || '', group: g.id, text, time: Date.now(), kind };
  db.messages.push(m);
  save();
  for (const id of g.members) send(id, 'message', m);
  return m;
}
function leaveVoice(gid, uid) {
  const set = voice.get(gid);
  if (!set || !set.delete(uid)) return false;
  if (!set.size) voice.delete(gid);
  return true;
}

function auth(id, token) {
  const u = db.users[id];
  return u && u.token === token ? u : null;
}

// ---------- עזרי HTTP ----------
function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', c => { body += c; if (body.length > 2e5) req.destroy(); });
    req.on('end', () => { try { resolve(JSON.parse(body || '{}')); } catch (e) { reject(e); } });
    req.on('error', reject);
  });
}
function json(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(obj));
}
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'application/javascript', '.png': 'image/png' };

function addMessage(from, to, text, kind = 'text') {
  const m = { id: crypto.randomUUID(), from, to, text, time: Date.now(), kind };
  db.messages.push(m);
  save();
  send(to, 'message', m);
  send(from, 'message', m);
  return m;
}

// ---------- נתיבים ----------
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');

  try {
    // הרשמה עם שם משתמש וסיסמה
    if (req.method === 'POST' && url.pathname === '/api/register') {
      const { username, password } = await readBody(req);
      const un = String(username || '').trim();
      const pw = String(password || '');
      if (!/^[\p{L}\p{N}_.\-]{3,20}$/u.test(un)) return json(res, 400, { error: 'שם המשתמש צריך להיות 3-20 תווים: אותיות, מספרים, _ . או -' });
      if (pw.length < 6 || pw.length > 200) return json(res, 400, { error: 'הסיסמה צריכה להיות לפחות 6 תווים' });
      if (pw.toLowerCase() === un.toLowerCase()) return json(res, 400, { error: 'הסיסמה לא יכולה להיות זהה לשם המשתמש' });
      if (findAccount(un)) return json(res, 409, { error: 'שם המשתמש הזה כבר תפוס. בחר שם אחר.' });
      const salt = crypto.randomBytes(16).toString('hex');
      const a = { id: crypto.randomUUID(), username: un, salt, hash: hashPass(pw, salt), created: Date.now() };
      db.accounts[a.id] = a;
      return json(res, 200, { session: newSession(a.id), ...accountInfo(a) });
    }

    // התחברות
    if (req.method === 'POST' && url.pathname === '/api/login') {
      const ip = req.socket.remoteAddress;
      if (tooMany(ip)) return json(res, 429, { error: 'יותר מדי ניסיונות. נסה שוב בעוד כמה דקות.' });
      const { username, password } = await readBody(req);
      const a = findAccount(String(username || '').trim());
      const ok = a && crypto.timingSafeEqual(Buffer.from(a.hash, 'hex'), Buffer.from(hashPass(String(password || ''), a.salt), 'hex'));
      if (!ok) { addFail(ip); return json(res, 401, { error: 'שם משתמש או סיסמה לא נכונים' }); }
      return json(res, 200, { session: newSession(a.id), ...accountInfo(a) });
    }

    // הגדרות לדפדפן: האם כניסה עם Google פעילה
    if (req.method === 'GET' && url.pathname === '/api/config') {
      return json(res, 200, { googleClientId: GOOGLE_CLIENT_ID });
    }

    // כניסה עם Google: הדפדפן מקבל מ-Google אסימון חתום, והשרת בודק אותו מול Google
    if (req.method === 'POST' && url.pathname === '/api/google') {
      if (!GOOGLE_CLIENT_ID) return json(res, 400, { error: 'כניסה עם Google לא מוגדרת באתר' });
      const { credential } = await readBody(req);
      if (!credential || typeof credential !== 'string' || credential.length > 5000) return json(res, 400, { error: 'כניסה עם Google נכשלה' });
      let info;
      try {
        const r = await fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(credential));
        info = await r.json();
        if (!r.ok) throw new Error();
      } catch { return json(res, 401, { error: 'כניסה עם Google נכשלה. נסה שוב.' }); }
      const okIssuer = info.iss === 'accounts.google.com' || info.iss === 'https://accounts.google.com';
      const verified = info.email_verified === true || info.email_verified === 'true';
      if (info.aud !== GOOGLE_CLIENT_ID || !okIssuer || Number(info.exp) * 1000 < Date.now() || !info.email || !verified) {
        return json(res, 401, { error: 'כניסה עם Google נכשלה' });
      }
      const email = String(info.email).toLowerCase();
      let a = Object.values(db.accounts).find(x => x.googleId === info.sub);
      if (!a) {
        a = { id: crypto.randomUUID(), googleId: info.sub, email, created: Date.now() };
        db.accounts[a.id] = a;
      }
      a.email = email;
      return json(res, 200, { session: newSession(a.id), ...accountInfo(a) });
    }

    // מי מחובר
    if (req.method === 'POST' && url.pathname === '/api/me') {
      const { session } = await readBody(req);
      const a = accountOf(session);
      if (!a) return json(res, 401, { error: 'צריך להתחבר מחדש' });
      return json(res, 200, accountInfo(a));
    }

    // התנתקות
    if (req.method === 'POST' && url.pathname === '/api/logout') {
      const { session } = await readBody(req);
      delete db.sessions[session];
      save();
      return json(res, 200, { ok: true });
    }

    // כניסה למשחק: השם שלך במשחק שייך לחשבון שלך
    if (req.method === 'POST' && url.pathname === '/api/join') {
      const { session, game } = await readBody(req);
      const a = accountOf(session);
      if (!a) return json(res, 401, { error: 'צריך להתחבר מחדש' });
      const g = String(game || '').trim().slice(0, 60);
      if (!g) return json(res, 400, { error: 'חסר משחק' });
      if (!a.display) return json(res, 400, { error: 'צריך לבחור שם קודם', needName: true });
      const n = a.display;
      // לכל חשבון יש פרופיל אחד בכל משחק (בשביל חברים, קבוצות והודעות), תמיד עם השם של האתר
      let u = Object.values(db.users).find(x => x.account === a.id && x.game.toLowerCase() === g.toLowerCase());
      if (u) { u.name = n; }
      else {
        u = { id: crypto.randomUUID(), token: crypto.randomBytes(24).toString('hex'), account: a.id, game: g, name: n, created: Date.now() };
        db.users[u.id] = u;
      }
      save();
      broadcastPlayers(u.game);
      return json(res, 200, { id: u.id, token: u.token, name: u.name, game: u.game });
    }

    // בחירה או החלפה של השם באתר
    if (req.method === 'POST' && url.pathname === '/api/name') {
      const { session, name } = await readBody(req);
      const a = accountOf(session);
      if (!a) return json(res, 401, { error: 'צריך להתחבר מחדש' });
      const r = checkDisplay(a, name);
      if (r.error) return json(res, 400, { error: r.error });
      a.display = r.name;
      // השם מתעדכן בכל המשחקים, ומי שמחובר רואה את זה מיד
      const games = new Set();
      for (const u of Object.values(db.users)) if (u.account === a.id) { u.name = r.name; games.add(u.game); send(u.id, 'myname', { name: r.name }); }
      save();
      for (const g of games) broadcastPlayers(g);
      return json(res, 200, { display: r.name });
    }

    // ערוץ אירועים בזמן אמת
    if (req.method === 'GET' && url.pathname === '/api/events') {
      const u = auth(url.searchParams.get('id'), url.searchParams.get('token'));
      if (!u) { res.writeHead(401); return res.end(); }
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
      if (!online.has(u.id)) online.set(u.id, new Set());
      online.get(u.id).add(res);
      // היסטוריית השיחות של המשתמש
      const myGroups = new Set(Object.values(db.groups).filter(g => isMember(g, u.id)).map(g => g.id));
      const history = db.messages.filter(m => m.group ? myGroups.has(m.group) : (m.from === u.id || m.to === u.id));
      res.write(`event: history\ndata: ${JSON.stringify(history)}\n\n`);
      res.write(`event: social\ndata: ${JSON.stringify(socialFor(u.id))}\n\n`);
      broadcastPlayers(u.game);
      const ping = setInterval(() => res.write(': ping\n\n'), 25000);
      req.on('close', () => {
        clearInterval(ping);
        const set = online.get(u.id);
        if (set) { set.delete(res); if (!set.size) online.delete(u.id); }
        // מי שהתנתק יוצא מכל השיחות הקוליות הקבוצתיות
        if (!online.has(u.id)) for (const gid of [...voice.keys()]) leaveVoice(gid, u.id);
        broadcastPlayers(u.game);
      });
      return;
    }

    // הודעת טקסט (נשמרת, ונמסרת גם אם הצד השני לא מחובר עכשיו)
    if (req.method === 'POST' && url.pathname === '/api/message') {
      const { id, token, to, group, text } = await readBody(req);
      const u = auth(id, token);
      const t = String(text || '').trim().slice(0, 1000);
      if (group) {
        const g = db.groups[group];
        if (!u || !t || !isMember(g, u.id)) return json(res, 400, { error: 'לא ניתן לשלוח' });
        addGroupMessage(g, u.id, t);
        return json(res, 200, { ok: true });
      }
      if (!u || !db.users[to] || !t || to === u.id) return json(res, 400, { error: 'לא ניתן לשלוח' });
      if (blockedBy(u.id, to)) return json(res, 403, { error: 'חסמת את השחקן הזה. בטל את החסימה כדי לשלוח לו הודעות.' });
      if (blockedBy(to, u.id)) return json(res, 403, { error: 'לא ניתן לשלוח הודעה לשחקן הזה.' });
      addMessage(u.id, to, t);
      return json(res, 200, { ok: true });
    }

    // תיווך לשיחה קולית: offer / answer / ice / hangup / reject / busy
    if (req.method === 'POST' && url.pathname === '/api/signal') {
      const { id, token, to, type, data } = await readBody(req);
      const u = auth(id, token);
      if (!u || !db.users[to]) return json(res, 400, { error: 'לא ניתן' });
      if (type.startsWith('g-')) {
        // שיחה קולית בקבוצה: מותר רק בין שני אנשים שנמצאים כרגע באותה שיחה קבוצתית
        if (!['g-offer', 'g-answer', 'g-ice'].includes(type)) return json(res, 400, { error: 'סוג לא מוכר' });
        const set = voice.get(data?.group);
        if (!set || !set.has(u.id) || !set.has(to)) return json(res, 400, { error: 'לא בשיחה' });
        const delivered = send(to, 'signal', { from: u.id, fromName: u.name, type, data });
        return json(res, 200, { ok: true, delivered });
      }
      if (!['offer', 'answer', 'ice', 'hangup', 'reject', 'busy'].includes(type)) return json(res, 400, { error: 'סוג לא מוכר' });
      // חסימה: אי אפשר להתקשר (סיום שיחה עדיין עובר)
      if (['offer', 'answer', 'ice'].includes(type) && eitherBlocked(u.id, to)) return json(res, 200, { ok: false, delivered: false, blocked: true });
      const delivered = send(to, 'signal', { from: u.id, fromName: u.name, type, data });
      return json(res, 200, { ok: true, delivered });
    }

    // ---------- קבוצות וחדרים ----------
    if (req.method === 'POST' && url.pathname.startsWith('/api/group/')) {
      const body = await readBody(req);
      const u = auth(body.id, body.token);
      if (!u) return json(res, 401, { error: 'צריך להתחבר מחדש' });
      const action = url.pathname.slice('/api/group/'.length);
      const sameGame = uid => db.users[uid] && db.users[uid].game === u.game && uid !== u.id;

      // יצירת קבוצה פרטית או חדר פתוח
      if (action === 'create') {
        const name = String(body.name || '').trim().slice(0, 40);
        if (!name) return json(res, 400, { error: 'צריך לתת שם' });
        if (Object.values(db.groups).filter(g => g.owner === u.id).length >= 30) return json(res, 400, { error: 'יותר מדי קבוצות' });
        const wanted = [...new Set(Array.isArray(body.members) ? body.members : [])].filter(sameGame).slice(0, 49);
        // מי שחסם אותי לא נכנס לקבוצה שלי
        const skipped = wanted.filter(id => blockedBy(id, u.id));
        const add = wanted.filter(id => !blockedBy(id, u.id));
        const g = { id: crypto.randomUUID(), game: u.game, name, open: !!body.open, owner: u.id, members: [u.id, ...add], created: Date.now() };
        db.groups[g.id] = g;
        addGroupMessage(g, u.id, `${u.name} פתח את ${g.open ? 'החדר' : 'הקבוצה'}`, 'system');
        broadcastPlayers(u.game);
        warnBlocked(g, g.members);
        return json(res, 200, { group: g.id, skipped: skipped.map(id => db.users[id].name) });
      }

      const g = db.groups[body.group];
      if (!g || g.game !== u.game) return json(res, 404, { error: 'הקבוצה לא נמצאה' });

      // הצטרפות לחדר פתוח
      if (action === 'join') {
        if (!g.open) return json(res, 403, { error: 'זו קבוצה פרטית. רק חבר בה יכול להוסיף אותך.' });
        if ((g.banned || []).includes(u.id)) return json(res, 403, { error: 'הוציאו אותך מהחדר הזה. רק חבר בו יכול להחזיר אותך.' });
        if (!isMember(g, u.id)) {
          if (g.members.length >= 50) return json(res, 400, { error: 'החדר מלא' });
          g.members.push(u.id);
          addGroupMessage(g, u.id, `${u.name} הצטרף`, 'system');
          broadcastPlayers(u.game);
          send(u.id, 'history', db.messages.filter(m => m.group ? isMember(db.groups[m.group], u.id) : (m.from === u.id || m.to === u.id)));
          warnBlocked(g, [u.id]);
        }
        return json(res, 200, { ok: true });
      }

      if (!isMember(g, u.id)) return json(res, 403, { error: 'אתה לא חבר בקבוצה הזו' });

      // הוספת אנשים (כל חבר יכול להוסיף)
      if (action === 'add') {
        const wanted = [...new Set(Array.isArray(body.members) ? body.members : [])].filter(id => sameGame(id) && !isMember(g, id));
        const skipped = wanted.filter(id => blockedBy(id, u.id));
        const add = wanted.filter(id => !blockedBy(id, u.id));
        if (!add.length) return json(res, 400, { error: skipped.length ? `לא ניתן להוסיף את ${skipped.map(id => db.users[id].name).join(', ')}` : 'לא נבחרו אנשים' });
        if (g.members.length + add.length > 50) return json(res, 400, { error: 'אפשר עד 50 אנשים בקבוצה' });
        g.members.push(...add);
        g.banned = (g.banned || []).filter(id => !add.includes(id));   // מי שהוחזר כבר לא מורחק
        addGroupMessage(g, u.id, `${u.name} הוסיף את ${add.map(id => db.users[id].name).join(', ')}`, 'system');
        broadcastPlayers(u.game);
        for (const id of add) send(id, 'history', db.messages.filter(m => m.group ? isMember(db.groups[m.group], id) : (m.from === id || m.to === id)));
        warnBlocked(g, add);
        return json(res, 200, { ok: true, skipped: skipped.map(id => db.users[id].name) });
      }

      // ----- רק מי שפתח את הקבוצה (בעל הכתר) -----
      // הוצאת חבר מהקבוצה
      if (action === 'kick') {
        if (g.owner !== u.id) return json(res, 403, { error: 'רק מי שפתח את הקבוצה יכול להוציא אנשים' });
        const k = body.member;
        if (k === u.id || !isMember(g, k)) return json(res, 400, { error: 'השחקן לא בקבוצה' });
        leaveVoice(g.id, k);
        g.members = g.members.filter(id => id !== k);
        (g.banned ||= []).push(k);     // בחדר פתוח: לא יכול להצטרף שוב לבד
        addGroupMessage(g, u.id, `${u.name} הוציא את ${db.users[k]?.name || ''}`, 'system');
        send(k, 'left', { group: g.id, reason: 'kicked', groupName: g.name });
        broadcastPlayers(u.game);
        return json(res, 200, { ok: true });
      }
      // מחיקת הקבוצה עם כל ההודעות שלה
      if (action === 'delete') {
        if (g.owner !== u.id) return json(res, 403, { error: 'רק מי שפתח את הקבוצה יכול למחוק אותה' });
        voice.delete(g.id);
        delete db.groups[g.id];
        db.messages = db.messages.filter(m => m.group !== g.id);
        save();
        for (const id of g.members) send(id, 'left', { group: g.id, reason: id === u.id ? 'deleted-by-me' : 'deleted', groupName: g.name });
        broadcastPlayers(u.game);
        return json(res, 200, { ok: true });
      }

      // יציאה מהקבוצה. קבוצה שנשארה ריקה נמחקת עם ההודעות שלה
      if (action === 'leave') {
        leaveVoice(g.id, u.id);
        g.members = g.members.filter(id => id !== u.id);
        if (!g.members.length) {
          delete db.groups[g.id];
          db.messages = db.messages.filter(m => m.group !== g.id);
          save();
        } else {
          if (g.owner === u.id) {
            // הכתר עובר הלאה: לחבר הבא ברשימה
            g.owner = g.members[0];
            addGroupMessage(g, u.id, `👑 ${db.users[g.owner]?.name || ''} מנהל עכשיו את הקבוצה`, 'system');
          }
          addGroupMessage(g, u.id, `${u.name} יצא`, 'system');
        }
        send(u.id, 'left', { group: g.id });
        broadcastPlayers(u.game);
        return json(res, 200, { ok: true });
      }

      // כניסה ויציאה מהשיחה הקולית של הקבוצה
      if (action === 'voice') {
        if (body.join) {
          if (!voice.has(g.id)) voice.set(g.id, new Set());
          const set = voice.get(g.id);
          if (set.size >= 8) return json(res, 400, { error: 'בשיחה הקולית יש כבר 8 אנשים' });
          leaveAllVoice(u.id);
          const others = [...set];
          set.add(u.id);
          voice.set(g.id, set);
          // מי שפותח שיחה קבוצתית: מצלצלים לחברי הקבוצה שמחוברים עכשיו (send מגיע רק למחוברים)
          if (!others.length) for (const id of g.members) if (id !== u.id && !blockedBy(id, u.id)) send(id, 'gring', { group: g.id, groupName: g.name, fromName: u.name });
          broadcastPlayers(u.game);
          return json(res, 200, { peers: others });   // המצטרף מתקשר לכל מי שכבר בשיחה
        }
        leaveVoice(g.id, u.id);
        broadcastPlayers(u.game);
        return json(res, 200, { ok: true });
      }
      return json(res, 404, { error: 'לא נמצא' });
    }

    // ---------- חדרי שיחה ----------
    if (req.method === 'POST' && (url.pathname === '/api/room/join' || url.pathname === '/api/room/leave')) {
      const body = await readBody(req);
      const u = auth(body.id, body.token);
      if (!u) return json(res, 401, { error: 'צריך להתחבר מחדש' });
      const r = ROOMS.find(x => roomId(u.game, x.n) === body.room);
      if (!r) return json(res, 404, { error: 'החדר לא נמצא' });
      const id = body.room;
      if (url.pathname === '/api/room/leave') {
        leaveVoice(id, u.id);
        broadcastPlayers(u.game);
        return json(res, 200, { ok: true });
      }
      const set = voice.get(id) || new Set();
      if (set.has(u.id)) return json(res, 200, { peers: [...set].filter(x => x !== u.id) });
      if (set.size >= r.cap) return json(res, 400, { error: `${r.name} מלא (${set.size}/${r.cap}). נסה חדר אחר.` });
      // מי שחסם אותך לא ישמע אותך גם בחדר
      if ([...set].some(x => blockedBy(x, u.id))) return json(res, 403, { error: 'לא ניתן להיכנס לחדר הזה כרגע.' });
      leaveAllVoice(u.id);
      const others = [...set];
      set.add(u.id);
      voice.set(id, set);
      broadcastPlayers(u.game);
      return json(res, 200, { peers: others });
    }

    // ---------- חברים וחסימות ----------
    if (req.method === 'POST' && url.pathname.startsWith('/api/social/')) {
      const body = await readBody(req);
      const u = auth(body.id, body.token);
      if (!u) return json(res, 401, { error: 'צריך להתחבר מחדש' });
      const action = url.pathname.slice('/api/social/'.length);
      const o = db.users[body.other];
      if (!o || o.id === u.id || o.game !== u.game) return json(res, 400, { error: 'השחקן לא נמצא' });
      const done = () => {
        save();
        send(u.id, 'social', socialFor(u.id)); send(o.id, 'social', socialFor(o.id));
        broadcastPlayers(u.game);
        return json(res, 200, { ok: true });
      };
      if (action === 'request') {
        if (blockedBy(u.id, o.id)) return json(res, 400, { error: 'חסמת את השחקן הזה. בטל קודם את החסימה.' });
        if (blockedBy(o.id, u.id)) return json(res, 400, { error: 'לא ניתן לשלוח בקשת חברות לשחקן הזה.' });
        if (areFriends(u.id, o.id)) return done();
        // אם הוא כבר שלח לי בקשה, זה אישור
        if (db.requests.some(r => r.from === o.id && r.to === u.id)) {
          dropRequests(u.id, o.id);
          (db.friends[u.id] ||= []).push(o.id); (db.friends[o.id] ||= []).push(u.id);
          return done();
        }
        if (db.requests.filter(r => r.from === u.id).length >= 100) return json(res, 400, { error: 'יותר מדי בקשות פתוחות' });
        if (!db.requests.some(r => r.from === u.id && r.to === o.id)) db.requests.push({ from: u.id, to: o.id, time: Date.now() });
        send(o.id, 'friendreq', { from: u.id, name: u.name });
        return done();
      }
      if (action === 'accept') {
        if (!db.requests.some(r => r.from === o.id && r.to === u.id)) return json(res, 400, { error: 'אין בקשה כזו' });
        dropRequests(u.id, o.id);
        if (!areFriends(u.id, o.id)) { (db.friends[u.id] ||= []).push(o.id); (db.friends[o.id] ||= []).push(u.id); }
        return done();
      }
      if (action === 'decline') { db.requests = db.requests.filter(r => !(r.from === o.id && r.to === u.id)); return done(); }
      if (action === 'cancel') { db.requests = db.requests.filter(r => !(r.from === u.id && r.to === o.id)); return done(); }
      if (action === 'unfriend') { unfriend(u.id, o.id); return done(); }
      if (action === 'block') {
        if (!blockedBy(u.id, o.id)) (db.blocks[u.id] ||= []).push(o.id);
        unfriend(u.id, o.id); dropRequests(u.id, o.id);
        return done();
      }
      if (action === 'unblock') { db.blocks[u.id] = (db.blocks[u.id] || []).filter(x => x !== o.id); return done(); }
      return json(res, 404, { error: 'לא נמצא' });
    }

    // רישום שיחה קולית שהסתיימה בהיסטוריה
    if (req.method === 'POST' && url.pathname === '/api/calllog') {
      const { id, token, to, seconds, missed } = await readBody(req);
      const u = auth(id, token);
      if (!u || !db.users[to]) return json(res, 400, { error: 'לא ניתן' });
      const s = Math.max(0, Math.min(86400, Number(seconds) || 0));
      const text = missed ? 'שיחה קולית שלא נענתה' :
        `שיחה קולית · ${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
      addMessage(u.id, to, text, 'call');
      return json(res, 200, { ok: true });
    }

    // מחיקת היסטוריית שיחה עם שחקן מסוים (רק אצל שני הצדדים בבת אחת)
    if (req.method === 'POST' && url.pathname === '/api/clear') {
      const { id, token, with: other } = await readBody(req);
      const u = auth(id, token);
      if (!u) return json(res, 400, { error: 'לא ניתן' });
      db.messages = db.messages.filter(m => !((m.from === u.id && m.to === other) || (m.from === other && m.to === u.id)));
      save();
      send(u.id, 'cleared', { with: other });
      send(other, 'cleared', { with: u.id });
      broadcastPlayers(u.game);
      return json(res, 200, { ok: true });
    }
  } catch {
    return json(res, 400, { error: 'בקשה לא תקינה' });
  }

  // קבצים סטטיים
  const file = url.pathname === '/' ? '/index.html' : url.pathname;
  const full = path.normalize(path.join(PUBLIC, file));
  if (!full.startsWith(PUBLIC + path.sep)) { res.writeHead(403); return res.end(); }
  fs.readFile(full, (err, data) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': (TYPES[path.extname(full)] || 'text/plain') + '; charset=utf-8' });
    res.end(data);
  });
});

loadData().then(() => {
  server.listen(PORT, () => console.log(`האתר רץ בכתובת http://localhost:${PORT}`));
}).catch(e => {
  console.error('לא הצלחתי לטעון את הנתונים:', e.message);
  process.exit(1);
});
