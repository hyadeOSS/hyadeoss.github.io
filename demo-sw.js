/* HyadeOS online demo: a service worker that plays the kernel.
 *
 * It lives at the site root so its scope covers the desktop's own URLs. It only touches
 *   /api/*                                   answered here (see mock() below)
 *   /desktop/, /lockscreen/, /splash/        served from /demo/os/
 * Everything else on the site goes through untouched.
 *
 * What the visitor does (files, notes, calendar, quick settings) is kept in IndexedDB of this
 * browser. Nothing is sent anywhere. "Reset" in the demo page clears it (message "reset").
 */
const VERSION = '2';
const OS = '/demo/os';
const OS_PATHS = /^\/(desktop|lockscreen|splash)\//;
const DB_NAME = 'hyadeos-demo';
// The kernel's addresses outside /api/ that the desktop posts to.
const KERNEL_POSTS = /^\/(save-settings|clear-settings|set-password|clear-password|login|forgot-password|reset-password|upload-avatar|reset-avatar|upload-wallpaper|upload-live-wallpaper)$/;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('message', e => {
  const port = e.ports && e.ports[0];
  if (e.data && e.data.lang) e.waitUntil(kvSet('lang', e.data.lang === 'it' ? 'it' : 'en').then(() => port && port.postMessage('ok')));
  if (e.data === 'reset') e.waitUntil(resetState().then(() => e.source && e.source.postMessage('reset-done')));
  if (e.data === 'ping' && e.source) e.source.postMessage({ pong: VERSION });
});

self.addEventListener('fetch', e => {
  const req = e.request;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname === '/get-settings' || (req.method === 'POST' && KERNEL_POSTS.test(url.pathname))) { e.respondWith(mock(req, url)); return; }
  if (url.pathname === '/desktop/assets/i18n-data.js') { e.respondWith(i18nData()); return; }
  if (OS_PATHS.test(url.pathname) && (req.method === 'GET' || req.method === 'HEAD')) { e.respondWith(osFile(req, url)); }
});

// The language of the page and its translations, as the kernel's i18n-data.js would send them.
async function i18nData() {
  const language = await kvGet('lang', 'en');
  let dictionary = {};
  let languages = { en: 'English', it: 'Italiano' };
  try { languages = { en: 'English', ...(await (await fetch(OS + '/desktop/assets/locales/languages.json')).json()) }; } catch (e) {}
  if (language !== 'en') { try { dictionary = await (await fetch(OS + '/desktop/assets/locales/' + language + '.json')).json(); } catch (e) {} }
  const data = JSON.stringify({ preference: language, language, languages, dictionary }).replace(/</g, '\\u003c');
  return new Response('window.__hyadeOSI18nData = ' + data + ';\n', { headers: { 'Content-Type': 'application/javascript; charset=utf-8', 'Cache-Control': 'no-store' } });
}

// A server-sent-events stream that stays quiet (the pages fall back to asking when they like).
function quietStream() {
  return new Response(new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode(': connected\n\n')); } }), { headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' } });
}

async function osFile(req, url) {
  const res = await fetch(OS + url.pathname + url.search);
  // the desktop page gets one extra script (demo/inject.js)
  if (url.pathname === '/desktop/com.hyadeos.desktop.html' && res.ok) {
    const html = (await res.text()).replace('</head>', '<script src="/demo/inject.js"></script></head>');
    return new Response(html, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
  }
  // a fresh Response: the page keeps the URL it asked for, so relative links still resolve there
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: res.headers });
}

// ---------- state in IndexedDB ----------
let dbp;
function db() {
  if (!dbp) dbp = new Promise((resolve, reject) => {
    const open = indexedDB.open(DB_NAME, 1);
    open.onupgradeneeded = () => open.result.createObjectStore('kv');
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
  return dbp;
}
async function kvGet(key, fallback) {
  const d = await db();
  return new Promise((resolve, reject) => {
    const r = d.transaction('kv').objectStore('kv').get(key);
    r.onsuccess = () => resolve(r.result === undefined ? fallback : r.result);
    r.onerror = () => reject(r.error);
  });
}
async function kvSet(key, value) {
  const d = await db();
  return new Promise((resolve, reject) => {
    const tx = d.transaction('kv', 'readwrite');
    tx.objectStore('kv').put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
async function resetState() {
  const d = await db();
  return new Promise((resolve, reject) => {
    const tx = d.transaction('kv', 'readwrite');
    tx.objectStore('kv').clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

// ---------- the virtual home folder ----------
const WELCOME = {
  en: 'Welcome to the HyadeOS demo.\n\nThis is the real desktop running in your browser. There is no kernel behind it: the files, notes and calendar you create here are kept in this browser only, and nothing is sent to a server.\n\nTo start again, use Reset in the bar above the desktop.\n',
  it: 'Benvenuto nella demo di HyadeOS.\n\nQuesto è il desktop vero, in esecuzione nel tuo browser. Dietro non c\u2019è un kernel: i file, le note e il calendario che crei qui restano solo in questo browser e niente viene inviato a un server.\n\nPer ricominciare, usa Azzera nella barra sopra il desktop.\n'
};
function freshFs(lang) {
  const now = Date.now();
  const f = {};
  for (const p of ['/home', '/home/Desktop', '/home/Documents', '/home/Downloads', '/home/Music', '/home/Pictures', '/home/Videos']) f[p] = { type: 'folder', mtime: now };
  f['/home/Documents/Welcome.txt'] = { type: 'file', content: WELCOME[lang] || WELCOME.en, mtime: now };
  return f;
}
const getFs = async () => kvGet('fs', null).then(async v => v || freshFs(await kvGet('lang', 'en')));
const saveFs = fs => kvSet('fs', fs);
const clean = p => '/' + String(p || '/home').split('/').filter(Boolean).join('/');
const parentOf = p => p.slice(0, p.lastIndexOf('/')) || '/';
const baseOf = p => p.slice(p.lastIndexOf('/') + 1);
const okName = n => typeof n === 'string' && n.trim() && n !== '.' && n !== '..' && !/[\\/]/.test(n);
function entry(path, e) {
  const name = baseOf(path);
  if (e.type === 'folder') return { name, type: 'folder', ext: '', size: '--', bytes: -1, date: new Date(e.mtime).toLocaleDateString('en-US'), mtime: e.mtime };
  const dot = name.lastIndexOf('.');
  const bytes = e.blob ? e.blob.size : new TextEncoder().encode(e.content || '').length;
  return { name, type: 'file', ext: dot > 0 ? name.slice(dot + 1).toLowerCase() : '', size: bytes < 1024 ? bytes + ' B' : (bytes / 1024).toFixed(1) + ' KB', bytes, date: new Date(e.mtime).toLocaleDateString('en-US'), mtime: e.mtime };
}

// ---------- the API ----------
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
// Whatever needs a real kernel says so: the demo never reports a success it did not perform.
const SORRY = {
  any: ['This is not available in the demo.', 'Questa funzione non è disponibile nella demo.'],
  network: ['Network control is not available in the demo.', 'La gestione della rete non è disponibile nella demo.'],
  apps: ['Installing apps is not available in the demo.', 'L\u2019installazione di app non è disponibile nella demo.'],
  files: ['This file action is not available in the demo.', 'Questa operazione sui file non è disponibile nella demo.'],
  accounts: ['Accounts and passwords are not available in the demo.', 'Account e password non sono disponibili nella demo.']
};
const NOT_IN_DEMO = async (what) => json({ success: false, demo: true, unsupported: true, error: SORRY[what || 'any'][(await kvGet('lang', 'en')) === 'it' ? 1 : 0] }, 501);
const USER = { id: 'owner', username: 'Demo', admin: true, owner: true, guest: false, limits: null };
const QS = { wifi: true, bluetooth: false, dnd: false, powerMode: 'Balanced', connectedWifi: 'Demo network', connectedBt: null, isEthernet: false, unavailable: { wifi: false, volume: false } };
// The version of the desktop copy in demo/os (written by tools/build-demo.sh).
async function osText(name) { try { const r = await fetch(OS + '/' + name); return r.ok ? (await r.text()).trim() : ''; } catch (e) { return ''; } }
const osVersion = async () => (await osText('VERSION')) || 'demo';

// The Store's list, merged the way the kernel does it: the published catalog, plus the entries that
// only the copy shipped with the system has. Offline, the shipped copy alone.
const CATALOG = 'https://raw.githubusercontent.com/hyadeOSS/store/main/store-catalog.json';
async function catalog() {
  let shipped = [];
  try { shipped = await (await fetch(OS + '/store-catalog.json')).json(); } catch (e) {}
  try {
    const r = await fetch(CATALOG);
    const list = r.ok ? await r.json() : null;
    if (Array.isArray(list)) return list.concat(shipped.filter(a => !list.some(b => b.id === a.id)));
  } catch (e) {}
  return shipped;
}

// Preferences the desktop saves. Name and email belong to an account, which the demo has not got.
async function savePreferences(req) {
  const { username, email, ...rest } = await body(req);
  if (username !== undefined || email !== undefined) return NOT_IN_DEMO('accounts');
  await kvSet('prefs', { ...(await kvGet('prefs', {})), ...rest });
  return json({ success: true });
}

async function body(req) { try { return await req.json(); } catch (e) { return {}; } }

async function mock(req, url) {
  const m = req.method, p = url.pathname;
  try {
    if (m === 'GET' && p === '/api/system/health') return json({ status: 'ok', instanceId: null, updating: false });
    if (m === 'GET' && (p === '/api/network/events' || p === '/api/system/bt-events')) return quietStream();
    if (m === 'GET' && p === '/get-settings') return json({ ...(await kvGet('prefs', {})), desktopStyle: await kvGet('style', {}), updateChannel: 'stable', language: await kvGet('lang', 'en'), quickSettings: { ...QS, ...(await kvGet('qs', {})) }, storeSources: { insiders: false }, rules: [], rulesEnabled: true, calendarEvents: await kvGet('events', []), installId: 'demo', hasPassword: false, appsOrigin: '', currentUser: USER });
    if (m === 'POST' && p === '/save-settings') return savePreferences(req);
    if (m === 'POST' && KERNEL_POSTS.test(p)) return NOT_IN_DEMO(/password|login/.test(p) ? 'accounts' : 'any');
    if (m === 'POST' && p === '/api/desktop-style') { const style = await body(req); await kvSet('style', style); return json({ success: true, desktopStyle: style }); }
    // --- account ---
    if (m === 'GET' && p === '/api/users/me.js') return new Response('window.hyadeOSUser = {"id":"owner","owner":true,"admin":true,"guest":false,"limits":null};\nwindow.hyadeOSUserKey = key => window.hyadeOSUser.owner ? key : key + "@" + window.hyadeOSUser.id;\n', { headers: { 'Content-Type': 'application/javascript; charset=utf-8', 'Cache-Control': 'no-store' } });
    if (m === 'GET' && p === '/api/users/me') return json({ success: true, user: USER });
    if (m === 'GET' && p === '/api/users') return json({ success: true, users: [USER], me: USER, guestEnabled: false });
    if (m === 'GET' && p === '/api/users/login-list') return json({ success: true, users: [] });
    if (m === 'GET' && p.startsWith('/api/users/avatar/')) return osFile(req, new URL('/desktop/assets/avatar.png', url));
    // --- system ---
    if (m === 'GET' && p === '/api/system/version') return json({ version: await osVersion(), changelog: 'Online demo' });
    if (m === 'GET' && p === '/api/system/about') return json({ version: await osVersion(), buildDate: (await osText('BUILD_DATE')) || undefined });
    if (m === 'GET' && p === '/api/system/desktops') return json({ success: true, desktops: ['com.hyadeos.desktop.html'] });
    if (m === 'POST' && p === '/api/system/set-volume') {
      // the volume of the demo's own apps: nothing outside this page changes
      await kvSet('qs', { ...(await kvGet('qs', {})), volume: (await body(req)).volume });
      return json({ success: true });
    }
    if (m === 'GET' && p === '/api/media/session') return json({ success: true, session: null });
    if (m === 'GET' && p === '/api/system/storage') return json({ success: true, totalBytes: 256e9, usedBytes: 14e9, usagePercent: 5.5 });
    if (m === 'GET' && p === '/api/system/battery') return json({ present: false });
    if (m === 'GET' && p === '/api/system/bt-devices') return json({ success: true, devices: [] });
    if (m === 'GET' && p === '/api/system/ethernet-stats') return json({ success: true, interfaces: [{ name: 'eth0', ip: '192.0.2.2', status: 'Connected' }] });
    if (m === 'GET' && p === '/api/system/update-channel') return json({ channel: 'stable' });
    if (m === 'GET' && p === '/api/system/check-update') { const v = await osVersion(); return json({ updateAvailable: false, current: v, latest: v, rolloutWaiting: false, older: false, channel: 'stable' }); }
    if (m === 'GET' && p === '/api/system/check-sota-update') return json({ success: true, updateAvailable: false, updates: [] });
    if (m === 'GET' && p === '/api/system/health-report') return json({ version: await osVersion(), channel: 'stable', platform: 'Browser demo', node: '-', uptime: 0, systemUptime: 0, memory: { kernel: 0, free: 0, total: 0 }, disk: { free: 242e9, total: 256e9 }, lastUpdate: null, apps: 0, log: { available: false, problems: [] } });
    if (m === 'GET' && p === '/api/system/boot-assets') return json({ requiredWallpaper: '/desktop/assets/wallpaper.factory.png', icons: [], optionalAssets: [] });
    if (m === 'GET' && p === '/api/preferences') return json({ sendReports: false, verified: false, email: '', anonymousStats: false });
    if (m === 'GET' && p === '/api/activation') return json({ success: true, activated: false, email: '', username: '', activatedAt: null, mailAvailable: false });
    if (m === 'GET' && p === '/api/wallpaper/live') return json({ url: null });
    if (m === 'GET' && p === '/api/system/quick-settings') return json({ ...QS, ...(await kvGet('qs', {})) });
    if (m === 'POST' && p === '/api/system/quick-settings') {
      const next = { ...(await kvGet('qs', {})), ...(await body(req)) };
      await kvSet('qs', next);
      return json({ success: true, ...QS, ...next });
    }
    // --- network (a pretend Wi-Fi: the panel shows a connected network) ---
    if (m === 'GET' && p === '/api/network/status') return json({ success: true, available: true, known: true, radio: true, connected: 'Demo network', ssid: 'Demo network', ip: '192.0.2.10', networks: [{ ssid: 'Demo network', signal: 80, secure: true, connected: true }], scannedAt: Date.now(), stale: false, saved: ['Demo network'], op: 'idle', target: '', phase: '', startedAt: 0, queued: 0, error: null, internet: 'ok', internetAt: Date.now(), updatedAt: Date.now() });
    if (m === 'GET' && p === '/api/network/saved') return json({ success: true, saved: ['Demo network'] });
    // the desktop scans by itself at start: the pretend network is simply still there
    if (m === 'POST' && p === '/api/network/scan') return json({ success: true, demo: true });
    if (p.startsWith('/api/network/')) return NOT_IN_DEMO('network');
    // --- rules, calendar, notes ---
    if (m === 'GET' && p === '/api/rules') return json([]);
    if (m === 'GET' && p === '/api/rules/enabled') return json({ enabled: true });
    if (m === 'GET' && p === '/api/rules/notifications') return json([]);
    if (p === '/api/calendar/events' || p.startsWith('/api/calendar/events/')) return calendar(req, p, m);
    if (p === '/api/system/notes') {
      if (m === 'GET') return json(await kvGet('notes', []));
      if (m === 'POST') { const list = await body(req); if (!Array.isArray(list)) return json({ success: false, error: 'Expected a list of notes.' }, 400); await kvSet('notes', list); return json({ success: true }); }
    }
    // --- files ---
    if (p.startsWith('/api/system/files')) return files(req, url, p, m);
    // --- store: the catalog is real, installing needs a real kernel ---
    if (m === 'GET' && p === '/api/store/catalog') return json(await catalog());
    if (m === 'GET' && p === '/api/store/sources') return json({ stable: true, insiders: false });
    if (m === 'GET' && p === '/api/store/check-upgrades') return json({ success: true, upgrades: [] });
    if (m === 'GET' && p === '/api/store/auto-update') return json({ success: true, enabled: false, updated: [] });
    if (p.startsWith('/api/store/') && m !== 'GET') return NOT_IN_DEMO('apps');
    // --- music and services that need an account or hardware ---
    if (m === 'GET' && p === '/api/spotify/status') return json({ success: true, configured: false, connected: false, user: null, redirectUri: '' });
    if (m === 'GET' && p === '/api/lastfm/status') return json({ success: true, configured: false, username: null });
    if (m === 'GET' && p === '/api/music/library') return json({ success: true, tracks: [] });
    // --- anything else ---
    if (m === 'GET') return json({ success: false, demo: true, error: 'Not available in the demo.' }, 404);
    return NOT_IN_DEMO(p.startsWith('/api/users') ? 'accounts' : 'any');
  } catch (err) {
    return json({ success: false, error: String(err && err.message || err) }, 500);
  }
}

async function calendar(req, p, m) {
  const list = await kvGet('events', []);
  if (m === 'GET') return json(list);
  const id = p.split('/')[4];
  if (m === 'POST') {
    const ev = { ...(await body(req)), id: crypto.randomUUID(), created: new Date().toISOString() };
    list.push(ev); await kvSet('events', list); return json({ success: true, event: ev });
  }
  const i = list.findIndex(e => e.id === id);
  if (i < 0) return json({ success: false, error: 'Event not found.' }, 404);
  if (m === 'PUT') { list[i] = { ...list[i], ...(await body(req)), id }; await kvSet('events', list); return json({ success: true, event: list[i] }); }
  if (m === 'DELETE') { list.splice(i, 1); await kvSet('events', list); return json({ success: true }); }
  return json({ success: true });
}

async function files(req, url, p, m) {
  if (p === '/api/system/files' && m === 'GET') {
    const path = clean(url.searchParams.get('path') || '/home');
    if (path === '/device') return json({ success: true, contents: [{ name: '/', type: 'folder', ext: '', size: '--', bytes: -1, date: new Date().toLocaleDateString('en-US'), isVolume: true }], isReadOnly: true });
    if (path.startsWith('/device/')) return json({ success: true, contents: [], isReadOnly: true });
    const fs = await getFs();
    if (!fs[path] || fs[path].type !== 'folder') return json({ success: false, error: 'Directory not found' }, 404);
    const contents = Object.keys(fs).filter(k => k !== path && parentOf(k) === path).map(k => entry(k, fs[k]))
      .sort((a, b) => a.type === b.type ? a.name.localeCompare(b.name) : (a.type === 'folder' ? -1 : 1));
    return json({ success: true, contents, isReadOnly: false });
  }
  if (p === '/api/system/files/content' && m === 'GET') {
    const dir = clean(url.searchParams.get('path')), name = url.searchParams.get('name');
    const f = (await getFs())[dir + '/' + name];
    if (!okName(name) || !f) return json({ success: false, error: 'File not found' }, 404);
    return json({ success: true, content: f.blob ? await f.blob.text() : f.content || '' });
  }
  if (p === '/api/system/files/trash' && m === 'GET') return json({ success: true, items: (await kvGet('trash', [])).map(({ nodes, ...item }) => item).sort((x, y) => y.deletedAt - x.deletedAt) });
  if (p === '/api/system/files/raw' && m === 'GET') return rawFile(url);
  if (p === '/api/system/files/search' && m === 'GET') return search(url);
  if (m !== 'POST') return NOT_IN_DEMO('files');
  if (p === '/api/system/files/upload-raw') return upload(req, url);
  if (p === '/api/system/files/transfer') return transfer(await body(req));
  if (p.startsWith('/api/system/files/trash')) return trash(p, await body(req));
  const b = await body(req), dir = clean(b.path), fs = await getFs();
  if (dir === '/device' || dir.startsWith('/device/')) return json({ success: false, error: 'Directory is read-only' }, 403);
  const save = async () => { await saveFs(fs); return json({ success: true }); };
  if (p === '/api/system/files/create-folder') {
    if (!okName(b.name)) return json({ success: false, error: 'Invalid folder name' }, 400);
    if (fs[dir + '/' + b.name.trim()]) return json({ success: false, error: 'An item with this name already exists' }, 409);
    fs[dir + '/' + b.name.trim()] = { type: 'folder', mtime: Date.now() }; return save();
  }
  if (p === '/api/system/files/content') {
    if (!okName(b.name)) return json({ success: false, error: 'Invalid file name' }, 400);
    const key = dir + '/' + b.name;
    if (b.createOnly && fs[key]) return json({ success: false, error: 'A file with this name already exists' }, 409);
    fs[key] = { type: 'file', content: typeof b.content === 'string' ? b.content : '', mtime: Date.now() }; return save();
  }
  if (p === '/api/system/files/rename') {
    if (!okName(b.oldName) || !okName(b.newName)) return json({ success: false, error: 'Invalid name' }, 400);
    const from = dir + '/' + b.oldName, to = dir + '/' + b.newName;
    if (!fs[from]) return json({ success: false, error: 'Item not found' }, 404);
    if (fs[to] && b.oldName.toLowerCase() !== b.newName.toLowerCase()) return json({ success: false, error: 'An item with this name already exists' }, 409);
    for (const k of Object.keys(fs)) if (k === from || k.startsWith(from + '/')) { fs[to + k.slice(from.length)] = fs[k]; delete fs[k]; }
    return save();
  }
  if (p === '/api/system/files/delete') {
    if (!okName(b.name)) return json({ success: false, error: 'Invalid item name' }, 400);
    const target = dir + '/' + b.name.trim();
    if (!fs[target]) return json({ success: false, error: 'Item not found' }, 404);
    for (const k of Object.keys(fs)) if (k === target || k.startsWith(target + '/')) delete fs[k];
    return save();
  }
  return NOT_IN_DEMO('files');
}

// Everything at or under a path, so a folder travels with its contents.
const under = (fs, root) => Object.keys(fs).filter(k => k === root || k.startsWith(root + '/'));
const inHome = p => p === '/home' || p.startsWith('/home/');
const NOT_FOUND = { success: false, code: 'NOT_FOUND', error: 'The file or folder was not found.' };
// "report.txt" -> "report (2).txt" until free, as the kernel does.
function uniqueName(fs, dir, name) {
  const dot = name.lastIndexOf('.'), base = dot > 0 ? name.slice(0, dot) : name, ext = dot > 0 ? name.slice(dot) : '';
  let n = name;
  for (let i = 2; fs[dir + '/' + n]; i++) n = base + ' (' + i + ')' + ext;
  return n;
}

const TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', svg: 'image/svg+xml', ico: 'image/x-icon', avif: 'image/avif',
  mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', m4a: 'audio/mp4', flac: 'audio/flac', mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', pdf: 'application/pdf',
  txt: 'text/plain; charset=utf-8', md: 'text/plain; charset=utf-8', json: 'text/plain; charset=utf-8', csv: 'text/plain; charset=utf-8', log: 'text/plain; charset=utf-8' };
async function rawFile(url) {
  const name = url.searchParams.get('name'), f = (await getFs())[clean(url.searchParams.get('path')) + '/' + name];
  if (!okName(name) || !f || f.type !== 'file') return json({ success: false, error: 'File not found' }, 404);
  const ext = name.slice(name.lastIndexOf('.') + 1).toLowerCase(), type = TYPES[ext];
  const headers = { 'Content-Type': type || 'application/octet-stream', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
  // as the kernel: only known media types are shown in place (never HTML), and nothing in them runs
  if (ext !== 'pdf') headers['Content-Security-Policy'] = "sandbox; default-src 'none'; img-src 'self' data:; media-src 'self'; style-src 'unsafe-inline'";
  if (!type || url.searchParams.get('download') === '1') headers['Content-Disposition'] = "attachment; filename*=UTF-8''" + encodeURIComponent(name);
  return new Response(f.blob || f.content || '', { headers });
}

async function search(url) {
  const root = clean(url.searchParams.get('path') || '/home'), q = String(url.searchParams.get('q') || '').trim().toLowerCase();
  if (!inHome(root)) return json({ success: false, error: 'Search works inside your home folders' }, 403);
  const fs = await getFs();
  const results = !q ? [] : under(fs, root).filter(k => k !== root && baseOf(k).toLowerCase().includes(q)).slice(0, 300).map(k => ({ ...entry(k, fs[k]), dir: parentOf(k) }));
  return json({ success: true, results, truncated: results.length >= 300 });
}

async function upload(req, url) {
  const dir = clean(url.searchParams.get('path')), name = url.searchParams.get('name'), conflict = url.searchParams.get('conflict');
  const fs = await getFs();
  if (!inHome(dir) || !okName(name) || !fs[dir]) return json({ success: false, error: 'Invalid destination or file name' }, 400);
  const taken = fs[dir + '/' + name];
  if (taken && (conflict === 'fail' || (conflict === 'replace' && taken.type === 'folder'))) return json({ success: false, code: 'NAME_TAKEN', error: 'A file or folder with this name already exists.' }, 409);
  const blob = await req.blob();
  // browser storage is small: say so instead of filling it up
  if (blob.size > 20 * 1048576) return json({ success: false, code: 'TOO_LARGE', params: { mb: 20 }, error: 'The file is larger than 20 MB.' }, 413);
  const final = conflict === 'replace' ? name : uniqueName(fs, dir, name);
  fs[dir + '/' + final] = { type: 'file', blob, mtime: Date.now() };
  await saveFs(fs);
  return json({ success: true, name: final });
}

async function transfer(b) {
  const from = clean(b.fromPath), to = clean(b.toPath), fs = await getFs();
  if (!Array.isArray(b.names) || !b.names.length || !['copy', 'move'].includes(b.mode)) return json({ success: false, error: 'Nothing to copy or move' }, 400);
  if (!inHome(to) || !fs[to]) return json({ success: false, code: 'READ_ONLY', error: 'This folder is read-only.' }, 403);
  const results = b.names.map(name => {
    const source = from + '/' + name;
    if (!okName(name) || !fs[source]) return { name: String(name), code: NOT_FOUND.code, error: NOT_FOUND.error };
    if (to === source || to.startsWith(source + '/')) return { name, code: 'INTO_ITSELF', error: 'A folder cannot be placed inside itself' };
    if (b.mode === 'move' && from === to) return { name, skipped: true };
    const newName = uniqueName(fs, to, name);
    for (const k of under(fs, source)) { fs[to + '/' + newName + k.slice(source.length)] = { ...fs[k] }; if (b.mode === 'move') delete fs[k]; }
    return { name, newName };
  });
  await saveFs(fs);
  const errors = results.filter(r => r.error);
  return json({ success: !errors.length, results, code: errors[0] && errors[0].code, error: errors[0] && errors[0].error }, errors.length === results.length ? 500 : 200);
}

async function trash(p, b) {
  const fs = await getFs(), items = await kvGet('trash', []);
  if (p === '/api/system/files/trash') {
    const dir = clean(b.path), moved = [], failed = [];
    for (const name of Array.isArray(b.names) ? b.names : [b.name]) {
      const source = dir + '/' + name;
      if (!inHome(dir) || !okName(name) || !fs[source]) { failed.push({ name: String(name), code: NOT_FOUND.code, error: NOT_FOUND.error }); continue; }
      const nodes = {};
      for (const k of under(fs, source)) { nodes[k.slice(source.length)] = fs[k]; delete fs[k]; }
      items.push({ id: crypto.randomUUID(), name, from: dir, deletedAt: Date.now(), isFolder: nodes[''].type === 'folder', nodes });
      moved.push(name);
    }
    await saveFs(fs); await kvSet('trash', items);
    return json({ success: moved.length > 0, moved, failed, ...(moved.length ? {} : { code: NOT_FOUND.code, error: NOT_FOUND.error }) });
  }
  if (p === '/api/system/files/trash/restore') {
    const restored = [];
    for (const id of Array.isArray(b.ids) ? b.ids : []) {
      const i = items.findIndex(x => x.id === id);
      if (i < 0) continue;
      const item = items[i], dir = fs[item.from] ? item.from : '/home', name = uniqueName(fs, dir, item.name);
      for (const rest of Object.keys(item.nodes)) fs[dir + '/' + name + rest] = item.nodes[rest];
      items.splice(i, 1); restored.push(name);
    }
    await saveFs(fs); await kvSet('trash', items);
    return json({ success: restored.length > 0, restored, failed: [] });
  }
  if (p === '/api/system/files/trash/empty') {
    await kvSet('trash', Array.isArray(b.ids) ? items.filter(x => !b.ids.includes(x.id)) : []);
    return json({ success: true, failed: [] });
  }
  return NOT_IN_DEMO('files');
}
