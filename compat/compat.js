// hyadeOS compatibility check: turns what a browser can see about a PC into an estimate.
// No network, no storage: everything here is a pure function of the signals it is given,
// so it can be tested in Node (see the end of the file) and runs the same in the page.
//
// A browser cannot see the exact RAM (navigator.deviceMemory is rounded and capped at 8),
// the CPU model or the TPM, so the result is an estimate and the page says so.
(function (root) {
  'use strict';

  // Renderer names that mean "no graphics card is being used".
  var SOFTWARE_GPU = /swiftshader|llvmpipe|softpipe|microsoft basic render|basic render driver|mesa offscreen/i;
  // A few families too old to draw a modern desktop smoothly. Deliberately short: a guess, not a database.
  var VERY_OLD_GPU = /\bgma\b|intel\(r\) (945|946|g33|g41|q33|q35|q43|q45)|mobile intel\(r\) 9[46]5|geforce (6|7)\d{3}\b/i;

  var WINDOWS_NT = {
    '10.0': 'Windows 10 or 11', '6.3': 'Windows 8.1', '6.2': 'Windows 8',
    '6.1': 'Windows 7', '6.0': 'Windows Vista', '5.2': 'Windows XP', '5.1': 'Windows XP'
  };

  // Every text comes in English or Italian: t(lang)(english, italian).
  function t(lang) { return function (en, it) { return lang === 'it' ? it : en; }; }

  // Systems hyadeOS runs on are 64-bit: the Windows installer is x64 only, and the packages that come
  // with the source (bcrypt) have no 32-bit x86 build. On Linux and macOS it needs Node.js 22, which
  // needs macOS 11 or later; browsers that hide the macOS version say 10.15.7 on every newer Mac.
  // input: { ua, platformVersion, bitness, lang }  ->  { family, name, supported, note }
  function parseOs(input) {
    var ua = String((input && input.ua) || '');
    var T = t(input && input.lang);
    var bitness = input && input.bitness;
    var need64 = T('hyadeOS needs a 64-bit system.', 'hyadeOS richiede un sistema a 64 bit.');
    var nt = /Windows NT (\d+\.\d+)/.exec(ua);
    if (nt) {
      var name = WINDOWS_NT[nt[1]] || 'Windows';
      var major = parseInt(String((input && input.platformVersion) || '0').split('.')[0], 10);
      if (nt[1] === '10.0' && major >= 13) name = 'Windows 11';
      else if (nt[1] === '10.0' && major > 0) name = 'Windows 10';
      var modern = nt[1] === '10.0';
      var x86 = bitness ? bitness === '32' : !/Win64|WOW64|ARM/.test(ua);
      return {
        family: 'windows', name: name, supported: modern && !x86,
        note: !modern ? T('Recent Electron, which hyadeOS runs on, needs Windows 10 or later.', 'Le versioni recenti di Electron, su cui gira hyadeOS, richiedono Windows 10 o successivo.') : x86 ? need64 : ''
      };
    }
    if (/Android|iPhone|iPad|iPod/.test(ua)) {
      return { family: 'mobile', name: T('Phone or tablet', 'Telefono o tablet'), supported: false, note: T('This looks like a phone or tablet. Open this page on the old PC.', 'Sembra un telefono o un tablet. Apri questa pagina sul vecchio PC.') };
    }
    if (/CrOS/.test(ua)) {
      return { family: 'chromeos', name: 'ChromeOS', supported: false, note: T('ChromeOS cannot run hyadeOS.', 'hyadeOS non può girare su ChromeOS.') };
    }
    if (/Mac OS X|Macintosh/.test(ua)) {
      // Chrome and Edge tell the real version; otherwise only versions below the frozen 10.15.7 are real.
      var real = String((input && input.platformVersion) || '');
      var seen = /Mac OS X (\d+)[._](\d+)/.exec(ua) || [];
      var version = real ? real.split('.') : seen.slice(1);
      var major = Number(version[0]), minor = Number(version[1]);
      if (major >= 11) return { family: 'macos', name: 'macOS', supported: true, note: '' };
      var old = T('hyadeOS needs macOS 11 or later.', 'hyadeOS richiede macOS 11 o successivo.');
      if (major === 10 && (real || minor < 15)) return { family: 'macos', name: 'macOS ' + major + '.' + minor, supported: false, note: old };
      return { family: 'macos', name: 'macOS', supported: null, note: old + ' ' + T('This browser does not say which version you have.', 'Questo browser non dice quale versione hai.') };
    }
    if (/FreeBSD/.test(ua)) return { family: 'freebsd', name: 'FreeBSD', supported: bitness !== '32' && !/i[3-6]86/.test(ua), note: /i[3-6]86/.test(ua) || bitness === '32' ? need64 : '' };
    if (/Linux|X11/.test(ua)) {
      if (/armv[67]/.test(ua)) return { family: 'linux', name: 'Linux (ARM, 32-bit)', supported: null, note: T('A 32-bit ARM board: hyadeOS has not been tested on it.', 'Una scheda ARM a 32 bit: hyadeOS non è stato provato qui.') };
      // "i686 on x86_64" is a 32-bit browser on a 64-bit system
      if (/i[3-6]86(?! on x86_64)/.test(ua) || bitness === '32') return { family: 'linux', name: 'Linux (32-bit)', supported: false, note: need64 };
      return { family: 'linux', name: 'Linux', supported: true, note: '' };
    }
    return { family: 'unknown', name: T('Unknown system', 'Sistema sconosciuto'), supported: null, note: T('The system could not be identified.', 'Non è stato possibile riconoscere il sistema.') };
  }

  function describeGpu(renderer, webgl, lang) {
    var T = t(lang);
    if (!webgl) return { hardware: false, old: false, label: T('No WebGL (graphics acceleration is off or missing)', 'Niente WebGL (l’accelerazione grafica è spenta o manca)') };
    var text = String(renderer || '');
    if (!text) return { hardware: null, old: false, label: T('Hidden by the browser', 'Nascosta dal browser') };
    if (SOFTWARE_GPU.test(text)) return { hardware: false, old: false, label: text + T(' (software drawing)', ' (disegno via software)') };
    return { hardware: true, old: VERY_OLD_GPU.test(text), label: text };
  }

  function memoryPoints(gb) {
    if (gb === null || gb === undefined) return 18;
    if (gb <= 0.5) return 0;
    if (gb <= 1) return 4;
    if (gb <= 2) return 14;
    if (gb <= 4) return 22;
    return 40;
  }

  function memoryLabel(gb, T) {
    if (gb === null || gb === undefined) return T('Hidden by the browser (Firefox and Safari do not tell)', 'Nascosta dal browser (Firefox e Safari non la dicono)');
    if (gb >= 8) return T('8 GB or more', '8 GB o più');
    return T('About ', 'Circa ') + gb + ' GB';
  }

  function corePoints(cores) {
    if (!cores) return 15;
    if (cores <= 1) return 5;
    if (cores === 2) return 15;
    if (cores === 3) return 19;
    return 25;
  }

  // signals: { os, cores, memoryGb, gpu, bitness, lang }
  function assess(signals) {
    var T = t(signals.lang);
    var os = signals.os || parseOs({ lang: signals.lang });
    var gpu = signals.gpu || describeGpu('', true, signals.lang);
    var mem = signals.memoryGb === undefined ? null : signals.memoryGb;
    var cores = signals.cores || null;

    var gpuPoints = gpu.hardware === false ? 4 : gpu.old ? 8 : gpu.hardware === null ? 12 : 20;
    var osPoints = os.supported === false ? 0 : os.supported === true ? 15 : 8;

    var factors = [
      { id: 'memory', label: T('Memory', 'Memoria'), value: memoryLabel(mem, T), points: memoryPoints(mem), max: 40 },
      { id: 'cpu', label: T('Processor', 'Processore'), value: cores ? cores + T(' threads', ' thread') : T('Hidden by the browser', 'Nascosto dal browser'), points: corePoints(cores), max: 25 },
      { id: 'gpu', label: T('Graphics', 'Grafica'), value: gpu.label, points: gpuPoints, max: 20 },
      { id: 'os', label: T('System', 'Sistema'), value: os.name + (signals.bitness === '32' && !/32-bit/.test(os.name) ? ' (32-bit)' : ''), points: osPoints, max: 15 }
    ];
    var score = factors.reduce(function (sum, f) { return sum + f.points; }, 0);
    if (mem !== null && mem <= 1) score = Math.min(score, 30);
    if (os.supported === false) score = Math.min(score, 25);

    var verdict;
    if (os.supported === false) {
      verdict = { id: 'blocked', title: T('Not on this system yet', 'Su questo sistema non ancora'), text: T('hyadeOS needs a 64-bit computer with Windows 10 or later, Linux, macOS 11 or later, or FreeBSD.', 'hyadeOS richiede un computer a 64 bit con Windows 10 o successivo, Linux, macOS 11 o successivo, oppure FreeBSD.') };
    } else if (score >= 85) {
      verdict = { id: 'reborn', title: T('Reborn', 'Rinato'), text: T('This PC can run hyadeOS comfortably, whatever role you give it.', 'Questo PC fa girare hyadeOS comodamente, qualunque ruolo gli dai.') };
    } else if (score >= 60) {
      verdict = { id: 'alive', title: T('Alive and useful', 'Vivo e utile'), text: T('Good for a shared PC, a family PC or a TV box.', 'Va bene come PC condiviso, PC di famiglia o box per la TV.') };
    } else if (score >= 40) {
      verdict = { id: 'light', title: T('Light duty', 'Compiti leggeri'), text: T('It will run, with limits. A simple, single-purpose role suits it best.', 'Funzionerà, con dei limiti. Gli si addice un compito semplice e unico.') };
    } else {
      verdict = { id: 'tough', title: T('Probably too old for now', 'Per ora forse troppo vecchio'), text: T('It is likely to struggle. We want to change that in the future.', 'Probabilmente farà fatica. In futuro vogliamo cambiarlo.') };
    }

    var warnings = [];
    if (os.note) warnings.push(os.note);
    if (gpu.hardware === false) warnings.push(T('Your browser is not using the graphics card. Updating the graphics driver can change this result a lot.', 'Il browser non sta usando la scheda grafica. Aggiornare il driver può cambiare molto il risultato.'));
    if (mem === null) warnings.push(T('Your browser hides the memory, so that part of the score is a guess. Chrome or Edge show it.', 'Il browser nasconde la memoria, quindi quella parte del punteggio è una stima. Chrome ed Edge la mostrano.'));
    if (mem !== null && mem >= 8) warnings.push(T('Browsers report at most 8 GB, so the real memory may be higher.', 'I browser dichiarano al massimo 8 GB: la memoria reale può essere di più.'));

    return { score: score, verdict: verdict, factors: factors, roles: roles(os, mem, cores, gpu, T), warnings: warnings };
  }

  // Roles are plans, not products yet. Only the shared PC can be set up today (guest account and time limits).
  function roles(os, mem, cores, gpu, T) {
    var supported = os.supported !== false;
    var ramKnown = mem !== null;
    var ram4 = !ramKnown || mem >= 4;
    var ram2 = !ramKnown || mem >= 2;
    var gpuOk = gpu.hardware !== false;

    var tv = !supported || !ram4 || (cores && cores < 2) || !gpuOk ? 'poor' : (ramKnown && cores >= 4 ? 'great' : 'ok');
    var shared = !supported || (ramKnown && mem <= 1) ? 'poor' : (ramKnown && ram4 ? 'great' : 'ok');
    var simple = shared;
    var retro = !supported || !ram2 ? 'poor' : 'ok';

    return [
      { id: 'shared', name: T('Shared or kids PC', 'PC condiviso o per bambini'), fit: shared, status: 'today',
        note: T('Works today: a guest account that resets itself, plus time limits.', 'Funziona già: un account ospite che si azzera da solo, più i limiti di tempo.') },
      { id: 'tv', name: T('Smart TV box', 'Box per la TV'), fit: tv, status: 'planned',
        note: T('Planned. YouTube and your own files; some paid streaming services may not work.', 'In programma. YouTube e i tuoi file; alcuni servizi di streaming a pagamento potrebbero non funzionare.') },
      { id: 'simple', name: T('PC for grandparents', 'PC per i nonni'), fit: simple, status: 'planned',
        note: T('Planned. A simpler desktop that cannot be broken.', 'In programma. Un desktop più semplice, che non si può rompere.') },
      { id: 'retro', name: T('Retro machine', 'Macchina retrò'), fit: retro, status: 'planned',
        note: T('Planned, later. Old games and old systems in a window.', 'In programma, più avanti. Vecchi giochi e vecchi sistemi in una finestra.') }
    ];
  }

  var api = { assess: assess, parseOs: parseOs, describeGpu: describeGpu };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.HyadeCompat = api;
})(typeof self !== 'undefined' ? self : this);
