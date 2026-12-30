// test-e2e.js — går hele vejen i en rigtig browser (Playwright, WebKit = Safaris motor) på tre skærme:
// iPad på langs (1180×820, børnenes standard), iPhone (390×844) og desktop (1280×800).
// Forside → pandekager → alle trin (med en timer og voksen-hold) → færdig, alle trin i alle retter,
// print-siden for alle retter (også i printvisning på A4-bredde), tastatur, timere på tværs af skærme og genindlæsning,
// fejltilstande og «mindre bevægelse». Delen «former» ser desuden 360 px, iPad mini på højkant og iPhones på langs
// (667×375 til 932×430). Delen «lyn» ser ⚡ på de lynhurtige retter (forsiden, børnenes valg, dagens valg og printet),
// minuttallet på forsidens kort (også i «former») og navnene uden blød bindestreg (aria-label, alt, printets titel og
// timer-pillen). E2E_MAAL=1 skriver også serverens udgave og de ekstra målinger.
// Tjekker hele vejen: ingen konsolfejl, ingen 404, ingen vandret rulning, billeder indlæst, og knapper mindst
// 64 px for børnenes knapper (BOERNEKNAPPER) og 48 px for de voksnes (fx print og stop).
//
// Kræver en lokal server:  py -m http.server 8091 --bind 127.0.0.1 --directory D:/Claude/Kogebog
// Tungt — kør gennem låsen (Git Bash):
//   bash ~/.claude/tung-koersel.sh "kogebog: e2e" node test/test-e2e.js [http://127.0.0.1:8091] [mappe-til-skærmbilleder]
// Playwright er kun et testværktøj — det bruges aldrig i appen.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hentPlaywright } from '../vaerktoej/lav-ikoner.js';
import { tilTale, isoTilMinutter, minutterTekst, utenBloede } from '../js/tekst.js';
import { erLynhurtig, LYN_MIN } from '../js/model.js';
import { formaterTid, varighedTale, HURTIG_SEK } from '../js/tid.js';
import { GRUPPER, AFTENSMAD_GRUPPER } from '../js/katalog.js';
import { medMereGroent } from '../js/groent.js';
import { UDGAVE } from '../js/version.js';
import { ugeplan } from './e2e-ugeplan.js';
import { voksen } from './e2e-voksen.js';
import { skaermfund } from './e2e-skaermfund.js';
import { opdatering, udgaver } from './e2e-opdatering.js';
import { vis } from './e2e-vis.js';
import { sprog } from './e2e-sprog.js';
import { trinkort } from './e2e-trinkort.js';

const ROD = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASE = (process.argv[2] || 'http://127.0.0.1:8091').replace(/\/$/, '');
const UD = process.argv[3] || path.join(ROD, 'test-resultater');
fs.mkdirSync(UD, { recursive: true });

const { webkit } = hentPlaywright();
const SPAERRE = 420; // appen sluger tryk i 350 ms efter et skærmskift

const SKAERME = [
  { navn: 'ipad', viewport: { width: 1180, height: 820 }, hasTouch: true },
  { navn: 'iphone', viewport: { width: 390, height: 844 }, hasTouch: true },
  { navn: 'desktop', viewport: { width: 1280, height: 800 }, hasTouch: false },
];

// Forsiden har en billedknap pr. gruppe, og gruppen har sin egen skærm; index er alle retter i grupperækkefølge
const INDEX_GRUPPER = JSON.parse(fs.readFileSync(path.join(ROD, 'opskrifter/index.json'), 'utf8')).grupper;
const index = INDEX_GRUPPER.flatMap((g) => g.retter);
// De retter, delene «hele» og «print» går igennem: alle, eller kun dem i E2E_RETTER (nye retter, v22)
const GENNEMGAA = process.env.E2E_RETTER ? process.env.E2E_RETTER.split(',').map((x) => x.trim()) : index;
const GRUPPE_AF = Object.fromEntries(INDEX_GRUPPER.flatMap((g) => g.retter.map((id) => [id, g.id])));
const RETTER = Object.fromEntries(index.map((id) => [id, JSON.parse(fs.readFileSync(path.join(ROD, 'opskrifter', id + '.json'), 'utf8'))]));

const vent = (ms) => new Promise((r) => setTimeout(r, ms));
// E2E_MAAL=1: skriv også hvilken udgave serveren har (UDGAVE_INDHOLD) og de ekstra målinger (fx minuttallets luft til ⚡)
const MAAL = Boolean(process.env.E2E_MAAL);
let antalTjek = 0;
const fejl = [];
const maal = []; // målinger, der ikke er fejl (fx at man skal rulle på iPhone)
// En måling, der også skrives med det samme, hvor den laves: listen til sidst viser kun de første 40, og i en fuld kørsel
// fyldte «former» dem, så målingerne fra «trinbund» og «titler» aldrig blev vist (fuld e2e 10-11-2026, 177 målinger)
const maalNu = (tekst) => { maal.push(tekst); console.log('  MÅL ' + tekst); };
let cspSprunget = 0; // CSP-beskeder fra Playwrights eget <style> ved skærmbilleder, som ikke tælles som fejl (se foto())
function tjek(betingelse, besked) {
  antalTjek++;
  if (!betingelse) { fejl.push(besked); console.log('  FEJL: ' + besked); }
}

// Røst-stemmens tekster (lyd/tekster.json, laves af vaerktoej/indsaet-lyd.js): hvad hver lydfil siger
const LYD_TEKSTER = fs.existsSync(path.join(ROD, 'lyd/tekster.json'))
  ? JSON.parse(fs.readFileSync(path.join(ROD, 'lyd/tekster.json'), 'utf8')).tekster : {};

// Falsk stemme, falske lydfiler, falsk Wake Lock og falsk WebAudio, så testen kan se, hvad appen gør
function forfalskninger(lydTekster) {
  const tale = [];
  // Røst-lydfilerne (lyd/<fil>): en falsk Audio skriver filen og dens tekst i __tale og slutter efter 30 ms.
  // Som på iPad må et lydelement først spille, når det har fået et tryk (load(), play() eller en ny src under et tryk);
  // ellers afviser play() (window.__lydAfvist tæller). window.__lydElementer tæller lydelementerne.
  // Med window.__lydFejl = true afviser play() (som når filen ikke kan hentes), og tale.js skal tage iPad-stemmen.
  // window.__lydMs gør hver fil længere (standard 30 ms), så en test kan nå at skifte skærm midt i en replik.
  // Hver replik får sit starttidspunkt (t, performance.now()), så en test kan se, om den startede før eller efter et tryk
  window.__lydElementer = 0;
  window.__lydAfvist = 0;
  window.Audio = class {
    constructor(src) {
      window.__lydElementer++;
      Object.assign(this, { laast: true, lyttere: {}, paused: true, ended: false, error: null, _src: '', fil: '', spil: 0 });
      if (src !== undefined) this.src = src;
    }
    set src(v) {
      Object.assign(this, { _src: String(v), fil: String(v).replace(/^lyd\//, ''), paused: true, ended: false, error: null, spil: this.spil + 1 });
      if (aktiveret()) this.laast = false;
    }
    get src() { return this._src; }
    addEventListener(type, fn) { (this.lyttere[type] ||= []).push(fn); }
    send(type) { for (const fn of this.lyttere[type] || []) fn({ type }); }
    load() { if (aktiveret()) this.laast = false; }
    play() {
      if (aktiveret()) this.laast = false;
      if (this.laast) { window.__lydAfvist++; return Promise.reject(new DOMException('Kræver et tryk', 'NotAllowedError')); }
      if (window.__lydFejl) return Promise.reject(new DOMException('Filen kunne ikke hentes', 'NotSupportedError'));
      tale.push({ fil: this.fil, tekst: lydTekster[this.fil], t: performance.now() });
      this.paused = false;
      const mit = this.spil;
      setTimeout(() => {
        if (this.spil !== mit || this.paused) return;
        this.paused = true;
        this.ended = true;
        this.send('pause');
        this.send('ended');
      }, window.__lydMs || 30);
      return Promise.resolve();
    }
    pause() { if (!this.paused) { this.paused = true; setTimeout(() => this.send('pause'), 0); } }
  };
  // iPad-stemmen taler først, når den første ytring kom i et tryk (window.__taleAfvist tæller dem, der blev tavse).
  // Den tavse ytring, tale.js låser stemmen op med ved første tryk, tælles i window.__taleLaas, ikke i __tale
  let stemmeAaben = false;
  window.__taleAfvist = 0;
  window.__taleLaas = 0;
  const falsk = {
    speaking: false, pending: false, paused: false,
    getVoices: () => [{ name: 'Falsk engelsk', lang: 'en-US' }, { name: 'Falsk dansk', lang: 'da-DK' }],
    addEventListener() {}, removeEventListener() {}, resume() {}, pause() {},
    speak(u) {
      if (!stemmeAaben) {
        if (!aktiveret()) { window.__taleAfvist++; return; }
        stemmeAaben = true;
      }
      if (!String(u.text).trim()) { window.__taleLaas++; return; }
      tale.push({ tekst: u.text, lang: u.lang, stemme: u.voice ? u.voice.lang : null, t: performance.now() });
      setTimeout(() => { if (u.onend) u.onend(); }, 30);
    },
    cancel() {},
  };
  Object.defineProperty(window, 'speechSynthesis', { value: falsk, configurable: true });
  window.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
  window.__tale = tale;

  const laas = { anmodet: 0, sluppet: 0, aktive: 0 };
  window.__laas = laas;
  Object.defineProperty(navigator, 'wakeLock', {
    configurable: true,
    value: {
      request: async (type) => {
        laas.anmodet++; laas.aktive++;
        let sluppet = false;
        return { type, released: false, addEventListener() {}, release: async () => { if (!sluppet) { sluppet = true; laas.sluppet++; laas.aktive--; } } };
      },
    },
  });

  // Lyd som i Safari: kun et betroet tryk, der giver brugeraktivering efter HTML-standarden, åbner for lyd (her i 1 s).
  // Det er keydown, mousedown, touchend, pointerdown med mus og pointerup med finger — ikke pointerdown med finger.
  let aktivTil = 0;
  window.__tryk = [];
  const aktiverer = (e) => e.isTrusted && ((e.type === 'keydown' && e.key !== 'Escape') || e.type === 'mousedown' || e.type === 'touchend'
    || (e.type === 'pointerdown' && e.pointerType === 'mouse') || (e.type === 'pointerup' && e.pointerType !== 'mouse'));
  for (const type of ['keydown', 'mousedown', 'touchend', 'pointerdown', 'pointerup']) {
    window.addEventListener(type, (e) => {
      window.__tryk.push(type + (e.pointerType ? ':' + e.pointerType : ''));
      if (aktiverer(e)) aktivTil = performance.now() + 1000;
    }, true);
  }
  const aktiveret = () => performance.now() < aktivTil;
  window.__toner = 0;
  window.AudioContext = class {
    constructor() { this.state = aktiveret() ? 'running' : 'suspended'; this.currentTime = 0; this.destination = {}; }
    resume() { if (aktiveret()) this.state = 'running'; return Promise.resolve(); }
    createOscillator() { const k = this; return { type: '', frequency: { setValueAtTime() {} }, connect() {}, start() { if (k.state === 'running') window.__toner++; }, stop() {} }; }
    createGain() { return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {} }; }
  };
  delete window.webkitAudioContext;
}

async function nySide(browser, skaerm, ekstra = {}) {
  const ctx = await browser.newContext({ viewport: skaerm.viewport, hasTouch: skaerm.hasTouch, deviceScaleFactor: 1, locale: 'da-DK', ...ekstra });
  await ctx.addInitScript(forfalskninger, LYD_TEKSTER);
  const side = await ctx.newPage();
  side.fejl = [];
  side.on('pageerror', (e) => side.fejl.push('pageerror: ' + e.message));
  side.on('console', (m) => {
    if (m.type() !== 'error') return;
    if (side.iFoto && /^Refused to apply a stylesheet/.test(m.text())) { cspSprunget++; return; } // testens eget <style>, se foto()
    side.fejl.push('console: ' + m.text());
  });
  side.on('response', (r) => { if (r.status() >= 400) side.fejl.push('HTTP ' + r.status() + ': ' + r.url()); });
  side.on('requestfailed', (r) => side.fejl.push('requestfailed: ' + r.url() + ' (' + (r.failure() || {}).errorText + ')'));
  return { ctx, side };
}

// I WebKit lægger Playwright altid et <style>body {}</style> ind før et skærmbillede (shouldToggleStyleSheetToSyncAnimations
// i playwright-core, uanset caret og animations), og appens CSP (style-src 'self') afviser det med en konsolfejl.
// Kun den fejl, og kun mens fotoet tages, tælles ikke. Alle andre CSP-fejl tæller stadig.
async function foto(side, navn, ekstra = {}) {
  side.iFoto = true;
  try {
    await side.screenshot({ path: path.join(UD, navn + '.png'), ...ekstra });
    await side.evaluate(() => 0); // konsolbeskeden fra fotoet er nået frem før dette svar
  } finally {
    side.iFoto = false;
  }
}

// Børnenes egne knapper skal være mindst 64 px (de voksnes, fx print og stop, mindst 48 px)
const BOERNEKNAPPER = '.kort, .ingr, .symbol, .kort-luk, .start, .naeste, .tilbage, .laes-op, .timer-start, .stor-rund, .knap.primaer, .gruppe-knap, .forside-favoritter, .dag-brik, .uge-ret';
const SKAERMKNAPPER = '.handlinger .knap'; // skal kunne ses uden at rulle på iPad og desktop

// Ingen vandret rulning (heller ikke indhold, som body's overflow-x skjuler), knapper mindst 48/64 px, alle billeder indlæst
async function tjekLayout(side, hvor, { knapperSes = false } = {}) {
  const r = await side.evaluate(({ boern, skaermknapper }) => {
    const navn = (e) => (typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\s+/).join('.') : e.tagName.toLowerCase());
    const smaa = [];
    const smaaBoern = [];
    for (const e of document.querySelectorAll('button, a[href], [role="button"]')) {
      const b = e.getBoundingClientRect();
      if (!b.width || !b.height || getComputedStyle(e).visibility === 'hidden') continue;
      const mindst = Math.min(b.width, b.height);
      if (mindst < 48) smaa.push(navn(e) + ' ' + Math.round(b.width) + '×' + Math.round(b.height));
      else if (mindst < 63.5 && e.matches(boern) && e.closest('#app')) smaaBoern.push(navn(e) + ' ' + Math.round(b.width) + '×' + Math.round(b.height));
    }
    // Tekst og ikon i en knap skal have luft til kanten (U13: «Tilbage» stod 3 px fra kanten på iPhone)
    const traengt = [];
    for (const k of document.querySelectorAll('#app .knap')) {
      const b = k.getBoundingClientRect();
      if (!b.width || !b.height) continue;
      for (const c of k.children) {
        const cs = getComputedStyle(c);
        if (cs.position === 'absolute' || cs.display === 'none' || c.classList.contains('hold-fyld')) continue;
        const r = c.getBoundingClientRect();
        if (!r.width || !r.height) continue;
        const luft = Math.min(r.left - b.left, b.right - r.right);
        if (luft < 6) traengt.push(navn(k) + ' (' + Math.round(luft) + ' px)');
      }
    }
    const W = window.innerWidth;
    const udenfor = [];
    for (const e of document.querySelectorAll('body *')) {
      if (e.closest('.konfetti, .sr-kun, svg, noscript')) continue;
      const b = e.getBoundingClientRect();
      if (!b.width || !b.height) continue;
      if (b.right > W + 1 || b.left < -1) udenfor.push(navn(e) + ' ' + Math.round(b.left) + '…' + Math.round(b.right));
    }
    const H = window.innerHeight;
    const underKanten = [...document.querySelectorAll(skaermknapper)]
      .filter((e) => { const b = e.getBoundingClientRect(); return b.height && b.bottom + window.scrollY > H + 1; })
      .map((e) => navn(e) + ' bund ' + Math.round(e.getBoundingClientRect().bottom + window.scrollY) + ' > ' + H);
    const billeder = [...document.images].filter((i) => !i.complete || !i.naturalWidth).map((i) => i.getAttribute('src'));
    const udenAlt = [...document.images].filter((i) => !i.hasAttribute('alt')).map((i) => i.getAttribute('src'));
    // Siden må ikke være højere end indholdet (UI-review 4: #meddelelse lå under #app og gav 1 px lodret rul).
    // Printsiden har intet #app og tjekkes ikke her
    const app = document.getElementById('app');
    const ekstra = app ? document.documentElement.scrollHeight - Math.max(H, Math.ceil(app.getBoundingClientRect().bottom + window.scrollY)) : 0;
    return { bred: document.documentElement.scrollWidth, vindue: W, udenfor: udenfor.slice(0, 6), smaa, smaaBoern, traengt, underKanten, billeder, udenAlt, ekstra };
  }, { boern: BOERNEKNAPPER, skaermknapper: SKAERMKNAPPER });
  tjek(r.bred <= r.vindue, hvor + ': vandret rulning (' + r.bred + ' > ' + r.vindue + ')');
  tjek(r.ekstra <= 0, hvor + ': siden er ' + r.ekstra + ' px højere end indholdet (lodret rul uden grund)');
  tjek(!r.udenfor.length, hvor + ': indhold uden for skærmen i siden: ' + r.udenfor.join(', '));
  tjek(!r.smaa.length, hvor + ': knapper under 48 px: ' + r.smaa.join(', '));
  tjek(!r.smaaBoern.length, hvor + ': børneknapper under 64 px: ' + r.smaaBoern.join(', '));
  tjek(!r.traengt.length, hvor + ': tekst eller ikon under 6 px fra knappens kant: ' + r.traengt.join(', '));
  if (knapperSes) tjek(!r.underKanten.length, hvor + ': knapperne nederst kræver rulning: ' + r.underKanten.join(', '));
  else if (r.underKanten.length) maal.push(hvor + ': rul for at nå ' + r.underKanten.join(', '));
  tjek(!r.billeder.length, hvor + ': billeder ikke indlæst: ' + r.billeder.join(', '));
  tjek(!r.udenAlt.length, hvor + ': billeder uden alt: ' + r.udenAlt.join(', '));
}

// Intet ord alene på en linje i en knap (v11-briefen, 16-11): bryder en knaps tekst, skal hver linje have mindst to ord,
// og et ord må ikke selv være delt over to linjer. Ord på samme linje er ord, hvis midte står højst en halv linjehøjde fra
// linjens første ord (et tal i en pille med en anden skriftstørrelse står lidt højere). Hårde mellemrum (som i «Ny uge»)
// tæller som mellemrum, så de to ord tælles hver for sig. sel: knapperne, der måles (eller trinets tekst, hvad = 'trinets tekst')
async function tjekKnapOrd(side, sel, hvor, hvad = 'en knap') {
  const r = await side.evaluate((s) => {
    const alene = [];
    let antal = 0;
    for (const k of document.querySelectorAll(s)) {
      const kb = k.getBoundingClientRect();
      if (!kb.width || !kb.height) continue;
      antal++;
      const ord = [];
      const w = document.createTreeWalker(k, NodeFilter.SHOW_TEXT);
      for (let t; (t = w.nextNode());) {
        if (t.parentElement.closest('.sr-kun')) continue;
        for (const m of t.data.matchAll(/\S+/g)) {
          const r = document.createRange();
          r.setStart(t, m.index);
          r.setEnd(t, m.index + m[0].length);
          const rects = [...r.getClientRects()].filter((x) => x.width > 0);
          if (rects.length) ord.push({ ord: m[0], midt: (rects[0].top + rects[0].bottom) / 2, h: rects[0].height, delt: new Set(rects.map((x) => Math.round(x.top))).size > 1 });
        }
      }
      ord.sort((a, b) => a.midt - b.midt);
      const linjer = [];
      for (const o of ord) {
        const sidst = linjer.at(-1);
        if (sidst && Math.abs(o.midt - sidst[0].midt) <= sidst[0].h / 2) sidst.push(o);
        else linjer.push([o]);
      }
      const tekst = ord.map((o) => o.ord).join(' ');
      if (ord.some((o) => o.delt)) alene.push('«' + tekst + '» (et ord er delt)');
      else if (linjer.length > 1 && linjer.some((l) => l.length < 2)) alene.push('«' + tekst + '» (' + linjer.map((l) => l.map((o) => o.ord).join(' ')).join(' | ') + ')');
    }
    return { alene, antal };
  }, sel);
  tjek(r.antal > 0, hvor + ': intet at måle i ' + sel);
  tjek(!r.alene.length, hvor + ': et ord står alene på en linje i ' + hvad + ': ' + r.alene.join(', '));
}

// Verbum-billedet er firkantet i en rund ramme: enten ligger hele billedet inden for cirklen, eller rammen klipper det
async function tjekVerbum(side, hvor) {
  const r = await side.evaluate(() => {
    const ramme = document.querySelector('.verbum-ramme');
    const img = document.querySelector('.verbum-billede');
    if (!ramme || !img) return null;
    const rr = ramme.getBoundingClientRect();
    const b = img.getBoundingClientRect();
    const cx = rr.left + rr.width / 2;
    const cy = rr.top + rr.height / 2;
    const radius = rr.width / 2;
    const ude = Math.max(...[[b.left, b.top], [b.right, b.top], [b.left, b.bottom], [b.right, b.bottom]].map(([x, y]) => Math.hypot(x - cx, y - cy) - radius));
    const cs = getComputedStyle(ramme);
    const klipper = ['hidden', 'clip'].includes(cs.overflowX) && ['hidden', 'clip'].includes(cs.overflowY) && parseFloat(cs.borderTopLeftRadius) > 0;
    // offsetWidth og clientWidth er uden transform, så verbernes små bevægelser ikke tæller med
    return { ude: Math.round(ude), klipper, bredde: img.offsetWidth, indeni: ramme.clientWidth };
  });
  if (!r) return;
  tjek(r.ude <= 1 || r.klipper, hvor + ': verbum-billedet stikker ' + r.ude + ' px ud over den runde ramme');
  // Tegningernes arme skal nå ud til rammen (før var billedet 86 % af rammen, og armene stoppede før kanten)
  tjek(r.bredde >= r.indeni - 1, hvor + ': verbum-billedet skal fylde rammens bredde (' + r.bredde + ' af ' + r.indeni + ' px)');
}

// Rettens hoved ved første visning: billedet, navnet og personer og tid står over den faste bund (eller skærmens kant).
// Før stod hovedet midt i en høj række ved en lang ingrediensliste: pizzasnegle på 901×800 havde personer og tid
// 129 px under bunden, og på 1180×820 var linjen skåret over
async function retHoved(side, hvor) {
  const r = await side.evaluate(() => {
    const s = document.querySelector('#app > .skaerm:not([data-gammel])');
    const b = (sel) => s.querySelector(sel).getBoundingClientRect();
    const h = s.querySelector('.handlinger');
    const bund = getComputedStyle(h).position === 'sticky' ? h.getBoundingClientRect().top : innerHeight;
    return { rul: Math.round(scrollY), billede: [Math.round(b('.ret-billede img').top), Math.round(b('.ret-billede img').bottom)], navn: Math.round(b('.ret-titel h1').bottom), meta: Math.round(b('.meta').bottom), bund: Math.round(bund) };
  });
  tjek(r.rul === 0 && r.billede[0] >= 0 && Math.max(r.billede[1], r.navn, r.meta) <= r.bund,
    hvor + ': billedet, navnet og personer og tid skal ses over bunden ved første visning ' + JSON.stringify(r));
  return r;
}

async function sidsteTale(side) {
  return side.evaluate(() => (window.__tale[window.__tale.length - 1] || {}).tekst || '');
}

// Mindste skriftstørrelse og laveste kontrast mod hvid blandt de synlige elementer, der matcher sel
async function skrift(side, sel) {
  return side.evaluate((sel) => {
    const lum = (farve) => {
      const [r, g, b] = farve.match(/[\d.]+/g).slice(0, 3).map((v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    let px = Infinity;
    let kontrast = Infinity;
    for (const e of document.querySelectorAll(sel)) {
      if (!e.getClientRects().length) continue;
      const cs = getComputedStyle(e);
      px = Math.min(px, parseFloat(cs.fontSize));
      kontrast = Math.min(kontrast, 1.05 / (lum(cs.color) + 0.05));
    }
    return { px, kontrast: Math.round(kontrast * 10) / 10 };
  }, sel);
}

// valg går videre til Playwrights click, fx { force: true } til en knap, der pulserer (Playwright venter ellers på,
// at den står stille, og det gør «Tiden er gået»-pillen aldrig)
async function tryk(side, sel, valg = {}) {
  await vent(SPAERRE);
  await side.locator(sel).first().click(valg);
}
const PULSERER = { force: true };

async function hold(side, sel, ms = 2300) {
  await vent(SPAERRE);
  const b = await side.locator(sel).first().boundingBox();
  await side.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await side.mouse.down();
  await vent(ms);
  await side.mouse.up();
}

// Gruppeskærmen og forsiden på små skærme ruller: den første række kort eller knapper skal ses uden at rulle, og den
// sidste skal kunne rulles helt frem (kanten på 6 px regnes med).
const KIG_MIN = 24;
async function forsideRulning(side) {
  return side.evaluate(async () => {
    const billede = () => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
    window.scrollTo({ top: 0, behavior: 'instant' });
    await billede();
    const kort = [...document.querySelectorAll('.kort[data-ret], .gruppe-knap')];
    const top = Math.min(...kort.map((k) => k.getBoundingClientRect().top));
    const foersteRaekke = kort.filter((k) => Math.abs(k.getBoundingClientRect().top - top) < 2);
    const foersteUnder = Math.round(Math.max(...foersteRaekke.map((k) => k.getBoundingClientRect().bottom + 6)) - innerHeight);
    // Hvor meget af næste række der ses uden at rulle (UI-review 4: på 844×390 og 667×375 viste intet, at siden kunne rulles)
    const naeste = kort.map((k) => k.getBoundingClientRect().top).filter((t) => t > top + 2);
    const kig = naeste.length ? Math.round(innerHeight - Math.min(...naeste)) : null;
    // Navnet skal blive inde i kortet («Havregrynskugler» stak ud på 360 px, hvor browseren ikke kunne dele ordet)
    const navnUd = kort.filter((k) => {
      const r = document.createRange();
      r.selectNodeContents(k.querySelector('.kort-navn, .gruppe-knap-navn'));
      const t = r.getBoundingClientRect();
      const b = k.getBoundingClientRect();
      return t.left < b.left - 0.5 || t.right > b.right + 0.5;
    }).map((k) => k.dataset.ret || k.dataset.gruppe);
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' });
    await billede();
    const b = kort[kort.length - 1].getBoundingClientRect();
    const ud = { kort: kort.length, iFoersteRaekke: foersteRaekke.length, foersteUnder, kig, navnUd, rullet: Math.round(window.scrollY), sidsteTop: Math.round(b.top), sidsteBund: Math.round(b.bottom + 6), H: innerHeight };
    ud.sidsteSes = b.top >= 0 && b.bottom + 6 <= innerHeight + 1;
    window.scrollTo({ top: 0, behavior: 'instant' });
    await billede();
    return ud;
  });
}

// Underteksten «Hvad skal vi lave i dag?» må ikke ende med ét ord alene på sidste linje (før «dag?» alene på 390×844)
async function tjekUndertekst(side, hvor) {
  const ord = await side.evaluate(() => {
    const tekst = document.querySelector('.forside-titel p').firstChild;
    const ud = [];
    const re = /\S+/g;
    let m;
    while ((m = re.exec(tekst.textContent))) {
      const r = document.createRange();
      r.setStart(tekst, m.index);
      r.setEnd(tekst, m.index + m[0].length);
      ud.push({ o: m[0], top: Math.round(r.getBoundingClientRect().top) });
    }
    const sidst = Math.max(...ud.map((o) => o.top));
    return ud.filter((o) => o.top === sidst).map((o) => o.o);
  });
  tjek(ord.length >= 2, hvor + ': underteksten ender med ét ord alene på sidste linje («' + ord.join(' ') + '»)');
}

// En gruppe på dens egen skærm: adressen skiftes (uden stemme), og testen venter, til kortene står der
async function tilGruppe(side, gruppe) {
  await side.evaluate((h) => { location.hash = h; }, '#/gruppe/' + gruppe);
  await side.waitForSelector('section.gruppe[data-gruppe="' + gruppe + '"] .kort[data-ret]');
}
// fn på alle grupper efter hinanden, og svarene samlet (kortene stod før alle på forsiden)
async function overAlleGrupper(side, fn) {
  const ud = [];
  for (const g of INDEX_GRUPPER) {
    await tilGruppe(side, g.id);
    ud.push(...await fn(g.id));
  }
  return ud;
}

// Forsidens knapper: rigtige knapper med navn og billede, store nok, og navnet inde i knappen uden at knække midt i et ord.
// Hele gitteret og «Ugeplan: hold» skal kunne ses uden at rulle på iPad og desktop. Lupen må ikke ramme titlen
const FORSIDE_MIN_BRED = 140;
const FORSIDE_MIN_HOEJ = 88;
async function tjekForsideKnapper(side, hvor, { udenRul = false } = {}) {
  const f = await side.evaluate(() => {
    const kasse = (e) => { const r = e.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, B: Math.round(r.width), H: Math.round(r.height) }; };
    const knapper = [...document.querySelectorAll('.gruppe-knap')].map((b) => {
      const img = b.querySelector('img');
      const navn = b.querySelector('.gruppe-knap-navn');
      const r = document.createRange();
      r.selectNodeContents(navn);
      const t = r.getBoundingClientRect();
      const k = b.getBoundingClientRect();
      const linjer = new Set([...r.getClientRects()].filter((x) => x.width > 0).map((x) => Math.round(x.top))).size;
      const bredeste = Math.max(...[...r.getClientRects()].map((x) => x.width));
      return { id: b.dataset.gruppe, tag: b.tagName, label: b.getAttribute('aria-label'), tekst: b.textContent, B: Math.round(k.width), H: Math.round(k.height), linjer, bredeste: Math.round(bredeste),
        ude: t.left < k.left - 0.5 || t.right > k.right + 0.5 || t.top < k.top - 0.5 || t.bottom > k.bottom + 0.5,
        img: img && { alt: img.getAttribute('alt'), ok: img.complete && img.naturalWidth > 0, B: Math.round(img.getBoundingClientRect().width) },
        farve: getComputedStyle(b).backgroundColor };
    });
    const lup = document.querySelector('.forside-lup');
    const titel = document.querySelector('.forside-titel');
    const hold = document.querySelector('.forside-voksen .voksen-hold');
    const sidste = [...document.querySelectorAll('.gruppe-knap')].at(-1);
    return { knapper, lup: lup && kasse(lup), titel: kasse(titel), hold: hold && kasse(hold), sidste: sidste && kasse(sidste), kort: document.querySelectorAll('.kort').length,
      hoejde: document.documentElement.scrollHeight, H: innerHeight, plade: Math.round(document.querySelector('.gruppe-knap-plade').getBoundingClientRect().width) };
  });
  const forventet = INDEX_GRUPPER.map((g) => GRUPPER[g.id]);
  tjek(f.knapper.map((k) => k.label).join() === forventet.join(), hvor + ': forsiden skal have knapperne ' + forventet.join(', ') + ' (fandt ' + f.knapper.map((k) => k.label).join(', ') + ')');
  tjek(f.kort === 0, hvor + ': forsiden skal ikke vise retternes kort (fandt ' + f.kort + ')');
  for (const k of f.knapper) {
    tjek(k.tag === 'BUTTON' && k.tekst === k.label, hvor + ': «' + k.label + '» skal være en knap med kun navnet (' + JSON.stringify(k) + ')');
    tjek(k.img && k.img.ok && k.img.alt === '' && k.img.B >= 48, hvor + ': «' + k.label + '» skal vise sit billede ' + JSON.stringify(k.img));
    tjek(k.B >= FORSIDE_MIN_BRED && k.H >= FORSIDE_MIN_HOEJ, hvor + ': «' + k.label + '» skal være mindst ' + FORSIDE_MIN_BRED + '×' + FORSIDE_MIN_HOEJ + ' px (' + k.B + '×' + k.H + ')');
    tjek(!k.ude, hvor + ': navnet «' + k.label + '» stikker ud af knappen');
    tjek(k.linjer === 1 || (k.linjer <= 3 && k.bredeste >= 40), hvor + ': navnet «' + k.label + '» må ikke stå i ét bogstav pr. linje (' + k.linjer + ' linjer, bredest ' + k.bredeste + ' px)');
  }
  const farver = f.knapper.map((k) => k.farve);
  tjek(new Set(farver).size === farver.length, hvor + ': hver knap skal have sin egen farve (' + farver.join(', ') + ')');
  tjek(f.lup && f.lup.B >= 48 && f.lup.H >= 48, hvor + ': lupen skal være mindst 48 px ' + JSON.stringify(f.lup));
  tjek(f.lup && (f.lup.l >= f.titel.r || f.lup.r <= f.titel.l || f.lup.b <= f.titel.t || f.lup.t >= f.titel.b), hvor + ': lupen må ikke ramme titlen ' + JSON.stringify([f.lup, f.titel]));
  tjek(f.hold && f.sidste && f.hold.t >= f.sidste.b - 1, hvor + ': «Ugeplan: hold» skal stå under knapperne ' + JSON.stringify([f.hold, f.sidste]));
  if (udenRul) tjek(f.hold && f.hold.b <= f.H && f.sidste.b <= f.H, hvor + ': knapperne og «Ugeplan: hold» skal kunne ses uden at rulle (bund ' + (f.hold && Math.round(f.hold.b)) + ' på ' + f.H + ' px)');
  maal.push(hvor + ': knapperne er ' + f.knapper[0].B + '×' + f.knapper[0].H + ' px med tallerken på ' + f.plade + ' px, siden er ' + f.hoejde + ' px høj på ' + f.H + ' px');
}

// Et tryk på hver knap: stemmen siger navnet, gruppen åbner med kun sine retter, overskriften har fokus, og kortene har
// knappens farve og gruppens billede i hjørnet. Huset fører tilbage til forsiden
async function tjekGruppeTryk(side, hvor) {
  for (const g of INDEX_GRUPPER) {
    const navn = GRUPPER[g.id];
    const farve = await side.evaluate((id) => getComputedStyle(document.querySelector('.gruppe-knap[data-gruppe="' + id + '"]')).backgroundColor, g.id);
    await tryk(side, '.gruppe-knap[data-gruppe="' + g.id + '"]');
    await side.waitForSelector('section.gruppe[data-gruppe="' + g.id + '"] .kort[data-ret]');
    const s = await side.evaluate(() => ({
      hash: location.hash,
      retter: [...document.querySelectorAll('.kort[data-ret]')].map((k) => k.dataset.ret),
      h1: document.querySelector('h1').textContent,
      fokus: document.activeElement && document.activeElement.tagName,
      farver: [...new Set([...document.querySelectorAll('.kort-billede')].map((k) => getComputedStyle(k).backgroundColor))],
      tale: window.__tale.length ? window.__tale[window.__tale.length - 1].tekst : null,
    }));
    tjek(s.hash === '#/gruppe/' + g.id, hvor + ': «' + navn + '» skal åbne gruppen (' + s.hash + ')');
    tjek(s.retter.join() === g.retter.join(), hvor + ': «' + navn + '» skal vise netop gruppens ' + g.retter.length + ' retter (fandt ' + s.retter.length + ')');
    tjek(s.h1 === navn && s.fokus === 'H1', hvor + ': «' + navn + '»: overskriften skal have fokus (' + s.h1 + ', ' + s.fokus + ')');
    tjek(s.farver.length === 1 && s.farver[0] === farve, hvor + ': kortene i «' + navn + '» skal have knappens farve (' + s.farver.join(', ') + ' mod ' + farve + ')');
    tjek(s.tale === navn, hvor + ': «' + navn + '» skal siges, når knappen trykkes (sagde «' + s.tale + '»)');
    const rul = await forsideRulning(side);
    tjek(rul.foersteUnder <= 0, hvor + ' ' + g.id + ': den første række kort skæres ' + rul.foersteUnder + ' px af forneden');
    tjek(rul.sidsteSes, hvor + ' ' + g.id + ': det sidste kort skal kunne rulles helt frem ' + JSON.stringify(rul));
    tjek(rul.navnUd.length === 0, hvor + ' ' + g.id + ': navnet stikker ud af kortet på ' + rul.navnUd.join(', '));
    await tjekKortMaerke(side, hvor + ' ' + g.id);
    await tjekLayout(side, hvor + ' ' + g.id);
    await tryk(side, 'button[aria-label="Til forsiden"]');
    await side.waitForSelector('.gruppe-knap');
  }
}

// Tilbage fra en ret: gruppen på samme rulleplads, med fokus på kortet. Lupen: «is» rammer ikke ris
async function tjekTilbageOgLup(side, hvor) {
  const g = INDEX_GRUPPER.find((x) => x.id === 'jul');
  const ret = g.retter[g.retter.length - 1];
  const kort = '.kort[data-ret="' + ret + '"]';
  await tilGruppe(side, g.id);
  await side.locator(kort).scrollIntoViewIfNeeded();
  await tryk(side, kort);
  await stille(side);
  const y = await side.evaluate(() => Math.round(scrollY));
  await tryk(side, kort);
  await side.waitForSelector('.ret h1');
  await tryk(side, 'button[aria-label="Tilbage"]');
  await side.waitForSelector(kort);
  const efter = await side.evaluate((s) => ({ y: Math.round(scrollY), fokus: document.activeElement === document.querySelector(s), hash: location.hash }), kort);
  tjek(efter.hash === '#/gruppe/' + g.id && Math.abs(efter.y - y) <= 2 && efter.fokus, hvor + ': tilbage fra retten skal stå på samme plads med fokus på kortet (' + JSON.stringify(efter) + ', før ' + y + ')');
  await tryk(side, 'button[aria-label="Til forsiden"]');
  await side.waitForSelector('.gruppe-knap');
  await tryk(side, '.forside-lup');
  await side.waitForSelector('.soeg-felt');
  tjek(await side.evaluate(() => document.activeElement === document.querySelector('.soeg-felt')), hvor + ': lupen skal give søgefeltet fokus');
  await side.keyboard.type('aftensmad');
  const aften = await side.locator('.soeg-skaerm .kort[data-ret]').count();
  const ventet = INDEX_GRUPPER.filter((x) => AFTENSMAD_GRUPPER.includes(x.id)).flatMap((x) => x.retter).length;
  tjek(aften === ventet, hvor + ': «aftensmad» skal finde ' + ventet + ' retter (fandt ' + aften + ')');
  await tjekLayout(side, hvor + ' søgningen');
  await tryk(side, 'button[aria-label="Til forsiden"]');
  await side.waitForSelector('.gruppe-knap');
}

// Hvert kort har gruppens billede i hjørnet (aria-hidden): grøn og rød cirkel kan ikke skelnes ved farveblindhed
// (UI-review 5). Mærket ligger inde i kortet og ikke oven på navnet
async function tjekKortMaerke(side, hvor) {
  const forkert = await side.evaluate((gruppeAf) => [...document.querySelectorAll('.gruppe-skaerm .kort[data-ret]')].filter((k) => {
    const m = k.querySelector('.kort-gruppe');
    const img = m && m.querySelector('img');
    if (!m || !img || m.getAttribute('aria-hidden') !== 'true' || !k.closest('[data-gruppe="' + gruppeAf[k.dataset.ret] + '"]') || !img.complete || !img.naturalWidth) return true;
    const a = m.getBoundingClientRect();
    const b = k.getBoundingClientRect();
    const r = document.createRange();
    r.selectNodeContents(k.querySelector('.kort-navn'));
    const t = r.getBoundingClientRect();
    const iKortet = a.left >= b.left && a.right <= b.right && a.top >= b.top && a.bottom <= b.bottom;
    const overNavn = a.left < t.right && t.left < a.right && a.top < t.bottom && t.top < a.bottom;
    return !iKortet || overNavn || a.width < 24;
  }).map((k) => k.dataset.ret), GRUPPE_AF);
  tjek(!forkert.length, hvor + ': hvert kort skal have gruppens billede i hjørnet (aria-hidden, mindst 24 px, inde i kortet, ikke over navnet): ' + forkert.join(', '));
}

async function venterPaa(side, fn, arg, hvor, ms = 6000) {
  try {
    await side.waitForFunction(fn, arg, { timeout: ms });
    return true;
  } catch (e) {
    tjek(false, hvor + ': ventede forgæves');
    return false;
  }
}

const h1 = (side) => side.locator('h1').first().textContent();
// Rettens navn i titlen, som skærmlæseren får det: titlen viser navnet delt (kortNavn) og aria-hidden, og hele navnet står
// i en skjult .sr-kun (review V11 og K9, 17-11)
const retTitel = (side) => side.evaluate(() => document.querySelector('#app > .ret:not([data-gammel]) h1 .sr-kun')?.textContent ?? null);

// Topbaren på et trin: hvor bred midten er, hvor fremskridtet står, om det overlapper pillen, den smalleste streg,
// og om «Trin x af y» er på én linje
async function topbarMaal(side) {
  return side.evaluate(() => {
    const r = (s) => { const e = document.querySelector(s); return e ? e.getBoundingClientRect() : null; };
    const midte = r('.topbar-midte');
    const frem = r('.fremskridt');
    const p = document.querySelector('.topbar .pille:not([hidden])');
    const pille = p ? p.getBoundingClientRect() : null;
    const nr = document.querySelector('.trin-nr');
    const linjer = nr ? Math.round(nr.getBoundingClientRect().height / parseFloat(getComputedStyle(nr).lineHeight)) : 0;
    const streger = [...document.querySelectorAll('.fremskridt > span')].map((s) => s.getBoundingClientRect().width);
    const kasse = (b) => (b ? [Math.round(b.left), Math.round(b.top), Math.round(b.right), Math.round(b.bottom)] : null);
    return {
      midte: midte ? Math.round(midte.width) : 0,
      fremX: frem ? Math.round(frem.left) : null,
      frem: kasse(frem),
      pille: kasse(pille),
      overlap: !!(frem && pille && Math.min(frem.right, pille.right) - Math.max(frem.left, pille.left) > 0.5
        && Math.min(frem.bottom, pille.bottom) - Math.max(frem.top, pille.top) > 0.5),
      mindsteStreg: streger.length ? Math.round(Math.min(...streger) * 10) / 10 : null,
      linjer,
    };
  });
}

// Konfettiens mindste afstand til færdig-skærmens overskrift og tekst (målt til selve bogstaverne, ikke hele linjens bredde)
const konfettiAfstand = (side) => side.evaluate(() => {
  const linjer = (e) => { const r = document.createRange(); r.selectNodeContents(e); return [...r.getClientRects()]; };
  const tekst = [...linjer(document.querySelector('.faerdig h1')), ...linjer(document.querySelector('.faerdig-tekst'))];
  let mindst = Infinity;
  for (const s of document.querySelectorAll('.konfetti span')) {
    const b = s.getBoundingClientRect();
    for (const t of tekst) mindst = Math.min(mindst, Math.hypot(Math.max(t.left - b.right, b.left - t.right, 0), Math.max(t.top - b.bottom, b.top - t.bottom, 0)));
  }
  return Math.round(mindst);
});

// ---------- Hele vejen med pandekager ----------
// Trinnumrene læses af opskriften: timeren er det første trin med «timer_sek», og holdet på 3 s er det sidste voksen-trin
const VEJ = 'pandekager';
const VEJ_NAVN = RETTER[VEJ].name;
const VEJ_TRIN = RETTER[VEJ].recipeInstructions;
const TIMER_NR = VEJ_TRIN.findIndex((t) => t.tumbi.timer_sek) + 1;
const HOLD_NR = VEJ_TRIN.map((t, i) => (t.tumbi.voksen === true && i < VEJ_TRIN.length - 1 ? i + 1 : 0)).reduce((a, b) => Math.max(a, b), 0);
// Skift adressen efter # i samme dokument. WebKit afviser over ca. 200 skift pr. 10 s i samme dokument (se heleVejen), og
// et afvist skift meldes som det, det er. gammel: den skærm, der står, mærkes først, for adressen skifter med det samme,
// men skærmen først ved hashchange, og så kan man vente på den nye (#app > .skaerm:not([data-gammel]))
async function gaaTil(side, h, hvor, { gammel = false } = {}) {
  const ok = await side.evaluate(({ h, gammel }) => {
    const s = document.querySelector('#app > .skaerm');
    if (gammel && s) s.dataset.gammel = '1';
    location.hash = h;
    return location.hash === h;
  }, { h, gammel });
  tjek(ok, hvor + ': WebKit afviste adresseskiftet til ' + h + ' (for mange skift i samme dokument)');
}
// Ugebåndets dagens ret sammen med en timer, med det længste navn (review L3, 15-11: e2e så aldrig «I dag»-kortet, som
// båndet har afløst i v18). Dagens ret er børnenes knap (mindst 64 px, BOERNEKNAPPER), knapperne og «Ugeplan: hold» kan ses
// uden at rulle, og på iPad og desktop ruller siden slet ikke (review F3: 1280×800 rullede 24-42 px). Dagens ret er valgt
// på forhånd, så ét tryk åbner den. Lageret ryddes bagefter
const IDAG_RET = 'floedekartofler-med-skinke-og-broccoli';
async function tjekIdagMedTimer(side, n) {
  const hvor = n + ' forside med ugebåndet og en timer';
  await side.evaluate((ret) => {
    const d = new Date();
    const dag = (d.getDay() + 6) % 7;
    const mandag = new Date(d.getFullYear(), d.getMonth(), d.getDate() - dag);
    const iso = (x) => x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0');
    const dage = [null, null, null, null, null, null, null];
    dage[dag] = { ret, af: 'rosa', n: 4 };
    localStorage.setItem('kog-uge-v1', JSON.stringify({ v: 1, uge: iso(mandag), dage, n: 4, prBarn: 1, rettet: null }));
    const nu = Date.now();
    localStorage.setItem('kog-v1', JSON.stringify({ v: 1, sidste: null, timer: { ret: 'one-pot-tomatpasta', nr: 3, sek: 900, start: nu, slut: nu + 900000 } }));
  }, IDAG_RET);
  try {
    await side.goto('about:blank');
    await side.goto(BASE + '/index.html?hurtig=1');
    if (!await venterPaa(side, () => document.querySelector('.uge-dag.idag .uge-ret') && document.querySelector('.forside-timer .pille:not([hidden])'), null, hvor)) return;
    await side.waitForFunction(() => [...document.images].every((i) => i.complete), null, { timeout: 5000 }).catch(() => {});
    await tjekLayout(side, hvor);
    await tjekForsideKnapper(side, hvor, { udenRul: n !== 'iphone' });
    const k = await side.evaluate(() => {
      const b = document.querySelector('.uge-dag.idag .uge-ret');
      return { label: b.getAttribute('aria-label'), valgt: b.classList.contains('valgt'), H: Math.round(b.getBoundingClientRect().height), side: document.documentElement.scrollHeight, vindue: innerHeight };
    });
    tjek(k.label === 'I dag laver vi ' + utenBloede(RETTER[IDAG_RET].name) && k.valgt && k.H >= 64, hvor + ': dagens ret siger retten, er valgt og er mindst 64 px høj (' + JSON.stringify(k) + ')');
    if (n !== 'iphone') tjek(k.side <= k.vindue, hvor + ': siden ruller ikke (' + k.side + ' px på ' + k.vindue + ')');
    // Review U6 og U8 (15-11): på langs står pillen til venstre for båndet i én række, ud for dagens ret (over hinanden
    // rullede 1280×720 76 px, og holdet var skåret af). På desktop måles også 1280×720: holdet kan ses uden at rulle
    if (n !== 'iphone') {
      const raekke = () => side.evaluate(() => {
        const b = (s) => document.querySelector(s).getBoundingClientRect();
        const p = b('.forside-timer .pille');
        const c = b('.uge-dag.idag .uge-ret');
        return { pilleMidt: Math.round((p.top + p.bottom) / 2), kort: [Math.round(c.top), Math.round(c.bottom)], pilleHoejre: Math.round(p.right), kortVenstre: Math.round(b('.uge-dage').left),
          hold: Math.round(b('.forside-voksen .voksen-hold').bottom), H: innerHeight };
      });
      const r = await raekke();
      tjek(r.pilleMidt > r.kort[0] && r.pilleMidt < r.kort[1] && r.pilleHoejre <= r.kortVenstre, hvor + ': pillen står til venstre for båndet i én række, ud for dagens ret (' + JSON.stringify(r) + ')');
      if (n === 'desktop') {
        const fuld = side.viewportSize();
        await side.setViewportSize({ width: 1280, height: 720 });
        await vent(150);
        const lav = await raekke();
        await side.setViewportSize(fuld);
        await vent(150);
        tjek(lav.hold <= lav.H, hvor + ' på 1280×720: «Ugeplan: hold» kan ses uden at rulle (' + JSON.stringify(lav) + ')');
      }
    }
    await foto(side, n + '-1b-forside-uge-timer');
    await tryk(side, '.uge-dag.idag .uge-ret');
    await venterPaa(side, (ret) => location.hash === '#/ret/' + ret, IDAG_RET, hvor + ': ét tryk på dagens ret åbner den');
  } finally {
    await side.evaluate(() => { localStorage.removeItem('kog-uge-v1'); localStorage.removeItem('kog-v1'); });
    await side.goto('about:blank');
    await side.goto(BASE + '/index.html?hurtig=1');
    await side.waitForSelector('.gruppe-knap');
  }
}

async function heleVejen(browser, skaerm) {
  const n = skaerm.navn;
  console.log('[' + n + '] forside → pandekager → færdig');
  const { ctx, side } = await nySide(browser, skaerm);
  await side.goto(BASE + '/index.html?hurtig=1');
  await side.waitForSelector('.gruppe-knap');
  // Første besøg: service workeren henter alle filer samtidig med siden, så billederne kan være på vej, når knapperne står der
  // («ipad forside: billeder ikke indlæst» med alle forsidens billeder, 23-10-2026 kl. 15:17). Vent, til alle er færdige
  // (også de fejlede, så tjekLayout melder et billede, der mangler)
  await side.waitForFunction(() => [...document.images].every((i) => i.complete), null, { timeout: 5000 }).catch(() => {});
  await tjekLayout(side, n + ' forside');
  await tjekForsideKnapper(side, n + ' forside', { udenRul: n !== 'iphone' });
  await tjekUndertekst(side, n + ' forside');
  // Røsts licens: forsiden siger, at stemmen er en computerstemme (før stod det kun på printet, sikkerhedsreview 20-10)
  const fod = await side.evaluate(() => document.querySelector('.forside-fod')?.textContent || '');
  tjek(fod.includes('computerstemme'), n + ': forsiden skal sige, at stemmen er en computerstemme, fandt «' + fod + '»');
  // Parentesen står på én linje (UI-review 20-10: «(Røst fra» / «Alexandra Instituttet).» på iPhone)
  const parentesLinjer = await side.evaluate(() => {
    const t = document.querySelector('.forside-fod')?.firstChild;
    if (!t || !t.textContent.includes('(')) return 0;
    const r = document.createRange();
    r.setStart(t, t.textContent.indexOf('('));
    r.setEnd(t, t.textContent.length);
    return new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size;
  });
  tjek(parentesLinjer === 1, n + ': parentesen i forsidens fod skal stå på én linje, den står på ' + parentesLinjer);
  // Versionsnummeret (js/version.js) står under linjen om stemmen, så den voksne kan se, om iPad'en har den nye udgave
  const udgave = await side.evaluate(() => {
    const p = document.querySelector('.forside-version');
    const fod = document.querySelector('.forside-fod');
    return p && { tekst: p.textContent, hoejde: Math.round(p.getBoundingClientRect().height), under: p.getBoundingClientRect().top >= fod.getBoundingClientRect().bottom - 1 };
  });
  tjek(udgave && udgave.tekst === 'Version ' + UDGAVE && udgave.hoejde > 0 && udgave.under, n + ': forsiden skal vise «Version ' + UDGAVE + '» under linjen om stemmen, fandt ' + JSON.stringify(udgave));
  await foto(side, n + '-1-forside');
  await tjekIdagMedTimer(side, n);
  await tjekGruppeTryk(side, n + ' forside');
  await tjekTilbageOgLup(side, n);

  // Gruppen med pandekager: kortene i samme række er lige høje (før var «Kødsovs med spaghetti» højere end naboerne)
  await tryk(side, '.gruppe-knap[data-gruppe="' + GRUPPE_AF[VEJ] + '"]');
  await side.waitForSelector('.kort[data-ret="' + VEJ + '"]');
  await side.waitForFunction(() => [...document.images].every((i) => i.complete), null, { timeout: 5000 }).catch(() => {});
  const raekker = await side.evaluate(() => {
    const r = {};
    for (const k of document.querySelectorAll('.kort[data-ret]')) {
      const b = k.getBoundingClientRect();
      (r[Math.round(b.top)] = r[Math.round(b.top)] || []).push(Math.round(b.height));
    }
    return Object.values(r);
  });
  tjek(raekker.every((h) => Math.max(...h) - Math.min(...h) <= 1), n + ': kortene i en række skal være lige høje: ' + JSON.stringify(raekker));
  const rul = await forsideRulning(side);
  tjek(rul.kig == null || rul.kig >= KIG_MIN, n + ': næste række i gruppen kigger kun ' + rul.kig + ' px frem (mindst ' + KIG_MIN + ')');
  maal.push(n + ' gruppen: ' + rul.kort + ' kort, ' + rul.iFoersteRaekke + ' i første række, rullet ' + rul.rullet + ' px for at nå det sidste');
  if (n === 'desktop') {
    // U16: med mus skal et kort ændre sig, når musen står over det
    const skygge = () => side.evaluate((id) => getComputedStyle(document.querySelector('.kort[data-ret="' + id + '"]')).boxShadow, VEJ);
    const foer = await skygge();
    await side.hover('.kort[data-ret="' + VEJ + '"]');
    await vent(200);
    const over = await skygge();
    await side.mouse.move(0, 0);
    await vent(200);
    tjek(foer !== over, n + ': et kort skal ændre sig, når musen står over det (skygge ' + foer + ')');
  }
  await foto(side, n + '-1-gruppe');

  // Første tryk siger navnet, andet åbner
  await tryk(side, '.kort[data-ret="pandekager"]');
  tjek(await side.locator('.kort.valgt[data-ret="pandekager"]').count() === 1, n + ': første tryk skal markere kortet');
  // U14: den farvede cirkel bag billedet må ikke forsvinde i det gule, valgte kort (før var de samme farve)
  await vent(300); // kortets baggrund skifter med en overgang på .15 s
  const cirkel = await side.evaluate(() => {
    const lum = (farve) => {
      const [r, g, b] = farve.match(/[\d.]+/g).slice(0, 3).map((v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const kort = document.querySelector('.kort.valgt');
    const cs = getComputedStyle(kort.querySelector('.kort-billede'));
    const [a, b] = [lum(cs.backgroundColor), lum(getComputedStyle(kort).backgroundColor)];
    return { kontrast: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05), kant: cs.boxShadow.includes('inset') || parseFloat(cs.borderTopWidth) >= 2 };
  });
  tjek(cirkel.kontrast >= 1.5 || cirkel.kant, n + ': cirklen bag billedet skal kunne ses på det valgte kort (kontrast ' + cirkel.kontrast.toFixed(2) + ', ingen kant)');
  tjek((await sidsteTale(side)).startsWith(VEJ_NAVN), n + ': første tryk skal sige navnet');
  const stemme = await side.evaluate(() => window.__tale[window.__tale.length - 1]);
  tjek(stemme.fil === VEJ + '/valgt.mp3', n + ': oplæsningen skal være Røst-filen ' + VEJ + '/valgt.mp3, fik ' + JSON.stringify(stemme));
  if (n === 'ipad') await foto(side, n + '-2-forside-valgt');
  // Kan lydfilen ikke spilles (fx uden net, før den er gemt), læser iPad-stemmen samme tekst på dansk
  await side.evaluate(() => { window.__lydFejl = true; });
  const taleFoer = await side.evaluate(() => window.__tale.length);
  await tryk(side, '.kort[data-ret="pandekager"]');
  await side.waitForSelector('.ret h1');
  await vent(50);
  const reserve = await side.evaluate((i) => { window.__lydFejl = false; return window.__tale[i] || {}; }, taleFoer);
  tjek(reserve.lang === 'da-DK' && reserve.stemme === 'da-DK' && reserve.tekst === LYD_TEKSTER[VEJ + '/navn.mp3'],
    n + ': uden lydfilen skal iPad-stemmen (da-DK, dansk stemme) sige «' + LYD_TEKSTER[VEJ + '/navn.mp3'] + '», fik ' + JSON.stringify(reserve));
  // Bagefter siges det én gang, at retten laves med en voksen (pandekager: kun varme), og ikke på hvert trin (Jimmy 21-10-2026)
  const VOKSEN_START = LYD_TEKSTER['faelles/voksen-start-varme.mp3'];
  await venterPaa(side, (i) => window.__tale.length >= i + 2, taleFoer, n + ': voksen-replikken efter navnet');
  await vent(200);
  const aabning = await side.evaluate((i) => window.__tale.slice(i).map((x) => x.tekst), taleFoer);
  tjek(aabning.length === 2 && aabning[1] === VOKSEN_START, n + ': når retten åbnes, siges navnet og så én gang «' + VOKSEN_START + '», fik ' + JSON.stringify(aabning));
  const advarsel = await side.evaluate(() => {
    const a = document.querySelector('.ret .start-advarsel');
    return a ? { tekst: a.textContent, trekanter: a.querySelectorAll('.trekant').length } : null;
  });
  tjek(advarsel && advarsel.trekanter === 1 && /voksen/.test(advarsel.tekst), n + ': retten skal vise én trekant (varme) og «Sammen med en voksen» øverst, fik ' + JSON.stringify(advarsel));
  tjek(await retTitel(side) === utenBloede(VEJ_NAVN), n + ': retten skal hedde ' + VEJ_NAVN);
  tjek(await side.locator('.ingr').count() === RETTER.pandekager.recipeIngredient.length, n + ': alle ingredienser skal vises');
  // Start (og print) skal kunne ses uden at rulle på alle skærme. På iPhone står bunden fast (før skulle man rulle)
  await tjekLayout(side, n + ' ret', { knapperSes: true });
  if (n === 'desktop') {
    const skygge = () => side.evaluate(() => getComputedStyle(document.querySelector('.ret .start')).boxShadow);
    const foer = await skygge();
    await side.hover('.ret .start');
    await vent(200);
    const over = await skygge();
    await side.mouse.move(0, 0);
    await vent(200);
    tjek(foer !== over, n + ' ret: Start skal ændre sig, når musen står over den (skygge ' + foer + ')');
  }
  // U15: den voksne skal kunne læse ingredienserne på armslængde
  const navne = await skrift(side, '.ingr-navn');
  tjek(navne.px >= 18 && navne.kontrast >= 10, n + ' ret: ingrediensnavnene skal være mindst 18 px og mørke (' + navne.px + ' px, kontrast ' + navne.kontrast + ':1)');
  if (n === 'ipad') {
    const ikonBredde = await side.evaluate(() => document.querySelector('.ingr-ikon').getBoundingClientRect().width);
    tjek(ikonBredde >= 72, n + ' ret: ingrediensikonerne skal være mindst 72 px (' + Math.round(ikonBredde) + ')');
  }
  await foto(side, n + '-3-ret');
  await tryk(side, '.ingr');
  tjek(await sidsteTale(side) === tilTale(RETTER.pandekager.recipeIngredient[0]), n + ': tryk på en ingrediens læser den op');
  // «Læs op» læser skærmen: navnet og så «Sammen med en voksen» (code review 21-10 fund 6: før kun navnet)
  const foerLaesOp = await side.evaluate(() => window.__tale.length);
  await tryk(side, '.ret-titel .stor-rund');
  await venterPaa(side, (i) => window.__tale.length >= i + 2, foerLaesOp, n + ': «Læs op» på retten skal sige to replikker');
  const laesOp = await side.evaluate((i) => window.__tale.slice(i).map((x) => x.fil), foerLaesOp);
  tjek(JSON.stringify(laesOp) === JSON.stringify([VEJ + '/navn.mp3', 'faelles/voksen-start-varme.mp3']),
    n + ': «Læs op» på retten skal sige navnet og så voksen-replikken, fik ' + JSON.stringify(laesOp));

  // Trinene
  await tryk(side, '.start');
  const trin = VEJ_TRIN;
  let fremUdenTimer = null; // fremskridtets x på trinnet før timeren: det må ikke flytte sig, når pillen kommer
  for (let i = 0; i < trin.length; i++) {
    const nr = i + 1;
    const t = trin[i];
    await side.waitForFunction((x) => location.hash === '#/ret/pandekager/trin/' + x, nr, { timeout: 5000 }).catch(() => {});
    tjek(await h1(side) === t.text, n + ' trin ' + nr + ': teksten skal være «' + t.text + '», var «' + (await h1(side)) + '»');
    const voksen = t.tumbi.voksen === true;
    tjek(await sidsteTale(side) === tilTale(t.text), n + ' trin ' + nr + ': trykket læser trinnet op (også et voksen-trin: kun teksten)');
    // Også efter et voksen-hold (holdet lykkes uden et tryk) skal det være Røst-filen: ét fælles lydelement, der blev
    // låst op ved første tryk. Før afviste iPad'en play() på et nyt element, og reserven var heller ikke låst op
    const lydNu = await side.evaluate(() => ({ fil: (window.__tale[window.__tale.length - 1] || {}).fil, afvist: window.__lydAfvist, elementer: window.__lydElementer }));
    tjek(lydNu.fil === 'pandekager/' + nr + '.mp3' && lydNu.afvist === 0 && lydNu.elementer === 1,
      n + ' trin ' + nr + ': oplæsningen skal være Røst-filen pandekager/' + nr + '.mp3 fra ét lydelement, fik ' + JSON.stringify(lydNu));
    tjek((await side.locator('.voksen-trekant').count() === 1) === voksen, n + ' trin ' + nr + ': advarselstrekanten skal ' + (voksen ? '' : 'ikke ') + 'vises');
    // Tilbage og Næste skal kunne ses uden at rulle på alle skærme, også iPhone (på retten må man rulle til Start)
    await tjekLayout(side, n + ' trin ' + nr, { knapperSes: true });
    if ([1, 3, TIMER_NR + 1, trin.length].includes(nr)) await foto(side, n + '-4-trin-' + nr);
    if (nr === TIMER_NR - 1) fremUdenTimer = (await topbarMaal(side)).fremX;

    if (nr === TIMER_NR) {
      // Timeren: start, gå videre, se pillen, vent på slut, gå tilbage, kvittér
      tjek((await side.locator('.timer-start').textContent()).includes(formaterTid(HURTIG_SEK)), n + ': ?hurtig=1 skal give en timer på ' + formaterTid(HURTIG_SEK));
      await tryk(side, '.timer-start');
      tjek(await side.locator('.timer-ring').isVisible(), n + ': timer-ringen skal vises');
      tjek(await side.evaluate(() => window.__laas.anmodet) === 1, n + ': timeren skal holde skærmen tændt (wakeLock)');
      if (n === 'ipad') await foto(side, n + '-5-timer');
      // Er timer-trinnet et voksen-trin (pandekagen på panden), går man videre med et hold
      if (voksen) await hold(side, '.naeste', 2300);
      else await tryk(side, '.naeste');
      await side.waitForFunction((x) => location.hash.endsWith('/trin/' + x), TIMER_NR + 1);
      tjek(await side.locator('.pille:not([hidden])').count() === 1, n + ': timer-pillen skal vises på næste trin');
      const fremKoerer = (await topbarMaal(side)).fremX;
      await venterPaa(side, () => !!document.querySelector('.pille.faerdig'), null, n + ': pillen skal vise, at tiden er gået');
      const lyd = await side.evaluate(() => ({ toner: window.__toner, laas: window.__laas }));
      tjek(lyd.toner >= 3, n + ': der skal spilles tre toner ved slut (fik ' + lyd.toner + ')');
      tjek(lyd.laas.sluppet === 1 && lyd.laas.aktive === 0, n + ': wakeLock skal slippes, når timeren er slut ' + JSON.stringify(lyd.laas));
      // «Tiden er gået» i topbaren må ikke klemme fremskridtet (iPhone: midten var 61 px, og stregerne lå under pillen)
      const top = await topbarMaal(side);
      tjek(top.midte >= 140, n + ': topbarens midte med en færdig timer er kun ' + top.midte + ' px bred');
      tjek(top.pille !== null && !top.overlap, n + ': fremskridtet løber ind under pillen (fremskridt ' + top.frem + ', pille ' + top.pille + ')');
      tjek(top.linjer === 1, n + ': «Trin ' + (TIMER_NR + 1) + ' af ' + trin.length + '» skal stå på én linje med en færdig timer (' + top.linjer + ' linjer)');
      // Fremskridtet må ikke hoppe vandret efter pillens bredde (iPad: x 320 → 248 → 200). iPhone har ikke plads til at stå stille.
      const xer = [fremUdenTimer, fremKoerer, top.fremX];
      if (n === 'iphone') maal.push(n + ': fremskridtets x uden timer, med timer og færdig: ' + xer.join(', '));
      else tjek(Math.max(...xer) - Math.min(...xer) <= 1, n + ': fremskridtet flytter sig, når timer-pillen kommer (x uden timer, med timer og færdig: ' + xer.join(', ') + ')');
      await foto(side, n + '-6-pille-faerdig');
      await tryk(side, '.pille', PULSERER);
      await side.waitForFunction((x) => location.hash.endsWith('/trin/' + x), TIMER_NR);
      tjek(await side.locator('.timer.faerdig').count() === 1, n + ': trinnet skal vise, at tiden er gået');
      // Ringen pulserer (scale 1.06), når tiden er gået, og ingen forfader må skære den af. Før ramte færdig-skærmens
      // .faerdig { overflow: hidden } også .timer.faerdig, så ringen blev klippet flad foroven og forneden
      const klippet = await side.evaluate(() => {
        const ring = document.querySelector('.timer.faerdig .timer-ring');
        const r = ring.getBoundingClientRect();
        const halv = ring.offsetWidth * 1.06 / 2;
        const [cx, cy] = [r.left + r.width / 2, r.top + r.height / 2];
        const ud = [];
        for (let e = ring.parentElement; e && e !== document.body; e = e.parentElement) {
          const cs = getComputedStyle(e);
          if (cs.overflowX === 'visible' && cs.overflowY === 'visible') continue;
          const a = e.getBoundingClientRect();
          if (cx - halv < a.left - 0.5 || cx + halv > a.right + 0.5 || cy - halv < a.top - 0.5 || cy + halv > a.bottom + 0.5) ud.push(e.className + ' (overflow ' + cs.overflow + ')');
        }
        return ud;
      });
      tjek(!klippet.length, n + ': den pulserende ring skæres af ' + klippet.join(', '));
      await tryk(side, '.timer.faerdig .knap.primaer');
      tjek(await side.locator('.timer-start').count() === 1, n + ': «Ok» slår timeren fra');
      tjek(await side.locator('.pille:not([hidden])').count() === 0, n + ': pillen forsvinder efter «Ok»');
      const gemt = await side.evaluate(() => JSON.parse(localStorage.getItem('kog-v1')));
      tjek(gemt && gemt.v === 1 && gemt.timer === null && Object.keys(gemt).sort().join() === 'sidste,timer,v', n + ': localStorage «kog-v1» skal kun have v, sidste og timer: ' + JSON.stringify(gemt));
    }

    if (nr === trin.length) {
      tjek((await side.locator('.naeste').textContent()).includes('Færdig'), n + ': sidste trin har «Færdig»');
      await tryk(side, '.naeste');
    } else if (voksen) {
      // Et kort tryk må ikke komme forbi en voksen-opgave
      const skygge = () => side.locator('.naeste').first().evaluate((b) => getComputedStyle(b).boxShadow);
      const skyggeFoer = await skygge();
      const taleFoerKort = await side.evaluate(() => window.__tale.length);
      await tryk(side, '.naeste');
      await vent(150);
      tjek(side.url().endsWith('/trin/' + nr), n + ' trin ' + nr + ': et kort tryk må ikke gå videre ved voksen-hjælp');
      // Før sagde hvert kort tryk «Hent en voksen. Den voksne holder knappen inde.» (Jimmy 21-10-2026: irriterende)
      tjek(await side.evaluate(() => window.__tale.length) === taleFoerKort, n + ' trin ' + nr + ': et kort tryk må ikke sige noget');
      tjek(await side.locator('.voksen-trekant.vipper').count() === 1, n + ' trin ' + nr + ': et kort tryk skal få trekanten til at vippe');
      // … og det skal kunne ses: knappen får en ring (før var skærmen den samme før og efter trykket)
      tjek(await skygge() !== skyggeFoer, n + ' trin ' + nr + ': et kort tryk på «Næste» skal kunne ses (knappen ændrede sig ikke)');
      // Det sidste voksen-trin holdes i 3 s: klikket ved slip kommer efter appens spærre, så kun blokerTilSlip (hold.js) kan sluge det
      await hold(side, '.naeste', nr === HOLD_NR ? 3000 : 2300);
      if (nr === HOLD_NR) {
        await vent(300);
        tjek(side.url().endsWith('/trin/' + (nr + 1)), n + ' trin ' + nr + ': et hold på 3 s må kun gå ét trin frem (adressen er ' + side.url() + ')');
      }
    } else {
      await tryk(side, '.naeste');
    }
  }
  await side.waitForSelector('.faerdig h1');
  tjek(await h1(side) === 'Færdig!', n + ': færdig-skærmen');
  tjek((await sidsteTale(side)).startsWith('Færdig!'), n + ': færdig-skærmen siger «Færdig!»');
  // Teksten nævner ikke retten: et navn med stort forbogstav blev skrevet med små bogstaver midt i sætningen («Velbekomme med …»)
  const faerdigTekst = await side.evaluate(() => document.querySelector('.faerdig-tekst').textContent);
  tjek(faerdigTekst === 'Godt gået. Velbekomme!', n + ': færdig-teksten skal være «Godt gået. Velbekomme!» (fandt «' + faerdigTekst + '»)');
  await tjekLayout(side, n + ' færdig');
  await vent(2800); // konfettien er landet
  // Konfettien må ikke ligge oven på tekst og knapper: hvor de overlapper, skal teksten være øverst.
  // pointer-events slås til på stykkerne (kun her), så elementFromPoint kan se, hvad der er tegnet øverst.
  const daekket = await side.evaluate(() => {
    const stykker = [...document.querySelectorAll('.konfetti span')];
    for (const s of stykker) s.style.pointerEvents = 'auto';
    const ud = [];
    for (const m of document.querySelectorAll('.faerdig h1, .faerdig-tekst, .faerdig .knap')) {
      const a = m.getBoundingClientRect();
      for (const s of stykker) {
        const b = s.getBoundingClientRect();
        const x1 = Math.max(a.left, b.left); const x2 = Math.min(a.right, b.right);
        const y1 = Math.max(a.top, b.top); const y2 = Math.min(a.bottom, b.bottom);
        if (x2 - x1 < 2 || y2 - y1 < 2) continue;
        const oeverst = document.elementFromPoint((x1 + x2) / 2, (y1 + y2) / 2);
        if (oeverst === s) ud.push((m.className || m.tagName.toLowerCase()) + ' ved ' + Math.round(x1) + ',' + Math.round(y1));
      }
    }
    for (const s of stykker) s.style.pointerEvents = '';
    return ud;
  });
  tjek(!daekket.length, n + ': konfetti ligger oven på teksten på færdig-skærmen: ' + daekket.join(', '));
  // … og den holder afstand til overskriften og teksten
  const afstand = await konfettiAfstand(side);
  tjek(afstand >= 16, n + ': konfettien skal holde mindst 16 px fra overskriften og teksten (nærmeste: ' + afstand + ' px)');
  await foto(side, n + '-7-faerdig');
  await tryk(side, '.faerdig .knap.primaer');
  await side.waitForSelector('.gruppe-knap');
  tjek(side.fejl.length === 0, n + ' (hele vejen): ' + side.fejl.join(' | '));

  // Alle trin i alle retter (direkte adresse)
  console.log('[' + n + '] alle trin i ' + GENNEMGAA.length + ' af ' + index.length + ' retter');
  // Et billede, der ses første gang (fx et nyt verbum), kan stadig være på vej, når overskriften står der:
  // «boller trin 11: billeder ikke indlæst: grafik/verbum-pensle.svg» kom i én af to kørsler. Vent, til alle er færdige
  // (også de fejlede, så tjekLayout melder et billede, der mangler)
  const billederFaerdige = () => side.waitForFunction(() => [...document.images].every((i) => i.complete), null, { timeout: 5000 }).catch(() => {});
  // WebKit afviser adresseskift ud over ca. 200 pr. 10 s i samme dokument («Excessive navigation attempts blocked.»,
  // målt 18-10-2026). Alle trin i alle retter er over 200 skift, og så stod «havregrynskugler trin 11» aldrig frem.
  // Hver ret åbnes derfor i et nyt dokument, hvilket nulstiller tælleren. Omvejen over about:blank er nødvendig, fordi goto
  // til en adresse, der kun skifter efter #, bliver i samme dokument. Et afvist skift meldes som det, det er (gaaTil)
  for (const id of GENNEMGAA) {
    await side.goto('about:blank');
    await side.goto(BASE + '/index.html?hurtig=1#/ret/' + id);
    await side.waitForFunction((x) => document.querySelector('.ret h1 .sr-kun')?.textContent === x, utenBloede(RETTER[id].name));
    await billederFaerdige();
    await tjekLayout(side, n + ' ' + id + ' ret', { knapperSes: true });
    await retHoved(side, n + ' ' + id + ' ret');
    if (n !== 'ipad' && id === 'koedsovs') await foto(side, n + '-8-ret-koedsovs');
    for (let i = 0; i < RETTER[id].recipeInstructions.length; i++) {
      const t = RETTER[id].recipeInstructions[i];
      await gaaTil(side, '#/ret/' + id + '/trin/' + (i + 1), n + ' ' + id + ' trin ' + (i + 1));
      await side.waitForFunction((x) => document.querySelector('.trin h1') && document.querySelector('.trin h1').textContent === x, t.text, { timeout: 5000 })
        .catch(() => tjek(false, n + ' ' + id + ' trin ' + (i + 1) + ': viste ikke «' + t.text + '»'));
      await billederFaerdige();
      await tjekLayout(side, n + ' ' + id + ' trin ' + (i + 1), { knapperSes: true });
      await tjekVerbum(side, n + ' ' + id + ' trin ' + (i + 1));
      if (n === 'iphone' && id === 'chorizo-pasta' && i === 10) await foto(side, n + '-9-chorizo-trin-11');
      if (n === 'ipad' && id === 'boller' && i === 6) await foto(side, n + '-9-boller-trin-7');
    }
    // Tilbage på retten efter det sidste trin står «Fortsæt ved trin N» i bunden: hovedet ses stadig
    await gaaTil(side, '#/ret/' + id, n + ' ' + id + ' ret med Fortsæt');
    await side.waitForSelector('.ret .fortsaet', { timeout: 5000 }).catch(() => tjek(false, n + ' ' + id + ': retten skal vise «Fortsæt» efter det sidste trin'));
    await billederFaerdige();
    await tjekLayout(side, n + ' ' + id + ' ret med Fortsæt', { knapperSes: true });
    await retHoved(side, n + ' ' + id + ' ret med Fortsæt');
  }
  tjek(side.fejl.length === 0, n + ' (alle retter): ' + side.fejl.join(' | '));

  // Service workeren må kun lave «kog-»-caches
  if (n === 'ipad') {
    const sw = await side.evaluate(async () => {
      if (!('serviceWorker' in navigator) || !window.caches) return { mangler: true };
      const reg = await Promise.race([navigator.serviceWorker.ready, new Promise((r) => setTimeout(() => r(null), 8000))]);
      for (let i = 0; i < 40; i++) {
        const k = await caches.keys();
        if (k.length) {
          const c = await caches.open(k[0]);
          return { scope: reg && reg.scope, noegler: k, filer: (await c.keys()).length };
        }
        await new Promise((r) => setTimeout(r, 250));
      }
      return { scope: reg && reg.scope, noegler: [], filer: 0 };
    });
    if (sw.mangler) maal.push(n + ': denne WebKit har ingen service worker/Cache API — sw.js er kun testet i node (test-sw.js)');
    else {
      tjek(sw.scope === BASE + '/', n + ': service workerens scope skal være appens mappe, var ' + sw.scope);
      tjek(sw.noegler.length === 1 && sw.noegler[0].startsWith('kog-'), n + ': kun én cache, og den starter med «kog-»: ' + sw.noegler.join(', '));
      tjek(sw.filer > 60, n + ': service workeren skal have gemt appens filer (fik ' + sw.filer + ')');
      // Safari beder om lyd i bidder (Range). Service workeren svarer med bidden (206) og gemmer hele filen
      const fil = VEJ + '/valgt.mp3';
      const bid = await side.evaluate(async (fil) => {
        if (!navigator.serviceWorker.controller) return { styret: false };
        const r = await fetch('lyd/' + fil, { headers: { Range: 'bytes=0-1' } });
        const ud = { styret: true, status: r.status, omraade: r.headers.get('Content-Range'), laengde: (await r.arrayBuffer()).byteLength, gemt: 0, cache: null };
        for (let i = 0; i < 20 && !ud.gemt; i++) {
          // Lyden ligger i sin egen cache («kog-lyd-…»), som en ny udgave af appen ikke sletter
          ud.cache = (await caches.keys()).find((k) => k.startsWith('kog-lyd-')) || null;
          const gemt = ud.cache && await (await caches.open(ud.cache)).match('lyd/' + fil);
          if (gemt) ud.gemt = (await gemt.arrayBuffer()).byteLength;
          else await new Promise((v) => setTimeout(v, 100));
        }
        return ud;
      }, fil);
      const stoerrelse = fs.existsSync(path.join(ROD, 'lyd', fil)) ? fs.statSync(path.join(ROD, 'lyd', fil)).size : -1;
      if (!bid.styret) maal.push(n + ': siden var ikke styret af service workeren, så lydens bidder (Range) er kun testet i node');
      else {
        tjek(bid.status === 206 && bid.omraade === 'bytes 0-1/' + stoerrelse && bid.laengde === 2,
          n + ': lyd med Range: bytes=0-1 skal give 206 og bytes 0-1/' + stoerrelse + ', fik ' + JSON.stringify(bid));
        tjek(bid.gemt === stoerrelse, n + ': hele lydfilen (' + stoerrelse + ' bytes) skal være gemt i «kog-lyd-…», fik ' + bid.gemt + ' i ' + bid.cache);
      }
    }
  }
  await ctx.close();
}

// Trin-ikonerne på print-siden: står de i én lige kolonne, og er der plads til nummeret foran?
async function trinKolonne(side) {
  return side.evaluate(() => {
    const x = [...document.querySelectorAll('ol.trin > li')].map((li) => li.querySelector('.trin-ikon').getBoundingClientRect().left - li.getBoundingClientRect().left);
    return { spredning: Math.round(Math.max(...x) - Math.min(...x)), foran: Math.round(Math.min(...x)) };
  });
}

// ---------- Print ----------
// Fodens tekst og de datoer i den, der står på mere end én linje. Før brød «(22-10-2026)» efter bindestregen (UI-review 2, 23-10)
const fodDatoer = (side) => side.evaluate(() => {
  const f = document.querySelector('.fod');
  const delt = [];
  const w = document.createTreeWalker(f, NodeFilter.SHOW_TEXT);
  for (let t; (t = w.nextNode());) {
    for (const m of t.data.matchAll(/\d{1,2}-\d{1,2}-\d{4}/g)) {
      const r = document.createRange();
      r.setStart(t, m.index);
      r.setEnd(t, m.index + m[0].length);
      if (new Set([...r.getClientRects()].filter((x) => x.width > 0).map((x) => Math.round(x.top))).size > 1) delt.push(m[0]);
    }
  }
  return { tekst: f.textContent, delt };
});

async function print(browser, skaerm) {
  const n = skaerm.navn;
  console.log('[' + n + '] print af ' + GENNEMGAA.length + ' af ' + index.length + ' retter');
  const { ctx, side } = await nySide(browser, skaerm);
  for (const id of GENNEMGAA) {
    const r = RETTER[id];
    await side.goto(BASE + '/print.html?ret=' + id);
    await side.waitForSelector('ol.trin li');
    tjek(await h1(side) === r.name, n + ' print ' + id + ': titlen');
    tjek(await side.locator('ol.trin > li').count() === r.recipeInstructions.length, n + ' print ' + id + ': alle trin');
    // Det sidste trin og foden står i blokken .slut, som ikke deles over to sider (Safari kender ikke break-before: avoid).
    // Nummereringen fortsætter i blokkens liste, og hvert trin står én gang og i opskriftens rækkefølge
    const slut = await side.evaluate(() => {
      const s = document.querySelector('.fremgang > .slut');
      const lister = [...document.querySelectorAll('.fremgang ol.trin')];
      return {
        findes: !!s,
        brud: s ? getComputedStyle(s).breakInside : null,
        fod: !!(s && s.lastElementChild && s.lastElementChild.matches('footer.fod')),
        lister: lister.map((ol) => ({ i: ol.children.length, iSlut: !!ol.closest('.slut'), nulstil: getComputedStyle(ol).counterReset })),
        tekster: lister.flatMap((ol) => [...ol.children].map((li) => li.querySelector('.trin-tekst > span').textContent)),
      };
    });
    const antal = r.recipeInstructions.length;
    tjek(slut.findes && slut.fod && slut.brud === 'avoid', n + ' print ' + id + ': det sidste trin og foden skal stå i én blok med break-inside: avoid ' + JSON.stringify({ findes: slut.findes, fod: slut.fod, brud: slut.brud }));
    tjek(slut.lister.length === 2 && slut.lister[0].i === antal - 1 && !slut.lister[0].iSlut && slut.lister[1].i === 1 && slut.lister[1].iSlut,
      n + ' print ' + id + ': trin 1-' + (antal - 1) + ' i den første liste og trin ' + antal + ' alene i blokken ' + JSON.stringify(slut.lister));
    tjek(slut.lister.length === 2 && /^trin 0$|^trin$/.test(slut.lister[0].nulstil) && slut.lister[1].nulstil === 'trin ' + (antal - 1),
      n + ' print ' + id + ': blokkens liste skal fortsætte nummereringen ved ' + antal + ' (counter-reset ' + slut.lister.map((l) => l.nulstil).join(' / ') + ')');
    tjek(slut.tekster.join('|') === r.recipeInstructions.map((t) => t.text).join('|'), n + ' print ' + id + ': trinene skal stå én gang og i opskriftens rækkefølge');
    tjek(await side.locator('ul.tjek > li').count() === r.recipeIngredient.length, n + ' print ' + id + ': alle ingredienser');
    tjek(await side.locator('ol.trin img.trin-ikon').count() === r.recipeInstructions.length, n + ' print ' + id + ': et verbum-ikon pr. trin');
    const voksen = r.recipeInstructions.filter((t) => t.tumbi.voksen === true).length;
    tjek(await side.locator('ol.trin > li.voksen').count() === voksen, n + ' print ' + id + ': voksen-trinene er mærket');
    tjek((await side.locator('.fod').textContent()).includes('Tjek selv pakkerne for allergener'), n + ' print ' + id + ': allergen-linjen');
    tjek((await side.locator('.fod').textContent()).includes('Stemmen er en computerstemme (Røst fra Alexandra Instituttet).'), n + ' print ' + id + ': oplysningen om stemmen');
    tjek((await side.locator('.fod').textContent()).includes('Version ' + UDGAVE), n + ' print ' + id + ': versionsnummeret i foden');
    // Printet viser ikke pris og grønt, så foden nævner dem ikke (noten står i «tumbi.ugeplan_kilde»; UI-review 2, 23-10)
    const fod = await fodDatoer(side);
    const prisOrd = fod.tekst.match(/(?<!\p{L})(?:\p{L}*pris|365\s?discount|grønt(?!sag))/iu); // samme regel som test-opskrifter.js
    tjek(!prisOrd, n + ' print ' + id + ': foden nævner ikke pris og grønt (fandt «' + (prisOrd && prisOrd[0]) + '»)');
    tjek(!fod.delt.length, n + ' print ' + id + ': datoen i foden står på én linje (delt: ' + fod.delt.join(', ') + ')');
    tjek((await side.locator('.ikke-afproevet').count() === 1) === !r.tumbi.afproevet, n + ' print ' + id + ': «Ikke afprøvet»');
    await tjekLayout(side, n + ' print ' + id);
    const smaat = await skrift(side, '.note, .maerke, .fod');
    tjek(smaat.px >= 15, n + ' print ' + id + ': noter, mærker og fod skal være mindst 15 px på skærmen (' + smaat.px + ' px)');
    const kol = await trinKolonne(side);
    tjek(kol.spredning <= 1, n + ' print ' + id + ': trin-ikonerne skal stå i én lige kolonne (de rykker ' + kol.spredning + ' px)');
    tjek(kol.foran >= 18, n + ' print ' + id + ': trinnummeret skal have plads foran ikonet (' + kol.foran + ' px)');
    if (n === 'desktop') {
      // Printvisning på A4-bredde: 210 mm minus 2 × 14 mm margen = 182 mm ≈ 688 px
      await side.setViewportSize({ width: 688, height: 1000 });
      await side.emulateMedia({ media: 'print' });
      const kp = await trinKolonne(side);
      tjek(kp.spredning <= 1, 'printvisning ' + id + ': trin-ikonerne skal stå i én lige kolonne (de rykker ' + kp.spredning + ' px)');
      tjek(kp.foran >= 14, 'printvisning ' + id + ': trinnummeret skal have plads foran ikonet (' + kp.foran + ' px)');
      const fp = await fodDatoer(side);
      tjek(!fp.delt.length, 'printvisning ' + id + ': datoen i foden står på én linje (delt: ' + fp.delt.join(', ') + ')');
      await foto(side, 'print-' + id, { fullPage: true });
      const a4 = await side.evaluate(() => document.documentElement.scrollHeight);
      console.log('  print ' + id + ': ' + a4 + ' px høj i printvisning (688 px bred)');
      await side.emulateMedia({ media: 'screen' });
      await side.setViewportSize(skaerm.viewport);
    } else if (id === 'boller') {
      await foto(side, n + '-print-boller');
    }
  }
  tjek(side.fejl.length === 0, n + ' (print): ' + side.fejl.join(' | '));

  // Print-knappen på retten skal holdes inde
  if (n === 'desktop') {
    await side.goto(BASE + '/index.html#/ret/boller');
    await side.waitForSelector('.print-knap');
    await tryk(side, '.print-knap');
    await vent(200);
    tjek(!side.url().includes('print.html'), n + ': et kort tryk på print må ikke åbne printet');
    await hold(side, '.print-knap');
    await side.waitForURL(/print\.html\?ret=boller$/, { timeout: 5000 }).catch(() => tjek(false, n + ': hold på print skal åbne print.html?ret=boller'));
  }
  await ctx.close();
}

// ---------- Tastatur (desktop) ----------
async function tastatur(browser, skaerm) {
  console.log('[' + skaerm.navn + '] tastatur');
  const { ctx, side } = await nySide(browser, skaerm);
  await side.goto(BASE + '/index.html?hurtig=1');
  await side.waitForSelector('.gruppe-knap');
  let fundet = false;
  for (let i = 0; i < 6 && !fundet; i++) {
    await side.keyboard.press('Tab');
    fundet = await side.evaluate(() => document.activeElement && document.activeElement.classList.contains('gruppe-knap'));
  }
  tjek(fundet, 'tastatur: Tab skal nå den første billedknap');
  await vent(SPAERRE);
  await side.keyboard.press('Enter');
  await side.waitForSelector('.gruppe-skaerm .kort[data-ret]', { timeout: 5000 }).catch(() => tjek(false, 'tastatur: Enter på billedknappen skal åbne gruppen'));
  fundet = false;
  for (let i = 0; i < 6 && !fundet; i++) {
    await side.keyboard.press('Tab');
    fundet = await side.evaluate(() => document.activeElement && document.activeElement.classList.contains('kort'));
  }
  tjek(fundet, 'tastatur: Tab skal nå det første kort i gruppen');
  const ring = await side.evaluate(() => { const s = getComputedStyle(document.activeElement); return { stil: s.outlineStyle, bredde: parseFloat(s.outlineWidth) }; });
  tjek(ring.stil !== 'none' && ring.bredde >= 3, 'tastatur: fokus skal kunne ses (outline ' + JSON.stringify(ring) + ')');
  await foto(side, 'desktop-tastatur-fokus');
  // Skærmen tegnes igen, når opskrifterne er hentet, og appen sluger tryk i 350 ms efter hver tegning:
  // uden pausen her blev første Enter slugt, og andet Enter markerede kun kortet
  await vent(SPAERRE);
  await side.keyboard.press('Enter');
  tjek(await side.locator('.kort.valgt').count() === 1, 'tastatur: første Enter skal markere kortet');
  await vent(SPAERRE);
  await side.keyboard.press('Enter');
  await side.waitForSelector('.ret h1', { timeout: 5000 });
  await side.focus('.start');
  await vent(SPAERRE);
  await side.keyboard.press('Enter');
  await side.waitForFunction(() => location.hash.endsWith('/trin/1'));
  await vent(SPAERRE);
  await side.keyboard.press('ArrowRight');
  await side.waitForFunction(() => location.hash.endsWith('/trin/2')).catch(() => tjek(false, 'tastatur: pil til højre skal gå et trin frem'));
  await vent(SPAERRE);
  await side.keyboard.press('ArrowLeft');
  await side.waitForFunction(() => location.hash.endsWith('/trin/1')).catch(() => tjek(false, 'tastatur: pil til venstre skal gå et trin tilbage'));
  const foer = await side.evaluate(() => window.__tale.length);
  await side.keyboard.press(' ');
  tjek(await side.evaluate(() => window.__tale.length) === foer + 1, 'tastatur: mellemrum læser trinnet op');
  await vent(SPAERRE);
  await side.keyboard.press('ArrowRight');
  await side.waitForFunction(() => location.hash.endsWith('/trin/2'));
  // «Fortsæt» husker trinnet (retten er det første kort, som Tab og Enter åbnede)
  await side.evaluate((id) => { location.hash = '#/ret/' + id; }, index[0]);
  await side.waitForSelector('.ret h1');
  tjek((await side.locator('.fortsaet').textContent().catch(() => '')).includes('trin 2'), 'Fortsæt ved trin 2 skal vises');
  // U17: «Fortsæt» er den store knap, og den anden siger, at den starter forfra
  tjek(await side.locator('.handlinger .knap.primaer').count() === 1 && await side.locator('.fortsaet.primaer').count() === 1, 'Fortsæt skal være den eneste store knap');
  tjek((await side.locator('.start').textContent().catch(() => '')).trim() === 'Start forfra', 'knappen ved siden af Fortsæt skal hedde «Start forfra»');
  // «Fortsæt» står først i koden (Tab), men på den brede skærm til højre som «Næste»
  const vh = await side.evaluate(() => Object.fromEntries(['fortsaet', 'forfra', 'print-knap'].map((k) => [k, Math.round(document.querySelector('.handlinger .' + k).getBoundingClientRect().left)])));
  tjek(vh.fortsaet > vh.forfra && vh.forfra > vh['print-knap'], 'tastatur: print, «Start forfra» og «Fortsæt» skal stå fra venstre mod højre ' + JSON.stringify(vh));
  await tjekLayout(side, 'tastatur ret med Fortsæt', { knapperSes: true });
  await foto(side, 'desktop-ret-fortsaet');
  // Hold med tastaturet: mellemrum i 2 sekunder på et voksen-trin
  await side.evaluate(() => { location.hash = '#/ret/pandekager/trin/10'; });
  await side.waitForSelector('.voksen-hold');
  await side.focus('.voksen-hold');
  await side.evaluate(() => { window.__gentagelser = 0; document.addEventListener('keydown', (e) => { if (e.repeat) window.__gentagelser++; }, true); });
  await side.keyboard.down(' ');
  await vent(2300);
  await side.waitForFunction(() => location.hash.endsWith('/trin/11')).catch(() => tjek(false, 'tastatur: hold mellemrum i 2 s skal gå videre fra et voksen-trin'));
  // Tasten er stadig nede: tastaturets gentagelser må ikke læse det nye trin op igen og igen
  const foerGentag = await side.evaluate(() => window.__tale.length);
  for (let i = 0; i < 5; i++) { await side.keyboard.down(' '); await vent(40); }
  const gentag = await side.evaluate(() => ({ tale: window.__tale.length, gentagelser: window.__gentagelser }));
  tjek(gentag.gentagelser >= 5, 'tastatur: testen skal sende gentagne tastetryk (repeat), sendte ' + gentag.gentagelser);
  tjek(gentag.tale === foerGentag, 'tastatur: mellemrum holdt inde efter et hold må ikke læse trinnet op igen (' + (gentag.tale - foerGentag) + ' gange)');
  await side.keyboard.up(' ');
  tjek(side.fejl.length === 0, 'tastatur: ' + side.fejl.join(' | '));
  await ctx.close();
}

// ---------- Timere på tværs af skærme og genindlæsning ----------
const gemTimer = (side, timer) => side.evaluate((t) => {
  const nu = Date.now();
  localStorage.setItem('kog-v1', JSON.stringify({ v: 1, sidste: null, timer: { ret: t.ret, nr: t.nr, sek: t.sek, start: nu + t.slutOm - t.sek * 1000, slut: nu + t.slutOm } }));
  location.hash = '#/';
}, timer);

async function timere(browser, skaerm) {
  const n = skaerm.navn;
  console.log('[' + n + '] timere: to timere, forsiden, genindlæsning');
  const { ctx, side } = await nySide(browser, skaerm);

  // 1) Kødsovs: trin 8 (20 min) kører, og man trykker «Start timer» på trin 10. Den første timer må ikke forsvinde.
  await side.goto(BASE + '/index.html#/ret/koedsovs/trin/8');
  await side.waitForSelector('.timer-start');
  const baggrund = () => side.locator('.timer-start').evaluate((b) => getComputedStyle(b).backgroundColor);
  const normal = await baggrund();
  await tryk(side, '.timer-start');
  await side.evaluate(() => { location.hash = '#/ret/koedsovs/trin/10'; });
  await side.waitForFunction(() => location.hash.endsWith('/trin/10') && !!document.querySelector('.timer-start'));
  // Knappen har aria-disabled="true", men kan stadig trykkes (den siger, hvor timeren kører). Playwright venter
  // ellers for evigt på, at en aria-disabled knap bliver «enabled».
  tjek(await side.locator('.timer-start').getAttribute('aria-disabled') === 'true', n + ': «Start timer» på trin 10 skal være aria-disabled, mens trin 8 kører');
  const optaget = await baggrund();
  tjek(optaget !== normal, n + ': «Start timer» skal se blegere ud, mens en anden timer kører (baggrunden er ' + optaget + ' som ellers)');
  await tryk(side, '.timer-start', { force: true });
  const gemt = await side.evaluate(() => JSON.parse(localStorage.getItem('kog-v1')).timer);
  tjek(gemt && gemt.nr === 8, n + ': «Start timer» på trin 10 må ikke slette timeren på trin 8 (gemt: ' + JSON.stringify(gemt) + ')');
  const sagt = await sidsteTale(side);
  tjek(sagt.includes(tilTale('trin 8')), n + ': trykket skal sige, at der kører en timer på trin 8 (sagde «' + sagt + '»)');
  tjek((await side.locator('.timer').first().textContent()).includes('trin 8'), n + ': trin 10 skal vise, at timeren på trin 8 kører');
  await tjekLayout(side, n + ' trin 10 med timer på trin 8', { knapperSes: true });
  await foto(side, n + '-timer-optaget');

  // 2) Forsiden viser timeren, og pillen fører til trinnet
  await tryk(side, 'button[aria-label="Til forsiden"]');
  await side.waitForSelector('.gruppe-knap');
  const pilleForside = await side.locator('.pille:not([hidden])').count();
  tjek(pilleForside === 1, n + ': forsiden skal vise timeren, der kører');
  await tjekLayout(side, n + ' forside med timer');
  await foto(side, n + '-forside-timer');
  if (pilleForside === 1) {
    await tryk(side, '.pille');
    await side.waitForFunction(() => location.hash === '#/ret/koedsovs/trin/8').catch(() => tjek(false, n + ': pillen på forsiden skal føre til trin 8'));
  } else {
    await side.evaluate(() => { location.hash = '#/ret/koedsovs/trin/8'; });
  }
  await side.waitForFunction(() => location.hash === '#/ret/koedsovs/trin/8');
  tjek(await side.locator('button[aria-label="Stop timeren"]').count() === 1, n + ': trin 8 skal stadig have sin timer (med «Stop»)');

  // Et tryk på pillens tal, der varer over et tik: tallet skrives hvert kvarte sekund, og WebKit sendte intet «click»,
  // når tekstnoden under musen var skiftet ud før mouseup (e2e 22-10-2026: Playwright var 64 ms om trykket under belastning)
  await tryk(side, 'button[aria-label="Til forsiden"]');
  await side.waitForSelector('.gruppe-knap');
  if (await side.locator('.pille:not([hidden])').count() === 1) {
    await hold(side, '.pille .pille-tal', 600);
    if (!await venterPaa(side, () => location.hash === '#/ret/koedsovs/trin/8', null, n + ': et tryk på 600 ms på tallet i pillen skal føre til trin 8')) {
      await side.evaluate(() => { location.hash = '#/ret/koedsovs/trin/8'; });
    }
  } else {
    tjek(false, n + ': forsiden skal vise timeren før det lange tryk');
    await side.evaluate(() => { location.hash = '#/ret/koedsovs/trin/8'; });
  }
  await side.waitForFunction(() => location.hash === '#/ret/koedsovs/trin/8');

  // Pillen midt i navnet på en anden ret: «sammen med en voksen» må ikke siges bagefter på timerens trin (code review 21-10-2026).
  // Kun det, der starter efter trykket på pillen, tæller (tidsstemplet i siden). Før talte alt efter ret-skærmen, og
  // navnet varede kun 1,5 s: under last nåede navnet at slutte før trykket, og voksen-replikken startede med rette før
  // trykket (fejlede 4 af 20 ved 16 travle processer). Navnet varer nu 4 s, så trykket stadig lander midt i det
  const NAVN_MS = 4000;
  await tryk(side, 'button[aria-label="Til forsiden"]');
  await side.waitForSelector('.gruppe-knap');
  await side.evaluate((ms) => {
    window.__lydMs = ms;
    window.__pilleKlik = null;
    window.addEventListener('click', (e) => { if (e.target.closest('.pille')) window.__pilleKlik = performance.now(); }, true);
  }, NAVN_MS);
  await tilGruppe(side, GRUPPE_AF.pandekager);
  await tryk(side, '.kort[data-ret="pandekager"]');
  await tryk(side, '.kort[data-ret="pandekager"]');
  await side.waitForSelector('.ret h1');
  const foerPille = await side.evaluate(() => window.__tale.length);
  await tryk(side, '.pille');
  await side.waitForFunction(() => location.hash === '#/ret/koedsovs/trin/8');
  // Vent, til navnet er slut, og det, der skulle siges bagefter, ville være startet
  await vent(NAVN_MS + 1000);
  const pille = await side.evaluate(({ i, ms }) => {
    window.__lydMs = 0;
    const k = window.__pilleKlik;
    const navn = window.__tale.filter((x) => x.fil === 'pandekager/navn.mp3').pop();
    return { klik: k, iNavnet: !!navn && k !== null && k - navn.t < ms, efter: window.__tale.slice(i).filter((x) => !(x.t < k)).map((x) => x.tekst) };
  }, { i: foerPille, ms: NAVN_MS });
  tjek(pille.klik !== null, n + ': trykket på pillen skal nå frem');
  tjek(pille.efter.length === 0, n + ': pillen skal stoppe oplæsningen af den anden ret, men efter trykket blev der sagt ' + JSON.stringify(pille.efter));
  if (!pille.iNavnet) maal.push(n + ': trykket på pillen kom først efter navnet (over ' + NAVN_MS + ' ms); tjekket så kun, at intet startede efter trykket');

  // 3) Timeren løb ud, mens fanen var væk (iOS smed den ud): efter genindlæsningen skal «Tiden er gået» stå på forsiden
  await gemTimer(side, { ret: 'koedsovs', nr: 8, sek: 1200, slutOm: -60000 });
  await side.reload();
  await side.waitForSelector('.gruppe-knap');
  const udloebet = side.locator('.pille.faerdig:not([hidden])');
  const udloebetVist = await udloebet.count() === 1 && (await udloebet.textContent()).includes('Tiden er gået');
  tjek(udloebetVist, n + ': en timer, der løb ud under genindlæsningen, skal vise «Tiden er gået» på forsiden');
  // Pillen skubber knapperne ned (de blev skåret af på iPad med de gamle kort): tallerkenerne bliver mindre, så alle knapper
  // stadig kan ses uden at rulle på iPad, og den sidste kan rulles frem på iPhone
  const rul = await forsideRulning(side);
  tjek(rul.foersteUnder <= 0, n + ': den første række knapper på forsiden med «Tiden er gået» skæres ' + rul.foersteUnder + ' px af forneden');
  tjek(rul.sidsteSes, n + ': den sidste knap på forsiden med «Tiden er gået» skal kunne rulles frem ' + JSON.stringify(rul));
  await tjekForsideKnapper(side, n + ' forside med timeren', { udenRul: n !== 'iphone' });
  await foto(side, n + '-forside-udloebet');
  if (udloebetVist) {
    await tryk(side, '.pille', PULSERER);
    await side.waitForSelector('.timer.faerdig', { timeout: 5000 }).catch(() => tjek(false, n + ': trin 8 skal vise, at tiden er gået'));
    await tryk(side, '.timer.faerdig .knap.primaer');
    tjek(await side.evaluate(() => JSON.parse(localStorage.getItem('kog-v1')).timer) === null, n + ': «Ok» sletter den udløbne timer');
  }

  // 4) Lyden efter en genindlæsning: ét tryk med fingeren (pointerdown med finger tæller ikke som et tryk i Safari)
  await gemTimer(side, { ret: 'koedsovs', nr: 8, sek: 1200, slutOm: 5000 });
  await side.reload();
  await side.waitForSelector('.gruppe-knap');
  await side.tap('.forside-titel h1');
  const bip = await venterPaa(side, () => window.__toner >= 3, null, n + ': efter genindlæsning og ét tryk med fingeren skal der komme tre toner, når tiden er gået', 12000);
  if (!bip) maal.push(n + ': hændelser ved trykket: ' + (await side.evaluate(() => window.__tryk.join(', '))));
  tjek(side.fejl.length === 0, n + ' (timere): ' + side.fejl.join(' | '));
  await ctx.close();
}

// «Start timer» skal tage et langt tryk, også når en anden timer løber ud midt i trykket (22-10-2026). Før forsvandt
// «Der kører allerede en timer» i det tik, og knappen hoppede ca. 200 px mod midten: slippet landede ved siden af
// knappen, og der kom intet click (0/6 i WebKit). Kødsovs trin 8 (2 s med ?hurtig=1) løber ud ca. 400-650 ms inde i et
// tryk på 900 ms på «Start timer» på trin 10. Kun forsøg, hvor det faktisk skete midt i trykket, tæller (under last kan
// tikket komme før mousedown eller efter mouseup), og mindst ét af tre skal ramme. Ny side pr. forsøg
async function startUnderSkift(browser, skaerm) {
  const n = skaerm.navn;
  console.log('[' + n + '] «Start timer» midt i, at en anden timer løber ud');
  const gemt = (side) => side.evaluate(() => JSON.parse(localStorage.getItem('kog-v1') || '{}').timer || null);
  let midtI = 0; // forsøg, hvor timeren på trin 8 faktisk løb ud mellem mousedown og mouseup (ellers prøver testen intet)
  for (let forsoeg = 1; forsoeg <= 3; forsoeg++) {
    const hvor = n + ' «Start timer» forsøg ' + forsoeg;
    const { ctx, side } = await nySide(browser, skaerm);
    await side.goto(BASE + '/index.html?hurtig=1#/ret/koedsovs/trin/8');
    await side.waitForSelector('.timer-start');
    await tryk(side, '.timer-start');
    await side.waitForSelector('.timer.koerer');
    await side.evaluate(() => { location.hash = '#/ret/koedsovs/trin/10'; });
    await side.waitForFunction(() => location.hash.endsWith('/trin/10') && !!document.querySelector('.timer.optaget .timer-start'));
    await vent(SPAERRE);
    const b = await side.locator('.timer-start').boundingBox();
    await side.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    // Tidspunkterne i siden: trykket ned og op, og når appen ser, at timeren på trin 8 er slut (pillen i toppen bliver
    // «færdig» i samme tik; selve blokken venter med vilje, til trykket er slut)
    await side.evaluate(() => {
      const pille = document.querySelector('.pille');
      window.__ned = null; window.__op = null; window.__skift = null;
      new MutationObserver(() => { if (window.__skift === null && pille.classList.contains('faerdig')) window.__skift = performance.now(); })
        .observe(pille, { attributes: true, attributeFilter: ['class'] });
      window.addEventListener('mousedown', () => { window.__ned = performance.now(); }, true);
      window.addEventListener('mouseup', () => { window.__op = performance.now(); }, true);
    });
    // Tryk ned ca. 400 ms før timeren på trin 8 slutter: tikket (hvert 250 ms) ser det 400-650 ms inde i trykket
    const t8 = await gemt(side);
    const rest = t8.slut - await side.evaluate(() => Date.now());
    tjek(rest > 400, hvor + ': testen nåede ikke frem, før timeren på trin 8 sluttede (' + rest + ' ms tilbage)');
    await vent(Math.max(0, rest - 400));
    await side.mouse.down();
    await vent(900);
    await side.mouse.up();
    await vent(100);
    const tid = await side.evaluate(() => ({ ned: window.__ned, skift: window.__skift, op: window.__op }));
    if (tid.ned !== null && tid.skift !== null && tid.op !== null && tid.ned < tid.skift && tid.skift < tid.op) {
      midtI++;
      await venterPaa(side, () => { const x = JSON.parse(localStorage.getItem('kog-v1') || '{}').timer; return !!x && x.nr === 10; }, null,
        hvor + ': et tryk på 900 ms på «Start timer» på trin 10 skal starte timeren, mens timeren på trin 8 løber ud', 2000);
      // Efter frysningen står blokken som en timer, der kører, uden forklaringen
      await venterPaa(side, () => !!document.querySelector('.timer.koerer') && !document.querySelector('.timer-optaget'), null,
        hvor + ': efter trykket skal trin 10 vise timeren, der kører, uden «Der kører allerede en timer»', 2000);
    } else {
      maal.push(hvor + ': timeren på trin 8 løb ikke ud midt i trykket (ned ' + Math.round(tid.ned) + ', skift ' + Math.round(tid.skift) + ', op ' + Math.round(tid.op) + ' ms)');
    }
    tjek(side.fejl.length === 0, hvor + ': ' + side.fejl.join(' | '));
    await ctx.close();
  }
  tjek(midtI > 0, n + ' «Start timer»: i intet forsøg løb timeren på trin 8 ud midt i trykket, så testen prøvede ikke det, den skal');
}

// ---------- Fejltilstande og mindre bevægelse ----------
async function fejltilstande(browser, skaerm) {
  console.log('[' + skaerm.navn + '] fejltilstande');
  const { ctx, side } = await nySide(browser, skaerm, { serviceWorkers: 'block' });
  await side.route('**/opskrifter/index.json', (r) => r.abort());
  await side.goto(BASE + '/index.html');
  await side.waitForSelector('text=Opskrifterne kunne ikke hentes');
  tjek(await side.locator('button:has-text("Prøv igen")').count() === 1, 'fejl: «Prøv igen» skal vises, når listen ikke kan hentes');
  const fejlTekst = await side.locator('.status-boks').textContent().catch(() => '');
  tjek(!/iPad/.test(fejlTekst), 'fejl: teksten må ikke gå ud fra, at det er en iPad: ' + fejlTekst);
  tjek(await side.locator('.status-boks .status-dyr').count() === 1, 'fejl: Bo skal stå over fejlen, som på rettens fejlskærm');
  await tjekLayout(side, 'fejl forside');
  await foto(side, skaerm.navn + '-fejl-forside');
  await side.unroute('**/opskrifter/index.json');
  await tryk(side, 'button:has-text("Prøv igen")');
  await side.waitForSelector('.gruppe-knap').catch(() => tjek(false, 'fejl: «Prøv igen» skal hente opskrifterne'));

  // U18: en tom liste taler til forælderen, ikke til udvikleren
  await side.route('**/opskrifter/index.json', (r) => r.fulfill({ contentType: 'application/json', body: '{"version":2,"grupper":[]}' }));
  await side.goto(BASE + '/index.html');
  await side.waitForSelector('text=Der er ingen opskrifter endnu').catch(() => tjek(false, 'tom: en tom liste skal sige «Der er ingen opskrifter endnu»'));
  const tomTekst = await side.locator('.status-boks').textContent().catch(() => '');
  tjek(!/index\.json|mappen/.test(tomTekst), 'tom: teksten må ikke handle om filer og mapper: ' + tomTekst);
  tjek(await side.locator('button:has-text("Hent opskrifterne igen")').count() === 1, 'tom: «Hent opskrifterne igen» skal vises');
  tjek(await side.locator('.status-boks .status-dyr').count() === 1, 'tom: Bo skal stå over beskeden, som på fejlskærmen');
  await tjekLayout(side, 'tom forside');
  await foto(side, skaerm.navn + '-tom-forside');
  await side.unroute('**/opskrifter/index.json');
  // Listen svarer langsomt: imens skal skærmen sige «Henter opskrifterne …» og ikke blive stående på den tomme liste
  await side.route('**/opskrifter/index.json', async (r) => { await vent(1500); await r.continue().catch(() => {}); });
  await tryk(side, 'button:has-text("Hent opskrifterne igen")');
  await side.waitForSelector('text=Henter opskrifterne', { timeout: 1000 })
    .catch(() => tjek(false, 'tom: «Hent opskrifterne igen» skal vise «Henter opskrifterne …», mens listen hentes'));
  await side.waitForSelector('.gruppe-knap').catch(() => tjek(false, 'tom: «Hent opskrifterne igen» skal hente listen'));
  await side.unroute('**/opskrifter/index.json');

  await side.evaluate(() => { location.hash = '#/ret/findes-ikke'; });
  await side.waitForSelector('text=Den opskrift findes ikke').catch(() => tjek(false, 'fejl: ukendt ret skal give «Den opskrift findes ikke»'));
  await side.evaluate(() => { location.hash = '#/ret/pandekager/trin/99'; });
  await side.waitForSelector('text=Den opskrift findes ikke').catch(() => tjek(false, 'fejl: trin 99 skal give en fejlside'));
  await side.goto(BASE + '/print.html');
  await side.waitForSelector('text=Der mangler en opskrift').catch(() => tjek(false, 'fejl: print uden ret'));
  await side.goto(BASE + '/print.html?ret=findes-ikke');
  await side.waitForSelector('text=Den opskrift findes ikke').catch(() => tjek(false, 'fejl: print af ukendt ret'));
  const uventede = side.fejl.filter((f) => !/findes-ikke\.json|opskrifter\/index\.json|Failed to load resource|404/.test(f));
  tjek(uventede.length === 0, 'fejltilstande: ' + uventede.join(' | '));
  await ctx.close();

  const r = await nySide(browser, skaerm, { reducedMotion: 'reduce' });
  await r.side.goto(BASE + '/index.html#/ret/pandekager/trin/6');
  await r.side.waitForSelector('.verbum-billede');
  const anim = await r.side.evaluate(() => getComputedStyle(document.querySelector('.verbum-billede')).animationName);
  tjek(anim === 'none', 'mindre bevægelse: verbum-billedet må ikke bevæge sig (animation ' + anim + ')');
  await r.ctx.close();

  // Listen fejler ved «Prøv igen» på en anden ret (så kender appen ingen id'er): en ret, der allerede er hentet, vises
  // stadig, også færdig-skærmen og hjertet, uden en fejl i konsollen
  const g = await nySide(browser, skaerm, { serviceWorkers: 'block' });
  await g.side.route('**/opskrifter/boller.json', (x) => x.abort());
  await g.side.goto(BASE + '/index.html#/ret/pandekager');
  await g.side.waitForSelector('.ret h1');
  await g.side.route('**/opskrifter/index.json', (x) => x.abort());
  await g.side.evaluate(() => { location.hash = '#/ret/boller'; });
  await g.side.waitForSelector('button:has-text("Prøv igen")');
  await g.side.evaluate(() => document.querySelector('main').setAttribute('data-gammel', ''));
  await tryk(g.side, 'button:has-text("Prøv igen")');
  await g.side.waitForSelector('main:not([data-gammel]) button:has-text("Prøv igen")').catch(() => tjek(false, 'fejl igen: listen skal fejle igen ved «Prøv igen»'));
  await g.side.evaluate(() => { location.hash = '#/ret/pandekager'; });
  await g.side.waitForSelector('.ret h1', { timeout: 3000 }).catch(() => tjek(false, 'fejl igen: en hentet ret skal vises, når listen ikke kunne hentes igen'));
  await g.side.evaluate(() => { location.hash = '#/ret/pandekager/faerdig'; });
  await g.side.waitForSelector('main.faerdig h1', { timeout: 3000 }).catch(() => tjek(false, 'fejl igen: færdig-skærmen skal vises, når listen ikke kunne hentes igen'));
  if (await g.side.locator('.hjerte-knap').count()) {
    await tryk(g.side, '.hjerte-knap');
    tjek(await g.side.locator('.hjerte-knap').getAttribute('aria-pressed') === 'true', 'fejl igen: hjertet virker, når listen ikke kunne hentes igen');
  }
  const uventedeIgen = g.side.fejl.filter((f) => !/opskrifter\/(index|boller)\.json|Failed to load resource/.test(f));
  tjek(uventedeIgen.length === 0, 'fejl igen: ' + uventedeIgen.join(' | '));
  await g.ctx.close();
}

// ---------- Berøring: fingeren på en hold-knap (K10) ----------
// Playwright kan ikke holde en finger nede, så fingeren er syntetiske PointerEvents med pointerType 'touch'.
// Tjekker de tre linjer i hold.js, som kun berøring bruger: contextmenu, pointercancel på knappen og på document.
async function beroering(browser, skaerm) {
  const n = skaerm.navn + ' berøring';
  console.log('[' + skaerm.navn + '] berøring');
  const { ctx, side } = await nySide(browser, skaerm);
  const finger = (type, hvor = '.voksen-hold') => side.evaluate(({ type, hvor }) => {
    const e = hvor === 'document' ? document : document.querySelector(hvor);
    const r = e === document ? { left: 0, top: 0, width: 0, height: 0 } : e.getBoundingClientRect();
    e.dispatchEvent(new PointerEvent(type, { pointerType: 'touch', pointerId: 7, isPrimary: true, button: 0, bubbles: true, cancelable: true,
      clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }));
  }, { type, hvor });
  const adresse = () => side.evaluate(() => location.hash);
  const tilTrin10 = async () => {
    await side.evaluate(() => { location.hash = '#/ret/pandekager/trin/10'; });
    await side.waitForFunction(() => location.hash.endsWith('/trin/10') && !!document.querySelector('.voksen-hold'));
    await vent(SPAERRE);
  };
  await side.goto(BASE + '/index.html?hurtig=1#/ret/pandekager/trin/10');
  await side.waitForSelector('.voksen-hold');
  await vent(SPAERRE);

  // 1. Et langt tryk må ikke åbne iPad'ens menu over knappen
  const menuAaben = await side.evaluate(() => document.querySelector('.voksen-hold').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })));
  tjek(menuAaben === false, n + ': contextmenu på hold-knappen skal afvises (ellers åbner et langt tryk en menu)');

  // 2. Et kort tryk med fingeren går ikke videre, men knappen viser, at den skal holdes
  await finger('pointerdown');
  await vent(300);
  await finger('pointerup');
  await vent(200);
  tjek((await adresse()).endsWith('/trin/10'), n + ': et kort tryk må ikke gå videre (' + await adresse() + ')');
  tjek(await side.locator('.voksen-hold.mind').count() === 1, n + ': et kort tryk skal give hold-knappen ringen');
  // Den voksne holder lige efter: ringen og rystet stopper med det samme (før rystede knappen videre i 1,5 s under holdet)
  await finger('pointerdown');
  tjek(await side.locator('.voksen-hold.mind').count() === 0, n + ': et hold lige efter et kort tryk skal fjerne ringen');
  await finger('pointercancel');

  // 3. iPad'en afbryder berøringen (pointercancel, fx når den tror, man ruller): holdet stopper
  await tilTrin10();
  await finger('pointerdown');
  await vent(500);
  await finger('pointercancel');
  await vent(2200);
  tjek((await adresse()).endsWith('/trin/10'), n + ': et hold, der afbrydes med pointercancel, må ikke gå videre (' + await adresse() + ')');

  // 4. Et hold lykkes, og iPad'en afbryder slippet (pointercancel i stedet for pointerup). Så skal spærren for
  //    klikket ved slip løftes, ellers sluger den det næste tryk på det nye trin
  await tilTrin10();
  await finger('pointerdown');
  await side.waitForFunction(() => location.hash.endsWith('/trin/11'), null, { timeout: 4000 })
    .catch(() => tjek(false, n + ': et hold på 2 s med fingeren skal gå til trin 11'));
  await finger('pointercancel', 'document');
  await tryk(side, '.tilbage');
  await side.waitForFunction(() => location.hash.endsWith('/trin/10'), null, { timeout: 2000 })
    .catch(() => tjek(false, n + ': efter pointercancel skal næste tryk virke (Tilbage blev slugt)'));

  // 5. Den voksne holder «Næste», og barnet trykker Hjem imens. Knappen er væk, så holdet må ikke gå videre bagefter
  //    (før kørte holdets løkke videre på den gamle knap og sendte appen til trin 11 efter 2 s)
  await tilTrin10();
  await finger('pointerdown');
  await tryk(side, '.topbar .rund');
  await vent(2300);
  tjek(await adresse() === '#/', n + ': et hold, hvor skærmen skifter undervejs, må ikke gå videre bagefter (adressen er ' + await adresse() + ')');
  tjek(side.fejl.length === 0, n + ': ' + side.fejl.join(' | '));
  await ctx.close();
}

// ---------- Skærmformer, som de tre faste skærme ikke dækker ----------
// Den smalleste iPhone (360 px), iPhone (390), iPad mini på højkant (768×1024 og den nye 744×1133) og iPhone på langs
// (844×390), de små iPhones på langs (667×375 og 736×414), som før fik iPhone-layoutet på højkant, iPhone mini, X og
// 11 Pro på langs (812×375) og iPhone Pro Max på langs (932×430). På langs skal rettens bund være én række, også med
// «Fortsæt ved trin 12». Og tre smalle desktopvinduer: 901×800 er det smalleste med desktop-layoutet (grænsen i app.css),
// op til 970 px (960×800) har ingredienserne tre kolonner, og kødsovs' knapper lå under kanten, og på 1024×800 lå
// pizzasneglenes personer og tid under bunden
const FORMER = [
  { navn: 'w360', viewport: { width: 360, height: 780 }, hasTouch: true },
  { navn: 'iphone', viewport: { width: 390, height: 844 }, hasTouch: true },
  { navn: 'tablet', viewport: { width: 768, height: 1024 }, hasTouch: true },
  { navn: 'mini', viewport: { width: 744, height: 1133 }, hasTouch: true },
  { navn: 'land', viewport: { width: 844, height: 390 }, hasTouch: true },
  { navn: 'se-land', viewport: { width: 667, height: 375 }, hasTouch: true },
  { navn: 'plus-land', viewport: { width: 736, height: 414 }, hasTouch: true },
  { navn: 'x-land', viewport: { width: 812, height: 375 }, hasTouch: true },
  { navn: 'max-land', viewport: { width: 932, height: 430 }, hasTouch: true },
  { navn: 'desk-901', viewport: { width: 901, height: 800 }, hasTouch: false },
  { navn: 'desk-960', viewport: { width: 960, height: 800 }, hasTouch: false },
  { navn: 'desk-1024', viewport: { width: 1024, height: 800 }, hasTouch: false },
];
// Retterne, som «former» går helt igennem (knapper, Tab, fokus), og skærmene, hvor alle retters hoved også måles
const RET_FORMER = ['pandekager', 'koedsovs', 'pizzasnegle'];
const RET_ALLE_PAA = ['se-land', 'plus-land', 'x-land', 'mini', 'desk-901', 'desk-960', 'desk-1024'];
// Adresseskift i samme dokument, før løkken over alle retters hoved åbner et nyt: et godt stykke under WebKits loft på
// ca. 200 pr. 10 s, også når alle skiftene falder inden for 10 s
const NYT_DOKUMENT_EFTER = 150;

// Hvor et element ligger i forhold til den faste bund: { top, bund } for elementet og bundens top (bundTop)
const modBund = (side, sel) => side.evaluate((sel) => {
  const e = document.querySelector('#app > .skaerm:not([data-gammel]) ' + sel);
  const b = e ? e.getBoundingClientRect() : null;
  const h = document.querySelector('#app > .skaerm:not([data-gammel]) .handlinger').getBoundingClientRect();
  return { top: b ? Math.round(b.top) : null, bund: b ? Math.round(b.bottom) : null, bundTop: Math.round(h.top), hoejde: Math.round(h.height), H: innerHeight };
}, sel);

// Tab mellem knapperne i den faste bund må ikke rulle siden: de kan allerede ses. Før rullede html { scroll-padding-bottom }
// siden, når fokus kom ind i bunden (390 px, kødsovs med «Fortsæt»: 0 → 176 → 348 px), og indholdet hoppede
async function tabIBunden(side, hvor) {
  const antal = await side.evaluate(() => {
    window.scrollTo(0, 0);
    const k = [...document.querySelectorAll('#app > .skaerm:not([data-gammel]) .handlinger button')].filter((b) => b.getClientRects().length);
    k[k.length - 1].focus({ preventScroll: true });
    return k.length;
  });
  const rul = [];
  for (let i = 1; i < antal; i++) {
    await side.keyboard.press('Shift+Tab');
    await vent(100);
    rul.push(await side.evaluate(() => Math.round(window.scrollY)));
  }
  tjek(rul.every((y) => y === 0), hvor + ': Shift+Tab mellem knapperne i den faste bund må ikke rulle siden (rulning ' + rul.join(', ') + ')');
}

// Læg en gemt tilstand i «kog-v1», og indlæs siden igen: timeren og «Fortsæt» læses, når siden indlæses.
// Adressen skiftes med replaceState, så appen ikke når at tegne (og hente billeder til) skærmen før genindlæsningen
async function medGemt(side, { sidste = null, timer = null }, hash) {
  await side.waitForFunction(() => [...document.images].every((i) => i.complete)); // en genindlæsning afbryder billeder på vej
  await side.evaluate(({ sidste, timer, hash }) => {
    const nu = Date.now();
    localStorage.setItem('kog-v1', JSON.stringify({
      v: 1,
      sidste: sidste ? { ret: sidste.ret, nr: sidste.nr, tid: nu } : null,
      timer: timer ? { ret: timer.ret, nr: timer.nr, sek: timer.sek, start: nu + timer.slutOm - timer.sek * 1000, slut: nu + timer.slutOm } : null,
    }));
    history.replaceState(null, '', hash);
  }, { sidste, timer, hash });
  await side.reload();
}

// Timeren rulles frem, når man trykker «Start timer»: ringen og «Stop» skal ses over den faste bund. Før lå de under
// bunden på alle 34 timer-trin på 667×375 og 844×390 og på 23 af dem på 390×844. Kører en anden timer, skal forklaringen
// («Der kører allerede en timer …») kunne ses efter trykket. Med «mindre bevægelse» rulles der uden animation.
// 360×780 er med, fordi UI-review 27-10 så forklaringen bag bunden dér (målt i et skjult browserpanel, hvor den bløde
// rulning ikke kører; 28-10 gav en rulning uden animation 25 px luft over bunden i Chromium)
const TIMER_PAA = ['iphone', 'w360', 'land', 'se-land'];
const nuSkaerm = '#app > .skaerm:not([data-gammel]) ';
// Vent, til siden står stille (en blød rulning er færdig)
const stille = (side) => side.evaluate(() => new Promise((ok) => {
  let y = scrollY; let ens = 0; const slut = performance.now() + 2000;
  const se = () => {
    if (scrollY === y) ens++; else { y = scrollY; ens = 0; }
    if (ens >= 6 || performance.now() > slut) ok(Math.round(scrollY)); else requestAnimationFrame(se);
  };
  requestAnimationFrame(se);
}));
const overBunden = (side, sel) => side.evaluate((sel) => {
  const s = document.querySelector('#app > .skaerm:not([data-gammel])');
  const h = s.querySelector('.handlinger');
  const bund = getComputedStyle(h).position === 'sticky' ? h.getBoundingClientRect().top : innerHeight;
  const ud = sel.map((x) => s.querySelector(x).getBoundingClientRect());
  return { top: Math.round(Math.min(...ud.map((b) => b.top))), bund: Math.round(Math.max(...ud.map((b) => b.bottom))), fast: Math.round(bund), rul: Math.round(scrollY), ses: ud.every((b) => b.top >= 0 && b.bottom <= bund + 0.5) };
}, sel);
async function timerFrem(browser) {
  // Alle 579 timer-trin tager ca. 25 minutter pr. skærm (målt 30-12): E2E_RETTER begrænser dem ved nye retter
  const timerTrin = GENNEMGAA.flatMap((id) => RETTER[id].recipeInstructions.map((t, i) => (t.tumbi.timer_sek ? [id, i + 1] : null)).filter(Boolean));
  for (const sk of FORMER.filter((f) => TIMER_PAA.includes(f.navn))) {
    const n = sk.navn;
    console.log('[' + n + '] timeren rulles frem på ' + timerTrin.length + ' timer-trin');
    const { ctx, side } = await nySide(browser, sk);
    await side.goto(BASE + '/index.html');
    await side.waitForSelector('.gruppe-knap');
    const gaa = async (id, nr) => {
      // Den gamle skærm mærkes som i «former»: adressen skifter med det samme, men skærmen først ved hashchange, og det
      // forrige trin har også «Start timer». Uden mærket målte knapFrem indimellem det forrige trin, og trykket (force)
      // ramte så den faste bund på det nye trin (fx «land pandekager 9» og 5 af 33 på «se-land»)
      await side.evaluate((h) => { document.querySelector('#app > .skaerm').dataset.gammel = '1'; location.hash = h; }, '#/ret/' + id + '/trin/' + nr);
      await side.waitForFunction((x) => location.hash.endsWith(x) && !document.querySelector('.skaerm[data-gammel]') && document.querySelector('#app > .skaerm .timer-start'), '/' + id + '/trin/' + nr);
      // Billedet skubber timeren ned, når det er hentet: før det kunne «Start timer» se ud til at stå over bunden
      await side.waitForFunction(() => [...document.images].every((i) => i.complete), null, { timeout: 5000 }).catch(() => {});
    };
    // Som et barn: rul kun lige så langt, at «Start timer» kan ses over bunden, og tryk så
    const knapFrem = () => side.evaluate(() => {
      const s = document.querySelector('#app > .skaerm:not([data-gammel])');
      const h = s.querySelector('.handlinger');
      const bund = getComputedStyle(h).position === 'sticky' ? h.getBoundingClientRect().top : innerHeight;
      const b = s.querySelector('.timer-start').getBoundingClientRect();
      if (b.bottom > bund) window.scrollBy({ top: b.bottom - bund + 4, behavior: 'instant' });
    });
    const ikke = [];
    for (const [id, nr] of timerTrin) {
      await gaa(id, nr);
      await knapFrem();
      await tryk(side, nuSkaerm + '.timer-start');
      await stille(side);
      const r = await overBunden(side, ['.timer-ring', '.timer .knap']);
      if (!r.ses) ikke.push(id + ' ' + nr + ' ' + JSON.stringify(r));
      await tryk(side, nuSkaerm + '.timer .knap');
    }
    tjek(!ikke.length, n + ': ringen og «Stop» skal ses over bunden, når timeren starter (' + ikke.length + ' af ' + timerTrin.length + ' trin): ' + ikke.slice(0, 4).join(' | '));
    // En anden timer kører (den første), og man trykker «Start timer» på de andre timer-trin
    const [forsteId, forsteNr] = timerTrin[0];
    await gaa(forsteId, forsteNr);
    await tryk(side, nuSkaerm + '.timer-start');
    const optaget = [];
    for (const [id, nr] of timerTrin.slice(1)) {
      await gaa(id, nr);
      await knapFrem();
      await tryk(side, nuSkaerm + '.timer-start', { force: true }); // aria-disabled: Playwright venter ellers på, at den bliver aktiv
      await stille(side);
      const r = await overBunden(side, ['.timer-optaget']);
      r.trin = side.url().endsWith('/' + id + '/trin/' + nr); // trykket ramte «Start timer», ikke bunden
      if (!r.ses || !r.trin) optaget.push(id + ' ' + nr + ' ' + JSON.stringify(r));
    }
    tjek(!optaget.length, n + ': «Der kører allerede en timer» skal ses over bunden efter trykket (' + optaget.length + ' af ' + (timerTrin.length - 1) + ' trin): ' + optaget.slice(0, 4).join(' | '));
    tjek(side.fejl.length === 0, n + ' (timeren rulles frem): ' + side.fejl.join(' | '));
    await ctx.close();
  }
}

// Mindre bevægelse: timeren rulles frem uden animation, så siden står det rette sted straks efter trykket. Det kan kun
// ses, hvor siden ruller ved timerstart. På telefonen på højkant gør den ikke længere, for billedet giver efter (UI-review
// 10-11-2026, fund A): på kødsovs trin 10 på 390×844, som tjekket brugte før, rullede siden 0 px, og tjekket bestod
// også med blød rulning; det samme på de 16 timer-trin med det mindste billede på 390×844 og 360×780 (målt 10-11).
// På 667×375 ruller kødsovs trin 10 31 px. «Start timer» skal stå over bunden ved rulning 0, så det er appen og ikke
// Playwright, der ruller, og ruller siden ikke, fejler tjekket. E2E_DELE=mindre kører kun denne del
async function timerMindre(browser) {
  const hvor = 'se-land kødsovs trin 10 med mindre bevægelse';
  const { ctx, side } = await nySide(browser, FORMER.find((f) => f.navn === 'se-land'), { reducedMotion: 'reduce' });
  await side.goto(BASE + '/index.html#/ret/koedsovs/trin/10');
  await side.waitForSelector('.timer-start');
  await side.waitForFunction(() => [...document.images].every((i) => i.complete), null, { timeout: 5000 }).catch(() => {});
  const foer = await overBunden(side, ['.timer-start']);
  tjek(foer.rul === 0 && foer.ses, hvor + ': «Start timer» skal ses over bunden ved rulning 0 før trykket ' + JSON.stringify(foer));
  await tryk(side, '.timer-start');
  const straks = await side.evaluate(() => Math.round(scrollY));
  const til = await stille(side);
  const r = await overBunden(side, ['.timer-ring', '.timer .knap']);
  tjek(til > 0, hvor + ': siden ruller ikke, når timeren starter (til sidst ' + til + ' px), så tjekket kan ikke se, om det sker uden animation. Vælg et trin, hvor ringen kommer under bunden');
  tjek(r.ses && straks === til, hvor + ': timeren skal rulles frem uden animation (straks ' + straks + ', til sidst ' + til + ', ' + JSON.stringify(r) + ')');
  tjek(side.fejl.length === 0, hvor + ': ' + side.fejl.join(' | '));
  await ctx.close();
}

// Når tiden er gået, afløser «Tiden er gået!» og «Ok» knappen «Stop», og blokken bliver højere. «Ok» og teksten skal ses
// over den faste bund (UI-review 5: på 667×375 og 390×844 lå «Ok» under bunden, og på 390×844 også teksten). Fokus må
// ikke falde til body, når en knap forsvinder: fra «Stop» til «Ok», når tiden er gået, og fra «Ok» og «Stop» til
// «Start timer». Kødsovs trin 6 (reviewet målte trin 4, men timeren flyttede til trin 6 22-10, code review fund 5) og
// pizzasnegle trin 20. Ny side pr. ret (WebKits grænse for adresseskift)
const FAERDIG_TRIN = [['koedsovs', 6], ['pizzasnegle', 20]];
async function timerFaerdig(browser) {
  for (const sk of FORMER.filter((f) => TIMER_PAA.includes(f.navn))) {
    const n = sk.navn;
    console.log('[' + n + '] timeren er færdig: «Ok» over bunden, og fokus bliver i timeren');
    for (const [id, nr] of FAERDIG_TRIN) {
      const hvor = n + ' ' + id + ' trin ' + nr;
      const { ctx, side } = await nySide(browser, sk);
      await side.goto(BASE + '/index.html?hurtig=1#/ret/' + id + '/trin/' + nr);
      await side.waitForSelector('.timer-start');
      await side.waitForFunction(() => [...document.images].every((i) => i.complete), null, { timeout: 5000 }).catch(() => {});
      const fokus = () => side.evaluate(() => {
        const a = document.activeElement;
        return a === document.body || !a ? 'body' : (a.getAttribute('aria-label') || a.textContent.trim());
      });
      // Enter på knappen med fokus. Er fokus tabt (et fund, der allerede er talt), trykkes knappen direkte, så resten kan måles
      const enter = async (sel) => {
        await vent(SPAERRE);
        if (await side.evaluate((s) => !!document.activeElement && document.activeElement.matches(s), sel)) await side.keyboard.press('Enter');
        else await side.locator(sel).evaluate((b) => b.click());
      };
      const START = 'Start timeren på 2 sekunder';
      // Med tastaturet (eller VoiceOver): «Start timer» → «Stop» → tiden går → «Ok» → «Start timer»
      await side.locator('.timer-start').focus();
      await enter('.timer-start');
      await side.waitForSelector('.timer.koerer');
      tjek(await fokus() === 'Stop timeren', hvor + ': fokus skal stå på «Stop», når timeren er startet med tastaturet (står på ' + await fokus() + ')');
      await side.locator('.timer .knap').focus();
      await side.waitForSelector('.timer.faerdig', { timeout: 6000 });
      await stille(side);
      const r = await overBunden(side, ['.timer-faerdig-tekst', '.timer .knap.primaer']);
      tjek(r.ses, hvor + ': «Tiden er gået!» og «Ok» skal ses over den faste bund, når tiden er gået ' + JSON.stringify(r));
      tjek(await fokus() === 'Ok, tiden er gået. Slå timeren fra.', hvor + ': fokus skal flytte fra «Stop» til «Ok», når tiden er gået (står på ' + await fokus() + ')');
      if (n === 'se-land' && id === 'koedsovs') await foto(side, n + '-timer-faerdig');
      await enter('.timer .knap.primaer');
      await side.waitForSelector('.timer-start');
      tjek(await fokus() === START, hvor + ': fokus skal stå på «Start timer» efter «Ok» (står på ' + await fokus() + ')');
      // «Stop», mens timeren kører
      await side.locator('.timer-start').focus();
      await enter('.timer-start');
      await side.waitForSelector('.timer.koerer');
      await side.locator('.timer .knap').focus();
      await enter('.timer .knap');
      await side.waitForSelector('.timer-start');
      tjek(await fokus() === START, hvor + ': fokus skal stå på «Start timer» efter «Stop» (står på ' + await fokus() + ')');
      tjek(side.fejl.length === 0, hvor + ' (timeren er færdig): ' + side.fejl.join(' | '));
      await ctx.close();
    }
  }
}

// Forsidens top: «Tumbi Køkken» står på én linje, og Rosa og Bo er enten skjult eller mindst halvt så store som
// afsnittenes knapper (32 px). Før stod «Køkken» på en linje for sig på 820×1180, og dyrene var 22 px på 360 px
// (UI-review 27-10). 820×1180 er ikke i FORMER, så toppen måles her på én side, der skifter størrelse. Med fem afsnit
// stod titlen på to linjer på 1024×800 og 667×375 (e2e 01-11-2026). 901, 1100 og 1112 px er de trange steder ved
// grænserne for reglen 701-1099 px (code-review 02-11-2026)
async function forsideTop(browser) {
  console.log('[forside] titlen på én linje og dyrenes størrelse');
  const { ctx, side } = await nySide(browser, { viewport: { width: 820, height: 1180 }, hasTouch: true });
  await side.goto(BASE + '/index.html');
  await side.waitForSelector('.gruppe-knap');
  for (const [b, h] of [[820, 1180], [768, 1024], [744, 1133], [901, 800], [1024, 800], [1100, 800], [1112, 834], [1180, 820], [1280, 800], [390, 844], [375, 667], [360, 780], [844, 390], [667, 375]]) {
    await side.setViewportSize({ width: b, height: h });
    await vent(150);
    const t = await side.evaluate(() => {
      const h1 = document.querySelector('.forside-titel h1');
      const r = document.createRange();
      r.selectNodeContents(h1);
      const linjer = new Set([...r.getClientRects()].filter((x) => x.width > 0).map((x) => Math.round(x.top))).size;
      const dyr = [...document.querySelectorAll('.forside-top > .forside-dyr')].map((d) => Math.round(d.getBoundingClientRect().width));
      const lup = document.querySelector('.forside-lup').getBoundingClientRect();
      const titel = document.querySelector('.forside-titel').getBoundingClientRect();
      return { linjer, dyr, lupRammer: lup.left < titel.right && titel.left < lup.right && lup.top < titel.bottom && titel.top < lup.bottom, lup: Math.round(Math.min(lup.width, lup.height)) };
    });
    tjek(!t.lupRammer && t.lup >= 48, 'forside ' + b + '×' + h + ': lupen er mindst 48 px og rammer ikke titlen (' + t.lup + ' px)');
    tjek(t.linjer === 1, 'forside ' + b + '×' + h + ': «Tumbi Køkken» står på én linje (' + t.linjer + ' linjer)');
    tjek(t.dyr.every((w) => w === 0 || w >= 32), 'forside ' + b + '×' + h + ': Rosa og Bo er skjult eller mindst 32 px brede (' + t.dyr.join(', ') + ' px)');
  }
  // Tolv knapper (v11 deler Kød i Gris og Ko). Har siden færre (en ældre index.json), klones den sidste knap, til der
  // er 12. Første række, antal rækker, mindstemål og at rækkerne er fulde og står lige
  for (const [b, h, iRaekke, raekker, udenRul] of [[1180, 820, 6, 2, true], [1280, 800, 6, 2, true], [1024, 800, 6, 2, true], [901, 800, 3, 4, true],
    [820, 1180, 2, 6, true], [768, 1024, 2, 6, true], [390, 844, 2, 6, false], [360, 780, 2, 6, false], [844, 390, 3, 4, false], [667, 375, 2, 6, false]]) {
    await side.setViewportSize({ width: b, height: h });
    await vent(150);
    const t = await side.evaluate(() => {
      const ul = document.querySelector('.gruppe-knapper');
      while (ul.children.length < 12) {
        const li = ul.lastElementChild.cloneNode(true);
        li.setAttribute('data-klon', '');
        ul.append(li);
      }
      const knapper = [...ul.querySelectorAll('.gruppe-knap')].map((x) => x.getBoundingClientRect());
      const toppe = [...new Set(knapper.map((k) => Math.round(k.top)))].sort((x, y) => x - y);
      const sidste = knapper.filter((k) => Math.round(k.top) === toppe.at(-1));
      const g = ul.getBoundingClientRect();
      const cs = getComputedStyle(ul);
      const venstre = Math.min(...sidste.map((k) => k.left)) - (g.left + parseFloat(cs.paddingLeft));
      const hoejre = g.right - parseFloat(cs.paddingRight) - Math.max(...sidste.map((k) => k.right));
      return { antal: knapper.length, iRaekke: knapper.filter((k) => Math.round(k.top) === toppe[0]).length, raekker: toppe.length,
        skaev: Math.round(Math.abs(venstre - hoejre)), bund: Math.max(...knapper.map((k) => k.bottom)),
        hold: document.querySelector('.forside-voksen').getBoundingClientRect().bottom, H: innerHeight,
        mindst: [Math.round(Math.min(...knapper.map((k) => k.width))), Math.round(Math.min(...knapper.map((k) => k.height)))] };
    });
    const hvor = '12 knapper på ' + b + '×' + h;
    tjek(t.antal === 12 && t.iRaekke === iRaekke && t.raekker === raekker, hvor + ': ' + iRaekke + ' i første række og ' + raekker + ' rækker (' + JSON.stringify(t) + ')');
    tjek(t.skaev <= 2, hvor + ': den sidste række er fuld og står lige (' + t.skaev + ' px skævt)');
    tjek(t.mindst[0] >= FORSIDE_MIN_BRED && t.mindst[1] >= FORSIDE_MIN_HOEJ, hvor + ': mindst ' + FORSIDE_MIN_BRED + '×' + FORSIDE_MIN_HOEJ + ' px (' + t.mindst.join('×') + ')');
    if (udenRul) tjek(t.hold <= t.H && t.bund <= t.H, hvor + ': alt kan ses uden at rulle (' + JSON.stringify(t) + ')');
    maal.push(hvor + ': ' + t.mindst.join('×') + ' px, bund ' + Math.round(t.hold) + ' på ' + t.H + ' px');
  }
  await side.evaluate(() => document.querySelectorAll('.gruppe-knapper > [data-klon]').forEach((li) => li.remove()));
  tjek(side.fejl.length === 0, 'forsidens top: ' + side.fejl.join(' | '));
  await ctx.close();
}

// v18: ugebåndet øverst på forsiden. Uret står fast på en onsdag (09-12-2026), så mandag og tirsdag er før, mandag er
// lavet (✓), fredag er fri, og dagens ret har et langt navn. På alle former: ingen brik under 64 px og intet uden for
// skærmen, og den første række knapper kan ses. På iPad på langs og desktop fra 1000 px ruller siden slet ikke, og på
// 901×800 kan holdet ses. Lave skærme på langs viser kun dagens ret og ingen titel. Næste uge: «Næste uge» uden «I dag»,
// og intet bånd på lave skærme. En tom plan: intet bånd, og «Ingen ugeplan endnu» står ved holdet
const UGE_RETTER = ['floedekartofler-med-skinke-og-broccoli', 'stegte-ris-med-aeg-aerter-og-majs', 'tomatris-fra-riskogeren',
  'tortellini-i-cremet-tomatsovs', null, 'medister-i-ovn', 'marcipankonfekt-med-dadler-og-valnoedder'];
async function gemUgeplan(side, mandag, retter) {
  await side.evaluate(async ({ mandag, retter }) => {
    const dage = retter.map((ret, i) => (ret ? { ret, af: ['bo', 'rosa', 'pip'][i % 3], n: 4 } : null));
    localStorage.setItem('kog-uge-v1', JSON.stringify({ v: 1, uge: mandag, dage, n: 4, prBarn: 1, rettet: null }));
    localStorage.removeItem('kog-familie-v1');
    if (retter[0]) {
      const ids = (await fetch('opskrifter/index.json').then((r) => r.json())).grupper.flatMap((g) => g.retter);
      (await import('/js/lager.js')).markerLavet(retter[0], mandag, ids);
    }
  }, { mandag, retter });
  await side.reload();
  await side.waitForSelector('.gruppe-knap');
}
const maalUge = (side) => side.evaluate(() => {
  const synlig = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const knapper = [...document.querySelectorAll('.uge-ret')].filter(synlig).map((b) => b.getBoundingClientRect());
  const g = [...document.querySelectorAll('.gruppe-knap')].map((x) => x.getBoundingClientRect());
  const top0 = Math.min(...g.map((k) => k.top));
  const W = innerWidth;
  const ude = [...document.querySelectorAll('.forside-uge, .forside-uge *, .forside-voksen *')].filter((e) => !e.closest('.sr-kun, svg'))
    .map((e) => e.getBoundingClientRect()).filter((r) => r.width && (r.right > W + 1 || r.left < -1)).length;
  const idag = document.querySelector('.uge-dag.idag .uge-ret');
  const titel = document.querySelector('.uge-titel');
  const baand = document.querySelector('.forside-uge');
  const tom = document.querySelector('.forside-voksen .forside-uge-tom');
  return { baand: baand && synlig(baand) ? Math.round(baand.getBoundingClientRect().height) : 0,
    dage: [...document.querySelectorAll('.uge-dag')].filter(synlig).length, idag: Boolean(idag && synlig(idag)),
    lavet: [...document.querySelectorAll('.uge-dag.lavet .uge-lavet')].filter(synlig).length,
    titel: titel && synlig(titel) ? titel.textContent : null, tom: tom && synlig(tom) ? tom.textContent : null,
    mindst: knapper.length ? [Math.round(Math.min(...knapper.map((k) => k.width))), Math.round(Math.min(...knapper.map((k) => k.height)))] : null,
    foersteRaekke: Math.round(Math.max(...g.filter((k) => Math.abs(k.top - top0) < 2).map((k) => k.bottom))),
    hold: Math.round(document.querySelector('.forside-voksen .voksen-hold').getBoundingClientRect().bottom),
    side: document.documentElement.scrollHeight, H: innerHeight, ude };
});
async function forsideUge(browser) {
  console.log('[forside] ugebåndet på alle former');
  const { ctx, side } = await nySide(browser, { viewport: { width: 1180, height: 820 }, hasTouch: true });
  await ctx.clock.setFixedTime(new Date(2026, 11, 9, 10, 0, 0));
  try {
    await side.goto(BASE + '/index.html');
    await side.waitForSelector('.gruppe-knap');
    await gemUgeplan(side, '2026-12-07', UGE_RETTER);
    for (const [b, h] of [[1180, 820], [1280, 800], [1024, 800], [960, 800], [901, 800], [820, 1180], [768, 1024], [744, 1133],
      [390, 844], [360, 780], [844, 390], [667, 375], [736, 414], [812, 375], [932, 430]]) {
      await side.setViewportSize({ width: b, height: h });
      await vent(150);
      const t = await maalUge(side);
      const hvor = 'ugebåndet på ' + b + '×' + h;
      const lav = h <= 520;
      if (lav) tjek(t.dage === 1 && t.idag && t.titel === null, hvor + ': kun dagens ret, uden titel (' + JSON.stringify(t) + ')');
      else tjek(t.dage === 7 && t.idag && t.lavet === 1 && /^Denne uge · uge \d+$/.test(t.titel), hvor + ': syv dage, dagens ret, ✓ på mandag og titlen (' + JSON.stringify(t) + ')');
      tjek(t.mindst && t.mindst[0] >= 64 && t.mindst[1] >= 64, hvor + ': brikkerne er mindst 64 px (' + JSON.stringify(t.mindst) + ')');
      tjek(t.ude === 0, hvor + ': ' + t.ude + ' elementer uden for skærmen');
      tjek(t.foersteRaekke <= t.H, hvor + ': den første række knapper kan ses (bund ' + t.foersteRaekke + ' på ' + t.H + ' px)');
      if (b >= 1000 && b > h) tjek(t.side <= t.H, hvor + ': siden ruller ikke (' + t.side + ' px på ' + t.H + ')');
      if (b === 901) tjek(t.hold <= t.H, hvor + ': holdet kan ses uden at rulle (bund ' + t.hold + ' på ' + t.H + ')');
      maal.push(hvor + ': båndet ' + t.baand + ' px, første række til ' + t.foersteRaekke + ', siden ' + t.side + ' px på ' + t.H);
    }
    await gemUgeplan(side, '2026-12-14', UGE_RETTER);
    for (const [b, h] of [[1180, 820], [390, 844], [360, 780], [844, 390]]) {
      await side.setViewportSize({ width: b, height: h });
      await vent(150);
      const t = await maalUge(side);
      const hvor = 'næste uge på ' + b + '×' + h;
      if (h <= 520) tjek(t.baand === 0, hvor + ': intet bånd på en lav skærm (' + JSON.stringify(t) + ')');
      else {
        tjek(t.dage === 7 && !t.idag && /^Næste uge · uge \d+$/.test(t.titel), hvor + ': syv dage uden «I dag» (' + JSON.stringify(t) + ')');
        tjek(t.mindst && t.mindst[0] >= 64 && t.mindst[1] >= 64, hvor + ': brikkerne er mindst 64 px (' + JSON.stringify(t.mindst) + ')');
      }
      tjek(t.ude === 0, hvor + ': ' + t.ude + ' elementer uden for skærmen');
    }
    await gemUgeplan(side, '2026-12-07', [null, null, null, null, null, null, null]);
    for (const [b, h] of [[1180, 820], [360, 780]]) {
      await side.setViewportSize({ width: b, height: h });
      await vent(150);
      const t = await maalUge(side);
      tjek(t.baand === 0 && t.tom === 'Ingen ugeplan endnu' && t.ude === 0, 'tom plan på ' + b + '×' + h + ': intet bånd og «Ingen ugeplan endnu» ved holdet (' + JSON.stringify(t) + ')');
    }
    await foto(side, 'forside-uge-tom-360');
    tjek(side.fejl.length === 0, 'forsidens ugebånd: ' + side.fejl.join(' | '));
  } finally {
    await ctx.close();
  }
}

// v18: dagens ret på ugebåndet har kun en del af rækken på langs og står med dyret ved siden af navnet på telefonen. Intet
// navn må deles midt i et ord, og på de skærme, der står i UGE_NAVNE_PAA med hele: true, må intet navn skæres af med «…»
// (-webkit-line-clamp). Hver rets navn sættes på dagens knap, som appen sætter det (kortNavn). Målt 07-12-2026 med dagens
// ret 3 af 9 dele af rækken og højst to linjer overalt: 35 af 255 navne skåret af på 1180×820, 63 på 1080×810, 31 på
// 360×780, og «kæmpesmåkage|r» delt på 1024×800. 1024×800 (dyret står ved navnet) skriver de afskårne som måling
const UGE_NAVNE_PAA = [[360, 780, true], [390, 844, true], [901, 800, true], [960, 800, true], [1024, 800, false], [1080, 810, true],
  [1133, 744, true], [1180, 820, true], [1280, 800, true]];
async function navneIBaandet(navne) {
  const { kortNavn } = await import('/js/tekst.js');
  const e = document.querySelector('.uge-dag.idag .uge-navn');
  if (!e || !e.getBoundingClientRect().width) return null;
  const delte = [];
  const skaaret = [];
  for (const [id, navn] of navne) {
    e.textContent = kortNavn(navn);
    const node = e.firstChild;
    const re = /\S+/g;
    let m;
    while ((m = re.exec(node.data))) {
      let forrige = null;
      for (let i = 0; i < m[0].length; i++) {
        const r = document.createRange();
        r.setStart(node, m.index + i);
        r.setEnd(node, m.index + i + 1);
        const q = [...r.getClientRects()].find((x) => x.width > 0);
        if (!q) continue;
        if (forrige && Math.abs(q.top - forrige.top) > 2 && !/[­-]/.test(m[0].slice(forrige.i, i))) {
          delte.push(id + ' «' + m[0].slice(0, i).replace(/­/g, '') + '|' + m[0].slice(i).replace(/­/g, '') + '»');
        }
        forrige = { top: q.top, i };
      }
    }
    if (e.scrollHeight > e.clientHeight + 1) skaaret.push(id);
  }
  return { bredde: Math.round(e.getBoundingClientRect().width), delte, skaaret };
}
async function ugeNavne(browser) {
  console.log('[forside] dagens navn på ugebåndet');
  const { ctx, side } = await nySide(browser, { viewport: { width: 1180, height: 820 }, hasTouch: true });
  await ctx.clock.setFixedTime(new Date(2026, 11, 9, 10, 0, 0));
  try {
    await side.goto(BASE + '/index.html');
    await side.waitForSelector('.gruppe-knap');
    await gemUgeplan(side, '2026-12-07', UGE_RETTER);
    const navne = index.map((id) => [id, RETTER[id].name]);
    for (const [b, h, hele] of UGE_NAVNE_PAA) {
      await side.setViewportSize({ width: b, height: h });
      await vent(150);
      await side.evaluate(() => document.fonts.ready);
      const hvor = 'ugebåndet på ' + b + '×' + h;
      const r = await side.evaluate(navneIBaandet, navne);
      tjek(r, hvor + ': dagens ret har intet synligt navn');
      if (!r) continue;
      tjek(!r.delte.length, hvor + ': dagens navn er delt midt i ordet uden bindestreg: ' + r.delte.join(', '));
      if (hele) tjek(!r.skaaret.length, hvor + ': dagens navn er skåret af med «…»: ' + r.skaaret.join(', '));
      maalNu(hvor + ': navnet ' + r.bredde + ' px, ' + r.delte.length + ' af ' + navne.length + ' delt midt i et ord, ' + r.skaaret.length + ' skåret af' +
        (r.skaaret.length ? ' (' + r.skaaret.slice(0, 5).join(', ') + ')' : ''));
    }
    tjek(side.fejl.length === 0, 'dagens navn på ugebåndet: ' + side.fejl.join(' | '));
  } finally {
    await ctx.close();
  }
}

async function former(browser) {
  // E2E_FORMER=se-land,land begrænser skærmformerne (standard: alle)
  const valgte = FORMER.filter((s) => !process.env.E2E_FORMER || process.env.E2E_FORMER.split(',').includes(s.navn));
  for (const sk of valgte) {
    const n = sk.navn;
    const lav = sk.viewport.height <= 520;
    console.log('[' + n + '] skærmform ' + sk.viewport.width + '×' + sk.viewport.height);
    const { ctx, side } = await nySide(browser, sk);
    // iPad mini på højkant har to kolonner som iPad'en (744×1133 fik før iPhone-layoutet: én kolonne og en 640 px bred «Næste»)
    const ipadKolonner = sk.viewport.width >= 701 && !lav;
    // På langs og fra 901 px står «Fortsæt» til højre i samme række som de andre knapper (som på iPad'en på langs)
    const fortsaetHoejre = lav || sk.viewport.width >= 901;
    const kolonner = (sel) => side.evaluate((s) => getComputedStyle(document.querySelector('#app > .skaerm:not([data-gammel]) ' + s)).gridTemplateColumns.split(' ').length, sel);
    await side.goto(BASE + '/index.html');
    await side.waitForSelector('.gruppe-knap');
    await side.waitForFunction(() => [...document.images].every((i) => i.complete && i.naturalWidth));

    // Forsiden: første række uden at rulle, den sidste knap kan rulles frem, navnene bliver i knapperne, og intet vandret rul.
    // iPad-formerne på langs og på højkant skal kunne se alle knapper uden at rulle
    const rul = await forsideRulning(side);
    tjek(rul.foersteUnder <= 0, n + ' forside: den første række knapper skæres ' + rul.foersteUnder + ' px af forneden');
    tjek(rul.kig == null || rul.kig >= KIG_MIN, n + ' forside: næste række kigger kun ' + rul.kig + ' px frem (mindst ' + KIG_MIN + ', så man kan se, at siden kan rulles)');
    tjek(rul.sidsteSes, n + ' forside: den sidste knap skal kunne rulles helt frem ' + JSON.stringify(rul));
    tjek(rul.navnUd.length === 0, n + ' forside: navnet stikker ud af knappen på ' + rul.navnUd.join(', '));
    maal.push(n + ' forside: ' + rul.iFoersteRaekke + ' knapper i første række, rullet ' + rul.rullet + ' px for at nå den sidste');
    await tjekForsideKnapper(side, n + ' forside', { udenRul: ipadKolonner });
    await tjekUndertekst(side, n + ' forside');
    await tjekLayout(side, n + ' forside');
    await foto(side, n + '-former-forside');
    await tjekGruppeTryk(side, n + ' forside');
    await tjekMinuttal(side, n + ' grupperne');
    await side.evaluate(() => { location.hash = '#/'; });
    await side.waitForSelector('.gruppe-knap');

    // Fremskridtet med timer-pillen: boller har 16 trin, og timeren fra trin 8 kører på trin 9 og er færdig på trin 13
    if (sk.viewport.width <= 760) {
      for (const [nr, slutOm, hvad] of [[9, 25 * 60000, 'kører'], [13, -1000, 'er færdig']]) {
        await medGemt(side, { timer: { ret: 'boller', nr: 8, sek: 1800, slutOm } }, '#/ret/boller/trin/' + nr);
        await side.waitForSelector('.trin .topbar .pille:not([hidden])');
        const top = await topbarMaal(side);
        const hvor = n + ' boller trin ' + nr + ' (timeren ' + hvad + ')';
        tjek(top.mindsteStreg >= 10, hvor + ': fremskridtets streger skal være mindst 10 px brede (' + top.mindsteStreg + ' px)');
        tjek(!top.overlap, hvor + ': fremskridtet ligger ind over pillen (fremskridt ' + top.frem + ', pille ' + top.pille + ')');
        maal.push(hvor + ': mindste streg ' + top.mindsteStreg + ' px');
        await tjekLayout(side, hvor, { knapperSes: true });
        if (nr === 9) await foto(side, n + '-former-pille');
        // Uden :has (iOS under 15.4) står pillen ved siden af fremskridtet, og «Tiden er gået» fylder for meget: dér viser
        // pillen «0:00». Reglen står i @supports not selector(:has(*)) og må ikke gælde her, hvor WebKit kan :has.
        // Den prøves ved at lægge dens regler ind i arket uden @supports og tage dem ud igen
        if (nr === 13) {
          const u = await side.evaluate(() => {
            const vist = () => [...document.querySelectorAll('#app > .skaerm:not([data-gammel]) .topbar .pille > span')]
              .filter((e) => getComputedStyle(e).display !== 'none').map((e) => e.textContent.trim()).join(' + ');
            let regel = null;
            let ark = null;
            for (const a of document.styleSheets) {
              for (const r of a.cssRules) if (r instanceof CSSSupportsRule && /not\s*\(?\s*selector\(\s*:has\(/.test(r.conditionText)) { regel = r; ark = a; }
            }
            const ud = { kanHas: CSS.supports('selector(:has(*))'), medHas: vist(), regel: !!regel, udenHas: null };
            if (regel) {
              const n = ark.cssRules.length;
              for (const r of regel.cssRules) ark.insertRule(r.cssText, ark.cssRules.length);
              ud.udenHas = vist();
              while (ark.cssRules.length > n) ark.deleteRule(ark.cssRules.length - 1);
            }
            return ud;
          });
          tjek(u.kanHas && u.medHas === 'Tiden er gået', hvor + ': med :has skal pillen sige «Tiden er gået» ' + JSON.stringify(u));
          tjek(u.regel && u.udenHas === '0:00', hvor + ': uden :has (iOS under 15.4) skal pillen vise «0:00» (@supports not selector(:has(*))) ' + JSON.stringify(u));
        }
      }
    }

    // Retten med og uden «Fortsæt»: knapperne kan ses uden at rulle, og «Fortsæt» står først, over de andre.
    // På langs er der kun højde til én række knapper: dér står «Fortsæt» til højre som på iPad (og fra 901 px).
    // Kødsovs har 12 ingredienser: på 768×1024 lå print og «Start forfra» under kanten. Pizzasnegle har den længste
    // liste (15) og den længste «personer og tid». «Fortsæt» står ved det næstsidste trin, så kødsovs (13 trin) og
    // pizzasnegle (23) har to cifre, som den bredeste «Fortsæt»
    let mindst = null; // den mindste luft mellem personer og tid og bunden på langs (skrives ud som måling)
    const noterLuft = (meta, hvor) => { if (!mindst || meta.bundTop - meta.bund < mindst.luft) mindst = { luft: meta.bundTop - meta.bund, hvor }; };
    for (const ret of RET_FORMER) {
      for (const fortsaet of [false, true]) {
        await medGemt(side, { sidste: fortsaet ? { ret, nr: ret === 'pandekager' ? 7 : RETTER[ret].recipeInstructions.length - 1 } : null }, '#/ret/' + ret);
        await side.waitForSelector(fortsaet ? '.ret .fortsaet' : '.ret .start');
        const hvor = n + ' ret ' + ret + (fortsaet ? ' med Fortsæt' : '');
        await tjekLayout(side, hvor, { knapperSes: true });
        // Lange sammensatte ord deles med bindestreg som på forsidens kort (før blev de brudt midt i ordet uden streg)
        const deling = await side.evaluate(() => ['.ret-titel h1', '.ingr-navn'].map((s) => {
          const cs = getComputedStyle(document.querySelector('#app > .skaerm:not([data-gammel]) ' + s));
          return s + ': ' + (cs.hyphens || cs.webkitHyphens);
        }));
        tjek(deling.every((d) => d.endsWith(': auto')), hvor + ': lange ord skal deles med bindestreg (' + deling.join(', ') + ')');
        if (ipadKolonner) tjek(await kolonner('.ret-indhold') === 2, hvor + ': billedet og ingredienserne skal stå i to kolonner som på iPad (' + await kolonner('.ret-indhold') + ')');
        // Billedet, navnet og personer og tid ses ved første visning på alle skærme (på 844×390 lå linjen halvt under
        // bunden, og på 901×800 og 744×1133 lå pizzasneglenes under den)
        await side.waitForFunction(() => [...document.images].every((i) => i.complete && i.naturalWidth)); // billedet giver højden
        await retHoved(side, hvor);
        if (lav) {
          // På langs er bunden én række, og navnet står over den (667×375 fik iPhone-bunden: 179 px = 48 %, navnet under den)
          const navn = await modBund(side, '.ret-titel h1');
          tjek(navn.hoejde <= navn.H * 0.25, hvor + ': bunden fylder ' + navn.hoejde + ' af ' + navn.H + ' px (højst 25 %)');
          noterLuft(await modBund(side, '.meta'), hvor);
          // Knapperne står på én række (de er centreret lodret, så rækken tælles på midten: print er lavere end «Start»).
          // Luften i rækken (skubbet mellem knapperne) skrives ud: WebKit på Windows tegner med Trebuchet MS, iPhonen med
          // ui-rounded, så bredderne her er kun omtrentlige
          const raekke = await side.evaluate(() => {
            const h = document.querySelector('#app > .skaerm:not([data-gammel]) .handlinger');
            const k = [...h.querySelectorAll('button')].filter((b) => b.getClientRects().length).map((b) => b.getBoundingClientRect());
            const skub = h.querySelector('.skub');
            return { raekker: new Set(k.map((b) => Math.round((b.top + b.bottom) / 2))).size, luft: skub ? Math.round(skub.getBoundingClientRect().width) : null };
          });
          tjek(raekke.raekker === 1, hvor + ': bunden på langs skal være én række knapper (' + raekke.raekker + ' rækker)');
          maal.push(hvor + ': luft i bundens række ' + raekke.luft + ' px');
        }
        if (fortsaet) {
          // Tab-rækkefølgen: «Fortsæt» er den første knap i bunden (før kom den efter print og «Start forfra», selvom den stod øverst),
          // og uden for «på langs» følger Tab knapperne, som de står. På langs står «Fortsæt» til højre som «Næste»
          const r = await side.evaluate(() => [...document.querySelectorAll('#app > .skaerm:not([data-gammel]) .handlinger button')].map((b) => {
            const k = b.getBoundingClientRect();
            return { navn: b.classList.contains('fortsaet') ? 'Fortsæt' : b.classList.contains('forfra') ? 'Start forfra' : 'Print', top: Math.round(k.top), bund: Math.round(k.bottom), venstre: Math.round(k.left) };
          }));
          const tab = r.map((x) => x.navn).join(' → ');
          tjek(r[0].navn === 'Fortsæt', hvor + ': «Fortsæt» skal være den første knap i bunden med Tab (' + tab + ')');
          if (!fortsaetHoejre) {
            const ses = [...r].sort((a, b) => (a.top < b.bund && b.top < a.bund ? a.venstre - b.venstre : a.top - b.top)).map((x) => x.navn).join(' → ');
            tjek(ses === tab, hvor + ': Tab skal følge knapperne, som de står (Tab ' + tab + ', ses ' + ses + ')');
          } else {
            const v = Object.fromEntries(r.map((x) => [x.navn, x.venstre]));
            tjek(v['Fortsæt'] > v['Start forfra'], hvor + ': på langs og fra 901 px skal «Fortsæt» stå til højre for «Start forfra» ' + JSON.stringify(v));
          }
        }
        if (fortsaet && !fortsaetHoejre) {
          const k = await side.evaluate(() => Object.fromEntries(['.fortsaet', '.forfra', '.print-knap']
            .map((s) => { const b = document.querySelector('.handlinger ' + s).getBoundingClientRect(); return [s, { top: Math.round(b.top), bund: Math.round(b.bottom), bredde: Math.round(b.width) }]; })));
          tjek(k['.fortsaet'].bund <= Math.min(k['.forfra'].top, k['.print-knap'].top) + 1, hvor + ': «Fortsæt» skal stå først, over de andre knapper ' + JSON.stringify(k));
          tjek(k['.fortsaet'].bredde > k['.forfra'].bredde, hvor + ': «Fortsæt» skal være bredere end «Start forfra» ' + JSON.stringify(k));
        }
        await foto(side, n + '-former-ret-' + ret + (fortsaet ? '-fortsaet' : ''));
        await tabIBunden(side, hvor);
        // Den sidste ingrediens med fokus (Tab, VoiceOver) rulles op over den faste bund, ikke ind under den
        await side.evaluate(() => {
          window.scrollTo(0, 0);
          const a = [...document.querySelectorAll('#app > .skaerm:not([data-gammel]) .ret-indhold .ingr')];
          a[a.length - 1].focus();
        });
        await vent(150);
        const sidst = await side.evaluate(() => {
          const a = [...document.querySelectorAll('#app > .skaerm:not([data-gammel]) .ret-indhold .ingr')];
          return { knap: Math.round(a[a.length - 1].getBoundingClientRect().bottom), bund: Math.round(document.querySelector('#app > .skaerm:not([data-gammel]) .handlinger').getBoundingClientRect().top) };
        });
        tjek(sidst.knap <= sidst.bund, hvor + ': den sidste ingrediens med fokus ligger under den faste bund (knappens bund ' + sidst.knap + ' > bundens top ' + sidst.bund + ')');
      }
    }

    // De øvrige retter på de laveste iPhones på langs, iPad mini på højkant og de smalle desktopvinduer: billedet, navnet
    // og personer og tid står også over den faste bund, med og uden «Fortsæt». På 667×375 brydes «personer og tid» på to
    // linjer for pizzasnegle, brownie og blondie, og med et billede på 22svh lå den anden linje 18 px under bunden.
    // Kun målingen her: resten af retten er tjekket ovenfor.
    // Adressen skiftes uden genindlæsning: retten læser «Fortsæt» i kog-v1, hver gang den tegnes. Med medGemt hentede
    // service workeren alle 52 opskrifter fra nettet ved hver genindlæsning, ca. 6.000 forespørgsler pr. skærmform, hver
    // med sin egen TCP-forbindelse (py -m http.server svarer med HTTP/1.0). Efter se-land og plus-land stod op til 16.368
    // forbindelser i TIME_WAIT (Windows har 16.384 dynamiske porte), Windows måtte genbruge porte (Tcpip-hændelse 4227),
    // og x-land fik ingen forbindelse og stod i 30 s (23-10). To runder (uden og med «Fortsæt»), så adressen altid skifter.
    // To runder er 504 skift (252 retter), og WebKit afviser over ca. 200 pr. 10 s i samme dokument (se heleVejen): målt
    // 18-11-2026 afviste den 15 skift i 14 kørsler af løkken (201-222 skift pr. 10 s), og e2e ventede så 30 s på «Fortsæt»
    // (17-11 på 960×800 og 667×375). Efter NYT_DOKUMENT_EFTER skift åbnes retten derfor i et nyt dokument
    if (RET_ALLE_PAA.includes(n)) {
      const andre = index.filter((r) => !RET_FORMER.includes(r));
      let skift = NYT_DOKUMENT_EFTER; // den første ret åbnes i et nyt dokument: delene ovenfor har også skiftet adresse
      for (const fortsaet of [false, true]) {
        for (const ret of andre) {
          const hvor = n + ' ret ' + ret + (fortsaet ? ' med Fortsæt' : '');
          await side.evaluate(({ ret, nr }) => {
            localStorage.setItem('kog-v1', JSON.stringify({ v: 1, sidste: nr ? { ret, nr, tid: Date.now() } : null, timer: null }));
          }, { ret, nr: fortsaet ? RETTER[ret].recipeInstructions.length - 1 : 0 });
          if (skift >= NYT_DOKUMENT_EFTER) {
            skift = 0;
            await side.goto('about:blank'); // goto til en adresse, der kun skifter efter #, bliver i samme dokument
            await side.goto(BASE + '/index.html#/ret/' + ret);
          } else {
            skift++;
            await gaaTil(side, '#/ret/' + ret, hvor, { gammel: true });
          }
          await side.waitForSelector('#app > .ret:not([data-gammel]) ' + (fortsaet ? '.fortsaet' : '.start'));
          await side.waitForFunction(() => [...document.images].every((i) => i.complete && i.naturalWidth)); // billedet giver højden
          await retHoved(side, hvor);
          if (lav) noterLuft(await modBund(side, '.meta'), hvor);
        }
      }
    }
    if (mindst) maal.push(n + ' ret: mindst ' + mindst.luft + ' px luft mellem personer og tid og bunden (' + mindst.hvor + ')');

    // Trinene: «Næste» kan ses uden at rulle, også på langs (et almindeligt trin, et voksen-trin med timer, en lang note)
    for (const [ret, nr] of [['pandekager', 3], ['pandekager', 10], ['boller', 9]]) {
      // Den gamle skærm mærkes: adressen skifter med det samme, men skærmen først ved hashchange, og et trin ligner et andet.
      // Uden mærket målte testen det forrige trin (rullet af fokus-tjekket nedenfor) og tog billede af det
      const hash = '#/ret/' + ret + '/trin/' + nr;
      await side.evaluate((h) => { document.querySelector('#app > .skaerm').dataset.gammel = '1'; location.hash = h; }, hash);
      await side.waitForFunction(() => !!document.querySelector('#app > .trin:not([data-gammel]) h1') && [...document.images].every((i) => i.complete && i.naturalWidth));
      await tjekLayout(side, n + ' ' + ret + ' trin ' + nr, { knapperSes: true });
      if (ipadKolonner) tjek(await kolonner('.scene') === 2, n + ' ' + ret + ' trin ' + nr + ': billedet og teksten skal stå i to kolonner som på iPad (' + await kolonner('.scene') + ')');
      // Billedet ses også uden at rulle: det står over den faste bund (på langs lå det midt i en høj tekstkolonne)
      const bil = await side.evaluate(() => ({
        rul: Math.round(window.scrollY),
        billede: Math.round(document.querySelector('.verbum-ramme').getBoundingClientRect().bottom),
        bund: Math.round(document.querySelector('.handlinger').getBoundingClientRect().top),
      }));
      tjek(bil.rul === 0 && bil.billede <= bil.bund, n + ' ' + ret + ' trin ' + nr + ': billedet skal ses over bunden uden at rulle ' + JSON.stringify(bil));
      // … og det samme gør trinteksten (på 667×375 lå den under bunden)
      const tekst = await modBund(side, '#trin-tekst');
      tjek(tekst.bund <= tekst.bundTop, n + ' ' + ret + ' trin ' + nr + ': trinteksten skal ses over bunden uden at rulle ' + JSON.stringify(tekst));
      // På langs kan «Læs op» også ses uden at rulle: børnene kan ikke læse trinnet selv (på 844×390 lå den under bunden)
      if (lav) {
        const laes = await modBund(side, '.laes-op');
        tjek(laes.bund <= laes.bundTop, n + ' ' + ret + ' trin ' + nr + ': «Læs op» skal ses over bunden uden at rulle ' + JSON.stringify(laes));
      }
      if (nr === 10) await foto(side, n + '-former-trin-10');
      if (nr === 10) {
        // Advarselstrekanten (i stedet for «Hent en voksen») ses helt, uden at rulle, og er stor nok til at kunne genkendes
        const tr = await side.evaluate(() => {
          const b = document.querySelector('.voksen-trekant').getBoundingClientRect();
          const bund = document.querySelector('.handlinger').getBoundingClientRect().top;
          return { top: Math.round(b.top), bund: Math.round(b.bottom), hoejde: Math.round(b.height), venstre: Math.round(b.left), hoejre: Math.round(b.right), bundTop: Math.round(bund), W: innerWidth };
        });
        tjek(tr.top >= 0 && tr.bund <= tr.bundTop && tr.venstre >= 0 && tr.hoejre <= tr.W && tr.hoejde >= 54,
          n + ' pandekager trin 10: trekanten skal ses helt over bunden og være mindst 54 px høj ' + JSON.stringify(tr));
      }
      // Når «Start timer» får fokus (Tab, VoiceOver), skal den rulles op over den faste bund, ikke blive liggende under den
      if (nr === 10) {
        await side.evaluate(() => window.scrollTo(0, 0));
        await side.locator('.timer-start').focus();
        await vent(100);
        const f = await side.evaluate(() => ({
          knap: Math.round(document.querySelector('.timer-start').getBoundingClientRect().bottom),
          bund: Math.round(document.querySelector('.handlinger').getBoundingClientRect().top),
        }));
        tjek(f.knap <= f.bund, n + ' pandekager trin 10: «Start timer» med fokus ligger under den faste bund (knappens bund ' + f.knap + ' > bundens top ' + f.bund + ')');
      }
      await tabIBunden(side, n + ' ' + ret + ' trin ' + nr);
    }

    // Kører en anden timer (sovsen på trin 8), er «Start timer» på trin 10 falmet med en forklaring under sig.
    // Får knappen fokus, skal forklaringen også ses over den faste bund (på 390 px lå den under bunden)
    await medGemt(side, { timer: { ret: 'koedsovs', nr: 8, sek: 1200, slutOm: 15 * 60000 } }, '#/ret/koedsovs/trin/10');
    await side.waitForSelector('.timer.optaget .timer-optaget');
    await side.waitForFunction(() => [...document.images].every((i) => i.complete && i.naturalWidth));
    await side.evaluate(() => window.scrollTo(0, 0));
    if (lav) {
      // Voksen-trinnet med timer og note er det højeste: «Læs op» står stadig over bunden
      const laes = await modBund(side, '.laes-op');
      tjek(laes.bund <= laes.bundTop, n + ' kødsovs trin 10: «Læs op» skal ses over bunden uden at rulle ' + JSON.stringify(laes));
      await foto(side, n + '-former-koedsovs-10');
    }
    await side.locator('.timer-start').focus();
    await vent(150);
    const optaget = await modBund(side, '.timer-optaget');
    tjek(optaget.bund <= optaget.bundTop, n + ' kødsovs trin 10 (en anden timer kører): forklaringen under «Start timer» med fokus ligger under den faste bund ' + JSON.stringify(optaget));

    // Færdig-skærmen: «Læs op» og «Til forsiden» kan ses uden at rulle (på 844×390 lå de under kanten), og konfettien
    // holder stadig afstand til teksten. Uden bevægelse står konfettien med det samme, hvor den ellers lander
    await side.emulateMedia({ reducedMotion: 'reduce' });
    await medGemt(side, {}, '#/ret/boller/faerdig');
    await side.waitForSelector('.faerdig h1');
    await side.waitForFunction(() => [...document.images].every((i) => i.complete && i.naturalWidth));
    await tjekLayout(side, n + ' færdig');
    const fk = await side.evaluate(() => ({ H: innerHeight, knapper: [...document.querySelectorAll('.faerdig .status-knapper .knap')].map((k) => Math.round(k.getBoundingClientRect().bottom + window.scrollY)) }));
    tjek(fk.knapper.length === 2 && fk.knapper.every((b) => b <= fk.H), n + ' færdig: «Læs op» og «Til forsiden» skal kunne ses uden at rulle ' + JSON.stringify(fk));
    const afstand = await konfettiAfstand(side);
    tjek(afstand >= 16, n + ' færdig: konfettien skal holde mindst 16 px fra overskriften og teksten (nærmeste: ' + afstand + ' px)');
    await foto(side, n + '-former-faerdig');
    await side.emulateMedia({ reducedMotion: null });
    tjek(side.fejl.length === 0, n + ' (skærmformer): ' + side.fejl.join(' | '));
    await ctx.close();
  }
}

// ---------- Trinets indhold over den faste bund på telefonen (UI-review 10-11-2026, fund A) ----------
// Voksen-noten (ofte en sikkerhedstekst) lå under den faste bund ved rulning 0, og intet viste, at der var mere tekst:
// 4 trin på 390×844 (op til 60 px, gulerodssmoothie trin 6) og 53 af de 246 nye madpakke-trin på 360×780. Nu giver
// billedet efter (app.css). For alle trin i alle retter, også de skiftede og nye trin i retten med mere grønt
// (trinbundTrin), skal bunden af trinets sidste indhold (teksten, ikonerne, «Læs op», timeren og noten) stå over toppen
// af den faste bund ved rulning 0. 390×826 er iPhonen på 390×844 med sin safe-area: på en iPhone er bunden 18 px højere
// end her, hvor env() er 0, og den kræves. 360×780 kan ikke nås for alle trin, uden at billedet kommer under sit mindste
// mål (140 px; dino-vulkan trin 10 skulle have 57 px), så dér skrives antallet som måling. Det mindste billede og
// antallet af trin med et mindre billede end normalt skrives også.
// 390×779 er samme iPhone, når appen er lagt på hjemmeskærmen: med status-bar-style «default» (index.html) står siden
// under statuslinjen og er måske 47 px lavere (844 − 47 − 18 = 779). Det er ikke set på en rigtig iPhone, så dér er
// antallet også kun en måling, og kravet på 390×826 er det samme som før.
// E2E_TRINBUND_RETTER=a,b begrænser retterne, E2E_TRINBUND_SKAERME=w360,iphone-status skærmene
// Hvor der ikke er krav, må listen ikke vokse i stilhed: trinene, der var under bunden ved seneste kørsel, står i
// W360_KENDT og STATUS_KENDT, og et trin, der ikke står dér, fejler (review K13 17-11: et loft på et antal lod et nyt trin
// komme ind i stilhed, når et kendt kom over bunden). Et kendt trin, der kommer over bunden, skrives som måling, så det kan
// tages af listen. 360×780: dino-vulkan trin 10 (62 px) og medister-i-ovn trin 2 (16 px). 390×779: ingen. Før 17-11 var
// det 4 og 2 trin: noterne i sushi-bowl-med-tun trin 3 og stegte-ris-med-aeg-aerter-og-majs trin 2 var de længste, og
// «text-wrap: pretty» på noterne (review U12) gjorde
// stegte-ris' én linje længere. Noterne er kortet (329 → 258 og 296 → 248 tegn, review K5 og V8 17-11) med samme
// madsikkerhed (ris fra i går: kølet hurtigt, højst et døgn, varm hele vejen igennem), og pretty er beholdt.
// Målt 17-11 på de fire retter (e2e trinbund). Skal et trin på listen, er det et valg, der begrundes her
const W360_KENDT = ['dino-vulkan trin 10', 'medister-i-ovn trin 2'];
const STATUS_KENDT = [];
const TRINBUND = [
  { navn: 'iphone-safe', viewport: { width: 390, height: 826 }, hasTouch: true, krav: true },
  { navn: 'w360', viewport: { width: 360, height: 780 }, hasTouch: true, krav: false, kendt: W360_KENDT },
  { navn: 'iphone-status', viewport: { width: 390, height: 779 }, hasTouch: true, krav: false, kendt: STATUS_KENDT },
];
// Rettens id i et trins navn fra trinbundTrin («dino-vulkan trin 10», «koedsovs grønt trin 3»)
const trinbundRet = (navn) => navn.replace(/ (grønt )?trin \d+$/u, '');
// Trinene, trinbund måler i en ret: alle grundrettens og de skiftede og nye trin i retten med mere grønt
// (#/ret/<id>/groen/trin/<nr>). js/groent.js giver netop dem en lydfil, der begynder med «groen-»; de andre er grundrettens
// trin med et andet nummer. Passer antallet ikke med rettelsen i opskriften («trin» og «nye_trin»), stopper delen, så de
// ikke falder fra i stilhed
function trinbundTrin(id) {
  const grund = RETTER[id].recipeInstructions.map((t, i) => ({ t, h: '#/ret/' + id + '/trin/' + (i + 1), navn: id + ' trin ' + (i + 1) }));
  const g = medMereGroent(RETTER[id]);
  if (!g) return grund;
  const groen = g.recipeInstructions.map((t, i) => ({ t, h: '#/ret/' + id + '/groen/trin/' + (i + 1), navn: id + ' grønt trin ' + (i + 1) }))
    .filter((x) => x.t.tumbi.lyd.startsWith('groen-'));
  const p = RETTER[id].tumbi.mere_groent;
  const skiftede = (p.trin || []).length + (p.nye_trin || []).length;
  if (groen.length !== skiftede) throw new Error(id + ': ' + groen.length + ' trin med «groen-»-lyd i retten med mere grønt, men rettelsen skifter eller tilføjer ' + skiftede);
  return grund.concat(groen);
}
async function trinOverBund(browser) {
  const retter = process.env.E2E_TRINBUND_RETTER ? process.env.E2E_TRINBUND_RETTER.split(',').map((x) => x.trim()) : index;
  const skaerme = process.env.E2E_TRINBUND_SKAERME ? process.env.E2E_TRINBUND_SKAERME.split(',').map((x) => x.trim()) : null;
  for (const sk of TRINBUND.filter((s) => !skaerme || skaerme.includes(s.navn))) {
    const n = sk.navn;
    console.log('[' + n + '] trinenes indhold over den faste bund på ' + sk.viewport.width + '×' + sk.viewport.height);
    const { ctx, side } = await nySide(browser, sk);
    const under = [];
    let antal = 0;
    let mindst = null;
    let mindre = 0;
    for (const id of retter) {
      // Et nyt dokument pr. ret: WebKit afviser over ca. 200 adresseskift pr. 10 s i samme dokument (se heleVejen)
      await side.goto('about:blank');
      await side.goto(BASE + '/index.html#/ret/' + id);
      await side.waitForSelector('.ret h1');
      for (const { t, h: adresse, navn } of trinbundTrin(id)) {
        const hvor = n + ' ' + navn;
        await gaaTil(side, adresse, hvor, { gammel: true });
        await side.waitForFunction((x) => {
          const h = document.querySelector('#app > .trin:not([data-gammel]) h1');
          return h && h.textContent === x;
        }, t.text, { timeout: 5000 }).catch(() => tjek(false, hvor + ': viste ikke «' + t.text + '»'));
        await side.waitForFunction(() => [...document.images].every((b) => b.complete), null, { timeout: 5000 }).catch(() => {});
        // Billedets normale og mindste mål regnes efter formlen i app.css (.verbum-ramme) og læses ikke fra CSS'en, som er
        // det, der testes
        const r = await side.evaluate(() => {
          window.scrollTo(0, 0);
          const ramme = document.querySelector('#app > .skaerm:not([data-gammel]) .verbum-ramme').getBoundingClientRect();
          return { billede: Math.round(ramme.height), bredde: Math.round(ramme.width),
            normal: Math.min(0.72 * innerWidth, 0.34 * innerHeight), mindstMaal: Math.min(140, 0.72 * innerWidth, 0.34 * innerHeight) };
        });
        // Bunden er .trin-tekst's egen: hedder den noget andet, stopper testen her (overBunden). Før blev bunden af
        // ingenting -Infinity, og alle trin stod over bunden
        const b = await overBunden(side, ['.trin-tekst']);
        antal++;
        const over = b.rul === 0 && b.ses;
        if (!over) under.push({ hvor, navn, px: b.bund - b.fast });
        if (sk.krav) tjek(over, hvor + ': trinets sidste indhold ligger under den faste bund ved rulning 0 (bund ' + b.bund + ' > bundens top ' + b.fast + ', rulning ' + b.rul + ')');
        tjek(Math.abs(r.billede - r.bredde) <= 1, hvor + ': billedet skal være rundt (' + r.bredde + '×' + r.billede + ' px)');
        tjek(r.billede >= r.mindstMaal - 1, hvor + ': billedet er mindre end sit mindste mål (' + r.billede + ' < ' + Math.round(r.mindstMaal) + ' px, min(140px, 72vw, 34svh))');
        if (!mindst || r.billede < mindst.px) mindst = { px: r.billede, hvor };
        if (r.billede < r.normal - 1) mindre++;
      }
    }
    under.sort((a, b) => b.px - a.px);
    const vaerst = under.slice(0, 5).map((u) => u.hvor + ' ' + u.px + ' px').join(', ');
    maalNu(n + ': ' + under.length + ' af ' + antal + ' trin har indhold under den faste bund ved rulning 0' + (under.length ? ' (værst ' + vaerst + ')' : ''));
    maalNu(n + ': mindste billede ' + mindst.px + ' px (' + mindst.hvor + '), mindre end normalt på ' + mindre + ' trin');
    if (!sk.krav) {
      const nye = under.filter((u) => !sk.kendt.includes(u.navn));
      tjek(!nye.length, n + ': ' + nye.length + ' trin har indhold under den faste bund ved rulning 0 og står ikke i den kendte liste: '
        + nye.map((u) => u.navn + ' ' + u.px + ' px').join(', '));
      const vaek = sk.kendt.filter((x) => retter.includes(trinbundRet(x)) && !under.some((u) => u.navn === x));
      if (vaek.length) maalNu(n + ': ' + vaek.join(', ') + ' har ikke længere indhold under den faste bund: tag dem af den kendte liste');
    }
    tjek(side.fejl.length === 0, n + ' (trinene over bunden): ' + side.fejl.join(' | '));
    await ctx.close();
  }
}

// ---------- Rettens navn på iPad på højkant (UI-review 10-11-2026, fund B) ----------
// I kolonnen ved siden af højttaleren (192 px på 768×1024) knækkede navnet midt i ordet: «Cowboybønn|er»,
// «fiskefrikadell|er», «grøntsagsstav|e» og «sandwichboll|er». Intet ord i nogen rets navn må deles, undtagen ved en
// blød bindestreg eller en bindestreg (fx «Rugbrøds-|madpakke» og «Tun-|snurrer»). Før rettelsen: 24 af 239 navne på
// 768×1024 og 8 på 820×1180. iPad mini på højkant (744×1133) er det smalleste i laget (701-900 px): uden rettelsen
// 34 af 239 (målt 10-11-2026). Hvor ofte højttaleren står under navnet, skrives som måling
const TITEL_PAA = [
  { navn: 'mini', viewport: { width: 744, height: 1133 }, hasTouch: true },
  { navn: 'tablet', viewport: { width: 768, height: 1024 }, hasTouch: true },
  { navn: 'air-hoej', viewport: { width: 820, height: 1180 }, hasTouch: true },
];
// I browseren: ord i elementerne, der er delt over to linjer et andet sted end ved en blød bindestreg eller en bindestreg.
// Linjen findes for hvert synligt tegn; en blød bindestreg, der ikke deler, har ingen bredde
function delteOrd(sel) {
  const ud = [];
  for (const e of document.querySelectorAll(sel)) {
    const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = w.nextNode())) {
      const re = /\S+/g;
      let m;
      while ((m = re.exec(node.data))) {
        let forrige = null;
        for (let i = 0; i < m[0].length; i++) {
          const r = document.createRange();
          r.setStart(node, m.index + i);
          r.setEnd(node, m.index + i + 1);
          const q = [...r.getClientRects()].find((x) => x.width > 0);
          if (!q) continue;
          if (forrige && Math.abs(q.top - forrige.top) > 2 && !/[\u00AD-]/.test(m[0].slice(forrige.i, i))) {
            ud.push(m[0].slice(0, i).replace(/\u00AD/g, '') + '|' + m[0].slice(i).replace(/\u00AD/g, ''));
          }
          forrige = { top: q.top, i };
        }
      }
    }
  }
  return ud;
}
async function titlerHoejkant(browser) {
  for (const sk of TITEL_PAA) {
    const n = sk.navn;
    console.log('[' + n + '] rettens navn på ' + sk.viewport.width + '×' + sk.viewport.height);
    const { ctx, side } = await nySide(browser, sk);
    const delte = [];
    let underNavn = 0;
    for (let i = 0; i < index.length; i++) {
      const id = index[i];
      // Et nyt dokument for hver 100 retter: WebKit afviser over ca. 200 adresseskift pr. 10 s i samme dokument
      if (i % 100 === 0) {
        await side.goto('about:blank');
        await side.goto(BASE + '/index.html#/ret/' + id);
      } else {
        await gaaTil(side, '#/ret/' + id, n + ' ' + id, { gammel: true });
      }
      await side.waitForFunction((x) => {
        const h = document.querySelector('#app > .ret:not([data-gammel]) .ret-titel h1 .sr-kun');
        return h && h.textContent === x;
      }, utenBloede(RETTER[id].name), { timeout: 5000 }).catch(() => tjek(false, n + ' ' + id + ': viste ikke retten'));
      const d = await side.evaluate(delteOrd, '#app > .ret:not([data-gammel]) .ret-titel h1 .titel-navn');
      tjek(!d.length, n + ' ' + id + ': navnet er delt midt i ordet uden bindestreg: ' + d.join(', '));
      if (d.length) delte.push(id);
      // Højttaleren står ved siden af navnet eller i midten under det; den er rund, og begge står inden for titlen
      const k = await side.evaluate(() => {
        const t = document.querySelector('#app > .ret:not([data-gammel]) .ret-titel');
        const a = t.getBoundingClientRect();
        const h = t.querySelector('h1').getBoundingClientRect();
        const r = t.querySelector('.stor-rund').getBoundingClientRect();
        const inde = (b) => b.left >= a.left - 1 && b.right <= a.right + 1;
        return { under: r.top >= h.bottom - 1, rund: Math.abs(r.width - r.height) <= 1, inde: inde(h) && inde(r) };
      });
      tjek(k.rund && k.inde, n + ' ' + id + ': højttaleren skal være rund, og navn og højttaler skal stå inden for titlen');
      if (k.under) underNavn++;
    }
    maalNu(n + ': ' + delte.length + ' af ' + index.length + ' retters navn er delt midt i et ord' + (delte.length ? ' (' + delte.slice(0, 8).join(', ') + ')' : ''));
    maalNu(n + ': højttaleren står under navnet på ' + underNavn + ' af ' + index.length + ' retter og ved siden af det på resten');
    tjek(side.fejl.length === 0, n + ' (rettens navn): ' + side.fejl.join(' | '));
    await ctx.close();
  }
}

// ---------- Trinets tekst uden ét ord alene på en linje (review U6, 17-11-2026) ----------
// Den store tekst til barnet: «Pensl dem med / hvidløgssmør.», «Hæld sovsen og / grøntsagerne / på panden.», «Rør olie og /
// hvidløgspulver / sammen i en kop.» og «Drys sesam på / risbollerne.» (390 px, de tre også ved 1180 px). text-wrap: balance
// i .trin-tekst h1 deler linjerne ligeligt, så et langt ord ender alene. Rettet i teksten (ny Røst-lyd). Kebab trin 8 er
// samme slags (review U2, 15-11). Målt med tjekKnapOrd på de skærme, fundene blev set på, plus 360 px
const TRIN_UDEN_ENSOMME = [['hvidloegsnaan', 16], ['japansk-keema-karry', 11], ['pizzabroed-med-hvidloeg-og-ost', 10],
  ['risboller-med-tun-og-majs', 10], ['hjemmelavet-kebab', 8]];
const TRIN_ORD_PAA = [
  { navn: 'w360', viewport: { width: 360, height: 780 }, hasTouch: true },
  SKAERME.find((s) => s.navn === 'iphone'),
  SKAERME.find((s) => s.navn === 'ipad'),
];
async function trinUdenEnsommeOrd(browser) {
  for (const sk of TRIN_ORD_PAA) {
    const { ctx, side } = await nySide(browser, sk);
    for (const [id, nr] of TRIN_UDEN_ENSOMME) {
      const hvor = sk.navn + ' ' + id + ' trin ' + nr;
      const tekst = RETTER[id].recipeInstructions[nr - 1].text;
      await side.goto(BASE + '/index.html#/ret/' + id + '/trin/' + nr);
      const vist = await side.waitForFunction((x) => document.querySelector('#app > .trin:not([data-gammel]) #trin-tekst')?.textContent === x,
        tekst, { timeout: 5000 }).then(() => true, () => false);
      tjek(vist, hvor + ': viste ikke trinnet');
      if (vist) await tjekKnapOrd(side, '#app > .trin:not([data-gammel]) #trin-tekst', hvor, 'trinets tekst');
    }
    tjek(side.fejl.length === 0, sk.navn + ' (trinets tekst): ' + side.fejl.join(' | '));
    await ctx.close();
  }
}

// ---------- Ingrediensernes og kortenes navne (review V1 og V3, 17-11-2026) ----------
// V1: i ingredienslisten blev lange navne delt midt i ordet uden tegn («grøntsagsb|ouillonter|ning», «kyllingebr|yst»,
// «kokosmæl|k»): 158 af 1993 navne på 360 px, 108 på 390, 23 på 1180 og 58 på 1280 (målt 17-11 i WebKit). medBloede
// (js/tekst.js) giver de lange ord bløde bindestreger, og intet ingrediensnavn i nogen ret må nu deles uden bindestreg.
// V3: et kort ord alene på en linje i kortets navn («Kikærteburger / i / fuldkornsbolle», «… med pølser og / majs»): 18 af
// 255 kort på 360 px og 4 på 390 px før kortNavn (js/tekst.js), 4 og 1 efter, og 0 før og efter på 1180, 844×390, 667×375,
// 768×1024 og 1280. KORT_ALENE_KENDT er dem, der er tilbage: det korte ord kan kun undgås ved at dele et ord med et stykke
// på højst 4 bogstaver alene til sidst («senneps- / sovs»). Andre kort må ikke få det. Listen har kortets linjer, som de
// blev målt, ikke rettens id (review K13 17-11): en kendt ret, der bryder anderledes (et andet kort ord alene), fejler.
// iPad (1180) er med fra 17-11 med en tom liste, så et kort ord alene dér også fejler
const NAVNE_PAA = [
  { navn: 'w360', viewport: { width: 360, height: 780 }, hasTouch: true },
  ...SKAERME,
];
const KORT_NAVNE_PAA = ['w360', 'iphone', 'ipad'];
// Målt 17-11 (e2e titler). Kortets linjer adskilt af « / », uden bløde bindestreger; et hårdt mellemrum står som \u00a0
const KORT_ALENE_KENDT = {
  w360: ['Grøn porre- / kartoffelsuppe / med / bacondrys', 'Små / julemedister / boller', 'Flæskesteg / med / sprød\u00a0svær',
    'Nytårstorsk / med / sennepssovs'],
  iphone: ['Små / julemedister / boller'],
  ipad: [],
};
const kortAlene = (x) => x.id + ' «' + x.tekst + '»';
// I browseren: elementernes tekst, der fylder flere linjer og har en linje med kun ét ord på højst 4 bogstaver.
// Linjen findes for hvert synligt tegn. En linje, der slutter midt i et ord (ved en bindestreg eller en blød bindestreg,
// fx «Taco-» over «bradepande»), tæller ikke; et kort stykke af et delt ord alene på linjen efter («choko- / lade- / is») gør
function korteOrdAlene(sel) {
  const ud = [];
  for (const e of document.querySelectorAll(sel)) {
    const linjer = [];
    let forrige = ' ';
    const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
    for (let t; (t = w.nextNode());) {
      for (let i = 0; i < t.data.length; i++) {
        const c = t.data[i];
        const r = document.createRange();
        r.setStart(t, i);
        r.setEnd(t, i + 1);
        const q = [...r.getClientRects()].find((x) => x.width > 0);
        if (q) {
          const l = linjer.at(-1);
          if (l && Math.abs(q.top - l.top) <= q.height / 2) l.tekst += c;
          else {
            if (l) l.midtIOrd = !/\s/.test(forrige);
            linjer.push({ top: q.top, tekst: c, midtIOrd: false });
          }
        }
        forrige = c;
      }
    }
    const kort = (l) => {
      const tekst = l.tekst.replace(/\u00AD/g, '').trim();
      return !l.midtIOrd && tekst.split(/\s+/).length === 1 && tekst.replace(/[^\p{L}]/gu, '').length <= 4;
    };
    if (linjer.length > 1 && linjer.some(kort)) {
      ud.push({ id: e.closest('[data-ret]')?.dataset.ret, tekst: linjer.map((l) => l.tekst.replace(/\u00AD/g, '').trim()).join(' / ') });
    }
  }
  return ud;
}
async function navneUdenBrud(browser) {
  for (const sk of NAVNE_PAA) {
    const n = sk.navn;
    console.log('[' + n + '] ingrediensernes navne' + (KORT_NAVNE_PAA.includes(n) ? ' og kortenes navne' : ''));
    const { ctx, side } = await nySide(browser, sk);
    const delte = [];
    for (let i = 0; i < index.length; i++) {
      const id = index[i];
      // Et nyt dokument for hver 100 retter: WebKit afviser over ca. 200 adresseskift pr. 10 s i samme dokument
      if (i % 100 === 0) {
        await side.goto('about:blank');
        await side.goto(BASE + '/index.html#/ret/' + id);
      } else {
        await gaaTil(side, '#/ret/' + id, n + ' ' + id, { gammel: true });
      }
      const vist = await side.waitForFunction((x) => {
        const h = document.querySelector('#app > .ret:not([data-gammel]) .ret-titel h1 .sr-kun');
        return h && h.textContent === x && document.querySelector('#app > .ret:not([data-gammel]) .ingr-navn');
      }, utenBloede(RETTER[id].name), { timeout: 5000 }).then(() => true, () => false);
      tjek(vist, n + ' ' + id + ': viste ikke retten');
      if (!vist) continue;
      const d = await side.evaluate(delteOrd, '#app > .ret:not([data-gammel]) .ingr-navn');
      tjek(!d.length, n + ' ' + id + ': et ingrediensnavn er delt midt i ordet uden bindestreg: ' + d.join(', '));
      if (d.length) delte.push(id + ' (' + d.join(', ') + ')');
    }
    maalNu(n + ': ' + delte.length + ' af ' + index.length + ' retter har et ingrediensnavn, der er delt midt i et ord' + (delte.length ? ': ' + delte.slice(0, 5).join(', ') : ''));
    if (KORT_NAVNE_PAA.includes(n)) {
      const alene = [];
      for (const g of INDEX_GRUPPER) {
        await side.goto('about:blank');
        await side.goto(BASE + '/index.html#/gruppe/' + g.id);
        const vist = await side.waitForFunction((x) => document.querySelectorAll('.gruppe-skaerm .kort[data-ret] .kort-navn').length === x,
          g.retter.length, { timeout: 10000 }).then(() => true, () => false);
        tjek(vist, n + ' gruppe ' + g.id + ': viste ikke alle ' + g.retter.length + ' kort');
        if (!vist) continue;
        await side.evaluate(() => document.fonts.ready);
        const k = await side.evaluate(korteOrdAlene, '.gruppe-skaerm .kort[data-ret] .kort-navn');
        const nye = k.filter((x) => !KORT_ALENE_KENDT[n].includes(x.tekst));
        tjek(!nye.length, n + ' gruppe ' + g.id + ': kortets navn har et kort ord alene på en linje: ' + nye.map(kortAlene).join(', '));
        const d = await side.evaluate(delteOrd, '.gruppe-skaerm .kort[data-ret] .kort-navn');
        tjek(!d.length, n + ' gruppe ' + g.id + ': kortets navn er delt midt i ordet uden bindestreg: ' + d.join(', '));
        alene.push(...k);
      }
      maalNu(n + ': ' + alene.length + ' af ' + index.length + ' kort har et kort ord alene på en linje' + (alene.length ? ' (' + alene.map(kortAlene).join(', ') + ')' : ''));
      const vaek = KORT_ALENE_KENDT[n].filter((t) => !alene.some((x) => x.tekst === t));
      if (vaek.length) maalNu(n + ': ' + vaek.map((t) => '«' + t + '»').join(', ') + ' står ikke længere med et kort ord alene: tag dem af KORT_ALENE_KENDT');
    }
    tjek(side.fejl.length === 0, n + ' (navnene): ' + side.fejl.join(' | '));
    await ctx.close();
  }
}

// ---------- ⚡ på de lynhurtige retter, og navnene uden blød bindestreg (iPad) ----------
// ⚡ (lynMaerke i app.js) står på kortet eller rækken for hver ret på højst LYN_MIN minutter, hvor retterne vælges:
// forsiden, børnenes valg (#/uge/vaelg/<dyr>) og den voksnes valg til en dag (#/voksen/dag/<n>). Skærmlæseren får teksten
// præcis én gang (.sr-kun), og printet nævner det ikke (code review 31-10). Det forventede regnes af appens erLynhurtig,
// og wok-med-nudler (20 min) med og pandekager og kødsovs uden ⚡ holder testen ærlig, hvis retterne skifter.
// Navnene, skærmlæseren siger (aria-label og alt), timer-pillens navn og printets titel har ingen blød bindestreg
const LYN_TEKST = 'Hurtig: højst ' + LYN_MIN + ' minutter';
const erLyn = (id) => erLynhurtig({ minutter: isoTilMinutter(RETTER[id].totalTime) });
// Kortene eller rækkerne med data-ret: antal ⚡, og hvor mange gange teksten står i hele kortet og i dets .sr-kun
const lynPaa = (side, sel) => side.evaluate(({ sel, tekst }) => [...document.querySelectorAll(sel)].map((k) => ({
  id: k.dataset.ret,
  lyn: k.querySelectorAll('.lyn').length,
  tekst: k.textContent.split(tekst).length - 1,
  srKun: [...k.querySelectorAll('.sr-kun')].reduce((s, e) => s + e.textContent.split(tekst).length - 1, 0),
})), { sel, tekst: LYN_TEKST });
function tjekLyn(kort, hvor, uden) {
  const forkert = kort.filter((k) => {
    const n = erLyn(k.id) ? 1 : 0;
    return k.lyn !== n || k.tekst !== n || k.srKun !== n;
  });
  tjek(!forkert.length, hvor + ': ⚡ og «' + LYN_TEKST + '» (i .sr-kun) præcis én gang på de lynhurtige retter og ellers ikke (' + kort.length + ' kort; forkert: ' + JSON.stringify(forkert) + ')');
  const med = kort.find((k) => k.id === 'wok-med-nudler');
  const ikke = kort.find((k) => k.id === uden);
  tjek(med && med.lyn === 1 && med.tekst === 1, hvor + ': wok-med-nudler har ⚡ og teksten én gang (' + JSON.stringify(med) + ')');
  tjek(ikke && ikke.lyn === 0 && ikke.tekst === 0, hvor + ': ' + uden + ' har ingen ⚡ og ingen tekst (' + JSON.stringify(ikke) + ')');
}
const bloedeNavne = (side) => side.evaluate(() => [...document.querySelectorAll('[aria-label],[alt]')]
  .flatMap((e) => [e.getAttribute('aria-label'), e.getAttribute('alt')])
  .filter((t) => t && t.includes('\u00ad')).map((t) => t.replace(/\u00ad/g, '|')));

// ---------- Minuttallet på forsidens kort (til den voksne, Jimmy 31-10) ----------
// Hvert kort på forsiden med en tid (m.minutter fra totalTime, harTid i js/model.js) viser den som et lille tal
// (minutterTekst, fx «25 min») i tallerkenens nederste venstre hjørne: inde i billedets felt, ikke over ⚡, mindst
// 12,5 px og aria-hidden. Kortets navn for skærmlæseren får tiden som ord efter navnet («Tynde pandekager. 35 minutter.»).
// Uden tid eller med 0 minutter er der intet tal. Børnenes valg, dagens valg og printet har intet minuttal
const tidAf = (id) => isoTilMinutter(RETTER[id].totalTime);
const TIDER = Object.fromEntries(index.map((id) => [id, tidAf(id)]));
const forventetNavn = (id, min) => {
  const lyn = erLynhurtig({ minutter: min });
  const tid = Number.isFinite(min) && min > 0 ? '. ' + varighedTale(min * 60) + (lyn ? '' : '.') : '';
  return utenBloede(RETTER[id].name) + tid + (lyn ? '. ' + LYN_TEKST + '.' : '');
};
const tidTal = (side) => side.evaluate(() => document.querySelectorAll('.kort-tid').length);
// Pr. kort: minuttallet, dets felt og billedets og ⚡'s felt, og navnet regnet af indholdet som af skærmlæseren
// (tekst og alt, uden det, der er aria-hidden)
const minuttalPaa = (side) => overAlleGrupper(side, () => side.evaluate(() => {
  const felt = (e) => { const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; };
  const navnAf = (e) => [...e.childNodes].map((c) => (c.nodeType === 3 ? c.data
    : c.nodeType !== 1 || c.getAttribute('aria-hidden') === 'true' ? ''
      : c.tagName === 'IMG' ? c.getAttribute('alt') || '' : navnAf(c))).join('');
  return [...document.querySelectorAll('.gruppe-skaerm .kort[data-ret]')].map((k) => {
    const alle = k.querySelectorAll('.kort-tid');
    const t = alle[0];
    const lyn = k.querySelector('.lyn');
    return {
      id: k.dataset.ret,
      antal: alle.length,
      tekst: t ? t.textContent : null,
      skjult: t ? t.getAttribute('aria-hidden') === 'true' : null,
      px: t ? parseFloat(getComputedStyle(t).fontSize) : null,
      tal: t ? felt(t) : null,
      billede: felt(k.querySelector('.kort-billede')),
      lyn: lyn ? felt(lyn) : null,
      navn: navnAf(k).replace(/\u00ad/g, '').replace(/\s+/g, ' ').replace(/ \./g, '.').trim(),
      // Skærmlæseren sagde den bløde bindestreg og det hårde mellemrum fra kortNavn (review K9, 17-11)
      deling: /[\u00ad\u00a0]/.test(navnAf(k)),
    };
  });
}));
async function tjekMinuttal(side, hvor, tider = TIDER) {
  const kort = await minuttalPaa(side);
  const forkert = [];
  let mindstLuft = null; // mindste vandrette luft mellem tallet og ⚡ (en måling)
  for (const k of kort) {
    const min = tider[k.id];
    const fejlNavn = k.navn !== forventetNavn(k.id, min) ? 'navn «' + k.navn + '»'
      : k.deling ? 'blød bindestreg eller hårdt mellemrum i navnet til skærmlæseren' : null;
    if (!(Number.isFinite(min) && min > 0)) {
      if (k.antal || fejlNavn) forkert.push(k.id + ': uden tid, men ' + k.antal + ' tal, ' + (fejlNavn || 'navnet ok'));
      continue;
    }
    const f = [];
    if (k.antal !== 1) f.push(k.antal + ' tal');
    else {
      const { tal: t, billede: b, lyn: l } = k;
      if (k.tekst !== minutterTekst(min)) f.push('teksten «' + k.tekst + '»');
      if (!k.skjult) f.push('ikke aria-hidden');
      if (!(k.px >= 12.5)) f.push(k.px + ' px');
      if (t.l < b.l - 0.5 || t.r > b.r + 0.5 || t.t < b.t - 0.5 || t.b > b.b + 0.5) f.push('uden for billedet ' + JSON.stringify({ t, b }));
      if (Math.abs(t.l - b.l) > 1 || Math.abs(t.b - b.b) > 1) f.push('ikke i nederste venstre hjørne ' + JSON.stringify({ t, b }));
      if (l) {
        if (t.l < l.r && l.l < t.r && t.t < l.b && l.t < t.b) f.push('over ⚡ ' + JSON.stringify({ t, l }));
        const luft = Math.round((l.l - t.r) * 10) / 10;
        if (!mindstLuft || luft < mindstLuft.luft) mindstLuft = { luft, id: k.id, tal: Math.round(t.r - t.l), billede: Math.round(b.r - b.l) };
      }
    }
    if (fejlNavn) f.push(fejlNavn);
    if (f.length) forkert.push(k.id + ': ' + f.join(', '));
  }
  const medTid = kort.filter((k) => Number.isFinite(tider[k.id]) && tider[k.id] > 0).length;
  tjek(kort.length > 0 && !forkert.length, hvor + ': minuttallet (rettens tid, aria-hidden, mindst 12,5 px) i billedets nederste venstre hjørne, ikke over ⚡, og tiden i kortets navn på ' + medTid + ' af ' + kort.length + ' kort (forkert: ' + forkert.slice(0, 6).join(' | ') + (forkert.length > 6 ? ' … +' + (forkert.length - 6) : '') + ')');
  if (MAAL) {
    const bredest = kort.filter((k) => k.tal).map((k) => ({ id: k.id, tekst: k.tekst, tal: Math.round(k.tal.r - k.tal.l), billede: Math.round(k.billede.r - k.billede.l) }))
      .reduce((a, k) => (!a || k.tal > a.tal ? k : a), null);
    console.log('  MÅL ' + hvor + ': minuttal på ' + kort.filter((k) => k.antal).length + ' af ' + kort.length + ' kort; mindste luft til ⚡ ' + JSON.stringify(mindstLuft) + '; bredest ' + JSON.stringify(bredest) + '; skrift ' + [...new Set(kort.map((k) => k.px).filter(Boolean))].join('/') + ' px');
  }
}

async function lynOgNavne(browser) {
  const skaerm = SKAERME[0];
  const n = skaerm.navn;
  console.log('[' + n + '] ⚡ på de lynhurtige retter, og navnene uden blød bindestreg');
  tjek(erLyn('wok-med-nudler') && !erLyn('pandekager') && !erLyn('koedsovs'), n + ' ⚡: wok-med-nudler er lynhurtig, pandekager og kødsovs er ikke (totalTime)');
  const IPLAN = index.filter((id) => RETTER[id].tumbi.ugeplan === true);
  const bloede = new Set();
  const samlBloede = async (side) => (await bloedeNavne(side)).forEach((x) => bloede.add(x));
  const { ctx, side } = await nySide(browser, skaerm, { serviceWorkers: 'block' });

  // 1. Forsiden
  await side.goto(BASE + '/index.html');
  await side.waitForSelector('.gruppe-knap');
  const forside = await overAlleGrupper(side, async () => {
    await side.waitForFunction(() => [...document.images].every((i) => i.complete));
    await samlBloede(side);
    return lynPaa(side, '.gruppe-skaerm .kort[data-ret]');
  });
  tjek(forside.length === index.length, n + ' ⚡ grupperne: alle ' + index.length + ' kort (' + forside.length + ')');
  tjekLyn(forside, n + ' ⚡ grupperne', 'pandekager');
  maal.push(n + ' ⚡ grupperne: ' + forside.length + ' kort, ⚡ på ' + forside.filter((k) => k.lyn).map((k) => k.id).join(', '));
  await tjekMinuttal(side, n + ' minuttal grupperne');
  // Skærmlæserens navn fra Playwright selv (ariaSnapshot), for en ret med og en uden ⚡. Playwright sætter et mellemrum
  // mellem kortets dele («Tynde pandekager . 35 minutter.»), som ikke siges
  for (const id of ['pandekager', 'wok-med-nudler']) {
    await tilGruppe(side, GRUPPE_AF[id]);
    const snap = (await side.locator('.gruppe-skaerm .kort[data-ret="' + id + '"]').ariaSnapshot()).replace(/ \./g, '.');
    const navn = forventetNavn(id, tidAf(id));
    tjek(snap.includes('"' + navn + '"'), n + ' minuttal forsiden: Playwrights navn for ' + id + ' er «' + navn + '», uden tallet på billedet (' + snap.trim() + ')');
  }
  // Uden tid (totalTime mangler) og med 0 minutter: intet tal og ingen tid i navnet (harTid i js/model.js)
  const tilpas = { pandekager: (j) => { delete j.totalTime; }, koedsovs: (j) => { j.totalTime = 'PT0M'; } };
  for (const [id, fn] of Object.entries(tilpas)) {
    await side.route('**/opskrifter/' + id + '.json', async (route) => {
      const svar = await route.fetch();
      const json = await svar.json();
      fn(json);
      await route.fulfill({ response: svar, json });
    });
  }
  await side.goto('about:blank');
  await side.goto(BASE + '/index.html');
  await side.waitForSelector('.gruppe-knap');
  await tjekMinuttal(side, n + ' minuttal grupperne (pandekager uden tid, kødsovs 0 min)', { ...TIDER, pandekager: null, koedsovs: 0 });
  await side.unrouteAll({ behavior: 'wait' });

  // 2. Børnenes valg: alle sider med fire retter (Rosa). Et nyt dokument, så retterne hentes uden ændringerne ovenfor.
  //    Uden udvalg ser børnene højst 12 retter (fase 1 b, retterTilBoern i js/ugeplan.js), så de får et udvalg på 24 med
  //    alle de lynhurtige retter til ugeplanen og kødsovsen (uden ⚡). Udvalget fjernes igen efter tjekket
  const LYN_UDVALG = [...new Set([...IPLAN.filter(erLyn), 'koedsovs', ...IPLAN])].slice(0, 24);
  await side.goto('about:blank');
  await side.goto(BASE + '/index.html');
  await side.waitForSelector('.gruppe-knap');
  await side.evaluate((ids) => localStorage.setItem('kog-familie-v1', JSON.stringify({ v: 1, udvalg: { ids, rettet: '2026-11-05' } })), LYN_UDVALG);
  await side.goto(BASE + '/index.html#/uge/vaelg/rosa');
  await side.waitForSelector('.ret-gitter .ret-kort');
  const boern = [];
  let tidBoern = 0;
  for (let s = 0; s < IPLAN.length; s++) {
    const k = await lynPaa(side, '.ret-kort[data-ret]');
    boern.push(...k);
    tidBoern += await tidTal(side);
    await samlBloede(side);
    if (await side.locator('.side-naeste').evaluate((b) => b.disabled)) break;
    await tryk(side, '.side-naeste');
    await venterPaa(side, (f) => document.querySelector('.ret-kort')?.dataset.ret !== f, k[0].id, n + ' ⚡ børnenes valg: pilen frem skal vise de næste retter');
  }
  tjek(boern.length === LYN_UDVALG.length && new Set(boern.map((k) => k.id)).size === LYN_UDVALG.length && boern.every((k) => LYN_UDVALG.includes(k.id)),
    n + ' ⚡ børnenes valg: alle ' + LYN_UDVALG.length + ' retter i udvalget én gang (' + boern.length + ')');
  await side.evaluate(() => localStorage.removeItem('kog-familie-v1'));
  tjekLyn(boern, n + ' ⚡ børnenes valg', 'koedsovs');
  tjek(tidBoern === 0, n + ' minuttal: børnenes valg har intet minuttal (' + tidBoern + ' .kort-tid)');
  maal.push(n + ' ⚡ børnenes valg: ' + boern.length + ' kort på ' + Math.ceil(boern.length / 4) + ' sider, ⚡ på ' + boern.filter((k) => k.lyn).map((k) => k.id).join(', '));

  // 3. Den voksnes valg til mandag (vælg-tilstanden, v11), på iPad og ved 800 px, hvor billedet er 72 px
  for (const [b, h] of [[skaerm.viewport.width, skaerm.viewport.height], [800, 1000]]) {
    await side.setViewportSize({ width: b, height: h });
    await side.goto('about:blank');
    await side.goto(BASE + '/index.html#/voksen/dag/1');
    // #/voksen/dag/<n> ligger bag voksendelens lås (laasFor i js/voksen-del.js): et nyt dokument viser holdet først
    await side.waitForSelector('.voksen-vagt');
    await hold(side, '.voksen-vagt');
    await side.waitForSelector('.voksen-vaelg li.voksen-raekke[data-ret]');
    await side.waitForFunction(() => [...document.images].every((i) => i.complete));
    const dag = await lynPaa(side, '.voksen-vaelg li.voksen-raekke[data-ret]');
    tjek(dag.length === IPLAN.length, n + ' ⚡ ' + b + ' px dagens valg: alle ' + IPLAN.length + ' retter (' + dag.length + ')');
    tjekLyn(dag, n + ' ⚡ ' + b + ' px dagens valg', 'koedsovs');
    const tidDag = await tidTal(side);
    tjek(tidDag === 0, n + ' minuttal: ' + b + ' px dagens valg har intet minuttal (' + tidDag + ' .kort-tid)');
    await samlBloede(side);
    const hj = await side.evaluate(() => {
      const r = document.querySelector('.voksen-vaelg li.voksen-raekke[data-ret="wok-med-nudler"]');
      const l = r && r.querySelector('.voksen-raekke-ramme .lyn');
      const i = r && r.querySelector('.voksen-raekke-billede');
      if (!l || !i) return null;
      const a = l.getBoundingClientRect();
      const c = i.getBoundingClientRect();
      const t = (x) => Math.round(x * 10) / 10;
      return { hoejre: t(a.right - c.right), bund: t(a.bottom - c.bottom), billede: t(c.width), lyn: t(a.width) };
    });
    tjek(hj && Math.abs(hj.hoejre) <= 1 && Math.abs(hj.bund) <= 1, n + ' ⚡ ' + b + ' px dagens valg: ⚡ sidder på billedets nederste højre hjørne ±1 px (' + JSON.stringify(hj) + ')');
    maal.push(n + ' ⚡ ' + b + ' px dagens valg: ⚡ i forhold til billedets hjørne ' + JSON.stringify(hj));
    await side.locator('.voksen-vaelg li.voksen-raekke[data-ret="wok-med-nudler"]').scrollIntoViewIfNeeded();
    await foto(side, n + '-lyn-dag-' + b);
  }
  await side.setViewportSize(skaerm.viewport);

  // 4. Printet nævner det ikke: hverken ⚡ eller teksten
  await side.goto(BASE + '/print.html?ret=wok-med-nudler');
  await side.waitForSelector('ol.trin li');
  const print = await side.evaluate(() => ({ tekst: document.body.textContent, lyn: document.querySelectorAll('.lyn').length, tid: document.querySelectorAll('.kort-tid').length }));
  tjek(!print.tekst.includes('Hurtig') && !print.tekst.includes('⚡') && print.lyn === 0, n + ' ⚡ print.html?ret=wok-med-nudler: ingen «Hurtig» og intet ⚡ (' + print.lyn + ' .lyn)');
  tjek(print.tid === 0, n + ' minuttal: print.html?ret=wok-med-nudler har intet minuttal på billedet (' + print.tid + ' .kort-tid)');

  // 5. En ret med blød bindestreg i navnet: printets titel og timer-pillen på forsiden (code review 31-10)
  const blod = index.find((id) => RETTER[id].name.includes('\u00ad') && RETTER[id].recipeInstructions.some((t) => t.tumbi.timer_sek));
  if (!blod) maal.push(n + ': ingen ret med blød bindestreg og en timer, så printets titel og timer-pillens navn er sprunget over');
  else {
    const navn = utenBloede(RETTER[blod].name);
    await side.goto(BASE + '/print.html?ret=' + blod);
    await side.waitForSelector('ol.trin li');
    const titel = await side.title();
    tjek(titel === navn + ' · Tumbi Køkken', n + ' print.html?ret=' + blod + ': titlen uden blød bindestreg (' + titel.replace(/\u00ad/g, '|') + ')');
    const nr = RETTER[blod].recipeInstructions.findIndex((t) => t.tumbi.timer_sek) + 1;
    await side.goto(BASE + '/index.html');
    await side.waitForSelector('.gruppe-knap');
    await medGemt(side, { timer: { ret: blod, nr, sek: 600, slutOm: 300000 } }, '#/');
    // Pillen tegnes hvert sekund, og navnet kommer, når opskrifterne er hentet
    await venterPaa(side, (x) => document.querySelector('.forside-timer .pille:not([hidden])')?.getAttribute('aria-label')?.includes(x),
      'Gå til ' + navn + ', trin ' + nr + '.', n + ' timer-pillen: navnet uden blød bindestreg');
    const label = await side.locator('.forside-timer .pille').getAttribute('aria-label');
    tjek(Boolean(label) && label.includes('Gå til ' + navn + ', trin ' + nr + '.'), n + ' timer-pillen: «Gå til ' + navn + ', trin ' + nr + '.» uden blød bindestreg (' + String(label).replace(/\u00ad/g, '|') + ')');
    await samlBloede(side);
    await side.evaluate(() => localStorage.removeItem('kog-v1'));
  }
  tjek(!bloede.size, n + ': navnene, skærmlæseren siger (aria-label og alt), har ingen blød bindestreg (' + [...bloede].join(', ') + ')');
  tjek(side.fejl.length === 0, n + ' (⚡ og navne): ' + side.fejl.join(' | '));
  await ctx.close();
}

// E2E_DELE=hele,print,tastatur,timer,fejl,beroering,former,trinbund,trinkort,titler,lyn,ugeplan,voksen,vis,sprog,skaermfund,opdatering,udgaver (standard: alle) og E2E_SKAERME=ipad,iphone,desktop (standard: alle).
// E2E_RETTER=id,id: delene «hele», «print» og «timer» går kun gennem de retter (standard: alle)
// «former» kører på sine egne skærme (FORMER) og ser bort fra E2E_SKAERME. «mindre» er kun tjekket for «mindre bevægelse»
// ved timerstart (timerMindre), som også er med i «timer»
const DELE = (process.env.E2E_DELE || 'hele,print,tastatur,timer,fejl,beroering,former,trinbund,trinkort,titler,lyn,ugeplan,voksen,vis,sprog,skaermfund,opdatering,udgaver').split(',').map((x) => x.trim()).filter(Boolean);
const VALGTE = SKAERME.filter((s) => !process.env.E2E_SKAERME || process.env.E2E_SKAERME.split(',').includes(s.navn));
const KOERSEL = [];
for (const s of VALGTE) if (DELE.includes('hele')) KOERSEL.push(['hele vejen ' + s.navn, (b) => heleVejen(b, s)]);
for (const s of VALGTE) if (DELE.includes('print')) KOERSEL.push(['print ' + s.navn, (b) => print(b, s)]);
if (DELE.includes('tastatur')) KOERSEL.push(['tastatur', (b) => tastatur(b, SKAERME[2])]);
if (DELE.includes('timer')) KOERSEL.push(['timere', (b) => timere(b, SKAERME[0])]);
if (DELE.includes('timer')) KOERSEL.push(['timeren rulles frem', (b) => timerFrem(b)]);
if (DELE.includes('timer') || DELE.includes('mindre')) KOERSEL.push(['timeren med mindre bevægelse', (b) => timerMindre(b)]);
if (DELE.includes('timer')) KOERSEL.push(['timeren er færdig', (b) => timerFaerdig(b)]);
if (DELE.includes('timer')) KOERSEL.push(['«Start timer», mens en anden timer løber ud', (b) => startUnderSkift(b, SKAERME[0])]);
if (DELE.includes('fejl')) KOERSEL.push(['fejltilstande', (b) => fejltilstande(b, SKAERME[0])]);
if (DELE.includes('beroering')) KOERSEL.push(['berøring', (b) => beroering(b, SKAERME[0])]);
if (DELE.includes('former')) KOERSEL.push(['skærmformer', (b) => former(b)]);
if (DELE.includes('former')) KOERSEL.push(['forsidens top', (b) => forsideTop(b)]);
if (DELE.includes('former')) KOERSEL.push(['forsidens ugebånd', (b) => forsideUge(b)]);
if (DELE.includes('trinbund')) KOERSEL.push(['trinene over den faste bund', (b) => trinOverBund(b)]);
// Scenen, symbolerne og det store kort (v21) står i test/e2e-trinkort.js
if (DELE.includes('trinkort')) KOERSEL.push(['mere forklaring på trinnene', (b) => trinkort(b, { BASE, RETTER, SKAERME, nySide, tjek, tjekLayout, foto, tryk, vent })]);
if (DELE.includes('titler')) KOERSEL.push(['rettens navn på højkant', (b) => titlerHoejkant(b)], ['trinets tekst uden ensomme ord', (b) => trinUdenEnsommeOrd(b)],
  ['ingrediensernes og kortenes navne', (b) => navneUdenBrud(b)], ['dagens navn på ugebåndet', (b) => ugeNavne(b)]);
if (DELE.includes('lyn')) KOERSEL.push(['⚡ og navnene', (b) => lynOgNavne(b)]);
// Ugeplanen står i sin egen fil (test/e2e-ugeplan.js) og får hjælperne herfra
if (DELE.includes('ugeplan')) {
  KOERSEL.push(['ugeplan', (b) => ugeplan(b, { BASE, UD, ROD, RETTER, SKAERME, nySide, tjek, tjekLayout, tjekKnapOrd, foto, tryk, hold, vent, venterPaa, h1, maal, forfalskninger, LYD_TEKSTER })]);
}
// Forældredelen (docs/foraeldredel.md) står i test/e2e-voksen.js og kører på de valgte skærme
if (DELE.includes('voksen')) {
  KOERSEL.push(['voksen', (b) => voksen(b, { BASE, UD, ROD, RETTER, SKAERME, VALGTE, nySide, tjek, tjekLayout, tjekKnapOrd, foto, tryk, hold, vent, venterPaa, h1, maal, forfalskninger, LYD_TEKSTER })]);
}
// «Vis på iPad'en» (v15): knappen under en dag på iPhone og linket åbnet på iPad'en, i test/e2e-vis.js
if (DELE.includes('vis')) {
  KOERSEL.push(["vis på iPad'en", (b) => vis(b, { BASE, RETTER, SKAERME, nySide, tjek, tjekLayout, foto, tryk, hold, venterPaa, h1 })]);
}

// Sprogskiftet dansk → engelsk → dansk (v20) på iPad og iPhone, i test/e2e-sprog.js
if (DELE.includes('sprog')) {
  KOERSEL.push(['sprog', (b) => sprog(b, { BASE, SKAERME, nySide, tjek, foto, tryk, hold, venterPaa })]);
}

// De visuelle fund fra UI-gennemgangen 05-11 står i test/e2e-skaermfund.js. E2E_FUND=1,3 begrænser til nogle af dem
if (DELE.includes('skaermfund')) {
  KOERSEL.push(['skærmfund', (b) => skaermfund(b, { BASE, RETTER, SKAERME, FORMER, nySide, tjek, foto, tryk, hold, vent, maal })]);
}

// En ny udgave når frem til en app, der allerede er åben (v13): test/e2e-opdatering.js med sin egen server og en rigtig
// WebKit-profil på iPad'en
if (DELE.includes('opdatering')) {
  KOERSEL.push(['opdatering', () => opdatering({ ROD, UD, SKAERME, tjek, foto, tryk, vent, maal, forfalskninger, LYD_TEKSTER })]);
}
// De rigtige v19 og v20 fra git, denne udgave og opdigtede næste efter hinanden, med og uden «Hent ny udgave» (v20.1)
if (DELE.includes('udgaver')) {
  KOERSEL.push(['udgaver', () => udgaver({ ROD, UD, SKAERME, tjek, foto, tryk, vent, maal, forfalskninger, LYD_TEKSTER })]);
}

// Hvilken udgave testen rammer: serverens js/version.js (en gammel server på samme port giver ellers falske fund)
if (MAAL) {
  const v = await fetch(BASE + '/js/version.js').then((r) => r.text()).catch((e) => 'fejl: ' + e.message);
  const m = /UDGAVE_INDHOLD = '([^']+)'/.exec(v);
  console.log('Serveren ' + BASE + ' har UDGAVE_INDHOLD ' + (m ? m[1] : '? (' + v.slice(0, 80) + ')'));
}

const browser = await webkit.launch();
const start = Date.now();
const prDel = []; // tjek og fejl for hver del
try {
  // Én del, der går i stå, stopper ikke de andre: så giver én kørsel alle fund
  for (const [navn, del] of KOERSEL) {
    const foer = { tjek: antalTjek, fejl: fejl.length };
    try {
      await del(browser);
    } catch (e) {
      fejl.push(navn + ' stoppede: ' + (e.stack || e.message).split('\n').slice(0, 4).join(' | '));
      console.log('  STOPPEDE: ' + navn + ': ' + e.message);
    }
    prDel.push(navn + ': ' + (antalTjek - foer.tjek) + ' tjek, ' + (fejl.length - foer.fejl) + ' fejl');
  }
} finally {
  await browser.close();
}
maal.push(cspSprunget + ' CSP-beskeder fra Playwrights eget <style> ved skærmbilleder er ikke talt som fejl (se foto())');
console.log('\n' + antalTjek + ' tjek (' + KOERSEL.map((k) => k[0]).join(', ') + ') i ' + Math.round((Date.now() - start) / 1000) + ' s · skærmbilleder i ' + UD);
console.log('Pr. del:\n  - ' + prDel.join('\n  - '));
// De første 40 målinger, og altid et tjek, der er sprunget over: ugeplanen kører sidst, og 29-10 var der 102 målinger
const visMaal = maal.slice(0, 40).concat(maal.slice(40).filter((m) => m.includes('sprunget over')));
if (maal.length) console.log(maal.length + ' målinger (ikke fejl' + (visMaal.length < maal.length ? ', ' + visMaal.length + ' vist' : '') + '):\n  - ' + visMaal.join('\n  - '));
if (fejl.length) {
  console.log(fejl.length + ' FEJL:\n  - ' + fejl.join('\n  - '));
  process.exit(1);
}
console.log('Alle tjek er grønne.');
