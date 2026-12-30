// test-sprog.js — den engelske udgave (v20, docs/engelsk-plan-08-12-2026.md):
//   1. js/en.js har præcis én linje for hver dansk tekst, koden sender gennem tx() (test/sprog-noegler.js), og ingen ekstra
//   2. De engelske tekster har de samme {pladsholdere} og ingen danske bogstaver
//   3. tx(): dansk er byte for byte den samme tekst som før; engelsk slår op i EN; ukendte tekster forbliver danske
//   4. Replikkerne på engelsk peger aldrig på en dansk lydfil (fil: null, sprog: 'en')
//   5. De 10 oversatte retter (opskrifter/en) passer til de danske, og en oversættelse, der ikke passer, kastes
//   6. Mængder på engelsk: skaleringen, navneordene, oplæsningen og indkøbslisten (ml, punktum, cloves, tins)
//   7-13. Den rigtige app på engelsk (test/falsk-app.js): intet gemt forsvinder, retter kun på dansk, listen og printet,
//      en oversættelse, der ikke passer, timeren, dansk tekst på skærmene og foden (reviewet af v20, 26-12-2026)
//   14-21. Andet review af v20 (26-12-2026): stemmen og lang="da" på danske retter, opskrifter/en/index.json, der mangler,
//      udvalget og ugeplanen med en ret, der er taget ud af kogebogen, og en oversættelse, der først kan hentes senere
// Kør:  node test/test-sprog.js
import { test } from 'node:test';
import * as A from './falsk-app.js'; // først: den laver document og window, som app.js' filer bruger
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { EN } from '../js/en.js';
import { tx, saetSprog, sprog, htmlLang, harOversaettelse } from '../js/sprog.js';
import { noegler } from './sprog-noegler.js';
import { oversaet, lavModel } from '../js/model.js';
import { skaleretIngrediens, boejNavnEn } from '../js/skaler.js';
import { tilTaleEn } from '../js/tekst.js';
import { visMaengde, manglerTekst, saml, grupper } from '../js/indkoeb.js';
import { dagNavn, dagLille, planMandag } from '../js/tid.js';
import { kod } from '../js/plankode.js';
import { engelskFeltFejl } from '../vaerktoej/brug-regler.js';
import * as R from '../js/replikker.js';

const ROD = new URL('../', import.meta.url);
const json = (sti) => JSON.parse(readFileSync(new URL(sti, ROD), 'utf8'));
const pladser = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
const NOEGLER = noegler();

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
    assert.doesNotMatch(en, /[æøåÆØÅ«»]/, 'dansk i den engelske tekst: ' + en);
  }
});

// Review M4 (26-12): «For the grown-up:Turn the oven on». En tekst, der sættes sammen med noget, har mellemrummet med i
// teksten, så det skal stå i begge ender på begge sprog, og et kolon står aldrig klos op ad det næste
test('2b. mellemrummene i enderne og efter kolon følger med i de engelske tekster', () => {
  const ender = (s) => [/^\s*/.exec(s)[0].length, /\s*$/.exec(s)[0].length];
  for (const [da, en] of Object.entries(EN)) {
    assert.deepEqual(ender(en), ender(da), 'mellemrum i enderne: ' + JSON.stringify([da, en]));
    assert.doesNotMatch(en, /:[^\s\d]/, 'intet mellemrum efter kolon: ' + en);
  }
});

// Review L3 (26-12): på 390 px stod prikkerne i «Getting the recipes …» alene på linje 2
test('2c. prikkerne sidst i en engelsk tekst hænger sammen med ordet før (hårdt mellemrum)', () => {
  const prikker = Object.values(EN).filter((en) => en.endsWith('…'));
  assert.ok(prikker.length >= 5);
  for (const en of prikker) assert.doesNotMatch(en, / …$/, en);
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
  assert.equal(OVERSAT.length, 19, 'de 10 første, de 8 asiatiske retter (v22) og cremet pølsepasta (v23)');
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
  delete en.recipeInstructions[2].goer; // som en ret, hvor forklaringen ikke er oversat endnu
  delete en.recipeInstructions[2].sker;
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

// ---------- Den rigtige app på engelsk (test/falsk-app.js), reviewet af v20 26-12-2026 ----------
// H1: på engelsk kendte S.ids kun de oversatte retter. Lageret blev læst med den korte liste og skrevet tilbage, så én
// ændring slettede de andre dage, udvalget og favoritterne. Hver vej, der skriver, prøves her: dansk plan → engelsk → én
// ændring → alt andet i lageret er, som det var

const UGE_RETTER = json('opskrifter/index.json').grupper.flatMap((g) => g.retter).filter((id) => json('opskrifter/' + id + '.json').tumbi.ugeplan === true);
const OVERSAT_UGE = UGE_RETTER.filter((id) => OVERSAT.includes(id));
const KUN_DANSK = UGE_RETTER.filter((id) => !OVERSAT.includes(id));
const danskNavn = (id) => json('opskrifter/' + id + '.json').name;
const rent = (s) => s.replace(/\u00ad/g, '').replace(/\u00a0/g, ' ');

// Syv dage med retter, der kun findes på dansk, med forskellige dyr og portioner. En familie med udvalg, favoritter og «lavet»
const planA = () => ({ v: 1, uge: planMandag(), dage: KUN_DANSK.slice(0, 7).map((ret, i) => ({ ret, af: ['bo', 'rosa', 'pip'][i % 3], n: 2 + i })), n: 4, prBarn: 1, rettet: 1 });
const familieA = () => ({ v: 1, voksne: 2, boern: 1, barnAndel: 0.7, udvalg: { ids: KUN_DANSK.slice(0, 3), rettet: '2026-12-01' }, favoritter: KUN_DANSK.slice(2, 5),
  lavet: { [KUN_DANSK[0]]: { gange: 2, sidst: '2026-12-01' } }, mereGroent: false });
const enhedA = () => ({ v: 2, voksen: true, hosBoern: false, sprog: 'da' });

// Starter på dansk, skifter til engelsk med knappen under «Mere» og går til hash
async function paaEngelsk(hash, { uge = planA(), familie = familieA(), mere = {}, hent = null } = {}) {
  await A.start('#/voksen', { 'kog-enhed-v1': enhedA(), 'kog-uge-v1': uge, 'kog-familie-v1': familie, ...mere }, { hent });
  await A.skiftSprog('en');
  assert.equal(sprog(), 'en');
  if (hash) A.gaaTil(hash);
}
const uge = () => A.gemt('kog-uge-v1');
const familie = () => A.gemt('kog-familie-v1');
// Dagene, undtagen dem i «rørt», er byte for byte, som de var i «foer»
function urort(foer, roert = []) {
  const nu = uge();
  assert.equal(nu.uge, foer.uge);
  foer.dage.forEach((d, i) => { if (!roert.includes(i)) assert.deepEqual(nu.dage[i], d, 'dag ' + (i + 1) + ' er ændret eller væk'); });
  return nu;
}
const familieUrort = (undtagen = []) => {
  const [foer, nu] = [familieA(), familie()];
  for (const k of Object.keys(foer)) if (!undtagen.includes(k)) assert.deepEqual(nu[k], foer[k], 'familiens «' + k + '» er ændret');
};

test('7a. testens retter: 7 kun på dansk og mindst 3 oversatte i ugeplanen', () => {
  assert.ok(KUN_DANSK.length > 20 && OVERSAT_UGE.length >= 3);
});

test('7b. sprogskiftet alene ændrer hverken planen, familien, listen eller «Fortsæt»', async () => {
  const mere = { 'kog-v1': { v: 1, sidste: { ret: KUN_DANSK[0], nr: 3, tid: Date.now() }, timer: null },
    'kog-liste-v1': { v: 1, kode: null, uge: planMandag(), varer: [{ id: 'maelk', m: 500 }], koebt: ['maelk'], harVi: [], hentet: 1 } };
  await paaEngelsk('#/voksen', { mere });
  for (const [k, v] of Object.entries({ 'kog-uge-v1': planA(), 'kog-familie-v1': familieA(), ...mere })) assert.deepEqual(A.gemt(k), v, k);
});

test('7c. H1 byt: en ny ret på onsdag, og de andre 6 dage står uændret', async () => {
  await paaEngelsk('#/voksen/dag/3');
  A.tryk(A.fokusKnap('vaelg-' + OVERSAT_UGE[0]));
  const nu = urort(planA(), [2]);
  assert.deepEqual(nu.dage[2], { ret: OVERSAT_UGE[0], af: planA().dage[2].af, n: planA().dage[2].n });
  familieUrort();
});

test('7d. H1 fjern: onsdag tømmes, og de andre 6 dage står uændret', async () => {
  await paaEngelsk('#/voksen');
  A.tryk(A.fokusKnap('dag-2'));
  A.tryk(A.fokusKnap('dag-2-fjern'));
  assert.equal(urort(planA(), [2]).dage[2], null);
});

test('7e. H1 portioner: fredag får én mere, også når retten kun findes på dansk, og de andre 6 dage står uændret', async () => {
  await paaEngelsk('#/voksen');
  A.tryk(A.fokusKnap('dag-4'));
  A.tryk(A.fokusKnap('dag-4-plus'));
  const foer = planA();
  assert.deepEqual(urort(foer, [4]).dage[4], { ...foer.dage[4], n: foer.dage[4].n + 1 });
});

test('7f. H1 husstanden: «Gem» rører ingen dag, og «Brug på hele ugen» skifter kun antallet på alle 7', async () => {
  await paaEngelsk('#/voksen/husstand');
  A.tryk(A.fokusKnap('voksne-plus'));
  A.tryk(A.fokusKnap('gem'));
  urort(planA());
  familieUrort(['voksne']);
  await paaEngelsk('#/voksen/husstand');
  A.tryk(A.fokusKnap('voksne-plus'));
  A.tryk(A.fokusKnap('hele-ugen'));
  assert.deepEqual(uge().dage, planA().dage.map((d) => ({ ...d, n: 4 })), '3 voksne og 1 barn er 4 portioner');
  familieUrort(['voksne']);
});

test('7g. H1 «Mere»: portioner til nye retter og retter pr. barn rører ingen dag', async () => {
  await paaEngelsk('#/voksen/mere');
  A.tryk(A.fokusKnap('plan-n-plus'));
  A.tryk(A.fokusKnap('pr-barn-2'));
  const nu = urort(planA());
  assert.deepEqual([nu.n, nu.prBarn], [5, 2]);
});

test('7h. H1 børnenes valg: retten kommer på den frie dag, og de andre 6 dage og udvalget står uændret', async () => {
  const foer = planA();
  foer.dage = foer.dage.map((d, i) => (i === 5 ? null : { ...d, af: 'bo' }));
  await paaEngelsk('#/uge/vaelg/rosa', { uge: foer });
  const ret = A.find('.ret-kort').dataset.ret;
  assert.ok(OVERSAT.includes(ret), 'børnene vælger mellem de oversatte retter på engelsk: ' + ret);
  A.tryk('.ret-kort');
  A.tryk('.naeste');
  // De optagede dage er optaget for børnene, også når retten kun findes på dansk
  assert.equal(A.alle('.dag-brik.optaget').length, 6);
  A.tryk(A.fokusKnap('dag-5'));
  A.tryk('.naeste');
  assert.deepEqual(urort(foer, [5]).dage[5], { ret, af: 'rosa', n: 4 });
  familieUrort();
});

test('7i. H1 udvalget: ét «Med» lægger én ret til, og de 3 danske bliver (i udvalget, kataloget og «Fyld op»)', async () => {
  const [a] = OVERSAT_UGE;
  for (const side of ['udvalg', 'katalog']) {
    await paaEngelsk('#/voksen/' + side);
    A.tryk(A.fokusKnap('ret-' + a));
    assert.deepEqual(familie().udvalg.ids, [...familieA().udvalg.ids, a], side);
    familieUrort(['udvalg']);
    urort(planA());
  }
  await paaEngelsk('#/voksen/udvalg');
  A.tryk(A.fokusKnap('fyld-op'));
  assert.deepEqual(familie().udvalg.ids.slice(0, 3), familieA().udvalg.ids);
  assert.equal(familie().udvalg.ids.length, 7, '3 + 4 nye');
  assert.ok(familie().udvalg.ids.slice(3).every((id) => OVERSAT.includes(id)), 'kun retter, man kan se, fyldes op');
});

test('7j. udvalget på engelsk: de danske retter i det kan ses og tages ud igen, og et fuldt udvalg er fuldt', async () => {
  await paaEngelsk('#/voksen/udvalg');
  assert.ok(A.tekster().some((t) => t.includes('3 of 24 picked')));
  A.tryk(A.fokusKnap('ret-' + KUN_DANSK[1]));
  assert.deepEqual(familie().udvalg.ids, [KUN_DANSK[0], KUN_DANSK[2]]);
  const fuld = { ...familieA(), udvalg: { ids: KUN_DANSK.slice(0, 24), rettet: '2026-12-01' } };
  await paaEngelsk('#/voksen/katalog', { familie: fuld });
  A.tryk(A.fokusKnap('ret-' + OVERSAT_UGE[0]));
  assert.deepEqual(familie(), fuld, 'intet gemt: udvalget er fuldt');
});

test('7k. H1 favoritter og «lavet»: et hjerte og en færdig ret lægges til, og resten bliver', async () => {
  const [a] = OVERSAT_UGE;
  await paaEngelsk('#/voksen/favoritter');
  A.tryk(A.fokusKnap('fav-' + a));
  assert.deepEqual(familie().favoritter, [...familieA().favoritter, a]);
  familieUrort(['favoritter']);
  A.tryk(A.fokusKnap('fav-' + KUN_DANSK[2]));
  assert.deepEqual(familie().favoritter, [KUN_DANSK[3], KUN_DANSK[4], a], 'en dansk favorit kan også fjernes på engelsk');
  // Færdig-skærmen: «lavet» og hjertet
  // (fra det sidste trin: først da tæller retten som lavet)
  const trin = (id) => json('opskrifter/' + id + '.json').recipeInstructions;
  const b = OVERSAT.find((id) => !trin(id).at(-1).tumbi.voksen);
  await paaEngelsk('#/ret/' + b + '/trin/' + trin(b).length);
  A.tryk('.naeste');
  A.tryk('.hjerte-knap');
  assert.deepEqual(Object.keys(familie().lavet).sort(), [b, KUN_DANSK[0]].sort());
  assert.deepEqual(familie().favoritter, [...familieA().favoritter, b]);
  familieUrort(['favoritter', 'lavet']);
});

test('7l. H1 «Mere grønt i maden» og et ugelink gemmer uden at tabe noget', async () => {
  await paaEngelsk('#/voksen/mere');
  A.tryk(A.fokusKnap('groent'));
  assert.equal(familie().mereGroent, true);
  familieUrort(['mereGroent']);
  urort(planA());
  // Et link med 7 danske retter bliver til 7 dage
  const dage = KUN_DANSK.slice(7, 14).map((ret) => ({ ret, n: 3 }));
  await paaEngelsk('#/voksen/brug/' + kod(planMandag(), dage));
  A.tryk(A.fokusKnap('brug'));
  assert.deepEqual(uge().dage, dage.map((d) => ({ ret: d.ret, af: 'bo', n: 3 })));
  familieUrort();
});

test('7m. H1 en ret, der er taget ud af kogebogen: dagen bliver stående på begge sprog, og skærmene kan stadig vises', async () => {
  const foer = planA();
  foer.dage[0] = { ret: 'findes-ikke-mere', af: 'bo', n: 3 };
  foer.dage[4] = null;
  for (const s of ['da', 'en']) {
    await A.start('#/voksen', { 'kog-enhed-v1': { ...enhedA(), sprog: s }, 'kog-uge-v1': foer, 'kog-familie-v1': familieA() });
    for (const hash of ['#/voksen', '#/', '#/voksen/dag/1', '#/voksen/mere', '#/uge/vaelg', '#/uge/vaelg/bo', '#/indkoeb', '#/voksen/husstand']) {
      A.gaaTil(hash);
      assert.ok(A.find('h1'), s + ' ' + hash);
    }
    A.gaaTil('#/voksen');
    A.tryk(A.fokusKnap('dag-2'));
    A.tryk(A.fokusKnap('dag-2-fjern'));
    assert.equal(urort(foer, [2]).dage[2], null, s);
  }
});

test('8a. en planlagt ret uden engelsk udgave står med sit danske navn og «Only in Danish», og pladsen er optaget', async () => {
  const uge7 = planA();
  uge7.dage[6] = { ret: OVERSAT_UGE[0], af: 'bo', n: 4 };
  await paaEngelsk('#/voksen', { uge: uge7 });
  const dage = A.alle('.voksen-dag');
  assert.equal(dage.length, 7);
  assert.equal(A.alle('.voksen-dag-tom').length, 0);
  dage.slice(0, 6).forEach((d, i) => {
    assert.equal(d.querySelector('.voksen-dag-ret-navn').textContent, danskNavn(KUN_DANSK[i]));
    assert.match(d.textContent, /Only in Danish/, 'dag ' + (i + 1));
  });
  assert.doesNotMatch(dage[6].textContent, /Only in Danish/, 'en oversat ret har intet mærke');
  // Børnenes forside: ugebåndet har alle dage (næste eller denne uge)
  A.gaaTil('#/');
  assert.equal(A.alle('.uge-ret').length, 7);
  assert.equal(A.alle('.uge-ret').filter((b) => /Only in Danish/.test(b.getAttribute('aria-label'))).length, 6);
});

test('8b. på dansk står «Kun på dansk» ingen steder', async () => {
  await A.start('#/voksen', { 'kog-enhed-v1': enhedA(), 'kog-uge-v1': planA(), 'kog-familie-v1': familieA() });
  for (const hash of ['#/voksen', '#/', '#/voksen/udvalg', '#/voksen/favoritter', '#/ret/' + KUN_DANSK[0]]) {
    A.gaaTil(hash);
    assert.ok(!A.tekster().some((t) => /Kun på dansk|Only in Danish/.test(t)), hash);
  }
});

test('8c. listerne på engelsk viser stadig kun de oversatte retter: grupperne, søgningen, kataloget og vælg-tilstanden', async () => {
  await paaEngelsk('#/voksen/katalog', { familie: { v: 1 } });
  const raekker = () => A.alle('.voksen-raekke').map((r) => r.dataset.ret).sort();
  assert.deepEqual(raekker(), [...OVERSAT].sort());
  A.gaaTil('#/voksen/dag/1');
  assert.deepEqual(raekker(), [...OVERSAT_UGE].sort());
  A.gaaTil('#/voksen/udvalg');
  assert.deepEqual(raekker(), [...OVERSAT_UGE].sort());
  A.gaaTil('#/voksen/favoritter');
  assert.deepEqual(raekker(), [...OVERSAT].sort());
});

test('8d. retten åbnes på dansk med linjen «Only in Danish», og stemmen er dansk', async () => {
  const [a] = KUN_DANSK;
  await paaEngelsk('#/ret/' + a);
  assert.equal(A.find('h1 .sr-kun').textContent, rent(danskNavn(a)));
  assert.ok(A.tekster(A.find('.voksen-linjer')).some((t) => t.includes('Only in Danish')));
  A.gaaTil('#/ret/' + a + '/trin/1');
  assert.equal(A.find('h1').textContent, json('opskrifter/' + a + '.json').recipeInstructions[0].text);
  A.sagt.length = 0;
  A.tryk('.laes-op');
  assert.equal(A.sagt.length, 1);
  assert.ok(A.sagt[0].fil === a + '/1.mp3' || A.sagt[0].lang === 'da-DK', JSON.stringify(A.sagt[0]));
  A.gaaTil('#/ret/' + OVERSAT[0]);
  assert.ok(!A.tekster().some((t) => t.includes('Only in Danish')));
});

test('9a. M1 indkøbslisten på engelsk har alle dages varer, som på dansk, og de hedder noget på engelsk', async () => {
  await A.start('#/voksen', { 'kog-enhed-v1': enhedA(), 'kog-uge-v1': planA(), 'kog-familie-v1': familieA() });
  A.tryk(A.fokusKnap('indkoeb'));
  const dansk = A.gemt('kog-liste-v1');
  assert.ok(dansk.varer.length > 20);
  await paaEngelsk('#/voksen');
  assert.ok(!A.tekster().some((t) => /missing from the list/.test(t)));
  A.tryk(A.fokusKnap('indkoeb'));
  const engelsk = A.gemt('kog-liste-v1');
  assert.deepEqual(engelsk.varer, dansk.varer);
  assert.equal(engelsk.kode, dansk.kode);
  assert.equal(A.alle('.ret-link').length, 7, 'ugens retter står alle under listen');
  for (const e of A.alle('.vare .vare-navn')) assert.doesNotMatch(e.textContent, /[æøåÆØÅ]/);
});

test('9b. M1 ugeprintet på engelsk har alle 7 retter og ingen «Free evening»; en tom dag er fri', async () => {
  const { printUge } = await import('../js/print-uge.js');
  const print = async (plan, hent = null) => {
    await paaEngelsk('#/voksen', { uge: plan, hent });
    const ark = A.lavEl('main');
    await printUge({ ark, printKnap: A.lavEl('button'), tilbage: A.lavEl('a'), besked() {} });
    return ark;
  };
  let ark = await print(planA());
  assert.deepEqual(ark.querySelectorAll('.uge-ret-navn').map((e) => e.textContent), planA().dage.map((d) => danskNavn(d.ret)));
  assert.equal(ark.querySelectorAll('.uge-ret').filter((e) => /Only in Danish/.test(e.textContent)).length, 7);
  assert.doesNotMatch(ark.textContent, /Free evening|missing from the list/);
  const antal = grupper(saml(planA().dage.map((d) => ({ ret: json('opskrifter/' + d.ret + '.json'), n: d.n })))).reduce((s, g) => s + g.varer.length, 0);
  assert.equal(ark.querySelectorAll('.vare-navn').length, antal, 'alle varer fra de 7 dage');
  const medFri = planA();
  medFri.dage[3] = null;
  ark = await print(medFri);
  assert.equal(ark.querySelectorAll('.uge-ret-navn').filter((e) => e.textContent === 'Free evening').length, 1);
  // Retten findes ikke i kogebogen længere: dagen er ikke fri, og advarslen tæller den
  const ukendt = planA();
  ukendt.dage[1] = { ret: 'findes-ikke-mere', af: 'bo', n: 2 };
  ukendt.dage[2] = { ret: 'heller-ikke', af: 'bo', n: 2 };
  ark = await print(ukendt);
  assert.doesNotMatch(ark.textContent, /Free evening/);
  assert.match(ark.querySelector('.liste-note').textContent, /^2 days are missing from the list/);
});

test('9c. M1 et ugelink med retter, der kun findes på dansk, vises med dem og meldes kun som «den samme», når det er det', async () => {
  const dage = planA().dage.map((d) => ({ ret: d.ret, n: d.n }));
  await paaEngelsk('#/voksen/brug/' + kod(planMandag(), dage));
  assert.equal(A.find('h1').textContent, 'The meal plan is already the same');
  const andre = KUN_DANSK.slice(7, 14).map((ret) => ({ ret, n: 4 }));
  A.gaaTil('#/voksen/brug/' + kod(planMandag(), andre));
  assert.equal(A.find('h1').textContent, 'Use as meal plan?');
  assert.deepEqual(A.alle('.voksen-dag-ret-navn').map((e) => e.textContent), andre.map((d) => danskNavn(d.ret)));
  assert.equal(A.alle('.brug-dag').filter((e) => /Only in Danish/.test(e.textContent)).length, 7);
  // En tom plan er ikke «den samme» som et link med danske retter
  const tom = { ...planA(), dage: [null, null, null, null, null, null, null] };
  await paaEngelsk('#/voksen/brug/' + kod(planMandag(), andre), { uge: tom });
  assert.equal(A.find('h1').textContent, 'Use as meal plan?');
});

test('10a. M2 en oversættelse med et andet antal trin (eller en, der ikke kan hentes): retten åbnes på dansk', async () => {
  const [a, b] = OVERSAT_UGE;
  const en = json('opskrifter/en/' + a + '.json');
  const hent = (sti) => {
    if (sti === 'opskrifter/en/' + a + '.json') return { ...en, recipeInstructions: en.recipeInstructions.slice(1) };
    if (sti === 'opskrifter/en/' + b + '.json') return new Error('ingen forbindelse');
    return undefined;
  };
  await paaEngelsk('#/ret/' + a, { hent });
  for (const id of [a, b]) {
    A.gaaTil('#/ret/' + id);
    assert.equal(A.find('h1 .sr-kun').textContent, rent(danskNavn(id)));
    assert.ok(A.tekster(A.find('.voksen-linjer')).some((t) => t.includes('Only in Danish')), id);
    A.gaaTil('#/ret/' + id + '/trin/1');
    assert.equal(A.find('h1').textContent, json('opskrifter/' + id + '.json').recipeInstructions[0].text);
  }
  // Kan den danske ret selv ikke hentes, er det stadig en fejl med «Prøv igen»
  await paaEngelsk('#/ret/' + a, { hent: (sti) => (sti === 'opskrifter/' + a + '.json' ? new Error('ingen forbindelse') : undefined) });
  assert.equal(A.find('h1').textContent, 'The recipe could not be loaded');
});

test('10b. på engelsk spørges der ikke efter oversættelser, der ikke findes', async () => {
  await paaEngelsk();
  const engelske = A.hentet.filter((s) => s.startsWith('opskrifter/en/')).map((s) => s.slice('opskrifter/en/'.length, -'.json'.length));
  assert.deepEqual(engelske.sort(), ['index', ...OVERSAT].sort());
});

test('11. L1 en timer på en ret uden oversættelse kan stoppes på engelsk', async () => {
  const id = KUN_DANSK.find((x) => json('opskrifter/' + x + '.json').recipeInstructions.some((s) => s.tumbi.timer_sek));
  const nr = json('opskrifter/' + id + '.json').recipeInstructions.findIndex((s) => s.tumbi.timer_sek) + 1;
  const nu = Date.now();
  await paaEngelsk('#/', { mere: { 'kog-v1': { v: 1, sidste: null, timer: { ret: id, nr, start: nu, slut: nu + 600000, sek: 600 } } } });
  A.tryk('.pille');
  assert.equal(location.hash, '#/ret/' + id + '/trin/' + nr);
  A.tryk(A.alle('button').find((b) => b.getAttribute('aria-label') === 'Stop the timer'));
  assert.equal(A.gemt('kog-v1').timer, null);
});

// L2: hver skærm tegnes på engelsk, og ingen tekst (heller ikke navnene til skærmlæseren) må være dansk. Retternes egne
// danske navne og de to sprogs navne er undtaget
const TILLADT = /Sprog · Language|Dansk|Tumbi|Røst/g;
const DANSK = /[æøåÆØÅ«»]|\d,\d|(?<![\p{L}-])(?:voksen|voksne|barn|portioner|retter|ret|vare|varer|uge|og|til|ikke|dag|hver|mad|højst|kun)(?![\p{L}-])/u;
function danskeTekster(e) {
  const navne = [...KUN_DANSK, ...OVERSAT].map((id) => rent(danskNavn(id))).sort((a, b) => b.length - a.length);
  return A.tekster(e).map((t) => navne.reduce((s, n) => s.replaceAll(n, ''), rent(t)).replace(TILLADT, '')).filter((t) => DANSK.test(t));
}

test('12. L2 ingen dansk tekst på skærmene på engelsk', async () => {
  assert.ok(DANSK.test('0,7 voksen') && DANSK.test('4 portioner') && !DANSK.test('0.7 grown-up') && !DANSK.test('1 portion'), 'testens eget mønster');
  const uge7 = planA();
  uge7.dage = uge7.dage.map((d, i) => (i === 6 ? null : i % 2 ? d : { ...d, ret: OVERSAT_UGE[i / 2] }));
  const [a] = OVERSAT_UGE;
  await paaEngelsk('#/voksen', { uge: uge7 });
  for (const hash of ['#/', '#/soeg', '#/gruppe/kylling', '#/gruppe/favoritter', '#/ret/' + a, '#/ret/' + a + '/trin/1', '#/ret/' + a + '/faerdig', '#/voksen',
    '#/voksen/mere', '#/voksen/husstand', '#/voksen/udvalg', '#/voksen/favoritter', '#/voksen/katalog', '#/voksen/dag/1', '#/voksen/dag/9', '#/voksen/brug/x',
    '#/voksen/brug/' + kod(planMandag(), uge7.dage.map((d) => d && { ret: d.ret, n: 1 })), '#/uge/vaelg', '#/uge/vaelg/bo', '#/hent/x',
    '#/hent/' + kod(planMandag(), uge7.dage.map((d) => d && { ret: d.ret, n: 2 })), '#/indkoeb', '#/ret/findes-ikke']) {
    A.gaaTil(hash);
    assert.deepEqual(danskeTekster(), [], hash);
  }
  A.gaaTil('#/voksen');
  A.tryk(A.fokusKnap('dag-0'));
  assert.deepEqual(danskeTekster(), [], 'arket under en dag');
  assert.ok(A.tekster().some((t) => rent(t) === '2 portions'), 'portionerne på forsiden');
  A.gaaTil('#/voksen/husstand');
  assert.deepEqual(A.alle('.valg').map((b) => [b.textContent, b.getAttribute('aria-label')]), [['0.5', '0.5 grown-up'], ['0.7', '0.7 grown-up'], ['1', '1 grown-up']]);
  assert.equal(A.find('.husstand-enhed').textContent, 'grown-up');
});

test('12b. husstanden på dansk er, som den var: «0,7 voksen»', async () => {
  await A.start('#/voksen/husstand', { 'kog-enhed-v1': enhedA() });
  assert.deepEqual(A.alle('.valg').map((b) => [b.textContent, b.getAttribute('aria-label')]), [['0,5', '0,5 voksen'], ['0,7', '0,7 voksen'], ['1', '1 voksen']]);
  assert.equal(A.find('.husstand-enhed').textContent, 'voksen');
});

test('13. L3 kun den danske fod tilskriver Røst stemmen', async () => {
  await A.start('#/', {});
  assert.match(A.find('.forside-fod').textContent, /Røst/);
  await paaEngelsk('#/');
  assert.equal(A.find('.forside-fod').textContent, 'The voice is a computer voice.');
  for (const [k, v] of Object.entries(EN)) if (/Røst/.test(k)) assert.doesNotMatch(v, /Røst|Alexandra/, k);
  saetSprog('da');
});

// ---------- UI-reviewet af v20, 26-12-2026 ----------

test('13b. M4 et kolon står aldrig klos op ad det næste på de engelske skærme, heller ikke i trinnets note', async () => {
  const klos = () => [...A.alle('p'), ...A.alle('h1'), ...A.alle('h2'), ...A.alle('button'), ...A.alle('li')]
    .flatMap((e) => [e.textContent, e.getAttribute('aria-label') ?? '']).filter((t) => /[A-Za-z]:[^\s\d]/.test(t));
  const [b] = OVERSAT_UGE;
  const trin = json('opskrifter/' + b + '.json').recipeInstructions;
  const nr = trin.findIndex((s) => s.tumbi.note) + 1;
  await paaEngelsk('#/ret/' + b + '/trin/' + nr);
  assert.match(A.find('.note').textContent, /^For the grown-up: \S/);
  for (const hash of ['#/', '#/ret/' + b, ...trin.map((s, i) => '#/ret/' + b + '/trin/' + (i + 1)), '#/voksen', '#/voksen/mere', '#/voksen/udvalg', '#/voksen/katalog', '#/voksen/husstand',
    '#/voksen/favoritter', '#/voksen/dag/3', '#/uge/vaelg', '#/uge/vaelg/bo', '#/hent/' + kod(planMandag(), planA().dage.map((d) => ({ ret: d.ret, n: d.n }))), '#/indkoeb']) {
    A.gaaTil(hash);
    assert.deepEqual(klos(), [], hash);
  }
});

// Udvalgets tal på alle skærme, og de korte linjer under dem
const VAEK = 'findes-ikke-mere'; // en ret, der er taget ud af kogebogen
const udvalgMed = (ids) => ({ ...familieA(), udvalg: { ids, rettet: '2026-12-01' } });
const medUdvalg = (s, side, ids) => A.start('#/voksen/' + side, { 'kog-enhed-v1': { ...enhedA(), sprog: s }, 'kog-familie-v1': udvalgMed(ids) });
const mereStatus = () => rent(A.find(A.fokusKnap('udvalg')).querySelector('.voksen-punkt-status').textContent);
const linjer = () => A.alle('.voksen-hjaelp').map((e) => rent(e.textContent));
const ANDRE = { da: 'Børnene får andre retter imens.', en: 'The children get other English dishes for now.' };
const VAEK_LINJE = { da: '1 ret findes ikke mere', en: '1 dish no longer exists' };

test('22. M1 på engelsk siger udvalget, hvor mange af de valgte børnene ser nu, og hvor mange der kun er på dansk', async () => {
  const [a] = OVERSAT_UGE;
  const valgte = [KUN_DANSK[0], KUN_DANSK[1], VAEK];
  await medUdvalg('en', 'udvalg', valgte);
  assert.equal(A.find('.udvalg-tal').textContent, '2 of 24 picked · Only in Danish: 2', 'ikke «see 0 now»: linjen under siger, at de får andre retter');
  assert.equal(A.alle('.voksen-raekke.valgt').length, 2, 'tallet er de rækker, der er valgt');
  assert.ok(linjer().includes(ANDRE.en));
  A.gaaTil('#/voksen/katalog');
  assert.equal(A.find('.voksen-undertitel').textContent, 'This week’s selection: 2 of 24 · Only in Danish: 2');
  assert.ok(linjer().some((t) => t.endsWith(ANDRE.en)) && !linjer().some((t) => t.includes('only choose from')));
  A.gaaTil('#/voksen/mere');
  assert.equal(mereStatus(), '2 of 24 picked · Only in Danish: 2. ' + ANDRE.en);
  A.gaaTil('#/uge/vaelg/bo');
  assert.ok(A.alle('.ret-kort').length > 0 && A.alle('.ret-kort').every((k) => OVERSAT.includes(k.dataset.ret)), 'børnene får andre retter på engelsk');
  // Én oversat ret mere: den, og kun den, ser børnene
  A.gaaTil('#/voksen/udvalg');
  A.tryk(A.fokusKnap('ret-' + a));
  assert.equal(A.find('.udvalg-tal').textContent, '3 of 24 picked · The children see 1 now · Only in Danish: 2');
  assert.ok(!linjer().includes(ANDRE.en));
  A.gaaTil('#/voksen/mere');
  assert.equal(mereStatus(), '1 dish to choose from · Only in Danish: 2');
  A.gaaTil('#/uge/vaelg/bo');
  assert.deepEqual(A.alle('.ret-kort').map((k) => k.dataset.ret), [a]);
  assert.deepEqual(familie().udvalg.ids, [...valgte, a], 'intet er slettet');
  // Kun oversatte retter: tallet alene
  await medUdvalg('en', 'udvalg', OVERSAT_UGE.slice(0, 2));
  assert.equal(A.find('.udvalg-tal').textContent, '2 of 24 picked');
  // På dansk ser børnene alle de valgte
  await medUdvalg('da', 'udvalg', [...valgte, a]);
  assert.equal(A.find('.udvalg-tal').textContent, '3 af 24 valgt');
  assert.ok(!linjer().includes(ANDRE.da));
  A.gaaTil('#/voksen/katalog');
  assert.equal(A.find('.voksen-undertitel').textContent, 'Ugens udvalg: 3 af 24');
  A.gaaTil('#/voksen/mere');
  assert.equal(mereStatus(), '3 retter at vælge mellem');
});

test('22b. L1 en ret, der ikke findes mere, tæller ikke med i «x af 24», men siges og bliver gemt, og udvalget kan fjernes', async () => {
  const [a] = OVERSAT_UGE;
  for (const [s, nul, en, mere] of [['da', '0 af 24 valgt', '1 af 24 valgt', '0 af 24 valgt. '], ['en', '0 of 24 picked', '1 of 24 picked', '0 of 24 picked. ']]) {
    await medUdvalg(s, 'udvalg', [VAEK]);
    assert.equal(A.find('.udvalg-tal').textContent, nul);
    assert.deepEqual(linjer().slice(1), [VAEK_LINJE[s], ANDRE[s]], s + ': begge linjer under tallet');
    assert.ok(A.find(A.fokusKnap('alle-retter')), s + ': «Fjern udvalget» står der');
    A.gaaTil('#/voksen/mere');
    assert.equal(mereStatus(), mere + ANDRE[s]);
    A.gaaTil('#/voksen/katalog');
    assert.ok(A.find('.voksen-undertitel').textContent.includes(nul.replace(/ (valgt|picked)$/, '')), s + ': kataloget');
    assert.ok(linjer().includes(VAEK_LINJE[s]), s + ': kataloget siger, hvorfor tallet er lavere');
    A.gaaTil('#/voksen/udvalg');
    A.tryk(A.fokusKnap('ret-' + a));
    assert.equal(A.find('.udvalg-tal').textContent, en);
    assert.deepEqual(linjer().slice(1), [VAEK_LINJE[s]]);
    assert.deepEqual(familie().udvalg.ids, [VAEK, a], s + ': stadig gemt');
  }
  // Uden udvalg: hverken knappen eller linjerne
  await A.start('#/voksen/udvalg', { 'kog-enhed-v1': enhedA(), 'kog-familie-v1': { ...familieA(), udvalg: null } });
  assert.equal(A.find(A.fokusKnap('alle-retter')), null);
  assert.equal(linjer().length, 1);
  // Fuldt med to, der ikke findes mere: tallet er 22, og beskeden siger, hvorfor der ikke er plads
  await medUdvalg('da', 'udvalg', [...UGE_RETTER.filter((id) => id !== a).slice(0, 22), VAEK, VAEK + '-2']);
  assert.equal(A.find('.udvalg-tal').textContent, '22 af 24 valgt');
  A.gaaTil('#/voksen/katalog');
  assert.ok(linjer().includes('2 retter findes ikke mere'));
  await medUdvalg('da', 'katalog', [a]);
  assert.ok(!linjer().some((t) => t.includes('findes ikke mere')), 'linjen står kun, når en ret er væk');
  await medUdvalg('da', 'udvalg', [...UGE_RETTER.filter((id) => id !== a).slice(0, 22), VAEK, VAEK + '-2']);
  A.tryk(A.fokusKnap('ret-' + a));
  assert.equal(A.find('.voksen-raekke .uge-besked').textContent, 'Udvalget er fuldt: højst 24 retter. Fjern en ret først. 2 retter findes ikke mere (tæller stadig med).');
  A.tryk(A.fokusKnap('fyld-op'));
  assert.equal(A.find('.uge-besked').textContent, 'Udvalget er fuldt: højst 24 retter. 2 retter findes ikke mere (tæller stadig med).');
  saetSprog('da');
});

// Den danske ret åbnes, fordi oversættelsen ikke kunne hentes, og tegnes om, når den kommer. Det falske DOM har intet layout:
// ingredienserne får her tre pr. række à 192 px fra 577 (dansk, med linjen «Only in Danish») eller 547 px (engelsk)
test('23. M2 når retten tegnes om med oversættelsen, bliver fokus og den ingrediens, man ser på, hvor de er', async () => {
  const [b] = OVERSAT_UGE;
  const antal = json('opskrifter/' + b + '.json').recipeIngredient.length;
  const top = (e) => {
    const i = A.alle('.ingr').indexOf(e);
    return i < 0 ? 0 : (A.find('h1 .sr-kun').textContent === rent(danskNavn(b)) ? 577 : 547) + 192 * Math.floor(i / 3) - window.scrollY;
  };
  const { createElement } = document;
  const { scrollTo } = window;
  document.createElement = (tag) => Object.assign(createElement(tag), { getBoundingClientRect() { return { top: top(this) }; } });
  window.scrollTo = (x, y) => { window.scrollY = y; };
  window.innerHeight = 844;
  // Åbner retten på dansk, gør noget og venter på oversættelsen
  const omtegn = async (goer) => {
    let nede = true;
    await paaEngelsk('#/', { hent: (sti) => (nede && sti === 'opskrifter/en/' + b + '.json' ? new Error('ingen forbindelse') : undefined) });
    nede = false;
    A.gaaTil('#/ret/' + b);
    goer();
    await A.ventPaaHentning();
    assert.equal(A.find('h1 .sr-kun').textContent, rent(json('opskrifter/en/' + b + '.json').name), 'tegnet om på engelsk');
  };
  const nr = antal - 1;
  try {
    let foer;
    await omtegn(() => { window.scrollY = 300; A.alle('.ingr')[nr].focus(); foer = top(A.alle('.ingr')[nr]); });
    assert.equal(A.alle('.ingr').indexOf(document.activeElement), nr, 'fokus er på den samme ingrediens');
    assert.equal(top(A.alle('.ingr')[nr]), foer, 'og den står, hvor den stod');
    assert.equal(window.scrollY, 270);
    // Fokus på overskriften, som når retten lige er åbnet: den øverste ingrediens, man ser, bliver stående
    await omtegn(() => { window.scrollY = 600; });
    assert.equal(document.activeElement, A.find('h1'));
    assert.equal(window.scrollY, 570);
    // Ikke rullet: retten står stadig øverst
    await omtegn(() => {});
    assert.equal(window.scrollY, 0);
  } finally {
    document.createElement = createElement;
    window.scrollTo = scrollTo;
    window.scrollY = 0;
    delete window.innerHeight;
    saetSprog('da');
  }
});

// ---------- Andet review af v20, 26-12-2026 ----------

const TOM_UGE = [null, null, null, null, null, null, null];
const EN_INDEX = 'opskrifter/en/index.json';

test('14. en ingrediens regnet om til husstanden siges på rettens sprog, ikke på appens', async () => {
  const valg = { uge: { ...planA(), dage: TOM_UGE }, familie: { ...familieA(), voksne: 4, boern: 2 } };
  for (const [id, lang] of [['koedsovs', 'da-DK'], [OVERSAT_UGE.find((x) => json('opskrifter/' + x + '.json').tumbi.portioner), 'en-GB']]) {
    await paaEngelsk('#/ret/' + id, valg);
    const b = A.alle('.ingr').find((x) => x.querySelector('.skaleret'));
    assert.ok(b, id + ' har ingen ingrediens, der er regnet om');
    A.sagt.length = 0;
    A.tryk(b);
    assert.deepEqual(A.sagt.map((s) => s.lang), [lang], id + ': ' + JSON.stringify(A.sagt));
  }
});

test('15. en ret, der kun findes på dansk, har lang="da" på navnet, ingredienserne og trinene; ellers står der intet', async () => {
  const [a] = KUN_DANSK;
  const [b] = OVERSAT_UGE;
  // Et trin med note, uden forklaringen fra v21 (noten står under teksten) eller med den (boksen «Til den voksne»)
  const medNote = (id, goer = false) => json('opskrifter/' + id + '.json').recipeInstructions.findIndex((s) => s.tumbi.note && Boolean(s.tumbi.goer && s.tumbi.brug) === goer && (goer || !s.tumbi.goer)) + 1;
  const plan = planA();
  plan.dage[6] = { ret: b, af: 'bo', n: 4 };
  const link = kod(planMandag(), plan.dage.map((d) => ({ ret: d.ret, n: d.n })));
  const lang = (sel) => A.alle(sel).map((e) => e.getAttribute('lang'));
  const seks = ['da', 'da', 'da', 'da', 'da', 'da', null]; // ugens seks danske dage og den oversatte søndag
  await paaEngelsk('#/ret/' + a, { uge: plan });
  assert.deepEqual(lang('h1 span'), ['da', 'da'], 'navnet, man ser, og navnet til skærmlæseren');
  assert.ok(A.alle('.ingr').length > 3 && lang('.ingr').every((l) => l === 'da'), 'ingredienserne');
  A.gaaTil('#/ret/' + a + '/trin/' + medNote(a));
  assert.deepEqual([...lang('h1'), ...lang('.note'), ...lang('.note-hvem')], ['da', 'da', 'en-GB'], 'trinnet og noten, men ikke «For the grown-up»');
  A.gaaTil('#/ret/' + a + '/trin/' + medNote(a, true));
  assert.deepEqual([...lang('h1'), ...lang('.sker'), ...lang('.voksen-noter p'), ...lang('.goer'), ...lang('.note-hvem')], ['da', 'da', null, 'da', 'da', 'en-GB'], 'v21: barnets sætning, noten og punkterne, men ikke appens egen linje om portionerne');
  assert.ok(lang('.symbol').length && lang('.symbol').every((l) => l === 'da'), 'v21: symbolerne');
  A.gaaTil('#/');
  assert.deepEqual(lang('.uge-ret'), seks, 'ugebåndet');
  assert.ok([...A.alle('.uge-dagnavn'), ...A.alle('.uge-naar')].filter((e) => e.getAttribute('lang') === 'en-GB').length >= 6, 'dagen er på engelsk');
  A.gaaTil('#/voksen');
  assert.deepEqual(lang('.voksen-dag-ret-navn'), seks, 'voksendelens forside');
  A.gaaTil('#/voksen/brug/' + link);
  assert.deepEqual(lang('.voksen-dag-ret-navn'), seks, 'ugen fra et link');
  A.gaaTil('#/hent/' + link);
  assert.deepEqual(lang('.ret-link .vare-navn'), seks, 'ugens retter under indkøbslisten');
  A.gaaTil('#/voksen/udvalg');
  for (const r of A.alle('.voksen-raekke')) {
    assert.equal(r.querySelector('.voksen-raekke-navn').getAttribute('lang'), KUN_DANSK.includes(r.dataset.ret) ? 'da' : null, r.dataset.ret);
  }
  // En oversat ret på engelsk, og alt på dansk: intet lang
  for (const hash of ['#/ret/' + b, '#/ret/' + b + '/trin/' + medNote(b)]) {
    A.gaaTil(hash);
    assert.equal(A.alle('[lang]').length, 0, hash);
  }
  await A.start('#/', { 'kog-enhed-v1': enhedA(), 'kog-uge-v1': plan, 'kog-familie-v1': familieA() });
  for (const hash of ['#/', '#/voksen', '#/voksen/udvalg', '#/ret/' + a, '#/ret/' + a + '/trin/' + medNote(a), '#/ret/' + a + '/trin/' + medNote(a, true)]) {
    A.gaaTil(hash);
    assert.equal(A.alle('[lang]').length, 0, 'dansk ' + hash);
  }
});

test('16. kun opskrifter/en/index.json må mangle: alle retter vises på dansk, og sproget kan skiftes; en fejl i index.json vises', async () => {
  const ingen = new Error('ingen forbindelse');
  for (const svar of [ingen, {}, null]) {
    await paaEngelsk('#/', { uge: { ...planA(), dage: TOM_UGE }, hent: (sti) => (sti === EN_INDEX ? svar : undefined) });
    assert.ok(A.alle('.gruppe-knap').length > 5, 'grupperne står på forsiden');
    A.gaaTil('#/voksen/katalog');
    assert.equal(A.alle('.voksen-raekke').length, json('opskrifter/index.json').grupper.flatMap((g) => g.retter).length, 'alle retter');
    A.gaaTil('#/uge/vaelg/bo');
    const kort = A.alle('.ret-kort .kort-navn');
    assert.ok(kort.length > 0 && kort.every((e) => e.getAttribute('lang') === 'da'), 'børnenes valg har danske navne');
    A.gaaTil('#/ret/' + OVERSAT[0]);
    assert.equal(A.find('h1 .sr-kun').textContent, rent(danskNavn(OVERSAT[0])));
    await A.ventPaaHentning();
    assert.deepEqual([...new Set(A.hentet.filter((s) => s.startsWith('opskrifter/en/')))], [EN_INDEX], 'ingen oversættelse hentes uden listen');
    await A.skiftSprog('da');
    assert.equal(A.find('h1').textContent, 'Mere');
  }
  await A.start('#/', { 'kog-enhed-v1': { ...enhedA(), sprog: 'en' } }, { hent: (sti) => (sti === 'opskrifter/index.json' ? ingen : undefined) });
  assert.ok(A.tekster().includes('The recipes could not be loaded'));
  assert.equal(A.alle('.gruppe-knap').length, 0);
});

test('17. udvalget: en ret, der er taget ud af kogebogen, bliver stående ved «Med», «Fyld op» og et fuldt udvalg', async () => {
  const med = (ids) => ({ ...familieA(), udvalg: { ids, rettet: '2026-12-01' } });
  const start = (s, side, ids) => A.start('#/voksen/' + side, { 'kog-enhed-v1': { ...enhedA(), sprog: s }, 'kog-familie-v1': med(ids) });
  const [a] = OVERSAT_UGE;
  const [k] = KUN_DANSK;
  for (const s of ['da', 'en']) {
    for (const side of ['udvalg', 'katalog']) {
      await start(s, side, [VAEK, k]);
      A.tryk(A.fokusKnap('ret-' + a));
      assert.deepEqual(familie().udvalg.ids, [VAEK, k, a], s + ' ' + side + ': én med');
      A.tryk(A.fokusKnap('ret-' + a));
      assert.deepEqual(familie().udvalg.ids, [VAEK, k], s + ' ' + side + ': og ud igen');
    }
    await start(s, 'udvalg', [VAEK, k]);
    A.tryk(A.fokusKnap('fyld-op'));
    assert.deepEqual(familie().udvalg.ids.slice(0, 2), [VAEK, k], s + ': fyld op');
    assert.equal(familie().udvalg.ids.length, 6, s + ': 2 + 4 nye');
  }
  // Fuldt med den ukendte: «Med» gemmer intet i stedet for at skubbe en ret ud
  const fuldt = [...UGE_RETTER.filter((id) => id !== a).slice(0, 23), VAEK];
  await start('da', 'udvalg', fuldt);
  A.tryk(A.fokusKnap('ret-' + a));
  assert.deepEqual(familie().udvalg.ids, fuldt);
});

test('18. enhedens egen indkøbsliste har ikke «en anden ugeplan», når planen har en ret, der er taget ud af kogebogen', async () => {
  const plan = planA();
  plan.dage[1] = { ret: VAEK, af: 'rosa', n: 3 };
  for (const s of ['da', 'en']) {
    await A.start('#/voksen', { 'kog-enhed-v1': { ...enhedA(), sprog: s }, 'kog-uge-v1': plan, 'kog-familie-v1': familieA() });
    A.tryk(A.fokusKnap('indkoeb'));
    assert.equal(A.alle('.ret-link').length, 6, s);
    A.gaaTil('#/');
    A.gaaTil('#/indkoeb');
    assert.equal(A.find('.brug-kort'), null, s + ': listen er fra enhedens egen plan');
    // En anden plan får stadig kortet
    A.gaaTil('#/voksen');
    A.tryk(A.fokusKnap('dag-2'));
    A.tryk(A.fokusKnap('dag-2-fjern'));
    A.gaaTil('#/indkoeb');
    assert.ok(A.find('.brug-kort'), s + ': planen er ændret, siden listen blev hentet');
  }
});

test('19. en enkelt ret (printet) slår op i opskrifter/en/index.json og henter kun en oversættelse, der findes', async () => {
  await paaEngelsk(); // sætter engelsk og den falske fetch
  const { hentRet } = await import('../js/data.js?print'); // som print.html: ingen hentIndex først
  const [a] = KUN_DANSK;
  const [b] = OVERSAT;
  for (const [id, sprogKode, stier] of [[a, 'da', ['opskrifter/' + a + '.json', EN_INDEX]], [b, 'en', ['opskrifter/' + b + '.json', 'opskrifter/en/' + b + '.json']]]) {
    A.hentet.length = 0;
    assert.equal((await hentRet(id)).sprog, sprogKode);
    assert.deepEqual([...A.hentet].sort(), [...stier].sort());
  }
});

test('20. en oversættelse, der ikke kunne hentes: gruppekortet har mærket, og næste gang retten åbnes, prøves der igen', async () => {
  const [b] = OVERSAT_UGE;
  const gruppe = json('opskrifter/index.json').grupper.find((g) => g.retter.includes(b)).id;
  const enNavn = json('opskrifter/en/' + b + '.json').name;
  const h1 = () => A.find('h1 .sr-kun').textContent;
  const kort = () => A.find('.kort[data-ret="' + b + '"]');
  let nede = true;
  const hent = (sti) => (nede && sti === 'opskrifter/en/' + b + '.json' ? new Error('ingen forbindelse') : undefined);
  await paaEngelsk('#/gruppe/' + gruppe, { hent });
  assert.match(kort().textContent, /Only in Danish/);
  assert.deepEqual(kort().querySelectorAll('[lang="da"]').map((e) => rent(e.textContent)), [rent(danskNavn(b)), rent(danskNavn(b))]);
  // Stadig nede: den danske ret, og fejlen huskes ikke
  A.gaaTil('#/ret/' + b);
  await A.ventPaaHentning();
  assert.equal(h1(), rent(danskNavn(b)));
  // Oppe igen, men barnet er allerede i gang: trinene bliver på dansk, også når oversættelsen er kommet
  nede = false;
  A.gaaTil('#/gruppe/' + gruppe);
  A.gaaTil('#/ret/' + b);
  A.gaaTil('#/ret/' + b + '/trin/1');
  await A.ventPaaHentning();
  A.gaaTil('#/ret/' + b + '/trin/2');
  assert.equal(A.find('h1').textContent, json('opskrifter/' + b + '.json').recipeInstructions[1].text);
  // Næste gang retten åbnes: den danske med det samme, og den engelske, når den er hentet
  A.gaaTil('#/ret/' + b);
  assert.equal(h1(), rent(danskNavn(b)));
  await A.ventPaaHentning();
  assert.equal(h1(), rent(enNavn));
  assert.ok(!A.tekster().some((t) => t.includes('Only in Danish')));
  A.gaaTil('#/gruppe/' + gruppe);
  assert.doesNotMatch(kort().textContent, /Only in Danish/);
  // Nu er den hentet, og den hentes ikke igen
  A.hentet.length = 0;
  A.gaaTil('#/ret/' + b);
  await A.ventPaaHentning();
  assert.deepEqual(A.hentet, []);
});

test('21. «Brug på hele ugen» med en ret, der er taget ud af kogebogen: kun antallet skifter, også på den dag', async () => {
  const foer = planA();
  foer.dage[1] = { ret: VAEK, af: 'rosa', n: 3 };
  foer.dage[4] = null;
  for (const s of ['da', 'en']) {
    await A.start('#/voksen', { 'kog-enhed-v1': { ...enhedA(), sprog: s }, 'kog-uge-v1': foer, 'kog-familie-v1': familieA() });
    A.gaaTil('#/voksen/husstand');
    A.tryk(A.fokusKnap('voksne-plus'));
    A.tryk(A.fokusKnap('hele-ugen'));
    assert.deepEqual(uge().dage, foer.dage.map((d) => d && { ...d, n: 4 }), s);
  }
  saetSprog('da');
});
