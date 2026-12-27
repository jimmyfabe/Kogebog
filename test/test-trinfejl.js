// test-trinfejl.js — teksten og billedet på et trin skal passe sammen (vaerktoej/trinfejl.js, 26-12-2026: «Slå ægget i skålen»
// og «Hæld sukkeret i» viste mælk, der hældes fra en kande). Kun de regler, teksten selv afgør, er her. Resten af fundene er
// til et menneske: node vaerktoej/trinfejl.js og docs/trinfejl-26-12-2026.md
// Kør:  node test/test-trinfejl.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TRINBILLEDER, VARER } from '../js/katalog.js';
import { medMereGroent } from '../js/groent.js';
import { karIText, billedForslag, tjekRet } from '../vaerktoej/trinfejl.js';
import { forkertKoed } from '../vaerktoej/brug-regler.js';

const ROD = process.env.TRINFEJL_ROD || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const laes = (sti) => JSON.parse(fs.readFileSync(path.join(ROD, sti), 'utf8'));
const IDS = [...new Set(laes('opskrifter/index.json').grupper.flatMap((g) => g.retter))];
// Alle trin i alle retter, også i udgaven med mere grønt
const TRIN = IDS.flatMap((id) => {
  const json = laes('opskrifter/' + id + '.json');
  const af = (m, navn) => m.recipeInstructions.map((s, i) => ({ hvor: navn + ' trin ' + (i + 1) + ' «' + s.text + '»', s, json: m }));
  return [...af(json, id), ...(json.tumbi.mere_groent ? af(medMereGroent(json), id + ' (mere grønt)') : [])];
});
const trin = (text, verbum, ikoner, mere = {}) => ({ text, tumbi: { verbum, ikoner, ...mere } });

test('karret læses af teksten, når der er præcis ét', () => {
  for (const [tekst, kar] of [
    ['Hæld melet i skålen.', 'i-skaal'], ['Hæld mælken i en lille gryde.', 'i-gryde'], ['Kom løg på panden.', 'i-pande'],
    ['Hæld bær i blenderen.', 'i-kande'], ['Hæld dejen i formen.', 'i-form'], ['Læg boller på bagepladen.', 'paa-plade'],
    ['Hæld sukkeret i.', null], ['Hæld mælken fra gryden i skålen.', 'i-skaal'], ['Hæld saften i skålen og i glasset.', null], ['Kom isen i skålformen.', null],
  ]) assert.equal(karIText(tekst), kar, tekst);
});

test('billedet, teksten selv siger: et æg slås ud, gram vejes, og karret er det, der står', () => {
  for (const [s, b] of [
    [trin('Slå ægget i skålen.', 'haelde', ['aeg']), 'aeg-slaa'], [trin('Slå 3 æg ud i en kop.', 'haelde', ['aeg']), 'aeg-slaa'],
    [trin('Mål 200 g mel.', 'maale', ['mel']), 'maal-vaegt'], [trin('Mål 5 dl mælk.', 'maale', ['maelk']), null],
    [trin('Hæld sukkeret i gryden.', 'haelde', ['sukker']), 'i-gryde'], [trin('Drys ost på maden.', 'drysse', ['ost']), 'drys-over'],
    // Intet entydigt svar: uden kar, uden noget på vej ned, væk fra maden, eller et verbum med sit eget rigtige billede
    [trin('Hæld sukkeret i.', 'haelde', ['sukker']), null], [trin('Hæld dejen i formen.', 'haelde', []), null],
    [trin('Hæld vandet fra majsen i skålen.', 'haelde', ['majs']), null], [trin('Rør melet i skålen.', 'roere', ['mel']), null],
    [trin('Drys kanel i glasset.', 'drysse', ['kanel']), null],
  ]) assert.equal(billedForslag(s), b, s.text);
});

test('ingen ret viser et andet billede, end teksten entydigt siger', () => {
  assert.ok(TRIN.length > 3500, 'alle trin er læst');
  assert.deepEqual(TRIN.filter(({ s, json }) => (billedForslag(s, json) ?? s.tumbi.billede) !== s.tumbi.billede).map(({ hvor, s }) => hvor + ': sæt "billede": "' + billedForslag(s) + '"'), []);
});

test('kødbakken (rødt hakkekød) ligger aldrig over karret for fisk, kylling, bacon, skinke eller en steg', () => {
  assert.deepEqual(TRIN.filter(({ s, json }) => TRINBILLEDER[s.tumbi.billede]?.kar && forkertKoed(json, s.tumbi)).map(({ hvor, s, json }) => hvor + ' viser ' + s.tumbi.billede + ' med kødbakken for «' + forkertKoed(json, s.tumbi) + '»'), []);
  // Hakket gris, okse og kalv er kødbakken stadig rigtig til, og «brug» siger hvilken linje i en ret med begge slags
  const json = { recipeIngredient: ['100 g bacon i tern', '300 g hakket svinekød', '1 løg'], tumbi: { ingredienser: [{ ikon: 'koed' }, { ikon: 'koed' }, { ikon: 'loeg' }] } };
  for (const [st, svar] of [[{ ikoner: ['koed'] }, '100 g bacon i tern'], [{ ikoner: ['loeg'] }, null], [{ ikoner: ['koed'], brug: [{ i: 1 }] }, null], [{ brug: [{ i: 0 }, { i: 2 }] }, '100 g bacon i tern'], [{ ikoner: ['loeg'], brug: [{ i: 2 }] }, null]]) {
    assert.equal(forkertKoed(json, st), svar, JSON.stringify(st));
  }
  for (const [tekst, forkert] of [['500 g hakket gris- og kalvekød', false], ['400 g hakket oksekød med grønt', false], ['400 g hakket kylling', true], ['4 laksefileter, ca. 400 g i alt', true]]) {
    assert.equal(Boolean(forkertKoed({ recipeIngredient: [tekst], tumbi: { ingredienser: [{ ikon: 'koed' }] } }, { ikoner: ['koed'] })), forkert, tekst);
  }
});

test('hamburgerryggen har ikonet skinke, og hænderne vaskes stadig lige efter: den er rå', () => {
  // Ikonet «skinke» kræver ingen håndvask (pålæg er ikke råt), så validatoren kan ikke holde øje med det her
  const { recipeInstructions: trin } = laes('opskrifter/glaseret-juleskinke-af-hamburgerryg.json');
  const i = trin.findIndex((s) => s.text === 'Læg skinken i gryden.');
  assert.deepEqual([trin[i].tumbi.ikoner, trin[i].tumbi.billede, trin[i + 1].tumbi.verbum], [['skinke'], 'i-gryde', 'vaske-haender']);
});

test('kokosmælk er en dåse og ikke en kokosnød: på linjen, på trinnet og i indkøbslisten', () => {
  const fund = IDS.flatMap((id) => {
    const json = laes('opskrifter/' + id + '.json');
    const melk = json.recipeIngredient.flatMap((t, i) => (/kokosmælk/iu.test(t) ? [json.tumbi.ingredienser[i].ikon] : []));
    const trinIkoner = json.recipeInstructions.filter((s) => /kokosmælk/iu.test(s.text) && s.tumbi.ikoner).flatMap((s) => (s.tumbi.ikoner.includes('kokosmaelk') ? [] : [s.text]));
    return [...melk.filter((ik) => ik !== 'kokosmaelk'), ...trinIkoner].map((x) => id + ': ' + x);
  });
  assert.deepEqual(fund, []);
  for (const v of ['kokosmaelk', 'let-kokosmaelk']) assert.equal(VARER[v].ikon, 'kokosmaelk', v);
});

test('trin på en pizza, på hjerter og i en gryde viser det, de handler om', () => {
  const st = (id, nr) => laes('opskrifter/' + id + '.json').recipeInstructions[nr - 1].tumbi;
  // Verbets eget billede er ost på en pizza: «drys-over» er middagsmad på en tallerken
  for (const nr of [6, 7, 8]) assert.deepEqual([st('pladepizza', nr).verbum, st('pladepizza', nr).billede], ['drysse', undefined], 'pladepizza ' + nr);
  assert.equal(st('honninghjerter', 22).billede, 'paa-plade', 'hjerterne ligger på bagepapiret');
  // Verbet «stege» er to bøffer på en pande
  assert.deepEqual([st('kylling-i-karry', 9).billede, st('pandekager', 9).billede], ['i-gryde', 'i-pande']);
});

test('et æg på billedet står i teksten, og alle billeder findes', () => {
  assert.deepEqual(TRIN.filter(({ s }) => s.tumbi.billede?.startsWith('aeg-') && !/(?<!\p{L})æg/iu.test(s.text)).map((t) => t.hvor), []);
  assert.deepEqual(TRIN.filter(({ s }) => s.tumbi.billede && !Object.hasOwn(TRINBILLEDER, s.tumbi.billede)).map((t) => t.hvor), []);
});

test('tjekket finder en ingrediens uden for listen, en, der aldrig bruges, et symbol for lidt og en forkert mængde', () => {
  const json = {
    name: 'Prøveret',
    recipeIngredient: ['200 g hvedemel', '1 dl sukker', '2 æg'],
    recipeInstructions: [trin('Mål 300 g mel.', 'maale', ['mel'], { billede: 'maal-vaegt' }), trin('Hæld mel og sukker i skålen.', 'haelde', ['mel'], { billede: 'i-skaal' }), trin('Hæld fløde i skålen.', 'haelde', ['mel'], { billede: 'i-skaal' })],
    tumbi: { id: 'proeveret', ingredienser: [{ ikon: 'mel', maengde: '200 g' }, { ikon: 'sukker', maengde: '1 dl' }, { ikon: 'aeg', maengde: '2' }] },
  };
  const fund = tjekRet(json).map((f) => f.slags + ' ' + f.trin);
  for (const f of ['ikke-i-retten 3', 'aldrig-brugt 0', 'symbol-mangler 2']) assert.ok(fund.includes(f), f + ' i ' + fund.join(', '));
  assert.ok(fund.some((f) => f.startsWith('maengde')), 'maengde i ' + fund.join(', '));
});
