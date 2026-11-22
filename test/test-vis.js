// test-vis.js — «Vis på iPad'en» (js/vis.js): adressen #/vis/<id>[/groen][/<n>], der kommer udefra og skal afvises, når
// den ikke passer præcis, rækkefølgen for portionerne (linket, så dagen, så husstanden) og adressen, telefonen bygger.
// Ingen browser og intet lager: modellerne er de rigtige opskrifter fra disken. Skærmene prøves i test-forside.js (retten
// fra linket), test-voksen-del.js (knappen under dagen) og i WebKit (E2E_DELE=vis).
// Kør:  node test/test-vis.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { visRute, laesVisLink, linkPortioner, portionerTil, visAdresse, harTalportioner, udgaveDel, linkUdgave, printUdgave, printDel } from '../js/vis.js';
import { lavModel } from '../js/model.js';
import { MAKS_PORTIONER } from '../js/lager.js';

const ROD = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const INDEX = JSON.parse(fs.readFileSync(path.join(ROD, 'opskrifter', 'index.json'), 'utf8'));
const IDS = INDEX.grupper.flatMap((g) => g.retter);
const RETTER = new Map(IDS.map((id) => [id, lavModel(JSON.parse(fs.readFileSync(path.join(ROD, 'opskrifter', id + '.json'), 'utf8')))]));
const UGYLDIG = { ok: false, fejl: 'ugyldig' };

// Retter at prøve på: kødsovsen har mere grønt og talportioner, pandekagerne ingen af delene, og en ret til ugeplanen
// uden mere grønt
const GROEN = 'koedsovs';
const UDEN_TAL = [...RETTER.values()].find((m) => !harTalportioner(m)).id;
const UDEN_GROEN = [...RETTER.values()].find((m) => harTalportioner(m) && !m.groen).id;
const laes = (rest, retter = RETTER) => laesVisLink(rest, IDS, retter);

test('testens retter er dem, testen tror', () => {
  assert.ok(RETTER.get(GROEN).groen && harTalportioner(RETTER.get(GROEN)), GROEN + ' har mere grønt og talportioner');
  assert.ok(harTalportioner(RETTER.get(GROEN).groen), 'også udgaven med mere grønt har talportioner');
  assert.ok(!harTalportioner(RETTER.get(UDEN_TAL)) && !RETTER.get(UDEN_TAL).groen, UDEN_TAL + ' har hverken talportioner eller mere grønt');
  assert.ok(UDEN_GROEN && !RETTER.get(UDEN_GROEN).groen, UDEN_GROEN + ' har talportioner, men ikke mere grønt');
  assert.equal(MAKS_PORTIONER, 12);
});

test('visRute: kun #/vis og #/vis/… er linket fra telefonen, og resten står, som den kom', () => {
  const tabel = [
    ['#/vis/koedsovs/6', 'koedsovs/6'], ['#vis/koedsovs/6', 'koedsovs/6'], ['#/vis', ''], ['#/vis/', ''],
    ['#/vis/koedsovs/groen/6', 'koedsovs/groen/6'], ['#/vis/%41', '%41'], ['#/vis//x', '/x'],
    ['#/visx', null], ['#/visning/koedsovs', null], ['#/ret/koedsovs', null], ['#/', null], ['', null], [undefined, null], ['#/uge/vis', null],
  ];
  for (const [hash, rest] of tabel) assert.deepEqual(visRute(hash), rest === null ? null : { side: 'vis', rest }, String(hash));
});

test('gyldige links: id, «groen» og n kommer igennem som tal og sandhedsværdi', () => {
  const tabel = [
    [GROEN + '/6', { id: GROEN, groen: false, n: 6 }],
    [GROEN + '/groen/6', { id: GROEN, groen: true, n: 6 }],
    [GROEN + '/1', { id: GROEN, groen: false, n: 1 }],
    [GROEN + '/12', { id: GROEN, groen: false, n: 12 }],
    [GROEN + '/groen/12', { id: GROEN, groen: true, n: 12 }],
    [GROEN, { id: GROEN, groen: false, n: null }],
    [GROEN + '/groen', { id: GROEN, groen: true, n: null }],
    [UDEN_GROEN + '/3', { id: UDEN_GROEN, groen: false, n: 3 }],
    [UDEN_TAL, { id: UDEN_TAL, groen: false, n: null }],
  ];
  for (const [rest, svar] of tabel) assert.deepEqual(laes(rest), { ok: true, ...svar }, rest);
});

// Valget: n på en ret uden talportioner ignoreres (retten kan alligevel ikke regnes om, og en opskrift, der har fået
// eller mistet sine portioner mellem telefonens og iPad'ens udgave, åbner stadig). Men n skal stadig være et gyldigt tal
test('n på en ret uden talportioner ignoreres, men skal stadig være et helt tal fra 1 til 12', () => {
  for (const n of ['1', '4', '12']) assert.deepEqual(laes(UDEN_TAL + '/' + n), { ok: true, id: UDEN_TAL, groen: false, n: null }, n);
  for (const n of ['0', '13', '04', 'x', '']) assert.deepEqual(laes(UDEN_TAL + '/' + n), UGYLDIG, n);
});

test('afvist: tomt, ukendt id, %-kodning, ekstra segmenter, mellemrum, store bogstaver og forkerte tal', () => {
  const afvist = [
    '', '/', 'groen', 'groen/6', '6', '/' + GROEN, GROEN + '/', GROEN + '//6', '/' + GROEN + '/6',
    // n: 1-12, kun cifre, ingen nuller foran, intet fortegn, ingen decimaler eller eksponent, kun ASCII-cifre
    GROEN + '/0', GROEN + '/13', GROEN + '/99', GROEN + '/06', GROEN + '/012', GROEN + '/+6', GROEN + '/-6', GROEN + '/6.0',
    GROEN + '/6,0', GROEN + '/6e0', GROEN + '/0x6', GROEN + '/٦', GROEN + '/６', GROEN + '/' + '9'.repeat(400), GROEN + '/Infinity',
    GROEN + '/NaN', GROEN + '/x',
    // Rækkefølgen og ekstra segmenter
    GROEN + '/6/groen', GROEN + '/groen/6/', GROEN + '/groen/groen', GROEN + '/groen/6/7', GROEN + '/6/7', GROEN + '/groen//6',
    GROEN + '/groenx/6', GROEN + '/gron/6', GROEN + '/ret/6', GROEN + '/trin/1',
    // Store bogstaver, mellemrum og %-kodning afkodes ikke
    'Koedsovs/6', 'KOEDSOVS', GROEN + '/GROEN/6', GROEN + '/Groen', ' ' + GROEN + '/6', GROEN + ' /6', GROEN + '/ 6', GROEN + '/6 ',
    GROEN + '%20/6', GROEN + '/%36', 'koed%73ovs/6', GROEN + '%2F6', GROEN + '/groen%2F6', '%6Boedsovs', GROEN + '\t/6', GROEN + '\n',
    GROEN + '?n=6', GROEN + '/6?x', GROEN + '#6', GROEN + '/6#',
    // Arvede egenskaber og andre ting, der ikke er et id fra index.json
    'constructor', '__proto__', 'toString', 'hasOwnProperty', 'valueOf', 'constructor/6', '__proto__/groen/6', 'prototype',
    '<img src=x onerror=alert(1)>', 'koedsovs­', 'kødsovs', 'x'.repeat(5000), 'favoritter', 'soeg', 'voksen',
    // «groen» kun på en ret med mere grønt
    UDEN_GROEN + '/groen/4', UDEN_GROEN + '/groen', UDEN_TAL + '/groen',
  ];
  for (const rest of afvist) assert.deepEqual(laes(rest), UGYLDIG, JSON.stringify(rest.slice(0, 60)));
});

test('afvist: forkerte typer ind (ingen undtagelse)', () => {
  for (const rest of [null, undefined, 6, {}, ['koedsovs'], new String('koedsovs/6')]) assert.deepEqual(laesVisLink(rest, IDS, RETTER), UGYLDIG, String(rest));
  assert.deepEqual(laesVisLink(GROEN + '/6', null, RETTER), UGYLDIG, 'ids mangler');
  assert.deepEqual(laesVisLink(GROEN + '/6', 'koedsovs', RETTER), UGYLDIG, 'ids er en tekst');
  assert.deepEqual(laesVisLink(GROEN + '/6', IDS, null), UGYLDIG, 'retter mangler');
  assert.deepEqual(laesVisLink(GROEN + '/6', IDS, {}), UGYLDIG, 'retter uden get');
  assert.deepEqual(laesVisLink(GROEN + '/6', IDS, new Map([[GROEN, null]])), UGYLDIG, 'en model, der er null');
  assert.deepEqual(laesVisLink(GROEN + '/6', IDS, new Map([[GROEN, 'koedsovs']])), UGYLDIG, 'en model, der er en tekst');
});

test('svaret har kun kendte felter, og id er det kendte id fra listen', () => {
  const r = laes(GROEN + '/groen/6');
  assert.deepEqual(Object.keys(r).sort(), ['groen', 'id', 'n', 'ok']);
  assert.equal(typeof r.n, 'number');
  assert.equal(r.groen, true);
  assert.ok(IDS.includes(r.id));
});

test('retten er ikke hentet endnu: «henter», og kunne den ikke hentes: «hentning» med det kendte id', () => {
  const uden = new Map([...RETTER].filter(([id]) => id !== GROEN));
  assert.deepEqual(laes(GROEN + '/6', uden), { ok: false, fejl: 'henter' });
  assert.deepEqual(laes(GROEN + '/13', uden), UGYLDIG, 'et forkert n afvises, før retten skal bruges');
  assert.deepEqual(laes('ukendt/6', uden), UGYLDIG);
  const fejl = new Map(RETTER).set(GROEN, new Error('net'));
  assert.deepEqual(laes(GROEN + '/groen/6', fejl), { ok: false, fejl: 'hentning', id: GROEN });
  assert.deepEqual(laes(GROEN + '/06', fejl), UGYLDIG);
});

// ---------- Portionerne: linket, så dagen, så husstanden ----------

const grund = RETTER.get(GROEN);
const groen = grund.groen;

test('linkPortioner: kun samme ret og samme udgave, og kun et gyldigt n', () => {
  assert.equal(linkPortioner({ id: GROEN, groen: true, n: 6 }, groen), 6);
  assert.equal(linkPortioner({ id: GROEN, groen: false, n: 6 }, grund), 6);
  assert.equal(linkPortioner({ id: GROEN, groen: true, n: 6 }, grund), null, 'linket er til udgaven med mere grønt');
  assert.equal(linkPortioner({ id: GROEN, groen: false, n: 6 }, groen), null, 'linket er til grundretten');
  assert.equal(linkPortioner({ id: UDEN_GROEN, groen: false, n: 6 }, grund), null, 'en anden ret');
  assert.equal(linkPortioner({ id: GROEN, groen: false, n: null }, grund), null, 'linket havde intet n');
  for (const n of [0, 13, 2.5, '6', NaN]) assert.equal(linkPortioner({ id: GROEN, groen: false, n }, grund), null, String(n));
  assert.equal(linkPortioner(null, grund), null);
  assert.equal(linkPortioner({ id: GROEN, groen: false, n: 6 }, null), null);
});

test('portionerTil: linkets n før dagens før husstandens, og husstanden regnes kun, når den skal bruges', () => {
  let husKald = 0;
  const husstand = () => { husKald++; return 3; };
  const dag = { ret: GROEN, n: 8, af: 'bo' };
  const link = { id: GROEN, groen: false, n: 6 };
  assert.equal(portionerTil(grund, { vaegt: link, dag, husstand }), 6, 'linket først');
  assert.equal(portionerTil(groen, { vaegt: link, dag, husstand }), 8, 'linket gælder kun sin udgave: så dagen');
  assert.equal(portionerTil(grund, { vaegt: { ...link, n: null }, dag, husstand }), 8, 'et link uden n: dagen');
  assert.equal(portionerTil(grund, { vaegt: null, dag, husstand }), 8, 'intet link: dagen');
  assert.equal(husKald, 0, 'husstanden er ikke regnet, når linket eller dagen gælder');
  assert.equal(portionerTil(grund, { vaegt: null, dag: null, husstand }), 3, 'hverken link eller dag: husstanden');
  assert.equal(portionerTil(grund, { vaegt: { id: UDEN_GROEN, groen: false, n: 6 }, dag: null, husstand }), 3, 'link til en anden ret: husstanden');
  assert.equal(husKald, 2);
  assert.equal(portionerTil(grund, { husstand: () => null }), null, 'ingen husstand: null (retten som i opskriften)');
  assert.equal(portionerTil(grund), null);
});

// ---------- Adressen, telefonen bygger ----------

test('visAdresse: hver ret i begge udgaver og alle n læses igen til samme id, udgave og n', () => {
  let antal = 0;
  for (const m of RETTER.values()) {
    for (const u of [m, m.groen].filter(Boolean)) {
      assert.equal(u.id, m.id, 'udgaven med mere grønt har samme id');
      for (let n = 1; n <= MAKS_PORTIONER; n++) {
        const a = visAdresse(u, n);
        assert.match(a, /^#\/vis\/[a-z0-9-]+(\/groen)?(\/(?:[1-9]|1[0-2]))?$/, a);
        assert.deepEqual(laes(visRute(a).rest), { ok: true, id: m.id, groen: u.erGroen === true, n: harTalportioner(u) ? n : null }, a);
        antal++;
      }
    }
  }
  assert.ok(antal > IDS.length * MAKS_PORTIONER, 'alle retter og udgaverne med mere grønt (' + antal + ' adresser)');
});

test('visAdresse: kødsovsen til 6 med og uden mere grønt, en ret uden talportioner og et ugyldigt n', () => {
  assert.equal(visAdresse(grund, 6), '#/vis/koedsovs/6');
  assert.equal(visAdresse(groen, 6), '#/vis/koedsovs/groen/6');
  assert.equal(visAdresse(RETTER.get(UDEN_TAL), 6), '#/vis/' + UDEN_TAL);
  for (const n of [0, 13, null, undefined, 2.5, '6']) assert.equal(visAdresse(grund, n), '#/vis/koedsovs', String(n));
});

// ---------- Udgaven i adressen og printets grund=1 (review M1, 22-11) ----------

test('udgaveDel og linkUdgave: «/grund» kun på en ret med mere grønt, og kun når linket er til grundretten', () => {
  assert.deepEqual(['groen', 'grund', null, undefined, '', 'GRUND', true].map(udgaveDel), ['/groen', '/grund', '', '', '', '', '']);
  assert.equal(linkUdgave(true, grund), 'groen');
  assert.equal(linkUdgave(false, grund), 'grund', 'grundretten låses på en ret med mere grønt');
  assert.equal(linkUdgave(false, RETTER.get(UDEN_GROEN)), null, 'ingen anden udgave at låse imod');
  assert.equal(linkUdgave(false, RETTER.get(UDEN_TAL)), null);
  assert.equal(linkUdgave(false, undefined), null);
  // Hvert gyldigt link giver den adresse, app.js skifter til
  for (const [rest, adresse] of [[GROEN + '/6', '#/ret/koedsovs/grund'], [GROEN + '/groen/6', '#/ret/koedsovs/groen'], [UDEN_GROEN + '/3', '#/ret/' + UDEN_GROEN]]) {
    const r = laes(rest);
    assert.equal('#/ret/' + r.id + udgaveDel(linkUdgave(r.groen, RETTER.get(r.id))), adresse, rest);
  }
});

test('printUdgave: præcis ét groen=1 eller ét grund=1, ellers null, og printDel læses igen til samme udgave', () => {
  const p = (s) => printUdgave(new URLSearchParams(s));
  assert.equal(p('ret=koedsovs&groen=1'), 'groen');
  assert.equal(p('ret=koedsovs&grund=1'), 'grund');
  assert.equal(p('ret=koedsovs&n=6&grund=1'), 'grund');
  assert.equal(p('ret=koedsovs&groen=1&grund=1'), 'groen', 'groen=1 står først, som før v15');
  for (const s of ['ret=koedsovs', 'grund=1&grund=1', 'grund=true', 'grund=', 'grund', 'grund=0', 'grund=01', 'grund=1 ', 'GRUND=1', 'grund=%31x',
    'groen=1&groen=1', 'groen=true']) assert.equal(p('ret=koedsovs&' + s), null, s);
  for (const u of ['groen', 'grund', null]) assert.equal(p('ret=koedsovs&n=6' + printDel(u)), u, String(u));
  assert.equal(printDel(undefined), '');
});
