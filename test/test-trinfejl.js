// test-trinfejl.js — teksten og billedet på et trin skal passe sammen (vaerktoej/trinfejl.js, 26-12-2026: «Slå ægget i skålen»
// og «Hæld sukkeret i» viste mælk, der hældes fra en kande). Kun de regler, teksten selv afgør, er her. Resten af fundene er
// til et menneske: node vaerktoej/trinfejl.js og docs/trinfejl-26-12-2026.md
// Kør:  node test/test-trinfejl.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TRINBILLEDER, STANDARDSCENE, VARER, INGREDIENSER, KOED_BILLEDER, VARE_BILLEDER, RAA_IKONER, visIkon, visTrin, visNavn, grafikIngrediens, grafikTrin } from '../js/katalog.js';
import { medMereGroent } from '../js/groent.js';
import { lavModel, oversaet } from '../js/model.js';
import { grupper } from '../js/indkoeb.js';
import { brugLinje } from '../js/skaler.js';
import { trinBillede } from '../js/trinkort.js';
import { viserForkertKoed, trinFeltFejl } from '../vaerktoej/brug-regler.js';
import { karIText, billedForslag, tjekRet } from '../vaerktoej/trinfejl.js';

const ROD = process.env.TRINFEJL_ROD || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const laes = (sti) => JSON.parse(fs.readFileSync(path.join(ROD, sti), 'utf8'));
const IDS = [...new Set(laes('opskrifter/index.json').grupper.flatMap((g) => g.retter))];
// Alle trin i alle retter, også i udgaven med mere grønt
const TRIN = IDS.flatMap((id) => {
  const json = laes('opskrifter/' + id + '.json');
  const af = (m, navn) => m.recipeInstructions.map((s, i) => ({ hvor: navn + ' trin ' + (i + 1) + ' «' + s.text + '»', s }));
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
    [trin('Hæld sukkeret i gryden.', 'haelde', ['sukker']), 'i-gryde'], [trin('Drys ost på maden.', 'drysse', ['ost']), null], [trin('Drys kanel i kanden.', 'drysse', ['krydderi']), 'i-kande'], [trin('Læg en skive i hver kop.', 'pynte', ['appelsin']), 'i-kop'],
    // Intet entydigt svar: uden kar, uden noget på vej ned, væk fra maden, eller et verbum med sit eget rigtige billede
    [trin('Hæld sukkeret i.', 'haelde', ['sukker']), null], [trin('Hæld dejen i formen.', 'haelde', []), null],
    [trin('Hæld vandet fra majsen i skålen.', 'haelde', ['majs']), null], [trin('Rør melet i skålen.', 'roere', ['mel']), null],
    [trin('Drys kanel i glasset.', 'drysse', []), null],
  ]) assert.equal(billedForslag(s), b, s.text);
});

test('ingen ret viser et andet billede, end teksten entydigt siger', () => {
  assert.ok(TRIN.length > 3500, 'alle trin er læst');
  assert.deepEqual(TRIN.filter(({ s }) => (billedForslag(s) ?? s.tumbi.billede) !== s.tumbi.billede).map(({ hvor, s }) => hvor + ': sæt "billede": "' + billedForslag(s) + '"'), []);
});

test('hamburgerryggen er rå (ikonet «koed»), så hænderne vaskes lige efter', () => {
  const { recipeInstructions: trin } = laes('opskrifter/glaseret-juleskinke-af-hamburgerryg.json');
  const i = trin.findIndex((s) => s.text === 'Læg skinken i gryden.');
  assert.deepEqual([trin[i].tumbi.ikoner, trin[i].tumbi.billede, trin[i + 1].tumbi.verbum], [['koed'], 'i-gryde', 'vaske-haender']);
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
  for (const nr of [5, 6, 7, 8]) assert.equal(st('pladepizza', nr).billede, 'paa-pizza', 'pladepizza ' + nr);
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

// ---------- Kødbakken ----------
// grafik/ing-koed.svg er rødt hakkekød og vises kun for hakket kød. Ikonet «koed» i opskrifterne er råt kød og rå fisk i
// håndvask-reglen; det viste billede vælges af visIkon og visTrin i js/katalog.js. Testene læser det, alle skærme bruger:
// modellen (vis på linjen og på trinnet), indkøbslisten og trinnets scene
const HAKKET = /(?<!\p{L})hakket (?:gris|svin|okse|kalv|lam)/iu;
// Linjer, der ikke er hakket kød, men alligevel viser kødbakken: { 'ret: linjen': 'hvorfor' }. Der er ingen
const UNDTAGET = {};

// Hver ret som dansk, som engelsk og med mere grønt: [id, model, de danske linjer]
const RETTER = IDS.flatMap((id) => {
  const json = laes('opskrifter/' + id + '.json');
  const en = fs.existsSync(path.join(ROD, 'opskrifter/en/' + id + '.json')) ? laes('opskrifter/en/' + id + '.json') : null;
  const m = lavModel(json);
  return [[id, m, m], ...(en ? [[id + ' (en)', lavModel(oversaet(json, en)), m]] : []), ...(m.groen ? [[id + ' (mere grønt)', m.groen, m.groen]] : [])];
});
const sceneOg = (m, t) => { const linjer = t.brug.map((b) => brugLinje(m, b)); return [...t.vis, ...linjer.map((l) => l.vis), ...trinBillede(t, linjer).ikoner]; };

test('kødbakken vises kun for hakket kød: hver linje og hvert trin i alle retter, også på engelsk og med mere grønt', () => {
  assert.ok(RETTER.length > 256 && RETTER.some(([id]) => id.endsWith('(en)')), 'alle retter er læst');
  const fund = [];
  for (const [id, m, da] of RETTER) {
    const bakker = da.ingredienser.filter((_, i) => m.ingredienser[i].vis === 'koed');
    for (const l of bakker) if (!HAKKET.test(l.tekst) && !Object.hasOwn(UNDTAGET, id + ': ' + l.tekst)) fund.push(id + ': ' + l.tekst);
    m.trin.forEach((t, k) => { if (sceneOg(m, t).includes('koed') && !bakker.length) fund.push(id + ' trin ' + (k + 1) + ': ' + t.tekst); });
  }
  assert.deepEqual(fund, []);
});

test('på engelsk vælges billedet efter den danske linje: «cod fillet» er stadig en fisk', () => {
  const trin = (text) => ({ '@type': 'HowToStep', text, tumbi: { verbum: 'pynte', ikoner: ['koed'] } });
  const json = { name: 'Torsk', recipeIngredient: ['600 g torskefilet'], recipeInstructions: [trin('Læg torsken i et fad.')], tumbi: { id: 'torsk', ingredienser: [{ ikon: 'koed', maengde: '600 g' }] } };
  const en = { id: 'torsk', name: 'Cod', recipeIngredient: ['600 g cod fillet'], maengde: ['600 g'], recipeInstructions: [{ text: 'Put the cod in a dish.' }] };
  const m = lavModel(oversaet(json, en));
  assert.deepEqual([m.ingredienser[0].tekst, m.ingredienser[0].vis, ...m.trin[0].vis], ['600 g cod fillet', 'fisk', 'fisk']);
});

test('hakket kød er kødbakken, også når linjen nævner bacon eller kylling bagefter', () => {
  assert.equal(visIkon('koed', null, '500 g hakket oksekød til bacon-burgere'), 'koed');
  assert.equal(visIkon('koed', null, '500 g hakket oksekød (eller hakket kylling)'), 'koed');
  assert.equal(visIkon('koed', null, '500 g hakket kylling (eller hakket oksekød)'), 'hakket-kylling');
  assert.equal(visIkon('koed', null, '8 skiver bacon til 400 g hakket oksekød'), 'bacon');
});

test('på trinnet: det viste kød er en af rettens linjer, og «koed» i reglerne er uændret', () => {
  let trin = 0;
  for (const [id, m] of RETTER) {
    const koed = m.ingredienser.filter((x) => x.ikon === 'koed').map((x) => x.vis);
    m.trin.forEach((t, k) => {
      const af = (v) => VARE_BILLEDER[v]?.ikon ?? (t.ikoner.includes(v) ? v : 'koed'); // ikonet bag det viste billede
      assert.deepEqual([...new Set(t.vis.map(af))].sort(), [...new Set(t.ikoner)].sort(), id + ' trin ' + (k + 1));
      if (!t.ikoner.includes('koed')) return;
      trin++;
      const viser = t.vis.filter((v) => af(v) === 'koed');
      assert.ok(viser.length && viser.every((v) => koed.includes(v)), id + ' trin ' + (k + 1) + ' viser ' + viser);
    });
  }
  assert.ok(trin > 100, trin + ' trin med råt kød eller fisk');
  assert.deepEqual(RAA_IKONER, ['koed', 'aeg']);
});

test('trinnene, der viste hakkekød eller mælk i en skål, viser det, teksten siger', () => {
  const FACIT = {
    'andebryst-med-aebler-og-svesker 8': ['i-pande', 'steg'], 'fiskefrikadeller-med-dilddip 9': ['i-skaal', 'fisk'], 'nytaarstorsk-med-sennepssovs 9': ['i-form', 'fisk'],
    'laks-med-sproed-rasp 6': ['paa-plade', 'laks'], 'fiskepinde-med-baade 5': ['paa-plade', 'fiskepinde'], 'lun-leverpostej-med-bacon-og-svampe 2': ['i-form', 'leverpostej'],
    'lun-leverpostej-med-bacon-og-svampe 3': ['paa-plade', 'bacon'], 'groen-porre-kartoffelsuppe-med-bacondrys 5': ['i-gryde', 'bacon'], 'ovnaeggekage 5': ['i-form', 'bacon'],
    'cremet-carbonara-med-aerter-uden-raa-aeg 4': ['i-pande', 'bacon'], 'bakkeret-knuste-kartofler-og-kylling 10': ['paa-plade', 'kylling'], 'kylling-i-karry 6': ['i-gryde', 'kylling', 'smoer'],
    'kyllingefrikadeller 7': ['i-skaal', 'hakket-kylling', 'aeg'], 'kyllingenuggets-i-rispapir 6': ['i-skaal', 'hakket-kylling', 'aeg'], 'flaeskesteg-med-sproed-svaer 7': ['i-form', 'steg'],
    'koedboller-i-tomatsovs 4': ['i-gryde', 'koedboller'], 'glaseret-juleskinke-af-hamburgerryg 3': ['i-gryde', 'steg'],
    // Teksten nævner begge: bacon og hakket svinekød
    'jaegergryde-med-pasta 8': ['i-gryde', 'bacon', 'koed'],
  };
  for (const [hvor, [billede, ...ting]] of Object.entries(FACIT)) {
    const [id, nr] = hvor.split(' ');
    const m = RETTER.find((x) => x[0] === id)[1];
    const t = m.trin[nr - 1];
    assert.deepEqual([t.billede, trinBillede(t, t.brug.map((b) => brugLinje(m, b))).ikoner], [billede, ting], hvor);
  }
});

test('visIkon: varen først, så linjens ord, og det ukendte bliver kødbakken', () => {
  for (const [vare, tekst, vis] of [['kyllingebryst', '', 'kylling'], [undefined, '750 g andebryst med skind', 'steg'], ['hakket-svinekoed', '100 g hakket svinekød', 'koed'],
    ['hakket-kylling', '400 g hakket kylling', 'hakket-kylling'], [undefined, '500 g hakket kylling', 'hakket-kylling'], [undefined, '600 g torskefilet', 'fisk'], ['fiskepinde', '', 'fiskepinde'],
    [undefined, '500 g hakket gris- og kalvekød', 'koed'], [undefined, '300 g krokodille', 'koed'], [null, undefined, 'koed']]) assert.equal(visIkon('koed', vare, tekst), vis, (vare || '') + ' ' + tekst);
  // Alt andet end «koed» er sit eget billede, også når linjen nævner fisk eller kylling
  for (const ik of [null, 'gyoza', 'tun', 'bouillon']) assert.equal(visIkon(ik, 'kyllingebryst', '1 dåse fisk'), ik);
});

test('visTrin: brug siger hvilken linje, ellers teksten, og kender den ingen, vises de alle', () => {
  const linjer = [{ ikon: 'koed', tekst: '100 g bacon i tern' }, { ikon: 'koed', vare: 'hakket-svinekoed', tekst: '300 g hakket svinekød' }, { ikon: 'loeg', tekst: '1 løg' }];
  for (const [ikoner, tekst, brug, vis] of [[['koed'], 'Hæld bacon og kød i.', [], ['bacon', 'koed']], [['koed', 'loeg'], 'Steg baconen.', [], ['bacon', 'loeg']], [['koed'], 'Rør farsen.', [], ['koed']],
    [['koed'], 'Brun det hele.', [], ['bacon', 'koed']], [['koed'], 'Hæld bacon og kød i.', [{ i: 1 }], ['koed']], [['loeg'], 'Hæld bacon i.', [], ['loeg']]]) assert.deepEqual(visTrin(ikoner, tekst, linjer, brug), vis, tekst);
});

// ---------- Andre varer med deres eget billede (27-12-2026) ----------
// Alle retter, dansk, engelsk og med mere grønt: [hvor, det viste billede, den danske linje]
const LINJER = RETTER.flatMap(([id, m, da]) => da.ingredienser.map((l, i) => [id + ': ' + l.tekst, m.ingredienser[i].vis, l.tekst]));

test('laurbærblade, karry, paprika, grønne bønner, lasagneplader, kort pasta, rugbrød, boller, æbleskiver og tarteletter viser sig selv og ikke kanel, krydderurter, røde bønner, spaghetti og flute', () => {
  const REGLER = [[/laurbær/i, 'laurbaer'], [/karry/i, 'karry'], [/paprika/i, 'paprika'], [/grønne bønner/i, 'groenne-boenner'], [/lasagneplader/i, 'lasagneplader'], [/penne|makaroni|suppehorn|^\S+ g fuldkornspasta/i, 'penne'],
    [/rugbrød/i, 'rugbroed'], [/burgerboller|grove boller/i, 'boller'], [/æbleskiver/i, 'aebleskiver'], [/tarteletter/i, 'tarteletter'], [/^\S+ (?:spsk )?hele nelliker/i, 'nelliker'], [/^\S+ g (?:\S+ )?(?:spaghetti|nudler)/i, 'spaghetti'], [/kidneybønner|sorte bønner/i, 'boenner'], [/stødte? /i, null]];
  for (const [re, vis] of REGLER) {
    const mine = LINJER.filter(([, , t]) => re.test(t));
    assert.ok(mine.length, String(re));
    if (vis) assert.deepEqual(mine.filter((l) => l[1] !== vis), [], vis);
    else assert.deepEqual(mine.filter((l) => l[1] === 'nelliker'), [], 'stødte nelliker er et pulver');
  }
  const vis = Object.fromEntries(grupper(Object.keys(VARER).map((id) => ({ id, m: 1 }))).flatMap((g) => g.varer).map((v) => [v.id, v.vis]));
  assert.deepEqual([vis.karry, vis.paprika, vis['groenne-boenner'], vis.lasagneplader, vis.penne, vis.rugbroed, vis.burgerboller, vis.spaghetti, vis.kidneyboenner],
    ['karry', 'paprika', 'groenne-boenner', 'lasagneplader', 'penne', 'rugbroed', 'boller', 'spaghetti', 'boenner'], 'indkøbslisten');
});

test('på trinnet: samme ikon giver den vare, teksten nævner', () => {
  const vis = (id, nr) => RETTER.find((x) => x[0] === id)[1].trin[nr - 1].vis;
  assert.deepEqual([vis('flaeskesteg-med-sproed-svaer', 5), vis('flaeskesteg-med-sproed-svaer', 6), vis('hjemmelavet-roedkaal', 9), vis('minestrone', 9), vis('kylling-i-karry', 9)],
    [['laurbaer'], ['nelliker', 'salt'], ['laurbaer', 'krydderi', 'smoer'], ['penne', 'boenner'], ['karry', 'loeg', 'porre']]);
  // De viste en flute (kode-review 27-12-2026)
  assert.deepEqual([6, 7, 11].map((nr) => vis('aebleskiver-med-hindbaersauce', nr)), [['aebleskiver'], ['aebleskiver'], ['aebleskiver', 'baer']]);
  assert.deepEqual([10, 19, 21, 22].map((nr) => vis('tarteletter-med-hoens-i-asparges', nr)), [['tarteletter'], ['tarteletter'], ['tarteletter'], ['tarteletter']]);
});

// ---------- Scenen til «pynte» og «drysse» (27-12-2026) ----------
const SCENER = RETTER.flatMap(([id, m]) => m.trin.filter((t) => Object.hasOwn(STANDARDSCENE, t.verbum)).map((t) => ({ hvor: id + ' ' + t.nr, m, t, b: trinBillede(t, t.brug.map((x) => brugLinje(m, x))) })));

test('intet trin viser verbets oliven på et brød eller ost på en pizza: scenen er neutral eller rettens eget kar', () => {
  assert.ok(SCENER.length > 280, String(SCENER.length));
  assert.deepEqual(SCENER.filter(({ b }) => !b.src.startsWith('grafik/trin-') || (!b.ikoner.length && TRINBILLEDER[b.src.replace(/^grafik\/trin-|\.\w+$/g, '')].kar)).map((s) => s.hvor), []);
  // Et ikon over karret er et, trinnet har, eller en af rettens linjer, som teksten nævner
  assert.deepEqual(SCENER.filter(({ m, t, b }) => b.ikoner.some((v) => !t.vis.includes(v) && !t.brug.some((x) => m.ingredienser[x.i].vis === v) && !t.naevnt.includes(v))).map((s) => s.hvor), []);
});

test('scenen viser det, der lægges på, og ikke maden nedenunder', () => {
  const FACIT = {
    'flaeskesteg-med-sproed-svaer 8': ['paa-steg', 'salt'], 'flaeskesteg-med-sproed-svaer 9': ['paa-steg', 'laurbaer'], 'flaeskesteg-med-sproed-svaer 10': ['paa-steg', 'nelliker'],
    'lun-leverpostej-med-bacon-og-svampe 11': ['oven-paa', 'bacon', 'champignon'], 'lun-leverpostej-med-bacon-og-svampe 12': ['paa-bordet', 'roedbede', 'rugbroed'],
    'aeg-og-rejer 11': ['paa-rugbroed', 'aeg'], 'aeg-og-rejer 13': ['paa-rugbroed', 'rejer'], 'gul-ris-med-laks-aerter-og-aeg 16': ['oven-paa', 'aeg', 'laks'], 'smash-burgere-med-ost 16': ['paa-bolle', 'kaal'],
    'smash-burgere-med-ost 17': ['boef-paa-bolle'], 'koteletter-med-aeble 6': ['drys-over', 'salt', 'peber'], 'kylling-med-boenner-og-spinat 8': ['drys-over', 'paprika'],
    'andebryst-med-aebler-og-svesker 7': ['drys-over', 'salt', 'peber'], 'andebryst-med-aebler-og-svesker 11': ['i-form', 'steg'], 'bagte-kartofler-med-fyld 13': ['oven-paa', 'hytteost', 'boenner', 'majs'],
    'mild-bibimbap-risskaal 15': ['i-skaal', 'aeg'], 'groen-porre-kartoffelsuppe-med-bacondrys 15': ['i-skaal', 'bacon'], 'bolle-med-spegepoelse-og-pesto 11': ['paa-bolle', 'boller'],
    'morgen-havre-smoothie 7': ['i-kande', 'krydderi'], 'rullede-vaniljekranse 12': ['haand'],
  };
  for (const [hvor, [id, ...ting]] of Object.entries(FACIT)) {
    const { b } = SCENER.find((s) => s.hvor === hvor);
    assert.deepEqual([b.src, ...b.ikoner], [grafikTrin(id), ...ting], hvor);
  }
});

test('lasagnen samles i det samme fad på alle trin, og en ny ret uden «billede» får den neutrale scene', () => {
  const lasagne = laes('opskrifter/fiskelasagne.json').recipeInstructions;
  assert.deepEqual([8, 9, 10, 11, 13, 14, 15, 16].map((nr) => lasagne[nr - 1].tumbi.billede), ['i-form', 'i-form', 'i-form', 'i-form', 'sovs-i-form', 'i-form', 'sovs-i-form', 'i-form']);
  const json = { recipeIngredient: ['1 tsk paprika', '400 g kyllingebryst'], recipeInstructions: [trin('Drys paprika over kyllingen.', 'drysse', ['krydderurt', 'koed']), trin('Prik huller i dejen.', 'pynte', [])],
    tumbi: { id: 'ny', ingredienser: [{ ikon: 'krydderurt', maengde: '1 tsk' }, { ikon: 'koed', maengde: '400 g' }] } };
  const [a, b] = lavModel(json).trin.map((t) => trinBillede(t, []));
  assert.deepEqual([a.src, a.alt, a.ikoner, a.reserve.at(-1).src, b.src, b.ikoner], [grafikTrin('drys-over'), 'drysse ned over maden', ['paprika'], 'grafik/verbum-drysse.svg', grafikTrin('haand'), []]);
});

test('flormelis er flormelis og ikke sukkerknalder, og det, der hældes i suppen, lander i en gryde (UI-review 27-12-2026)', () => {
  const FLOR = /flormelis/i;
  const linjer = LINJER.filter(([, , t]) => FLOR.test(t) && !/kokosmel/.test(t)); // «kokosmel, flormelis eller kakao» er kokos
  assert.ok(linjer.length > 20, String(linjer.length));
  assert.deepEqual(linjer.filter((l) => l[1] !== 'flormelis'), []);
  const trinnene = RETTER.flatMap(([id, , da]) => da.trin.filter((t) => FLOR.test(t.tekst)).map((t) => [id + ' ' + t.nr, t.vis]));
  assert.ok(trinnene.length > 20, String(trinnene.length));
  assert.deepEqual(trinnene.filter(([, vis]) => !vis.includes('flormelis')), []);
  const FACIT = { 'minestrone 9': ['penne', 'boenner'], 'cremet-fiskesuppe-med-majs 8': ['flode', 'majs'], 'groen-porre-kartoffelsuppe-med-bacondrys 12': ['aerter', 'flode'],
    'kyllinge-nudelsuppe 15': ['majs'], 'orange-pasta-med-hemmelig-groentsagssovs 8': ['hytteost', 'ost'], 'tomatsuppe-med-boenner 11': ['boenner'] };
  for (const [hvor, ting] of Object.entries(FACIT)) {
    const [id, nr] = hvor.split(' ');
    const m = RETTER.find((x) => x[0] === id)[1];
    const t = m.trin[nr - 1];
    const b = trinBillede(t, t.brug.map((x) => brugLinje(m, x)));
    assert.deepEqual([b.src, ...b.ikoner], [grafikTrin('i-gryde'), ...ting], hvor);
  }
});

test('indkøbslisten viser varens eget billede', () => {
  const vis = Object.fromEntries(grupper(Object.keys(VARER).map((id) => ({ id, m: 1 }))).flatMap((g) => g.varer).map((v) => [v.id, v.vis]));
  assert.deepEqual(Object.keys(VARER).filter((id) => vis[id] === 'koed'), ['hakket-oksekoed', 'hakket-svinekoed', 'hakket-oksekoed-groent']);
  assert.deepEqual([vis.fiskefars, vis.laksefileter, vis.kyllingelaar, vis['bacon-tern'], vis.koedboller, vis.medister, vis.svinekoteletter], ['fisk', 'laks', 'kylling', 'bacon', 'koedboller', 'medister', 'kotelet']);
});

test('hvert billede har en tegning, et navn og sin plads i service workeren, og varerne findes', () => {
  const sw = fs.readFileSync(path.join(ROD, 'sw.js'), 'utf8');
  for (const [vis, b] of Object.entries(KOED_BILLEDER)) {
    assert.ok(fs.existsSync(path.join(ROD, grafikIngrediens(vis))) && sw.includes("'" + grafikIngrediens(vis) + "'"), grafikIngrediens(vis));
    assert.ok(visNavn(vis) === b.navn && !/hakket kød/.test(b.navn), vis);
    assert.ok(b.varer.every((v) => VARER[v]?.ikon === 'koed'), vis + ': ' + b.varer);
  }
  for (const [vis, b] of Object.entries(VARE_BILLEDER)) {
    assert.ok(fs.existsSync(path.join(ROD, grafikIngrediens(vis))) && sw.includes("'" + grafikIngrediens(vis) + "'"), grafikIngrediens(vis));
    assert.ok(visNavn(vis) === b.navn && Object.hasOwn(INGREDIENSER, b.ikon) && !Object.hasOwn(INGREDIENSER, vis) && !RAA_IKONER.includes(b.ikon), vis);
    assert.ok(b.varer.every((v) => VARER[v]?.ikon === b.ikon), vis + ': ' + b.varer);
  }
  for (const id of Object.keys(TRINBILLEDER)) assert.ok(sw.includes("'grafik/trin-" + id + ".svg'"), 'sw.js: ' + id);
  assert.equal(visNavn('koed'), INGREDIENSER.koed);
});

test('validatoren siger til, når en ny linje ville vise en bakke hakkekød', () => {
  assert.deepEqual([viserForkertKoed('koed', null, '300 g krokodille'), viserForkertKoed('koed', null, '300 g hakket oksekød'), viserForkertKoed('loeg', null, '1 løg')], [true, false, false]);
  const json = { recipeIngredient: ['300 g krokodille'], recipeInstructions: [], tumbi: { ingredienser: [{ ikon: 'koed', maengde: '300 g' }] } };
  assert.match(trinFeltFejl(json).join(), /i 0 \(«300 g krokodille»\): vises som en bakke rødt hakkekød/);
});
