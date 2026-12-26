// test-voksen-del.js — voksendelens logik (js/voksen-del.js, docs/foraeldredel.md afsnit 2-5): adresserne, låsen (hold,
// 10 minutter uden tryk, ugeplanen bag den, børnenes adresser lukker den), forsiden med ugens dage og boblerne, «Mere»,
// vælg-tilstanden (#/voksen/dag/<1-7>), de gamle adresser (#/uge), «Print» i «Retter»,
// «Fyld op med nye», afkrydsningen og filtrene i udvalget. Skærmene selv
// prøves i WebKit. js/hold.js lytter på document, når den indlæses, så testen giver et lille falsk document først.
// Kør:  node test/test-voksen-del.js
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as lager from '../js/lager.js';
import { lavModel } from '../js/model.js';
import { saml, grupper } from '../js/indkoeb.js';

// Et lille falsk DOM: nok til, at voksendelens skærme kan tegnes og trykkes på. Elementerne husker deres børn, attributter
// og lyttere; send(e, 'click') kalder lytterne. querySelector kender kun '[data-fokus="…"]' og 'main h1' på den viste skærm
const lyttere = {};
let fokus = null;
const lavEl = (tag) => ({
  tag, born: [], attr: {}, dataset: {}, lyt: {}, hidden: false, value: '', open: false,
  style: { setProperty() {} }, classList: { add() {}, remove() {} },
  setAttribute(k, v) { this.attr[k] = String(v); if (k === 'open') this.open = true; },
  getAttribute(k) { return Object.hasOwn(this.attr, k) ? this.attr[k] : null; },
  append(...b) { this.born.push(...b); }, prepend(...b) { this.born.unshift(...b); }, replaceChildren(...b) { this.born = b; },
  addEventListener(type, fn) { (this.lyt[type] ??= []).push(fn); },
  focus() { fokus = this; }, blur() { if (fokus === this) fokus = null; }, scrollIntoView() {},
  querySelectorAll() { return []; }, querySelector() { return null; },
});
const alleI = (e) => (e && typeof e === 'object' ? [e, ...(e.born || []).flatMap(alleI)] : []);
const find = (rod, f) => alleI(rod).filter((e) => e.tag && f(e));
const tekstAf = (e) => (e == null ? '' : typeof e.tekst === 'string' ? e.tekst : (e.textContent ?? '') + (e.born || []).map(tekstAf).join(''));
// Fejlbeskederne (role="alert") med tekst: feltet «Hent en ugeplan fra et link» under «Mere» har en tom (bud 3)
const fejlI = (rod) => find(rod, (e) => e.attr.role === 'alert' && tekstAf(e) !== '');
const send = (e, type) => { for (const fn of e.lyt[type] || []) fn({ preventDefault() {}, type }); };
const vist = [];
globalThis.document = {
  addEventListener: (type, fn) => { (lyttere[type] ??= []).push(fn); },
  createElement: lavEl,
  createElementNS: (ns, tag) => lavEl(tag),
  createTextNode: (tekst) => ({ tekst }),
  querySelector: (sel) => {
    const m = /^\[data-fokus="([^"]*)"\]$/.exec(sel);
    const skaerm = vist.at(-1);
    if (m) return find(skaerm, (e) => e.dataset.fokus === m[1])[0] ?? null;
    if (sel === 'main h1') return find(skaerm, (e) => e.tag === 'h1')[0] ?? null;
    return null;
  },
  get activeElement() { return fokus; },
};
globalThis.location = { hash: '#/' };
// rute() skifter en gammel adresse (#/uge) til den nye med history.replaceState: her skifter den kun hash
const erstattet = [];
globalThis.history = { replaceState: (s, t, url) => { erstattet.push(url); location.hash = url; } };
// Skærmens størrelse til matchMedia: kun (max-width: …), (max-height: …), (pointer: coarse) og «mindre bevægelse» (aldrig
// slået til her), som voksendelen og ugeplanen bruger
const skaermMaal = { b: 1280, h: 800, groft: false };
globalThis.matchMedia = (q) => ({
  matches: q.split(',').some((alt) => alt.trim().split(/\s+and\s+/).every((del) => {
    const m = /^\(\s*([a-z-]+)\s*:\s*([a-z0-9.]+)\s*\)$/.exec(del.trim());
    if (!m) throw new Error('matchMedia i testen kender ikke ' + del);
    if (m[1] === 'max-width') return skaermMaal.b <= parseFloat(m[2]);
    if (m[1] === 'max-height') return skaermMaal.h <= parseFloat(m[2]);
    if (m[1] === 'pointer') return (m[2] === 'coarse') === skaermMaal.groft;
    if (m[1] === 'prefers-reduced-motion') return false;
    throw new Error('matchMedia i testen kender ikke ' + del);
  })),
});
const lageret = new Map();
globalThis.localStorage = {
  getItem: (k) => (lageret.has(k) ? lageret.get(k) : null),
  setItem: (k, v) => { lageret.set(k, String(v)); },
  removeItem: (k) => { lageret.delete(k); },
};

const V = await import('../js/voksen-del.js');
const U = await import('../js/ugeplan.js');
const { el } = await import('../js/dom.js');

// app.js' hjælpere, så tyndt som muligt: statusSkaerm giver sine valg tilbage, så vagten kan genkendes. vis() tegner
// adressens skærm igen, som app.js gør
let visKald = 0;
const annonceret = []; // det, skærmlæseren får at vide (K.annoncer)
const S = { ids: [], retter: new Map(), grupper: [] };
const huskede = []; // K.huskFra: den ret og den plads, «Åbn» vil vende tilbage til
const efterNavigering = []; // naviger(hash, efter): det, der skal ske på den nye skærm (fokus på dagen efter et valg)
const K = {
  S,
  naviger: (hash, efter) => { location.hash = hash; if (efter) efterNavigering.push(efter); },
  vis: () => { visKald++; V.rute(location.hash); },
  visSkaerm: (s) => { vist.push(s); },
  statusSkaerm: (valg) => ({ status: valg }),
  knap: (tekst, { klasse = '', label, onclick } = {}) => el('button', { type: 'button', class: 'knap ' + klasse, 'aria-label': label, onclick }, tekst ? el('span', { tekst }) : null),
  klik: (fn) => fn,
  billede: () => lavEl('img'),
  lynMaerke: () => null,
  lynTekst: () => null,
  // Toppen husker sin pil (adressen) og dens tekst, så listens «Til ugeplanen» kan ses (review U2)
  topbar: (midte, tilbage = null, valg = {}) => Object.assign(lavEl('header'), { topbar: { tilbage, ...valg } }),
  annoncer: (tekst) => { annonceret.push(tekst); },
  indlaes: () => {},
  huskFra: (ret, y) => { huskede.push({ ret, y }); },
};
V.init(K);
// Forsidens dage og «Mere»s handlinger kommer fra ugeplanen, som app.js også giver sine hjælpere
U.init({ ...K, voksne: (hash) => V.aabn(hash), fraVoksne: () => V.fraVoksne() });
const tryk = () => { for (const fn of lyttere.pointerdown) fn(); };
const MIN = 60 * 1000;

test('adresserne: kun #/voksen og #/voksen/… er voksendelens, og en ukendt side er forsiden', () => {
  const tabel = [
    ['#/voksen', 'hub'], ['#voksen', 'hub'], ['#/voksen/', 'hub'], ['#/voksen/husstand', 'husstand'],
    ['#/voksen/udvalg', 'udvalg'], ['#/voksen/favoritter', 'favoritter'], ['#/voksen/katalog', 'katalog'], ['#/voksen/ukendt', 'hub'],
    ['#/voksen/katalog/x', 'hub'], ['#/voksen/mere', 'mere'], ['#/voksen/mere/x', 'hub'],
    ['#/voksen/dag', 'dag'], ['#/voksen/dag/3', 'dag'], ['#/voksen/dag/9', 'dag'], ['#/voksen/dagx', 'hub'],
    ['#/voksenx', null], ['#/uge', null], ['#/', null], ['', null], ['#/ret/voksen', null], ['#/uge/voksen', null],
  ];
  for (const [hash, side] of tabel) assert.equal(V.voksenSide(hash), side, hash);
});

// Vælg-tilstandens dag: præcis 1-7 i adressen, ellers null (og skærmen siger en fast tekst, se nedenfor)
test('voksenDag: #/voksen/dag/1 til /7 er mandag til søndag (0-6), og alt andet er ingen dag', () => {
  const tabel = [
    ['#/voksen/dag/1', 0], ['#/voksen/dag/2', 1], ['#/voksen/dag/7', 6], ['#voksen/dag/4', 3],
    ['#/voksen/dag/0', null], ['#/voksen/dag/8', null], ['#/voksen/dag/01', null], ['#/voksen/dag/3x', null], ['#/voksen/dag/', null],
    ['#/voksen/dag', null], ['#/voksen/dag/2/', null], ['#/voksen/dag/1e0', null], ['#/voksen/dag/ 3', null], ['#/voksen/dag/-1', null],
    ['#/voksen/dag/٣', null], ['#/uge/dag/2', null], ['#/voksen', null], ['', null], [undefined, null],
  ];
  for (const [hash, dag] of tabel) assert.equal(V.voksenDag(hash), dag, String(hash));
});

test('nyAdresse: de gamle adresser til den voksne (#/uge, #/uge/dag/<n>) får deres nye, børnenes og listens gør ikke', () => {
  const tabel = [
    ['#/uge', '#/voksen'], ['#uge', '#/voksen'], ['#/uge/', '#/voksen'], ['#/uge/xyz', '#/voksen'], ['#/uge/dag/9', '#/voksen'],
    ['#/uge/dag/1', '#/voksen/dag/1'], ['#/uge/dag/5', '#/voksen/dag/5'], ['#/uge/dag/7', '#/voksen/dag/7'],
    ['#/uge/vaelg', null], ['#/uge/vaelg/rosa', null], ['#/uge/vaelg/rosa/koedsovs', null], ['#/indkoeb', null], ['#/hent/abc', null],
    ['#/voksen', null], ['#/voksen/dag/2', null], ['#/', null], ['', null], ['#/ugex', null],
  ];
  for (const [hash, ny] of tabel) assert.equal(V.nyAdresse(hash), ny, hash);
});

test('låst: en adresse herinde viser holdet først, og aabn() låser op og går til forsiden', () => {
  assert.equal(V.erLaastOp(), false);
  vist.length = 0;
  assert.equal(V.rute('#/voksen/udvalg'), true);
  assert.equal(vist.length, 1);
  assert.equal(vist[0].status.titel, 'Til de voksne', 'vagten (holdet) skal vises, ikke udvalget');
  V.aabn();
  assert.equal(V.erLaastOp(), true);
  assert.equal(location.hash, '#/voksen');
});

test('låsen dækker ugeplanen: laasFor siger bag, fri eller luk for hver adresse', () => {
  const tabel = [
    ['#/voksen', 'bag'], ['#/voksen/katalog', 'bag'], ['#/voksen/mere', 'bag'], ['#/voksen/dag/3', 'bag'], ['#/voksen/dag/9', 'bag'],
    ['#/uge', 'bag'], ['#/uge/', 'bag'], ['#/uge/dag/3', 'bag'],
    ['#/uge/xyz', 'bag'], ['#/uge/vaelg', 'luk'], ['#/uge/vaelg/rosa', 'luk'], ['#/indkoeb', 'fri'], ['#/hent/x', 'fri'],
    ['#/', 'luk'], ['', 'luk'], ['#/ret/x', 'luk'], ['#/gruppe/kylling', 'luk'], ['#/ugex', 'luk'],
  ];
  for (const [hash, zone] of tabel) assert.equal(V.laasFor(hash), zone, hash);
});

test('låsen holder på de gamle adresser til ugeplanen, og lukker på indkøbslisten, forsiden og børnenes valg', () => {
  for (const [hash, ny] of [['#/uge', '#/voksen'], ['#/uge/dag/2', '#/voksen/dag/2']]) {
    V.aabn();
    erstattet.length = 0;
    assert.equal(V.rute(hash), true, hash + ': voksendelen tegner den nye adresse');
    assert.deepEqual(erstattet, [ny], hash + ': skiftet med history.replaceState');
    assert.equal(location.hash, ny);
    assert.equal(V.erLaastOp(), true, hash + ': låsen er stadig åben');
  }
  // Review L2 (15-11): indkøbslisten har kun «Til forsiden», så låsen kan ikke bruges derfra. Står den åben, kommer et barn
  // ind i voksendelen med browserens «tilbage», når iPad'en er givet videre på listen
  for (const hash of ['#/indkoeb', '#/hent/abc', '#/', '#/uge/vaelg', '#/uge/vaelg/rosa', '#/ret/koedsovs']) {
    V.aabn();
    assert.equal(V.rute(hash), false, hash);
    assert.equal(V.erLaastOp(), false, hash + ': låsen lukker');
  }
});

test('låst: #/uge, #/uge/dag/<n>, vælg-tilstanden og «Mere» viser holdet, indkøbslisten gør ikke', () => {
  V.rute('#/');
  for (const [hash, ny] of [['#/uge', '#/voksen'], ['#/uge/dag/4', '#/voksen/dag/4'], ['#/voksen/dag/3', '#/voksen/dag/3'], ['#/voksen/mere', '#/voksen/mere']]) {
    vist.length = 0;
    location.hash = hash;
    assert.equal(V.rute(hash), true, hash);
    assert.equal(vist.at(-1).status.titel, 'Til de voksne', hash + ': holdet, ikke ugeplanen');
    assert.equal(location.hash, ny, hash + ': holdet står på den nye adresse, så det åbner den');
  }
  vist.length = 0;
  assert.equal(V.rute('#/indkoeb'), false);
  assert.equal(vist.length, 0, 'indkøbslisten kræver ikke holdet (telefonen åbner den)');
});

test('tilbage fra indkøbslisten til voksendelen kræver holdet igen (review L2)', () => {
  V.aabn();
  V.rute('#/indkoeb');
  vist.length = 0;
  assert.equal(V.rute('#/voksen'), true);
  assert.equal(vist.at(-1).status.titel, 'Til de voksne', '«tilbage» til #/voksen viser holdet, ikke menuen');
  V.aabn('#/uge');
  V.rute('#/hent/abc');
  vist.length = 0;
  assert.equal(V.rute('#/uge'), true);
  assert.equal(vist.at(-1).status.titel, 'Til de voksne', '«tilbage» til #/uge viser holdet');
  V.rute('#/');
});

test('aabn(hash) går til en adresse bag låsen (en gammel som dens nye), og ellers til forsiden', () => {
  for (const [hash, ny] of [['#/uge', '#/voksen'], ['#/uge/dag/5', '#/voksen/dag/5'], ['#/voksen/dag/3', '#/voksen/dag/3'], ['#/voksen/mere', '#/voksen/mere']]) {
    V.rute('#/');
    V.aabn(hash);
    assert.equal(location.hash, ny, hash);
    assert.equal(V.erLaastOp(), true, hash);
  }
  for (const hash of ['#/ret/koedsovs', '#/uge/vaelg', '#/indkoeb', 'javascript:alert(1)', undefined]) {
    V.rute('#/');
    V.aabn(hash);
    assert.equal(location.hash, '#/voksen', String(hash));
  }
  V.rute('#/');
});

test('låsen lukker efter 10 minutter uden tryk, og skærmen bliver til holdet', (t) => {
  t.after(() => mock.timers.reset());
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_000_000 });
  V.aabn();
  const foer = visKald;
  mock.timers.tick(V.LUK_MS - 1);
  assert.equal(V.erLaastOp(), true);
  mock.timers.tick(1);
  assert.equal(V.erLaastOp(), false);
  assert.equal(visKald, foer + 1, 'skærmen skal tegnes igen (som holdet), når tiden er gået');
});

// Review T1 (15-11): ugeplanen ligger bag samme lås, så dens skærme skal også blive til holdet, når tiden løber ud.
// Review R4 (15-11): det tegnede skal være holdet («Til de voksne»), ikke bare et kald til vis(). Indkøbslisten har ingen
// åben lås at løbe ud (rute lukker den med det samme, L2), så den del er væk; det står i testen af laasFor og rute ovenfor
test('efter 10 minutter bliver forsiden, vælg-tilstanden og «Mere» til holdet', (t) => {
  t.after(() => mock.timers.reset());
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_000_000 });
  for (const hash of ['#/voksen', '#/voksen/dag/3', '#/voksen/mere']) {
    V.aabn(hash);
    assert.equal(location.hash, hash);
    const foer = visKald;
    const skaerme = vist.length;
    mock.timers.tick(V.LUK_MS);
    assert.equal(V.erLaastOp(), false, hash);
    assert.equal(visKald, foer + 1, hash + ': skærmen skal tegnes igen, når tiden er gået');
    assert.equal(vist.length, skaerme + 1, hash + ': voksendelen tegner holdet');
    assert.equal(vist.at(-1).status?.titel, 'Til de voksne', hash + ': holdet, ikke ugeplanen');
  }
  V.rute('#/');
});

test('et tryk holder den åben i 10 minutter mere', (t) => {
  t.after(() => mock.timers.reset());
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_000_000 });
  V.aabn();
  mock.timers.tick(9 * MIN);
  tryk();
  mock.timers.tick(2 * MIN);
  assert.equal(V.erLaastOp(), true, '11 minutter efter åbningen, men 2 efter trykket');
  mock.timers.tick(8 * MIN - 1);
  assert.equal(V.erLaastOp(), true);
  mock.timers.tick(1);
  assert.equal(V.erLaastOp(), false, '10 minutter efter trykket');
});

test('et tryk, efter at tiden er gået, lukker i stedet for at forlænge (iPad\'en sov, så timeren ikke kom)', (t) => {
  t.after(() => mock.timers.reset());
  mock.timers.enable({ apis: ['Date'], now: 1_000_000 });
  V.aabn();
  mock.timers.setTime(1_000_000 + V.LUK_MS + MIN);
  const foer = visKald;
  tryk();
  assert.equal(V.erLaastOp(), false);
  assert.equal(visKald, foer + 1);
  mock.timers.setTime(1_000_000 + V.LUK_MS + 2 * MIN);
  tryk();
  assert.equal(V.erLaastOp(), false, 'et tryk på en låst voksendel låser ikke op');
  V.rute('#/');
});

test('«Fyld op med nye»: kun retter, der aldrig er lavet, i listens rækkefølge, 4 ad gangen og højst 24', () => {
  const lavet = { b: { gange: 1, sidst: '2026-10-30' }, d: { gange: 3, sidst: '2026-10-01' } };
  const kandidater = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  assert.deepEqual(V.fyldOp([], kandidater, lavet), ['a', 'c', 'e', 'f']);
  assert.deepEqual(V.fyldOp(['x', 'a'], kandidater, lavet), ['x', 'a', 'c', 'e', 'f', 'g'], 'en ret i udvalget tages ikke igen');
  assert.deepEqual(V.fyldOp([], kandidater, lavet, { antal: V.UDVALG_STANDARD }), ['a', 'c', 'e', 'f', 'g', 'h'], 'færre nye end ønsket: dem der er');
  assert.deepEqual(V.fyldOp(['a'], ['b', 'd'], lavet), ['a'], 'alle er lavet: intet nyt');
  const fuld = Array.from({ length: 22 }, (_, i) => 'r' + i);
  assert.deepEqual(V.fyldOp(fuld, kandidater, lavet), [...fuld, 'a', 'c'], 'aldrig over 24');
  assert.equal(V.fyldOp([...fuld, 'a', 'c'], kandidater, lavet).length, V.UDVALG_MAKS);
  assert.deepEqual(V.fyldOp([], ['a', 'a', 'c'], {}), ['a', 'c'], 'ingen dubletter');
  assert.deepEqual(V.fyldOp([], ['constructor', 'a'], {}), ['constructor', 'a'], 'Object.hasOwn: «constructor» er ikke lavet');
});

test('grænserne for husstanden og udvalget kommer fra js/lager.js, ikke en lokal kopi', () => {
  assert.equal(V.UDVALG_MAKS, lager.MAKS_UDVALG);
  assert.equal(V.MAKS_PERSONER, lager.MAKS_PERSONER);
  assert.equal(V.UDVALG_MAKS, 24);
  assert.equal(V.MAKS_PERSONER, 8);
});

test('afkrydsningen i udvalget: ind, ud, og intet nyt, når der er 24', () => {
  assert.deepEqual(V.skiftIUdvalg([], 'a'), ['a']);
  assert.deepEqual(V.skiftIUdvalg(['a', 'b'], 'a'), ['b']);
  const fuld = Array.from({ length: V.UDVALG_MAKS }, (_, i) => 'r' + i);
  assert.equal(V.skiftIUdvalg(fuld, 'ny'), null);
  assert.deepEqual(V.skiftIUdvalg(fuld, 'r3'), fuld.filter((x) => x !== 'r3'), 'en ret kan altid tages ud af et fuldt udvalg');
});

test('filtrene: en ret skal have alle de valgte mærker, og ingen filtre viser alle', () => {
  const retter = [{ id: 'a', mk: ['hurtig', 'vegetar'] }, { id: 'b', mk: ['hurtig'] }, { id: 'c', mk: [] }];
  const af = (m) => m.mk;
  const ids = (valgte) => V.medMaerker(retter, valgte, af).map((m) => m.id);
  assert.deepEqual(ids([]), ['a', 'b', 'c']);
  assert.deepEqual(ids(['hurtig']), ['a', 'b']);
  assert.deepEqual(ids(['hurtig', 'vegetar']), ['a']);
  assert.deepEqual(ids(['fisk']), []);
});

// Søgeposter som i kataloget: { m, gruppeId, noegler } med navnene, soeg() i js/soeg.js søger i
const model = (id, navn, ingredienser = []) => ({ id, navn, ingredienser: ingredienser.map((n) => ({ navn: n })) });
const POSTER = [
  V.soegePost(model('gloegg', 'Børnegløgg', ['æblemost']), 'jul', ['ingenKniv']),
  V.soegePost(model('kylling', 'Kylling i karry', ['kyllingebryst', 'ris']), 'kylling', ['hurtig', 'groent']),
  V.soegePost(model('laks', 'Laks med ris', ['laksefilet', 'ris']), 'fisk', ['fisk', 'hurtig']),
  V.soegePost(model('boller', 'Boller', ['hvedemel']), 'broed-og-pizza', []),
  V.soegePost(model('risalamande', 'Risalamande', ['grødris']), 'jul', ['favorit']),
];

test('soegePost: gruppens og mærkernes navne kommer fra GRUPPER og MAERKER, og en ukendt gruppe har intet navn', () => {
  const p = POSTER[1];
  assert.equal(p.gruppe, 'Kylling');
  assert.equal(p.gruppeOrd, 'Aftensmad', 'kylling kom fra Aftensmad, så ordet finder den stadig');
  assert.equal(POSTER[3].gruppeOrd, 'Bagning');
  assert.equal(POSTER[0].gruppeOrd, null);
  assert.deepEqual(p.maerker, ['Hurtig', 'Masser af grønt']);
  assert.equal(p.navn, 'Kylling i karry');
  assert.equal(p.m.id, 'kylling');
  assert.deepEqual(p.noegler, ['hurtig', 'groent']);
  assert.equal(V.soegePost(model('x', 'X'), 'ukendt', []).gruppe, null);
  assert.equal(V.soegePost(model('x', 'X'), 'constructor', []).gruppe, null, 'Object.hasOwn: «constructor» er ikke en gruppe');
  assert.equal(V.soegePost(model('x', 'X'), null, []).gruppe, null);
});

test('filtrer: gruppen, alle de valgte mærker og søgeteksten gælder sammen, og intet valgt viser alle', () => {
  const ids = (valg) => V.filtrer(POSTER, valg).map((p) => p.m.id);
  assert.deepEqual(ids(), ['gloegg', 'kylling', 'laks', 'boller', 'risalamande']);
  assert.deepEqual(ids({ gruppe: 'jul' }), ['gloegg', 'risalamande']);
  assert.deepEqual(ids({ gruppe: null, tekst: '' }), ['gloegg', 'kylling', 'laks', 'boller', 'risalamande']);
  assert.deepEqual(ids({ maerker: ['hurtig'] }), ['kylling', 'laks']);
  assert.deepEqual(ids({ maerker: ['hurtig', 'fisk'] }), ['laks']);
  assert.deepEqual(ids({ tekst: 'ris' }), ['kylling', 'laks', 'risalamande'], 'ingrediensen «ris» og navnet «Risalamande»');
  assert.deepEqual(ids({ gruppe: 'fisk', tekst: 'ris' }), ['laks']);
  assert.deepEqual(ids({ gruppe: 'fisk', maerker: ['fisk'], tekst: 'ris' }), ['laks']);
  assert.deepEqual(ids({ tekst: 'jul' }), ['gloegg', 'risalamande'], 'gruppens navn «Jul»');
  assert.deepEqual(ids({ tekst: 'Favorit' }), ['risalamande'], 'mærkets navn');
  assert.deepEqual(ids({ gruppe: 'broed-og-pizza', tekst: 'ris' }), [], 'ingen træf');
  assert.deepEqual(ids({ gruppe: 'halloween' }), []);
});

// Aftensmad blev delt i fem grupper: chippen og søgeordet skal stadig samle dem (katalogFiltre og soegePost)
test('filtrer: «Aftensmad» er de seks grupper (AFTENSMAD_GRUPPER; antallet tjekkes i test-forside.js), og søgeordene «aftensmad» og «bagning» finder dem', () => {
  const ids = (valg) => V.filtrer(POSTER, valg).map((p) => p.m.id);
  assert.deepEqual(ids({ gruppe: 'aftensmad' }), ['kylling', 'laks']);
  assert.deepEqual(ids({ gruppe: 'aftensmad', tekst: 'karry' }), ['kylling']);
  assert.deepEqual(ids({ tekst: 'aftensmad' }), ['kylling', 'laks']);
  assert.deepEqual(ids({ tekst: 'bagning' }), ['boller']);
  assert.deepEqual(ids({ gruppe: 'constructor' }), [], 'et id fra adressen er ikke en gruppe');
});

test('linjen over listen: «Viser alle N retter» uden filter, ellers «Viser n af N retter» (hårdt mellemrum før «retter»)', () => {
  assert.equal(V.visTekst(125, 125), 'Viser alle 125 retter');
  assert.equal(V.visTekst(24, 125), 'Viser 24 af 125 retter');
  assert.equal(V.visTekst(0, 125), 'Viser 0 af 125 retter');
  assert.equal(V.visTekst(1, 1), 'Viser 1 ret');
  assert.equal(V.visTekst(0, 1), 'Viser 0 af 1 ret');
});

test('husstanden i ord: ental og flertal, og et tomt antal står ikke med', () => {
  assert.equal(V.husstandTekst(2, 2), '2 voksne og 2 børn');
  assert.equal(V.husstandTekst(1, 1), '1 voksen og 1 barn');
  assert.equal(V.husstandTekst(2, 0), '2 voksne');
  assert.equal(V.husstandTekst(null, 3), '3 børn');
  assert.equal(V.husstandTekst(null, null), '');
});

test('husstandens sum: loftet på 12 portioner siges, når det skærer ned, og kun da', () => {
  assert.deepEqual(V.husstandSum(8, 8, 0.7), { n: 12, loft: true });
  assert.deepEqual(V.husstandSum(8, 6, 0.7), { n: 12, loft: true });
  assert.deepEqual(V.husstandSum(8, 8, 0.5), { n: 12, loft: false });
  assert.deepEqual(V.husstandSum(8, 5, 0.8), { n: 12, loft: false });
  assert.deepEqual(V.husstandSum(2, 2, 0.7), { n: 4, loft: false });
  assert.deepEqual(V.husstandSum(null, null, 0.7), { n: null, loft: false });
  for (let voksne = 0; voksne <= lager.MAKS_PERSONER; voksne++) {
    for (let boern = 0; boern <= lager.MAKS_PERSONER; boern++) {
      for (const andel of V.BARN_VALG) {
        const { n, loft } = V.husstandSum(voksne, boern, andel);
        const raa = Math.ceil(Math.round((voksne + andel * boern) * 1e6) / 1e6);
        assert.equal(loft, raa > lager.MAKS_PORTIONER, voksne + ' + ' + boern + ' × ' + andel);
        assert.equal(n, loft ? lager.MAKS_PORTIONER : voksne + boern ? raa : 1, voksne + ' + ' + boern + ' × ' + andel);
      }
    }
  }
});

// ---------- Skærmene med de rigtige opskrifter (i det falske DOM øverst) ----------

const ROD = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const IX = JSON.parse(fs.readFileSync(path.join(ROD, 'opskrifter', 'index.json'), 'utf8'));
function medOpskrifter() {
  S.grupper = IX.grupper;
  S.ids = IX.grupper.flatMap((g) => g.retter);
  for (const id of S.ids) S.retter.set(id, lavModel(JSON.parse(fs.readFileSync(path.join(ROD, 'opskrifter', id + '.json'), 'utf8'))));
}
const harKlasse = (e, k) => typeof e.className === 'string' && e.className.split(/\s+/).includes(k);
const medKlasse = (rod, k) => find(rod, (e) => harKlasse(e, k));
const medFokusNavn = (rod, n) => find(rod, (e) => e.dataset.fokus === n)[0];
const raekkerI = (rod) => find(rod, (e) => e.tag === 'li' && e.attr['data-ret']).map((e) => e.attr['data-ret']);
const feltI = (rod) => find(rod, (e) => e.tag === 'input')[0];
const talI = (rod) => tekstAf(medKlasse(rod, 'soeg-tal')[0]);
const ingenTekst = (rod) => tekstAf(find(medKlasse(rod, 'voksen-tom')[0], (e) => e.tag === 'p')[0]);
const knapperI = (rod) => find(rod, (e) => e.tag === 'button').map((b) => b.dataset.fokus);
function skriv(rod, tekst) {
  const f = feltI(rod);
  f.value = tekst;
  send(f, 'input');
}
// Låser op og viser voksendelens side på en skærm b × h (under 701 px: en telefon med fingre). Svar: den viste skærm
function aabnSide(side, { b = 1280, h = 800 } = {}) {
  Object.assign(skaermMaal, { b, h, groft: b <= 700 });
  lageret.clear();
  V.aabn();
  location.hash = '#/voksen/' + side;
  V.rute(location.hash);
  return vist.at(-1);
}

test('søgefeltet på kataloget, udvalget og favoritterne: tallet og listen følger hvert tegn, og feltet tegnes ikke om', (t) => {
  t.after(() => V.rute('#/'));
  medOpskrifter();
  const uge = S.ids.filter((id) => S.retter.get(id).uge);
  for (const [side, alle] of [['katalog', S.ids], ['udvalg', uge], ['favoritter', S.ids]]) {
    const skaerm = aabnSide(side);
    const antal = vist.length;
    assert.deepEqual(raekkerI(skaerm), alle, side + ': alle retter i starten');
    assert.equal(talI(skaerm), V.visTekst(alle.length, alle.length), side);
    skriv(skaerm, 'kylling');
    const kylling = raekkerI(skaerm);
    assert.ok(kylling.length > 0 && kylling.length < alle.length, side + ': «kylling» viser nogle af retterne (' + kylling.length + ')');
    assert.equal(talI(skaerm), V.visTekst(kylling.length, alle.length), side);
    skriv(skaerm, 'xyzzy');
    assert.deepEqual(raekkerI(skaerm), [], side + ': ingen træf');
    assert.equal(ingenTekst(skaerm), 'Ingen retter passer til «xyzzy».', side);
    assert.equal(talI(skaerm), V.visTekst(0, alle.length), side);
    send(medFokusNavn(skaerm, 'ryd-soegning'), 'click');
    assert.equal(feltI(skaerm).value, '', side + ': «Ryd søgningen» tømmer feltet');
    assert.equal(fokus, feltI(skaerm), side + ': og giver det fokus');
    assert.deepEqual(raekkerI(skaerm), alle, side + ': og viser alle retter igen');
    assert.equal(vist.length, antal, side + ': skærmen er ikke tegnet om, mens der blev skrevet');
  }
});

test('ingen træf med filtre: «Fjern filtrene» står ved «Ryd søgningen» i kataloget (gruppen) og udvalget (mærket)', (t) => {
  t.after(() => V.rute('#/'));
  medOpskrifter();
  for (const [side, chip, fjernet] of [['katalog', 'gruppe-halloween', S.ids.length], ['udvalg', 'filter-fisk', S.ids.filter((id) => S.retter.get(id).uge).length]]) {
    aabnSide(side);
    send(medFokusNavn(vist.at(-1), chip), 'click');
    assert.equal(medFokusNavn(vist.at(-1), chip).getAttribute('aria-pressed'), 'true', side + ': ' + chip + ' er valgt');
    skriv(vist.at(-1), 'xyzzy');
    assert.equal(ingenTekst(vist.at(-1)), 'Ingen retter passer til «xyzzy» med de valgte filtre.', side);
    assert.deepEqual(knapperI(medKlasse(vist.at(-1), 'voksen-tom')[0]), ['ryd-soegning', 'fjern-filtre'], side);
    send(medFokusNavn(vist.at(-1), 'fjern-filtre'), 'click');
    assert.equal(medFokusNavn(vist.at(-1), chip).getAttribute('aria-pressed'), 'false', side + ': «Fjern filtrene» fjerner ' + chip);
    skriv(vist.at(-1), '');
    assert.equal(raekkerI(vist.at(-1)).length, fjernet, side + ': uden filtre og søgning står alle retter der igen');
    V.rute('#/');
  }
});

// Review-fund 2 (02-11): på 390 px stod udvalgets 8 mærker mellem søgefeltet og listen, så «kylling» ikke viste nogen
// ret over kanten. Mærkerne står nu foldet sammen på telefonen som katalogets filtre, og listen kommer lige efter tallene
const indholdI = (rod) => medKlasse(rod, 'voksen-indhold')[0].born.filter(Boolean);
const klasseAf = (e) => (e.tag === 'form' ? 'form' : String(e.className || e.tag).split(/\s+/)[0]);
test('udvalgets mærker står foldet sammen på telefonen og foldet ud på en stor skærm, og listen kommer lige efter tallene', (t) => {
  t.after(() => V.rute('#/'));
  medOpskrifter();
  const tlf = aabnSide('udvalg', { b: 390, h: 844 });
  const filtre = find(tlf, (e) => e.tag === 'details');
  assert.equal(filtre.length, 1, 'udvalget har én boks med filtre, der kan foldes');
  assert.equal(filtre[0].open, false, 'foldet sammen på telefonen');
  assert.equal(find(filtre[0], (e) => String(e.dataset.fokus).startsWith('filter-')).length, 8, 'alle 8 mærker står i boksen');
  const raekke = indholdI(tlf).map(klasseAf);
  const fra = raekke.indexOf('form');
  assert.deepEqual(raekke.slice(fra, raekke.indexOf('soeg-resultat') + 1), ['form', 'voksen-filtre', 'soeg-tal', 'udvalg-tal', 'soeg-resultat'],
    'søgefeltet, filtrene, tallene og listen i den rækkefølge (' + raekke.join(', ') + ')');
  assert.equal(tekstAf(find(filtre[0], (e) => e.tag === 'summary')[0]), 'Mærker');
  V.rute('#/');
  const stor = aabnSide('udvalg', { b: 1280, h: 1000 });
  assert.equal(find(stor, (e) => e.tag === 'details')[0].open, true, 'foldet ud på en stor skærm');
  send(medFokusNavn(stor, 'filter-vegetar'), 'click');
  assert.equal(tekstAf(find(vist.at(-1), (e) => e.tag === 'summary')[0]), 'MærkerVegetar', 'linjen siger, hvilke mærker der er valgt');
  send(medFokusNavn(vist.at(-1), 'filter-vegetar'), 'click');
});

// Review-fund 3 (02-11): på telefonen fyldte de udfoldede filtre skærmen, så et tryk på en gruppe kun ændrede chippen,
// mens tallet og listen stod under kanten, og udfoldningen blev husket, til låsen lukkede. Nu folder et valg og et tegn i
// søgefeltet filtrene sammen på telefonen, fokus står på linjen, der siger, hvad der er valgt, og en ny side starter efter
// skærmen
const filtreI = (rod) => find(rod, (e) => e.tag === 'details')[0];
function foldUd(rod) {
  const d = filtreI(rod);
  d.open = true;
  send(d, 'toggle');
  return d;
}
// Låsen glemmer, hvordan filtrene stod. Var de foldet anderledes, flytter listen sig efter holdet, og den gemte plads rammer
// forbi, så listen starter øverst
test('«Åbn» i Katalog: pladsen huskes kun, når filtrene står, som de står efter holdet', (t) => {
  t.after(() => V.rute('#/'));
  medOpskrifter();
  const aabnFoerste = () => {
    const skaerm = vist.at(-1);
    send(medFokusNavn(skaerm, 'aabn-' + raekkerI(skaerm)[0]), 'click');
    V.rute('#/');
    return huskede.at(-1).y;
  };
  const TELEFON = { b: 390, h: 844 };
  const STOR = { b: 820, h: 1180 };
  aabnSide('katalog', TELEFON);
  assert.equal(aabnFoerste(), undefined, 'telefonen: foldet sammen, som efter holdet');
  foldUd(aabnSide('katalog', TELEFON));
  assert.equal(aabnFoerste(), 0, 'telefonen: foldet ud, så listen står lavere nu end efter holdet');
  aabnSide('katalog', STOR);
  assert.equal(aabnFoerste(), undefined, 'stor skærm: foldet ud, som efter holdet');
  const d = filtreI(aabnSide('katalog', STOR));
  d.open = false;
  send(d, 'toggle');
  assert.equal(aabnFoerste(), 0, 'stor skærm: foldet sammen, så listen står højere nu end efter holdet');
  foldUd(aabnSide('katalog', TELEFON));
  const f = filtreI(vist.at(-1));
  f.open = false;
  send(f, 'toggle');
  assert.equal(aabnFoerste(), undefined, 'foldet ud og sammen igen: som efter holdet');
});

test('på telefonen folder et valg i filtrene dem sammen, og fokus står på linjen, der siger, hvad der er valgt', (t) => {
  t.after(() => V.rute('#/'));
  medOpskrifter();
  const halloween = IX.grupper.find((g) => g.id === 'halloween').retter;
  foldUd(aabnSide('katalog', { b: 390, h: 844 }));
  send(medFokusNavn(vist.at(-1), 'gruppe-halloween'), 'click');
  let d = filtreI(vist.at(-1));
  assert.equal(d.open, false, 'et tryk på en gruppe folder filtrene sammen, så listen ses');
  assert.deepEqual(raekkerI(vist.at(-1)), halloween, 'listen viser gruppen');
  assert.equal(fokus, find(d, (e) => e.tag === 'summary')[0], 'fokus står på linjen over filtrene');
  assert.equal(tekstAf(fokus), 'Grupper og mærkerHalloween');
  foldUd(vist.at(-1));
  send(medFokusNavn(vist.at(-1), 'filter-vegetar'), 'click');
  d = filtreI(vist.at(-1));
  assert.equal(d.open, false, 'også et mærke folder dem sammen');
  assert.equal(tekstAf(find(d, (e) => e.tag === 'summary')[0]), 'Grupper og mærkerHalloween, Vegetar');
  V.rute('#/');
  foldUd(aabnSide('udvalg', { b: 390, h: 844 }));
  send(medFokusNavn(vist.at(-1), 'filter-fisk'), 'click');
  assert.equal(filtreI(vist.at(-1)).open, false, 'udvalgets mærker foldes også sammen');
  assert.equal(fokus, medFokusNavn(vist.at(-1), 'filtre-udvalg'), 'og fokus står på udvalgets linje');
  send(medFokusNavn(vist.at(-1), 'filter-fisk'), 'click');
});

test('på telefonen folder et tegn i søgefeltet filtrene sammen, og en ny side starter med dem foldet sammen', (t) => {
  t.after(() => V.rute('#/'));
  medOpskrifter();
  const skaerm = aabnSide('katalog', { b: 390, h: 844 });
  const d = foldUd(skaerm);
  skriv(skaerm, 'k');
  assert.equal(d.open, false, 'det første tegn folder filtrene sammen (uden at tegne skærmen om)');
  assert.equal(vist.at(-1), skaerm);
  foldUd(skaerm);
  location.hash = '#/voksen';
  V.rute(location.hash);
  location.hash = '#/voksen/katalog';
  V.rute(location.hash);
  assert.equal(filtreI(vist.at(-1)).open, false, 'tilbage på kataloget er filtrene foldet sammen igen');
  foldUd(vist.at(-1));
  send(medFokusNavn(vist.at(-1), 'fav-' + S.ids[0]), 'click');
  assert.equal(filtreI(vist.at(-1)).open, true, 'et hjerte i listen folder dem ikke sammen (listen hopper ikke under fingeren)');
});

test('på en stor skærm bliver filtrene foldet ud efter et valg og et tegn, og fokus bliver på chippen', (t) => {
  t.after(() => V.rute('#/'));
  medOpskrifter();
  const skaerm = aabnSide('katalog', { b: 1280, h: 1000 });
  skriv(skaerm, 'k');
  assert.equal(filtreI(skaerm).open, true);
  send(medFokusNavn(skaerm, 'gruppe-jul'), 'click');
  assert.equal(filtreI(vist.at(-1)).open, true);
  assert.equal(fokus, medFokusNavn(vist.at(-1), 'gruppe-jul'));
});

// Review-fund 8 (02-11): på 1180×820 (iPad på langs) og 1280×800 (desktop) stod grupper og mærker foldet ud fra start,
// så den første ret startede ved y≈757. En lav skærm (højst 900 px) behandles nu som telefonen: filtrene starter foldet
// sammen og foldes sammen efter et valg. En høj skærm (iPad på højkant, en stor skærm) har dem foldet ud
test('filtrene starter foldet sammen på en lav skærm (iPad på langs, desktop) og foldet ud på en høj', (t) => {
  t.after(() => V.rute('#/'));
  medOpskrifter();
  for (const [b, h, aaben] of [[1180, 820, false], [1280, 800, false], [844, 390, false], [820, 1180, true], [1280, 1000, true]]) {
    for (const side of ['katalog', 'udvalg']) {
      assert.equal(filtreI(aabnSide(side, { b, h })).open, aaben, side + ' på ' + b + '×' + h);
      V.rute('#/');
    }
  }
  foldUd(aabnSide('katalog', { b: 1180, h: 820 }));
  send(medFokusNavn(vist.at(-1), 'gruppe-jul'), 'click');
  assert.equal(filtreI(vist.at(-1)).open, false, 'et valg folder dem sammen på iPad på langs');
  assert.equal(fokus, medFokusNavn(vist.at(-1), 'filtre-katalog'));
});

// Review-fund 5 (02-11): kataloget sagde ikke, at det første «Med» uden et udvalg gør børnenes valg mindre (fra alle
// ugeplanens retter til én). Hjælpeteksten siger det nu, så længe der ikke er et udvalg, og ellers, at børnene kun vælger
// mellem dem, der er med
test('katalogets hjælpetekst siger, at det første «Med» gør børnenes valg mindre, og hvad der gælder med et udvalg', (t) => {
  t.after(() => V.rute('#/'));
  medOpskrifter();
  const uge = S.ids.filter((id) => S.retter.get(id).uge);
  const hjaelp = () => tekstAf(medKlasse(vist.at(-1), 'voksen-hjaelp')[0]);
  aabnSide('katalog');
  assert.match(hjaelp(), /Nu vælger børnene mellem favoritterne og nye retter, højst 12\. Efter det første «Med» vælger de kun mellem dem, der er med\./, hjaelp());
  // Review U7 (15-11): katalogets «Med» har sin egen klasse, så den kan stå i venstre side på telefonen (familie.css)
  assert.ok(String(medFokusNavn(vist.at(-1), 'ret-' + uge[0]).className).split(/\s+/).includes('voksen-med'), 'katalogets «Med» har klassen voksen-med');
  send(medFokusNavn(vist.at(-1), 'ret-' + uge[0]), 'click');
  assert.equal(JSON.parse(lageret.get('kog-familie-v1')).udvalg.ids.length, 1, '«Med» har lavet et udvalg med én ret');
  assert.match(hjaelp(), /Børnene vælger kun mellem de retter, der er med\.$/, hjaelp());
  assert.doesNotMatch(hjaelp(), /alle \d+ retter/);
});

// «Print» i «Retter» (v10): hver række har et link til print.html?ret=<id>, og over listen står hele kogebogen eller de
// viste retter. Husstandens portioner (n) og «Mere grønt» (groen=1) følger med, som på retten uden en dag i ugeplanen
const printHref = (rod, navn) => medFokusNavn(rod, navn)?.attr.href;
test('«Retter»: «Print» i hver række og «Print hele kogebogen» over listen, med husstanden og mere grønt i adressen', (t) => {
  t.after(() => V.rute('#/'));
  medOpskrifter();
  let skaerm = aabnSide('katalog');
  const raekker = find(skaerm, (e) => e.tag === 'li' && e.attr['data-ret']);
  assert.equal(raekker.length, S.ids.length);
  const forkert = raekker.filter((li) => printHref(li, 'print-' + li.attr['data-ret']) !== 'print.html?ret=' + li.attr['data-ret']);
  assert.deepEqual(forkert.map((li) => li.attr['data-ret']), [], 'rækker uden det rigtige printlink');
  const link = medFokusNavn(skaerm, 'print-' + S.ids[0]);
  assert.equal(link.tag, 'a');
  // Review F2 (15-11): Safari springer links over med Tab, medmindre de har tabindex
  assert.equal(link.attr.tabindex, '0', '«Print» i rækken kan nås med Tab');
  assert.equal(medFokusNavn(skaerm, 'print-flere').attr.tabindex, '0', '«Print hele kogebogen» kan nås med Tab');
  assert.equal(link.attr['aria-label'], 'Print ' + S.retter.get(S.ids[0]).navn);
  // Review F4 (15-11): på telefonen står kun printikonet i rækken (.kun-bred), så de fire knapper kan stå på én linje
  assert.deepEqual(link.born.filter((b) => b.tag === 'span').map((b) => b.className), ['kun-bred']);
  assert.equal(medFokusNavn(skaerm, 'print-flere').born.find((b) => b.tag === 'span').className, undefined, '«Print hele kogebogen» står altid med tekst');
  assert.equal(printHref(skaerm, 'print-flere'), 'print.html?alle');
  assert.equal(tekstAf(medFokusNavn(skaerm, 'print-flere')), 'Print hele kogebogen');
  // Review U4 (15-11): mange retter fylder mere end én A4-side, så teksten lover kun, at hver ret begynder på en ny side
  // (.ret-side + .ret-side { break-before: page } i print.css)
  assert.equal(medFokusNavn(skaerm, 'print-flere').attr['aria-label'], 'Print hele kogebogen: ' + S.ids.length + ' retter, hver på en ny side');
  assert.equal(tekstAf(find(skaerm, (e) => e.className === 'voksen-print-hjaelp')[0]), 'Hver ret begynder på en ny side. Vælg «Gem som PDF» i printet for at få en PDF.');
  // Søgningen gør det til de viste retter, i listens rækkefølge
  skriv(skaerm, 'jul');
  const jul = raekkerI(skaerm);
  assert.ok(jul.length > 1 && jul.length < S.ids.length, 'jul: ' + jul.length);
  assert.equal(printHref(skaerm, 'print-flere'), 'print.html?retter=' + jul.join(','));
  assert.equal(tekstAf(medFokusNavn(skaerm, 'print-flere')), 'Print de ' + jul.length + ' viste');
  // Review L4 (15-11): navnet, skærmlæseren siger, begynder med den tekst, man ser (så stemmestyring finder knappen)
  assert.equal(medFokusNavn(skaerm, 'print-flere').attr['aria-label'], 'Print de ' + jul.length + ' viste retter, hver på en ny side');
  const enRet = S.ids.map((id) => S.retter.get(id).navn.replace(/\u00ad/g, '')).find((navn) => { skriv(skaerm, navn); return raekkerI(skaerm).length === 1; });
  assert.ok(enRet, 'mindst én ret kan søges frem alene');
  assert.equal(tekstAf(medFokusNavn(skaerm, 'print-flere')), 'Print den viste ret');
  assert.equal(medFokusNavn(skaerm, 'print-flere').attr['aria-label'], 'Print den viste ret');
  // Husstand og mere grønt: n og groen=1 på alle links
  V.rute('#/');
  lageret.clear();
  assert.ok(lager.gemFamilie({ voksne: 2, boern: 2, mereGroent: true }, S.ids));
  V.aabn();
  location.hash = '#/voksen/katalog';
  V.rute(location.hash);
  skaerm = vist.at(-1);
  const f = lager.hentFamilie(S.ids);
  const n = V.husstandSum(f.voksne, f.boern, f.barnAndel).n;
  assert.ok(f.mereGroent === true && n >= 3, JSON.stringify({ mereGroent: f.mereGroent, n }));
  assert.equal(printHref(skaerm, 'print-koedsovs'), 'print.html?ret=koedsovs&n=' + n + '&groen=1');
  assert.equal(printHref(skaerm, 'print-flere'), 'print.html?alle&n=' + n + '&groen=1');
});

// ---------- Forsiden (#/voksen), «Mere» og vælg-tilstanden (docs/voksen-forside-plan-16-11-2026.md) ----------

const h1I = (rod) => tekstAf(find(rod, (e) => e.tag === 'h1')[0]);
const dageI = (rod) => find(rod, (e) => e.tag === 'li' && harKlasse(e, 'voksen-dag'));
const gemtUge = () => JSON.parse(lageret.get('kog-uge-v1'));
const ugensRetter = () => S.ids.filter((id) => S.retter.get(id).uge);
const planMed = (dage) => JSON.stringify({ v: 1, uge: null, n: 4, dage, rettet: 1 });

test('forsiden: boblerne Indkøbsliste, Retter og Mere øverst, og ugens 7 dage med «Vælg ret»', (t) => {
  t.after(() => V.rute('#/'));
  medOpskrifter();
  const skaerm = aabnSide('');
  assert.equal(h1I(skaerm), 'Ugeplan');
  const nav = find(skaerm, (e) => e.tag === 'nav')[0];
  assert.ok(harKlasse(nav, 'voksen-bobler'));
  assert.deepEqual(find(nav, (e) => e.tag === 'button').map((b) => b.dataset.fokus), ['indkoeb', 'katalog', 'mere']);
  assert.deepEqual(find(nav, (e) => e.tag === 'button').map(tekstAf), ['Indkøbsliste', 'Retter', 'Mere'], 'en tom uge: intet antal varer');
  const dage = dageI(skaerm);
  assert.equal(dage.length, 7);
  assert.deepEqual(dage.map((d) => d.attr['data-dag']), ['0', '1', '2', '3', '4', '5', '6']);
  assert.ok(dage.every((d) => harKlasse(d, 'voksen-dag-tom')), 'alle dage er tomme');
  assert.match(tekstAf(medFokusNavn(skaerm, 'dag-1')), /^Tirsdag\d{1,2}\/\d{1,2}Vælg ret$/);
  // Hele ugen er tom: en linje hjælp, «Lad børnene vælge» (børnenes valg, uden for låsen) og «Hent fra telefonen» (v18)
  // Kort: knapperne lige under siger resten (review U11)
  assert.equal(tekstAf(medKlasse(skaerm, 'voksen-uge-tom')[0]).replace(/Lad børnene vælgeHent fra telefonen$/, ''), 'Ugen er tom. Tryk på en dag, eller lad børnene vælge.');
  assert.equal(tekstAf(medFokusNavn(skaerm, 'boern')), 'Lad børnene vælge');
  assert.equal(tekstAf(medFokusNavn(skaerm, 'hent-telefon')), 'Hent fra telefonen');
  send(medFokusNavn(skaerm, 'boern'), 'click');
  assert.equal(location.hash, '#/uge/vaelg');
  // Et tryk på en tom dag åbner vælg-tilstanden til den dag
  aabnSide('');
  send(medFokusNavn(vist.at(-1), 'dag-3'), 'click');
  assert.equal(location.hash, '#/voksen/dag/4');
  aabnSide('');
  send(medFokusNavn(vist.at(-1), 'mere'), 'click');
  assert.equal(location.hash, '#/voksen/mere');
  aabnSide('');
  send(medFokusNavn(vist.at(-1), 'katalog'), 'click');
  assert.equal(location.hash, '#/voksen/katalog');
});

const topI = (rod) => find(rod, (e) => e.tag === 'header' && e.topbar)[0].topbar;
test('indkøbslisten fra forsidens boble: låsen bliver åben, og listen har «Til ugeplanen» i stedet for huset (review U2)', (t) => {
  t.after(() => V.rute('#/'));
  medOpskrifter();
  aabnSide('');
  lageret.set('kog-uge-v1', planMed([{ ret: ugensRetter()[0], n: 4, af: 'bo' }, null, null, null, null, null, null]));
  V.rute('#/voksen');
  send(medFokusNavn(vist.at(-1), 'indkoeb'), 'click');
  assert.match(location.hash, /^#\/hent\/v1\./);
  assert.equal(V.rute(location.hash), false, 'listen tegnes af ugeplanen, ikke af voksendelen');
  assert.ok(V.erLaastOp() && V.fraVoksne(), 'låsen er stadig åben på listen');
  const liste = U.skaerm(U.rute(location.hash));
  assert.equal(location.hash, '#/indkoeb', '#/hent gemmer listen og skifter adressen');
  assert.deepEqual(topI(liste), { tilbage: '#/voksen', tekst: 'Til ugeplanen', label: 'Til ugeplanen' });
  V.rute(location.hash);
  assert.ok(V.erLaastOp(), 'også på #/indkoeb');
  // «Til ugeplanen»: forsiden uden et nyt hold, og listen er forladt
  vist.length = 0;
  assert.equal(V.rute('#/voksen'), true);
  assert.equal(h1I(vist.at(-1)), 'Ugeplan', 'forsiden, ikke holdet');
  assert.equal(V.fraVoksne(), false);
  // Den samme liste åbnet på anden vis (browserens «tilbage», telefonens link) lukker låsen og har huset (review L2)
  assert.equal(V.rute('#/indkoeb'), false);
  assert.equal(V.erLaastOp(), false);
  assert.equal(topI(U.skaerm(U.rute('#/indkoeb'))).tilbage, null, 'huset til børnenes forside');
  // Fra listen til børnenes forside lukker låsen
  V.aabn();
  send(medFokusNavn(vist.at(-1), 'indkoeb'), 'click');
  V.rute(location.hash);
  assert.ok(V.erLaastOp());
  V.rute('#/');
  assert.ok(!V.erLaastOp() && !V.fraVoksne());
});

// Tillæg til review U2 (17-11): en låst plan (eller en uge, linket ikke kan nå) sender boblen til #/indkoeb. Uden en liste
// på enheden var det statusskærmen «Der er ingen indkøbsliste endnu» med huset til børnenes forside, som lukker låsen.
// Listens statusskærme har «Til ugeplanen», når listen er åbnet fra voksendelen, ligesom listens top
test('listens statusskærme har «Til ugeplanen» i stedet for huset, når listen er åbnet med boblen (tillæg til review U2)', (t) => {
  const gemt = ['kog-uge-v1', 'kog-liste-v1'].map((k) => [k, lageret.get(k)]);
  t.after(() => {
    V.rute('#/');
    for (const [k, v] of gemt) if (v === undefined) lageret.delete(k); else lageret.set(k, v);
  });
  medOpskrifter();
  aabnSide('');
  const knapperI = (s) => find(s.status.handling, (e) => e.tag === 'button').map(tekstAf);
  const fraBoblen = () => {
    V.rute('#/voksen');
    send(medFokusNavn(vist.at(-1), 'indkoeb'), 'click');
    assert.equal(location.hash, '#/indkoeb');
    assert.equal(V.rute(location.hash), false);
    assert.ok(V.fraVoksne());
    return U.skaerm(U.rute(location.hash));
  };
  lageret.set('kog-uge-v1', JSON.stringify({ v: 99, dage: [] }));
  lageret.delete('kog-liste-v1');
  const tom = fraBoblen();
  // «endnu» hænger på ordet før, så det ikke står alene på tredje linje på 360 px (review V14, 17-11)
  assert.equal(tom.status.titel, 'Der er ingen indkøbsliste\u00a0endnu');
  assert.ok(knapperI(tom).includes('Til ugeplanen') && !knapperI(tom).includes('Til forsiden'), 'knapperne: ' + knapperI(tom));
  // Teksten er til den voksne ved ugeplanen, ikke til telefonen (review V6, 17-11: «Tryk på linket fra iPad'en» på
  // iPad'en). Feltet til linket er telefonens og står ikke her, og «Genindlæs siden» kan ikke gøres i en app på
  // hjemmeskærmen: «Prøv igen» genindlæser på #/voksen, for låsen ligger kun i hukommelsen (review K11, 17-11)
  assert.doesNotMatch(tom.status.tekst, /iPad|Genindlæs/);
  assert.match(tom.status.tekst, /ugeplanen/);
  assert.match(tom.status.tekst, /«Prøv igen»/);
  assert.deepEqual(knapperI(tom), ['Prøv igen', 'Til ugeplanen']);
  assert.equal(find(tom.status.handling, (e) => e.tag === 'input' || e.tag === 'form').length, 0, 'intet felt til linket');
  const genindlaest = [];
  location.reload = () => genindlaest.push(location.hash);
  t.after(() => { delete location.reload; });
  send(find(tom.status.handling, (e) => e.tag === 'button' && tekstAf(e) === 'Prøv igen')[0], 'click');
  assert.deepEqual(genindlaest, ['#/voksen']);
  location.hash = '#/indkoeb';
  send(find(tom.status.handling, (e) => e.tag === 'button' && tekstAf(e) === 'Til ugeplanen')[0], 'click');
  assert.equal(location.hash, '#/voksen');
  assert.equal(V.rute(location.hash), true);
  assert.equal(h1I(vist.at(-1)), 'Ugeplan', 'forsiden, ikke holdet');
  // En liste fra en nyere udgave: samme knap
  lageret.set('kog-liste-v1', JSON.stringify({ v: 99, varer: [] }));
  const nyere = fraBoblen();
  assert.equal(nyere.status.titel, 'Listen er lavet med en nyere udgave');
  assert.deepEqual(knapperI(nyere), ['Prøv igen', 'Til ugeplanen']);
  assert.doesNotMatch(nyere.status.tekst, /Genindlæs/);
  genindlaest.length = 0;
  send(find(nyere.status.handling, (e) => e.tag === 'button' && tekstAf(e) === 'Prøv igen')[0], 'click');
  assert.deepEqual(genindlaest, ['#/indkoeb'], 'en liste fra en nyere udgave genindlæses, hvor den står');
  // Åbnet på anden vis (telefonens link, browserens «tilbage»): huset til børnenes forside som før
  V.rute('#/voksen');
  V.rute('#/indkoeb');
  assert.ok(!V.fraVoksne());
  assert.deepEqual(knapperI(U.skaerm(U.rute('#/indkoeb'))), ['Prøv igen', 'Til forsiden']);
  lageret.delete('kog-liste-v1');
  const tomTilBoern = U.skaerm(U.rute('#/indkoeb'));
  assert.ok(knapperI(tomTilBoern).includes('Til forsiden') && !knapperI(tomTilBoern).includes('Til ugeplanen'));
  // Telefonen har feltet til linket, og samme overskrift
  assert.equal(tomTilBoern.status.titel, 'Der er ingen indkøbsliste\u00a0endnu');
  assert.equal(find(tomTilBoern.status.handling, (e) => e.tag === 'form').length, 1);
});

test('forsiden: en tom uge har en hvid «Indkøbsliste», og et tryk siger, hvad man gør, i stedet for at åbne listen (review U3)', (t) => {
  t.after(() => V.rute('#/'));
  medOpskrifter();
  const skaerm = aabnSide('');
  const foer = location.hash;
  assert.ok(harKlasse(medFokusNavn(skaerm, 'indkoeb'), 'voksen-boble-tom'));
  assert.equal(medKlasse(skaerm, 'uge-besked').length, 0, 'ingen besked før trykket');
  annonceret.length = 0;
  send(medFokusNavn(skaerm, 'indkoeb'), 'click');
  assert.equal(location.hash, foer, 'bliver på forsiden');
  const ny = vist.at(-1);
  const TEKST = 'Der er ingen varer endnu. Vælg en ret til en dag, så kommer varerne på listen.';
  assert.equal(tekstAf(medKlasse(ny, 'uge-besked')[0]), TEKST);
  assert.equal(fokus, medFokusNavn(ny, 'indkoeb'), 'fokus bliver på boblen');
  assert.deepEqual(annonceret, [TEKST]);
  assert.ok(!V.fraVoksne(), 'ingen liste er åbnet');
  // Med en ret i ugen er boblen gul og åbner listen
  lageret.set('kog-uge-v1', planMed([null, null, { ret: ugensRetter()[1], n: 4, af: 'bo' }, null, null, null, null]));
  V.rute('#/voksen/dag/1');
  V.rute('#/voksen');
  const fyldt = vist.at(-1);
  assert.ok(!harKlasse(medFokusNavn(fyldt, 'indkoeb'), 'voksen-boble-tom'));
  assert.equal(medKlasse(fyldt, 'uge-besked').length, 0);
  send(medFokusNavn(fyldt, 'indkoeb'), 'click');
  assert.match(location.hash, /^#\/hent\//);
});

test('«Mere»: ugeplanens handlinger og familiens husstand, udvalg, favoritter og «Mere grønt i maden»', (t) => {
  t.after(() => V.rute('#/'));
  medOpskrifter();
  let skaerm = aabnSide('mere');
  assert.equal(h1I(skaerm), 'Mere');
  assert.deepEqual(find(skaerm, (e) => e.tag === 'h2').map(tekstAf), ['Ugeplanen', 'Familien', 'Denne skærm']);
  const lister = find(skaerm, (e) => e.tag === 'ul' && harKlasse(e, 'voksen-menu'));
  assert.equal(lister.length, 1);
  assert.deepEqual(find(lister[0], (e) => harKlasse(e, 'voksen-punkt')).map((b) => b.dataset.fokus), ['husstand', 'udvalg', 'favoritter']);
  // Uden udvalg siger «Ugens udvalg», hvor mange børnene vælger mellem (højst 12; hårdt mellemrum før «retter»)
  assert.match(tekstAf(medFokusNavn(skaerm, 'udvalg')), /Ikke sat: børnene vælger mellem 12\u00a0retter$/);
  assert.ok(medFokusNavn(skaerm, 'groent'), '«Mere grønt i maden» står under «Familien»');
  assert.ok(medFokusNavn(skaerm, 'boern') && medFokusNavn(skaerm, 'plan-n-plus'), '«Børnene vælger» og portionerne står der altid');
  assert.equal(medFokusNavn(skaerm, 'ny-uge'), undefined, 'en ny, tom plan: intet at tømme');
  assert.equal(medFokusNavn(skaerm, 'del'), undefined, 'en tom uge: intet at dele');
  send(medFokusNavn(skaerm, 'husstand'), 'click');
  assert.equal(location.hash, '#/voksen/husstand');
  // Med en ret i planen: Del som tekst og Print
  lageret.set('kog-uge-v1', planMed([{ ret: ugensRetter()[0], n: 4, af: 'bo' }, null, null, null, null, null, null]));
  location.hash = '#/voksen/mere';
  V.rute(location.hash);
  skaerm = vist.at(-1);
  assert.equal(tekstAf(medFokusNavn(skaerm, 'del')), 'Del som tekst');
  assert.equal(medFokusNavn(skaerm, 'print').attr.href, 'print.html?uge');
  assert.ok(medFokusNavn(skaerm, 'ny-uge'), '«Ny uge» med en ret i planen');
  // Husstand, udvalg og favoritter går tilbage til «Mere», ikke til forsiden
  location.hash = '#/voksen/husstand';
  V.rute(location.hash);
  const tilbage = find(vist.at(-1), (e) => e.tag === 'button' && e.attr['aria-label'] === 'Tilbage til Mere');
  assert.equal(tilbage.length, 1);
  send(tilbage[0], 'click');
  assert.equal(location.hash, '#/voksen/mere');
});

test('vælg-tilstanden: «Vælg ret til tirsdag» viser ugeplanens retter, og «Vælg» lægger retten på dagen og går til forsiden', (t) => {
  t.after(() => V.rute('#/'));
  medOpskrifter();
  const skaerm = aabnSide('dag/2');
  assert.equal(h1I(skaerm), 'Vælg ret til tirsdag');
  assert.match(tekstAf(medKlasse(skaerm, 'voksen-undertitel')[0]), /^Tirsdag \d{1,2}\/\d{1,2} · 4 portioner$/);
  assert.deepEqual(raekkerI(skaerm), ugensRetter(), 'kun retterne i ugeplanen, i index.json-rækkefølgen');
  const id = ugensRetter()[2];
  const navn = S.retter.get(id).navn;
  annonceret.length = 0;
  efterNavigering.length = 0;
  send(medFokusNavn(skaerm, 'vaelg-' + id), 'click');
  assert.deepEqual(gemtUge().dage[1], { ret: id, af: 'bo', n: 4 }, 'retten står på tirsdag med planens portioner');
  assert.deepEqual(gemtUge().dage.filter(Boolean).length, 1, 'kun tirsdag er ændret');
  assert.equal(location.hash, '#/voksen', 'tilbage på forsiden');
  assert.deepEqual(annonceret, [navn + ' står nu på tirsdag.']);
  assert.equal(efterNavigering.length, 1, 'fokus på dagen, når forsiden er tegnet');
  // Forsiden: tirsdag er udfyldt, og indkøbslisten har varer
  V.rute(location.hash);
  const forside = vist.at(-1);
  efterNavigering[0]();
  assert.equal(fokus, medFokusNavn(forside, 'dag-1'), 'fokus står på tirsdag');
  const tirsdag = dageI(forside)[1];
  assert.equal(tirsdag.attr['data-ret'], id);
  assert.ok(!harKlasse(tirsdag, 'voksen-dag-tom'));
  assert.equal(tekstAf(medKlasse(tirsdag, 'voksen-dag-ret-navn')[0]), navn);
  assert.equal(tekstAf(medKlasse(tirsdag, 'voksen-dag-under')[0]), '4 portioner');
  assert.equal(medKlasse(forside, 'voksen-uge-tom').length, 0, 'ugen er ikke tom længere');
  const tal = tekstAf(medKlasse(forside, 'voksen-boble-tal')[0]);
  assert.match(tal, /^[1-9]\d*\u00a0varer?$/, 'Indkøbsliste siger antallet af varer (' + tal + ')');
  // Regnet her af tirsdagens opskrift og indkøbslisten (saml, grupper) uden basisvarerne, ikke af U.antalVarer (review F4)
  const ret = JSON.parse(fs.readFileSync(path.join(ROD, 'opskrifter', id + '.json'), 'utf8'));
  const afd = grupper(saml([{ ret, n: 4 }]));
  const forvent = afd.filter((g) => g.afd !== 'basis').reduce((sum, g) => sum + g.varer.length, 0);
  assert.ok(afd.some((g) => g.afd === 'basis' && g.varer.length), 'retten har basisvarer, som ikke tæller');
  assert.equal(Number.parseInt(tal, 10), forvent);
  send(medFokusNavn(forside, 'indkoeb'), 'click');
  assert.match(location.hash, /^#\/hent\/v1\.[0-9]{8}\./, 'listen følger planen: linket har tirsdagens ret');
});

test('vælg-tilstanden: «Højst 40 min» viser kun retter på højst 40 minutter, huskes fra dag til dag og glemmes ved låsen (review F1)', (t) => {
  t.after(() => V.rute('#/'));
  medOpskrifter();
  let skaerm = aabnSide('dag/2');
  // Det forventede regnes her af opskrifternes totalTime (PT…H…M), ikke af appens model
  const minutter = (id) => {
    const m = /^PT(?:(\d+)H)?(?:(\d+)M)?$/.exec(JSON.parse(fs.readFileSync(path.join(ROD, 'opskrifter', id + '.json'), 'utf8')).totalTime || '');
    return m ? Number(m[1] || 0) * 60 + Number(m[2] || 0) : null;
  };
  const korte = ugensRetter().filter((id) => minutter(id) > 0 && minutter(id) <= 40);
  assert.ok(korte.length >= 20 && korte.length < ugensRetter().length, 'både korte og lange retter i ugeplanen (' + korte.length + ' af ' + ugensRetter().length + ')');
  const chip = () => medFokusNavn(vist.at(-1), 'sorter-hverdag');
  assert.equal(tekstAf(chip()), 'Højst 40 min');
  // Filterboksens navn nævner tiden, der står først i rækken «Tid og rækkefølge» (tillæg til review F1, 17-11)
  assert.equal(tekstAf(medKlasse(filtreI(skaerm), 'voksen-filtre-navn')[0]), 'Grupper, mærker, tid og rækkefølge');
  assert.equal(chip().attr['aria-pressed'], 'false');
  assert.deepEqual(raekkerI(skaerm), ugensRetter());
  send(chip(), 'click');
  skaerm = vist.at(-1);
  assert.equal(chip().attr['aria-pressed'], 'true');
  assert.deepEqual(raekkerI(skaerm), korte, 'kun retterne på højst 40 minutter, i samme rækkefølge');
  assert.ok(tekstAf(skaerm).includes('Højst 40 min'), 'linjen over filtrene siger, at den er valgt');
  // Huskes fra dag til dag
  location.hash = '#/voksen/dag/5';
  V.rute(location.hash);
  assert.deepEqual(raekkerI(vist.at(-1)), korte, 'også fredag');
  // Ingen træf med kun «Højst 40 min» valgt: «Fjern filtrene» står der og slår den fra (søgningen bliver)
  skriv(vist.at(-1), 'xyzzy');
  const fjern = medFokusNavn(vist.at(-1), 'fjern-filtre');
  assert.ok(fjern, '«Fjern filtrene», når kun tiden er valgt');
  send(fjern, 'click');
  assert.equal(chip().attr['aria-pressed'], 'false', '«Fjern filtrene» fjerner også «Højst 40 min»');
  skriv(vist.at(-1), '');
  assert.deepEqual(raekkerI(vist.at(-1)), ugensRetter());
  send(chip(), 'click');
  // Låsen glemmer den
  V.rute('#/');
  V.aabn('#/voksen/dag/2');
  V.rute(location.hash);
  assert.equal(chip().attr['aria-pressed'], 'false');
  assert.deepEqual(raekkerI(vist.at(-1)), ugensRetter());
});

test('vælg-tilstanden: «Vælg» læser planen lige før, så en dag, der er lagt imens (en anden fane), bliver (M1, review F2)', (t) => {
  t.after(() => V.rute('#/'));
  medOpskrifter();
  const [a, b] = ugensRetter();
  const skaerm = aabnSide('dag/2');
  assert.equal(lageret.has('kog-uge-v1'), false, 'skærmen er tegnet med en tom plan');
  lageret.set('kog-uge-v1', planMed([{ ret: a, n: 3, af: 'pip' }, null, null, null, null, null, null]));
  send(medFokusNavn(skaerm, 'vaelg-' + b), 'click');
  assert.deepEqual(gemtUge().dage[0], { ret: a, n: 3, af: 'pip' }, 'mandag fra den anden fane er der stadig');
  assert.deepEqual(gemtUge().dage[1], { ret: b, af: 'bo', n: 4 });
});

test('saetDag: kun dag 0-6 som heltal; alt andet ændrer intet (review F5)', (t) => {
  t.after(() => V.rute('#/'));
  medOpskrifter();
  aabnSide('');
  const [a, b] = ugensRetter();
  lageret.set('kog-uge-v1', planMed([{ ret: a, n: 4, af: 'bo' }, null, null, null, null, null, null]));
  const foer = lageret.get('kog-uge-v1');
  for (const i of [-1, 7, 1.5, '1', NaN, null, undefined, Infinity]) {
    assert.equal(U.saetDag(i, b), null, String(i));
    assert.equal(lageret.get('kog-uge-v1'), foer, String(i) + ': planen er ikke skrevet');
  }
  assert.equal(U.saetDag(6, b).dage[6].ret, b, 'søndag (6) er en dag');
});

test('vælg-tilstanden: «Behold» på dagens ret, portionerne bliver, og den gamle rets dyr følger med', (t) => {
  t.after(() => V.rute('#/'));
  medOpskrifter();
  const [a, b] = ugensRetter();
  lageret.clear();
  V.aabn();
  lageret.set('kog-uge-v1', planMed([null, null, null, null, { ret: a, n: 6, af: 'rosa' }, null, null]));
  location.hash = '#/voksen/dag/5';
  V.rute(location.hash);
  const skaerm = vist.at(-1);
  assert.equal(tekstAf(medFokusNavn(skaerm, 'vaelg-' + a)), 'Behold');
  assert.equal(medFokusNavn(skaerm, 'vaelg-' + a).attr['aria-label'], 'Behold ' + S.retter.get(a).navn + ' til fredag');
  assert.match(tekstAf(medKlasse(skaerm, 'voksen-undertitel')[0]), / · 6 portioner$/);
  // «nu» står ikke alene på sin linje på 360 px: hårdt mellemrum efter dagen (review U10)
  assert.equal(tekstAf(medKlasse(skaerm, 'voksen-raekke-nu')[0]), 'Står på fredag\u00a0nu');
  send(medFokusNavn(skaerm, 'vaelg-' + b), 'click');
  assert.deepEqual(gemtUge().dage[4], { ret: b, af: 'rosa', n: 6 });
});

test('vælg-tilstanden: en dag uden for 1-7 giver en fast tekst, og intet fra adressen kommer på skærmen', (t) => {
  t.after(() => V.rute('#/'));
  medOpskrifter();
  for (const dag of ['0', '8', '9', '01', '%3Cb%3E', '<img src=x>', '']) {
    const skaerm = aabnSide('dag/' + dag);
    assert.equal(skaerm.status?.titel, 'Den dag findes ikke', dag);
    assert.equal(skaerm.status.tekst, 'Adressen peger ikke på en af ugens syv dage. Vælg dagen på ugeplanen.');
    send(find(skaerm.status.handling, (e) => e.tag === 'button')[0], 'click');
    assert.equal(location.hash, '#/voksen', dag + ': «Til ugeplanen»');
    V.rute('#/');
  }
});

test('vælg-tilstanden: kan planen ikke gemmes, bliver man på listen med en besked ved retten', (t) => {
  const setItem = globalThis.localStorage.setItem;
  t.after(() => { globalThis.localStorage.setItem = setItem; V.rute('#/'); });
  medOpskrifter();
  aabnSide('dag/1');
  const id = ugensRetter()[0];
  globalThis.localStorage.setItem = () => { throw new Error('lageret er fuldt'); };
  send(medFokusNavn(vist.at(-1), 'vaelg-' + id), 'click');
  assert.equal(location.hash, '#/voksen/dag/1', 'bliver i vælg-tilstanden');
  const raekke = find(vist.at(-1), (e) => e.tag === 'li' && e.attr['data-ret'] === id)[0];
  assert.match(tekstAf(find(raekke, (e) => e.attr.role === 'alert')[0]), /^Planen kunne ikke gemmes på denne enhed\./);
  assert.equal(fokus, medFokusNavn(vist.at(-1), 'vaelg-' + id), 'fokus bliver på knappen');
});

test('forsiden: en udfyldt dag folder et ark ud med portioner, «Byt ret», «Fjern» og «Åbn retten»', (t) => {
  t.after(() => V.rute('#/'));
  medOpskrifter();
  const id = ugensRetter()[1];
  aabnSide('');
  lageret.set('kog-uge-v1', planMed([null, null, { ret: id, n: 4, af: 'pip' }, null, null, null, null]));
  V.rute(location.hash);
  const knap = medFokusNavn(vist.at(-1), 'dag-2');
  assert.equal(knap.attr['aria-expanded'], 'false');
  send(knap, 'click');
  let dag = medFokusNavn(vist.at(-1), 'dag-2');
  assert.equal(dag.attr['aria-expanded'], 'true');
  assert.equal(dag.attr['aria-controls'], 'dag-ark-2');
  assert.equal(fokus, dag, 'fokus bliver på dagen');
  const ark = find(vist.at(-1), (e) => e.attr.id === 'dag-ark-2')[0];
  assert.equal(ark.attr.role, 'group');
  assert.match(tekstAf(ark), /Valgt af Pip/);
  assert.deepEqual(['dag-2-byt', 'dag-2-fjern', 'dag-2-aabn'].map((n) => Boolean(medFokusNavn(ark, n))), [true, true, true]);
  // Portionerne gemmes gennem gemPlan
  const plus = find(ark, (e) => e.tag === 'button' && /^Flere/.test(e.attr['aria-label'] || ''))[0];
  assert.ok(plus, 'arket har en knap til flere portioner');
  send(plus, 'click');
  assert.equal(gemtUge().dage[2].n, 5);
  assert.equal(tekstAf(medKlasse(medFokusNavn(vist.at(-1), 'dag-2'), 'voksen-dag-under')[0]), '5 portioner');
  // «Byt ret» åbner vælg-tilstanden til dagen
  send(medFokusNavn(vist.at(-1), 'dag-2-byt'), 'click');
  assert.equal(location.hash, '#/voksen/dag/3');
  V.rute(location.hash);
  assert.equal(h1I(vist.at(-1)), 'Vælg ret til onsdag');
  // Tilbage på forsiden er arket lukket (siden er skiftet), og «Fjern» tømmer dagen
  location.hash = '#/voksen';
  V.rute(location.hash);
  assert.equal(medFokusNavn(vist.at(-1), 'dag-2').attr['aria-expanded'], 'false', 'arket er lukket efter et sideskift');
  send(medFokusNavn(vist.at(-1), 'dag-2'), 'click');
  annonceret.length = 0;
  send(medFokusNavn(vist.at(-1), 'dag-2-fjern'), 'click');
  assert.equal(gemtUge().dage[2], null);
  assert.deepEqual(annonceret, ['Retten er fjernet fra onsdag.']);
  dag = medFokusNavn(vist.at(-1), 'dag-2');
  assert.equal(fokus, dag, 'fokus står på den tomme dag');
  assert.ok(harKlasse(dageI(vist.at(-1))[2], 'voksen-dag-tom'));
});

test('forsiden: Escape lukker arket, og «Åbn retten» husker dagen og åbner retten', (t) => {
  t.after(() => V.rute('#/'));
  medOpskrifter();
  const id = ugensRetter()[0];
  aabnSide('');
  lageret.set('kog-uge-v1', planMed([{ ret: id, n: 4, af: 'bo' }, null, null, null, null, null, null]));
  V.rute(location.hash);
  send(medFokusNavn(vist.at(-1), 'dag-0'), 'click');
  const li = dageI(vist.at(-1))[0];
  for (const fn of li.lyt.keydown || []) fn({ key: 'Escape', preventDefault() {} });
  assert.equal(medFokusNavn(vist.at(-1), 'dag-0').attr['aria-expanded'], 'false');
  assert.equal(fokus, medFokusNavn(vist.at(-1), 'dag-0'));
  send(medFokusNavn(vist.at(-1), 'dag-0'), 'click');
  huskede.length = 0;
  send(medFokusNavn(vist.at(-1), 'dag-0-aabn'), 'click');
  assert.equal(location.hash, '#/ret/' + id);
  assert.equal(huskede.at(-1).ret, id);
});

test('forsiden: en plan fra en nyere udgave viser en fast tekst, og vælg-tilstanden kan ikke ændre den', (t) => {
  t.after(() => V.rute('#/'));
  medOpskrifter();
  aabnSide('');
  lageret.set('kog-uge-v1', JSON.stringify({ v: 99, dage: [] }));
  V.rute(location.hash);
  assert.equal(dageI(vist.at(-1)).length, 0);
  assert.match(tekstAf(medKlasse(vist.at(-1), 'uge-advarsel')[0]), /^Ugeplanen er lavet med en nyere udgave/);
  location.hash = '#/voksen/dag/2';
  V.rute(location.hash);
  assert.equal(vist.at(-1).status?.titel, 'Ugeplanen er lavet med en nyere udgave');
  // Samme skærm og tekst som børnenes valg (js/ugeplan.js), kun knappen er en anden: «Tilbage» til voksendelen (review F6)
  const boernenes = U.laastPlanSkaerm().status;
  assert.equal(vist.at(-1).status.tekst, boernenes.tekst);
  assert.equal(find(boernenes.handling, (e) => e.tag === 'button').map(tekstAf).join(), 'Til forsiden');
  const tilbage = find(vist.at(-1).status.handling, (e) => e.tag === 'button');
  assert.deepEqual(tilbage.map(tekstAf), ['Tilbage']);
  send(tilbage[0], 'click');
  assert.equal(location.hash, '#/voksen');
});

test('vælg-tilstanden: bliver planen låst af en nyere udgave, før der trykkes «Vælg», bliver skærmen til ugeplanens låste skærm (review F6)', (t) => {
  t.after(() => V.rute('#/'));
  medOpskrifter();
  const skaerm = aabnSide('dag/2');
  const id = ugensRetter()[0];
  lageret.set('kog-uge-v1', JSON.stringify({ v: 99, dage: [] }));
  send(medFokusNavn(skaerm, 'vaelg-' + id), 'click');
  assert.equal(vist.at(-1).status?.tekst, U.laastPlanSkaerm().status.tekst);
  assert.equal(lageret.get('kog-uge-v1'), JSON.stringify({ v: 99, dage: [] }), 'den nyere plan er ikke skrevet over');
});

// Review 02-11 (fund 3): på en kompakt skærm står «Alle» i den lukkede boks, så «Fjern filtrene» gav fokus til
// overskriften. Nu står fokus på linjen over filtrene, og på en stor skærm stadig på «Alle»
test('«Fjern filtrene» i kataloget giver fokus til linjen over filtrene på en kompakt skærm og til «Alle» på en stor', (t) => {
  t.after(() => V.rute('#/'));
  medOpskrifter();
  for (const [maal, navn] of [[{ b: 390, h: 844 }, 'filtre-katalog'], [{ b: 1280, h: 800 }, 'filtre-katalog'], [{ b: 1024, h: 1366 }, 'gruppe-alle']]) {
    const hvor = maal.b + '×' + maal.h;
    if (!filtreI(aabnSide('katalog', maal)).open) foldUd(vist.at(-1));
    send(medFokusNavn(vist.at(-1), 'gruppe-halloween'), 'click');
    skriv(vist.at(-1), 'xyzzy');
    send(medFokusNavn(vist.at(-1), 'fjern-filtre'), 'click');
    assert.equal(fokus, medFokusNavn(vist.at(-1), navn), hvor + ': fokus står på ' + navn);
    assert.ok(!filtreI(vist.at(-1)).open || navn === 'gruppe-alle', hvor + ': fokus står på noget, der kan ses');
    V.rute('#/');
  }
});

// ---------- «Mere grønt i maden» (js/groent.js) ----------

const groentKontakt = () => medFokusNavn(vist.at(-1), 'groent');
const groentStatus = () => tekstAf(find(vist.at(-1), (e) => e.attr.id === 'groent-status')[0]);
const gemtFamilie = () => JSON.parse(lageret.get('kog-familie-v1'));

test('«Mere grønt i maden»: kontakten slår til og fra, gemmer i familien og siger antallet af retter', (t) => {
  t.after(() => V.rute('#/'));
  medOpskrifter();
  const n = S.ids.filter((id) => S.retter.get(id).groen).length;
  assert.ok(n >= 1, 'mindst én ret har mere grønt (kødsovsen)');
  aabnSide('mere');
  const k = groentKontakt();
  assert.equal(k.tag, 'button');
  assert.equal(k.attr.role, 'switch');
  assert.equal(k.attr['aria-checked'], 'false');
  assert.equal(tekstAf(find(vist.at(-1), (e) => e.attr.id === k.attr['aria-labelledby'])[0]), 'Mere grønt i maden');
  assert.equal(k.attr['aria-describedby'], 'groent-status');
  assert.equal(groentStatus(), 'Slået fra');
  assert.equal(lageret.has('kog-familie-v1'), false, 'at vise «Mere» gemmer intet');
  annonceret.length = 0;
  send(groentKontakt(), 'click');
  assert.equal(gemtFamilie().mereGroent, true);
  assert.equal(groentKontakt().attr['aria-checked'], 'true');
  assert.equal(groentStatus(), 'Halvt kød og halvt røde linser i ' + n + '\u00a0' + (n === 1 ? 'ret' : 'retter'));
  assert.equal(fokus, groentKontakt(), 'fokus bliver på kontakten, når skærmen er tegnet igen');
  assert.deepEqual(annonceret, ['Mere grønt i maden er slået til.']);
  send(groentKontakt(), 'click');
  assert.equal(gemtFamilie().mereGroent, false);
  assert.equal(groentKontakt().attr['aria-checked'], 'false');
  assert.equal(groentStatus(), 'Slået fra');
  assert.deepEqual(annonceret, ['Mere grønt i maden er slået til.', 'Mere grønt i maden er slået fra.']);
});

test('«Mere grønt i maden»: valget rører ikke resten af familien, og en fejl i lageret giver en besked uden skift', (t) => {
  const setItem = globalThis.localStorage.setItem;
  t.after(() => { globalThis.localStorage.setItem = setItem; V.rute('#/'); });
  medOpskrifter();
  aabnSide('mere');
  lageret.set('kog-familie-v1', JSON.stringify({ v: 1, voksne: 2, boern: 1, barnAndel: 0.7, udvalg: null, favoritter: [S.ids[0]], lavet: {} }));
  V.rute(location.hash);
  send(groentKontakt(), 'click');
  const f = gemtFamilie();
  assert.deepEqual([f.voksne, f.boern, f.barnAndel, f.favoritter, f.mereGroent], [2, 1, 0.7, [S.ids[0]], true]);
  globalThis.localStorage.setItem = () => { throw new Error('lageret er fuldt'); };
  annonceret.length = 0;
  send(groentKontakt(), 'click');
  assert.equal(groentKontakt().attr['aria-checked'], 'true', 'kontakten står, som den stod');
  const fejl = fejlI(vist.at(-1));
  assert.equal(fejl.length, 1);
  assert.match(tekstAf(fejl[0]), /^Valget kunne ikke gemmes på denne enhed\./);
  assert.deepEqual(annonceret, [], 'intet «slået fra», når det ikke blev gemt');
});

test('«Mere grønt i maden»: en familie fra en nyere udgave giver en kontakt, der ikke kan trykkes på', (t) => {
  t.after(() => V.rute('#/'));
  medOpskrifter();
  aabnSide('mere');
  lageret.set('kog-familie-v1', JSON.stringify({ v: 99, mereGroent: true }));
  V.rute(location.hash);
  assert.equal(groentKontakt().attr.disabled, '');
  assert.equal(groentStatus(), 'Lavet med en nyere udgave');
});

test('«Mere grønt i maden»: «Indkøbsliste» på forsiden giver et link med g, præcis når den er slået til', (t) => {
  t.after(() => V.rute('#/'));
  medOpskrifter();
  aabnSide('');
  const ret = S.ids.find((id) => S.retter.get(id).uge);
  lageret.set('kog-uge-v1', JSON.stringify({ v: 1, uge: null, n: 4, dage: [{ ret, n: 4, af: 'bo' }, null, null, null, null, null, null], rettet: 1 }));
  for (const til of [false, true]) {
    lageret.set('kog-familie-v1', JSON.stringify({ v: 1, mereGroent: til }));
    V.rute(location.hash);
    send(medFokusNavn(vist.at(-1), 'indkoeb'), 'click');
    assert.match(location.hash, til ? /^#\/hent\/v2\.[0-9]{8}\..*\.g\.[0-9a-f]{4}$/ : /^#\/hent\/v1\.[0-9]{8}\.[^.]*\.[0-9a-f]{4}$/, location.hash);
    location.hash = '#/voksen/';
    V.aabn();
  }
});

// Kataloget søger i den udgave, der vises og laves: slået til finder «røde linser» også retterne med mere grønt (før
// søgte voksendelen altid i grundretten og fandt dem ikke). Retter med linser i grundretten findes begge gange
test('«Mere grønt i maden»: søgningen i kataloget finder retterne med mere grønt på linserne, præcis når den er slået til', (t) => {
  t.after(() => { skriv(vist.at(-1), ''); V.rute('#/'); });
  medOpskrifter();
  const groenne = S.ids.filter((id) => S.retter.get(id).groen);
  const fundet = {};
  for (const til of [false, true]) {
    aabnSide('katalog');
    lageret.set('kog-familie-v1', JSON.stringify({ v: 1, mereGroent: til }));
    V.rute(location.hash);
    skriv(vist.at(-1), 'røde linser');
    fundet[til] = raekkerI(vist.at(-1));
  }
  assert.ok(groenne.length >= 1 && groenne.every((id) => !fundet.false.includes(id)), 'slået fra: ingen af retterne med mere grønt (' + fundet.false.join(', ') + ')');
  assert.deepEqual(fundet.true, S.ids.filter((id) => fundet.false.includes(id) || groenne.includes(id)), 'slået til: også retterne med mere grønt');
});

// ---------- «Vis på iPad'en» under en dag (js/vis.js; linket åbnes i test-forside.js og test-vis.js) ----------

const ADRESSE = 'https://jimmyfabe.github.io/Kogebog/index.html#/voksen';
const KOEDSOVS_NAVN = () => S.retter.get('koedsovs').navn;
const vent = async () => { for (let i = 0; i < 5; i++) await new Promise(setImmediate); };
// Et falsk navigator med delearket og udklipsholderen: del(data) og kopi(tekst) bestemmer, hvad de gør
function falskNavigator(t, { del, kopi } = {}) {
  const gammel = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const href = location.href;
  const set = { delt: [], kopieret: [] };
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      share: del ? async (d) => { set.delt.push(d); return del(d); } : undefined,
      clipboard: { writeText: async (s) => { set.kopieret.push(s); if (kopi) return kopi(s); return undefined; } },
    },
  });
  location.href = ADRESSE;
  t.after(() => {
    if (gammel) Object.defineProperty(globalThis, 'navigator', gammel);
    else delete globalThis.navigator;
    if (href === undefined) delete location.href; else location.href = href;
  });
  return set;
}
// Forsiden med kødsovsen torsdag til 6 personer, arket foldet ud. groen: «Mere grønt i maden» er slået til
function arkMedKoedsovs({ groen = false } = {}) {
  V.rute('#/'); // en ny side: arket og beskeden fra før er glemt
  medOpskrifter();
  aabnSide('');
  lageret.set('kog-uge-v1', planMed([null, null, null, { ret: 'koedsovs', n: 6, af: 'rosa' }, null, null, null]));
  if (groen) assert.ok(lager.gemFamilie({ mereGroent: true }, S.ids));
  V.rute(location.hash);
  send(medFokusNavn(vist.at(-1), 'dag-3'), 'click');
  return medFokusNavn(vist.at(-1), 'dag-3-ipad');
}
const arkBesked = () => tekstAf(find(find(vist.at(-1), (e) => e.attr.id === 'dag-ark-3')[0], (e) => harKlasse(e, 'uge-besked'))[0]);

test('«Vis på iPad\'en»: knappen står i arket og deler linket til retten til dagens portioner', async (t) => {
  t.after(() => V.rute('#/'));
  const set = falskNavigator(t, { del: () => undefined });
  const knap = arkMedKoedsovs();
  assert.ok(knap, 'knappen står i arket');
  assert.equal(knap.tag, 'button');
  assert.equal(tekstAf(knap), 'Vis på iPad\'en');
  assert.equal(knap.attr['aria-label'], 'Vis på iPad\'en: ' + KOEDSOVS_NAVN(), 'navnet begynder med teksten på knappen');
  const ark = find(vist.at(-1), (e) => e.attr.id === 'dag-ark-3')[0];
  // Review M2 (22-11): rækkefølgen i DOM'en er den, telefonen viser (Åbn og Vis hver på sin række, så Byt og Fjern side om
  // side), så Tab følger skærmen. Åbn og Vis har klassen til den hele række (familie.css)
  const handlinger = find(medKlasse(ark, 'voksen-dag-handlinger')[0], (e) => e.tag === 'button');
  assert.deepEqual(handlinger.map((b) => b.dataset.fokus), ['dag-3-aabn', 'dag-3-ipad', 'dag-3-byt', 'dag-3-fjern']);
  assert.deepEqual(handlinger.map((b) => harKlasse(b, 'voksen-dag-hel')), [true, true, false, false]);
  const foer = lageret.get('kog-uge-v1');
  send(knap, 'click');
  await vent();
  assert.deepEqual(set.delt, [{ title: KOEDSOVS_NAVN() + ' til 6 portioner – åbn på iPad\'en', url: 'https://jimmyfabe.github.io/Kogebog/index.html#/vis/koedsovs/6' }]);
  assert.deepEqual(set.kopieret, [], 'delearket virkede: intet kopieret');
  assert.equal(arkBesked(), 'Åbn linket på iPad\'en. Retten står klar, trin for trin.');
  assert.equal(fokus, medFokusNavn(vist.at(-1), 'dag-3-ipad'), 'fokus bliver på knappen');
  assert.equal(lageret.get('kog-uge-v1'), foer, 'planen er ikke ændret');
});

test('«Vis på iPad\'en»: med «Mere grønt i maden» er linket til udgaven med mere grønt', async (t) => {
  t.after(() => V.rute('#/'));
  const set = falskNavigator(t, { del: () => undefined });
  send(arkMedKoedsovs({ groen: true }), 'click');
  await vent();
  assert.equal(set.delt[0].url, 'https://jimmyfabe.github.io/Kogebog/index.html#/vis/koedsovs/groen/6');
});

test('«Vis på iPad\'en»: uden delearket kopieres linket, og kan det heller ikke, står det i et felt', async (t) => {
  t.after(() => V.rute('#/'));
  const url = 'https://jimmyfabe.github.io/Kogebog/index.html#/vis/koedsovs/6';
  let set = falskNavigator(t);
  send(arkMedKoedsovs(), 'click');
  await vent();
  assert.deepEqual(set.kopieret, [url]);
  // Review L8 (22-11): et hårdt mellemrum, så «iPad'en.» ikke står alene på sidste linje i arket
  assert.equal(arkBesked(), 'Linket er kopieret. Send det til\u00a0iPad\'en.');
  // Delearket fejler (fx uden tilladelse): så kopieres det
  set = falskNavigator(t, { del: () => { throw new DOMException('Nej', 'NotAllowedError'); } });
  send(arkMedKoedsovs(), 'click');
  await vent();
  assert.deepEqual([set.delt.length, set.kopieret], [1, [url]]);
  assert.equal(arkBesked(), 'Linket er kopieret. Send det til\u00a0iPad\'en.');
  // Udklipsholderen afviser også: feltet med linket
  set = falskNavigator(t, { kopi: () => { throw new DOMException('Nej', 'NotAllowedError'); } });
  send(arkMedKoedsovs(), 'click');
  await vent();
  assert.equal(arkBesked(), 'Kopiér linket herunder, og send det til\u00a0iPad\'en.');
  const felt = find(find(vist.at(-1), (e) => e.attr.id === 'dag-ark-3')[0], (e) => e.tag === 'input')[0];
  assert.equal(felt.value, url);
  assert.equal(felt.attr['aria-label'], 'Linket til iPad\'en');
  assert.equal(felt.attr.readonly, '');
});

test('«Vis på iPad\'en»: lukker man delearket, sker der intet, og en dag, hvis ret ikke kunne hentes, har ingen knap', async (t) => {
  // Review L6 (22-11): opskrifterne lægges tilbage, også når et assert fejler, så de næste tests ikke ser kødsovsen som fejl
  t.after(() => { medOpskrifter(); V.rute('#/'); });
  const set = falskNavigator(t, { del: () => { throw new DOMException('Lukket', 'AbortError'); } });
  send(arkMedKoedsovs(), 'click');
  await vent();
  assert.deepEqual([set.delt.length, set.kopieret.length], [1, 0]);
  assert.equal(arkBesked(), '', 'ingen besked');
  // Kødsovsen kunne ikke hentes: arket har kun «Byt ret» og «Fjern»
  arkMedKoedsovs();
  S.retter.set('koedsovs', new Error('net'));
  V.rute(location.hash);
  assert.equal(medFokusNavn(vist.at(-1), 'dag-3-ipad'), undefined);
});

// Review L9 (22-11): beskeden fra «Vis på iPad'en» hører til dagens ark. Foldes en anden dag ud, glemmes den, så den ikke
// står i arket igen (gammel og forkert), når den første dag foldes ud senere
test('«Vis på iPad\'en»: beskeden glemmes, når en anden dags ark foldes ud', async (t) => {
  t.after(() => V.rute('#/'));
  falskNavigator(t);
  V.rute('#/');
  medOpskrifter();
  aabnSide('');
  lageret.set('kog-uge-v1', planMed([null, null, null, { ret: 'koedsovs', n: 6, af: 'rosa' }, { ret: 'koedsovs', n: 4, af: 'bo' }, null, null]));
  V.rute(location.hash);
  send(medFokusNavn(vist.at(-1), 'dag-3'), 'click');
  send(medFokusNavn(vist.at(-1), 'dag-3-ipad'), 'click');
  await vent();
  assert.equal(arkBesked(), 'Linket er kopieret. Send det til\u00a0iPad\'en.');
  // Samme dag ind og ud igen: beskeden hører til den dag og står der stadig
  send(medFokusNavn(vist.at(-1), 'dag-3'), 'click');
  send(medFokusNavn(vist.at(-1), 'dag-3'), 'click');
  assert.equal(arkBesked(), 'Linket er kopieret. Send det til\u00a0iPad\'en.');
  // Fredag foldes ud, så torsdag igen: torsdagens ark er uden den gamle besked
  send(medFokusNavn(vist.at(-1), 'dag-4'), 'click');
  assert.ok(find(vist.at(-1), (e) => e.attr.id === 'dag-ark-4').length, 'fredagens ark er foldet ud');
  send(medFokusNavn(vist.at(-1), 'dag-3'), 'click');
  assert.ok(find(vist.at(-1), (e) => e.attr.id === 'dag-ark-3').length, 'torsdagens ark er foldet ud igen');
  assert.equal(arkBesked(), '', 'ingen gammel besked');
});

// Rettelsesrunde 2, LAV 4 (22-11): «Linket er kopieret» hører til linket med 6 personer. Efter + eller − stod beskeden
// stadig under det nye antal, som linket ikke har. Den glemmes nu i dagens stepper, også feltet med det gamle link
test('«Vis på iPad\'en»: beskeden glemmes, når dagens portioner ændres med + eller −', async (t) => {
  t.after(() => V.rute('#/'));
  const BESKED = 'Linket er kopieret. Send det til iPad\'en.';
  const antal = () => JSON.parse(lageret.get('kog-uge-v1')).dage[3].n;
  falskNavigator(t);
  send(arkMedKoedsovs(), 'click');
  await vent();
  assert.equal(arkBesked(), BESKED);
  send(medFokusNavn(vist.at(-1), 'dag-3-plus'), 'click');
  assert.equal(antal(), 7, '+ gemmer 7');
  assert.equal(arkBesked(), '', '+ fjerner beskeden til linket med 6');
  assert.equal(fokus, medFokusNavn(vist.at(-1), 'dag-3-plus'), 'fokus bliver på +');
  // Et nyt link til 7, så −: beskeden glemmes igen
  send(medFokusNavn(vist.at(-1), 'dag-3-ipad'), 'click');
  await vent();
  assert.equal(arkBesked(), BESKED);
  send(medFokusNavn(vist.at(-1), 'dag-3-minus'), 'click');
  assert.equal(antal(), 6, '− gemmer 6');
  assert.equal(arkBesked(), '', '− fjerner beskeden');
  // Feltet med det gamle link (udklipsholderen afviser) glemmes også
  falskNavigator(t, { kopi: () => { throw new DOMException('Nej', 'NotAllowedError'); } });
  send(arkMedKoedsovs(), 'click');
  await vent();
  assert.equal(arkBesked(), 'Kopiér linket herunder, og send det til iPad\'en.');
  send(medFokusNavn(vist.at(-1), 'dag-3-plus'), 'click');
  assert.equal(arkBesked(), '');
  assert.equal(find(find(vist.at(-1), (e) => e.attr.id === 'dag-ark-3')[0], (e) => e.tag === 'input').length, 0, 'intet felt med det gamle link');
});

// UI-review runde 2, M1 (22-11): beskeden ruller siden, så et ekstra tryk på «Vis på iPad'en» ramte «Fjern», der tømte
// dagen. «Fjern» gør intet de første 600 ms efter en besked, og virker bagefter som før
test('«Vis på iPad\'en»: et tryk på «Fjern» lige efter beskeden tømmer ikke dagen', async (t) => {
  t.after(() => V.rute('#/'));
  const ret = () => JSON.parse(lageret.get('kog-uge-v1')).dage[3];
  falskNavigator(t);
  send(arkMedKoedsovs(), 'click');
  await vent();
  assert.match(arkBesked(), /^Linket er kopieret/);
  send(medFokusNavn(vist.at(-1), 'dag-3-fjern'), 'click');
  assert.equal(ret()?.ret, 'koedsovs', 'retten står der stadig');
  await new Promise((r) => setTimeout(r, 650));
  send(medFokusNavn(vist.at(-1), 'dag-3-fjern'), 'click');
  assert.equal(ret(), null, 'bagefter fjerner «Fjern» retten som før');
});

// Rettelsesrunde 2, LAV 5 (22-11): beskeden står i samme beholder som knapperne (voksen-dag-bund), så familie.css kan give
// den knappernes bredde. e2e måler bredden i WebKit (E2E_DELE=vis)
test('«Vis på iPad\'en»: beskeden står under knapperne i samme beholder', async (t) => {
  t.after(() => V.rute('#/'));
  falskNavigator(t);
  send(arkMedKoedsovs(), 'click');
  await vent();
  const ark = find(vist.at(-1), (e) => e.attr.id === 'dag-ark-3')[0];
  const bund = medKlasse(ark, 'voksen-dag-bund');
  assert.equal(bund.length, 1, 'én beholder til knapperne og beskeden');
  assert.deepEqual(bund[0].born.filter((e) => e && e.tag).map((e) => e.className), ['voksen-dag-handlinger', 'uge-besked'], 'knapperne, så beskeden');
});

// ---------- De voksnes skærm (kog-enhed-v1, docs/v16-to-skaerme.md, bud 2) ----------
// En voksenenhed, der ikke er givet til børnene: låsen står altid åben, appen starter på voksendelens forside, og «Luk»
// hedder «Børnenes køkken». Givet til børnene giver holdet 10 minutter, og forsidens «Gør skærmen til de voksnes igen» gør
// den til de voksnes (review S-L3). Uden nøglen er alt som før

const ENHED = 'kog-enhed-v1';
const saetEnhed = (e) => lageret.set(ENHED, JSON.stringify({ v: 1, ...e }));
const gemtEnhed = () => JSON.parse(lageret.get(ENHED) ?? 'null');
// Hver test starter som en enhed uden nøglen, med låsen lukket på børnenes forside
function udenEnhed() {
  lageret.clear();
  location.hash = '#/';
  V.rute('#/');
}
function visAdresse(hash) {
  location.hash = hash;
  V.rute(hash);
  return vist.at(-1);
}
// Et hold på 2 s, som fingeren gør det (js/hold.js): requestAnimationFrame kører kun, når testen siger til, og uret er falsk
function holdInde(b) {
  assert.ok(b, 'holdknappen findes ikke');
  const gl = { raf: globalThis.requestAnimationFrame, caf: globalThis.cancelAnimationFrame, perf: Object.getOwnPropertyDescriptor(globalThis, 'performance') };
  let ur = 0;
  let tegn = null;
  Object.defineProperty(globalThis, 'performance', { value: { now: () => ur }, configurable: true });
  globalThis.requestAnimationFrame = (fn) => { tegn = fn; return 1; };
  globalThis.cancelAnimationFrame = () => {};
  b.isConnected = true;
  try {
    for (const fn of b.lyt.pointerdown) fn({ pointerType: 'touch', button: 0 });
    ur += 2500;
    tegn();
  } finally {
    globalThis.requestAnimationFrame = gl.raf;
    globalThis.cancelAnimationFrame = gl.caf;
    Object.defineProperty(globalThis, 'performance', gl.perf);
  }
}
const vagtHold = (skaerm) => find(skaerm.status.handling, (e) => e.tag === 'button' && harKlasse(e, 'voksen-vagt'))[0];

test('startAdresse: de voksnes skærm starter på voksendelens forside, men kun uden dybt link og ikke hos børnene', () => {
  const voksen = { v: 1, voksen: true, hosBoern: false, laast: false };
  for (const h of ['', '#', '#/']) assert.equal(V.startAdresse(h, voksen), '#/voksen', JSON.stringify(h));
  for (const h of ['#/ret/koedsovs', '#/ret/koedsovs/trin/2', '#/voksen/mere', '#/voksen', '#/hent/v1.abc', '#/indkoeb', '#/uge/vaelg',
    '#/uge', '#/vis/koedsovs', '#/gruppe/kylling', '#/soeg', '#//', '#/ ', '#voksen', '#x']) {
    assert.equal(V.startAdresse(h, voksen), null, h + ': et dybt link står, som det er');
  }
  const ikke = [{ ...voksen, hosBoern: true }, { ...voksen, voksen: false }, lager.tomEnhed(), { ...lager.tomEnhed(), laast: true },
    { voksen: 'true', hosBoern: false }, { voksen: 1 }, {}, null, undefined];
  for (const e of ikke) for (const h of ['', '#', '#/']) assert.equal(V.startAdresse(h, e), null, JSON.stringify(e) + ' ' + JSON.stringify(h));
});

test('uden kog-enhed-v1 er alt som før: låst, «Luk» på forsiden, starten er børnenes, og holdet gemmer intet', (t) => {
  t.after(udenEnhed);
  medOpskrifter();
  udenEnhed();
  assert.equal(V.erLaastOp(), false);
  assert.equal(V.startAdresse('', lager.hentEnhed()), null);
  assert.equal(visAdresse('#/voksen').status?.titel, 'Til de voksne');
  V.aabn();
  assert.equal(lageret.has(ENHED), false, 'holdet skriver ikke nøglen');
  const skaerm = visAdresse('#/voksen');
  const luk = medFokusNavn(skaerm, 'luk');
  assert.equal(luk.attr['aria-label'], 'Luk voksendelen');
  assert.equal(tekstAf(medKlasse(medKlasse(skaerm, 'voksen-bund')[0], 'voksen-luk-tekst')[0]), 'Lukker efter 10 minutter uden tryk');
  assert.equal(medFokusNavn(skaerm, 'boernenes-koekken'), undefined);
  send(luk, 'click');
  assert.equal(location.hash, '#/');
  assert.equal(V.erLaastOp(), false);
  assert.equal(lageret.has(ENHED), false, '«Luk» skriver ikke nøglen');
  // En nøgle fra en nyere udgave er som ingen nøgle
  lageret.set(ENHED, JSON.stringify({ v: 3, voksen: true, hosBoern: false }));
  assert.equal(V.erLaastOp(), false, 'v: 3 er låst som uden nøgle');
  assert.equal(V.startAdresse('', lager.hentEnhed()), null);
});

test('de voksnes skærm: låsen står åben uden hold og lukker hverken efter 10 minutter eller på børnenes adresser', (t) => {
  t.after(() => { mock.timers.reset(); udenEnhed(); });
  medOpskrifter();
  udenEnhed();
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_000_000 });
  saetEnhed({ voksen: true, hosBoern: false });
  assert.equal(V.erLaastOp(), true, 'uden hold');
  assert.equal(h1I(visAdresse('#/voksen/mere')), 'Mere', '«Mere» uden vagten');
  const foer = visKald;
  mock.timers.tick(3 * V.LUK_MS);
  tryk();
  assert.equal(V.erLaastOp(), true, 'efter 30 minutter og et tryk');
  assert.equal(visKald, foer, 'skærmen tegnes ikke om til holdet');
  for (const h of ['#/', '#/ret/koedsovs', '#/gruppe/kylling', '#/uge/vaelg', '#/uge/vaelg/rosa', '#/indkoeb', '#/hent/abc']) {
    assert.equal(V.rute(h), false, h);
    assert.equal(V.erLaastOp(), true, h + ': låsen står stadig åben');
  }
  assert.equal(h1I(visAdresse('#/voksen')), 'Ugeplan', 'tilbage til voksendelen uden hold');
  // Også efter et hold: timeren fra holdet lukker ikke de voksnes skærm
  V.aabn();
  const efterHold = visKald;
  mock.timers.tick(V.LUK_MS);
  tryk();
  mock.timers.tick(V.LUK_MS);
  assert.equal(V.erLaastOp(), true);
  assert.equal(visKald, efterHold, 'intet hold efter 10 minutter');
  assert.deepEqual(gemtEnhed(), { v: 1, voksen: true, hosBoern: false }, 'holdet skriver intet, når skærmen ikke er hos børnene');
});

test('de voksnes skærm: søgningen i «Retter» huskes, når en ret åbnes og lukkes (ingen lås at lukke)', (t) => {
  t.after(udenEnhed);
  medOpskrifter();
  udenEnhed();
  saetEnhed({ voksen: true, hosBoern: false });
  skriv(visAdresse('#/voksen/katalog'), 'jul');
  V.rute('#/ret/koedsovs');
  assert.equal(feltI(visAdresse('#/voksen/katalog')).value, 'jul');
});

test('de voksnes skærm: forsiden har «Børnenes køkken» i stedet for «Luk», og den giver skærmen til børnene', (t) => {
  t.after(udenEnhed);
  medOpskrifter();
  udenEnhed();
  saetEnhed({ voksen: true, hosBoern: false });
  const skaerm = visAdresse('#/voksen');
  assert.equal(h1I(skaerm), 'Ugeplan');
  assert.equal(medFokusNavn(skaerm, 'luk'), undefined, 'ingen «Luk»');
  const b = medFokusNavn(skaerm, 'boernenes-koekken');
  assert.equal(tekstAf(b), 'Børnenes køkken');
  assert.equal(b.attr['aria-label'], undefined, 'navnet er den synlige tekst');
  const tekst = medKlasse(medKlasse(skaerm, 'voksen-bund')[0], 'voksen-luk-tekst')[0];
  // Review U-L5 (24-11): hvad man gør, og hvor man kommer hen
  assert.equal(tekstAf(tekst), 'Hold «Ugeplan» i 2 sekunder for at komme tilbage hertil.', 'v18: holdet hedder «Ugeplan: hold»');
  // Review U-L4 (24-11): personerne, ikke huset, som er topbarens «Til forsiden»
  const tegning = find(b, (e) => e.tag === 'path').map((p) => p.attr.d);
  assert.equal(b.born[0].tag, 'svg', 'ikonet står før teksten');
  assert.equal(b.born[0].attr['aria-hidden'], 'true');
  assert.ok(tegning.length > 0 && !tegning.includes('M3.5 11.5 12 4.5l8.5 7'), 'ikke husets streger: ' + tegning);
  assert.equal(b.attr['aria-describedby'], tekst.attr.id);
  assert.doesNotMatch(tekstAf(skaerm), /Lukker efter/);
  send(b, 'click');
  assert.deepEqual(gemtEnhed(), { v: 2, voksen: true, hosBoern: true, sprog: 'da' });
  assert.equal(location.hash, '#/');
  assert.equal(V.erLaastOp(), false, 'låsen er lukket');
  assert.equal(visAdresse('#/voksen').status?.titel, 'Til de voksne', 'hos børnene kræver voksendelen holdet');
  assert.equal(V.startAdresse('', lager.hentEnhed()), null, 'hos børnene starter appen på børnenes forside');
});

test('de voksnes skærm: kan «Børnenes køkken» ikke gemmes, bliver man på forsiden med en besked, og låsen er åben', (t) => {
  const setItem = globalThis.localStorage.setItem;
  t.after(() => { globalThis.localStorage.setItem = setItem; udenEnhed(); });
  medOpskrifter();
  udenEnhed();
  saetEnhed({ voksen: true, hosBoern: false });
  visAdresse('#/voksen');
  globalThis.localStorage.setItem = () => { throw new Error('lageret er fuldt'); };
  send(medFokusNavn(vist.at(-1), 'boernenes-koekken'), 'click');
  assert.equal(location.hash, '#/voksen');
  assert.deepEqual(gemtEnhed(), { v: 1, voksen: true, hosBoern: false });
  const fejl = find(vist.at(-1), (e) => e.attr.role === 'alert');
  assert.equal(fejl.length, 1);
  assert.match(tekstAf(fejl[0]), /^Skærmen kunne ikke gives til børnene: valget kunne ikke gemmes på denne enhed, så voksendelen er stadig åben\. Måske/);
  assert.equal(fokus, medFokusNavn(vist.at(-1), 'boernenes-koekken'), 'fokus bliver på knappen');
  assert.equal(V.erLaastOp(), true);
});

// Review S-L3 (24-11, dommerens valg): før gjorde ethvert hold skærmen til de voksnes for altid, også børnenes eget hold
// på «Ugeplan». Nu giver holdet de 10 minutter som på enhver anden enhed, og den voksne gør skærmen til de voksnes igen
// med en knap på forsiden
test('de voksnes skærm hos børnene: holdet (forsidens «Ugeplan» og vagten) giver 10 minutter og rører ikke hosBoern (review S-L3)', (t) => {
  t.after(() => { mock.timers.reset(); udenEnhed(); });
  medOpskrifter();
  udenEnhed();
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_000_000 });
  // Forsidens «Ugeplan: hold» (og børnenes) kalder aabn
  saetEnhed({ voksen: true, hosBoern: true });
  assert.equal(V.erLaastOp(), false);
  V.aabn();
  assert.deepEqual(gemtEnhed(), { v: 1, voksen: true, hosBoern: true }, 'holdet skriver intet');
  assert.equal(location.hash, '#/voksen');
  const skaerm = visAdresse('#/voksen');
  assert.ok(medFokusNavn(skaerm, 'luk'), '«Luk» som på en anden enhed');
  assert.equal(medFokusNavn(skaerm, 'boernenes-koekken'), undefined, 'ingen «Børnenes køkken»: skærmen er børnenes');
  mock.timers.tick(V.LUK_MS);
  assert.equal(V.erLaastOp(), false, 'lukker efter 10 minutter uden tryk');
  assert.equal(V.startAdresse('', lager.hentEnhed()), null, 'appen starter stadig på børnenes forside');
  // Vagten ved et dybt link
  saetEnhed({ voksen: true, hosBoern: true });
  const vagt = visAdresse('#/voksen/mere');
  assert.equal(vagt.status?.titel, 'Til de voksne');
  holdInde(vagtHold(vagt));
  assert.deepEqual(gemtEnhed(), { v: 1, voksen: true, hosBoern: true });
  assert.equal(V.erLaastOp(), true);
  assert.equal(h1I(vist.at(-1)), 'Mere', 'holdet viser adressens side');
});

test('de voksnes skærm hos børnene: «Gør skærmen til de voksnes igen» på forsiden gør den til de voksnes (review S-L3)', (t) => {
  t.after(() => { mock.timers.reset(); udenEnhed(); });
  medOpskrifter();
  udenEnhed();
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_000_000 });
  // Kun på en voksenenhed hos børnene: ikke uden nøglen og ikke på de voksnes skærm
  V.aabn();
  assert.equal(medFokusNavn(visAdresse('#/voksen'), 'voksne-igen'), undefined, 'uden nøglen');
  saetEnhed({ voksen: true, hosBoern: false });
  assert.equal(medFokusNavn(visAdresse('#/voksen'), 'voksne-igen'), undefined, 'på de voksnes skærm');
  saetEnhed({ voksen: true, hosBoern: true });
  V.aabn();
  const skaerm = visAdresse('#/voksen');
  const b = medFokusNavn(skaerm, 'voksne-igen');
  assert.equal(b?.tag, 'button');
  assert.equal(tekstAf(b), 'Gør skærmen til de voksnes igen');
  const tekst = find(skaerm, (e) => e.attr.id === b.attr['aria-describedby'])[0];
  assert.equal(tekstAf(tekst), 'Givet til børnene: lukker efter 10 minutter uden tryk');
  annonceret.length = 0;
  send(b, 'click');
  assert.deepEqual(gemtEnhed(), { v: 2, voksen: true, hosBoern: false, sprog: 'da' });
  assert.deepEqual(annonceret, ['Skærmen er de voksnes igen. Den åbner her uden hold.']);
  assert.equal(location.hash, '#/voksen');
  assert.equal(fokus, medFokusNavn(vist.at(-1), 'boernenes-koekken'), 'fokus på «Børnenes køkken», der står i knappens sted');
  assert.equal(medFokusNavn(vist.at(-1), 'voksne-igen'), undefined);
  mock.timers.tick(2 * V.LUK_MS);
  assert.equal(V.erLaastOp(), true, 'de voksnes igen: ingen 10 minutter');
  assert.equal(V.startAdresse('', lager.hentEnhed()), '#/voksen');
});

test('de voksnes skærm hos børnene: kan «Gør skærmen til de voksnes igen» ikke gemmes, siger forsiden det, og den lukker efter 10 minutter', (t) => {
  const setItem = globalThis.localStorage.setItem;
  t.after(() => { globalThis.localStorage.setItem = setItem; mock.timers.reset(); udenEnhed(); });
  medOpskrifter();
  udenEnhed();
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_000_000 });
  saetEnhed({ voksen: true, hosBoern: true });
  V.aabn();
  visAdresse('#/voksen');
  globalThis.localStorage.setItem = () => { throw new Error('lageret er fuldt'); };
  annonceret.length = 0;
  send(medFokusNavn(vist.at(-1), 'voksne-igen'), 'click');
  assert.deepEqual(gemtEnhed(), { v: 1, voksen: true, hosBoern: true });
  const fejl = fejlI(vist.at(-1));
  assert.equal(fejl.length, 1);
  assert.match(tekstAf(fejl[0]), /^Skærmen står stadig som børnenes: valget kunne ikke gemmes på denne enhed, så voksendelen lukker efter 10 minutter uden tryk\. Måske/);
  assert.equal(fokus, medFokusNavn(vist.at(-1), 'voksne-igen'), 'fokus bliver på knappen');
  assert.deepEqual(annonceret, [], 'intet «de voksnes igen», når det ikke blev gemt');
  assert.equal(fejlI(visAdresse('#/voksen/mere')).length, 0, 'beskeden hører til forsiden');
  mock.timers.tick(V.LUK_MS);
  assert.equal(V.erLaastOp(), false, 'lukker efter 10 minutter');
  // Lykkes det næste gang, er beskeden væk
  globalThis.localStorage.setItem = setItem;
  V.aabn();
  send(medFokusNavn(visAdresse('#/voksen'), 'voksne-igen'), 'click');
  assert.deepEqual(gemtEnhed(), { v: 2, voksen: true, hosBoern: false, sprog: 'da' });
  assert.equal(fejlI(vist.at(-1)).length, 0);
});

const enhedKontakt = () => medFokusNavn(vist.at(-1), 'enhed');
const enhedStatus = () => tekstAf(find(vist.at(-1), (e) => e.attr.id === 'enhed-status')[0]);

test('«De voksnes skærm»: kontakten under «Denne skærm» slår til og fra, og slået fra lukker låsen om 10 minutter', (t) => {
  t.after(() => { mock.timers.reset(); udenEnhed(); });
  medOpskrifter();
  udenEnhed();
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_000_000 });
  const skaerm = aabnSide('mere');
  const sektion = find(skaerm, (e) => e.tag === 'section' && e.attr['aria-labelledby'] === 'mere-enhed')[0];
  assert.equal(tekstAf(find(sektion, (e) => e.tag === 'h2')[0]), 'Denne skærm');
  assert.deepEqual(find(skaerm, (e) => e.tag === 'h2').map(tekstAf), ['Ugeplanen', 'Familien', 'Denne skærm']);
  const k = enhedKontakt();
  assert.ok(find(sektion, (e) => e === k).length, 'kontakten står under «Denne skærm»');
  assert.equal(k.tag, 'button');
  assert.equal(k.attr.role, 'switch');
  assert.equal(k.attr['aria-checked'], 'false');
  assert.equal(tekstAf(find(skaerm, (e) => e.attr.id === k.attr['aria-labelledby'])[0]), 'De voksnes skærm');
  assert.deepEqual(k.attr['aria-describedby'].split(' '), ['enhed-status', 'enhed-hjaelp']);
  assert.equal(tekstAf(find(skaerm, (e) => e.attr.id === 'enhed-hjaelp')[0]),
    'Kun på en voksens egen telefon. Åbner direkte på ugeplanen uden at holde «Ugeplan». Giv den til børnene med «Børnenes køkken».', 'review U-M3, v18');
  assert.equal(enhedStatus(), 'Slået fra');
  assert.equal(lageret.has(ENHED), false, 'at vise «Mere» gemmer intet');
  annonceret.length = 0;
  send(k, 'click');
  assert.deepEqual(gemtEnhed(), { v: 2, voksen: true, hosBoern: false, sprog: 'da' });
  assert.equal(enhedKontakt().attr['aria-checked'], 'true');
  assert.equal(enhedStatus(), 'Slået til');
  assert.equal(fokus, enhedKontakt(), 'fokus bliver på kontakten');
  assert.deepEqual(annonceret, ['De voksnes skærm er slået til.']);
  mock.timers.tick(2 * V.LUK_MS);
  assert.equal(V.erLaastOp(), true, 'slået til: låsen lukker ikke');
  V.rute(location.hash);
  send(enhedKontakt(), 'click');
  assert.deepEqual(gemtEnhed(), { v: 2, voksen: false, hosBoern: false, sprog: 'da' });
  assert.equal(enhedKontakt().attr['aria-checked'], 'false');
  assert.equal(enhedStatus(), 'Slået fra');
  assert.deepEqual(annonceret, ['De voksnes skærm er slået til.', 'De voksnes skærm er slået fra.']);
  assert.equal(V.erLaastOp(), true, 'slået fra: låsen står åben 10 minutter fra nu');
  mock.timers.tick(V.LUK_MS - 1);
  assert.equal(V.erLaastOp(), true);
  mock.timers.tick(1);
  assert.equal(V.erLaastOp(), false);
  assert.equal(vist.at(-1).status?.titel, 'Til de voksne', '«Mere» bliver til holdet');
});

test('«De voksnes skærm»: tændt nulstiller hosBoern, en fejl i lageret giver en besked uden skift, og en nyere udgave låser kontakten', (t) => {
  const setItem = globalThis.localStorage.setItem;
  t.after(() => { globalThis.localStorage.setItem = setItem; udenEnhed(); });
  medOpskrifter();
  udenEnhed();
  aabnSide('mere');
  saetEnhed({ voksen: false, hosBoern: true, ekstra: 1 });
  V.rute(location.hash);
  send(enhedKontakt(), 'click');
  assert.deepEqual(gemtEnhed(), { v: 2, voksen: true, hosBoern: false, sprog: 'da' });
  globalThis.localStorage.setItem = () => { throw new Error('lageret er fuldt'); };
  annonceret.length = 0;
  send(enhedKontakt(), 'click');
  assert.equal(enhedKontakt().attr['aria-checked'], 'true', 'kontakten står, som den stod');
  const fejl = fejlI(vist.at(-1));
  assert.equal(fejl.length, 1);
  assert.match(tekstAf(fejl[0]), /^Valget kunne ikke gemmes på denne enhed\./);
  assert.deepEqual(annonceret, [], 'intet «slået fra», når det ikke blev gemt');
  globalThis.localStorage.setItem = setItem;
  const nyere = JSON.stringify({ v: 3, voksen: true, hosBoern: false });
  lageret.set(ENHED, nyere);
  V.rute(location.hash);
  assert.equal(enhedKontakt().attr.disabled, '');
  assert.equal(enhedKontakt().attr['aria-checked'], 'false');
  assert.equal(enhedStatus(), 'Lavet med en nyere udgave');
  assert.equal(lageret.get(ENHED), nyere);
});

// v17: givet til børnene ({ voksen: true, hosBoern: true }) sagde kontakten bare «Slået til», selvom skærmen lige nu
// opfører sig som børnenes (holdet, og låsen lukker efter 10 minutter). Den står stadig til (aria-checked), men siger det
test('«De voksnes skærm»: givet til børnene står kontakten til og siger, at skærmen er givet til børnene lige nu (v17)', (t) => {
  t.after(udenEnhed);
  medOpskrifter();
  udenEnhed();
  aabnSide('mere');
  saetEnhed({ voksen: true, hosBoern: true });
  V.rute(location.hash);
  assert.equal(enhedKontakt().attr['aria-checked'], 'true');
  assert.equal(enhedStatus(), 'Slået til\u00a0· givet til børnene lige nu');
  saetEnhed({ voksen: true, hosBoern: false });
  V.rute(location.hash);
  assert.equal(enhedStatus(), 'Slået til', 'de voksnes egen: som før');
  saetEnhed({ voksen: false, hosBoern: true });
  V.rute(location.hash);
  assert.equal(enhedKontakt().attr['aria-checked'], 'false');
  assert.equal(enhedStatus(), 'Slået fra', 'hosBoern uden de voksnes skærm betyder intet');
});

// ---------- Hele ugen begge veje (docs/v16-to-skaerme.md, bud 3) ----------
// #/voksen/brug/<kode> («Brug som ugeplan?»), kortet over indkøbslisten, feltet under «Mere», «Send til iPad'en» og
// versionsnummeret under «Mere». Koden laves med appens egen kod() til ugen, appen planlægger (planMandag)

const { kod, GAMMEL_TEKST } = await import('../js/plankode.js');
const { planMandag, ugeNr, dagDato } = await import('../js/tid.js');
const { UDGAVE } = await import('../js/version.js');
const UGEN = [{ ret: 'koedsovs', n: 4 }, null, { ret: 'bolognese-one-pot', n: 6 }, null, null, null, null];
const brugLinkKode = (dage = UGEN, valg = {}) => kod(planMandag(), dage, valg);
const BRUG_ADRESSE = (kode) => 'https://jimmyfabe.github.io/Kogebog/index.html#/hent/' + kode;
// Låst op på en ny side (beskeden og «Tilbage» fra før er glemt), og fra er skærmen før (vistHash i app.js)
function visBrug(kode, { fra = null, plan = null, familie = null } = {}) {
  V.rute('#/');
  lageret.clear();
  if (plan) lageret.set('kog-uge-v1', JSON.stringify(plan));
  if (familie) lageret.set('kog-familie-v1', JSON.stringify(familie));
  V.aabn();
  S.vistHash = fra;
  return visAdresse('#/voksen/brug/' + kode);
}
const brugDage = (rod) => find(rod, (e) => e.tag === 'li' && harKlasse(e, 'brug-dag'));
const brugNoter = (rod) => medKlasse(rod, 'brug-note').map(tekstAf);
const knapTekster = (rod) => find(rod, (e) => e.tag === 'button').map(tekstAf);
const statusKnapper = (s) => find(s.status.handling, (e) => e.tag === 'button');

test('bud 3: #/voksen/brug/<kode> er voksendelens side «brug» bag låsen, og koden står, som den står', () => {
  const tabel = [['#/voksen/brug/v1.abc', 'brug'], ['#/voksen/brug', 'brug'], ['#/voksen/brug/', 'brug'], ['#voksen/brug/x', 'brug'], ['#/voksen/brugx', 'hub']];
  for (const [hash, side] of tabel) assert.equal(V.voksenSide(hash), side, hash);
  assert.equal(V.brugKode('#/voksen/brug/v1.20261026.koedsovs_4~~~~~~.a3f9'), 'v1.20261026.koedsovs_4~~~~~~.a3f9');
  assert.equal(V.brugKode('#/voksen/brug/'), '');
  assert.equal(V.brugKode('#/voksen/brug'), '');
  assert.equal(V.brugKode('#/hent/v1.x'), '');
  assert.equal(V.laasFor('#/voksen/brug/v1.x'), 'bag');
});

test('bud 3: låst viser #/voksen/brug holdet først, og bagefter ugen fra linket med «Brug ugeplanen» og «Tilbage»', (t) => {
  t.after(() => V.rute('#/'));
  medOpskrifter();
  const kode = brugLinkKode();
  V.rute('#/');
  lageret.clear();
  assert.equal(visAdresse('#/voksen/brug/' + kode).status.titel, 'Til de voksne', 'holdet, ikke skærmen');
  assert.equal(lageret.get('kog-uge-v1'), undefined, 'intet gemt før holdet');
  V.aabn('#/voksen/brug/' + kode);
  assert.equal(location.hash, '#/voksen/brug/' + kode, 'holdet åbner adressen');
  const skaerm = visAdresse(location.hash);
  assert.equal(h1I(skaerm), 'Brug som ugeplan?');
  const uge = planMandag();
  assert.equal(tekstAf(medKlasse(skaerm, 'voksen-undertitel')[0]), 'Uge\u00a0' + ugeNr(uge) + ' · fra mandag d.\u00a0' + dagDato(uge, 0));
  const dage = brugDage(skaerm);
  assert.equal(dage.length, 7);
  assert.deepEqual(dage.map((d) => tekstAf(medKlasse(d, 'voksen-dag-ret-navn')[0]) || tekstAf(medKlasse(d, 'brug-dag-ingen')[0])),
    [KOEDSOVS_NAVN(), 'Ingen ret', S.retter.get('bolognese-one-pot').navn, 'Ingen ret', 'Ingen ret', 'Ingen ret', 'Ingen ret']);
  assert.equal(tekstAf(medKlasse(dage[2], 'voksen-dag-under')[0]), '6\u00a0portioner');
  assert.equal(find(dage[0], (e) => e.tag === 'button').length, 0, 'dagene er kun til at se på');
  assert.deepEqual(brugNoter(skaerm), [], 'en tom plan her: intet at erstatte');
  assert.deepEqual(knapTekster(skaerm), ['Brug ugeplanen', 'Tilbage']);
  assert.ok(harKlasse(medFokusNavn(skaerm, 'brug'), 'primaer'));
  assert.equal(medKlasse(skaerm, 'brug-safari').length, 0, 'ikke i en Safari-fane (navigator.standalone findes ikke her)');
});

// Review U-M1 (24-11): knapperne stod under hele ugen og Safari-boksen, så «Brug ugeplanen» var under kanten på 390×844 og
// 1180×820. Nu står de lige under overskriften, noterne og Safari-boksen, og ugen kommer under knapperne. e2e måler det
const indholdsDele = (skaerm) => medKlasse(skaerm, 'voksen-indhold')[0].born.flat(Infinity).filter((e) => e && e.tag)
  .map((e) => (e.tag === 'header' ? 'hoved' : e.tag === 'ol' ? 'dage' : harKlasse(e, 'brug-note') ? 'note' : harKlasse(e, 'brug-safari') ? 'safari'
    : harKlasse(e, 'voksen-knapper') ? 'knapper' : harKlasse(e, 'uge-besked') ? 'besked' : e.tag));
test('bud 3: knapperne står lige under overskriften, noterne og Safari-boksen, og ugen under knapperne (review U-M1)', async (t) => {
  const setItem = globalThis.localStorage.setItem;
  t.after(() => { globalThis.localStorage.setItem = setItem; V.rute('#/'); });
  medOpskrifter();
  const plan = { v: 1, uge: planMandag(), dage: [null, { ret: 'chorizo-pasta', af: 'pip', n: 4 }, null, null, null, null, null], n: 4, prBarn: 1, rettet: 1 };
  assert.deepEqual(indholdsDele(visBrug(brugLinkKode(), { plan })), ['hoved', 'note', 'knapper', 'dage']);
  // I en Safari-fane står boksen før knapperne, og en fejl ved «Brug» står under knapperne, over ugen
  falskNavigator(t, { kopi: () => undefined });
  globalThis.navigator.standalone = false;
  visBrug(brugLinkKode(), { plan });
  assert.deepEqual(indholdsDele(vist.at(-1)), ['hoved', 'note', 'safari', 'knapper', 'dage']);
  globalThis.localStorage.setItem = () => { throw new Error('lageret er fuldt'); };
  send(find(vist.at(-1), (e) => e.tag === 'button' && /^Brug/.test(tekstAf(e)))[0], 'click');
  assert.deepEqual(indholdsDele(vist.at(-1)), ['hoved', 'note', 'safari', 'knapper', 'besked', 'dage']);
});

test('bud 3: «Brug ugeplanen» gemmer linkets uge med «bo», planens n og prBarn, og forsiden siger «Ugeplanen er hentet»', (t) => {
  t.after(() => V.rute('#/'));
  medOpskrifter();
  const kode = brugLinkKode();
  const skaerm = visBrug(kode, { plan: { v: 1, uge: null, dage: [null, null, null, null, null, null, null], n: 6, prBarn: 2, rettet: 1 } });
  annonceret.length = 0;
  const foer = Date.now();
  send(medFokusNavn(skaerm, 'brug'), 'click');
  const p = gemtUge();
  assert.deepEqual({ ...p, rettet: 0 }, {
    v: 1, uge: planMandag(), n: 6, prBarn: 2, rettet: 0,
    dage: [{ ret: 'koedsovs', af: 'bo', n: 4 }, null, { ret: 'bolognese-one-pot', af: 'bo', n: 6 }, null, null, null, null],
  });
  assert.ok(p.rettet >= foer);
  assert.equal(lageret.get('kog-familie-v1'), undefined, 'grønt-flaget er det samme: familien røres ikke');
  assert.equal(location.hash, '#/voksen');
  assert.deepEqual(annonceret, ['Ugeplanen er hentet.']);
  const forside = visAdresse('#/voksen');
  assert.equal(h1I(forside), 'Ugeplan');
  const besked = medKlasse(forside, 'uge-besked');
  assert.deepEqual(besked.map(tekstAf), ['Ugeplanen er hentet.']);
  assert.equal(besked[0].attr.role, undefined, 'annoncer siger den: ingen role, så den ikke siges to gange');
  assert.equal(medKlasse(visAdresse('#/voksen/mere'), 'uge-besked').length, 0, 'beskeden hører til forsiden');
  assert.equal(medKlasse(visAdresse('#/voksen'), 'uge-besked').length, 0, 'og vises kun én gang');
});

test('bud 3: en anden plan her erstattes, «af» bliver ved samme ret samme dag, og grønt-flaget skifter med linket', (t) => {
  t.after(() => V.rute('#/'));
  medOpskrifter();
  const kode = brugLinkKode(UGEN, { mereGroent: true });
  const plan = { v: 1, uge: planMandag(), dage: [{ ret: 'koedsovs', af: 'rosa', n: 2 }, { ret: 'chorizo-pasta', af: 'pip', n: 4 }, null, null, null, null, null], n: 4, prBarn: 1, rettet: 1 };
  const skaerm = visBrug(kode, { plan });
  assert.deepEqual(brugNoter(skaerm), ['«Mere grønt i maden» bliver slået til, som i linket.', 'Det erstatter ugeplanen, der er her nu.']);
  annonceret.length = 0;
  send(medFokusNavn(skaerm, 'brug'), 'click');
  assert.deepEqual(gemtUge().dage, [{ ret: 'koedsovs', af: 'rosa', n: 4 }, null, { ret: 'bolognese-one-pot', af: 'bo', n: 6 }, null, null, null, null]);
  assert.equal(gemtFamilie().mereGroent, true);
  assert.deepEqual(annonceret, ['Ugeplanen er hentet. «Mere grønt i maden» er slået til.']);
  assert.deepEqual(medKlasse(visAdresse('#/voksen'), 'uge-besked').map(tekstAf), ['Ugeplanen er hentet. «Mere grønt i maden» er slået til.']);
  // Og fra igen med et v1-link
  const fra = visBrug(brugLinkKode(UGEN), { plan: gemtUge(), familie: gemtFamilie() });
  assert.deepEqual(brugNoter(fra), ['«Mere grønt i maden» bliver slået fra, som i linket.']);
  send(medFokusNavn(fra, 'brug'), 'click');
  assert.equal(gemtFamilie().mereGroent, false);
});

test('bud 3: samme plan (uge, retter, n og grønt-flag) giver «Ugeplanen er allerede den samme» og kun «Tilbage»', (t) => {
  t.after(() => V.rute('#/'));
  medOpskrifter();
  const plan = { v: 1, uge: planMandag(), dage: [{ ret: 'koedsovs', af: 'rosa', n: 4 }, null, { ret: 'bolognese-one-pot', af: 'pip', n: 6 }, null, null, null, null], n: 4, prBarn: 1, rettet: 1 };
  const skaerm = visBrug(brugLinkKode(), { plan });
  assert.equal(h1I(skaerm), 'Ugeplanen er allerede den samme');
  assert.deepEqual(knapTekster(skaerm), ['Tilbage']);
  assert.deepEqual(brugNoter(skaerm), []);
  assert.equal(brugDage(skaerm).length, 7, 'ugen står stadig');
  // Et andet antal portioner én dag er ikke den samme
  const n = visBrug(brugLinkKode(), { plan: { ...plan, dage: [{ ret: 'koedsovs', af: 'rosa', n: 5 }, ...plan.dage.slice(1)] } });
  assert.equal(h1I(n), 'Brug som ugeplan?');
  assert.deepEqual(brugNoter(n), ['Det erstatter ugeplanen, der er her nu.']);
});

// Review CR-L3 (24-11): er familien (kog-familie-v1) gemt med en nyere udgave, kan «Mere grønt i maden» hverken læses
// eller gemmes her. Skærmen lovede «bliver slået til», beskeden efter «Brug» sagde, at lageret fejlede, og planen var
// aldrig «den samme», når linket havde «Mere grønt»
test('bud 3: en familie fra en nyere udgave: «Mere grønt i maden» kan ikke slås til her, og planen kan stadig være den samme (review CR-L3)', (t) => {
  t.after(() => V.rute('#/'));
  medOpskrifter();
  const familie = { v: 99, mereGroent: false };
  const kode = brugLinkKode(UGEN, { mereGroent: true });
  const skaerm = visBrug(kode, { familie });
  assert.equal(h1I(skaerm), 'Brug som ugeplan?');
  assert.deepEqual(brugNoter(skaerm), ['«Mere grønt i maden» kan ikke slås til her, som i linket: indstillingen er lavet med en nyere udgave af Tumbi Køkken. Genindlæs siden, så hentes den nye udgave.']);
  annonceret.length = 0;
  send(medFokusNavn(skaerm, 'brug'), 'click');
  assert.deepEqual(gemtUge().dage.map((d) => d && d.ret), ['koedsovs', null, 'bolognese-one-pot', null, null, null, null], 'ugeplanen er gemt');
  assert.equal(lageret.get('kog-familie-v1'), JSON.stringify(familie), 'familien er ikke rørt');
  const hentet = 'Ugeplanen er hentet. «Mere grønt i maden» er ikke slået til: indstillingen er lavet med en nyere udgave af Tumbi Køkken.';
  assert.deepEqual(annonceret, [hentet]);
  const besked = medKlasse(visAdresse('#/voksen'), 'uge-besked');
  assert.deepEqual(besked.map(tekstAf), [hentet]);
  assert.ok(!harKlasse(besked[0], 'fejl'), 'ikke en fejl: ugeplanen er hentet');
  // Det samme link igen er den samme plan, selvom grønt-flaget her ikke kan læses
  const igen = visBrug(kode, { plan: gemtUge(), familie });
  assert.equal(h1I(igen), 'Ugeplanen er allerede den samme');
  assert.deepEqual(knapTekster(igen), ['Tilbage']);
  // Et link uden «Mere grønt» passer til det, appen viser her (grundretterne): ingen note
  assert.deepEqual(brugNoter(visBrug(brugLinkKode(), { familie })), []);
});

test('bud 3: ukendte retter er tomme dage med ukendtTekst, og et link helt uden kendte retter kan ikke bruges', (t) => {
  t.after(() => V.rute('#/'));
  medOpskrifter();
  const skaerm = visBrug(brugLinkKode([{ ret: 'koedsovs', n: 4 }, { ret: 'findes-ikke', n: 4 }, null, null, null, null, null]));
  assert.deepEqual(brugNoter(skaerm), ['1 ret kunne ikke findes, så den dag er tom.']);
  assert.equal(tekstAf(medKlasse(brugDage(skaerm)[1], 'brug-dag-ingen')[0]), 'Ingen ret');
  send(medFokusNavn(skaerm, 'brug'), 'click');
  assert.deepEqual(gemtUge().dage, [{ ret: 'koedsovs', af: 'bo', n: 4 }, null, null, null, null, null, null]);
  const tom = visBrug(brugLinkKode([{ ret: 'findes-ikke', n: 4 }, { ret: 'heller-ikke', n: 2 }, null, null, null, null, null]));
  assert.equal(tom.status.titel, 'Der er ingen retter i linket');
  assert.equal(tom.status.tekst, '2 retter kunne ikke findes. Vælg retter i ugeplanen, og send linket igen.');
  assert.deepEqual(statusKnapper(tom).map(tekstAf), ['Tilbage']);
});

test('bud 3: et link, der ikke kan læses, er for gammelt eller fra en nyere udgave, og en plan fra en nyere udgave', (t) => {
  t.after(() => V.rute('#/'));
  medOpskrifter();
  const ugyldig = visBrug('v1.20261026.koedsovs_4~~~~~~.0000');
  assert.equal(ugyldig.status.titel, 'Linket kan ikke læses');
  assert.deepEqual(statusKnapper(ugyldig).map(tekstAf), ['Tilbage']);
  // 12 uger før ugen, appen planlægger: et rigtigt link til en gammel plan
  const [aa, md, dd] = planMandag().split('-').map(Number);
  const gammelUge = new Date(Date.UTC(aa, md - 1, dd) - 12 * 7 * 86400000).toISOString().slice(0, 10);
  const gammel = visBrug(kod(gammelUge, UGEN));
  assert.equal(gammel.status.titel, 'Linket er for gammelt');
  assert.equal(gammel.status.tekst, GAMMEL_TEKST, 'review CR-L5: samme tekst som #/hent');
  assert.equal(GAMMEL_TEKST, 'Linket er til en uge, der ligger mere end 8 uger tilbage. Lav en ny ugeplan, og send linket igen.');
  const nyere = visBrug('v3.20261026.x.0000');
  assert.equal(nyere.status.titel, 'Lavet med en nyere udgave. Opdatér appen');
  assert.deepEqual(statusKnapper(nyere).map(tekstAf), ['Prøv igen', 'Tilbage']);
  const laast = visBrug(brugLinkKode(), { plan: { v: 99, dage: [] } });
  assert.equal(laast.status.titel, 'Ugeplanen er lavet med en nyere udgave');
  assert.deepEqual(statusKnapper(laast).map(tekstAf), ['Tilbage']);
  assert.equal(lageret.get('kog-uge-v1'), JSON.stringify({ v: 99, dage: [] }), 'planen er ikke rørt');
  // Intet fra adressen kommer på skærmen
  const fjendtlig = visBrug('v1.<img src=x onerror=alert(1)>');
  assert.equal(fjendtlig.status.titel, 'Linket kan ikke læses');
  assert.doesNotMatch(JSON.stringify(fjendtlig.status.tekst), /img|onerror/);
});

test('bud 3: «Tilbage» går til indkøbslisten eller «Mere», når man kom derfra, og ellers til forsiden', (t) => {
  t.after(() => V.rute('#/'));
  medOpskrifter();
  const kode = brugLinkKode();
  for (const [fra, til, navn] of [['#/indkoeb', '#/indkoeb', 'Tilbage til indkøbslisten'], ['#/voksen/mere', '#/voksen/mere', 'Tilbage til Mere'],
    ['#/voksen/katalog', '#/voksen', 'Tilbage til voksendelen'], [null, '#/voksen', 'Tilbage til voksendelen']]) {
    const skaerm = visBrug(kode, { fra });
    assert.equal(medFokusNavn(skaerm, 'brug-tilbage').attr['aria-label'], navn, String(fra));
    // Tegnes skærmen igen (fx efter holdet), husker den stadig, hvor man kom fra
    S.vistHash = location.hash;
    V.rute(location.hash);
    send(medFokusNavn(vist.at(-1), 'brug-tilbage'), 'click');
    assert.equal(location.hash, til, String(fra));
  }
});

test('bud 3: kan ugeplanen ikke gemmes, står fejlen under knapperne, og intet andet ændres', (t) => {
  const setItem = globalThis.localStorage.setItem;
  t.after(() => { globalThis.localStorage.setItem = setItem; V.rute('#/'); });
  medOpskrifter();
  const kode = brugLinkKode(UGEN, { mereGroent: true });
  visBrug(kode);
  globalThis.localStorage.setItem = () => { throw new Error('lageret er fuldt'); };
  annonceret.length = 0;
  send(medFokusNavn(vist.at(-1), 'brug'), 'click');
  assert.equal(location.hash, '#/voksen/brug/' + kode, 'bliver på skærmen');
  assert.deepEqual(fejlI(vist.at(-1)).map(tekstAf), ['Ugeplanen kunne ikke gemmes på denne enhed. Måske er privat browsing slået til, eller lageret er fuldt.']);
  assert.equal(fokus, medFokusNavn(vist.at(-1), 'brug'), 'fokus bliver på knappen');
  assert.deepEqual(annonceret, []);
  assert.equal(lageret.get('kog-uge-v1'), undefined);
  assert.equal(lageret.get('kog-familie-v1'), undefined);
});

test('bud 3: i en Safari-fane på iOS siger skærmen, at ugeplanen kun gemmes dér, og «Kopiér linket» kopierer #/hent-linket', async (t) => {
  t.after(() => V.rute('#/'));
  medOpskrifter();
  const set = falskNavigator(t, { kopi: () => undefined });
  globalThis.navigator.standalone = false;
  const kode = brugLinkKode();
  const skaerm = visBrug(kode);
  const boks = medKlasse(skaerm, 'brug-safari')[0];
  assert.ok(boks, 'Safari-boksen');
  assert.equal(tekstAf(find(boks, (e) => e.tag === 'p')[0]), 'Bruger I Tumbi fra hjemmeskærmen? Så gemmes ugeplanen kun her i Safari. Kopiér linket, åbn Tumbi, og sæt det ind under Mere.');
  // Review U-M2 (24-11): i Safari er det rigtige næsten altid at kopiere linket til hjemmeskærmen, så «Kopiér linket» er
  // den primære knap, og «Brug» siger, at ugeplanen kun kommer her i Safari
  assert.deepEqual(knapTekster(skaerm), ['Kopiér linket', 'Brug her i Safari', 'Tilbage']);
  assert.ok(harKlasse(medFokusNavn(skaerm, 'kopier'), 'primaer'), '«Kopiér linket» er primær i Safari');
  assert.ok(!harKlasse(medFokusNavn(skaerm, 'brug'), 'primaer') && harKlasse(medFokusNavn(skaerm, 'brug'), 'lille'), '«Brug her i Safari» er en lille knap');
  send(medFokusNavn(skaerm, 'kopier'), 'click');
  await vent();
  assert.deepEqual(set.kopieret, [BRUG_ADRESSE(kode)]);
  assert.deepEqual(medKlasse(medKlasse(vist.at(-1), 'brug-safari')[0], 'uge-besked').map(tekstAf), ['Linket er kopieret. Åbn Tumbi fra hjemmeskærmen, og sæt det ind under Mere.']);
  assert.equal(fokus, medFokusNavn(vist.at(-1), 'kopier'));
  // Udklipsholderen kan ikke bruges: linket står i et felt
  globalThis.navigator.clipboard.writeText = async () => { throw new Error('NotAllowedError'); };
  send(medFokusNavn(vist.at(-1), 'kopier'), 'click');
  await vent();
  const felt = find(medKlasse(vist.at(-1), 'brug-safari')[0], (e) => e.tag === 'input')[0];
  assert.equal(felt.value, BRUG_ADRESSE(kode));
  assert.equal(felt.attr['aria-label'], 'Linket til ugeplanen');
  // På hjemmeskærmen (standalone): ingen boks, og «Brug ugeplanen» er primær igen
  globalThis.navigator.standalone = true;
  const hjem = visBrug(kode);
  assert.equal(medKlasse(hjem, 'brug-safari').length, 0);
  assert.deepEqual(knapTekster(hjem), ['Brug ugeplanen', 'Tilbage']);
  assert.ok(harKlasse(medFokusNavn(hjem, 'brug'), 'primaer'));
});

test('bud 3: indkøbslisten fra et link til en anden ugeplan har kortet «Brug som ugeplan», som går til #/voksen/brug', (t) => {
  t.after(() => V.rute('#/'));
  medOpskrifter();
  const kode = brugLinkKode();
  V.rute('#/');
  lageret.clear();
  location.hash = '#/hent/' + kode;
  assert.equal(V.rute(location.hash), false, 'listen tegnes af ugeplanen');
  const liste = U.skaerm(U.rute(location.hash));
  assert.equal(location.hash, '#/indkoeb', 'listen er gemt');
  const kort = medKlasse(liste, 'brug-kort');
  assert.equal(kort.length, 1);
  assert.equal(tekstAf(find(kort[0], (e) => e.tag === 'p')[0]), 'Linket har en anden ugeplan end ugeplanen på denne skærm.', 'review U-L8');
  const knap = find(kort[0], (e) => e.tag === 'button')[0];
  assert.equal(tekstAf(knap), 'Brug som ugeplan');
  send(knap, 'click');
  assert.equal(location.hash, '#/voksen/brug/' + kode);
  // Låsen er lukket: holdet først (det åbner adressen), så skærmen
  assert.equal(visAdresse(location.hash).status.titel, 'Til de voksne');
  // Samme plan på enheden: intet kort
  lageret.set('kog-uge-v1', JSON.stringify({ v: 1, uge: planMandag(), dage: [{ ret: 'koedsovs', af: 'bo', n: 4 }, null, { ret: 'bolognese-one-pot', af: 'bo', n: 6 }, null, null, null, null], n: 4, rettet: 1 }));
  V.rute('#/indkoeb');
  assert.equal(medKlasse(U.skaerm(U.rute('#/indkoeb')), 'brug-kort').length, 0);
  // En plan fra en nyere udgave kan ikke skrives her: intet kort
  lageret.set('kog-uge-v1', JSON.stringify({ v: 99, dage: [] }));
  assert.equal(medKlasse(U.skaerm(U.rute('#/indkoeb')), 'brug-kort').length, 0);
});

test('bud 3: «Mere» → «Hent en ugeplan fra et link»: et felt og «Hent», der går til #/voksen/brug, og fejlene står i feltet', (t) => {
  t.after(() => V.rute('#/'));
  medOpskrifter();
  const kode = brugLinkKode();
  const skaerm = aabnSide('mere');
  const felt = find(skaerm, (e) => e.attr.id === 'plan-link-felt')[0];
  assert.ok(felt, 'feltet');
  const form = find(skaerm, (e) => e.tag === 'form' && find(e, (x) => x === felt).length > 0)[0];
  const label = find(form, (e) => e.tag === 'label')[0];
  assert.equal(tekstAf(label), 'Hent en ugeplan fra et link');
  assert.equal(label.attr.for, 'plan-link-felt');
  assert.equal(felt.attr['aria-describedby'], 'plan-link-hjaelp plan-link-fejl');
  assert.equal(tekstAf(find(form, (e) => e.attr.type === 'submit')[0]), 'Hent');
  // Review U-L6 og U-L7 (24-11): sin egen hjælpetekst (ikke «linket i beskeden»), og «Hent» er ikke den gule knap
  assert.equal(tekstAf(find(form, (e) => e.attr.id === 'plan-link-hjaelp')[0]), 'Sæt linket ind, som du kopierede i Safari eller fra en besked.');
  assert.ok(!harKlasse(find(form, (e) => e.attr.type === 'submit')[0], 'primaer'), '«Hent» er ikke primær');
  assert.deepEqual(find(skaerm, (e) => e.tag === 'h2').map(tekstAf), ['Ugeplanen', 'Familien', 'Denne skærm'], 'feltet står under «Ugeplanen»');
  const fejl = () => tekstAf(find(form, (e) => e.attr.id === 'plan-link-fejl')[0]);
  for (const [tekst, forventet] of [
    ['  ', 'Feltet er tomt. Sæt hele linket fra beskeden ind.'],
    ['Hej far', 'Linket kan ikke læses. Tjek, at hele linket kom med.'],
    ['v3.20261026.x.0000', 'Lavet med en nyere udgave. Opdatér appen.'],
  ]) {
    felt.value = tekst;
    send(form, 'submit');
    assert.equal(fejl(), forventet, JSON.stringify(tekst));
    assert.equal(felt.attr['aria-invalid'], 'true');
    assert.equal(location.hash, '#/voksen/mere');
  }
  felt.value = 'Her er ugen: ' + BRUG_ADRESSE(kode).replaceAll('~', '%7E') + ' Hilsen mor';
  send(form, 'submit');
  assert.equal(location.hash, '#/voksen/brug/' + kode);
  // En plan fra en nyere udgave kan ikke skrives her: intet felt
  lageret.set('kog-uge-v1', JSON.stringify({ v: 99, dage: [] }));
  assert.equal(find(visAdresse('#/voksen/mere'), (e) => e.attr.id === 'plan-link-felt').length, 0);
});

test('bud 3: versionsnummeret står nederst under «Mere», og «Hent ny udgave» ved siden af (v20.1)', (t) => {
  t.after(() => V.rute('#/'));
  medOpskrifter();
  const skaerm = aabnSide('mere');
  const linje = medKlasse(skaerm, 'voksen-version');
  assert.equal(linje.length, 1);
  assert.equal(tekstAf(linje[0]), 'Version ' + UDGAVE);
  const indhold = medKlasse(skaerm, 'voksen-indhold')[0];
  const boks = indhold.born.filter((e) => e && e.tag).at(-1);
  assert.equal(boks.className, 'voksen-udgave', 'sidst på siden');
  assert.equal(boks.born[0], linje[0]);
  assert.equal(boks.born[1].tag, 'button');
  assert.equal(tekstAf(boks.born[1]), 'Hent ny udgave');
  assert.equal(tekstAf(medKlasse(boks, 'udgave-status')[0]), '', 'intet svar, før nogen trykker');
});

test('bud 3: «Send til iPad\'en» på de voksnes skærm deler samme #/hent-link med en ugeplan-titel; andre enheder som før', async (t) => {
  // Nøglen væk først: på de voksnes skærm lukker V.rute('#/') ikke låsen, og dens timer holdt testen i gang
  t.after(() => { lageret.delete(ENHED); V.rute('#/'); });
  medOpskrifter();
  const set = falskNavigator(t, { del: () => undefined });
  aabnSide('mere');
  lageret.set('kog-uge-v1', planMed([{ ret: 'koedsovs', n: 4, af: 'bo' }, null, null, null, null, null, null]));
  saetEnhed({ voksen: true });
  const knap = medFokusNavn(visAdresse('#/voksen/mere'), 'send');
  assert.equal(tekstAf(knap), 'Send til iPad\'en');
  send(knap, 'click');
  await vent();
  const forventetKode = kod(planMandag(), [{ ret: 'koedsovs', n: 4 }, null, null, null, null, null, null]);
  assert.deepEqual(set.delt, [{ title: 'Ugeplan uge ' + ugeNr(planMandag()), url: BRUG_ADRESSE(forventetKode) }]);
  assert.deepEqual(medKlasse(vist.at(-1), 'uge-besked').map(tekstAf), ['Åbn linket på iPad\'en, og tryk på «Brug som ugeplan».']);
  // Uden delearket og udklipsholderen: feltet hedder «Linket til iPad'en»
  globalThis.navigator.share = undefined;
  globalThis.navigator.clipboard.writeText = async () => { throw new Error('NotAllowedError'); };
  send(medFokusNavn(vist.at(-1), 'send'), 'click');
  await vent();
  const besked = medKlasse(vist.at(-1), 'uge-besked')[0];
  assert.equal(tekstAf(find(besked, (e) => e.tag === 'p')[0]), 'Kopiér linket herunder, og send det til\u00a0iPad\'en.');
  assert.equal(find(besked, (e) => e.tag === 'input')[0].attr['aria-label'], 'Linket til iPad\'en');
  // Givet til børnene (med låsen åben fra et hold før), eller ingen voksenenhed: «Send til telefon» som før
  for (const enhed of [{ voksen: true, hosBoern: true }, null]) {
    lageret.delete(ENHED);
    V.aabn();
    if (enhed) saetEnhed(enhed);
    assert.equal(tekstAf(medFokusNavn(visAdresse('#/voksen/mere'), 'send')), 'Send til telefon', JSON.stringify(enhed));
  }
});
