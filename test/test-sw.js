// test-sw.js — kører sw.js i en sandkasse (node:vm) med falske caches og fetch.
// Tjekker: FILER er komplet og findes, INDHOLD passer til filerne (så VERSION skifter ved hver ændring),
// kun «kog-»-caches slettes, netværk først for opskrifterne, cache først for resten.
// Kør:  node test/test-sw.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { INDHOLD_FIL, indholdAf as indholdI, manifestAf, filHash } from '../vaerktoej/sw-indhold.js';

const ROD = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const KILDE = fs.readFileSync(path.join(ROD, 'sw.js'), 'utf8');
const SCOPE = 'https://eksempel.test/Kogebog/';
const ORIGIN = 'https://eksempel.test';

const absolut = (input) => new URL(typeof input === 'string' ? input : input.url, SCOPE).href;
const utenSoeg = (href) => href.replace(/[?#].*$/, '');

// Request, der forstår relative stier som i en rigtig service worker
class SwRequest extends Request {
  constructor(input, init) { super(typeof input === 'string' ? absolut(input) : input, init); }
}

// putFejl(navn, n): sand, når put nr. n i cachen navn skal kaste (som en fuld disk midt i en installation)
function falskeCaches(start = {}, { putFejl = null } = {}) {
  const lagre = new Map();
  const antalPut = new Map();
  const lavCache = (navn) => {
    if (!lagre.has(navn)) lagre.set(navn, new Map());
    const m = lagre.get(navn);
    return {
      async match(req, o = {}) {
        const n = absolut(req);
        for (const [k, v] of m) if (k === n || (o.ignoreSearch && utenSoeg(k) === utenSoeg(n))) return v.clone();
        return undefined;
      },
      async put(req, res) {
        const n = (antalPut.get(navn) || 0) + 1;
        antalPut.set(navn, n);
        if (putFejl && putFejl(navn, n)) throw new DOMException('Disken er fuld (falsk)', 'QuotaExceededError');
        m.set(absolut(req), res);
      },
      async delete(req) { return m.delete(absolut(req)); },
      async keys() { return [...m.keys()].map((url) => ({ url })); },
    };
  };
  for (const [navn, filer] of Object.entries(start)) {
    const c = lavCache(navn);
    for (const [f, tekst] of Object.entries(filer)) c.put(f, new Response(tekst));
  }
  return {
    lagre,
    async open(navn) { return lavCache(navn); },
    async keys() { return [...lagre.keys()]; },
    async delete(navn) { return lagre.delete(navn); },
  };
}

// ur: falsk setTimeout/clearTimeout (standard: de rigtige), så testen selv kan lade tiden gå. naa: falsk Date.now()
// kilde: sw.js, som den ser ud i en anden udgave (standard: filen på disken)
// vinduer: appens åbne sider (clients.matchAll), der får beskeder fra installationen
function lavSw({ caches, fetch, ur = { setTimeout, clearTimeout }, naa, kilde = KILDE, vinduer = [] }) {
  const haendelser = {};
  const kald = { skipWaiting: 0 };
  const self = {
    addEventListener: (type, fn) => { haendelser[type] = fn; },
    registration: { scope: SCOPE },
    location: { origin: ORIGIN },
    clients: { claim: async () => {}, matchAll: async (valg) => (valg && valg.includeUncontrolled ? vinduer : []) },
    skipWaiting: async () => { kald.skipWaiting++; },
  };
  const ctx = vm.createContext({ self, caches, fetch, Request: SwRequest, Response, URL, AbortController, console, setTimeout: ur.setTimeout, clearTimeout: ur.clearTimeout,
    crypto: globalThis.crypto, TextEncoder, TextDecoder,
    ...(naa ? { Date: class extends Date { static now() { return naa(); } } } : {}) });
  vm.runInContext(kilde + '\n;globalThis.__FILER = FILER; globalThis.__VERSION = VERSION; globalThis.__INDHOLD = typeof INDHOLD === \'undefined\' ? undefined : INDHOLD;'
    + ' globalThis.__LYD = typeof LYD === \'undefined\' ? undefined : LYD; globalThis.__LYD_CACHE = typeof LYD_CACHE === \'undefined\' ? undefined : LYD_CACHE;', ctx);
  return { haendelser, FILER: ctx.__FILER, VERSION: ctx.__VERSION, INDHOLD: ctx.__INDHOLD, LYD: ctx.__LYD, LYD_CACHE: ctx.__LYD_CACHE, hashAf: ctx.hashAf,
    gemtFil: ctx.gemtFil, hentFil: ctx.hentFil, kald };
}

function haendelse(req) {
  const ventet = [];
  const h = { request: req, svar: null, respondWith(p) { h.svar = p; }, waitUntil(p) { ventet.push(p); } };
  h.ventet = ventet;
  return h;
}

const ok = (tekst) => new Response(tekst, { status: 200, headers: { 'Content-Type': 'text/plain' } });

test('FILER er komplet, uden dubletter, og hver fil findes', () => {
  const { FILER, VERSION } = lavSw({ caches: falskeCaches(), fetch: async () => ok('') });
  assert.match(VERSION, /^kog-/);
  assert.equal(new Set(FILER).size, FILER.length, 'dubletter i FILER');
  for (const f of FILER) {
    const fil = f === './' ? 'index.html' : f;
    assert.ok(fs.existsSync(path.join(ROD, fil)), 'FILER nævner en fil, der ikke findes: ' + f);
  }
  const forventet = ['index.html', 'print.html', 'app.js', 'app.css', 'print.css', 'manifest.webmanifest', 'lyd/liste.json'];
  // opskrifter/en: de engelske oversættelser (v20) er en undermappe; selve mappen er ingen fil
  for (const mappe of ['js', 'grafik', 'opskrifter', 'opskrifter/en', 'ikoner']) {
    for (const n of fs.readdirSync(path.join(ROD, mappe))) if (!fs.statSync(path.join(ROD, mappe, n)).isDirectory()) forventet.push(mappe + '/' + n);
  }
  const mangler = forventet.filter((f) => !FILER.includes(f));
  assert.deepEqual(mangler, [], 'disse filer mangler i sw.js FILER (så virker de ikke offline)');
});

// Code review L3 (22-10): CLAUDE.md er det, en ny session læser først. Den skal kende hvert modul, hver nøgle i
// localStorage og antallet af node-testfiler, ellers laver den sin egen nøgle eller kopierer rens() (afsnit 3)
test('CLAUDE.md nævner hver fil i js/, hver nøgle i lager.js og antallet af node-testfiler', () => {
  const md = fs.readFileSync(path.join(ROD, 'CLAUDE.md'), 'utf8');
  const ikkeNaevnt = fs.readdirSync(path.join(ROD, 'js')).filter((n) => !md.includes('js/' + n));
  assert.deepEqual(ikkeNaevnt, [], 'skriv disse filer i CLAUDE.md («Filer»)');
  const noegler = [...fs.readFileSync(path.join(ROD, 'js', 'lager.js'), 'utf8').matchAll(/= '(kog-[a-z0-9-]+)';/g)].map((m) => m[1]);
  assert.ok(noegler.length >= 3, 'fandt ikke nøglerne i lager.js');
  assert.deepEqual(noegler.filter((k) => !md.includes('`' + k + '`')), [], 'skriv disse nøgler i CLAUDE.md (lager.js og regel 5)');
  const tests = /const TESTS = \[([^\]]*)\]/.exec(fs.readFileSync(path.join(ROD, 'test', 'koer-alle.js'), 'utf8'))[1].match(/'test-[a-z-]+\.js'/g);
  assert.match(md, new RegExp('Alle node-tests \\(' + tests.length + ' filer'), 'antallet af testfiler i CLAUDE.md');
  assert.deepEqual(tests.map((t) => t.slice(1, -1)).filter((t) => !md.includes(t)), [], 'skriv disse testfiler i CLAUDE.md');
});

// sha256 (16 tegn) over stierne og indholdet i listens rækkefølge, regnet af vaerktoej/sw-indhold.js, som også laver
// sw-indhold.json. Tekstfiler regnes med LF, for git på Windows kan give CRLF i arbejdsmappen
const indholdAf = (filer) => indholdI(ROD, filer);

// Lydfilerne (lyd/<ret>/<navn>.mp3) står ikke i FILER (de gemmes, når de spilles), men de er også cache først.
// Derfor har de deres eget tal (LYD) og deres egen cache: en ny udgave af en lydfil giver en ny LYD_CACHE, og en ny
// udgave af appen (INDHOLD) sletter ikke den lyd, der allerede er gemt
function lydfiler() {
  const ud = [];
  for (const d of fs.readdirSync(path.join(ROD, 'lyd'), { withFileTypes: true })) {
    if (!d.isDirectory()) continue;
    for (const f of fs.readdirSync(path.join(ROD, 'lyd', d.name))) if (f.endsWith('.mp3')) ud.push('lyd/' + d.name + '/' + f);
  }
  return ud.sort();
}

// app.js, js/*.js, grafikken osv. er «cache først»: kun en ny VERSION får dem ud til en enhed, der allerede har appen
test('INDHOLD i sw.js passer til filerne, og VERSION følger med', () => {
  const { FILER, VERSION, INDHOLD } = lavSw({ caches: falskeCaches(), fetch: async () => ok('') });
  const nu = indholdAf(FILER);
  assert.equal(INDHOLD, nu, 'filerne er ændret: sæt INDHOLD i sw.js til \'' + nu + '\' (så skifter VERSION, og enhederne henter den nye udgave)');
  assert.equal(VERSION, 'kog-' + INDHOLD, 'VERSION skal være \'kog-\' + INDHOLD');
});

test('LYD i sw.js passer til lydfilerne, og LYD_CACHE følger med', () => {
  const { LYD, LYD_CACHE, VERSION } = lavSw({ caches: falskeCaches(), fetch: async () => ok('') });
  const nu = indholdAf(lydfiler());
  assert.equal(LYD, nu, 'lydfilerne er ændret: sæt LYD i sw.js til \'' + nu + '\' (så får lyden en ny cache, og enhederne henter den nye lyd)');
  assert.equal(LYD_CACHE, 'kog-lyd-' + LYD, 'LYD_CACHE skal være \'kog-lyd-\' + LYD');
  assert.notEqual(LYD_CACHE, VERSION);
});

test('activate sletter kun gamle «kog-»-caches og beholder lyden, så længe lydfilerne er de samme', async () => {
  const caches = falskeCaches({ 'mat-2026-10-14-v163': {}, 'lego-v3': {}, 'kog-2026-01-01-v0': {}, 'kog-lyd-gammel': {}, 'andet': {} });
  const { haendelser, VERSION, LYD_CACHE } = lavSw({ caches, fetch: async () => ok('') });
  await caches.open(VERSION);
  await (await caches.open(LYD_CACHE)).put(SCOPE + 'lyd/pandekager/1.mp3', ok('lyd'));
  const h = haendelse(null);
  haendelser.activate(h);
  await Promise.all(h.ventet);
  assert.deepEqual((await caches.keys()).sort(), ['andet', 'lego-v3', 'mat-2026-10-14-v163', VERSION, LYD_CACHE].sort());
  assert.ok(await (await caches.open(LYD_CACHE)).match(SCOPE + 'lyd/pandekager/1.mp3'), 'den gemte lyd skal være der endnu');
});

// En falsk server, der svarer svar(sti) for filerne og en sw-indhold.json, der passer til fil(sti). Installationen kræver
// den nye sw-indhold.json (code review 3, MELLEM 1, v13b)
function medIndhold(fil, svar = (sti) => ok(fil(sti))) {
  const { FILER, INDHOLD } = lavSw({ caches: falskeCaches(), fetch: async () => ok('') });
  const manifest = JSON.stringify({ indhold: INDHOLD, filer: Object.fromEntries(FILER.map((f) => [f, filHash(f, fil(f))])) });
  return async (req) => {
    const sti = absolut(req).slice(SCOPE.length) || './';
    return sti === INDHOLD_FIL ? ok(manifest) : svar(sti);
  };
}

test('install gemmer alle filer — eller ingen, hvis én mangler', async () => {
  const caches = falskeCaches();
  const { haendelser, FILER, VERSION } = lavSw({ caches, fetch: medIndhold((sti) => 'indhold af ' + sti) });
  const h = haendelse(null);
  haendelser.install(h);
  await Promise.all(h.ventet);
  assert.equal(caches.lagre.get(VERSION).size, FILER.length + 1, 'alle filer og sw-indhold.json');
  assert.ok(caches.lagre.get(VERSION).has(SCOPE + INDHOLD_FIL), 'sw-indhold.json gemmes');

  const caches2 = falskeCaches();
  const sw2 = lavSw({ caches: caches2, ur: UDEN_PAUSE, fetch: medIndhold(() => 'x', (sti) => (sti === 'app.css' ? new Response('', { status: 404 }) : ok('x'))) });
  const h2 = haendelse(null);
  sw2.haendelser.install(h2);
  await assert.rejects(Promise.all(h2.ventet), /Mangler: app\.css/);
  assert.deepEqual([...caches2.lagre.keys()], ['kog-delvis'], 'kun den midlertidige cache, ingen udgave');
});

// Code review M2 (19-11): med «reload» hentede installationen alle filer forfra (18,9 MB, ingen 304), og på 4G blev den
// aldrig færdig. «no-cache» spørger stadig serveren hver gang (ETag/Last-Modified), men en uændret fil kommer som 304
// fra browserens egen cache. e2e-delen «opdatering» tæller svarene fra serveren
test('install spørger serveren om hver fil med «no-cache», så uændrede filer kan komme som 304', async () => {
  const hentet = [];
  const server = medIndhold(() => 'x');
  const { haendelser, FILER } = lavSw({ caches: falskeCaches(), fetch: async (req) => { hentet.push({ sti: absolut(req).slice(SCOPE.length), cache: req.cache }); return server(req); } });
  const h = haendelse(null);
  haendelser.install(h);
  await Promise.all(h.ventet);
  assert.equal(hentet.filter((x) => x.sti !== INDHOLD_FIL).length, FILER.length, 'uden en forrige udgave hentes alle filer');
  assert.deepEqual(hentet.filter((x) => x.sti === INDHOLD_FIL).length, 1, 'sw-indhold.json hentes én gang');
  assert.deepEqual([...new Set(hentet.map((x) => x.cache))], ['no-cache']);
});

// sw-indhold.json er hver fils sha256 (16 tegn), regnet af vaerktoej/sw-indhold.js (samme værktøj som INDHOLD). Passer den
// ikke til filerne, genbruger installationen en gammel fil, der er ændret, eller henter en uændret fil igen
test('sw-indhold.json passer til filerne og til INDHOLD', () => {
  const { FILER, INDHOLD } = lavSw({ caches: falskeCaches(), fetch: async () => ok('') });
  const sti = path.join(ROD, INDHOLD_FIL);
  const raad = ': sæt INDHOLD i sw.js først (testen ovenfor viser den), og kør så «node vaerktoej/sw-indhold.js»';
  assert.ok(fs.existsSync(sti), 'sw-indhold.json mangler' + raad);
  const gemt = JSON.parse(fs.readFileSync(sti, 'utf8'));
  const nu = manifestAf(ROD, FILER, INDHOLD);
  assert.equal(gemt.indhold, INDHOLD, 'sw-indhold.json hører til en anden INDHOLD' + raad);
  const gemteFiler = gemt.filer && typeof gemt.filer === 'object' ? gemt.filer : {};
  const forkert = [...new Set([...Object.keys(nu.filer), ...Object.keys(gemteFiler)])].filter((f) => gemteFiler[f] !== nu.filer[f]);
  assert.deepEqual(forkert, [], 'disse filer har en forkert eller manglende hash i sw-indhold.json' + raad);
});

// Code review M2, andet review (19-11): GitHub Pages giver alle filer udgivelsens tid som ETag (målt med curl), så
// «no-cache» hentede hele appen (18,9 MB) ved hver udgivelse. Nu genbruger installationen en fil fra den forrige «kog-»-cache,
// når dens hash i sw-indhold.json er den samme i begge udgaver, og kun nye og ændrede filer hentes (med «no-cache»).
// En udgave på den falske server: hver fil indeholder «<sti> v1», undtagen de ændrede, og sw-indhold.json passer til dem.
// manifest: null giver 404 på sw-indhold.json, en fejl kastes (som fetch uden net), og en tekst sendes, som den er
function udgivelse(FILER, indhold, aendret = {}, manifest) {
  const fil = (f) => (Object.hasOwn(aendret, f) ? aendret[f] : f + ' v1');
  return { indhold, fil, manifest: manifest !== undefined ? manifest : { indhold, filer: Object.fromEntries(FILER.map((f) => [f, filHash(f, fil(f))])) } };
}
const swI = (indhold) => KILDE.replace(/const INDHOLD = '[^']*'/, "const INDHOLD = '" + indhold + "'");
const serverFor = (u, hentet) => async (req) => {
  const sti = absolut(req).slice(SCOPE.length) || './';
  hentet.push({ sti, cache: req.cache });
  if (sti !== INDHOLD_FIL) return ok(u.fil(sti));
  if (u.manifest instanceof Error) throw u.manifest;
  if (u.manifest === null) return new Response('', { status: 404 });
  return ok(typeof u.manifest === 'string' ? u.manifest : JSON.stringify(u.manifest));
};
// Pauserne mellem to forsøg på samme fil går med det samme. Tidsgrænsen på en hentning (GRAENSE_MS) er den rigtige
const GRAENSE_MS = 60000;
const UDEN_PAUSE = { setTimeout: (fn, ms) => setTimeout(fn, ms < GRAENSE_MS ? 0 : ms), clearTimeout };
async function installer(caches, u, hentet = []) {
  const sw = lavSw({ caches, kilde: swI(u.indhold), fetch: serverFor(u, hentet), ur: UDEN_PAUSE });
  const h = haendelse(null);
  sw.haendelser.install(h);
  await Promise.all(h.ventet);
  return hentet.filter((x) => x.sti !== INDHOLD_FIL);
}
// To udgaver efter hinanden i samme caches (activate kører først bagefter, så den forrige cache er der endnu).
// mellem(cache) kan ændre den forrige udgaves cache før anden installation. Svar: stierne, anden installation hentede
async function toUdgaver(u1, u2, mellem = async () => {}) {
  const caches = falskeCaches();
  await installer(caches, u1);
  await mellem(await caches.open('kog-' + u1.indhold));
  const hentet = await installer(caches, u2);
  return { hentet, caches, cache: await caches.open('kog-' + u2.indhold) };
}
const FORRIGE = '1111111111111111';
const NY = '2222222222222222';

test('en ny udgave henter kun den ændrede fil og genbruger resten fra den forrige cache', async () => {
  const { FILER } = lavSw({ caches: falskeCaches(), fetch: async () => ok('') });
  const caches = falskeCaches();
  assert.equal((await installer(caches, udgivelse(FILER, FORRIGE))).length, FILER.length, 'første installation henter alle filer');
  const ny = udgivelse(FILER, NY, { 'app.css': 'app.css v2' });
  const hentet = [];
  const filer = await installer(caches, ny, hentet);
  assert.deepEqual(filer, [{ sti: 'app.css', cache: 'no-cache' }], 'præcis én fetch for indholdsfilerne: den ændrede, med «no-cache»');
  assert.deepEqual(hentet.filter((x) => x.sti === INDHOLD_FIL), [{ sti: INDHOLD_FIL, cache: 'no-cache' }]);
  const cache = await caches.open('kog-' + NY);
  for (const f of FILER) assert.equal(await (await cache.match(f)).text(), ny.fil(f), f);
  assert.deepEqual(await (await cache.match(INDHOLD_FIL)).json(), ny.manifest, 'den nye udgaves sw-indhold.json gemmes til næste gang');
});

test('ved tvivl om den forrige udgave hentes filen, og uden den nyes sw-indhold.json fejler installationen', async () => {
  const { FILER } = lavSw({ caches: falskeCaches(), fetch: async () => ok('') });
  const u1 = udgivelse(FILER, FORRIGE);
  const ens = (manifest) => udgivelse(FILER, NY, {}, manifest);
  // Den forrige cache har intet sw-indhold.json (en udgave fra før, fx v13 fra 19-11): alt hentes
  let r = await toUdgaver(u1, ens(), async (c) => { await c.delete(INDHOLD_FIL); });
  assert.equal(r.hentet.length, FILER.length, 'den forrige cache har ingen sw-indhold.json');
  r = await toUdgaver(u1, ens(), async (c) => { await c.put(INDHOLD_FIL, ok('{ikke json')); });
  assert.equal(r.hentet.length, FILER.length, 'den forrige sw-indhold.json kan ikke læses');
  // Den nye kan ikke hentes (404), hører til en anden sw.js (fx et gammelt svar fra en CDN-kant), kan ikke læses eller har
  // ingen filer: så kan ingen fil tjekkes, og installationen fejler (code review 3, MELLEM 1, v13b). Den forrige, hele
  // udgave står urørt, og næste forsøg prøver igen
  const forrigeUrørt = (caches, hvad) => {
    assert.equal(caches.lagre.has('kog-' + NY), false, hvad + ': ingen ny cache');
    assert.equal(caches.lagre.get('kog-' + FORRIGE).size, FILER.length + 1, hvad + ': den forrige udgave har alle filer og sin sw-indhold.json');
  };
  // Tomme filer, en liste eller én sti uden hash: den fil kunne ellers hentes uden tjek (code review 4, LAV 1, v14)
  const { 'app.css': _css, ...udenCss } = ens().manifest.filer;
  for (const [hvad, manifest] of [['404', null], ['en anden INDHOLD', { indhold: FORRIGE, filer: u1.manifest.filer }], ['ikke json', '{x'], ['uden filer', { indhold: NY }],
    ['tomme filer', { indhold: NY, filer: {} }], ['filer som liste', { indhold: NY, filer: [] }], ['én sti mangler', { indhold: NY, filer: udenCss }],
    ['én hash er ikke tekst', { indhold: NY, filer: { ...udenCss, 'app.css': 42 } }], ['netværksfejl', new TypeError('Failed to fetch')]]) {
    const caches = falskeCaches();
    await installer(caches, u1);
    const hentet = [];
    await assert.rejects(installer(caches, ens(manifest), hentet), /sw-indhold\.json mangler eller hører til en anden sw\.js/, hvad);
    assert.deepEqual(hentet.map((x) => x.sti), [INDHOLD_FIL, INDHOLD_FIL, INDHOLD_FIL], hvad + ': kun sw-indhold.json hentes, tre forsøg (v20.1)');
    forrigeUrørt(caches, hvad);
  }
  // En CDN-kant med den forrige udgave sender både dens sw-indhold.json og dens app.css, mens den nye sw.js har en ny app.css.
  // Før rettelsen kom den gamle app.css ind i den nye udgave uden tjek
  {
    const caches = falskeCaches();
    await installer(caches, u1);
    const ny = udgivelse(FILER, NY, { 'app.css': 'app.css v2' }, u1.manifest);
    await assert.rejects(installer(caches, { ...ny, fil: u1.fil }), /sw-indhold\.json mangler/, 'gammelt sw-indhold.json + gammel app.css');
    forrigeUrørt(caches, 'gammelt sw-indhold.json + gammel app.css');
  }
  // Den forrige sw-indhold.json mangler en hash, og den forrige cache mangler en fil: kun de to hentes
  r = await toUdgaver(u1, ens(), async (c) => {
    const { 'app.js': _, ...uden } = u1.manifest.filer;
    await c.put(INDHOLD_FIL, ok(JSON.stringify({ indhold: FORRIGE, filer: uden })));
    await c.delete('app.css');
  });
  assert.deepEqual(r.hentet.map((x) => x.sti).sort(), ['app.css', 'app.js']);
  for (const f of FILER) assert.equal(await (await r.cache.match(f)).text(), f + ' v1', f);
});

// Code review M1 (v13b, 20-11): en forkert eller forældet fil fra nettet (en CDN-kant eller et mellemled, der svarer med den
// gamle udgave) blev gemt under den nye udgaves hash, og alle senere udgaver genbrugte den. Nu tjekkes hver hentet fil mod
// den nye sw-indhold.json, også når der ingen forrige udgave er. Afviger den, fejler installationen som ved en fil, der
// mangler, og intet sw-indhold.json gemmes, så den næste udgave ikke arver den
const harManifest = (caches, indhold) => Boolean(caches.lagre.get('kog-' + indhold)?.has(SCOPE + INDHOLD_FIL));
test('en hentet fil med en anden hash end sw-indhold.json: installationen fejler, også uden en forrige udgave', async () => {
  const { FILER } = lavSw({ caches: falskeCaches(), fetch: async () => ok('') });
  // Første installation: sw-indhold.json siger den nye app.css, men serveren sender den gamle
  const u1 = udgivelse(FILER, FORRIGE, { 'app.css': 'app.css v2' });
  let caches = falskeCaches();
  await assert.rejects(installer(caches, { ...u1, fil: (f) => (f === 'app.css' ? 'app.css v1' : u1.fil(f)) }), /Forkert indhold: app\.css/);
  assert.deepEqual([...caches.lagre.keys()], ['kog-delvis'], 'uden en forrige udgave: kun den midlertidige cache, ingen udgave');
  // De rigtige bytes giver en installation, og kun den fil hentes: resten er gemt fra første forsøg (v20.1)
  assert.deepEqual((await installer(caches, u1)).map((x) => x.sti), ['app.css']);
  assert.ok(harManifest(caches, FORRIGE), 'sw-indhold.json gemmes efter en hel installation');

  // Med en forrige udgave: den nye udgave ændrer app.css, men serveren sender den forrige. Installationen fejler, og den
  // halve cache har intet sw-indhold.json
  const u2 = udgivelse(FILER, NY, { 'app.css': 'app.css v3' });
  await assert.rejects(installer(caches, { ...u2, fil: (f) => (f === 'app.css' ? 'app.css v2' : u2.fil(f)) }), /Forkert indhold: app\.css/);
  assert.equal(harManifest(caches, NY), false, 'intet sw-indhold.json efter en fejlet installation');
  // Serveren er rettet: kun app.css hentes, og den rigtige gemmes
  const hentet = await installer(caches, u2);
  assert.deepEqual(hentet.map((x) => x.sti), ['app.css']);
  assert.equal(await (await (await caches.open('kog-' + NY)).match('app.css')).text(), 'app.css v3');
  assert.ok(harManifest(caches, NY));

  // Samme hash som værktøjet: CRLF i en tekstfil (git på Windows) er LF, og en binær fil regnes, som den er (\r\n bliver
  // stående), så en server med CRLF i arbejdsmappen og et billede med de bytes giver en installation
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x0d, 0x0a]);
  const u3 = udgivelse(FILER, FORRIGE, { 'app.css': 'a {}\nb {}\n', 'ikoner/ikon-180.png': png });
  caches = falskeCaches();
  await installer(caches, { ...u3, fil: (f) => (f === 'app.css' ? 'a {}\r\nb {}\r\n' : u3.fil(f)) });
  assert.ok(harManifest(caches, FORRIGE), 'CRLF i en tekstfil og \\r\\n i en binær fil giver en installation');
});

// Code review L1 (v13b, 20-11): netværk først gemmer nettets svar på en opskrift i den aktive udgaves cache, også en nyere
// udgave, der aldrig blev installeret. Ruller en senere udgivelse opskriften tilbage (samme hash som i den aktive udgave),
// genbrugte installationen den nyere, forkerte tekst. Nu tjekkes en genbrugt opskrift (små JSON-filer, erOpskrift) med
// samme hash som en hentet fil, og afviger den, hentes den
test('en genbrugt opskrift, som netværk først har skrevet om, tjekkes mod sin hash og hentes, når den afviger', async () => {
  const { FILER } = lavSw({ caches: falskeCaches(), fetch: async () => ok('') });
  const OPSKRIFT = 'opskrifter/pandekager.json';
  const caches = falskeCaches();
  await installer(caches, udgivelse(FILER, FORRIGE));
  // Den aktive udgave viser opskriften, mens en udgave med en ændret opskrift er live: netværk først gemmer dens tekst
  const aktiv = lavSw({ caches, kilde: swI(FORRIGE), fetch: async () => ok(OPSKRIFT + ' X') });
  const h = haendelse(new SwRequest(OPSKRIFT));
  aktiv.haendelser.fetch(h);
  await h.svar;
  await Promise.all(h.ventet);
  assert.equal(await (await (await caches.open('kog-' + FORRIGE)).match(OPSKRIFT)).text(), OPSKRIFT + ' X');
  // Den nye udgave ruller opskriften tilbage (samme hash som den forrige udgaves sw-indhold.json): opskriften hentes igen
  const ny = udgivelse(FILER, NY, { 'js/version.js': 'v ny' });
  const hentet = await installer(caches, ny);
  assert.deepEqual(hentet.map((x) => x.sti).sort(), ['js/version.js', OPSKRIFT].sort());
  assert.equal(await (await (await caches.open('kog-' + NY)).match(OPSKRIFT)).text(), OPSKRIFT + ' v1');
  // En opskrift, der passer til sin hash, genbruges stadig
  const tredje = udgivelse(FILER, '3333333333333333', { 'js/version.js': 'v tredje' });
  assert.deepEqual((await installer(caches, tredje)).map((x) => x.sti), ['js/version.js']);
});

// v17 (code review af v14, LAV: «vagten hashFor(forrige.m, f) === h»). Forenklingen i 0936806 fjernede «h !== null», så
// en fil uden hash i både den nye og den forrige sw-indhold.json gav null === null: filen blev genbrugt fra den forrige cache
// uden tjek (ikke en opskrift). nytIndhold godtager kun en komplet sw-indhold.json (komplet, LAV 1), så det kan ikke ske i en
// installation i dag, men gemtFil og hentFil (før v20.1 filTilUdgave) må ikke selv stole på det: ved tvivl hentes filen, og uden
// en hash kan den ikke tjekkes, så den er forkert, og installationen fejler
test('en fil uden hash genbruges aldrig, heller ikke når den mangler i begge sw-indhold.json, og den hentede er forkert', async () => {
  const caches = falskeCaches({ ['kog-' + FORRIGE]: { 'app.css': 'app.css gammel' }, 'kog-delvis': { 'app.css': 'app.css halv' } });
  const hentet = [];
  const sw = lavSw({ caches, ur: UDEN_PAUSE, fetch: async (req) => { hentet.push(absolut(req)); return ok('app.css ny'); } });
  const forrige = { cache: await caches.open('kog-' + FORRIGE), m: { indhold: FORRIGE, filer: {} } };
  const delvis = await caches.open('kog-delvis');
  const nyt = { indhold: NY, filer: {} };
  assert.equal(await sw.gemtFil('app.css', nyt, forrige, delvis), null, 'hverken fra den forrige cache eller fra et tidligere forsøg');
  const r = await sw.hentFil('app.css', nyt, delvis);
  assert.deepEqual(hentet, [SCOPE + 'app.css', SCOPE + 'app.css', SCOPE + 'app.css'], 'tre forsøg');
  assert.equal(await r.svar.text(), 'app.css ny');
  assert.equal(r.forkert, true, 'uden en hash kan filen ikke tjekkes');
  assert.equal(await (await delvis.match('app.css')).text(), 'app.css halv', 'en forkert fil gemmes ikke');
});

// Code review L4 (v13b, 20-11): dækning af det, der allerede virker (reviewets scenarie 3-6). Kun en hel installation
// gemmer sw-indhold.json (til sidst), og den forrige udgave er den nyeste «kog-»-cache, der har en, der passer til navnet
const TREDJE = '3333333333333333';
test('en afbrudt installation efterlader en halv cache uden sw-indhold.json, og den næste udgave springer den over', async () => {
  const { FILER } = lavSw({ caches: falskeCaches(), fetch: async () => ok('') });
  let afbryd = true;
  const caches = falskeCaches({}, { putFejl: (navn, n) => afbryd && navn === 'kog-' + NY && n >= 100 }); // også andet forsøg, når kog-delvis er slettet (v20.1)
  await installer(caches, udgivelse(FILER, FORRIGE));
  await assert.rejects(installer(caches, udgivelse(FILER, NY, { 'app.css': 'app.css v2', 'js/version.js': 'v ny' })), /fuld/);
  assert.ok(caches.lagre.get('kog-' + NY)?.size > 0, 'den halve cache har filer');
  assert.equal(harManifest(caches, NY), false, 'den halve cache har intet sw-indhold.json');
  // Den næste udgave ruller app.css tilbage: den halve cache (nyest) springes over, og den hele forrige udgave bruges
  afbryd = false;
  const hentet = await installer(caches, udgivelse(FILER, TREDJE, { 'js/version.js': 'v tredje' }));
  assert.deepEqual(hentet.map((x) => x.sti), ['js/version.js']);
  assert.equal(await (await (await caches.open('kog-' + TREDJE)).match('app.css')).text(), 'app.css v1');
});

test('en genoptaget installation af samme udgave skriver den halve cache helt og gemmer sw-indhold.json til sidst', async () => {
  const { FILER } = lavSw({ caches: falskeCaches(), fetch: async () => ok('') });
  let afbryd = true;
  const caches = falskeCaches({}, { putFejl: (navn, n) => afbryd && navn === 'kog-' + NY && n >= 50 });
  await installer(caches, udgivelse(FILER, FORRIGE));
  const ny = udgivelse(FILER, NY, { 'app.css': 'app.css v2' });
  await assert.rejects(installer(caches, ny), /fuld/);
  afbryd = false;
  const hentet = await installer(caches, ny);
  assert.deepEqual(hentet.map((x) => x.sti), ['app.css'], 'den halve cache er ikke en forrige udgave: genbruget kommer fra den hele');
  assert.equal(caches.lagre.get('kog-' + NY).size, FILER.length + 1, 'alle filer og sw-indhold.json');
  assert.ok(harManifest(caches, NY));
  const cache = await caches.open('kog-' + NY);
  for (const f of FILER) assert.equal(await (await cache.match(f)).text(), ny.fil(f), f);
});

test('med to gamle udgaver genbruges fra den nyeste, der har et sw-indhold.json, som passer', async () => {
  const { FILER } = lavSw({ caches: falskeCaches(), fetch: async () => ok('') });
  // Begge har sw-indhold.json (activate har ikke kørt imellem): den nyeste bruges
  let caches = falskeCaches();
  await installer(caches, udgivelse(FILER, FORRIGE));
  await installer(caches, udgivelse(FILER, NY, { 'app.css': 'app.css v2' }));
  let hentet = await installer(caches, udgivelse(FILER, TREDJE, { 'app.css': 'app.css v2', 'js/version.js': 'v tredje' }));
  assert.deepEqual(hentet.map((x) => x.sti), ['js/version.js'], 'app.css v2 kommer fra den nyeste');
  assert.equal(await (await (await caches.open('kog-' + TREDJE)).match('app.css')).text(), 'app.css v2');
  // Den nyeste cache har intet gyldigt sw-indhold.json: den springes over, og den ældre bruges. En installation uden et
  // gyldigt sw-indhold.json fejler fra code review 3 (testen ovenfor), så cachen laves her direkte (fx en installation,
  // der fejlede ved sidste put, fordi lageret var fuldt)
  caches = falskeCaches();
  await installer(caches, udgivelse(FILER, FORRIGE));
  await installer(caches, udgivelse(FILER, NY, { 'js/version.js': 'v ny' }));
  await (await caches.open('kog-' + NY)).put(INDHOLD_FIL, ok(JSON.stringify({ indhold: 'forkert', filer: {} })));
  hentet = await installer(caches, udgivelse(FILER, TREDJE, { 'js/version.js': 'v tredje' }));
  assert.deepEqual(hentet.map((x) => x.sti), ['js/version.js']);
});

// ---------- Selv-reparation (v20.1, 26-12-2026) ----------
// Ejerens iPad fik ikke en ny udgave. Installationen var alt eller intet i ét hug: svarede en CDN-kant stadig med den gamle
// udgave af én fil (Pages har max-age=600, og hverken «no-cache» eller en søgestreng går uden om den, målt med curl 26-12),
// eller faldt nettet ud, blev alt det hentede smidt væk. Nu gemmes hver hentet fil med den rigtige hash i «kog-delvis», så
// næste forsøg kun henter resten, og en fil prøves tre gange. En halv udgave tager stadig aldrig over
const DELVIS = 'kog-delvis';
const AENDRET = Object.fromEntries(Array.from({ length: 12 }, (_, i) => ['js/' + ['tid', 'tekst', 'model', 'groent', 'dom', 'lager', 'tale', 'timer', 'hold', 'voksen', 'data', 'version'][i] + '.js', 'v2 nr. ' + i]));
const aendrede = Object.keys(AENDRET).sort();
const FILER_NU = () => lavSw({ caches: falskeCaches(), fetch: async () => ok('') }).FILER;

// En server, der kan svare forkert, og en installation, man kan se på undervejs. svar(sti, nr, signal): svaret på det nr. kald
// til stien (undefined: filen, som den er i udgaven). Svar: { loefte, hentet, sw }
function installation(caches, u, { svar = () => undefined, vinduer, ur = UDEN_PAUSE } = {}) {
  const hentet = [];
  const antal = new Map();
  const normal = serverFor(u, []);
  const sw = lavSw({ caches, kilde: swI(u.indhold), vinduer, ur, fetch: async (req, init = {}) => {
    const sti = absolut(req).slice(SCOPE.length) || './';
    const nr = (antal.get(sti) || 0) + 1;
    antal.set(sti, nr);
    if (sti !== INDHOLD_FIL) hentet.push(sti);
    const r = svar(sti, nr, init.signal);
    if (r instanceof Error) throw r;
    return r === undefined ? normal(req) : r;
  } });
  const h = haendelse(null);
  sw.haendelser.install(h);
  return { loefte: Promise.all(h.ventet), hentet, sw };
}
const unikke = (l) => [...new Set(l)].sort();
async function helUdgave(caches, u, FILER) {
  assert.ok(harManifest(caches, u.indhold), 'sw-indhold.json er gemt');
  const cache = await caches.open('kog-' + u.indhold);
  for (const f of FILER) assert.equal(await (await cache.match(f)).text(), u.fil(f), f);
}
// Den gamle udgave er hel og urørt, og den nye har intet sw-indhold.json og har ikke taget over
async function gammelUroert(caches, u1, FILER, ny, kald) {
  await helUdgave(caches, u1, FILER);
  assert.equal(harManifest(caches, ny), false, 'den nye udgave er ikke hel');
  if (kald) assert.equal(kald.skipWaiting, 0, 'en halv udgave må ikke tage over');
}
async function medGammel(valg) {
  const FILER = FILER_NU();
  const caches = falskeCaches({}, valg);
  const u1 = udgivelse(FILER, FORRIGE);
  await installer(caches, u1);
  return { FILER, caches, u1, ny: udgivelse(FILER, NY, AENDRET) };
}

test('selv-reparation: en fil, der er forkert på serveren i starten og rigtig kort efter, vælter ikke installationen', async () => {
  const { FILER, caches, ny } = await medGammel();
  const { loefte, hentet, sw } = installation(caches, ny, { svar: (sti, nr) => (sti === 'js/version.js' && nr <= 2 ? ok('js/version.js v1') : undefined) });
  await loefte;
  assert.equal(hentet.filter((x) => x === 'js/version.js').length, 3, 'prøvet igen to gange');
  assert.deepEqual(unikke(hentet), aendrede, 'kun de ændrede filer hentes');
  await helUdgave(caches, ny, FILER);
  assert.equal(sw.kald.skipWaiting, 1);
  assert.equal(caches.lagre.has(DELVIS), false, 'den midlertidige cache er væk bagefter');
});

test('selv-reparation: er filen forkert hele forsøget, henter næste forsøg kun den', async () => {
  const { FILER, caches, u1, ny } = await medGammel();
  const foerste = installation(caches, ny, { svar: (sti) => (sti === 'js/version.js' ? ok('js/version.js v1') : undefined) });
  await assert.rejects(foerste.loefte, /Forkert indhold: js\/version\.js/);
  await gammelUroert(caches, u1, FILER, NY, foerste.sw.kald);
  assert.equal(await (await caches.open(DELVIS)).match('js/version.js'), undefined, 'en forkert fil gemmes ikke');
  const anden = installation(caches, ny);
  await anden.loefte;
  assert.deepEqual(anden.hentet, ['js/version.js'], 'kun den fil, der manglede');
  await helUdgave(caches, ny, FILER);
});

test('selv-reparation: falder nettet ud midt i det hele, stopper forsøget hurtigt, og næste henter kun resten', async () => {
  const { FILER, caches, u1, ny } = await medGammel();
  const FOER = 5;
  let n = 0;
  const foerste = installation(caches, ny, { svar: () => { n++; return n > FOER + 1 ? new TypeError('Load failed') : undefined; } }); // + sw-indhold.json
  await assert.rejects(foerste.loefte, /Intet svar: /);
  await gammelUroert(caches, u1, FILER, NY, foerste.sw.kald);
  const gemte = [...(caches.lagre.get(DELVIS) ?? new Map()).keys()].map((x) => x.slice(SCOPE.length));
  assert.equal(gemte.length, FOER, 'de hentede filer er gemt');
  const anden = installation(caches, ny);
  await anden.loefte;
  assert.deepEqual(unikke(anden.hentet), aendrede.filter((f) => !gemte.includes(f)), 'kun resten hentes');
  assert.equal(anden.hentet.length, aendrede.length - FOER);
  await helUdgave(caches, ny, FILER);
  // Første installation uden net: ikke 735 filer × 3 forsøg, men højst dem, der allerede var i gang
  const tom = falskeCaches();
  const uden = installation(tom, ny, { svar: (sti) => (sti === INDHOLD_FIL ? undefined : new TypeError('Load failed')) });
  await assert.rejects(uden.loefte, /Intet svar: /);
  assert.ok(uden.hentet.length <= 8 * 3, 'højst 8 filer × 3 forsøg, når nettet er væk (' + uden.hentet.length + ')');
});

test('selv-reparation: bliver appen lukket midt i hentningen, fortsætter en ny start, hvor den gamle slap', async () => {
  const { FILER, caches, u1, ny } = await medGammel();
  let sluppet = 0;
  // Efter 7 filer svarer serveren aldrig: iPad'en er låst, og service workeren dør uden at nå en fejl
  const doed = installation(caches, ny, { svar: (sti) => (sti !== INDHOLD_FIL && ++sluppet > 7 ? new Promise(() => {}) : undefined) });
  let faerdig = false;
  doed.loefte.then(() => { faerdig = true; }, () => { faerdig = true; });
  for (let i = 0; i < 200 && (caches.lagre.get(DELVIS)?.size ?? 0) < 7; i++) await new Promise((r) => setTimeout(r, 5));
  assert.equal(faerdig, false);
  assert.equal(caches.lagre.get(DELVIS)?.size, 7);
  await gammelUroert(caches, u1, FILER, NY, doed.sw.kald);
  // En ny service worker (nyt hukommelse, samme cacher)
  const igen = installation(caches, ny);
  await igen.loefte;
  assert.equal(igen.hentet.length, aendrede.length - 7, 'kun resten hentes');
  await helUdgave(caches, ny, FILER);
});

test('selv-reparation: to installationer af samme udgave på samme tid (to faner) ødelægger ikke hinanden', async () => {
  const { FILER, caches, ny } = await medGammel();
  const to = [installation(caches, ny), installation(caches, ny)];
  await Promise.all(to.map((x) => x.loefte));
  await helUdgave(caches, ny, FILER);
  const h = haendelse(null);
  to[1].sw.haendelser.activate(h);
  await Promise.all(h.ventet);
  assert.deepEqual((await caches.keys()).filter((k) => k.startsWith('kog-')), ['kog-' + NY], 'kun den nye udgave er tilbage');
  await helUdgave(caches, ny, FILER);
});

test('selv-reparation: er der ikke plads til den midlertidige cache, installeres udgaven alligevel', async () => {
  const { FILER, caches, ny } = await medGammel({ putFejl: (navn) => navn === DELVIS });
  const { loefte, hentet } = installation(caches, ny);
  await loefte;
  assert.deepEqual(unikke(hentet), aendrede);
  await helUdgave(caches, ny, FILER);
});

test('selv-reparation: løber lageret fuldt til sidst, gives den midlertidige caches plads fri, og udgaven bliver hel', async () => {
  let caches;
  const m = await medGammel({ putFejl: (navn, n) => navn === 'kog-' + NY && n > 100 && caches.lagre.has(DELVIS) });
  caches = m.caches;
  const { loefte } = installation(caches, m.ny);
  await loefte;
  await helUdgave(caches, m.ny, m.FILER);
});

test('selv-reparation: er lageret helt fuldt, står den gamle udgave urørt, siden får det at vide, og med plads igen lykkes det', async () => {
  let fuld = true;
  const { FILER, caches, u1, ny } = await medGammel({ putFejl: (navn, n) => fuld && navn === 'kog-' + NY && n > 50 });
  const beskeder = [];
  const vindue = { postMessage: (b) => beskeder.push(b) };
  const foerste = installation(caches, ny, { vinduer: [vindue] });
  await assert.rejects(foerste.loefte, /fuld/);
  await gammelUroert(caches, u1, FILER, NY, foerste.sw.kald);
  assert.deepEqual({ ...beskeder.at(-1) }, { type: 'kog-opdatering', fejl: 'plads' });
  fuld = false;
  await installation(caches, ny).loefte;
  await helUdgave(caches, ny, FILER);
});

test('selv-reparation: højst 8 filer hentes ad gangen', async () => {
  const FILER = FILER_NU();
  const u = udgivelse(FILER, NY);
  let igang = 0;
  let flest = 0;
  const { loefte } = installation(falskeCaches(), u, { svar: async (sti) => {
    if (sti === INDHOLD_FIL) return serverFor(u, [])(new SwRequest(sti));
    igang++;
    flest = Math.max(flest, igang);
    await new Promise((r) => setTimeout(r, 0));
    igang--;
    return ok(u.fil(sti));
  } });
  await loefte;
  assert.ok(flest > 1 && flest <= 8, 'flest på én gang: ' + flest);
});

// En installation, der blev afbrudt, og derefter en endnu nyere udgave: det gemte bruges kun, når hashen passer til den nyeste
test('selv-reparation: det gemte bruges kun, når det passer til den udgave, der installeres', async () => {
  const { FILER, caches, ny } = await medGammel();
  await assert.rejects(installation(caches, ny, { svar: (sti) => (sti === 'js/version.js' ? new Response('', { status: 404 }) : undefined) }).loefte, /Mangler: js\/version\.js/);
  assert.equal(caches.lagre.get(DELVIS)?.size, aendrede.length - 1);
  // En fil i den midlertidige cache er ødelagt, og i den nyeste udgave er js/dom.js ændret igen
  await (await caches.open(DELVIS)).put('js/tid.js', ok('ødelagt'));
  const nyere = udgivelse(FILER, TREDJE, { ...AENDRET, 'js/dom.js': 'v3' });
  const { loefte, hentet } = installation(caches, nyere);
  await loefte;
  assert.deepEqual(unikke(hentet), ['js/dom.js', 'js/tid.js', 'js/version.js']);
  await helUdgave(caches, nyere, FILER);
});

// Review af v20.1 (M1): én fil, enheden ikke kan læse, væltede hvert forsøg for altid, og en ødelagt fil, der ikke var en opskrift,
// blev genbrugt uden tjek. Nu tjekkes alt, der genbruges, og en fil, der er ulæselig eller forkert, hentes på ny
const BILLEDE = 'grafik/ret-pandekager.webp';
const ulaeselig = () => new Response(new ReadableStream({ start(x) { x.error(new TypeError('kan ikke læses')); } }));
for (const [hvad, navn, sti, daarlig] of [
  ['et billede i den gamle udgave kan ikke læses', 'kog-' + FORRIGE, BILLEDE, ulaeselig],
  ['et billede i den gamle udgave er ødelagt', 'kog-' + FORRIGE, BILLEDE, () => ok('ødelagt')],
  ['en opskrift i den gamle udgave kan ikke læses', 'kog-' + FORRIGE, 'opskrifter/pandekager.json', ulaeselig],
  ['en fil fra et tidligere forsøg kan ikke læses', DELVIS, 'js/tid.js', ulaeselig],
]) {
  test('selv-reparation: ' + hvad + ': den hentes på ny, og første forsøg lykkes', async () => {
    const { FILER, caches, ny } = await medGammel();
    await (await caches.open(navn)).put(sti, daarlig());
    const { loefte, hentet, sw } = installation(caches, ny);
    await loefte;
    assert.deepEqual(unikke(hentet), unikke([...aendrede, sti]), 'kun de ændrede filer og den dårlige');
    await helUdgave(caches, ny, FILER);
    assert.equal(sw.kald.skipWaiting, 1);
  });
}
test('selv-reparation: et opslag i den gamle cache, der fejler, vælter ikke installationen', async () => {
  const { FILER, caches, ny } = await medGammel();
  const aegteOpen = caches.open;
  caches.open = async (navn) => {
    const c = await aegteOpen(navn);
    if (navn !== 'kog-' + FORRIGE) return c;
    return { ...c, match: async (req, o) => { if (absolut(req).endsWith(BILLEDE)) throw new TypeError('kan ikke læses'); return c.match(req, o); } };
  };
  const { loefte, hentet } = installation(caches, ny);
  await loefte;
  assert.deepEqual(unikke(hentet), unikke([...aendrede, BILLEDE]));
  await helUdgave(caches, ny, FILER);
});

// Review af v20.1 (M2): hang én hentning, blev installationen aldrig færdig, og browserens næste update() stod i kø bag den. Nu
// har hver hentning en grænse på 60 s over både svaret og indholdet. Uret her udløber først, når testen siger til (udloeb)
function medGraense() {
  const ure = new Map();
  let nr = 0;
  return {
    ure,
    ur: {
      setTimeout: (fn, ms) => { if (ms < GRAENSE_MS) return setTimeout(fn, 0); ure.set('g' + ++nr, { fn, ms }); return 'g' + nr; },
      clearTimeout: (id) => { if (!ure.delete(id)) clearTimeout(id); },
    },
    udloeb() { for (const [id, { fn }] of [...ure]) { ure.delete(id); fn(); } },
  };
}
async function indtilSandt(fn, hvad) {
  for (let i = 0; i < 400; i++) { if (fn()) return; await new Promise((r) => setTimeout(r, 5)); }
  assert.fail(hvad);
}
const standserMidtvejs = () => new Response(new ReadableStream({ start(x) { x.enqueue(new TextEncoder().encode('{ "ind')); } }));
for (const [hvad, sti, daarlig] of [
  ['en fil, serveren aldrig svarer på', 'js/version.js', () => new Promise(() => {})],
  ['en fil, der standser midtvejs', 'js/version.js', standserMidtvejs],
  ['sw-indhold.json, serveren aldrig svarer på', INDHOLD_FIL, () => new Promise(() => {})],
  ['sw-indhold.json, der standser midtvejs', INDHOLD_FIL, standserMidtvejs],
]) {
  test('selv-reparation: ' + hvad + ', stopper forsøget efter 60 s, og næste forsøg lykkes', async () => {
    const { FILER, caches, u1, ny } = await medGammel();
    const { ur, ure, udloeb } = medGraense();
    const signaler = [];
    const foerste = installation(caches, ny, { ur, svar: (x, nr, signal) => { if (x !== sti) return undefined; signaler.push(signal); return daarlig(); } });
    let slut = null;
    foerste.loefte.then(() => { slut = 'færdig'; }, () => { slut = 'fejlet'; });
    const andre = sti === INDHOLD_FIL ? 0 : aendrede.length - 1;
    await indtilSandt(() => signaler.length === 1 && ure.size === 1 && (caches.lagre.get(DELVIS)?.size ?? 0) === andre, 'der skal være én tidsgrænse, på den, der hænger (' + ure.size + ')');
    assert.equal([...ure.values()][0].ms, GRAENSE_MS);
    assert.equal(slut, null, 'der ventes, til grænsen er nået');
    udloeb();
    await assert.rejects(foerste.loefte, sti === INDHOLD_FIL ? /sw-indhold\.json/ : /Intet svar: js\/version\.js/);
    assert.equal(signaler[0].aborted, true, 'hentningen er afbrudt, så forbindelsen er fri');
    assert.equal(signaler.length, 1, 'den prøves ikke igen med det samme: så kunne et forsøg vare 3 minutter');
    assert.equal(ure.size, 0, 'intet ur er tilbage');
    await gammelUroert(caches, u1, FILER, NY, foerste.sw.kald);
    const anden = installation(caches, ny);
    await anden.loefte;
    assert.deepEqual(unikke(anden.hentet), sti === INDHOLD_FIL ? aendrede : ['js/version.js'], 'kun resten hentes');
    await helUdgave(caches, ny, FILER);
  });
}

// En ældre udgaves activate sletter alle andre «kog-»-cacher. Sker det midt i installationen, er cachen under navnet tom
test('selv-reparation: er den nye udgaves cache forsvundet undervejs, tager den ikke over', async () => {
  const { FILER, caches, u1, ny } = await medGammel();
  const aegteOpen = caches.open;
  let foerste = true;
  caches.open = async (navn) => {
    const c = await aegteOpen(navn);
    if (navn !== 'kog-' + NY || !foerste) return c;
    foerste = false;
    return { ...c, put: async (req, res) => { await c.put(req, res); if (absolut(req).endsWith(INDHOLD_FIL)) caches.lagre.delete('kog-' + NY); } };
  };
  const { loefte, sw } = installation(caches, ny);
  await assert.rejects(loefte, /ikke hel/);
  await gammelUroert(caches, u1, FILER, NY, sw.kald);
});

test('installationen fortæller de åbne sider, hvor langt den er, og en side, der ikke kan nås, stopper den ikke', async () => {
  const FILER = FILER_NU();
  const beskeder = [];
  const vinduer = [{ postMessage: (b) => beskeder.push(b) }, { postMessage: () => { throw new Error('væk'); } }];
  await installation(falskeCaches(), udgivelse(FILER, NY), { vinduer }).loefte;
  assert.ok(beskeder.length >= 2, 'mindst den første og den sidste');
  assert.ok(beskeder.length < FILER.length, 'ikke én pr. fil');
  assert.ok(beskeder.every((b) => b.type === 'kog-opdatering' && b.alle === FILER.length));
  assert.deepEqual(beskeder.map((b) => b.faerdig), beskeder.map((b) => b.faerdig).sort((a, b) => a - b), 'tallet går kun op');
  assert.equal(beskeder.at(-1).faerdig, FILER.length);
});

test('en ventende udgave tager over, når appen beder om det', async () => {
  const { haendelser, kald } = lavSw({ caches: falskeCaches(), fetch: async () => ok('') });
  assert.equal(typeof haendelser.message, 'function');
  haendelser.message({ ...haendelse(null), data: { type: 'andet' } });
  haendelser.message({ ...haendelse(null), data: null });
  assert.equal(kald.skipWaiting, 0);
  haendelser.message({ ...haendelse(null), data: { type: 'kog-tag-over' } });
  assert.equal(kald.skipWaiting, 1);
});

// Hashen i sw.js og vaerktoej/sw-indhold.js skal være den samme for hver fil, ellers fejler hver installation (eller
// genbruget). Filerne læses fra disken som de er: på Windows har tekstfilerne CRLF, og billederne har tilfældige \r\n
test('service workerens hash er værktøjets for hver fil i FILER', async () => {
  const { FILER, hashAf } = lavSw({ caches: falskeCaches(), fetch: async () => ok('') });
  assert.equal(typeof hashAf, 'function', 'sw.js skal have hashAf(f, svar)');
  const forskellige = [];
  for (const f of FILER) {
    const data = fs.readFileSync(path.join(ROD, f === './' ? 'index.html' : f));
    const sw = await hashAf(f, new Response(data));
    if (sw !== filHash(f, data)) forskellige.push(f + ': ' + sw + ' ≠ ' + filHash(f, data));
  }
  assert.deepEqual(forskellige, []);
  assert.ok(FILER.length > 700, 'alle filer er med (' + FILER.length + ')');
});

test('opskrifterne hentes netværk først og falder tilbage til cachen', async () => {
  const caches = falskeCaches();
  let net = 'ny';
  const sw = lavSw({ caches, fetch: async () => { if (net === null) throw new TypeError('offline'); return ok(net); } });
  await (await caches.open(sw.VERSION)).put(SCOPE + 'opskrifter/pandekager.json', ok('gammel'));

  let h = haendelse(new SwRequest('opskrifter/pandekager.json'));
  sw.haendelser.fetch(h);
  assert.equal(await (await h.svar).text(), 'ny');
  await Promise.all(h.ventet);
  const gemt = await (await caches.open(sw.VERSION)).match(SCOPE + 'opskrifter/pandekager.json');
  assert.equal(await gemt.text(), 'ny');

  net = null;
  h = haendelse(new SwRequest('opskrifter/pandekager.json'));
  sw.haendelser.fetch(h);
  assert.equal(await (await h.svar).text(), 'ny');
});

// Review M2 (26-12-2026): oversættelsen var cache først og den danske ret netværk først, så de to kunne have hver sit antal trin
test('oversættelserne (opskrifter/en/) hentes som de danske retter: netværk først, cachen uden net', async () => {
  for (const sti of ['opskrifter/en/pandekager.json', 'opskrifter/en/index.json']) {
    const caches = falskeCaches();
    let net = 'ny';
    const sw = lavSw({ caches, fetch: async () => { if (net === null) throw new TypeError('offline'); return ok(net); } });
    await (await caches.open(sw.VERSION)).put(SCOPE + sti, ok('gammel'));
    for (const gang of ['med net', 'uden net']) {
      const h = haendelse(new SwRequest(sti));
      sw.haendelser.fetch(h);
      assert.equal(await (await h.svar).text(), 'ny', sti + ' ' + gang);
      await Promise.all(h.ventet);
      net = null;
    }
  }
});

test('resten er cache først (også med ?hurtig=1)', async () => {
  const caches = falskeCaches();
  let kald = 0;
  const sw = lavSw({ caches, fetch: async () => { kald++; return ok('fra nettet'); } });
  const c = await caches.open(sw.VERSION);
  await c.put(SCOPE + 'app.js', ok('fra cachen'));
  await c.put(SCOPE + 'index.html', ok('forsiden'));

  let h = haendelse(new SwRequest('app.js'));
  sw.haendelser.fetch(h);
  assert.equal(await (await h.svar).text(), 'fra cachen');
  h = haendelse(new SwRequest('index.html?hurtig=1'));
  sw.haendelser.fetch(h);
  assert.equal(await (await h.svar).text(), 'forsiden');
  assert.equal(kald, 0);
});

test('andre apps på samme origin og andet end GET bliver ikke rørt', () => {
  const sw = lavSw({ caches: falskeCaches(), fetch: async () => ok('') });
  for (const req of [new SwRequest(ORIGIN + '/Lystaarnet/app.js'), new SwRequest('https://andet.test/Kogebog/app.js'), new SwRequest('app.js', { method: 'POST', body: 'x' })]) {
    const h = haendelse(req);
    sw.haendelser.fetch(h);
    assert.equal(h.svar, null, 'håndterede ' + req.method + ' ' + req.url);
  }
});

test('lydfilerne gemmes hele, når de spilles, og Safaris bidder (Range) skæres ud af dem', async () => {
  const fil = SCOPE + 'lyd/pandekager/1.mp3';
  const indhold = new Uint8Array([0x49, 0x44, 0x33, 1, 2, 3, 4, 5, 6, 7]); // 10 byte
  const hentet = [];
  let net = true;
  const caches = falskeCaches();
  const sw = lavSw({ caches, fetch: async (req, init = {}) => {
    hentet.push({ url: absolut(req), range: typeof req === 'string' ? null : req.headers.get('range'), cache: init.cache, signal: !!init.signal });
    if (!net) throw new TypeError('offline');
    return absolut(req) === fil ? new Response(indhold, { status: 200, headers: { 'Content-Type': 'audio/mpeg' } }) : new Response('', { status: 404 });
  } });
  const spil = async (range, sti = 'lyd/pandekager/1.mp3') => {
    const h = haendelse(new SwRequest(sti, range ? { headers: { Range: range } } : {}));
    sw.haendelser.fetch(h);
    assert.ok(h.svar, 'service workeren skal svare på ' + sti);
    const svar = await h.svar;
    await Promise.all(h.ventet);
    return { status: svar.status, range: svar.headers.get('content-range'), data: [...new Uint8Array(await svar.arrayBuffer())] };
  };

  // Første tryk: Safari beder om de første 2 byte. Nettet spørges om hele filen (uden HTTP-cachen), og den gemmes
  let s = await spil('bytes=0-1');
  assert.deepEqual([s.status, s.range, s.data], [206, 'bytes 0-1/10', [0x49, 0x44]]);
  assert.deepEqual(hentet, [{ url: fil, range: null, cache: 'no-cache', signal: true }], 'nettet skal spørges om hele filen, uden Range, uden HTTP-cachen og med en tidsgrænse');
  const gemt = await (await caches.open(sw.LYD_CACHE)).match(fil);
  assert.equal((await gemt.arrayBuffer()).byteLength, 10, 'hele filen skal ligge i lydens cache');
  assert.equal(await (await caches.open(sw.VERSION)).match(fil), undefined, 'lyden ligger ikke i appens cache (den slettes ved hver ny udgave)');

  // Resten kommer fra cachen, også uden net
  net = false;
  s = await spil('bytes=2-');
  assert.deepEqual([s.status, s.range, s.data], [206, 'bytes 2-9/10', [0x33, 1, 2, 3, 4, 5, 6, 7]]);
  s = await spil('bytes=-3');
  assert.deepEqual([s.status, s.range, s.data], [206, 'bytes 7-9/10', [5, 6, 7]]);
  s = await spil('bytes=-30');
  assert.deepEqual([s.status, s.range, s.data.length], [206, 'bytes 0-9/10', 10]);
  s = await spil('bytes=8-99');
  assert.deepEqual([s.status, s.range, s.data], [206, 'bytes 8-9/10', [6, 7]]);
  // RFC 9110, 14.1: enheden kendes uden forskel på store og små bogstaver
  s = await spil('Bytes=0-1');
  assert.deepEqual([s.status, s.range, s.data], [206, 'bytes 0-1/10', [0x49, 0x44]]);
  s = await spil(null);
  assert.deepEqual([s.status, s.data.length], [200, 10]);
  // Gyldig, men efter filens slutning: 416
  for (const r of ['bytes=10-', 'bytes=10-20', 'bytes=-0']) {
    s = await spil(r);
    assert.deepEqual([s.status, s.range], [416, 'bytes */10'], r);
  }
  // Kan ikke læses (anden enhed, flere intervaller, slut før start, ikke tal): hele filen som 200 (RFC 9110, 14.2)
  for (const r of ['items=0-1', 'bytes=0-1,4-5', 'bytes=5-2', 'bytes=abc', 'bytes=-', 'bytes 0-1', '']) {
    s = await spil(r || ' ');
    assert.deepEqual([s.status, s.range, s.data.length], [200, null, 10], JSON.stringify(r));
  }
  assert.equal(hentet.length, 1, 'kun det første tryk må gå til nettet');

  // En fil, der ikke findes (404), gemmes ikke
  net = true;
  s = await spil('bytes=0-1', 'lyd/pandekager/99.mp3');
  assert.equal(s.status, 404);
  assert.equal(await (await caches.open(sw.LYD_CACHE)).match(SCOPE + 'lyd/pandekager/99.mp3'), undefined);
});

// Wifi uden internet: nettet svarer aldrig. Efter HENT_MS afbrydes hentningen, så lydelementet får en fejl, og tale.js
// tager iPad-stemmen (før ventede den, til Safari selv gav op)
test('en lydfil, nettet ikke svarer på, afbrydes efter 4 sekunder', async () => {
  const ure = [];
  const ur = { setTimeout: (fn, ms) => { ure.push({ fn, ms, stoppet: false }); return ure.length; }, clearTimeout: (id) => { if (ure[id - 1]) ure[id - 1].stoppet = true; } };
  const sw = lavSw({ caches: falskeCaches(), ur, fetch: (req, init = {}) => new Promise((_, nej) => {
    init.signal.addEventListener('abort', () => nej(new DOMException('afbrudt', 'AbortError')));
  }) });
  const h = haendelse(new SwRequest('lyd/pandekager/1.mp3', { headers: { Range: 'bytes=0-1' } }));
  sw.haendelser.fetch(h);
  await new Promise((r) => setImmediate(r));
  assert.equal(ure.length, 1, 'der skal være et ur på hentningen');
  assert.equal(ure[0].ms, 4000);
  ure[0].fn();
  await assert.rejects(h.svar, /afbrudt/);
  assert.equal(ure[0].stoppet, true, 'uret skal stoppes bagefter');

  // Et svar i tide stopper uret, så resten af filen ikke skæres over
  const ure2 = [];
  const ur2 = { setTimeout: (fn, ms) => { ure2.push({ fn, ms, stoppet: false }); return ure2.length; }, clearTimeout: (id) => { if (ure2[id - 1]) ure2[id - 1].stoppet = true; } };
  const sw2 = lavSw({ caches: falskeCaches(), ur: ur2, fetch: async () => new Response(new Uint8Array([1, 2, 3]), { status: 200 }) });
  const h2 = haendelse(new SwRequest('lyd/pandekager/1.mp3'));
  sw2.haendelser.fetch(h2);
  assert.equal((await h2.svar).status, 200);
  assert.equal(ure2[0].stoppet, true, 'uret skal stoppes, når svaret er kommet');
});

// Svag 4G eller wifi uden internet: nettet tager imod, men svarer aldrig. Opskrifterne er netværk først, men efter
// HENT_MS kommer de fra cachen, og svarer nettet senere, gemmes det nye svar alligevel. Er intet gemt, ventes der på
// nettet (code review U3, 23-10: #/hent stod på «Henter indkøbslisten …», til Safari selv gav op)
test('en opskrift, nettet ikke svarer på, kommer fra cachen efter 4 sekunder', async () => {
  const lavUr = () => {
    const ure = [];
    return { ure, ur: { setTimeout: (fn, ms) => { ure.push({ fn, ms, stoppet: false }); return ure.length; }, clearTimeout: (id) => { if (ure[id - 1]) ure[id - 1].stoppet = true; } } };
  };
  const naeste = () => new Promise((r) => setImmediate(r));
  const { ure, ur } = lavUr();
  let svar = null;
  const caches = falskeCaches();
  const sw = lavSw({ caches, ur, fetch: () => new Promise((ok) => { svar = ok; }) });
  await (await caches.open(sw.VERSION)).put(SCOPE + 'opskrifter/pandekager.json', ok('gammel'));
  const h = haendelse(new SwRequest('opskrifter/pandekager.json'));
  sw.haendelser.fetch(h);
  await naeste();
  assert.equal(ure.length, 1, 'der skal være et ur på opskriften');
  assert.equal(ure[0].ms, 4000);
  ure[0].fn();
  assert.equal(await (await h.svar).text(), 'gammel', 'efter 4 s kommer opskriften fra cachen');
  // Nettet svarer til sidst: det nye svar gemmes til næste gang
  svar(ok('ny'));
  await Promise.all(h.ventet);
  assert.equal(await (await (await caches.open(sw.VERSION)).match(SCOPE + 'opskrifter/pandekager.json')).text(), 'ny');

  // Intet gemt: der ventes på nettet, også efter de 4 s
  const u2 = lavUr();
  let svar2 = null;
  const sw2 = lavSw({ caches: falskeCaches(), ur: u2.ur, fetch: () => new Promise((ok) => { svar2 = ok; }) });
  const h2 = haendelse(new SwRequest('opskrifter/pandekager.json'));
  sw2.haendelser.fetch(h2);
  let afgjort = false;
  h2.svar.then(() => { afgjort = true; }, () => { afgjort = true; });
  await naeste();
  u2.ure[0].fn();
  await naeste();
  await naeste();
  assert.equal(afgjort, false, 'uden noget i cachen ventes der på nettet');
  svar2(ok('fra nettet'));
  assert.equal(await (await h2.svar).text(), 'fra nettet');

  // Et svar i tide stopper uret
  const u3 = lavUr();
  const sw3 = lavSw({ caches: falskeCaches(), ur: u3.ur, fetch: async () => ok('hurtig') });
  const h3 = haendelse(new SwRequest('opskrifter/pandekager.json'));
  sw3.haendelser.fetch(h3);
  assert.equal(await (await h3.svar).text(), 'hurtig');
  assert.equal(u3.ure[0].stoppet, true, 'uret skal stoppes, når svaret er kommet');
});

// Nettet svarer aldrig: index.json venter HENT_MS og kommer så fra cachen. Det huskes i 30 s, så retterne, der hentes
// lige bagefter, kommer fra cachen med det samme, og hele hentningen venter ca. 4 s og ikke 8 (code review F2, 23-10).
// Nettet spørges stadig, og et svar, der kommer senere, gemmes. Efter de 30 s er det netværk først igen
test('når nettet ikke svarede, kommer de næste opskrifter fra cachen med det samme i 30 sekunder', async () => {
  const ure = [];
  const ur = { setTimeout: (fn, ms) => { ure.push({ fn, ms, stoppet: false }); return ure.length; }, clearTimeout: (id) => { if (ure[id - 1]) ure[id - 1].stoppet = true; } };
  const naeste = () => new Promise((r) => setImmediate(r));
  let tid = 1e12;
  let hurtig = false;
  const svar = [];
  const caches = falskeCaches();
  const sw = lavSw({ caches, ur, naa: () => tid,
    fetch: (req) => (hurtig ? Promise.resolve(ok('ny ' + absolut(req).split('/').pop())) : new Promise((ja) => { svar.push(ja); })) });
  const cache = await caches.open(sw.VERSION);
  await cache.put(SCOPE + 'opskrifter/index.json', ok('gammel index'));
  await cache.put(SCOPE + 'opskrifter/pandekager.json', ok('gammel pandekager'));
  const hent = async (fil) => {
    const h = haendelse(new SwRequest('opskrifter/' + fil));
    sw.haendelser.fetch(h);
    h.afgjort = false;
    h.svar.then(() => { h.afgjort = true; }, () => { h.afgjort = true; });
    await naeste();
    await naeste();
    return h;
  };

  // index.json: efter 4 s fra cachen
  const h1 = await hent('index.json');
  assert.equal(h1.afgjort, false, 'index.json venter på nettet til uret');
  ure[0].fn();
  assert.equal(await (await h1.svar).text(), 'gammel index');

  // Retten et sekund senere: fra cachen uden at vente på et nyt ur, men nettet spørges stadig
  tid += 1000;
  const h2 = await hent('pandekager.json');
  assert.equal(h2.afgjort, true, 'retten skal komme fra cachen uden at vente 4 s igen');
  assert.equal(await (await h2.svar).text(), 'gammel pandekager');
  assert.equal(svar.length, 2, 'nettet skal stadig spørges om retten');
  svar[1](ok('ny pandekager'));
  await Promise.all(h2.ventet);
  assert.equal(await (await cache.match(SCOPE + 'opskrifter/pandekager.json')).text(), 'ny pandekager', 'et sent svar gemmes');

  // En ret, der ikke er gemt: der ventes på nettet, også inden for de 30 s
  const h3 = await hent('tunfrikadeller.json');
  assert.equal(h3.afgjort, false, 'uden noget i cachen ventes der på nettet');
  svar[2](ok('tun fra nettet'));
  assert.equal(await (await h3.svar).text(), 'tun fra nettet');

  // Efter 30 s er det netværk først igen
  tid += 30000;
  hurtig = true;
  const h4 = await hent('pandekager.json');
  assert.equal(await (await h4.svar).text(), 'ny pandekager.json', 'efter 30 s skal opskriften komme fra nettet');
});
