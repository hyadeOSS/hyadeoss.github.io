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
const VERSION = '1';
const OS = '/demo/os';
const OS_PATHS = /^\/(desktop|lockscreen|splash)\//;
const DB_NAME = 'hyadeos-demo';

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
  if (url.pathname.startsWith('/api/') || url.pathname === '/get-settings') { e.respondWith(mock(req, url)); return; }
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
const WELCOME = 'Welcome to the HyadeOS demo.\n\nThis is the real desktop running in your browser. There is no kernel behind it: the files, notes and calendar you create here are kept in this browser only, and nothing is sent to a server.\n\nTo start again, use Reset in the bar above the desktop.\n';
function freshFs() {
  const now = Date.now();
  const f = {};
  for (const p of ['/home', '/home/Desktop', '/home/Documents', '/home/Downloads', '/home/Music', '/home/Pictures', '/home/Videos']) f[p] = { type: 'folder', mtime: now };
  f['/home/Documents/Welcome.txt'] = { type: 'file', content: WELCOME, mtime: now };
  return f;
}
const getFs = async () => kvGet('fs', null).then(v => v || freshFs());
const saveFs = fs => kvSet('fs', fs);
const clean = p => '/' + String(p || '/home').split('/').filter(Boolean).join('/');
const parentOf = p => p.slice(0, p.lastIndexOf('/')) || '/';
const baseOf = p => p.slice(p.lastIndexOf('/') + 1);
const okName = n => typeof n === 'string' && n.trim() && n !== '.' && n !== '..' && !/[\\/]/.test(n);
function entry(path, e) {
  const name = baseOf(path);
  if (e.type === 'folder') return { name, type: 'folder', ext: '', size: '--', bytes: -1, date: new Date(e.mtime).toLocaleDateString('en-US'), mtime: e.mtime };
  const dot = name.lastIndexOf('.');
  const bytes = new TextEncoder().encode(e.content || '').length;
  return { name, type: 'file', ext: dot > 0 ? name.slice(dot + 1).toLowerCase() : '', size: bytes < 1024 ? bytes + ' B' : (bytes / 1024).toFixed(1) + ' KB', bytes, date: new Date(e.mtime).toLocaleDateString('en-US'), mtime: e.mtime };
}

// ---------- the API ----------
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
const NOT_IN_DEMO = (what) => json({ success: false, demo: true, error: (what || 'This') + ' is not available in the demo.' }, 501);
const USER = { id: 'owner', username: 'Demo', admin: true, owner: true, guest: false, limits: null };
const QS = { wifi: true, bluetooth: false, dnd: false, powerMode: 'Balanced', connectedWifi: 'Demo network', connectedBt: null, isEthernet: false, unavailable: { wifi: false, volume: false } };
const VERSION_INFO = { version: '3.0.0', changelog: 'Online demo' };

async function body(req) { try { return await req.json(); } catch (e) { return {}; } }

async function mock(req, url) {
  const m = req.method, p = url.pathname;
  try {
    if (m === 'GET' && p === '/api/system/health') return json({ status: 'ok', instanceId: null, updating: false });
    if (m === 'GET' && (p === '/api/network/events' || p === '/api/system/bt-events')) return quietStream();
    if (m === 'GET' && p === '/get-settings') return json({ updateChannel: 'stable', language: await kvGet('lang', 'en'), quickSettings: { ...QS, ...(await kvGet('qs', {})) }, storeSources: { insiders: false }, rules: [], rulesEnabled: true, calendarEvents: await kvGet('events', []), installId: 'demo', hasPassword: false, appsOrigin: '', currentUser: USER });
    // --- account ---
    if (m === 'GET' && p === '/api/users/me.js') return new Response('window.hyadeOSUser = {"id":"owner","owner":true,"admin":true,"guest":false,"limits":null};\nwindow.hyadeOSUserKey = key => window.hyadeOSUser.owner ? key : key + "@" + window.hyadeOSUser.id;\n', { headers: { 'Content-Type': 'application/javascript; charset=utf-8', 'Cache-Control': 'no-store' } });
    if (m === 'GET' && p === '/api/users/me') return json({ success: true, user: USER });
    if (m === 'GET' && p === '/api/users') return json({ success: true, users: [USER], me: USER, guestEnabled: false });
    if (m === 'GET' && p === '/api/users/login-list') return json({ success: true, users: [] });
    if (m === 'GET' && p.startsWith('/api/users/avatar/')) return osFile(req, new URL('/desktop/assets/avatar.png', url));
    // --- system ---
    if (m === 'GET' && p === '/api/system/version') return json(VERSION_INFO);
    if (m === 'GET' && p === '/api/system/about') return json({ version: VERSION_INFO.version, buildDate: '2026-12-19T00:00:00.000Z' });
    if (m === 'GET' && p === '/api/system/storage') return json({ success: true, totalBytes: 256e9, usedBytes: 14e9, usagePercent: 5.5 });
    if (m === 'GET' && p === '/api/system/battery') return json({ present: false });
    if (m === 'GET' && p === '/api/system/bt-devices') return json({ success: true, devices: [] });
    if (m === 'GET' && p === '/api/system/ethernet-stats') return json({ success: true, interfaces: [{ name: 'eth0', ip: '192.0.2.2', status: 'Connected' }] });
    if (m === 'GET' && p === '/api/system/update-channel') return json({ channel: 'stable' });
    if (m === 'GET' && p === '/api/system/check-update') return json({ updateAvailable: false, current: VERSION_INFO.version, latest: VERSION_INFO.version, rolloutWaiting: false, older: false, channel: 'stable' });
    if (m === 'GET' && p === '/api/system/check-sota-update') return json({ success: true, updateAvailable: false, updates: [] });
    if (m === 'GET' && p === '/api/system/health-report') return json({ version: VERSION_INFO.version, channel: 'stable', platform: 'Browser demo', node: '-', uptime: 0, systemUptime: 0, memory: { kernel: 0, free: 0, total: 0 }, disk: { free: 242e9, total: 256e9 }, lastUpdate: null, apps: 0, log: { available: false, problems: [] } });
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
    if (p.startsWith('/api/network/')) return m === 'GET' ? NOT_IN_DEMO('Network control') : json({ success: true, demo: true });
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
    if (m === 'GET' && p === '/api/store/catalog') { const r = await fetch(OS + '/store-catalog.json'); return new Response(r.body, { status: r.status, headers: { 'Content-Type': 'application/json; charset=utf-8' } }); }
    if (m === 'GET' && p === '/api/store/sources') return json({ stable: true, insiders: false });
    if (m === 'GET' && p === '/api/store/check-upgrades') return json({ success: true, upgrades: [] });
    if (m === 'GET' && p === '/api/store/auto-update') return json({ success: true, enabled: false, updated: [] });
    if (p.startsWith('/api/store/') && m !== 'GET') return NOT_IN_DEMO('Installing apps');
    // --- music and services that need an account or hardware ---
    if (m === 'GET' && p === '/api/spotify/status') return json({ success: true, configured: false, connected: false, user: null, redirectUri: '' });
    if (m === 'GET' && p === '/api/lastfm/status') return json({ success: true, configured: false, username: null });
    if (m === 'GET' && p === '/api/music/library') return json({ success: true, tracks: [] });
    // --- anything else ---
    if (m === 'GET') return json({ success: false, demo: true, error: 'Not available in the demo.' }, 404);
    return json({ success: true, demo: true });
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
    return json({ success: true, content: f.content || '' });
  }
  if (p === '/api/system/files/trash' && m === 'GET') return json({ success: true, items: [] });
  if (m !== 'POST') return NOT_IN_DEMO('This file action');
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
  return NOT_IN_DEMO('This file action');
}
