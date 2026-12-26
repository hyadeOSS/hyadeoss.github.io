#!/usr/bin/env node
// Static checks for the site. No dependencies: node tools/check-site.js
// Fails (exit 1) on broken internal links, missing page metadata, a stale sitemap,
// wrong GitHub spellings, secret-looking strings and files over the size budget.
const fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '..');
const BASE = 'https://hyadeoss.github.io';
const errors = [];
const err = (m) => errors.push(m);

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === '.git' || e.name === 'node_modules') continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out); else out.push(p);
  }
  return out;
}
const rel = (p) => path.relative(root, p).split(path.sep).join('/');
const files = walk(root);
// demo/os is a generated copy of the desktop (tools/build-demo.sh); it is not a page of the site
const own = files.filter((f) => !rel(f).startsWith('demo/os/'));
let NAV = '';
const pages = own.filter((f) => f.endsWith('.html') && !/^googlec/.test(path.basename(f)));

const sitemap = fs.readFileSync(path.join(root, 'sitemap.xml'), 'utf8');
const inSitemap = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);

for (const f of pages) {
  const r = rel(f), s = fs.readFileSync(f, 'utf8');
  const noindex = /name="robots" content="noindex/.test(s);
  if (!/<html[^>]*\blang="/.test(s)) err(`${r}: <html> has no lang`);
  if (!/name="viewport"/.test(s)) err(`${r}: no viewport meta`);
  if (!/<title\b[^>]*>[^<]+<\/title>/.test(s)) err(`${r}: no <title>`);
  if (!noindex) {
    if (!/name="description"\s+content="[^"]{20,}/.test(s)) err(`${r}: no meta description`);
    if (!/rel="canonical"/.test(s)) err(`${r}: no canonical link`);
    for (const tag of ['og:image', 'og:title', 'og:url', 'twitter:card']) if (!new RegExp(`(property|name)="${tag}"`).test(s)) err(`${r}: no ${tag}`);
    if (!/rel="icon"/.test(s)) err(`${r}: no favicon link`);
    const url = BASE + '/' + (r === 'index.html' ? '' : r.replace(/index\.html$/, ''));
    if (r !== '404.html' && !r.startsWith('reveal/') && !inSitemap.includes(url)) err(`${r}: ${url} is missing from sitemap.xml`);
  }
  for (const m of s.matchAll(/<img\b[^>]*>/g)) if (!/\balt=/.test(m[0])) err(`${r}: <img> without alt: ${m[0].slice(0, 60)}`);
  for (const m of s.matchAll(/<button\b[^>]*>\s*<\/button>/g)) if (!/aria-label|data-en/.test(m[0])) err(`${r}: button without a name`);
  // every page offers the same links in its header, so each page can be reached from every other
  const hn = s.match(/<(?:nav aria-label="Main"|nav class="nav"[^>]*)>([\s\S]*?)<\/nav>/);
  if (hn && !noindex) {
    const dest = [...hn[1].matchAll(/href="([^"]+)"/g)].map((m) => m[1]).map((u) => /^https?:/.test(u) ? u : path.posix.normalize(path.posix.join('/' + path.posix.dirname(r), u)).replace(/\/index\.html$/, '/')).sort().join(' ');
    if (!NAV) NAV = dest; else if (dest !== NAV) err(`${r}: header links differ from the other pages: ${dest}`);
  }
  // local links and assets must exist
  const markup = s.replace(/<(pre|code|script|style)\b[\s\S]*?<\/\1>/g, '');
  for (const m of markup.matchAll(/\b(?:href|src)="([^"#?]+)(?:[?#][^"]*)?"/g)) {
    const u = m[1];
    if (/^(https?:|mailto:|data:|javascript:|\/\/)/.test(u)) continue;
    let target = u.startsWith('/') ? path.join(root, u) : path.resolve(path.dirname(f), u);
    if (fs.existsSync(target) && fs.statSync(target).isDirectory()) target = path.join(target, 'index.html');
    if (!fs.existsSync(target)) err(`${r}: broken link ${u}`);
  }
  // two languages: English is in the HTML (readable without JavaScript), Italian in data-it
  for (const m of markup.matchAll(/<([a-z0-9]+)\b[^<>]*?\sdata-it="[^"]*"[^<>]*><\/\1>/g)) if (r !== 'demo/index.html' && !r.startsWith('reveal/')) err(`${r}: no English text: ${m[0].slice(0, 70)}`);
  // spelling of the GitHub organisation: hyadeOSS, never hyadeos / hyadeoss
  for (const m of s.matchAll(/github\.com\/(hyadeo[sS]+)\b/g)) if (m[1] !== 'hyadeOSS') err(`${r}: use github.com/hyadeOSS, found ${m[0]}`);
}

for (const u of inSitemap) {
  const p = u.replace(BASE, '') || '/';
  const target = path.join(root, p.endsWith('/') ? p + 'index.html' : p);
  if (!fs.existsSync(target)) err(`sitemap.xml: ${u} has no file`);
}
for (const need of ['robots.txt', '404.html', '.nojekyll', '.well-known/security.txt', 'privacy/index.html'])
  if (!fs.existsSync(path.join(root, need))) err(`missing ${need}`);

// secrets: nothing that looks like a key or token may be committed
const secret = /(ghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{30,}|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|xox[abp]-[0-9A-Za-z-]{10,})/;
for (const f of own) {
  if (/\.(png|webp|jpg|jpeg|gif|woff2?|ttf|ico|svg)$/i.test(f)) continue;
  if (secret.test(fs.readFileSync(f, 'utf8'))) err(`${rel(f)}: looks like it contains a secret`);
}

// the site's own scripts print addresses too (the compatibility image did, wrongly)
for (const f of own) {
  const r = rel(f);
  if (!r.endsWith('.js') || r.startsWith('tools/')) continue;
  if (/hyadeos\.github\.io|github\.com\/(?!hyadeOSS\b)hyadeo[sS]+\b/.test(fs.readFileSync(f, 'utf8'))) err(`${r}: wrong spelling of hyadeoss.github.io or github.com/hyadeOSS`);
}

// size budget: pages stay light, the demo copy is the one big thing
for (const f of own) {
  const r = rel(f), size = fs.statSync(f).size;
  if (/\.html$/.test(r) && size > 400 * 1024) err(`${r}: ${Math.round(size / 1024)} KB, over the 400 KB page budget`);
  // images/ is the old landing's folder; other sites may still hotlink it, so it stays untouched
  if (!r.startsWith('images/') && /\.(png|jpe?g)$/i.test(r) && size > 1024 * 1024) err(`${r}: ${(size / 1048576).toFixed(1)} MB image, use WebP or shrink it`);
}

if (errors.length) { console.error(errors.map((e) => '  - ' + e).join('\n')); console.error(`\n${errors.length} problem(s).`); process.exit(1); }
console.log(`ok: ${pages.length} pages checked`);
