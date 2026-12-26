#!/usr/bin/env node
// Browser smoke and regression tests (needs Playwright with Chromium):
//   npm i --no-save playwright && npx playwright install chromium && node tools/smoke.js
// Serves the repo like GitHub Pages does (a missing path answers 404.html), then checks
// pages on desktop, phone and slow-network settings, and that the demo boots and keeps data.
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium, devices } = require('playwright');
const root = path.resolve(__dirname, '..');
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2', '.xml': 'application/xml', '.txt': 'text/plain' };

const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  let f = path.join(root, p);
  if (!f.startsWith(root)) { res.writeHead(403).end(); return; }
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
  if (!fs.existsSync(f)) { res.writeHead(404, { 'content-type': mime['.html'] }); res.end(fs.readFileSync(path.join(root, '404.html'))); return; }
  res.writeHead(200, { 'content-type': mime[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});

let failed = 0;
const ok = (cond, msg) => { console.log((cond ? 'ok   ' : 'FAIL ') + msg); if (!cond) failed++; };

(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch();
  // every page of the sitemap; the demo has its own checks below
  const pages = [...fs.readFileSync(path.join(root, 'sitemap.xml'), 'utf8').matchAll(/<loc>https:\/\/hyadeoss\.github\.io([^<]+)<\/loc>/g)].map((m) => m[1]).filter((u) => u !== '/demo/');

  // desktop and phone: loads, no console errors, no sideways scroll
  for (const [name, opts] of [['desktop', { viewport: { width: 1366, height: 768 } }], ['phone', devices['iPhone 13']]]) {
    const ctx = await browser.newContext(opts);
    for (const u of pages) {
      const page = await ctx.newPage(); const errs = [];
      page.on('pageerror', (e) => errs.push(String(e)));
      page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(m.text()); });
      const r = await page.goto(base + u, { waitUntil: 'load' });
      await page.waitForTimeout(400);
      const over = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
      ok(r.status() === 200 && !errs.length && !over, `${name} ${u} (status ${r.status()}, errors ${errs.length}, overflow ${over})`);
      await page.close();
    }
    await ctx.close();
  }

  // the header leads to every section from the home page, and on a phone through the menu button
  { const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } }); const page = await ctx.newPage();
    await page.goto(base + '/');
    const hrefs = await page.$$eval('header nav a', (as) => as.map((a) => a.getAttribute('href')));
    for (const want of ['developers/index.html', 'compat/index.html', 'security/index.html', 'demo/index.html', 'get/index.html']) ok(hrefs.includes(want), `home header links to ${want}`);
    await ctx.close();
    const m = await browser.newContext(devices['iPhone 13']); const p2 = await m.newPage();
    await p2.goto(base + '/security/');
    await p2.click('.menu-btn');
    const open = await p2.$$eval('.menu-panel a', (as) => as.map((a) => a.getAttribute('href')));
    ok(open.some((h) => /compat/.test(h)) && open.some((h) => /developers/.test(h)) && open.length >= 6, `phone menu lists ${open.length} links`);
    const over = await p2.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
    ok(!over, 'phone menu does not overflow'); await m.close(); }

  // phone held sideways: the home title is below the header
  { const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
    for (const locale of ['en', 'it']) { const page = await ctx.newPage(); await page.addInitScript((l) => localStorage.setItem('hyadeosSiteLang', l), locale);
      await page.goto(base + '/'); await page.waitForTimeout(1200);
      const [title, header] = await page.evaluate(() => [document.getElementById('h1').getBoundingClientRect().top, document.querySelector('header').getBoundingClientRect().bottom]);
      ok(title >= header, `sideways phone (${locale}): the title starts at ${Math.round(title)}, header ends at ${Math.round(header)}`); await page.close(); }
    await ctx.close(); }

  // without JavaScript the pages still have their text
  { const ctx = await browser.newContext({ javaScriptEnabled: false }); const page = await ctx.newPage();
    for (const u of ['/', '/get/']) { await page.goto(base + u); const n = (await page.innerText('main')).length; ok(n > 600, `without JavaScript ${u} shows ${n} characters`); }
    await ctx.close(); }

  // Italian: the choice made on one page holds on the next
  { const ctx = await browser.newContext(); const page = await ctx.newPage();
    await page.goto(base + '/'); await page.click('#lang');
    ok(await page.evaluate(() => [...document.querySelectorAll('.pins .tag, .frame img')].every((e) => { const it = e.dataset.it || e.dataset.itAlt; return !it || (e.tagName === 'IMG' ? e.alt : e.textContent) === it; })), 'home labels drawn by script are in Italian too');
    for (const u of ['/get/', '/compat/', '/privacy/', '/developers/']) { await page.goto(base + u);
      ok(await page.evaluate(() => document.documentElement.lang === 'it' && /Scarica/.test(document.querySelector('header .dl').textContent)), `${u} follows the Italian choice`); }
    await page.click('#lang'); ok((await page.textContent('header .dl')) === 'Download', 'and goes back to English');
    await ctx.close(); }

  // holidays: decorated all day by the visitor's clock, starting and stopping at midnight on an open page
  { const desk = { viewport: { width: 1366, height: 768 } };
    const greeting = (p) => p.locator('.holiday-pill span').textContent({ timeout: 5000 }).catch(() => '');
    const canvas = (p) => p.locator('canvas[data-holiday]').count();
    const at = async (when, url, opts) => { const c = await browser.newContext({ ...desk, ...opts }); const p = await c.newPage();
      await p.clock.install({ time: new Date(when) }); await p.goto(base + url); await p.clock.runFor(2000); return p; };
    for (const hour of ['00:00:05', '12:00:00', '23:59:30']) {
      const p = await at(`2026-12-25T${hour}`, '/get/');
      ok(/Merry Christmas/.test(await greeting(p)) && (await canvas(p)) === 1, `Christmas at ${hour}: greeting and animation`);
      await p.context().close();
    }
    const c = await at('2026-12-25T10:00:00', '/get/');
    await c.clock.runFor(60000);
    ok((await canvas(c)) === 1, 'Christmas: still falling a minute later');
    await c.reload(); await c.clock.runFor(1000);
    ok((await canvas(c)) === 1, 'Christmas: back after a reload');
    await c.click('.holiday-pill button'); ok((await canvas(c)) === 0, 'the stop button stops it');
    await c.goto(base + '/compat/'); await c.clock.runFor(1000);
    ok((await canvas(c)) === 0 && /Merry Christmas/.test(await greeting(c)), 'it stays stopped on the next page');
    for (let i = 0; i < 5; i++) await c.click('footer span');
    ok((await canvas(c)) === 1 && /Stop/.test(await c.getAttribute('.holiday-pill button', 'aria-label')), 'a short shower while stopped can be stopped');
    await c.click('.holiday-pill button'); ok((await canvas(c)) === 0, 'and the button ends it');
    await c.click('.holiday-pill button'); ok((await canvas(c)) === 1, 'and the button starts the day again');
    for (const [w, h] of [[1366, 768], [360, 640]]) for (const u of ['/', '/get/', '/developers/', '/compat/', '/security/', '/privacy/']) {
      await c.setViewportSize({ width: w, height: h }); await c.goto(base + u); await c.clock.runFor(500);
      const hidden = await c.evaluate(() => { const e = document.querySelector('footer'); document.documentElement.style.scrollBehavior = 'auto';
        for (const s of [document.scrollingElement, document.querySelector('.scroll-container')]) if (s) { s.style.scrollBehavior = 'auto'; s.scrollTop = s.scrollHeight; }
        return [...e.querySelectorAll('a')].filter((a) => { const r = a.getBoundingClientRect(), t = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !t || !a.contains(t); }).map((a) => a.textContent); });
      ok(hidden.length === 0, `${w}px ${u}: the greeting covers no footer link ${hidden}`);
    }
    await c.context().close();
    const m = await at('2026-12-23T23:59:55', '/get/');
    ok((await canvas(m)) === 0, 'nothing on the 23rd at 23:59');
    await m.clock.runFor(8000); ok(/Christmas Eve/.test(await greeting(m)) && (await canvas(m)) === 1, 'starts at midnight on an open page');
    await m.context().close();
    const e = await at('2026-12-26T23:59:55', '/get/');
    ok((await canvas(e)) === 1, 'St Stephen\'s Day at 23:59');
    await e.clock.runFor(8000); ok((await canvas(e)) === 0 && (await e.locator('.holiday-pill').count()) === 0, 'ends at midnight on an open page');
    await e.context().close();
    const y = await at('2026-12-31T23:59:55', '/get/');
    await y.clock.runFor(8000); ok(/Happy New Year!/.test(await greeting(y)) && (await canvas(y)) === 1, 'New Year\'s Eve turns into New Year');
    await y.context().close();
    const q = await at('2026-10-31T10:00:00', '/', { reducedMotion: 'reduce' });
    ok((await q.locator('.holiday-pill').count()) === 1 && (await canvas(q)) === 0 && !(await q.locator('.holiday-pill button').isVisible()), 'reduced motion: greeting only');
    await q.context().close();
    const d = await at('2026-07-20T10:00:00', '/privacy/');
    ok((await d.locator('.holiday-pill').count()) === 0 && (await canvas(d)) === 0, 'an ordinary day plays nothing');
    for (let i = 0; i < 5; i++) await d.click('footer span');
    ok((await d.locator('.holiday-pill').count()) === 1 && (await canvas(d)) === 1, 'five clicks on the footer play a short one');
    await d.clock.runFor(9000); ok((await d.locator('.holiday-pill').count()) === 0 && (await canvas(d)) === 0, 'which ends by itself');
    await d.goto(base + '/?holiday=halloween'); await d.clock.runFor(1000);
    ok(/Halloween/.test(await greeting(d)), '?holiday=halloween previews one');
    await d.click('.holiday-pill button');
    ok((await canvas(d)) === 0 && (await d.evaluate(() => localStorage.getItem('hyadeosHolidayOff'))) === null, 'stopping a preview does not switch off the real day');
    await d.context().close();
    const it = await at('2026-12-25T10:00:00', '/', { locale: 'it-IT' });
    ok(/Buon Natale/.test(await greeting(it)), 'greeting in Italian on the Italian home page');
    await it.context().close(); }

  // the demo desktop celebrates too (it is a copy of the stable desktop)
  { const fake = (iso) => `(()=>{const R=Date,off=new R('${iso}').getTime()-R.now();class D extends R{constructor(...a){if(a.length)super(...a);else super(R.now()+off)}static now(){return R.now()+off}}window.Date=D})()`;
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } }); const page = await ctx.newPage();
    await page.addInitScript(() => { try { localStorage.setItem('hyadeosA11y', JSON.stringify({ reduceMotion: false, reduceTransparency: false })); } catch (e) {} });
    await page.addInitScript(fake('2026-12-25T10:00:00')); await page.goto(base + '/demo/', { waitUntil: 'load' });
    const frame = page.frameLocator('iframe');
    await frame.locator('[data-popup]').first().waitFor({ state: 'attached', timeout: 30000 }); await page.waitForTimeout(4500);
    ok((await frame.locator('.toast-title').allTextContents()).includes('Christmas') && (await frame.locator('canvas[data-holiday]').count()) === 1, 'demo desktop: Christmas greeting and animation');
    await page.waitForTimeout(9000);
    ok((await frame.locator('canvas[data-holiday="day"]').count()) === 1, 'demo desktop: still falling after the greeting');
    await page.reload({ waitUntil: 'load' }); await frame.locator('[data-popup]').first().waitFor({ state: 'attached', timeout: 30000 }); await page.waitForTimeout(4500);
    ok((await frame.locator('canvas[data-holiday="day"]').count()) === 1, 'demo desktop: back after a reload');
    await ctx.close(); }

  // a missing page gets the 404 page
  { const ctx = await browser.newContext(); const page = await ctx.newPage();
    const r = await page.goto(base + '/nope/', { waitUntil: 'load' });
    ok(r.status() === 404 && /does not exist/.test(await page.content()), '404 page is served for a missing path'); await ctx.close(); }

  // accessibility basics: page language, a skip link, one h1 and named controls
  for (const u of ['/', '/get/', '/privacy/']) {
    const ctx = await browser.newContext(); const page = await ctx.newPage();
    await page.goto(base + u);
    const a = await page.evaluate(() => ({ lang: !!document.documentElement.lang, skip: !!document.querySelector('a.skip[href="#main"]') && !!document.getElementById('main'), h1: document.querySelectorAll('h1').length, unnamed: [...document.querySelectorAll('a,button')].filter((e) => !(e.textContent.trim() || e.getAttribute('aria-label') || e.querySelector('img[alt]'))).length }));
    ok(a.lang && a.skip && a.h1 === 1 && a.unnamed === 0, `a11y basics ${u} ${JSON.stringify(a)}`); await ctx.close();
  }

  // slow network (about 400 kbit/s, 400 ms): the home page still loads in a sensible time
  { const ctx = await browser.newContext(); const page = await ctx.newPage();
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 400, downloadThroughput: 50 * 1024, uploadThroughput: 25 * 1024 });
    const t = Date.now(); await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
    ok(Date.now() - t < 15000, `home reaches DOMContentLoaded on a slow network in ${Date.now() - t} ms`); await ctx.close(); }

  // demo: boots, keeps data across a reload, and Reset wipes it
  { const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } }); const page = await ctx.newPage();
    await page.goto(base + '/demo/', { waitUntil: 'load' });
    const frame = page.frameLocator('iframe');
    const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
    await frame.locator('[data-popup]').first().waitFor({ state: 'attached', timeout: 30000 });
    ok(true, 'demo desktop boots');
    const mk = (n) => page.evaluate(async (n) => { await fetch('/api/system/files/create-folder', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ path: '/home', name: n }) }); return (await (await fetch('/api/system/files?path=/home')).json()); }, n);
    const post = (u) => page.evaluate(async (u) => (await fetch(u, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).status, u);
    for (const u of ['/api/users/create', '/api/system/factory-reset', '/set-password', '/api/unknown']) ok((await post(u)) === 501, `demo does not pretend to do ${u}`);
    const trashed = await page.evaluate(async () => {
      const post = async (u, body) => (await fetch('/api/system/files' + u, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).json();
      await fetch('/api/system/files/upload-raw?path=/home/Documents&name=a.txt&conflict=rename', { method: 'POST', body: 'hello' });
      await post('/transfer', { fromPath: '/home/Documents', toPath: '/home/Downloads', names: ['a.txt'], mode: 'copy' });
      await post('/trash', { path: '/home/Documents', names: ['a.txt'] });
      const items = (await (await fetch('/api/system/files/trash')).json()).items;
      await post('/trash/restore', { ids: items.map((i) => i.id) });
      return [items.length, await (await fetch('/api/system/files/raw?path=/home/Documents&name=a.txt')).text(), await (await fetch('/api/system/files/raw?path=/home/Downloads&name=a.txt')).text()];
    });
    ok(trashed.join() === '1,hello,hello', `demo uploads, copies, trashes and restores files (${trashed})`);
    const version = await page.evaluate(async () => (await (await fetch('/api/system/about')).json()).version);
    ok(version === fs.readFileSync(path.join(root, 'demo/os/VERSION'), 'utf8').trim(), `demo reports its real version ${version}`);
    ok(!errors.length, `demo desktop has no page errors ${errors}`);
    const before = JSON.stringify(await mk('Trip'));
    await page.reload({ waitUntil: 'load' }); await page.waitForTimeout(1500);
    const after = await page.evaluate(async () => JSON.stringify(await (await fetch('/api/system/files?path=/home')).json()));
    ok(/Trip/.test(before) && /Trip/.test(after), 'demo keeps files after a reload');
    ok((await ctx.cookies()).some((c) => c.name === 'hyadeos_demo'), 'demo sets its one small cookie');
    page.once('dialog', (d) => d.accept());
    await page.click('#reset'); await page.waitForTimeout(3000);
    const wiped = await page.evaluate(async () => JSON.stringify(await (await fetch('/api/system/files?path=/home')).json()));
    ok(!/Trip/.test(wiped), 'Reset clears the demo data');
    await ctx.close(); }

  await browser.close(); server.close();
  if (failed) { console.error(`\n${failed} check(s) failed.`); process.exit(1); }
  console.log('\nall smoke checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
