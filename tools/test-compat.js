#!/usr/bin/env node
// Which systems the compatibility check approves: node tools/test-compat.js
const assert = require('assert');
const { parseOs, assess } = require('../compat/compat.js');
const win = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)';
const mac = (v) => `Mozilla/5.0 (Macintosh; Intel Mac OS X ${v})`;
const cases = [
  ['Windows 64-bit', { ua: win }, true],
  ['Windows 32-bit (browser says so)', { ua: win, bitness: '32' }, false],
  ['Windows 32-bit (user agent)', { ua: 'Mozilla/5.0 (Windows NT 10.0; rv:128.0)' }, false],
  ['32-bit browser on 64-bit Windows', { ua: 'Mozilla/5.0 (Windows NT 10.0; WOW64)' }, true],
  ['Windows 7', { ua: 'Mozilla/5.0 (Windows NT 6.1; Win64; x64)' }, false],
  ['macOS 10.13', { ua: mac('10_13_6') }, false],
  ['macOS, version frozen by the browser', { ua: mac('10_15_7') }, null],
  ['macOS 10.15 told by the browser', { ua: mac('10_15_7'), platformVersion: '10.15.7' }, false],
  ['macOS 14', { ua: mac('10_15_7'), platformVersion: '14.2.0' }, true],
  ['Linux 64-bit', { ua: 'Mozilla/5.0 (X11; Linux x86_64)' }, true],
  ['Linux 32-bit', { ua: 'Mozilla/5.0 (X11; Linux i686; rv:128.0)' }, false],
  ['32-bit browser on 64-bit Linux', { ua: 'Mozilla/5.0 (X11; Linux i686 on x86_64)' }, true],
  ['32-bit ARM', { ua: 'Mozilla/5.0 (X11; Linux armv7l)' }, null],
  ['FreeBSD', { ua: 'Mozilla/5.0 (X11; FreeBSD amd64)' }, true],
  ['Android', { ua: 'Mozilla/5.0 (Linux; Android 10)' }, false]
];
for (const [name, input, supported] of cases) assert.strictEqual(parseOs(input).supported, supported, name);
assert.strictEqual(parseOs({ ua: 'Mozilla/5.0 (X11; FreeBSD amd64)' }).name, 'FreeBSD');
const good = { cores: 8, memoryGb: 8, gpu: { hardware: true, old: false, label: 'x' } };
assert.strictEqual(assess({ ...good, os: parseOs({ ua: win, bitness: '32' }) }).verdict.id, 'blocked');
assert.strictEqual(assess({ ...good, os: parseOs({ ua: win }), lang: 'it' }).verdict.title, 'Rinato');
console.log(`ok: ${cases.length} systems checked`);
