// test-sprog.js — den engelske udgave (v20, docs/engelsk-plan-08-12-2026.md):
//   1. js/en.js har præcis én linje for hver dansk tekst, koden sender gennem tx() (test/sprog-noegler.js), og ingen ekstra
//   2. De engelske tekster har de samme {pladsholdere} og ingen danske bogstaver
//   3. tx(): dansk er byte for byte den samme tekst som før; engelsk slår op i EN; ukendte tekster forbliver danske
//   4. Replikkerne på engelsk peger aldrig på en dansk lydfil (fil: null, sprog: 'en')
//   5. De 10 oversatte retter (opskrifter/en) passer til de danske, og en oversættelse, der ikke passer, kastes
//   6. Mængder på engelsk: skaleringen, navneordene, oplæsningen og indkøbslisten (ml, punktum, cloves, tins)
// Kør:  node test/test-sprog.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { EN } from '../js/en.js';
import { tx, saetSprog, sprog, htmlLang, harOversaettelse } from '../js/sprog.js';
import { noegler } from './sprog-noegler.js';
import { oversaet, lavModel } from '../js/model.js';
import { skaleretIngrediens, boejNavnEn } from '../js/skaler.js';
import { tilTaleEn } from '../js/tekst.js';
import { visMaengde, manglerTekst } from '../js/indkoeb.js';
import { dagNavn, dagLille } from '../js/tid.js';
import { engelskFeltFejl } from '../vaerktoej/brug-regler.js';
import * as R from '../js/replikker.js';

const ROD = new URL('../', import.meta.url);
const json = (sti) => JSON.parse(readFileSync(new URL(sti, ROD), 'utf8'));
const pladser = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
const NOEGLER = noegler();
// Navne, der står på dansk i den engelske tekst
const DANSKE_NAVNE = /Røst/g;

test('1. hver tx-tekst i koden har en engelsk linje, og hver linje bruges', () => {
  const mangler = [...NOEGLER.keys()].filter((k) => !harOversaettelse(k));
  assert.deepEqual(mangler.map((k) => k + ' (' + [...NOEGLER.get(k)].join(', ') + ')'), [], 'uden engelsk');
  const ubrugte = Object.keys(EN).filter((k) => !NOEGLER.has(k));
  assert.deepEqual(ubrugte, [], 'linjer i js/en.js, som ingen kode bruger');
  assert.ok(NOEGLER.size > 800, 'scanneren fandt kun ' + NOEGLER.size + ' tekster');
});

test('1b. scanneren finder tx, dansk og flertal, men ikke kommentarer', () => {
  const steder = (k) => [...(NOEGLER.get(k) || [])];
  assert.deepEqual(steder('Til forsiden').includes('app.js'), true);
  assert.deepEqual(steder('Lavet med en nyere udgave. Opdatér appen.'), ['js/plankode.js']);
  assert.ok(steder('nye retter').includes('js/voksen-del.js'), 'flertal(…, «ny ret», «nye retter»)');
  assert.ok(steder('Mandag').includes('DAGE') && steder('Hvidløg').includes('VARER') && steder('dåser').includes('VARER.pakke'));
  assert.equal(NOEGLER.has('…'), false);
});

test('2. de engelske tekster: samme pladsholdere, ikke tomme, ingen æ, ø eller å', () => {
  for (const [da, en] of Object.entries(EN)) {
    assert.equal(typeof en, 'string', da);
    assert.ok(en.trim() !== '', 'tom: ' + da);
    assert.equal(pladser(en), pladser(da), 'pladsholdere: ' + da);
    assert.doesNotMatch(en.replace(DANSKE_NAVNE, ''), /[æøåÆØÅ«»]/, 'dansk i den engelske tekst: ' + en);
  }
});

test('3. tx(): dansk uændret, engelsk fra EN, ukendt forbliver dansk', () => {
  saetSprog('da');
  for (const k of NOEGLER.keys()) assert.equal(tx(k), k);
  assert.equal(tx('Trin {nr} af {antal}', { nr: 2, antal: 5 }), 'Trin 2 af 5');
  assert.equal(tx('Trin {nr} af {antal}', { nr: 2, antal: 5 }, 'en'), 'Step 2 of 5');
  saetSprog('en');
  assert.equal(sprog(), 'en');
  assert.equal(htmlLang(), 'en-GB');
  assert.equal(tx('Tilbage'), 'Back');
  assert.equal(tx('Findes ikke i en.js'), 'Findes ikke i en.js');
  assert.equal(tx('{n} retter', { n: 3 }), '3 dishes');
  assert.equal(tx('{n} retter', { m: 3 }), '{n} dishes', 'en manglende værdi står som pladsholder, ikke «undefined»');
  assert.equal(dagNavn(0), 'Monday');
  assert.equal(dagLille(6), 'Sunday');
  // Alt andet end 'en' er dansk
  for (const s of ['EN', 'de', '', null, undefined, ['en']]) {
    saetSprog('en');
    assert.equal(saetSprog(s), 'da', String(s));
  }
  assert.equal(dagLille(6), 'søndag');
  assert.equal(htmlLang(), 'da');
});

test('4. replikkerne på engelsk peger aldrig på en dansk lydfil', () => {
  saetSprog('da');
  assert.deepEqual(R.dag(0), { tekst: 'Mandag. Tryk på fluebenet for at vælge.', fil: 'faelles/uge-dag-1.mp3' });
  assert.equal(typeof R.UGE_HVEM.fil, 'string');
  saetSprog('en');
  assert.deepEqual(R.dag(0), { tekst: 'Monday. Tap the tick to pick it.', fil: null, sprog: 'en' });
  for (const navn of ['UGE_HVEM', 'HVILKEN_DAG', 'DAG_OPTAGET', 'UGE_TAK', 'ALLE_VALGT', 'UGE_FULD', 'GEM_FEJL', 'SIDE_FLERE', 'SIDE_FORRIGE']) {
    const r = R[navn];
    assert.equal(r.fil, null, navn);
    assert.equal(r.sprog, 'en', navn);
    assert.doesNotMatch(r.tekst, /[æøå]/, navn + ': ' + r.tekst);
  }
  saetSprog('da');
  assert.equal(typeof R.UGE_HVEM.fil, 'string', 'tilbage på dansk: lydfilen igen');
});

const OVERSAT = json('opskrifter/en/index.json').retter;

test('5. de oversatte retter passer til de danske og kan vises', () => {
  const filer = readdirSync(new URL('opskrifter/en/', ROD)).filter((f) => f.endsWith('.json') && f !== 'index.json').map((f) => f.slice(0, -5));
  assert.deepEqual([...filer].sort(), [...OVERSAT].sort(), 'opskrifter/en/index.json og filerne');
  assert.equal(OVERSAT.length, 10);
  for (const id of OVERSAT) {
    const da = json('opskrifter/' + id + '.json');
    const en = json('opskrifter/en/' + id + '.json');
    const m = lavModel(oversaet(da, en));
    assert.equal(m.sprog, 'en', id);
    assert.equal(m.trin.length, da.recipeInstructions.length, id);
    assert.equal(m.ingredienser.length, da.recipeIngredient.length, id);
    for (const t of [m.navn, ...m.trin.map((x) => x.tekst), ...m.ingredienser.map((x) => x.tekst)]) assert.doesNotMatch(t, /[æøåÆØÅ]/, id + ': ' + t);
  }
});

// v21: «goer» og «sker» er valgfri i oversættelsen. Står de der, skal de have samme pladser og antal som på dansk
// (engelskFeltFejl i vaerktoej/brug-regler.js); mangler de, eller passer de ikke, vises de ikke. Aldrig dansk tekst på engelsk
test('5c. v21: goer og sker på engelsk har samme pladser som på dansk, og uden dem vises der ingen dansk tekst', () => {
  const fejl = [];
  for (const id of OVERSAT) {
    const da = json('opskrifter/' + id + '.json');
    fejl.push(...engelskFeltFejl(da, json('opskrifter/en/' + id + '.json')).map((f) => id + ': ' + f));
  }
  assert.deepEqual(fejl, []);
  const da = json('opskrifter/pladepizza.json');
  const en = json('opskrifter/en/pladepizza.json');
  Object.assign(da.recipeInstructions[2].tumbi, { goer: ['Rør godt.', 'Vent lidt.'], sker: 'Dejen bobler.', brug: [{ i: 0 }], billede: 'i-skaal' });
  const trin = (e) => lavModel(oversaet(da, e)).trin[2];
  const uden = trin(en);
  assert.deepEqual([uden.goer, uden.sker, uden.brug, uden.billede], [[], '', [{ i: 0, maengde: null }], 'i-skaal'], 'mangler: ikke vist, men brug og billede er fælles');
  const med = structuredClone(en);
  Object.assign(med.recipeInstructions[2], { goer: ['Stir well.', 'Wait a little.'], sker: 'The dough bubbles.' });
  assert.deepEqual([trin(med).goer, trin(med).sker], [['Stir well.', 'Wait a little.'], 'The dough bubbles.']);
  assert.deepEqual(engelskFeltFejl(da, med), []);
  const skaev = structuredClone(med);
  skaev.recipeInstructions[2].goer = ['Stir well.'];
  assert.deepEqual(trin(skaev).goer, [], 'et andet antal: ikke vist');
  assert.match(engelskFeltFejl(da, skaev).join(), /en, trin 3: «goer» har 1 sætninger, men den danske ret har 2/);
});

test('5b. en oversættelse, der ikke passer, kastes (retten vises aldrig halvt oversat)', () => {
  const id = OVERSAT[0];
  const da = json('opskrifter/' + id + '.json');
  const en = json('opskrifter/en/' + id + '.json');
  const fejl = [
    { ...en, id: 'en-anden' },
    { ...en, name: ' ' },
    { ...en, recipeInstructions: en.recipeInstructions.slice(1) },
    { ...en, recipeIngredient: en.recipeIngredient.slice(1) },
    { ...en, maengde: en.maengde.slice(1) },
    { ...en, recipeInstructions: en.recipeInstructions.map((s, i) => (i ? s : { ...s, text: '' })) },
    null,
  ];
  for (const f of fejl) assert.throws(() => oversaet(da, f), /oversættelsen passer ikke/);
});

test('6. mængder på engelsk: skalering, navneord, oplæsning og indkøbslisten', () => {
  saetSprog('en');
  let skalerede = 0;
  for (const id of OVERSAT) {
    const m = lavModel(oversaet(json('opskrifter/' + id + '.json'), json('opskrifter/en/' + id + '.json')));
    if (!m.uge) continue; // kun retter med talportioner skaleres (faktorFor i js/skaler.js)
    skalerede++;
    m.ingredienser.forEach((x, i) => {
      const s = skaleretIngrediens(m, i, 2);
      if (!s) return;
      assert.doesNotMatch(s.tekst, /\d,\d|\b(dl|spsk|tsk|stk|fed|knivspids)\b/, id + ' ' + (i + 1) + ': ' + s.tekst);
    });
  }
  assert.ok(skalerede >= 3, 'kun ' + skalerede + ' oversatte retter kunne skaleres');
  assert.equal(boejNavnEn('tomato', true), 'tomatoes');
  assert.equal(boejNavnEn('potatoes', false), 'potato');
  assert.equal(boejNavnEn('tomato, chopped', true), 'tomatoes, chopped');
  assert.equal(boejNavnEn('kanelsnegl', true), null);
  assert.match(tilTaleEn('½ tsp salt'), /half/);
  assert.equal(tilTaleEn('approx. 5'), 'about 5');
  assert.equal(visMaengde(250, 'ml'), '250 ml');
  assert.equal(visMaengde(1500, 'g'), '1.5 kg');
  assert.equal(visMaengde(2, 'fed'), '2 cloves');
  assert.equal(visMaengde(1, 'fed'), '1 clove');
  assert.equal(visMaengde(3, 'stk'), '3');
  assert.equal(visMaengde(700, 'g', [400, 'dåse', 'dåser']), '2 tins (800 g)');
  assert.equal(manglerTekst(2, 1), '2 days are missing from the list, because the recipes could not be loaded. One day is missing from the list, because the dish is no longer in the meal plan.');
  saetSprog('da');
  assert.equal(visMaengde(250, 'ml'), '2,5 dl');
  assert.equal(visMaengde(1500, 'g'), '1,5 kg');
  assert.equal(visMaengde(2, 'fed'), '2 fed');
  assert.equal(visMaengde(700, 'g', [400, 'dåse', 'dåser']), '2 dåser (800 g)');
  assert.equal(manglerTekst(1, 3), 'Én dag mangler på listen, fordi opskriften ikke kunne hentes. 3 dage mangler på listen, fordi retterne ikke længere er i ugeplanen.');
});
