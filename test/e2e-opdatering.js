// e2e-opdatering.js — en ny udgave når frem til en app, der allerede er åben (v13, 19-11-2026). Køres af test-e2e.js
// med E2E_DELE=opdatering, som giver sine hjælpere med (H).
// Baggrund: Jimmys iPhone viste v9 19-11, selvom v12 var live. sw.js installerede den nye udgave og tog over, men den
// åbne side kørte videre med den gamle kode, og en app på hjemmeskærmen har ingen genindlæs-knap. Nu spørger app.js
// efter en ny sw.js, når appen kommer frem igen (visibilitychange), og genindlæser selv, når den nye udgave har taget
// over (controllerchange), men kun på børnenes forside.
// Testen har sin egen server (Node), der kan skifte sw.js og js/version.js til en ny udgave uden at røre filerne på
// disken, og en rigtig WebKit-profil under %TEMP%\swm\ (højst 62 tegn, se udenNet i e2e-ugeplan.js): de andre dele
// blokerer service workeren. Serveren svarer som GitHub Pages: «Cache-Control: max-age=600» (så testen også ser, at den
// nye sw.js ikke bliver hængende i browserens cache) og udgivelsens tid som Last-Modified og ETag for alle filer.
//   1. Første besøg: siden bliver styret og genindlæses ikke.
//   2. På forsiden: ny udgave på serveren, og appen kommer frem igen. Siden genindlæser selv og viser den nye udgave.
//      Installationen henter kun de ændrede filer og sw-indhold.json (200) og genbruger resten fra den forrige cache
//      (code review M2).
//   3. En fil mangler i den nye udgave (404): installationen fejler. Siden genindlæses ikke, den gamle udgave virker, og
//      forsidens fod siger det til den voksne. Når serveren er rettet, kommer den nye udgave, næste gang appen kommer frem
//      (code review M1). Fejlteksten forsvinder på den gamle side, så snart den nye udgave er installeret, før
//      genindlæsningen.
//   4. Midt i en ret: ny udgave. Skærmen står stille (adresse og overskrift, ingen genindlæsning), til man går til
//      forsiden. Så genindlæses den og viser den nye udgave.
//   5. En timer kører, og forsiden vises: ingen genindlæsning, for lyden og skærmlåsen kræver et nyt tryk efter en
//      genindlæsning på iPad. Først når timeren er stoppet, og forsiden vises igen.
// Anden del (udgaver, E2E_DELE=udgaver): de rigtige v19 og v20 fra git, denne udgave og opdigtede næste efter hinanden.
// Siderne tælles i sessionStorage (taelIndlaesning), som overlever en genindlæsning i samme fane. Dér gemmes også
// forsidens fod, lige før en side forsvinder (pagehide).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { execFileSync } from 'node:child_process';
import { hentPlaywright } from '../vaerktoej/lav-ikoner.js';
import { ledigPort, nyFane, swFiler } from './e2e-ugeplan.js';
import { UDGAVE } from '../js/version.js';
import { INDHOLD_FIL, manifestAf, manifestTekst, filHash, fraSw } from '../vaerktoej/sw-indhold.js';

const NY_MS = 30000;        // så længe må det tage, fra appen kommer frem, til den nye udgave står på skærmen
const STILLE_MS = 2000;     // så længe ventes der efter overtagelsen, før det tjekkes, at intet er genindlæst
// En ny udgave ændrer js/version.js og sw-indhold.json (og sw.js, der ikke tælles med). Resten er uændret og må ikke
// hentes hele igen, selvom Pages giver dem en ny ETag: præcis de to filer som 200 efter en udgivelse (code review L3, v13b)
const HELE_200 = ['/js/version.js', '/sw-indhold.json'];
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

const TYPER = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.mp3': 'audio/mpeg',
};

// sw.js, js/version.js og sw-indhold.json, som de ville se ud i udgaven «navn»: et andet INDHOLD (så cachen får et nyt
// navn), UDGAVE = navn (forsidens fod viser den), og den nye hash for js/version.js, regnet af samme værktøj som
// sw-indhold.json på disken. mangler: filen, serveren giver 404 på, er ændret i den nye udgave (en ny hash), så
// installationen henter den og ikke genbruger den fra den forrige cache
function nyUdgave(rod, navn, mangler = null) {
  const sw = fs.readFileSync(path.join(rod, 'sw.js'), 'utf8');
  const version = fs.readFileSync(path.join(rod, 'js/version.js'), 'utf8');
  const nySw = sw.replace(/const INDHOLD = '[^']*'/, "const INDHOLD = '" + navn + "'");
  const nyVersion = version.replace(/export const UDGAVE = '[^']*'/, "export const UDGAVE = '" + navn + "'");
  if (nySw === sw || nyVersion === version) throw new Error('INDHOLD eller UDGAVE blev ikke fundet i sw.js eller js/version.js');
  const manifest = manifestAf(rod, swFiler(rod).filer, navn, new Map([['js/version.js', nyVersion]]));
  if (mangler) manifest.filer[mangler.slice(1)] = '0000000000000000';
  return new Map([['/sw.js', nySw], ['/js/version.js', nyVersion], ['/' + INDHOLD_FIL, manifestTekst(manifest)]]);
}

// Svar 304? RFC 9110, 13.1.2 og 13.2.2: er If-None-Match sendt, gælder kun den (en af dens ETags er den aktuelle, eller
// «*»), og If-Modified-Since tæller ikke. Ellers 304, når If-Modified-Since er udgivelsestiden eller senere
function uaendret(hoved, etag, udgivetMs) {
  const inm = hoved['if-none-match'];
  if (inm !== undefined) return inm.trim() === '*' || inm.split(',').some((e) => e.trim().replace(/^W\//, '') === etag);
  const siden = Date.parse(hoved['if-modified-since'] || '');
  return !Number.isNaN(siden) && siden >= udgivetMs;
}

// Serverer mappen rod som GitHub Pages (målt med curl 19-11-2026, se faldgruben i CLAUDE.md): ALLE filer får udgivelsens
// tid som Last-Modified og ETag "<udgivelsestid i sekunder, hex>-<størrelse i byte, hex>", og Cache-Control:
// max-age=600. En uændret fil får altså en ny ETag ved hver udgivelse, og 304 kommer kun inden for samme udgivelse.
// Den gamle server brugte filens egen ændringstid, så uændrede filer kom som 304 på tværs af udgivelser: et falsk grønt
// resultat for installationens 200-tal. skift(navn) er en ny udgivelse: en ny udgivelsestid for alle filer og en ny
// sw.js, js/version.js og sw-indhold.json (filerne på disken røres ikke). skift(navn, { mangler: sti }) giver 404 på én
// fil i den nye udgave. Node holder forbindelserne åbne (HTTP/1.1), så porte ikke løber tør.
// Efter et skift huskes det første svar på hver sti og tidspunktet (se taelling)
async function udgaveServer(rod, port) {
  let nyt = new Map();
  let mangler = null;
  let foersteSvar = new Map();
  let udgivet = Math.floor(Date.now() / 1000); // udgivelsestiden i hele sekunder (HTTP-datoer har hele sekunder)
  const server = http.createServer((req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405).end(); return; }
    let sti;
    try {
      sti = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
    } catch (e) {
      res.writeHead(400).end();
      return;
    }
    if (sti.endsWith('/')) sti += 'index.html';
    const send = (status, hoved = {}, data) => {
      if (!foersteSvar.has(sti)) foersteSvar.set(sti, { status, tid: Date.now(), navigering: req.headers['sec-fetch-mode'] === 'navigate' });
      res.writeHead(status, hoved).end(data);
    };
    const fil = path.resolve(rod, '.' + sti);
    if (!fil.startsWith(rod + path.sep)) { send(403); return; }
    if (sti === mangler) { send(404); return; }
    const svar = (data) => {
      const pages = { 'Cache-Control': 'max-age=600', 'Last-Modified': new Date(udgivet * 1000).toUTCString(),
        ETag: '"' + udgivet.toString(16) + '-' + data.length.toString(16) + '"' };
      if (uaendret(req.headers, pages.ETag, udgivet * 1000)) send(304, pages);
      else send(200, { 'Content-Type': TYPER[path.extname(fil).toLowerCase()] || 'application/octet-stream', ...pages }, data);
    };
    if (nyt.has(sti)) { svar(Buffer.from(nyt.get(sti), 'utf8')); return; }
    fs.readFile(fil, (fejl, data) => {
      if (fejl) send(404); // også en mappe (EISDIR)
      else svar(data);
    });
  });
  await new Promise((ok, fejl) => { server.once('error', fejl); server.listen(port, '127.0.0.1', ok); });
  return {
    // En ny udgivelse har altid en senere udgivelsestid, også når to skift kommer i samme sekund
    skift: (navn, valg = {}) => {
      mangler = valg.mangler ?? null;
      nyt = nyUdgave(rod, navn, mangler);
      foersteSvar = new Map();
      udgivet = Math.max(udgivet + 1, Math.floor(Date.now() / 1000));
    },
    // Det første svar på hver af filerne siden skift, før tidspunktet foer (Date.now()): installationens hentning. Efter
    // genindlæsningen henter siden selv opskrifterne (netværk først), og dem kan serveren ikke skelne fra installationens.
    // Selve genindlæsningen (en navigering, Sec-Fetch-Mode: navigate) kommer før foer: den står i side.
    // Svar: { 200: [...], 304: [...], andet: [...], intet: [...], side: [...] }, hvor intet er filer, installationen ikke hentede
    taelling: (filer, foer = Infinity) => {
      const ud = { 200: [], 304: [], andet: [], intet: [], side: [] };
      for (const f of new Set(filer.map((x) => '/' + (x === './' ? 'index.html' : x)))) {
        const s = foersteSvar.get(f);
        if (s === undefined || s.tid >= foer) ud.intet.push(f);
        else if (s.navigering) ud.side.push(f + ' ' + s.status);
        else (s.status === 200 || s.status === 304 ? ud[s.status] : ud.andet).push(f);
      }
      return ud;
    },
    stop: () => new Promise((ok) => { server.closeAllConnections(); server.close(() => ok()); }),
  };
}

// Init-script: tæller fanens indlæsninger af appen og husker tidspunktet for den sidste. sessionStorage overlever en
// genindlæsning, men ikke en ny fane. Ved pagehide (fx genindlæsningen) gemmes forsidens fod, som siden viste den til sidst
function taelIndlaesning() {
  if (location.protocol !== 'http:') return; // about:blank har intet lager
  const n = Number(sessionStorage.getItem('e2e-indlaest') || 0) + 1;
  sessionStorage.setItem('e2e-indlaest', String(n));
  sessionStorage.setItem('e2e-indlaest-tid', String(Date.now()));
  addEventListener('pagehide', () => {
    sessionStorage.setItem('e2e-fod-ved-pagehide', document.querySelector('.forside-version')?.textContent ?? '');
  });
}
const indlaest = (side) => side.evaluate(() => Number(sessionStorage.getItem('e2e-indlaest') || 0));
const sidstIndlaest = (side) => side.evaluate(() => Number(sessionStorage.getItem('e2e-indlaest-tid') || 0));
const fod = (side) => side.evaluate(() => document.querySelector('.forside-version')?.textContent ?? null);
const overskrift = (side) => side.evaluate(() => document.querySelector('#app h1')?.textContent ?? null);
const kogCacher = (side) => side.evaluate(async () => (await caches.keys()).filter((k) => k.startsWith('kog-') && !k.startsWith('kog-lyd-')));
// Appen kommer frem igen (iOS sender visibilitychange, når appen hentes frem fra baggrunden)
const fremIgen = (side) => side.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));

// Venter, til fn er sand i siden. En genindlæsning midt i et kald ødelægger sidens kontekst: så prøves igen i den nye.
// Svar: { ok, fejl } med den sidste fejl, hvis tiden løb ud
async function indtil(side, fn, arg, ms) {
  const slut = Date.now() + ms;
  let sidste = null;
  for (;;) {
    try {
      if (await side.evaluate(fn, arg)) return { ok: true, fejl: null };
      sidste = null;
    } catch (e) {
      sidste = e.message.split('\n')[0];
    }
    if (Date.now() >= slut) return { ok: false, fejl: sidste };
    await pause(100);
  }
}

// Den nye udgave er installeret og har taget over: dens cache er den eneste «kog-», og testens egen lytter (sat før
// skiftet) har set controllerchange. Er siden genindlæst, er lytteren væk; det tjekker kalderen med indlaest
async function overtaget(side, navn) {
  return indtil(side, (n) => (window.__e2eSkift === undefined ? true : window.__e2eSkift > 0 && caches.keys().then((k) =>
    k.includes('kog-' + n) && k.filter((x) => x.startsWith('kog-') && !x.startsWith('kog-lyd-')).length === 1)), navn, NY_MS);
}
const lytEfterSkift = (side) => side.evaluate(() => {
  window.__e2eSkift = 0;
  navigator.serviceWorker.addEventListener('controllerchange', () => { window.__e2eSkift++; });
});

export async function opdatering(H) {
  const { ROD, SKAERME, tjek, maal } = H;
  const ipad = SKAERME[0];
  console.log('[ipad] opdatering: en ny udgave når frem til en åben app (egen server, rigtig profil)');
  const mappe = path.join(os.tmpdir(), 'swm', 'o' + Date.now().toString(36));
  const profil = path.join(mappe, 'p');
  if (profil.length > 62) {
    tjek(false, 'opdatering: profilstien er for lang til WebKits cache (' + profil.length + ' tegn, højst 62): ' + profil);
    return;
  }
  const port = await ledigPort();
  const base = 'http://127.0.0.1:' + port;
  const server = await udgaveServer(ROD, port);
  const ctx = await hentPlaywright().webkit.launchPersistentContext(profil, { viewport: ipad.viewport, hasTouch: true, deviceScaleFactor: 1, locale: 'da-DK' });
  try {
    await ctx.addInitScript(H.forfalskninger, H.LYD_TEKSTER);
    await ctx.addInitScript(taelIndlaesning);
    // Profilens egen første fane lukkes, når testens fane er åben (så profilen aldrig står uden en fane)
    const foerste = ctx.pages();
    const side = await nyFane(ctx, ipad);
    for (const s of foerste) await s.close();
    if (!await foersteBesoeg(H, side, base)) return;
    await paaForsiden(H, side, server);
    await fejletInstallation(H, side, server);
    await midtIRet(H, side, server);
    await underTimer(H, side, server);
    tjek(side.fejl.length === 0, 'opdatering: ' + side.fejl.join(' | '));
    await side.close();
  } finally {
    await ctx.close();
    await server.stop();
    try {
      fs.rmSync(mappe, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch (e) {
      maal.push('opdatering: profilen ' + mappe + ' kunne ikke slettes (' + e.code + ')');
    }
  }
}

// 1. Første besøg: service workeren installeres og tager siden (clients.claim), men siden har allerede den nyeste kode
async function foersteBesoeg(H, side, base) {
  const { ROD, tjek } = H;
  const { filer, indhold } = swFiler(ROD);
  await side.goto(base + '/index.html#/');
  await side.waitForSelector('.gruppe-knap', { timeout: 15000 });
  const sw = await side.evaluate(async (antal) => {
    if (!('serviceWorker' in navigator) || !window.caches) return { mangler: true };
    await Promise.race([navigator.serviceWorker.ready, new Promise((r) => setTimeout(r, 10000))]);
    let ud = {};
    for (let i = 0; i < 80; i++) {
      const navne = (await caches.keys()).filter((k) => k.startsWith('kog-') && !k.startsWith('kog-lyd-'));
      const gemt = navne.length === 1 ? (await (await caches.open(navne[0])).keys()).length : 0;
      ud = { navne, gemt, styret: Boolean(navigator.serviceWorker.controller) };
      if (ud.styret && gemt >= antal) break;
      await new Promise((r) => setTimeout(r, 250));
    }
    return ud;
  }, filer.length + 1); // FILER og sw-indhold.json
  if (sw.mangler) {
    tjek(false, 'opdatering: WebKit har ingen service worker eller Cache API i en rigtig profil');
    return false;
  }
  tjek(sw.styret, 'opdatering, første besøg: siden skal blive styret af service workeren');
  tjek(sw.navne.join() === 'kog-' + indhold && sw.gemt === filer.length + 1,
    'opdatering, første besøg: cachen «kog-' + indhold + '» skal have alle ' + filer.length + ' FILER og ' + INDHOLD_FIL + ' (fik ' + sw.gemt + ' i ' +
    sw.navne.join(', ') + ')');
  await pause(STILLE_MS); // en genindlæsning efter clients.claim ville være sket nu
  const n = await indlaest(side);
  tjek(n === 1, 'opdatering, første besøg: siden må ikke genindlæses, når service workeren tager den første gang (indlæst ' + n + ' gange)');
  tjek(await fod(side) === 'Version ' + UDGAVE, 'opdatering, første besøg: forsiden viser «Version ' + UDGAVE + '» (' + await fod(side) + ')');
  return sw.styret;
}

// 2. På børnenes forside: appen kommer frem, spørger efter en ny sw.js, og når den har taget over, genindlæses siden én gang
async function paaForsiden(H, side, server) {
  const { tjek, maal, foto } = H;
  server.skift('e2e-ny');
  const foer = await indlaest(side);
  const t0 = Date.now();
  await fremIgen(side);
  const r = await indtil(side, () => document.querySelector('.forside-version')?.textContent === 'Version e2e-ny', null, NY_MS);
  const sek = ((Date.now() - t0) / 1000).toFixed(1);
  tjek(r.ok, 'opdatering, forsiden: den nye udgave skal stå i forsidens fod inden for ' + NY_MS / 1000 + ' s, efter at appen kom frem (står: ' +
    await fod(side) + (r.fejl ? '; ' + r.fejl : '') + ')');
  maal.push('opdatering, forsiden: ' + (r.ok ? '«Version e2e-ny» stod på skærmen ' + sek + ' s efter visibilitychange' : 'den nye udgave kom ikke inden for ' + NY_MS / 1000 + ' s'));
  console.log('  MÅL ' + maal.at(-1));
  if (!r.ok) return;
  // Code review M2: Pages giver alle filer en ny ETag ved hver udgivelse, så «no-cache» alene hentede hele appen igen
  // (718 × 200, 18,9 MB på 4G i butikken). Den anden installation henter kun de ændrede filer og sw-indhold.json og
  // genbruger resten fra den forrige cache. Kun svarene før genindlæsningen er installationens (se taelling)
  const t = server.taelling([...swFiler(H.ROD).filer, INDHOLD_FIL], await sidstIndlaest(side));
  const liste = (l) => l.slice(0, 8).join(', ') + (l.length > 8 ? ' …' : '');
  maal.push('opdatering, anden installation: ' + t[200].length + ' × 200 (' + liste(t[200]) + '), ' + t[304].length + ' × 304' +
    (t.andet.length ? ', ' + t.andet.length + ' med en anden status' : '') + ' og ' + t.intet.length + ' genbrugt fra den forrige cache (ikke hentet)' +
    (t.side.length ? '; genindlæsningen hentede selv ' + t.side.join(', ') : ''));
  console.log('  MÅL ' + maal.at(-1));
  tjek([...t[200]].sort().join() === HELE_200.join() && t.andet.length === 0,
    'opdatering, anden installation: kun ' + HELE_200.join(' og ') + ' må komme hele (200) efter en udgivelse (' + t[200].length + ' som 200: ' +
    liste(t[200]) + '; ' + t[304].length + ' som 304, andet: ' + liste(t.andet) + ')');
  await pause(STILLE_MS); // ingen løkke: siden må ikke genindlæses igen
  const n = await indlaest(side);
  tjek(n === foer + 1, 'opdatering, forsiden: præcis én genindlæsning (' + (n - foer) + ')');
  tjek(await side.evaluate(() => location.hash) === '#/', 'opdatering, forsiden: adressen er stadig forsiden');
  tjek((await kogCacher(side)).join() === 'kog-e2e-ny', 'opdatering, forsiden: kun den nye udgaves cache er tilbage (' + (await kogCacher(side)).join(', ') + ')');
  await foto(side, 'opdatering-forsiden-ny-udgave');
}

// 3. En fil i den nye udgave giver 404 (fx afbrudt net eller en fil, der mangler på Pages). Installationen fejler, men
// reg.update() er løst, så snart sw.js er hentet: kun versionslinjen kan vise det (code review M1)
const MANGLER = '/grafik/verbum-plukke.svg';
const FEJL_I_FODEN = /^Version e2e-nyNy udgave kunne ikke hentes kl\.\u00a0\d\d:\d\d$/;
async function fejletInstallation(H, side, server) {
  const { tjek, tryk, maal, foto } = H;
  const foer = await indlaest(side);
  const fejlFoer = side.fejl.length;
  const fejlIFoden = (m) => new RegExp(m).test(document.querySelector('.forside-version')?.textContent ?? '');
  server.skift('e2e-hul', { mangler: MANGLER });
  const t0 = Date.now();
  await fremIgen(side);
  const r = await indtil(side, fejlIFoden, FEJL_I_FODEN.source, NY_MS);
  const sek = ((Date.now() - t0) / 1000).toFixed(1);
  tjek(r.ok, 'opdatering, fejlet installation: forsidens fod skal sige, at den nye udgave ikke kunne hentes (står: ' + await fod(side) +
    (r.fejl ? '; ' + r.fejl : '') + ')');
  // Fejlteksten har sin egen linje under versionsnummeret (.udgave-fejl er display: block; UI-review LAV, v13b), og
  // textContent ovenfor er de to linjer uden noget imellem
  const linjer = await side.evaluate(() => {
    const p = document.querySelector('.forside-version');
    const fejl = p?.querySelector('.udgave-fejl');
    if (!p || !fejl || !p.firstChild || p.firstChild.nodeType !== Node.TEXT_NODE) return null;
    const r = document.createRange();
    r.selectNodeContents(p.firstChild);
    return { versionBund: Math.round(r.getBoundingClientRect().bottom), fejlTop: Math.round(fejl.getBoundingClientRect().top), hoejde: Math.round(fejl.getBoundingClientRect().height) };
  });
  tjek(linjer && linjer.hoejde > 0 && linjer.fejlTop >= linjer.versionBund - 1,
    'opdatering, fejlet installation: fejlteksten skal stå på sin egen linje under versionsnummeret (' + JSON.stringify(linjer) + ')');
  await pause(STILLE_MS);
  tjek(await indlaest(side) === foer, 'opdatering, fejlet installation: siden må ikke genindlæses (' + (await indlaest(side) - foer) + ' gange)');
  // kog-delvis: de filer, der blev hentet, venter på næste forsøg (v20.1)
  tjek((await kogCacher(side)).filter((n) => n !== 'kog-delvis').join() === 'kog-e2e-ny', 'opdatering, fejlet installation: kun den gamle udgaves cache (' + (await kogCacher(side)).join(', ') + ')');
  await foto(side, 'opdatering-fejlet-installation');
  // Den gamle udgave virker: en gruppe og tilbage til forsiden, hvor fejlen stadig står
  await tryk(side, '.gruppe-knap[data-gruppe="fisk"]');
  const gruppe = await indtil(side, () => location.hash === '#/gruppe/fisk' && document.querySelectorAll('.kort[data-ret]').length > 0, null, 10000);
  tjek(gruppe.ok, 'opdatering, fejlet installation: den gamle udgave viser gruppen Fisk (' + (gruppe.fejl || await side.evaluate(() => location.hash)) + ')');
  await side.evaluate(() => { location.hash = '#/'; });
  const tilbage = await indtil(side, (m) => location.hash === '#/' && new RegExp(m).test(document.querySelector('.forside-version')?.textContent ?? ''),
    FEJL_I_FODEN.source, 10000);
  tjek(tilbage.ok && await indlaest(side) === foer, 'opdatering, fejlet installation: tilbage på forsiden står fejlen der stadig, uden genindlæsning (' +
    await fod(side) + ')');
  // 404 på den manglende fil er ventet. Ser siden installationens svar, tælles de her og ikke som fejl
  const nye = side.fejl.splice(fejlFoer);
  const ventede = nye.filter((f) => f.startsWith('HTTP 404: ') && f.endsWith(MANGLER));
  side.fejl.push(...nye.filter((f) => !ventede.includes(f)));
  maal.push('opdatering, fejlet installation: ' + (r.ok ? 'fejlen stod i foden ' + sek + ' s efter visibilitychange' : 'fejlen kom ikke i foden') +
    ', og siden så ' + ventede.length + ' svar 404 på ' + MANGLER);
  console.log('  MÅL ' + maal.at(-1));
  // Serveren er rettet: næste gang appen kommer frem, installeres den nye udgave, og forsiden genindlæses én gang
  await side.evaluate(() => sessionStorage.removeItem('e2e-fod-ved-pagehide'));
  server.skift('e2e-hul');
  await fremIgen(side);
  const ny = await indtil(side, () => document.querySelector('.forside-version')?.textContent === 'Version e2e-hul', null, NY_MS);
  tjek(ny.ok, 'opdatering, fejlet installation: efter rettelsen skal den nye udgave stå i foden (står: ' + await fod(side) +
    (ny.fejl ? '; ' + ny.fejl : '') + ')');
  // Efter genindlæsningen er foden altid uden fejltekst (en ny side). Fejlteksten skal forsvinde på den gamle side, så
  // snart den nye udgave er installeret (foelgInstallation): foden, som den gamle side viste den lige før genindlæsningen
  const sidsteFod = await side.evaluate(() => sessionStorage.getItem('e2e-fod-ved-pagehide'));
  tjek(sidsteFod === 'Version e2e-ny', 'opdatering, fejlet installation: fejlteksten skal forsvinde uden genindlæsning, når den nye udgave er ' +
    'installeret (den gamle sides fod lige før genindlæsningen: ' + JSON.stringify(sidsteFod) + ')');
  await pause(STILLE_MS);
  tjek(await indlaest(side) === foer + 1, 'opdatering, fejlet installation: præcis én genindlæsning efter rettelsen (' + (await indlaest(side) - foer) + ')');
  tjek((await kogCacher(side)).join() === 'kog-e2e-hul', 'opdatering, fejlet installation: kun den nye udgaves cache efter rettelsen (' +
    (await kogCacher(side)).join(', ') + ')');
}

// 4. Midt i en ret: skærmen må ikke skifte under barnet. Den nye udgave vises, næste gang børnenes forside vises
async function midtIRet(H, side, server) {
  const { tjek, tryk } = H;
  await side.evaluate(() => { location.hash = '#/ret/pandekager/trin/2'; });
  await indtil(side, () => location.hash === '#/ret/pandekager/trin/2' && document.querySelector('#trin-tekst'), null, 10000);
  const foer = { hash: await side.evaluate(() => location.hash), h1: await overskrift(side), n: await indlaest(side) };
  await lytEfterSkift(side);
  server.skift('e2e-ny-2');
  await fremIgen(side);
  const r = await overtaget(side, 'e2e-ny-2');
  const skift = await side.evaluate(() => window.__e2eSkift ?? null);
  tjek(r.ok && skift === 1, 'opdatering, midt i en ret: den nye udgave skal installeres og tage over, mens trinnet vises (controllerchange: ' +
    skift + (r.fejl ? '; ' + r.fejl : '') + ')');
  await pause(STILLE_MS);
  const nu = { hash: await side.evaluate(() => location.hash), h1: await overskrift(side), n: await indlaest(side) };
  tjek(nu.n === foer.n && await side.evaluate(() => window.__e2eSkift !== undefined), 'opdatering, midt i en ret: siden må ikke genindlæses (' + (nu.n - foer.n) + ' gange)');
  tjek(nu.hash === foer.hash && nu.h1 === foer.h1, 'opdatering, midt i en ret: adressen og overskriften står stille (' + JSON.stringify(foer) + ' → ' + JSON.stringify(nu) + ')');
  // Huset i topbaren: børnenes forside, og nu genindlæses den
  await tryk(side, 'button[aria-label="Til forsiden"]');
  const ny = await indtil(side, () => document.querySelector('.forside-version')?.textContent === 'Version e2e-ny-2', null, 10000);
  tjek(ny.ok, 'opdatering, midt i en ret: tilbage på forsiden skal den nye udgave vises (står: ' + await fod(side) + (ny.fejl ? '; ' + ny.fejl : '') + ')');
  await pause(STILLE_MS);
  const n = await indlaest(side);
  tjek(n === foer.n + 1, 'opdatering, midt i en ret: præcis én genindlæsning, da forsiden blev vist (' + (n - foer.n) + ')');
  tjek(await side.evaluate(() => location.hash) === '#/', 'opdatering, midt i en ret: adressen er forsiden efter genindlæsningen');
}

// 5. En timer kører (kødsovs trin 8, 20 min), og barnet går til forsiden: ingen genindlæsning, før timeren er stoppet
async function underTimer(H, side, server) {
  const { tjek, tryk } = H;
  await side.evaluate(() => { location.hash = '#/ret/koedsovs/trin/8'; });
  await indtil(side, () => location.hash === '#/ret/koedsovs/trin/8' && document.querySelector('.timer-start'), null, 10000);
  await tryk(side, '.timer-start');
  await tryk(side, 'button[aria-label="Til forsiden"]');
  await indtil(side, () => location.hash === '#/' && document.querySelector('.pille:not([hidden])'), null, 10000);
  const foer = await indlaest(side);
  await lytEfterSkift(side);
  server.skift('e2e-ny-3');
  await fremIgen(side);
  const r = await overtaget(side, 'e2e-ny-3');
  const skift = await side.evaluate(() => window.__e2eSkift ?? null);
  tjek(r.ok && skift === 1, 'opdatering, timer: den nye udgave skal tage over, mens timeren kører (controllerchange: ' + skift + (r.fejl ? '; ' + r.fejl : '') + ')');
  await pause(STILLE_MS);
  tjek(await indlaest(side) === foer && await fod(side) === 'Version e2e-ny-2',
    'opdatering, timer: forsiden må ikke genindlæses, mens timeren kører (indlæst ' + (await indlaest(side) - foer) + ' gange, fod: ' + await fod(side) + ')');
  tjek(await side.locator('.pille:not([hidden])').count() === 1, 'opdatering, timer: pillen står stadig på forsiden');
  // Pillen fører til trinnet. Stop timeren, og gå til forsiden: nu genindlæses den
  await tryk(side, '.pille');
  await indtil(side, () => location.hash === '#/ret/koedsovs/trin/8' && document.querySelector('button[aria-label="Stop timeren"]'), null, 10000);
  await tryk(side, 'button[aria-label="Stop timeren"]');
  await tryk(side, 'button[aria-label="Til forsiden"]');
  const ny = await indtil(side, () => document.querySelector('.forside-version')?.textContent === 'Version e2e-ny-3', null, 10000);
  tjek(ny.ok, 'opdatering, timer: efter «Stop» og tilbage på forsiden skal den nye udgave vises (står: ' + await fod(side) + (ny.fejl ? '; ' + ny.fejl : '') + ')');
  await pause(STILLE_MS);
  const n = await indlaest(side);
  tjek(n === foer + 1, 'opdatering, timer: præcis én genindlæsning (' + (n - foer) + ')');
  const gemt = await side.evaluate(() => JSON.parse(localStorage.getItem('kog-v1') || 'null'));
  tjek(gemt && gemt.timer === null, 'opdatering, timer: den stoppede timer kommer ikke igen efter genindlæsningen (' + JSON.stringify(gemt) + ')');
}

// ---------- Rigtige udgaver efter hinanden (v20.1, 26-12-2026) ----------
// Ejerens iPad fik ikke en ny udgave. Her står den rigtige v19 og v20 fra git på serveren, så opdateringen TIL denne udgave sker
// med den gamle app-kode, som den gør på iPad'en: en fejl her kan låse den fast. Serveren kan svare som en CDN-kant, der
// stadig har den gamle fil (Pages: max-age=600), hænge og være langsom. E2E_DELE=udgaver.
//   Uden knap (én profil): v19 → v20 med en gammel fil på kanten (fejlen genskabt: alt hentes igen, og intet sker af sig selv)
//   → denne udgave (den gamle kode i v20) → en opdigtet næste, hvor kanten er gammel, og appen selv prøver igen efter 2 min.
//   → endnu en, hvor en fil standser midtvejs
//   Med knap (en ny profil): v19 → denne udgave, hvor browseren lukkes midt i hentningen → knappen uden noget nyt, med en
//   ny udgave, med en kørende timer, med to faner, uden net og i voksendelens «Mere».
// Ugeplanen, familien, favoritterne, indkøbslisten og den gemte lyd er de samme efter hvert skift. Er lydfilerne ændret i
// udgaven, begynder lydens cache forfra (efterLydskift)
const V19 = 'cd4cf12';
const V20 = '7224fcc';
const TEKSTFIL = /\.(html|js|css|json|svg|webmanifest)$/;

// En udgave er { nr, filer: Map(sti → Buffer) } med alt, der er i FILER, og sw.js og sw-indhold.json. Med LF, som på Pages
function udgaveFraGit(rod, ref) {
  const git = (arg, input) => execFileSync('git', ['-C', rod, ...arg], { input, maxBuffer: 1 << 28, stdio: ['pipe', 'pipe', 'ignore'] });
  const stier = [...filerI(git(['show', ref + ':./sw.js']).toString('utf8')), 'sw.js', INDHOLD_FIL];
  const ud = git(['cat-file', '--batch'], stier.map((s) => ref + ':./' + s).join('\n') + '\n');
  const filer = new Map();
  let i = 0;
  for (const s of stier) {
    const slut = ud.indexOf(10, i);
    const m = /^[0-9a-f]+ blob (\d+)$/.exec(ud.toString('utf8', i, slut));
    if (!m) throw new Error(s + ' findes ikke i ' + ref);
    filer.set('/' + s, Buffer.from(ud.subarray(slut + 1, slut + 1 + +m[1])));
    i = slut + 1 + +m[1] + 1;
  }
  return { nr: nummerI(filer), filer };
}
const filerI = (sw) => [...new Set(fraSw(sw).filer.map((f) => (f === './' ? 'index.html' : f)))];
const nummerI = (filer) => /UDGAVE = '(v[\d.]+)/.exec(filer.get('/js/version.js').toString('utf8'))[1];
function udgaveFraDisk(rod) {
  const filer = new Map();
  for (const s of [...filerI(fs.readFileSync(path.join(rod, 'sw.js'), 'utf8')), 'sw.js', INDHOLD_FIL]) {
    const data = fs.readFileSync(path.join(rod, s));
    filer.set('/' + s, TEKSTFIL.test(s) ? Buffer.from(data.toString('utf8').replace(/\r\n/g, '\n')) : data);
  }
  return { nr: nummerI(filer), filer };
}
// En opdigtet næste udgave: et nyt nummer, og js/version.js, app.css og js/tid.js er ændret
function naesteUdgave(fra, nr, graenseMs = null) {
  const filer = new Map(fra.filer);
  const m = JSON.parse(filer.get('/' + INDHOLD_FIL));
  const saet = (sti, tekst) => { filer.set('/' + sti, Buffer.from(tekst)); if (Object.hasOwn(m.filer, sti)) m.filer[sti] = filHash(sti, tekst); };
  const tekst = (sti) => filer.get('/' + sti).toString('utf8');
  saet('js/version.js', tekst('js/version.js').replace(/UDGAVE = '[^']*'/, "UDGAVE = '" + nr + " · 27-12-2026'"));
  saet('app.css', tekst('app.css') + '/* ' + nr + ' */\n');
  saet('js/tid.js', tekst('js/tid.js') + '// ' + nr + '\n');
  m.indhold = Buffer.from(nr.padEnd(8, '.')).toString('hex').slice(0, 16);
  let sw = tekst('sw.js').replace(/const INDHOLD = '[^']*'/, "const INDHOLD = '" + m.indhold + "'");
  if (graenseMs) sw = sw.replace(/const GRAENSE_MS = \d+;/, 'const GRAENSE_MS = ' + graenseMs + ';');
  saet('sw.js', sw);
  saet(INDHOLD_FIL, manifestTekst(m));
  return { nr, filer };
}
// Stierne til de filer, der er nye eller ændrede fra a til b (dem skal en opdatering hente, og intet andet)
function aendredeFra(a, b) {
  const [ma, mb] = [a, b].map((u) => JSON.parse(u.filer.get('/' + INDHOLD_FIL)).filer);
  return new Set(Object.keys(mb).filter((f) => mb[f] !== ma[f]).map((f) => '/' + (f === './' ? 'index.html' : f)));
}

// Opskrifterne og lyd/liste.json henter siden også selv, netværk først (erOpskrift i sw.js), så de tælles ikke som installationens
const kunInstallationens = (set) => new Set([...set].filter((s) => !/^\/(?:opskrifter\/|lyd\/liste\.json$)/.test(s)));

// Serveren. udgiv(u): alle filer skifter på én gang, og får en ny ETag. Derefter: kant(sti, n): de første n svar på stien er
// den forrige udgaves fil (Infinity: til kant() igen); haeng(n): efter n filer svarer den ikke mere; langsom(ms): hver fil venter;
// standser(sti): halvdelen af filen sendes, og så sker der ikke mere (null: som før). afbrudt() tæller dem, browseren selv lukkede
async function udgivelsesServer(rod, port, foerste) {
  let nu = foerste;
  let forrige = foerste;
  let udgivet = Math.floor(Date.now() / 1000);
  let gammel = null;
  let tilbage = Infinity;
  let ventMs = 0;
  let halv = null;
  let afbrudt = 0;
  let log = [];
  const server = http.createServer(async (req, res) => {
    let sti = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
    if (sti.endsWith('/')) sti += 'index.html';
    if (tilbage <= 0) return; // intet svar: forbindelsen hænger
    if (sti !== '/sw.js' && sti !== '/' + INDHOLD_FIL) tilbage--;
    if (ventMs) await pause(ventMs);
    let data = nu.filer.get(sti);
    if (gammel && gammel.sti === sti && gammel.n > 0) { gammel.n--; data = forrige.filer.get(sti); }
    const lyd = path.resolve(rod, '.' + sti);
    if (!data && /\.mp3$/.test(sti) && lyd.startsWith(path.join(rod, 'lyd') + path.sep) && fs.existsSync(lyd)) data = fs.readFileSync(lyd);
    const status = data ? 200 : 404;
    log.push({ sti, status, byte: data ? data.length : 0, tid: Date.now() });
    if (!data) { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'Content-Type': TYPER[path.extname(sti).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'max-age=600',
      'Last-Modified': new Date(udgivet * 1000).toUTCString(), ETag: '"' + udgivet.toString(16) + '-' + data.length.toString(16) + '"' });
    if (sti !== halv) { res.end(data); return; }
    res.once('close', () => { afbrudt++; });
    res.write(data.subarray(0, data.length >> 1));
  });
  await new Promise((ok, fejl) => { server.once('error', fejl); server.listen(port, '127.0.0.1', ok); });
  return {
    udgiv(u) {
      forrige = nu;
      nu = u;
      udgivet = Math.max(udgivet + 1, Math.floor(Date.now() / 1000));
      gammel = null;
      tilbage = Infinity;
      ventMs = 0;
      log = [];
    },
    kant(sti = null, n = Infinity) { gammel = sti ? { sti, n } : null; },
    haeng(n) { tilbage = n; },
    slipLoes() { tilbage = Infinity; server.closeAllConnections(); },
    langsom(ms) { ventMs = ms; },
    standser(sti) { halv = sti; },
    afbrudt: () => afbrudt,
    // De af filerne, der er hentet fra tidspunktet fra til før foer: { antal, kB, stier }
    hentet(filer, fra = 0, foer = Infinity) {
      const l = log.filter((x) => filer.has(x.sti) && x.tid >= fra && x.tid < foer);
      return { antal: l.length, kB: Math.round(l.reduce((s, x) => s + x.byte, 0) / 1000), stier: l.map((x) => x.sti) };
    },
    alle: () => log.map((x) => x.sti),
    stop: () => new Promise((ok) => { server.closeAllConnections(); server.close(() => ok()); }),
  };
}

const nummer = (side) => side.evaluate(() => /^Version (v[\d.]+)/.exec(document.querySelector('.forside-version, .voksen-version')?.textContent ?? '')?.[1] ?? null);
const statusLinje = (side) => side.evaluate(() => document.querySelector('.udgave-fejl, .udgave-status')?.textContent ?? null);
const visesNr = (side, nr, ms = NY_MS) => indtil(side, (n) => new RegExp('^Version ' + n.replace('.', '\\.') + ' ').test(document.querySelector('.forside-version, .voksen-version')?.textContent ?? ''), nr, ms);
// Alt, familien har gemt: hele localStorage, som det står, og de gemte lydfiler med deres størrelse
const gemtNu = (side) => side.evaluate(async () => {
  const lyd = [];
  for (const n of (await caches.keys()).filter((k) => k.startsWith('kog-lyd-'))) {
    const c = await caches.open(n);
    for (const r of await c.keys()) lyd.push(n + ' ' + new URL(r.url).pathname + ' ' + (await (await c.match(r)).arrayBuffer()).byteLength);
  }
  return JSON.stringify({ ls: Object.keys(localStorage).sort().map((k) => [k, localStorage.getItem(k)]), lyd: lyd.sort() });
});
// Skriver en ugeplan, en familie, favoritter og en indkøbsliste med appens egen js/lager.js (den udgave, der kører), og spiller
// en lydfil, så den ligger i lydens cache
async function gemNoget(side, lydfil) {
  await side.evaluate(async (fil) => {
    const L = await import(new URL('js/lager.js', location.href).href);
    const retter = ['koedsovs', 'pandekager', 'frikadeller', 'boller'];
    const T = await import(new URL('js/tid.js', location.href).href);
    L.gemUge({ uge: T.planMandag(), dage: [{ ret: 'koedsovs', af: 'bo', n: 4 }, null, { ret: 'frikadeller', af: 'rosa', n: 6 }, null, null, null, null] }, retter);
    L.gemFamilie({ voksne: 2, boern: 2, favoritter: ['pandekager', 'boller'], udvalg: { ids: ['koedsovs', 'frikadeller'], rettet: Date.now() } }, retter);
    L.gemListe({ hentet: 1790000000000 });
    L.gem({ sidste: { id: 'pandekager', trin: 2, tid: Date.now() } });
    await (await fetch(fil)).arrayBuffer();
  }, lydfil);
  await indtil(side, async () => (await caches.keys()).some((k) => k.startsWith('kog-lyd-')), null, 5000);
}

// En rigtig WebKit-profil, der kan lukkes og åbnes igen (som en iPad, der slukkes). ur: et ur, testen kan stille frem
async function lavProfil(H, navn) {
  const mappe = path.join(os.tmpdir(), 'swm', navn + Date.now().toString(36));
  const profil = path.join(mappe, 'p');
  if (profil.length > 62) throw new Error('profilstien er for lang til WebKits cache (' + profil.length + ' tegn, højst 62): ' + profil);
  const p = { ctx: null, side: null };
  p.faneTil = async (adresse, ur = false) => {
    const side = await nyFane(p.ctx, H.SKAERME[0]);
    if (ur) await side.clock.install();
    await side.goto(adresse);
    return side;
  };
  p.aabn = async (adresse, ur = false) => {
    p.ctx = await hentPlaywright().webkit.launchPersistentContext(profil, { viewport: H.SKAERME[0].viewport, hasTouch: true, deviceScaleFactor: 1, locale: 'da-DK' });
    await p.ctx.addInitScript(H.forfalskninger, H.LYD_TEKSTER);
    await p.ctx.addInitScript(taelIndlaesning);
    const foerste = p.ctx.pages();
    p.side = await p.faneTil(adresse, ur);
    for (const s of foerste) await s.close();
    return p.side;
  };
  p.luk = async () => { await p.ctx?.close(); p.ctx = null; };
  p.slet = async () => {
    await p.luk();
    try { fs.rmSync(mappe, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch (e) { H.maal.push('udgaver: profilen ' + mappe + ' kunne ikke slettes (' + e.code + ')'); }
  };
  return p;
}
const foersteInstallation = (side, antal) => indtil(side, async (n) => {
  if (!navigator.serviceWorker.controller) return false;
  const navn = (await caches.keys()).filter((k) => k.startsWith('kog-') && !k.startsWith('kog-lyd-'));
  return navn.length === 1 && (await (await caches.open(navn[0])).keys()).length >= n;
}, antal, 60000);

export async function udgaver(H) {
  const { ROD, tjek, maal } = H;
  const v19 = udgaveFraGit(ROD, V19);
  const v20 = udgaveFraGit(ROD, V20);
  const denne = udgaveFraDisk(ROD);
  const lydfil = fs.readdirSync(path.join(ROD, 'lyd/pandekager')).filter((f) => f.endsWith('.mp3')).map((f) => 'lyd/pandekager/' + f)[0];
  tjek(v19.nr === 'v19' && v20.nr === 'v20', 'udgaver: v19 og v20 fra git (' + v19.nr + ', ' + v20.nr + ')');
  const M = (t) => { maal.push('udgaver, ' + t); console.log('  MÅL ' + maal.at(-1)); };
  for (const [navn, fn] of [['uden knap', udenKnap], ['med knap', medKnap]]) {
    console.log('[ipad] udgaver efter hinanden, ' + navn + ': v19, v20, ' + denne.nr + ' og opdigtede næste');
    const port = await ledigPort();
    const server = await udgivelsesServer(ROD, port, v19);
    const profil = await lavProfil(H, navn === 'uden knap' ? 'u' : 'k');
    try {
      await fn(H, { server, profil, base: 'http://127.0.0.1:' + port + '/index.html#/', v19, v20, denne, lydfil, M });
    } finally {
      await profil.slet();
      await server.stop();
    }
  }
}

// Den første start med v19 og noget gemt. Svar: det gemte, som det skal stå bagefter
async function startMedV19(H, k, side) {
  const r = await foersteInstallation(side, k.v19.filer.size - 1); // uden sw.js; './' og index.html er to linjer i cachen
  H.tjek(r.ok && await nummer(side) === 'v19', 'udgaver: v19 er installeret (' + await nummer(side) + ')');
  await gemNoget(side, k.lydfil);
  await side.reload();
  await visesNr(side, 'v19');
  await side.waitForSelector('.forside-uge, .gruppe-knap');
  return gemtNu(side);
}

// LYD i sw.js er et tal for alle lydfilerne. Er det nyt (v21 fik 119 nye replikker), begynder lydens cache forfra med vilje, og en
// lydfil hentes igen, første gang den spilles. Alt andet, familien har gemt, er urørt. Svar: det gemte, som det nu skal blive stående
const lydTal = (u) => /const LYD = '([^']+)'/.exec(u.filer.get('/sw.js').toString('utf8'))[1];
async function efterLydskift(H, k, side, gemt, fra, hvad) {
  if (lydTal(fra) === lydTal(k.denne)) return gemt;
  const [foer, nu] = [gemt, await gemtNu(side)].map((x) => JSON.parse(x));
  H.tjek(nu.lyd.length === 0 && JSON.stringify(nu.ls) === JSON.stringify(foer.ls), 'udgaver, ' + hvad + ': nye lydfiler skal kun tømme lydens cache (' + JSON.stringify(nu) + ')');
  await side.evaluate(async (fil) => { await (await fetch(fil)).arrayBuffer(); }, k.lydfil);
  await indtil(side, async () => { const n = (await caches.keys()).find((x) => x.startsWith('kog-lyd-')); return !!n && (await (await caches.open(n)).keys()).length > 0; }, null, 5000);
  const igen = await gemtNu(side);
  H.tjek(JSON.parse(igen).lyd.length === 1 && igen.includes('kog-lyd-' + lydTal(k.denne)) && igen.includes('/' + k.lydfil + ' ') && !igen.includes('/' + k.lydfil + ' 0'), 'udgaver, ' + hvad + ': lydfilen gemmes igen, når den spilles (' + JSON.parse(igen).lyd + ')');
  return igen;
}

async function udenKnap(H, k) {
  const { tjek, foto } = H;
  const { server, profil, v19, v20, denne, M } = k;
  const side = await profil.aabn(k.base, true);
  let gemt = await startMedV19(H, k, side);
  tjek(JSON.parse(gemt).lyd.length >= 1 && /pandekager/.test(gemt), 'udgaver: der er gemt en ugeplan, en familie og en lydfil');
  const ens = async (hvad) => tjek(await gemtNu(side) === gemt, 'udgaver, uden knap, ' + hvad + ': det gemte er ændret:\n' + gemt + '\n' + await gemtNu(side));

  // 1. Fejlen fra 26-12 genskabt med v19 og v20: én fil er gammel på kanten. Alt det hentede smides væk, og intet sker, før appen
  // kommer frem igen
  const nye = aendredeFra(v19, v20);
  server.udgiv(v20);
  server.kant('/js/version.js');
  await fremIgen(side);
  const fejl = await indtil(side, () => /kunne ikke hentes/.test(document.querySelector('.udgave-fejl')?.textContent ?? ''), null, NY_MS);
  const a = server.hentet(nye);
  tjek(fejl.ok && a.antal === nye.size, 'udgaver, fejlen genskabt: v19 → v20 med en gammel fil på kanten fejler efter ' + nye.size + ' filer (' + a.antal + '; ' + await statusLinje(side) + ')');
  server.kant(); // kanten har den nye fil nu
  const midt = Date.now();
  await side.clock.fastForward('45:00');
  await pause(3000);
  tjek(server.hentet(nye, midt).antal === 0 && await nummer(side) === 'v19', 'udgaver, fejlen genskabt: v19 prøver ikke igen af sig selv, heller ikke efter 45 minutter');
  const t20 = Date.now();
  await fremIgen(side);
  await visesNr(side, 'v20');
  M('v19 → v20 med den gamle sw.js, uden fejl: ' + ((Date.now() - t20) / 1000).toFixed(1) + ' s');
  const b = server.hentet(nye, midt);
  tjek(await nummer(side) === 'v20' && b.antal >= nye.size, 'udgaver, fejlen genskabt: først når appen kommer frem igen, og så hentes alle ' + nye.size + ' igen (' + b.antal + ')');
  M('fejlen genskabt, v19 → v20 med én gammel fil på kanten: ' + a.antal + ' filer (' + a.kB + ' kB) hentet og smidt væk, intet nyt forsøg i 45 minutter, og så alle igen');
  await ens('v20');

  // 2. v20 → denne udgave med v20's kode på skærmen. Kanten er gammel i de første to svar: filen prøves igen, og det lykkes
  const til = aendredeFra(v20, denne);
  server.udgiv(denne);
  server.kant('/js/version.js', 2);
  let t0 = Date.now();
  await fremIgen(side);
  const r = await visesNr(side, denne.nr);
  tjek(r.ok, 'udgaver, uden knap: v20 → ' + denne.nr + ' (står: ' + await nummer(side) + ', ' + await statusLinje(side) + ')');
  const kode = kunInstallationens(til);
  const c = server.hentet(kode);
  M('v20 → ' + denne.nr + ' med v20\'s kode på skærmen (heraf 4 s pauser): ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s, ' + c.antal + ' hentninger af ' + kode.size + ' ændrede filer (' + c.kB + ' kB), js/version.js tre gange');
  tjek(c.stier.filter((s) => s === '/js/version.js').length === 3 && c.antal === kode.size + 2, 'udgaver, uden knap: kun de ændrede filer hentes, og den gamle prøves to gange til (' + c.stier.join(', ') + ')');
  gemt = await efterLydskift(H, k, side, gemt, v20, 'uden knap');
  await ens(denne.nr);
  tjek((await kogCacher(side)).length === 1, 'udgaver, uden knap: kun ' + denne.nr + '\'s cache er tilbage (' + (await kogCacher(side)).join(', ') + ')');
  await side.waitForSelector('.gruppe-knap');
  await foto(side, 'udgaver-ipad-forside');

  // 3. Denne udgave → en opdigtet næste. Kanten er gammel hele første forsøg; appen prøver selv igen efter 2 minutter og henter kun resten
  const naeste = naesteUdgave(denne, 'v20.2');
  const nyt = aendredeFra(denne, naeste);
  server.udgiv(naeste);
  server.kant('/js/version.js');
  const foer = await indlaest(side);
  await fremIgen(side);
  const f = await indtil(side, () => /kunne ikke hentes/.test(document.querySelector('.udgave-fejl')?.textContent ?? ''), null, NY_MS);
  tjek(f.ok, 'udgaver, uden knap: foden siger, at den ikke kunne hentes (' + await statusLinje(side) + ')');
  tjek((await kogCacher(side)).sort().join() === ['kog-' + JSON.parse(denne.filer.get('/' + INDHOLD_FIL)).indhold, 'kog-delvis'].sort().join(),
    'udgaver, uden knap: den gamle udgave og det, der er hentet (' + (await kogCacher(side)).join(', ') + ')');
  tjek(await indlaest(side) === foer && await nummer(side) === denne.nr, 'udgaver, uden knap: ' + denne.nr + ' kører videre');
  server.kant();
  const igen = Date.now();
  await side.clock.fastForward('01:50');
  await pause(1500);
  tjek(server.hentet(nyt, igen).antal === 0, 'udgaver, uden knap: ikke før de 2 minutter');
  await side.clock.fastForward('00:15');
  t0 = Date.now();
  const s = await visesNr(side, naeste.nr);
  const d = server.hentet(nyt, igen);
  tjek(s.ok && d.stier.join() === '/js/version.js', 'udgaver, uden knap: efter 2 minutter kommer ' + naeste.nr + ' af sig selv, og kun js/version.js hentes (' + await nummer(side) + '; ' + d.stier.join(', ') + ')');
  M(denne.nr + ' → ' + naeste.nr + ' efter en fejl: nyt forsøg af sig selv efter 2 minutter, ' + d.antal + ' fil hentet (de andre ' + (nyt.size - 1) + ' var gemt), ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s');
  await pause(STILLE_MS);
  tjek(await indlaest(side) === foer + 1, 'udgaver, uden knap: præcis én genindlæsning (' + (await indlaest(side) - foer) + ')');
  tjek((await kogCacher(side)).length === 1, 'udgaver, uden knap: kun én cache bagefter (' + (await kogCacher(side)).join(', ') + ')');
  await ens(naeste.nr);

  // 4. En fil standser midtvejs (review af v20.1, M2). Forsøget slutter ved tidsgrænsen (3 s her, 60 s i appen), og forbindelsen lukkes.
  // Før blev installationen aldrig færdig, og browserens næste update() stod i kø bag den
  const kort = naesteUdgave(naeste, 'v20.3', 3000);
  const nyere = aendredeFra(naeste, kort);
  server.udgiv(kort);
  server.standser('/js/version.js');
  t0 = Date.now();
  await fremIgen(side);
  const h = await indtil(side, () => /kunne ikke hentes/.test(document.querySelector('.udgave-fejl')?.textContent ?? ''), null, NY_MS);
  const sluttede = Date.now();
  tjek(h.ok, 'udgaver, en fil standser midtvejs: forsøget slutter ved tidsgrænsen (' + await statusLinje(side) + ')');
  while (server.afbrudt() === 0 && Date.now() - sluttede < 15000) await pause(100);
  tjek(server.afbrudt() > 0, 'udgaver, en fil standser midtvejs: browseren lukker forbindelsen');
  M('en fil, der standser midtvejs, med en grænse på 3 s: forsøget sluttede efter ' + ((sluttede - t0) / 1000).toFixed(1) + ' s, og browseren lukkede forbindelsen ' +
    (server.afbrudt() ? ((Date.now() - sluttede) / 1000).toFixed(1) + ' s senere' : 'ikke inden for 15 s'));
  server.standser(null);
  const derpaa = Date.now();
  await side.clock.fastForward('02:05');
  const e = await visesNr(side, kort.nr);
  const hentet = server.hentet(nyere, derpaa);
  tjek(e.ok && hentet.stier.join() === '/js/version.js', 'udgaver, en fil standser midtvejs: næste forsøg lykkes og henter kun den (' + await nummer(side) + '; ' + hentet.stier.join(', ') + ')');
  await pause(STILLE_MS);
  await ens(kort.nr);
  tjek(side.fejl.length === 0, 'udgaver, uden knap: ' + side.fejl.join(' | '));
}

// Husker hver tekst i statuslinjen, også dem, der kun står der kort. Overlever en genindlæsning (sessionStorage)
const lytTilLinjen = (side) => side.evaluate(() => {
  sessionStorage.setItem('e2e-linjer', '[]');
  const gem = () => {
    const t = document.querySelector('.udgave-fejl, .udgave-status')?.textContent ?? '';
    const l = JSON.parse(sessionStorage.getItem('e2e-linjer'));
    if (l.at(-1) !== t) sessionStorage.setItem('e2e-linjer', JSON.stringify([...l, t]));
  };
  new MutationObserver(gem).observe(document.getElementById('app'), { subtree: true, childList: true, characterData: true });
});
const linjer = (side) => side.evaluate(() => JSON.parse(sessionStorage.getItem('e2e-linjer') || '[]'));
const HENT = 'button:has-text("Hent ny udgave")';

async function medKnap(H, k) {
  const { tjek, tryk, foto } = H;
  const { server, profil, v19, denne, M } = k;
  let side = await profil.aabn(k.base);
  let gemt = await startMedV19(H, k, side);
  const ens = async (hvad, s = side) => tjek(await gemtNu(s) === gemt, 'udgaver, med knap, ' + hvad + ': det gemte er ændret:\n' + gemt + '\n' + await gemtNu(s));

  // 1. v19 → denne udgave, og iPad'en slukkes midt i hentningen: efter 12 filer svarer serveren ikke mere, og browseren lukkes
  const til = kunInstallationens(aendredeFra(v19, denne));
  server.udgiv(denne);
  server.haeng(12);
  await fremIgen(side);
  await pause(4000);
  const foerst = server.hentet(til);
  tjek(await nummer(side) === 'v19' && foerst.antal > 0, 'udgaver, afbrudt: v19 kører videre (' + foerst.antal + ' filer hentet)');
  await profil.luk();
  server.slipLoes();
  const igen = Date.now();
  side = await profil.aabn(k.base);
  const r = await visesNr(side, denne.nr, 60000);
  const rest = server.hentet(til, igen);
  tjek(r.ok, 'udgaver, afbrudt: v19 → ' + denne.nr + ' efter en ny start (står: ' + await nummer(side) + ')');
  tjek(new Set([...foerst.stier, ...rest.stier]).size === til.size && rest.antal === til.size - foerst.antal,
    'udgaver, afbrudt: kun resten hentes efter genstarten (' + foerst.antal + ' + ' + rest.antal + ' af ' + til.size + ')');
  M('v19 → ' + denne.nr + ', browseren lukket efter ' + foerst.antal + ' filer: efter en ny start blev ' + rest.antal + ' af ' + til.size + ' hentet, og ' + denne.nr + ' stod på skærmen');
  gemt = await efterLydskift(H, k, side, gemt, v19, 'med knap');
  await ens(denne.nr);

  // 2. Intet nyt
  await lytTilLinjen(side);
  await tryk(side, HENT);
  let s = await indtil(side, (nr) => document.querySelector('.udgave-fejl').textContent === 'Fandt ingen nyere (du har ' + nr + ')', denne.nr, 10000);
  tjek(s.ok, 'udgaver, knappen uden noget nyt: «Fandt ingen nyere (du har ' + denne.nr + ')» (står: ' + await statusLinje(side) + ')');
  await foto(side, 'udgaver-ipad-nyeste');

  // 3. En ny udgave med et tryk. Serveren er langsom, så tallene kan ses
  const naeste = naesteUdgave(denne, 'v20.2');
  let foer = await indlaest(side);
  server.udgiv(naeste);
  server.langsom(600);
  await lytTilLinjen(side);
  let t0 = Date.now();
  await tryk(side, HENT);
  await indtil(side, () => /^Henter \d+ af \d+$/.test(document.querySelector('.udgave-fejl').textContent), null, 10000);
  await foto(side, 'udgaver-ipad-henter');
  s = await visesNr(side, naeste.nr);
  tjek(s.ok, 'udgaver, med knap: ' + denne.nr + ' → ' + naeste.nr + ' (står: ' + await nummer(side) + ', ' + await statusLinje(side) + ')');
  let l = await linjer(side);
  tjek(l[0] === 'Leder…' && l.some((x) => /^Henter \d+ af \d{3}$/.test(x)) && l.at(-1) === 'Klar. Starter igen…', 'udgaver, med knap: linjen siger Leder…, Henter n af …, Klar. Starter igen… (' + l.join(' | ') + ')');
  M('knappen, ' + denne.nr + ' → ' + naeste.nr + ': ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s (600 ms pr. fil). Linjen: ' + l.join(' | '));
  await pause(STILLE_MS);
  tjek(await indlaest(side) === foer + 1, 'udgaver, med knap: præcis én genindlæsning (' + (await indlaest(side) - foer) + ')');
  await ens(naeste.nr);

  // 4. En timer kører: den nye udgave hentes, men linjen siger, at den venter
  const tredje = naesteUdgave(naeste, 'v20.3');
  await side.evaluate(() => { location.hash = '#/ret/koedsovs/trin/8'; });
  await side.waitForSelector('.timer-start');
  await tryk(side, '.timer-start');
  await tryk(side, 'button[aria-label="Til forsiden"]');
  await side.waitForSelector('.pille:not([hidden])');
  foer = await indlaest(side);
  server.udgiv(tredje);
  await tryk(side, HENT);
  s = await indtil(side, () => document.querySelector('.udgave-fejl').textContent === 'Klar. Starter igen, når timeren er stoppet', null, NY_MS);
  await pause(STILLE_MS);
  tjek(s.ok && await indlaest(side) === foer && await side.locator('.pille:not([hidden])').count() === 1,
    'udgaver, knappen med en timer: linjen siger det, timeren kører, og intet genindlæses (står: ' + await statusLinje(side) + ')');
  await foto(side, 'udgaver-ipad-timer');
  await tryk(side, '.pille');
  await tryk(side, 'button[aria-label="Stop timeren"]');
  await tryk(side, 'button[aria-label="Til forsiden"]');
  s = await visesNr(side, tredje.nr);
  tjek(s.ok && await indlaest(side) === foer + 1, 'udgaver, knappen med en timer: efter «Stop» kommer ' + tredje.nr + ' (står: ' + await nummer(side) + ')');
  gemt = await gemtNu(side); // kog-v1 har fået sidste trin fra kødsovsen
  tjek(/pandekager/.test(gemt) && /frikadeller/.test(gemt), 'udgaver, med knap: ugeplanen og favoritterne står der stadig');

  // 5. To faner: der trykkes i den ene, mens den anden står midt i en ret
  const fjerde = naesteUdgave(tredje, 'v20.4');
  const anden = await profil.faneTil(k.base.replace('#/', '#/ret/pandekager/trin/2'));
  await anden.waitForSelector('#trin-tekst');
  gemt = await gemtNu(side); // den anden fane har gemt sit trin
  const andenFoer = { h1: await overskrift(anden), n: await indlaest(anden) };
  server.udgiv(fjerde);
  await tryk(side, HENT);
  s = await visesNr(side, fjerde.nr);
  await pause(STILLE_MS);
  tjek(s.ok, 'udgaver, to faner: fanen med trykket viser ' + fjerde.nr + ' (står: ' + await nummer(side) + ')');
  tjek(await indlaest(anden) === andenFoer.n && await overskrift(anden) === andenFoer.h1, 'udgaver, to faner: den anden fane står stille midt i retten');
  await ens(fjerde.nr);
  await tryk(anden, 'button[aria-label="Til forsiden"]');
  s = await visesNr(anden, fjerde.nr);
  tjek(s.ok && await indlaest(anden) === andenFoer.n + 1, 'udgaver, to faner: den anden fane skifter, når forsiden vises (står: ' + await nummer(anden) + ')');
  tjek(anden.fejl.length === 0, 'udgaver, den anden fane: ' + anden.fejl.join(' | '));
  await anden.close();

  // 6. Uden net: serveren er stoppet for siden (offline). Bagefter kommer den nye udgave af sig selv
  const femte = naesteUdgave(fjerde, 'v20.5');
  server.udgiv(femte);
  const fejlFoer = side.fejl.length;
  await profil.ctx.setOffline(true);
  await tryk(side, HENT);
  s = await indtil(side, () => ['Intet net', 'Kunne ikke hente alt. Prøver igen om lidt'].includes(document.querySelector('.udgave-fejl').textContent), null, 15000);
  M('uden net: navigator.onLine er ' + await side.evaluate(() => navigator.onLine) + ', og linjen siger «' + await statusLinje(side) + '»');
  tjek(s.ok && await nummer(side) === fjerde.nr, 'udgaver, uden net: linjen siger det (står: ' + await statusLinje(side) + ')');
  await foto(side, 'udgaver-ipad-uden-net');
  await profil.ctx.setOffline(false);
  await side.evaluate(() => window.dispatchEvent(new Event('online')));
  s = await visesNr(side, femte.nr);
  tjek(s.ok, 'udgaver, uden net: når nettet er der igen, kommer ' + femte.nr + ' af sig selv (står: ' + await nummer(side) + ')');
  side.fejl.splice(fejlFoer); // de forventede fejl uden net
  await ens(femte.nr);

  // 7. Voksendelens «Mere» på de voksnes skærm: dér genindlæses der kun efter et tryk
  await side.evaluate(async () => (await import(new URL('js/lager.js', location.href).href)).gemEnhed({ voksen: true }));
  await side.evaluate(() => { location.hash = '#/voksen/mere'; });
  await side.waitForSelector('.voksen-udgave');
  gemt = await gemtNu(side);
  const sjette = naesteUdgave(femte, 'v20.6');
  server.udgiv(sjette);
  await fremIgen(side);
  await indtil(side, async (n) => (await caches.keys()).includes('kog-' + n) && (await caches.keys()).filter((x) => x.startsWith('kog-') && !x.startsWith('kog-lyd-')).length === 1,
    JSON.parse(sjette.filer.get('/' + INDHOLD_FIL)).indhold, NY_MS);
  await pause(STILLE_MS);
  tjek(await nummer(side) === femte.nr, 'udgaver, «Mere»: den nye udgave venter, til nogen trykker (står: ' + await nummer(side) + ')');
  await side.locator('.voksen-udgave').scrollIntoViewIfNeeded();
  await foto(side, 'udgaver-ipad-mere');
  t0 = Date.now();
  await tryk(side, HENT);
  s = await visesNr(side, sjette.nr);
  M('«Mere», den nye udgave ventede allerede: ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s fra trykket');
  tjek(s.ok && await side.evaluate(() => location.hash) === '#/voksen/mere', 'udgaver, «Mere»: et tryk genindlæser med det samme på samme side (står: ' + await nummer(side) + ' på ' + await side.evaluate(() => location.hash) + ')');
  await ens(sjette.nr);
  tjek(side.fejl.length === 0, 'udgaver, med knap: ' + side.fejl.join(' | '));

  // Billeder på iPhonen: forsiden (børnenes, så skærmen er ikke længere de voksnes) og «Mere»
  await side.setViewportSize(H.SKAERME[1].viewport);
  await side.locator('.voksen-udgave').scrollIntoViewIfNeeded();
  await foto(side, 'udgaver-iphone-mere');
  await side.evaluate(async () => (await import(new URL('js/lager.js', location.href).href)).gemEnhed({ voksen: false }));
  await side.evaluate(() => { location.hash = '#/'; });
  await side.waitForSelector('.udgave-knap');
  await tryk(side, HENT);
  await indtil(side, () => /nyeste/.test(document.querySelector('.udgave-fejl').textContent), null, 10000);
  await foto(side, 'udgaver-iphone-forside', { fullPage: true });
}
