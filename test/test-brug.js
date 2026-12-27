// test-brug.js — «Mere forklaring» på trinnene (v21, docs/v21-plan-26-12-2026.md): felterne brug, goer, sker og billede.
//   1. Læsningen (js/model.js): gyldige felter kommer med, ugyldige springes over, og trinnet vises altid
//   2. Trinnets billeder (js/katalog.js): alle har alt-tekst og en tegning
//   3. Mængderne på symbolerne (brugLinje i js/skaler.js), også skaleret, i dele og på engelsk
//   4. Retten med mere grønt (js/groent.js): brug peger på de rigtige linjer efter fletningen
//   5. Sætningerne til barnet (R.sker) og deres lydfiler
//   6. Reglerne for indholdet (vaerktoej/brug-regler.js), også gennem test-opskrifter.js og vaerktoej/tjek-ret.js
// Skærmen (scenen, symbolerne og det store kort) prøves i test-forside.js.
// Kør:  node test/test-brug.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { lavModel } from '../js/model.js';
import { brugLinje, delPaaEngelsk, voksenNoter, skaleretIngrediens } from '../js/skaler.js';
import { TRINBILLEDER, SKER_STANDARD, VERBER, MALET, grafikTrin, grafikVerbum, tegnetTrin, tegnetVerbum } from '../js/katalog.js';
import { trinBillede } from '../js/trinkort.js';
import { medMereGroent } from '../js/groent.js';
import { noegleAf } from '../js/tekst.js';
import * as R from '../js/replikker.js';
import { lavTaleliste, alleRetter } from '../vaerktoej/lav-taleliste.js';
import { trinFeltFejl, laesMaengde } from '../vaerktoej/brug-regler.js';

const ROD = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const laes = (sti) => JSON.parse(fs.readFileSync(path.join(ROD, sti), 'utf8'));
// Retterne med hele forklaringen: hvert trin har goer og sker, og hver ingrediens står på det trin, hvor den kommer i
const EKSEMPLER = ['honninghjerter', 'boller-i-karry', 'koedsovs', 'frikadeller', 'pandekager', 'boller', 'kylling-i-karry', 'kartoffelmos', 'pladepizza', 'vanilje-cupcakes'];

// En lille opdigtet ret: 200 g mel, 1 dl mælk, 2 æg, salt (uden mængde), ½ kg smør og 1 bundt dild (en enhed, ingen kender)
const LINJER = [['200 g', 'hvedemel', 'mel'], ['1 dl', 'mælk', 'maelk'], ['2', 'æg', 'aeg'], ['', 'salt', 'salt'], ['½ kg', 'smør (ca. 2 pakker)', 'smoer'], ['1 bundt', 'dild', 'krydderurter']];
function ret(trin, { portioner } = {}) {
  return {
    name: 'Prøveret',
    recipeIngredient: LINJER.map(([m, n]) => (m + ' ' + n).trim()),
    recipeInstructions: trin.map((t) => ({ '@type': 'HowToStep', text: 'Hæld i.', tumbi: { verbum: 'haelde', ...t } })),
    tumbi: { id: 'proeveret', ingredienser: LINJER.map(([maengde, , ikon]) => ({ ikon, maengde })), ...(portioner ? { portioner, ugeplan: true } : {}) },
  };
}
// Alle linjer brugt i ét trin, så kun det, testen handler om, kan fejle
const ALT = [0, 1, 2, 3, 4, 5].map((i) => ({ i }));
const uden = (...i) => ALT.filter((b) => !i.includes(b.i));

// ---------- 1. Læsningen ----------

test('felterne læses ind på trinnet, og et trin uden dem får tomme værdier', () => {
  const [a, b] = lavModel(ret([{ brug: [{ i: 1, maengde: ' 2 spsk ' }, { i: 0 }], goer: ['Rør godt.'], sker: ' Det bobler. ', billede: 'i-skaal' }, {}])).trin;
  assert.deepEqual([a.brug, a.goer, a.sker, a.billede], [[{ i: 1, maengde: '2 spsk' }, { i: 0, maengde: null }], ['Rør godt.'], 'Det bobler.', 'i-skaal']);
  assert.deepEqual([b.brug, b.goer, b.sker, b.billede], [[], [], '', null]);
});

test('ugyldige værdier springes over og vælter aldrig et trin', () => {
  const skrald = [null, 0, 7, 'tekst', true, {}, [null], [[]], [{}], [{ i: -1 }], [{ i: 6 }], [{ i: 1.5 }], [{ i: '0' }], [{ i: 0, maengde: 3 }], [{ i: 0, maengde: '' }]];
  for (const x of skrald) {
    const [t] = lavModel(ret([{ brug: x, goer: x, sker: typeof x === 'string' ? '  ' : x, billede: x, note: 'Pas på.' }])).trin;
    const hvor = JSON.stringify(x);
    assert.deepEqual([t.brug, t.sker, t.billede, t.note, t.tekst], [[], '', null, 'Pas på.', 'Hæld i.'], hvor);
    assert.deepEqual(t.goer, [], hvor);
  }
  for (const arvet of ['toString', 'constructor', '__proto__']) assert.equal(lavModel(ret([{ billede: arvet }])).trin[0].billede, null, arvet);
  assert.deepEqual(lavModel(ret([{ brug: [{ i: 0 }, { i: 9 }, { i: 0 }, { i: 2 }] }])).trin[0].brug.map((b) => b.i), [0, 2], 'de gyldige bliver, og samme linje kun én gang');
  assert.deepEqual(lavModel(ret([{ goer: ['A.', 4, '', 'B.'] }])).trin[0].goer, ['A.', 'B.']);
});

// ---------- 2. Billederne ----------

test('trinnets billeder: de 21 fra planen og de 14 fra 27-12, alle med dansk alt-tekst, og kun de sammensatte er kar', () => {
  const kar = ['i-skaal', 'i-gryde', 'i-pande', 'i-kande', 'i-glas', 'i-form', 'paa-plade', 'paa-tallerken', 'drys-over', 'maal-vaegt', 'maal-dl', 'maal-ske',
    'oven-paa', 'paa-pizza', 'paa-broed', 'paa-rugbroed', 'paa-bolle', 'paa-steg', 'paa-bordet', 'i-kop'];
  const faerdige = ['aeg-slaa', 'aeg-dele', 'haeld-vand-fra', 'i-koeleskab', 'i-fryser', 'koele-af', 'haeve', 'taend-ovn', 'hvile',
    'haand', 'sovs-i-form', 'forme-i-plade', 'boef-paa-bolle', 'klip', 'dyp-i-dip'];
  assert.deepEqual(Object.keys(TRINBILLEDER).sort(), [...kar, ...faerdige].sort());
  for (const [id, b] of Object.entries(TRINBILLEDER)) {
    assert.ok(b.alt.trim().length > 5, id + ' har ingen alt-tekst');
    assert.equal(b.kar === true, kar.includes(id), id + ': kar');
  }
});

// Reserven og printets ikoner: de forsvinder ikke, fordi der kommer et malet billede
test('hver scene og hvert verbum har stadig sin SVG-tegning i grafik/', () => {
  for (const f of [...Object.keys(TRINBILLEDER).map(tegnetTrin), ...Object.keys(VERBER).map(tegnetVerbum)]) {
    assert.match(f, /^grafik\/(trin|verbum)-[a-z-]+\.svg$/);
    assert.ok(fs.existsSync(path.join(ROD, f)), f + ' mangler');
    assert.match(fs.readFileSync(path.join(ROD, f), 'utf8'), /<svg[^>]+viewBox="0 0 256 256"/, f);
  }
});

// ---------- De malede trinbilleder (v22) ----------
// Ikke malet endnu: skærmen viser SVG-tegningen
const VERBER_TEGNET = [
  'aelte', 'rulle', 'vende', 'smoere', 'mose', 'rive', 'pensle', 'tage-ud', 'tage-ud-form', 'si', 'kagerulle', 'pakke-ind', 'smuldre', 'sproejte',
  'stikke-ud', 'forme', 'pille', 'smelte', 'blende', 'ryste', 'klemme', 'dyppe', 'dyppe-vand', 'drysse-skaal', 'si-daase', 'skylle', 'plukke',
];
const SCENER_TEGNET = [
  'i-skaal', 'i-gryde', 'i-pande', 'i-kande', 'i-glas', 'i-form', 'paa-plade', 'paa-tallerken', 'drys-over', 'maal-vaegt', 'maal-dl', 'maal-ske',
  'aeg-slaa', 'aeg-dele', 'haeld-vand-fra', 'i-koeleskab', 'i-fryser', 'koele-af', 'taend-ovn', 'hvile', 'oven-paa', 'haand', 'paa-pizza',
  'paa-broed', 'paa-rugbroed', 'paa-bolle', 'paa-steg', 'paa-bordet', 'sovs-i-form', 'i-kop', 'forme-i-plade', 'boef-paa-bolle', 'klip', 'dyp-i-dip',
];
const MAKS_KB = 95; // som vaerktoej/trin-billede-til-webp.py: 75 af dem hentes ved installationen på iPad'en

// { bredde, hoejde, alfa } fra WebP-hovedet. Et billede med gennemsigtig bund er gemt i det udvidede format (VP8X)
function webp(f) {
  const b = fs.readFileSync(path.join(ROD, f));
  assert.equal(b.toString('latin1', 0, 4) + b.toString('latin1', 8, 12), 'RIFFWEBP', f + ' er ikke en WebP');
  assert.equal(b.toString('latin1', 12, 16), 'VP8X', f + ' har ingen gennemsigtig bund');
  return { alfa: (b[20] & 0x10) !== 0, bredde: b.readUIntLE(24, 3) + 1, hoejde: b.readUIntLE(27, 3) + 1, kb: b.length / 1024 };
}

test('alle 40 verber har et malet billede, og hver scene har et malet billede eller sin tegning', () => {
  assert.equal(Object.keys(VERBER).length, 40);
  assert.deepEqual(Object.keys(VERBER).filter((id) => grafikVerbum(id) !== 'grafik/verbum-' + id + '.webp'), VERBER_TEGNET, 'verber uden et malet billede');
  assert.deepEqual(Object.keys(TRINBILLEDER).filter((id) => grafikTrin(id) !== 'grafik/trin-' + id + '.webp'), SCENER_TEGNET, 'scener uden et malet billede');
  for (const f of [...Object.keys(VERBER).map(grafikVerbum), ...Object.keys(TRINBILLEDER).map(grafikTrin)]) assert.ok(fs.existsSync(path.join(ROD, f)), f + ' mangler');
});

test('MALET har kun kendte navne, og hvert malet billede på disken er i brug og i service workeren', () => {
  assert.deepEqual(MALET.verbum.filter((id, i, a) => !Object.hasOwn(VERBER, id) || a.indexOf(id) !== i), []);
  assert.deepEqual(MALET.trin.filter((id, i, a) => !Object.hasOwn(TRINBILLEDER, id) || a.indexOf(id) !== i), []);
  const brugt = [...MALET.verbum.map(grafikVerbum), ...MALET.trin.map(grafikTrin)].sort();
  assert.deepEqual(fs.readdirSync(path.join(ROD, 'grafik')).filter((f) => /^(verbum|trin)-.*\.webp$/.test(f)).map((f) => 'grafik/' + f).sort(), brugt);
  const sw = fs.readFileSync(path.join(ROD, 'sw.js'), 'utf8');
  assert.deepEqual(brugt.filter((f) => !sw.includes("'" + f + "'")), [], 'mangler i FILER');
});

test('hvert malet billede er 640 px med gennemsigtig bund og højst ' + MAKS_KB + ' KB', () => {
  for (const f of [...MALET.verbum.map(grafikVerbum), ...MALET.trin.map(grafikTrin)]) {
    const { alfa, bredde, hoejde, kb } = webp(f);
    assert.deepEqual([alfa, bredde, hoejde], [true, 640, 640], f);
    assert.ok(kb <= MAKS_KB, f + ' er ' + Math.round(kb) + ' KB');
  }
});

test('reserven er tegningen af det samme, så verbets, og uden et malet billede er tegningen den første', () => {
  const [t] = lavModel(ret([{ billede: 'i-skaal', brug: [{ i: 0 }] }])).trin;
  const [W, S] = [['grafik/trin-i-skaal.webp', 'grafik/verbum-' + t.verbum + '.webp'], ['grafik/trin-i-skaal.svg', 'grafik/verbum-' + t.verbum + '.svg']];
  const linjer = [{ vis: 'mel' }];
  const srcer = (valg) => { const b = trinBillede(t, linjer, valg); return [b, ...b.reserve].map((x) => x.src); };
  const foer = structuredClone(MALET);
  try {
    for (const [trin, verbum, facit] of [
      [['i-skaal'], [t.verbum], [W[0], S[0], W[1], S[1]]],
      [[], [t.verbum], [S[0], W[1], S[1]]], // scenen er ikke malet endnu
      [['i-skaal'], [], [W[0], S[0], S[1]]],
      [[], [], S],
    ]) {
      Object.assign(MALET, { trin, verbum });
      assert.deepEqual(srcer(), facit);
      assert.deepEqual(srcer({ tegnet: true }), S, 'printet har kun tegningerne');
      const b = trinBillede(t, linjer);
      assert.deepEqual([b.ikoner, b.scene, b.reserve.map((r) => r.scene)], [['mel'], true, facit.slice(1).map((f) => f.includes('/trin-'))], 'ingredienserne hører kun til scenen');
    }
  } finally {
    Object.assign(MALET, foer);
  }
});

// ---------- 3. Mængderne ----------

test('brugLinje: hele linjen som på retten, og en del med sin egen mængde og bøjet navn', () => {
  const m = lavModel(ret([{ brug: ALT }]));
  const linje = (b, f) => brugLinje(m, { maengde: null, ...b }, f);
  assert.deepEqual(linje({ i: 0 }), { i: 0, ikon: 'mel', vis: 'mel', hel: true, maengde: '200 g', navn: 'hvedemel', tekst: '200 g hvedemel', skaleret: false });
  assert.deepEqual(linje({ i: 3 }), { i: 3, ikon: 'salt', vis: 'salt', hel: true, maengde: '', navn: 'salt', tekst: 'salt', skaleret: false });
  assert.deepEqual(linje({ i: 1, maengde: '2 spsk' }), { i: 1, ikon: 'maelk', vis: 'maelk', hel: false, maengde: '2 spsk', navn: 'mælk', tekst: '2 spsk mælk', skaleret: false });
  assert.equal(linje({ i: 4, maengde: '50 g' }).tekst, '50 g smør', '«(ca. 2 pakker)» gælder hele linjen og ikke delen');
});

test('brugLinje: mængden følger portionerne med de samme regler som retten, også i dele', () => {
  const m = lavModel(ret([{ brug: ALT }], { portioner: 4 }));
  const linje = (b, f) => brugLinje(m, { maengde: null, ...b }, f);
  for (const f of [0.5, 1, 1.5, 2, 3]) {
    for (let i = 0; i < 5; i++) {
      const r = skaleretIngrediens(m, i, f);
      const l = linje({ i }, f);
      assert.deepEqual([l.maengde, l.navn, l.tekst], [r.maengde, r.navn, r.tekst], i + ' × ' + f);
    }
  }
  assert.deepEqual([linje({ i: 1, maengde: '2 spsk' }, 1.5).tekst, linje({ i: 1, maengde: '2 spsk' }, 1.5).skaleret], ['3 spsk mælk', true]);
  assert.equal(linje({ i: 0, maengde: '50 g' }, 2).tekst, '100 g hvedemel');
  assert.deepEqual([linje({ i: 3 }, 2).tekst, linje({ i: 3 }, 2).skaleret], ['salt', false], 'uden mængde er intet regnet om');
});

test('brugLinje i de rigtige retter: et trin uden skalering siger præcis ingredienslinjen, som lydfilen gør', () => {
  let antal = 0;
  for (const m of alleRetter().flatMap((x) => (x.groen ? [x, x.groen] : [x]))) {
    for (const t of m.trin) {
      for (const b of t.brug) {
        const l = brugLinje(m, b, 1);
        antal++;
        if (l.hel) assert.equal(l.tekst, R.ingrediens(m, b.i).tekst, m.id + ' trin ' + t.nr);
        assert.ok(l.tekst.length > 1 && !/undefined|NaN|null/.test(l.tekst), m.id + ' trin ' + t.nr + ': ' + l.tekst);
      }
    }
  }
  assert.ok(antal >= 25, 'fandt kun ' + antal + ' ingredienser på trin');
});

test('en del af en linje på engelsk er aldrig dansk', () => {
  for (const [da, en] of [['2 spsk', '2 tbsp'], ['1 tsk', '1 tsp'], ['½ tsk', '½ tsp'], ['1 dl', '100 ml'], ['2,5 dl', '250 ml'], ['1,5 kg', '1.5 kg'], ['50 g', '50 g'], ['3', '3'],
    ['ca. 50 g', 'approx. 50 g'], ['1 knivspids', '1 pinch'], ['2 fed', '2 cloves'], ['1 fed', '1 clove'], ['1 bundt', ''], ['2-3 spsk', ''], ['lidt', '']]) assert.equal(delPaaEngelsk(da), en, da);
});

test('retten siger, at billederne på trinnene viser de nye mængder, når trinene har brug', () => {
  const m = lavModel(ret([{ brug: ALT }], { portioner: 4 }));
  const linjer = m.ingredienser.map((_, i) => skaleretIngrediens(m, i, 1.5));
  assert.equal(voksenNoter(m, 1.5, linjer)[0], 'Mængderne i trinene er til 4 — se ingredienslisten');
  assert.equal(voksenNoter(m, 1.5, linjer, { billeder: true })[0], 'Trinenes tekst er til 4. Billederne viser jeres mængder');
  assert.deepEqual(voksenNoter(m, 1, linjer, { billeder: true }), []);
});

// ---------- 4. Mere grønt ----------

test('mere grønt: brug på et uændret trin følger sin linje, når der kommer nye linjer imellem', () => {
  const d = ret([{ brug: [{ i: 0 }, { i: 2, maengde: '1' }] }, { brug: [{ i: 5 }, { i: 99 }] }, { brug: [{ i: 1 }] }]);
  d.tumbi.mere_groent = {
    ingredienser: [{ i: 0, tekst: '100 g hvedemel' }],
    nye_ingredienser: [{ efter: 0, tekst: '80 g havregryn', ikon: 'havregryn', maengde: '80 g' }],
    trin: [{ i: 2, '@type': 'HowToStep', text: 'Hæld havregryn i.', tumbi: { verbum: 'haelde', brug: [{ i: 1 }, { i: 2 }] } }],
  };
  const foer = structuredClone(d);
  const g = medMereGroent(d);
  assert.deepEqual(d, foer, 'grundretten røres ikke');
  const m = lavModel(g);
  const navne = m.trin.map((t) => t.brug.map((b) => brugLinje(m, b, 1).tekst));
  assert.deepEqual(navne, [['100 g hvedemel', '1 æg'], ['1 bundt dild'], ['80 g havregryn', '1 dl mælk']],
    'grundtrinnene er flyttet med, det ukendte indeks springes over, og det skiftede trin bruger den nye rets linjer');
});

// ---------- 5. Sætningerne til barnet ----------

test('nøglen til lydfilen er 12 hex-tegn, stabil og forskellig for forskellige tekster', () => {
  // Faste svar: ændrer funktionen sig, passer alle indtalte filer ikke længere
  assert.equal(noegleAf('Dejen bliver blød.'), 'a4c1603de1c2');
  assert.equal(noegleAf(SKER_STANDARD['vaske-haender']), noegleAf('Gnid med sæbe, til det skummer mellem alle fingrene.'));
  assert.equal(noegleAf('Å'), noegleAf('Å'), 'Å skrevet på to måder er samme tekst');
  assert.equal(noegleAf(''), noegleAf(''));
  assert.match(noegleAf(''), /^[0-9a-f]{12}$/);
  const set = new Set(Array.from({ length: 20000 }, (_, i) => noegleAf('Dejen nummer ' + i)));
  assert.equal(set.size, 20000);
});

test('R.sker: trinnets egen sætning, ellers verbets faste, ellers ingen', () => {
  const trin = (t) => R.sker(...((m) => [m, m.trin[0]])(lavModel(ret([t]))));
  assert.deepEqual(trin({ sker: 'Det bobler.' }), { tekst: 'Det bobler.', fil: 'sker/' + noegleAf('Det bobler.') + '.mp3' });
  for (const [verbum, tekst] of Object.entries(SKER_STANDARD)) {
    assert.ok(Object.hasOwn(VERBER, verbum), verbum);
    assert.equal(trin({ verbum }).tekst, tekst);
    assert.equal(trin({ verbum, sker: 'Min egen.' }).tekst, 'Min egen.');
  }
  assert.equal(trin({ verbum: 'haelde' }), null);
  assert.equal(trin({ verbum: 'toString' }), null);
  // Sproget er rettens og ikke sidens: en ret, der ikke er oversat, har danske trin og dermed danske sætninger
  const m = lavModel({ ...ret([{ verbum: 'smage' }]), inLanguage: 'en' });
  const en = R.sker(m, m.trin[0]);
  assert.ok(!/[æøå]/i.test(en.tekst) && en.tekst !== SKER_STANDARD.smage, en.tekst);
  assert.deepEqual([en.fil, en.sprog], [null, 'en'], 'engelsk har ingen lydfiler');
});

test('talelisten har hver sætning én gang, og de faste sætninger følger de samme regler som de andre', () => {
  const sker = lavTaleliste().filter((x) => x.fil.startsWith('sker/'));
  assert.equal(new Set(sker.map((x) => x.tekst)).size, sker.length);
  for (const t of Object.values(SKER_STANDARD)) {
    assert.equal(sker.filter((x) => x.tekst === t).length, 1, t);
    assert.deepEqual(trinFeltFejl(ret([{ sker: t }])), []);
  }
  for (const id of EKSEMPLER) for (const t of lavModel(laes('opskrifter/' + id + '.json')).trin) if (t.sker) assert.ok(sker.some((x) => x.tekst === t.sker), id + ': ' + t.sker);
});

// ---------- 6. Reglerne ----------

test('mængder læses og lægges sammen på tværs af enheder', () => {
  for (const [a, b] of [['1 kg', '1000 g'], ['1 l', '10 dl'], ['1 dl', '100 ml'], ['1 dl', '10 cl'], ['1 spsk', '3 tsk'], ['1½ dl', '10 spsk'], ['ca. 2 dåser', '2 dåser'], ['1 fed', '1 fed'], ['3', '3 stk.']]) {
    assert.deepEqual(laesMaengde(a), laesMaengde(b), a + ' = ' + b);
  }
  for (const x of ['', 'lidt', '2-3 spsk', '1 bundt', '0 g', '1,5,5 dl']) assert.equal(laesMaengde(x), null, x);
});

// [navn, trin, forventet fejl (null = lovlig), portioner]
const REGLER = [
  ['uden nye felter', [{}], null],
  ['hver linje én gang', [{ brug: ALT }], null],
  ['salt uden mængde behøver ikke stå der', [{ brug: uden(3) }], null],
  ['delt i to: 50 + 150 g', [{ brug: [{ i: 0, maengde: '50 g' }, ...uden(0)] }, { brug: [{ i: 0, maengde: '150 g' }] }], null],
  ['delt med omregning: ½ dl + 10 tsk', [{ brug: [{ i: 1, maengde: '½ dl' }, ...uden(1)] }, { brug: [{ i: 1, maengde: '10 tsk' }] }], null],
  ['6 spsk + 2 tsk er 1 dl', [{ brug: [{ i: 1, maengde: '6 spsk' }, ...uden(1)] }, { brug: [{ i: 1, maengde: '2 tsk' }] }], null],
  ['½ kg delt i g', [{ brug: [{ i: 4, maengde: '100 g' }, ...uden(4)] }, { brug: [{ i: 4, maengde: '0,4 kg' }] }], null],
  ['1 + 1 æg', [{ brug: [{ i: 2, maengde: '1' }, ...uden(2)] }, { brug: [{ i: 2, maengde: '1' }] }], null],
  ['et indeks, der ikke findes', [{ brug: [...ALT, { i: 6 }] }], 'trin 1: «brug» 7: i 6 findes ikke (retten har linjerne 0-5'],
  ['et indeks som tekst', [{ brug: [...ALT, { i: '2' }] }], '«brug» 7: i "2" findes ikke'],
  ['brug er ikke en liste', [{ brug: { i: 0 } }], '«brug» skal være en liste'],
  ['en tom liste', [{ brug: [] }], '«brug» skal være en liste med mindst ét'],
  ['et stavet forkert felt', [{ brug: [...uden(0), { i: 0, mængde: '1 g' }] }], 'ukendt felt «mængde»'],
  ['samme linje to gange i ét trin', [{ brug: [...ALT, { i: 0 }] }], 'i 0 («200 g hvedemel») står to gange i samme trin'],
  ['en linje glemt', [{ brug: uden(1) }], 'i 1 («1 dl mælk»): bruges ikke i noget trin'],
  ['hele linjen to gange', [{ brug: ALT }, { brug: [{ i: 0 }] }], 'hele linjen bruges i trin 1 og 2'],
  ['hele linjen og en del', [{ brug: ALT }, { brug: [{ i: 0, maengde: '50 g' }] }], 'sammen er det mere end linjen'],
  ['for meget', [{ brug: [{ i: 0, maengde: '150 g' }, ...uden(0)] }, { brug: [{ i: 0, maengde: '100 g' }] }], 'delene i trin 1 og 2 er tilsammen 250 g, men linjen er 200 g (for meget)'],
  ['for lidt', [{ brug: [{ i: 1, maengde: '2 spsk' }, ...uden(1)] }, {}], 'tilsammen 30 ml, men linjen er 100 ml (der mangler 70 ml)'],
  ['tre af to æg', [{ brug: [{ i: 2, maengde: '3' }, ...uden(2)] }], 'tilsammen 3 stk., men linjen er 2 stk. (for meget)'],
  ['skeer af en vægt', [{ brug: [{ i: 0, maengde: '2 spsk' }, ...uden(0)] }], 'trin 1, i 0 («200 g hvedemel»): «2 spsk» kan ikke lægges sammen med «200 g»: skriv den i g eller kg'],
  ['en del, der ikke kan læses', [{ brug: [{ i: 0, maengde: 'det halve' }, ...uden(0)] }], '«det halve» kan ikke læses'],
  ['en linje, der ikke kan deles', [{ brug: [{ i: 5, maengde: '1 bundt' }, ...uden(5)] }], '«1 bundt» kan ikke deles'],
  ['mængde på salt, der ingen har', [{ brug: [{ i: 3, maengde: '1 tsk' }, ...uden(3)] }], 'har ingen mængde i opskriften'],
  ['mængden er et tal', [{ brug: [{ i: 0, maengde: 50 }, ...uden(0)] }], '«maengde» skal være en tekst'],
  ['ml kan ikke regnes om til flere portioner', [{ brug: [{ i: 1, maengde: '50 ml' }, ...uden(1)] }, { brug: [{ i: 1, maengde: '½ dl' }] }], 'kan ikke regnes om til flere portioner', 4],
  ['… men er lovligt uden portioner', [{ brug: [{ i: 1, maengde: '50 ml' }, ...uden(1)] }, { brug: [{ i: 1, maengde: '½ dl' }] }], null],
  ['goer med 110 tegn', [{ goer: ['x'.repeat(110)] }], null],
  ['goer med 111 tegn', [{ goer: ['Rør.', 'x'.repeat(111)] }], '«goer» 2 er for lang (111 tegn, højst 110)'],
  ['fire sætninger i goer', [{ goer: ['A.', 'B.', 'C.', 'D.'] }], '«goer» skal være en liste med 1-3 sætninger, fandt 4'],
  ['goer er en tekst', [{ goer: 'Rør.' }], '«goer» skal være en liste'],
  ['en tom sætning i goer', [{ goer: [' '] }], '«goer» 1 skal være en tekst'],
  ['goer gentager noten', [{ note: 'Pas på. Rør godt rundt.', goer: ['Rør godt rundt.'] }], '«goer» 1 gentager «note»'],
  ['sker med 12 ord', [{ sker: 'a b c d e f g h i j k l.' }], null],
  ['sker med 13 ord', [{ sker: 'a b c d e f g h i j k l m.' }], 'er for lang (13 ord, højst 12)'],
  ['cifre i sker', [{ sker: 'Den hæver i 20 minutter.' }], 'må ikke have cifre'],
  ['en brøk i sker', [{ sker: 'Nu er ½ væk.' }], 'må ikke have cifre'],
  ['to sætninger i sker', [{ sker: 'Se. Det bobler.' }], 'skal være én sætning'],
  ['en tom sker', [{ sker: '' }], '«sker» skal være en sætning'],
  ['et ukendt billede', [{ billede: 'i-skål' }], 'ukendt billede "i-skål" — brug et af: i-skaal'],
  ['et arvet navn som billede', [{ billede: 'toString' }], 'ukendt billede'],
  ['et kar uden noget at komme i', [{ billede: 'i-skaal' }], 'skal have «brug» (eller «ikoner»)'],
  ['et kar med ikoner', [{ billede: 'i-skaal', ikoner: ['mel'] }], null],
  ['pynte uden noget at lægge på', [{ billede: 'i-skaal', verbum: 'pynte' }], 'skal have «brug» (eller «ikoner»)'],
  ['et færdigt billede behøver ingen ingredienser', [{ billede: 'i-koeleskab' }], null],
];
for (const [navn, trin, forventet, portioner] of REGLER) {
  test('regel: ' + navn, () => {
    const fejl = trinFeltFejl(ret(trin, { portioner }));
    if (forventet === null) assert.deepEqual(fejl, []);
    else {
      assert.equal(fejl.length, 1, 'præcis én fejl, fik:\n  ' + fejl.join('\n  '));
      assert.ok(fejl[0].includes(forventet), 'forventede «' + forventet + '», fik «' + fejl[0] + '»');
    }
  });
}

test('de ti forklarede retter har brug, goer og sker, og hver ingrediens med mængde er på et trin', () => {
  for (const id of EKSEMPLER) {
    const d = laes('opskrifter/' + id + '.json');
    assert.deepEqual(trinFeltFejl(d), [], id);
    const trin = d.recipeInstructions.map((s) => s.tumbi);
    const brugt = new Set(trin.flatMap((t) => (t.brug || []).map((b) => b.i)));
    assert.equal(brugt.size, d.recipeIngredient.length, id);
    for (const t of trin) if (t.verbum !== 'vaske-haender') assert.ok(t.goer && t.sker, id + ': ' + JSON.stringify(t).slice(0, 80));
  }
});

test('tjek-ret.js: exit 0 på en gyldig ret, 1 på en ukendt og 2 uden et id', () => {
  const koer = (...a) => spawnSync(process.execPath, [path.join(ROD, 'vaerktoej/tjek-ret.js'), ...a], { encoding: 'utf8' });
  const ok = koer(...EKSEMPLER);
  assert.equal(ok.status, 0, ok.stdout + ok.stderr);
  assert.match(ok.stdout, /^OK {4}honninghjerter\n {2}· 24 trin: brug på 7, goer på 20, sker på 20, billede på 8/m);
  const ukendt = koer('findes-ikke');
  assert.equal(ukendt.status, 1);
  assert.match(ukendt.stdout, /FEJL {2}findes-ikke \(1\)/);
  for (const a of [[], ['../hemmelig'], ['Æble']]) assert.equal(koer(...a).status, 2, JSON.stringify(a));
});
