// test-validator.js — viser, at test-opskrifter.js fejler med en tydelig besked, når en fil er ødelagt.
// Hver test kopierer opskrifter/ og grafik/ (og en tom lydliste) til en midlertidig mappe og ødelægger én ting.
// Kør:  node test/test-validator.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { valider, validerVarer } from './test-opskrifter.js';
import { VARER, AFDELINGER, ENHEDER, INGREDIENSER, grafikVerbum } from '../js/katalog.js';

const ROD = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function kopi() {
  const ny = fs.mkdtempSync(path.join(os.tmpdir(), 'kog-val-'));
  for (const m of ['opskrifter', 'grafik']) fs.cpSync(path.join(ROD, m), path.join(ny, m), { recursive: true });
  // Lydfilerne (377 filer, ca. 8 MB) kopieres ikke, det gjorde testen fire gange langsommere: kopien får en tom
  // lydliste. De rigtige lydfiler tjekkes af «de rigtige opskrifter er gyldige» og af test-lyd.js
  fs.mkdirSync(path.join(ny, 'lyd'));
  fs.writeFileSync(path.join(ny, 'lyd/liste.json'), JSON.stringify({ version: 1, filer: [] }));
  return ny;
}
const ryd = (mappe) => fs.rmSync(mappe, { recursive: true, force: true });
const laes = (mappe, fil) => JSON.parse(fs.readFileSync(path.join(mappe, fil), 'utf8'));
const skriv = (mappe, fil, data) => fs.writeFileSync(path.join(mappe, fil), typeof data === 'string' ? data : JSON.stringify(data, null, 2));

// Ret opskriften og forvent præcis den fejl (som tekststykke)
function forventFejl(fil, ret, forventet) {
  const m = kopi();
  try {
    const data = laes(m, fil);
    ret(data, m);
    skriv(m, fil, data);
    const { fejl } = valider(m);
    assert.ok(fejl.some((f) => f.includes(forventet)), 'forventede en fejl med «' + forventet + '», fik:\n  ' + fejl.join('\n  '));
    return fejl;
  } finally { ryd(m); }
}

const ANTAL_RETTER = laes(ROD, 'opskrifter/index.json').grupper.flatMap((g) => g.retter).length;
const gruppe = (d, id) => d.grupper.find((g) => g.id === id);

test('de rigtige opskrifter er gyldige', () => {
  const { fejl, tal } = valider(ROD);
  assert.deepEqual(fejl, []);
  assert.equal(tal.retter, ANTAL_RETTER);
});

test('retter i docs/venter-paa-billede valideres, uden billede og uden index.json', () => {
  const m = kopi();
  try {
    const d = laes(m, 'opskrifter/pandekager.json');
    d.tumbi.id = 'ny-ret';
    d.image = 'grafik/ret-ny-ret.webp';
    const foer = valider(m).tal;
    fs.mkdirSync(path.join(m, 'docs/venter-paa-billede'), { recursive: true });
    skriv(m, 'docs/venter-paa-billede/ny-ret.json', d);
    const gyldig = valider(m);
    assert.deepEqual(gyldig.fejl, []);
    assert.equal(gyldig.tal.venter, 1);
    assert.equal(gyldig.tal.retter, ANTAL_RETTER);
    // OK-linjens trin, voksen-trin og timere er kun retterne i appen (opskrifter/), ikke dem, der venter (review 31-10)
    const appens = ({ trin, voksentrin, timere }) => ({ trin, voksentrin, timere });
    assert.deepEqual(appens(gyldig.tal), appens(foer));
    // Lyden kender kun retterne i appen: en lydfil til en ret, der venter, afvises (review 31-10)
    skriv(m, 'lyd/liste.json', { version: 1, filer: ['ny-ret/1.mp3'] });
    const lyd = valider(m).fejl;
    assert.ok(lyd.includes('lyd/liste.json: «ny-ret/1.mp3»: retten «ny-ret» findes ikke'), lyd.join('\n'));
    skriv(m, 'lyd/liste.json', { version: 1, filer: [] });
    d.recipeInstructions[2].tumbi.verbum = 'hælde';
    skriv(m, 'docs/venter-paa-billede/ny-ret.json', d);
    const { fejl } = valider(m);
    assert.ok(fejl.some((f) => f.startsWith('docs/venter-paa-billede/ny-ret.json: trin 3: ukendt verbum "hælde"')), fejl.join('\n'));
  } finally { ryd(m); }
});

// Ret opskriften, og forvent, at alt stadig er gyldigt
function forventGyldig(fil, ret) {
  const m = kopi();
  try {
    const data = laes(m, fil);
    ret(data);
    skriv(m, fil, data);
    assert.deepEqual(valider(m).fejl, []);
  } finally { ryd(m); }
}

test('ødelagt JSON giver filnavn og «ikke gyldig JSON»', () => {
  const m = kopi();
  try {
    const tekst = fs.readFileSync(path.join(m, 'opskrifter/pandekager.json'), 'utf8');
    skriv(m, 'opskrifter/pandekager.json', tekst.slice(0, -4)); // den sidste } mangler
    const { fejl } = valider(m);
    assert.ok(fejl.some((f) => f.startsWith('opskrifter/pandekager.json: er ikke gyldig JSON')), fejl.join('\n'));
  } finally { ryd(m); }
});

test('ukendt verbum nævner trinnet og de lovlige verber', () => {
  const fejl = forventFejl('opskrifter/pandekager.json', (d) => { d.recipeInstructions[2].tumbi.verbum = 'hælde'; }, 'trin 3: ukendt verbum "hælde"');
  assert.ok(fejl.some((f) => f.includes('roere, haelde')));
});

test('timer skal være et positivt heltal', () => {
  forventFejl('opskrifter/pandekager.json', (d) => { d.recipeInstructions[8].tumbi.timer_sek = -5; }, 'trin 9: «timer_sek» skal være et positivt heltal');
  forventFejl('opskrifter/pandekager.json', (d) => { d.recipeInstructions[8].tumbi.timer_sek = 12.5; }, 'trin 9: «timer_sek» skal være et positivt heltal');
  forventFejl('opskrifter/pandekager.json', (d) => { d.recipeInstructions[8].tumbi.timer_sek = '600'; }, 'trin 9: «timer_sek» skal være et positivt heltal');
});

test('kniv og varme kræver voksen: true og voksen_hjaelp', () => {
  forventFejl('opskrifter/frikadeller.json', (d) => { delete d.recipeInstructions[1].tumbi.voksen_hjaelp; }, 'trin 2: verbet «rive» skal have "voksen": true og "voksen_hjaelp": "kniv"');
  forventFejl('opskrifter/frikadeller.json', (d) => { delete d.recipeInstructions[1].tumbi.voksen; }, 'trin 2: verbet «rive» skal have "voksen": true');
  forventFejl('opskrifter/pandekager.json', (d) => { d.recipeInstructions[9].tumbi.voksen_hjaelp = 'ja'; }, 'trin 10: «voksen_hjaelp» skal være "kniv", "varme"');
});

test('rive og bage kræver altid en voksen: rivejernet er kniv, og ovnen er varme', () => {
  const rive = (st) => { st.verbum = 'rive'; };
  forventFejl('opskrifter/koedsovs.json', (d) => { const st = d.recipeInstructions[2].tumbi; rive(st); delete st.voksen; delete st.voksen_hjaelp; },
    'trin 3: verbet «rive» skal have "voksen": true og "voksen_hjaelp": "kniv"');
  forventFejl('opskrifter/koedsovs.json', (d) => { const st = d.recipeInstructions[2].tumbi; rive(st); st.voksen_hjaelp = 'varme'; },
    'trin 3: verbet «rive» skal have "voksen": true og "voksen_hjaelp": "kniv"');
  forventGyldig('opskrifter/koedsovs.json', (d) => { rive(d.recipeInstructions[2].tumbi); });
  const bage = (st) => { st.verbum = 'bage'; };
  forventFejl('opskrifter/boller.json', (d) => { const st = d.recipeInstructions[12].tumbi; bage(st); delete st.voksen; delete st.voksen_hjaelp; },
    'trin 13: verbet «bage» skal have "voksen": true og "voksen_hjaelp": "varme"');
  forventFejl('opskrifter/boller.json', (d) => { const st = d.recipeInstructions[12].tumbi; bage(st); st.voksen_hjaelp = 'kniv'; },
    'trin 13: verbet «bage» skal have "voksen": true og "voksen_hjaelp": "varme"');
  forventGyldig('opskrifter/boller.json', (d) => { bage(d.recipeInstructions[12].tumbi); });
});

// pynte og sproejte (20-10): læg en oliven på, klem ketchup ud. Øjebollernes «Læg et øje på hver varm bolle.» er varme
test('piske, pensle, mose, drysse, pynte og sprøjte: barnet selv, eller en voksen for varmens skyld', () => {
  // Boller trin 11 (pisk ægget, og pensl) har ingen voksen: det er koldt
  for (const v of ['piske', 'pensle', 'mose', 'drysse', 'drysse-skaal', 'pynte', 'sproejte']) {
    forventGyldig('opskrifter/boller.json', (d) => { const st = d.recipeInstructions[10].tumbi; st.verbum = v; delete st.voksen; delete st.voksen_hjaelp; });
    forventGyldig('opskrifter/boller.json', (d) => { Object.assign(d.recipeInstructions[10].tumbi, { verbum: v, voksen: true, voksen_hjaelp: 'varme' }); });
    forventFejl('opskrifter/boller.json', (d) => { Object.assign(d.recipeInstructions[10].tumbi, { verbum: v, voksen: true, voksen_hjaelp: 'kniv' }); },
      'trin 11: verbet «' + v + '» kan barnet selv. Hjælper den voksne, er det for varmens skyld: brug "voksen_hjaelp": "varme", fandt "kniv"');
  }
  // smøre har ingen fast regel: barnet smører selv med en sløv kniv
  forventGyldig('opskrifter/boller.json', (d) => { const st = d.recipeInstructions[10].tumbi; st.verbum = 'smoere'; });
});

test('tun på dåse og skinke er ikke rå: ingen håndvask bagefter', () => {
  for (const [ikon, tekst] of [['tun', '1 dåse tun'], ['skinke', '100 g skinke']]) {
    forventGyldig('opskrifter/koedsovs.json', (d) => {
      udenUgeplan(d);
      udenBrug(d);
      d.recipeIngredient.push(tekst);
      d.tumbi.ingredienser.push({ ikon, maengde: tekst.split(' ').slice(0, 2).join(' ') });
      // Lige efter trinnet med tun eller skinke rører barnet tomatpuré og salt, uden at vaske hænder først
      d.recipeInstructions.splice(6, 0, { '@type': 'HowToStep', text: 'Kom ' + ikon + ' i.', tumbi: { verbum: 'haelde', ikoner: [ikon] } });
    });
  }
});

// Når tiden i ovnen er gået, er pladen eller formen varm: trinnet efter bagningen er den voksnes.
// Trinnet lige efter boller i ovnen fjernes, så barnets næste trin kommer direkte efter ovnen
test('efter ovnen tager en voksen pladen eller formen ud', () => {
  const ovn = (d) => d.recipeInstructions.findIndex((s) => s.tumbi.verbum === 'bage' && 'timer_sek' in s.tumbi);
  forventFejl('opskrifter/boller.json', (d) => { d.recipeInstructions.splice(ovn(d) + 1, 1); },
    'trin 13: når tiden i ovnen er gået, tager en voksen det ud');
  // Bagningen som sidste trin: der er ingen til at tage det ud
  forventFejl('opskrifter/boller.json', (d) => { d.recipeInstructions.splice(ovn(d) + 1); },
    'trin 13: når tiden i ovnen er gået, tager en voksen det ud');
  // Et voksen-trin med varme er ikke nok: udtagningen har sit eget verbum og billede, «tage-ud» (fra 19-10)
  forventFejl('opskrifter/boller.json', (d) => { d.recipeInstructions[ovn(d) + 1].tumbi.verbum = 'haelde'; },
    'trin 13: når tiden i ovnen er gået, tager en voksen det ud: trinnet efter skal have verbet "tage-ud"');
  // Også uden timer: pladen er lige varm (code review 19-10)
  forventFejl('opskrifter/boller.json', (d) => { const i = ovn(d); delete d.recipeInstructions[i].tumbi.timer_sek; d.recipeInstructions.splice(i + 1, 1); },
    'trin 13: når tiden i ovnen er gået, tager en voksen det ud');
  // Flutes bages i to omgange: et bage-trin lige efter et andet er stadig i ovnen, og «tage-ud» kommer efter det sidste
  forventGyldig('opskrifter/hvidloegsflutes.json', () => {});
  forventFejl('opskrifter/hvidloegsflutes.json', (d) => { d.recipeInstructions.find((s) => s.tumbi.verbum === 'tage-ud').tumbi.verbum = 'bage'; },
    'når tiden i ovnen er gået, tager en voksen det ud');
  // En dyb form (brownie, blondie) har sit eget billede, «tage-ud-form», og tæller også som udtagningen (fra 19-10)
  forventGyldig('opskrifter/boller.json', (d) => { d.recipeInstructions[ovn(d) + 1].tumbi.verbum = 'tage-ud-form'; });
  forventFejl('opskrifter/brownie.json', (d) => { d.recipeInstructions.find((s) => s.tumbi.verbum === 'tage-ud-form').tumbi.verbum = 'haelde'; },
    'trinnet efter skal have verbet "tage-ud" (fx «Tag pladen ud af ovnen.») eller "tage-ud-form"');
});

// De fem verber fra 19-10 og «tage-ud-form». Tage ud af ovnen og si kogende vand er altid varme; kagerullen, staniolen og
// gæren kan barnet selv
test('tage-ud, tage-ud-form og si kræver en voksen for varmens skyld; kagerulle, pakke-ind og smuldre kan barnet', () => {
  for (const v of ['tage-ud', 'tage-ud-form', 'si']) {
    forventFejl('opskrifter/koedsovs.json', (d) => { const st = d.recipeInstructions[2].tumbi; st.verbum = v; delete st.voksen; delete st.voksen_hjaelp; },
      'trin 3: verbet «' + v + '» skal have "voksen": true og "voksen_hjaelp": "varme"');
    forventFejl('opskrifter/koedsovs.json', (d) => { Object.assign(d.recipeInstructions[2].tumbi, { verbum: v, voksen: true, voksen_hjaelp: 'kniv' }); },
      'trin 3: verbet «' + v + '» skal have "voksen": true og "voksen_hjaelp": "varme"');
  }
  for (const v of ['kagerulle', 'pakke-ind', 'smuldre']) {
    forventGyldig('opskrifter/boller.json', (d) => { const st = d.recipeInstructions[10].tumbi; st.verbum = v; delete st.voksen; delete st.voksen_hjaelp; });
  }
});

// De fire verber til jule-retterne (01-11-2026). «smelte» er altid den voksnes (skålen over den varme gryde); udstikkeren,
// at forme og at pille kan barnet, og hjælper den voksne, er det for varmens skyld. Det samme gælder ryste, klemme og dyppe
// (05-11-2026): kniven hører ikke til dem, og «plukke» (v12, 18-11): bladene plukkes med fingrene
test('smelte kræver en voksen for varmens skyld; stikke-ud, forme, pille, ryste, klemme, dyppe og plukke kan barnet', () => {
  forventFejl('opskrifter/koedsovs.json', (d) => { const st = d.recipeInstructions[2].tumbi; st.verbum = 'smelte'; delete st.voksen; delete st.voksen_hjaelp; },
    'trin 3: verbet «smelte» skal have "voksen": true og "voksen_hjaelp": "varme"');
  forventFejl('opskrifter/koedsovs.json', (d) => { Object.assign(d.recipeInstructions[2].tumbi, { verbum: 'smelte', voksen: true, voksen_hjaelp: 'kniv' }); },
    'trin 3: verbet «smelte» skal have "voksen": true og "voksen_hjaelp": "varme"');
  for (const v of ['stikke-ud', 'forme', 'pille', 'ryste', 'klemme', 'dyppe', 'dyppe-vand']) {
    forventGyldig('opskrifter/boller.json', (d) => { const st = d.recipeInstructions[10].tumbi; st.verbum = v; delete st.voksen; delete st.voksen_hjaelp; });
    forventFejl('opskrifter/boller.json', (d) => { Object.assign(d.recipeInstructions[10].tumbi, { verbum: v, voksen: true, voksen_hjaelp: 'kniv' }); },
      'trin 11: verbet «' + v + '» kan barnet selv');
  }
  // «plukke» står kun på et trin, der plukker blade (review 18-11), så det prøves på persillen i hvidløgsnaan
  const persille = (d) => d.recipeInstructions.find((s) => s.text === 'Pil bladene af persillen.').tumbi;
  forventGyldig('opskrifter/hvidloegsnaan.json', (d) => { const st = persille(d); assert.equal(st.verbum, 'plukke'); delete st.voksen; delete st.voksen_hjaelp; });
  forventFejl('opskrifter/hvidloegsnaan.json', (d) => { Object.assign(persille(d), { voksen: true, voksen_hjaelp: 'kniv' }); },
    'trin 10: verbet «plukke» kan barnet selv');
});

// «blende» (05-11-2026): blenderen har knive, så trinnet er altid den voksnes, også når alt i kanden er koldt
test('blende kræver en voksen for knivens skyld', () => {
  const krav = 'trin 3: verbet «blende» skal have "voksen": true og "voksen_hjaelp": "kniv"';
  forventFejl('opskrifter/koedsovs.json', (d) => { const st = d.recipeInstructions[2].tumbi; st.verbum = 'blende'; delete st.voksen; delete st.voksen_hjaelp; }, krav);
  forventFejl('opskrifter/koedsovs.json', (d) => { Object.assign(d.recipeInstructions[2].tumbi, { verbum: 'blende', voksen: true, voksen_hjaelp: 'varme' }); }, krav);
  forventGyldig('opskrifter/koedsovs.json', (d) => { Object.assign(d.recipeInstructions[2].tumbi, { verbum: 'blende', voksen: true, voksen_hjaelp: 'kniv' }); });
});

// Ordvagten ser blenderen i alle bøjninger og inde i ord, uanset hvilket verbum trinnet har
test('trinteksten om blenderen kræver et voksen-trin med kniv-hjælp', () => {
  const tekst = (t) => (d) => { d.recipeInstructions[2].text = t; };
  forventFejl('opskrifter/pandekager.json', tekst('Tænd blenderen.'), 'trin 3: teksten nævner «blenderen»');
  forventFejl('opskrifter/pandekager.json', tekst('Blend det hele.'), 'trin 3: teksten nævner «Blend»');
  forventFejl('opskrifter/pandekager.json', tekst('Lad den voksne blende.'), 'trin 3: teksten nævner «blende»');
  forventFejl('opskrifter/pandekager.json', tekst('Brug stavblenderen.'), 'trin 3: teksten nævner «stavblenderen»');
  // Blenderens andre navne
  forventFejl('opskrifter/pandekager.json', tekst('Kør det glat i mixeren.'), 'trin 3: teksten nævner «mixeren»');
  forventFejl('opskrifter/pandekager.json', tekst('Mix det hele glat.'), 'trin 3: teksten nævner «Mix»');
  forventFejl('opskrifter/pandekager.json', tekst('Miks det hele.'), 'trin 3: teksten nævner «Miks»');
  forventFejl('opskrifter/pandekager.json', tekst('Purér bananen.'), 'trin 3: teksten nævner «Purér»');
  forventFejl('opskrifter/pandekager.json', tekst('Kør det i foodprocessoren.'), 'trin 3: teksten nævner «foodprocessoren»');
  forventFejl('opskrifter/pandekager.json', (d) => {
    d.recipeInstructions[2].text = 'Tænd blenderen.';
    Object.assign(d.recipeInstructions[2].tumbi, { voksen: true, voksen_hjaelp: 'varme' });
  }, 'trin 3: teksten nævner «blenderen» (kniv, rivejern eller blender), så «voksen_hjaelp» skal være "kniv", fandt "varme"');
  forventGyldig('opskrifter/pandekager.json', (d) => {
    d.recipeInstructions[2].text = 'Tænd blenderen.';
    Object.assign(d.recipeInstructions[2].tumbi, { voksen: true, voksen_hjaelp: 'kniv' });
  });
  // De to ældre trin i en kogende gryde (VARM_STAVBLENDER) beholder "varme", men de er stadig den voksnes, og undtagelsen
  // gælder kun i de to retter
  forventFejl('opskrifter/groen-porre-kartoffelsuppe-med-bacondrys.json', (d) => { const st = d.recipeInstructions[12].tumbi; delete st.voksen; delete st.voksen_hjaelp; },
    'trin 13: teksten nævner «Blend»');
  // Fejlbeskeden siger det samme som kravet: faren i gryden er varmen
  forventFejl('opskrifter/groen-porre-kartoffelsuppe-med-bacondrys.json', (d) => { d.recipeInstructions[12].tumbi.voksen_hjaelp = 'kniv'; },
    'trin 13: teksten nævner «Blend» (varme), så «voksen_hjaelp» skal være "varme", fandt "kniv"');
  forventFejl('opskrifter/pandekager.json', (d) => {
    d.recipeInstructions[2].text = 'Blend suppen glat med stavblenderen.';
    Object.assign(d.recipeInstructions[2].tumbi, { voksen: true, voksen_hjaelp: 'varme' });
  }, 'trin 3: teksten nævner «Blend» (kniv, rivejern eller blender), så «voksen_hjaelp» skal være "kniv", fandt "varme"');
});

// Trinene, der fik de nye verber. Tunfrikadellernes «Hæld vandet fra tunen.» beholder «haelde»: si-billedet viser
// en varm gryde over dørslaget, og tunen er kold og står i en dåse
test('trinene med de nye verber', () => {
  const forvent = [
    ['boller', 'Tag pladen ud af ovnen.', 'tage-ud'], ['hytteostboller', 'Tag pladen ud af ovnen.', 'tage-ud'],
    ['pizzasnegle', 'Tag pladen ud af ovnen.', 'tage-ud'], ['brownie', 'Tag formen ud af ovnen.', 'tage-ud-form'],
    ['blondie', 'Tag formen ud af ovnen.', 'tage-ud-form'], ['hvidloegsflutes', 'Tag flutes ud af ovnen.', 'tage-ud'],
    ['kartoffelmos', 'Hæld vandet fra i dørslaget.', 'si'], ['koedsovs', 'Hæld vandet fra spaghettien.', 'si'],
    ['pizzasnegle', 'Rul dejen ud til en stor firkant.', 'kagerulle'], ['hvidloegsflutes', 'Pak flutes ind i staniol.', 'pakke-ind'],
    ['boller', 'Smuldr gæren ned i skålen.', 'smuldre'], ['pizzasnegle', 'Smuldr gæren ned i en stor skål.', 'smuldre'],
    ['tunfrikadeller', 'Hæld vandet fra tunen.', 'haelde'],
  ];
  for (const [id, tekst, verbum] of forvent) {
    const trin = laes(ROD, 'opskrifter/' + id + '.json').recipeInstructions.find((s) => s.text === tekst);
    assert.ok(trin, id + ': trinnet «' + tekst + '» findes ikke');
    assert.equal(trin.tumbi.verbum, verbum, id + ': «' + tekst + '»');
  }
  // Si-trinene viser, hvad der er i dørslaget (UI-review 5)
  for (const [id, tekst, ikon] of [['kartoffelmos', 'Hæld vandet fra i dørslaget.', 'kartoffel'], ['koedsovs', 'Hæld vandet fra spaghettien.', 'spaghetti']]) {
    const trin = laes(ROD, 'opskrifter/' + id + '.json').recipeInstructions.find((s) => s.text === tekst);
    assert.deepEqual(trin.tumbi.ikoner, [ikon], id + ': «' + tekst + '» skal have ikonet ' + ikon);
  }
});

// Ordvagten: nævner trinteksten kniv, rivejern eller varme, er det et voksen-trin, uanset hvilket verbum trinnet har fået.
// Den går efter stammen (riv, hak, skær, skræl, purér, kniv, blend, mix, miks, foodprocessor, bag, steg, kog, smelt, komfur,
// ovn, damp) og fanger alle bøjninger.
// Ordene, der ikke er kniv eller varme, står i UNDTAGELSER i test-opskrifter.js
test('trinteksten om kniv eller varme kræver et voksen-trin', () => {
  const tekst = (t) => (d) => { d.recipeInstructions[2].text = t; };
  forventFejl('opskrifter/pandekager.json', tekst('Tænd ovnen.'), 'trin 3: teksten nævner «ovnen»');
  forventFejl('opskrifter/pandekager.json', tekst('Riv lidt citronskal.'), 'trin 3: teksten nævner «Riv»');
  forventFejl('opskrifter/pandekager.json', tekst('Hak melet fint.'), 'trin 3: teksten nævner «Hak»');
  // Ikke kun bydeformen: kogende vand, kniven, komfuret, smelte og skrælle (code review 19-10)
  forventFejl('opskrifter/pandekager.json', tekst('Lad vandet koge.'), 'trin 3: teksten nævner «koge»');
  forventFejl('opskrifter/pandekager.json', tekst('Hæld det kogende vand fra.'), 'trin 3: teksten nævner «kogende»');
  forventFejl('opskrifter/pandekager.json', tekst('Brug kniven forsigtigt.'), 'trin 3: teksten nævner «kniven»');
  forventFejl('opskrifter/pandekager.json', tekst('Smelt smørret.'), 'trin 3: teksten nævner «Smelt»');
  forventFejl('opskrifter/pandekager.json', tekst('Skræl kartoflerne.'), 'trin 3: teksten nævner «Skræl»');
  forventFejl('opskrifter/pandekager.json', tekst('Tænd komfuret.'), 'trin 3: teksten nævner «komfuret»');
  // Bøjninger, som listen over tilladte former manglede (code review 3, 19-10), og sammensatte ord med stammen inde i
  forventFejl('opskrifter/pandekager.json', tekst('Lad smørret smelte.'), 'trin 3: teksten nævner «smelte»');
  forventFejl('opskrifter/pandekager.json', tekst('Lad den voksne skære løget.'), 'trin 3: teksten nævner «skære»');
  forventFejl('opskrifter/pandekager.json', tekst('Lad sovsen småkoge.'), 'trin 3: teksten nævner «småkoge»');
  forventFejl('opskrifter/pandekager.json', tekst('Brug brødkniven.'), 'trin 3: teksten nævner «brødkniven»');
  forventFejl('opskrifter/pandekager.json', tekst('Stil den i bageovnen.'), 'trin 3: teksten nævner «bageovnen»');
  // «Varm» som bydeform forrest, og damp fra det varme
  forventFejl('opskrifter/pandekager.json', tekst('Varm mælken i gryden.'), 'trin 3: teksten nævner «Varm»');
  forventFejl('opskrifter/pandekager.json', tekst('Hæld kakaoen i kopperne, mens den damper.'), 'trin 3: teksten nævner «damper»');
  // Undtagelserne: redskabet i sig selv (bagepapir, rivejern, kogebog, skærebræt, smørekniv), et mål (knivspids),
  // tid (bagefter), det, der allerede er hakket, og «ovn» inde i et andet ord (hovne)
  forventGyldig('opskrifter/pandekager.json', tekst('Læg bagepapir ved rivejernet.'));
  forventGyldig('opskrifter/pandekager.json', tekst('Læg kogebogen ved skærebrættet.'));
  forventGyldig('opskrifter/pandekager.json', tekst('Læg bagepapir på pladen.'));
  forventGyldig('opskrifter/pandekager.json', tekst('Lad rosinerne hovne op.'));
  forventGyldig('opskrifter/pandekager.json', tekst('Smør med smørekniven.'));
  forventGyldig('opskrifter/pandekager.json', tekst('Kom de hakkede tomater i.'));
  forventGyldig('opskrifter/pandekager.json', tekst('Vask hænderne bagefter.'));
  forventGyldig('opskrifter/pandekager.json', tekst('Lad kartoflerne dampe af i 2 minutter.'));
  // «bag» som forholdsord kan ikke skelnes fra «og bag dem» (hvidløgsflutes trin 10): et falsk fund med vilje. Skriv «bagved»
  forventFejl('opskrifter/pandekager.json', tekst('Stil skålen bag gryden.'), 'trin 3: teksten nævner «bag»');
  forventGyldig('opskrifter/pandekager.json', tekst('Stil skålen bagved gryden.'));
  // «varm», «brun» og «knivspids» er ikke kniv eller varme: en varm skive brød, brun farin, en knivspids salt
  forventGyldig('opskrifter/pandekager.json', tekst('Smag en varm skive.'));
  forventGyldig('opskrifter/pandekager.json', tekst('Mål 1,5 dl brun farin.'));
  forventGyldig('opskrifter/pandekager.json', tekst('Kom en knivspids salt i.'));
  // Som voksen-trin er det i orden
  forventGyldig('opskrifter/pandekager.json', (d) => {
    d.recipeInstructions[2].text = 'Tænd ovnen.';
    Object.assign(d.recipeInstructions[2].tumbi, { voksen: true, voksen_hjaelp: 'varme' });
  });
  forventGyldig('opskrifter/pandekager.json', (d) => {
    d.recipeInstructions[2].text = 'Varm mælken i gryden.';
    Object.assign(d.recipeInstructions[2].tumbi, { voksen: true, voksen_hjaelp: 'varme' });
  });
  forventGyldig('opskrifter/pandekager.json', (d) => {
    d.recipeInstructions[2].text = 'Hak melet fint.';
    Object.assign(d.recipeInstructions[2].tumbi, { voksen: true, voksen_hjaelp: 'kniv' });
  });
});

// Ordvagten kræver også den rigtige hjælp: kniv-ord giver "kniv", varme-ord giver "varme" (code review 19-10).
// «voksen_hjaelp» er én værdi, så et trin med både kniv og varme skal deles i to
test('trinteksten om kniv eller varme kræver den rigtige voksen_hjaelp', () => {
  const trin3 = (text, voksen_hjaelp) => (d) => {
    d.recipeInstructions[2].text = text;
    Object.assign(d.recipeInstructions[2].tumbi, { voksen: true, voksen_hjaelp });
  };
  forventFejl('opskrifter/pandekager.json', trin3('Tænd ovnen.', 'kniv'), 'trin 3: teksten nævner «ovnen» (varme), så «voksen_hjaelp» skal være "varme", fandt "kniv"');
  forventFejl('opskrifter/pandekager.json', trin3('Hak melet fint.', 'varme'), 'trin 3: teksten nævner «Hak» (kniv, rivejern eller blender), så «voksen_hjaelp» skal være "kniv", fandt "varme"');
  for (const hjaelp of ['kniv', 'varme']) {
    forventFejl('opskrifter/pandekager.json', trin3('Hak smørret, og smelt det.', hjaelp),
      'trin 3: teksten nævner både «Hak» (kniv) og «smelt» (varme), men «voksen_hjaelp» kan kun være én af dem: del trinnet i to');
  }
});

// «Lad bollerne bage» er ovnen, også med verbet «vente» (code review 3, 19-10): teksten kræver en voksen og varme.
// Med verbet «bage» skal «tage-ud» komme bagefter. Boller trin 13 er «Bag bollerne i ovnen.», og trin 14 tager pladen ud
test('en pause, hvor der bages, kræver en voksen og varme', () => {
  const fil = 'opskrifter/boller.json';
  const bager = (verbum, voksen) => (d) => {
    const s = d.recipeInstructions[12];
    s.text = 'Lad bollerne bage i 12 minutter.';
    s.tumbi.verbum = verbum;
    if (!voksen) { delete s.tumbi.voksen; delete s.tumbi.voksen_hjaelp; }
  };
  forventFejl(fil, bager('vente', false), 'trin 13: teksten nævner «bage» (kniv, rivejern, blender eller varme), så trinnet skal have "voksen": true');
  forventGyldig(fil, bager('vente', true));
  forventGyldig(fil, bager('bage', true));
  forventFejl(fil, (d) => { bager('bage', true)(d); d.recipeInstructions.splice(13, 1); }, 'trin 13: når tiden i ovnen er gået, tager en voksen det ud');
});

// Det, der vises og læses op, er til køkkenet. Hvad kilden siger, og hvad der er et skøn, står i «tumbi.kilde»
test('noter om kilden og skøn står i tumbi.kilde, ikke i den synlige tekst', () => {
  const fil = 'opskrifter/koedsovs.json';
  forventFejl(fil, (d) => { d.recipeInstructions[2].tumbi.note = 'Kilden siger to gulerødder.'; }, 'trin 3 (noten): «Kilden» er en redaktionel note');
  forventFejl(fil, (d) => { d.recipeInstructions[2].text = 'Riv dem, som kilden siger.'; }, 'trin 3: «kilden» er en redaktionel note');
  forventFejl(fil, (d) => { d.recipeYield = 'ca. 4 personer (skøn)'; }, '«recipeYield»: «skøn» er en redaktionel note');
  forventFejl(fil, (d) => { d.recipeIngredient[0] = '1 spsk olie (kildens mål)'; }, 'ingrediens 1: «kildens» er en redaktionel note');
  forventFejl(fil, (d) => { d.description = 'Kødsovs, som kilden laver den.'; }, '«description»: «kilden» er en redaktionel note');
  // Flere bøjninger: kilder, kilderne, skønnet, skønnes, skønsmæssigt (code review 19-10)
  forventFejl(fil, (d) => { d.recipeInstructions[2].tumbi.note = 'Kilderne siger to gulerødder.'; }, 'trin 3 (noten): «Kilderne» er en redaktionel note');
  forventFejl(fil, (d) => { d.description = 'Kødsovs fra to kilder.'; }, '«description»: «kilder» er en redaktionel note');
  forventFejl(fil, (d) => { d.recipeYield = 'ca. 4 personer (skønnet)'; }, '«recipeYield»: «skønnet» er en redaktionel note');
  forventFejl(fil, (d) => { d.recipeYield = 'ca. 4 personer, skønnes det'; }, '«recipeYield»: «skønnes» er en redaktionel note');
  forventFejl(fil, (d) => { d.recipeIngredient[0] = '1 spsk olie (skønsmæssigt)'; }, 'ingrediens 1: «skønsmæssigt» er en redaktionel note');
  // Stammen fanger alle bøjninger og sammensatte ord (code review 3, 19-10)
  forventFejl(fil, (d) => { d.recipeInstructions[2].tumbi.note = 'Kildeteksten siger to gulerødder.'; }, 'trin 3 (noten): «Kildeteksten» er en redaktionel note');
  forventFejl(fil, (d) => { d.recipeYield = 'ca. 4 personer (skønsmæssig)'; }, '«recipeYield»: «skønsmæssig» er en redaktionel note');
  forventFejl(fil, (d) => { d.description = 'Kødsovs. Mængderne er skønnede.'; }, '«description»: «skønnede» er en redaktionel note');
  // Redskaberne står i printet under «Redskaber»
  forventFejl(fil, (d) => { d.tool.push('træske (kilden siger grydeske)'); }, 'redskab 8: «kilden» er en redaktionel note');
  // Undtagelserne: «kildevand», «skønt» (selvom) og «skønne» (smukke) er ikke et skøn
  forventGyldig(fil, (d) => { d.recipeInstructions[2].tumbi.note = 'Brug kildevand, hvis I har det. Skønt det tager tid.'; });
  forventGyldig(fil, (d) => { d.recipeInstructions[2].tumbi.note = 'To skønne gulerødder.'; });
});

// Kildenoten står i printets fod. Har den flere sætninger, slutter den med punktum (UI-review 4: alle seks sluttede uden).
// En kort betegnelse som «Egen tekst» er ikke en sætning og står uden punktum
test('en kildenote med flere sætninger slutter med punktum', () => {
  const fil = 'opskrifter/hytteostboller.json';
  forventFejl(fil, (d) => { d.tumbi.kilde = 'Arla: «Hytteostboller» (arla.dk). Trinene er egen tekst'; }, '«tumbi.kilde» har flere sætninger og skal slutte med punktum');
  forventGyldig(fil, (d) => { d.tumbi.kilde = 'Arla: «Hytteostboller» (arla.dk). Trinene er egen tekst.'; });
  // Udråbstegn og spørgsmålstegn slutter også en sætning (code review 19-10)
  forventGyldig(fil, (d) => { d.tumbi.kilde = 'Arla: «Hytteostboller» (arla.dk). Trinene er egen tekst!'; });
  forventGyldig(fil, (d) => { d.tumbi.kilde = 'Arla: «Hytteostboller» (arla.dk). Er trinene egen tekst?'; });
  forventGyldig(fil, (d) => { d.tumbi.kilde = 'Egen tekst'; });
  // «ca. 3 dl» er en forkortelse, ikke en ny sætning
  forventGyldig(fil, (d) => { d.tumbi.kilde = 'Egen tekst med ca. 3 dl mælk'; });
});

// Kilden står i printets fod, og printet viser ikke pris og grønt: butik og metode for dem står i «tumbi.ugeplan_kilde»,
// som ingen side viser (UI-review 2, 23-10)
test('pris og grønt står i tumbi.ugeplan_kilde, ikke i kilden på printet', () => {
  const fil = 'opskrifter/chili-con-carne.json';
  forventFejl(fil, (d) => { d.tumbi.kilde += ' Prisen er et skøn.'; }, '«tumbi.kilde» nævner «Pris», men printet viser ikke pris og grønt');
  forventFejl(fil, (d) => { d.tumbi.kilde += ' Fra 365discount.'; }, '«tumbi.kilde» nævner «365discount»');
  forventFejl(fil, (d) => { d.tumbi.kilde += ' Grønt er et skøn.'; }, '«tumbi.kilde» nævner «Grønt»');
  forventFejl(fil, (d) => { d.tumbi.kilde += ' Det er uden grønt.'; }, '«tumbi.kilde» nævner «grønt»');
  // Andre bøjninger og sammensætninger, store bogstaver og mellemrum (code review, 23-10)
  forventFejl(fil, (d) => { d.tumbi.kilde += ' Grøntet er uden bælgfrugter.'; }, '«tumbi.kilde» nævner «Grønt»');
  forventFejl(fil, (d) => { d.tumbi.kilde += ' Kilopris fra Netto.'; }, '«tumbi.kilde» nævner «Kilopris»');
  forventFejl(fil, (d) => { d.tumbi.kilde += ' Hyldepriserne fra Rema.'; }, '«tumbi.kilde» nævner «Hyldepris»');
  forventFejl(fil, (d) => { d.tumbi.kilde += ' PRISEN ER ET SKØN.'; }, '«tumbi.kilde» nævner «PRIS»');
  forventFejl(fil, (d) => { d.tumbi.kilde += ' Fra 365 Discount.'; }, '«tumbi.kilde» nævner «365 Discount»');
  // Ord, der kun begynder sådan, er i orden: «grøntsager» er en vare, ikke ugeplanens tal
  forventGyldig(fil, (d) => { d.tumbi.kilde += ' Brug frosne grøntsager.'; });
  forventGyldig(fil, (d) => { d.tumbi.kilde += ' Grøntsagerne kan være frosne.'; });
  for (const v of ['', 'Prisen er et skøn', 42, null]) forventFejl(fil, (d) => { d.tumbi.ugeplan_kilde = v; }, '«tumbi.ugeplan_kilde» skal være en tekst, der slutter med punktum');
  // Noten kræves kun i ugeplanen (code review, 23-10)
  forventFejl(fil, (d) => { delete d.tumbi.ugeplan_kilde; }, '«tumbi.ugeplan» kræver «tumbi.ugeplan_kilde»');
  forventGyldig(fil, (d) => { delete d.tumbi.ugeplan; delete d.tumbi.ugeplan_kilde; });
});

test('voksen og voksen_hjaelp følges ad', () => {
  forventFejl('opskrifter/pandekager.json', (d) => { d.recipeInstructions[9].tumbi.voksen = 'ja'; }, 'trin 10: «voksen» skal være true');
  forventFejl('opskrifter/pandekager.json', (d) => { d.recipeInstructions[2].tumbi.voksen = false; }, 'trin 3: «voksen» skal være true (udelad feltet');
  forventFejl('opskrifter/pandekager.json', (d) => { d.recipeInstructions[2].tumbi.voksen = true; }, 'trin 3: "voksen": true kræver også «voksen_hjaelp»');
  forventFejl('opskrifter/boller.json', (d) => { delete d.recipeInstructions[12].tumbi.voksen; }, 'trin 13: «voksen_hjaelp» kræver også "voksen": true');
});

test('siger teksten, at den voksne gør det, skal trinnet være et voksen-trin', () => {
  // Trin 2-7 i samme ret får hver sin tekst. Kun fejlen om den voksne tælles: teksterne passer ikke til trinnenes ikoner
  const tekster = ['Den voksne hælder saften i.', 'Lad en voksen hælde.', 'Nu hælder den voksne.', 'Hæld saften i.', 'Lad dejen vokse.', 'Se kagen vokse sig stor.'];
  const fund = (felter) => {
    const m = kopi();
    try {
      const d = laes(m, 'opskrifter/pandekager.json');
      tekster.forEach((text, i) => { const s = d.recipeInstructions[i + 1]; s.text = text; Object.assign(s.tumbi, felter); });
      skriv(m, 'opskrifter/pandekager.json', d);
      return valider(m).fejl.filter((x) => x.includes('den voksne gør det')).map((x) => /trin (\d+)/.exec(x)[1]);
    } finally { ryd(m); }
  };
  assert.deepEqual(fund({}), ['2', '3', '4']);
  assert.deepEqual(fund({ voksen: true, voksen_hjaelp: 'andet' }), []);
});

test('«andet» er kun til trin uden kniv og varme', () => {
  forventFejl('opskrifter/honninghjerter.json', (d) => { d.recipeInstructions[1].tumbi.voksen_hjaelp = 'andet'; }, 'trin 2: verbet «smelte» skal have "voksen": true og "voksen_hjaelp": "varme"');
  // Ordvagten: «ovnen» i teksten er varme, også når verbet ikke kræver det
  forventFejl('opskrifter/pandekager.json', (d) => { Object.assign(d.recipeInstructions[2], { text: 'Tænd ovnen.' }); Object.assign(d.recipeInstructions[2].tumbi, { voksen: true, voksen_hjaelp: 'andet' }); },
    'trin 3: teksten nævner «ovnen» (varme), så «voksen_hjaelp» skal være "varme", fandt "andet"');
});

test('id skal passe til filnavnet', () => {
  forventFejl('opskrifter/boller.json', (d) => { d.tumbi.id = 'boller2'; }, 'tumbi.id "boller2" passer ikke til filnavnet «boller»');
});

test('index.json skal passe til filerne', () => {
  forventFejl('opskrifter/index.json', (d) => { const g = gruppe(d, 'broed-og-pizza'); g.retter = g.retter.filter((x) => x !== 'boller'); }, 'opskrifter/boller.json: står ikke i opskrifter/index.json');
  forventFejl('opskrifter/index.json', (d) => { gruppe(d, 'ko').retter.push('lasagne'); }, 'retten «lasagne» findes ikke');
  forventFejl('opskrifter/index.json', (d) => { gruppe(d, 'broed-og-pizza').retter.push('boller'); }, 'id «boller» står der to gange');
});

// Forsiden har en knap pr. gruppe, og hver ret står i præcis én af dem
test('hver ret står i præcis én kendt gruppe', () => {
  forventFejl('opskrifter/index.json', (d) => { gruppe(d, 'soede-sager').retter.push('boller'); }, '«boller» står i to grupper (broed-og-pizza og soede-sager)');
  forventFejl('opskrifter/index.json', (d) => { d.grupper[0].id = 'forretter'; }, 'ukendt gruppe «forretter»');
  forventFejl('opskrifter/index.json', (d) => { gruppe(d, 'broed-og-pizza').id = 'ko'; }, 'gruppen «ko» står der to gange');
  // Kød blev delt i Gris og Ko i v11: en index.json med den gamle gruppe afvises
  forventFejl('opskrifter/index.json', (d) => { gruppe(d, 'ko').id = 'koed'; }, 'ukendt gruppe «koed»');
  forventFejl('opskrifter/index.json', (d) => { gruppe(d, 'broed-og-pizza').retter = []; }, 'gruppen «broed-og-pizza» skal have mindst én ret');
  forventFejl('opskrifter/index.json', (d) => { gruppe(d, 'broed-og-pizza').navn = 'Bagværk'; }, 'gruppen «broed-og-pizza»: ukendt felt «navn»');
  forventFejl('opskrifter/index.json', (d) => { d.version = 1; d.retter = d.grupper.flatMap((g) => g.retter); delete d.grupper; }, '«version» skal være 2');
  forventFejl('opskrifter/index.json', (d) => { delete d.grupper; }, '«grupper» skal være en liste med mindst én gruppe');
});

test('manglende felter og for lange sætninger', () => {
  forventFejl('opskrifter/koedsovs.json', (d) => { delete d.name; }, 'opskrifter/koedsovs.json: mangler «name»');
  forventFejl('opskrifter/koedsovs.json', (d) => { d.totalTime = '50 min'; }, '«totalTime» skal være en ISO 8601-varighed');
  forventFejl('opskrifter/koedsovs.json', (d) => { d.recipeInstructions[3].text = 'Brun kødet i gryden ved høj varme i otte lange minutter.'; }, 'trin 4: teksten er for lang');
  forventFejl('opskrifter/koedsovs.json', (d) => { d.recipeInstructions[3].tumbi.farve = 'rød'; }, 'trin 4: ukendt felt «tumbi.farve»');
});

// Frikadeller trin 12 former farsen, som har både kød og æg i (trin 8 og 9). Uden vasken i trin 13 meldes begge
test('råt kød uden «vask hænderne» bagefter', () => {
  forventFejl('opskrifter/frikadeller.json', (d) => { d.recipeInstructions = d.recipeInstructions.filter((s, i) => i !== 12); },
    'trin 12: rører råt kød eller æg (koed, aeg) (dejen med koed, aeg fra trin 9 er stadig rå), men der kommer ikke et «vaske-haender»-trin bagefter');
});

// At forme farsen eller rulle dejen ud rører det rå lige så meget som at ælte den (code review 19-10).
// Tunfrikadeller: hænderne vaskes mellem æggene (trin 8) og formningen, og bagefter er der ingen vask
test('fars og dej med råt æg: hænderne vaskes efter formningen, ikke før', () => {
  for (const v of ['rulle', 'kagerulle', 'forme', 'stikke-ud']) {
    forventFejl('opskrifter/tunfrikadeller.json', (d) => {
      const r = d.recipeInstructions;
      const form = r.findIndex((s) => s.tumbi.verbum === 'rulle');
      r[form].tumbi.verbum = v;
      const [vask] = r.splice(form + 1, 1);
      r.splice(form, 0, vask);
    }, 'trin 10: rører råt kød eller æg (aeg) (dejen med aeg fra trin 8 er stadig rå), men der kommer ikke et «vaske-haender»-trin bagefter');
  }
});

// Code review 20-10: stilken blev stukket i calzonen efter penslingen og håndvasken, altså i råt æg
test('pynte efter en pensling med æg rører det rå æg, indtil der er bagt', () => {
  const fil = 'opskrifter/graeskar-calzone.json';
  forventFejl(fil, (d) => {
    const r = d.recipeInstructions;
    const [stilk] = r.splice(r.findIndex((s) => s.tumbi.verbum === 'pynte'), 1);
    r.splice(r.findIndex((s) => s.tumbi.verbum === 'bage'), 0, stilk);
  }, 'trin 11: rører råt kød eller æg (aeg) (aeg fra penslingen i trin 8 er stadig råt), men der kommer ikke et «vaske-haender»-trin bagefter');
  // Vasker barnet hænderne igen efter pyntningen, er det i orden
  forventGyldig(fil, (d) => {
    const r = d.recipeInstructions;
    const [stilk] = r.splice(r.findIndex((s) => s.tumbi.verbum === 'pynte'), 1);
    const bag = r.findIndex((s) => s.tumbi.verbum === 'bage');
    r.splice(bag, 0, stilk, { '@type': 'HowToStep', text: 'Vask hænderne.', tumbi: { verbum: 'vaske-haender' } });
  });
  // At drysse rører ikke det penslede, og efter bagningen er ægget ikke råt (øjnene lægges på de varme boller)
  forventGyldig('opskrifter/heksefingre.json', () => {});
  forventGyldig('opskrifter/oejeboller.json', () => {});
});

// Code review 2, 20-10: at pakke ind og smuldre rører også det penslede, og det samme gør de verber, der former dejen.
// En pensling med æg, der aldrig bages eller steges, spises rå. Alle penslinger i retterne er med æg, så en pensling
// uden æg kan ikke prøves her
test('pakke ind, smuldre og forme efter en pensling med æg kræver en ny håndvask', () => {
  for (const v of ['pakke-ind', 'smuldre']) {
    forventFejl('opskrifter/mumiepoelser.json', (d) => {
      const r = d.recipeInstructions;
      const [rul] = r.splice(r.findIndex((s) => s.tumbi.verbum === 'pakke-ind'), 1);
      rul.tumbi.verbum = v;
      r.splice(r.findIndex((s) => s.tumbi.verbum === 'bage'), 0, rul);
    }, 'trin 5: rører råt kød eller æg (aeg) (aeg fra penslingen i trin 3 er stadig råt), men der kommer ikke et «vaske-haender»-trin bagefter');
  }
  for (const v of ['rulle', 'kagerulle', 'aelte', 'forme', 'stikke-ud']) {
    forventFejl('opskrifter/heksefingre.json', (d) => {
      const r = d.recipeInstructions;
      const pensl = r.findIndex((s) => s.tumbi.verbum === 'pensle');
      const flyt = r.splice(pensl, 2); // penslingen og håndvasken efter den
      const form = r.findIndex((s) => s.tumbi.verbum === 'rulle');
      r[form].tumbi.verbum = v;
      r.splice(form, 0, ...flyt);
    }, 'trin 6: rører råt kød eller æg (aeg) (aeg fra penslingen i trin 4 er stadig råt), men der kommer ikke et «vaske-haender»-trin bagefter');
  }
});

test('en pensling med æg skal bages eller steges bagefter', () => {
  const fil = 'opskrifter/graeskar-calzone.json';
  forventFejl(fil, (d) => {
    const r = d.recipeInstructions;
    const flyt = r.splice(r.findIndex((s) => s.tumbi.verbum === 'pensle'), 2); // penslingen og håndvasken efter den
    r.splice(r.findIndex((s) => s.tumbi.verbum === 'tage-ud') + 1, 0, ...flyt);
  }, 'trin 12: penslet med råt æg (aeg), men der bages eller steges ikke bagefter');
  // Stegning tæller som bagning: efter den er ægget ikke råt, og stilken må stikkes i uden en ny håndvask
  forventGyldig(fil, (d) => {
    const r = d.recipeInstructions;
    const [stilk] = r.splice(r.findIndex((s) => s.tumbi.verbum === 'pynte'), 1);
    const bag = r.findIndex((s) => s.tumbi.verbum === 'bage');
    r[bag].tumbi.verbum = 'stege';
    r.splice(bag + 1, 0, stilk);
  });
});

// Efter stegningen eller bagningen er dejen ikke rå længere (code review 3, 19-10): at rulle pandekagen sammen eller
// bollerne i et viskestykke rører ikke råt æg. «koge» tæller med vilje ikke: det er ofte noget andet, der varmes
// (smør eller mælk i en lille gryde), mens dejen er rå
// Review K1 (15-11): nuggets-bidderne blev penslet med olie efter håndvasken, men kyllingen i dem er rå, til de er bagt.
// Penslen og hånden, der holder bidden, rører det rå kød igen, så hænderne vaskes igen før ovnen
test('pensle efter råt kød rører det rå kød, indtil det er bagt, stegt eller kogt', () => {
  const fil = 'opskrifter/kyllingenuggets-i-rispapir.json';
  const pensl = (r) => r.findIndex((s) => s.tumbi.verbum === 'pensle');
  const udenNyVask = (r) => { const p = pensl(r); if (r[p + 1].tumbi.verbum === 'vaske-haender') r.splice(p + 1, 1); };
  forventFejl(fil, (d) => udenNyVask(d.recipeInstructions),
    'trin 15: rører råt kød eller æg (koed) (koed fra trin 13 er stadig råt), men der kommer ikke et «vaske-haender»-trin bagefter');
  // Efter bagningen er kødet ikke råt: de bagte bidder kan pensles uden en ny håndvask
  forventGyldig(fil, (d) => {
    const r = d.recipeInstructions;
    udenNyVask(r);
    const [p] = r.splice(pensl(r), 1);
    r.splice(r.findIndex((s) => s.tumbi.verbum === 'tage-ud') + 1, 0, p);
  });
  // Juleskinken er kogt, før den glaseres
  forventGyldig('opskrifter/glaseret-juleskinke-af-hamburgerryg.json', () => {});
});

// Review U5 (17-11): «Pil bladene af persillen.» viste æg-billedet til «pille». Blade af krydderurter og grønkål
// plukkes med «plukke» (fra v12, 18-11; før med «smuldre»)
test('blade plukkes med «plukke», ikke med æg-billedet til «pille»', () => {
  const persille = (d) => d.recipeInstructions.find((s) => s.text === 'Pil bladene af persillen.');
  forventFejl('opskrifter/hvidloegsnaan.json', (d) => { persille(d).tumbi.verbum = 'pille'; },
    'trin 10: der plukkes blade, så brug verbet "plukke" (billedet til «pille» er et æg): «Pil bladene af persillen.»');
  forventFejl('opskrifter/mynte-lime-boble.json', (d) => { d.recipeInstructions[2].tumbi.verbum = 'pille'; }, 'trin 3: der plukkes blade');
  // Grønkål er det tredje blad i BLAD_IKONER (review K6: uden den overlevede en mutant uden «groenkaal»)
  forventFejl('opskrifter/groenkaal-ananas-smoothie.json', (d) => { trinMed(d, 'Pil bladene af grønkålens stilke.').st.tumbi.verbum = 'pille'; },
    ': der plukkes blade, så brug verbet "plukke" (billedet til «pille» er et æg): «Pil bladene af grønkålens stilke.»');
  // Jordbærrenes grønne top pilles stadig (ikonet er bærret, ikke et blad)
  forventGyldig('opskrifter/regnbue-smoothie.json', (d) => { assert.equal(d.recipeInstructions[8].tumbi.verbum, 'pille'); });
});

// Review U8 (17-11): karryen viste et bundt krydderurter (ing-krydderurt), selvom varen er et krydderi. Linjens billede
// er varens billede i VARER
test('ingredienslinjens ikon er varens ikon i VARER (karry er et krydderi)', () => {
  assert.equal(VARER.karry.ikon, 'krydderi', 'karry er et krydderi, ikke krydderurter');
  forventFejl('opskrifter/boller-i-karry.json', (d) => { d.tumbi.ingredienser.find((x) => x.vare === 'karry').ikon = 'krydderurt'; },
    'ingrediens 12: ikonet skal være varens ikon i VARER, "krydderi" for «karry», fandt "krydderurt"');
});

// De tre regler fra reviewet 17-11 (U4, F7 og F8) har hver sin test som K1, så en regel, der slås fra, ses
const erstat = (tekst, gammel, ny) => {
  assert.ok(tekst.includes(gammel), 'testen forventede «' + gammel + '» i «' + tekst + '»');
  return tekst.replace(gammel, ny);
};
const trinMed = (d, tekst) => {
  const i = d.recipeInstructions.findIndex((s) => s.text === tekst);
  assert.ok(i >= 0, 'testen forventede trinnet «' + tekst + '»');
  return { st: d.recipeInstructions[i], nr: i + 1 };
};

test('der drysses i en skål med «drysse-skaal», ikke med pizza-billedet til «drysse» (review U4)', () => {
  forventFejl('opskrifter/hvidloegsnaan.json', (d) => { trinMed(d, 'Drys bagepulver og salt i skålen.').st.tumbi.verbum = 'drysse'; },
    ': der drysses i en skål, så brug verbet "drysse-skaal" (billedet til «drysse» er en pizza): «Drys bagepulver og salt i skålen.»');
  forventFejl('opskrifter/kartoffeltortilla-med-aerter-og-spinat.json', (d) => { trinMed(d, 'Drys salt, peber og ost i en stor skål.').st.tumbi.verbum = 'drysse'; },
    'så brug verbet "drysse-skaal"');
});

// v12 (18-11): ca. 70 si-trin viste målekanden til «haelde», og bladene, der plukkes, terningen til «smuldre». Dåsevaren i
// sien, skylningen og plukningen har nu hver sit billede, og validatoren holder dem der
test('si-trin og pluk-trin har deres egne billeder, ikke målekanden til «haelde» eller terningen til «smuldre» (v12)', () => {
  // De rigtige retter (før v12 havde de første 10 «haelde» eller «smuldre»)
  const forvent = [
    ['bedste-venners-pizza', 'Hæld majsen i en si.', 'si-daase'],
    ['kikaerteburger', 'Hæld kikærterne i en si, og skyl dem.', 'si-daase'],
    ['tarteletter-med-hoens-i-asparges', 'Hæld aspargesene i en si over en skål.', 'si-daase'],
    ['spinattaerte', 'Hæld spinaten i en si.', 'si-daase'],
    ['boller-i-karry', 'Skyl risene i en si.', 'skylle'],
    ['linse-dhal', 'Hæld linserne i en si, og skyl dem.', 'skylle'],
    ['sommer-cupcakes', 'Skyl jordbærrene.', 'skylle'],
    ['regnbue-smoothie', 'Skyl kanden under hanen.', 'skylle'],
    ['fiskefrikadeller-med-dilddip', 'Pluk dilden i små dotter.', 'plukke'],
    ['smash-burgere-med-ost', 'Pil fire blade af salaten, og skyl dem.', 'plukke'],
    // Æggene pilles med æg-billedet (før v12 «smuldre»)
    ['rugbroedsaften', 'Pil skallen af æggene.', 'pille'],
    // Saft gennem en si ned i kanden hældes stadig, og jordbærrenes grønne top pilles (U5)
    ['lyseroed-limonade', 'Hæld mosen gennem en si ned i kanden.', 'haelde'],
    ['regnbue-smoothie', 'Pil de grønne blade af jordbærrene.', 'pille'],
  ];
  for (const [id, tekst, verbum] of forvent) assert.equal(trinMed(laes(ROD, 'opskrifter/' + id + '.json'), tekst).st.tumbi.verbum, verbum, id + ': «' + tekst + '»');
  // Validatoren afviser de gamle verber og siger, hvilket billede der passer
  forventFejl('opskrifter/bedste-venners-pizza.json', (d) => { trinMed(d, 'Hæld majsen i en si.').st.tumbi.verbum = 'haelde'; },
    'trin 2: der hældes i en si, så brug verbet "si-daase" (billedet til «haelde» er en målekande over en skål): «Hæld majsen i en si.»');
  // Med dåseåbneren er det dåsen, også når der skylles bagefter
  forventFejl('opskrifter/kikaerteburger.json', (d) => { trinMed(d, 'Hæld kikærterne i en si, og skyl dem.').st.tumbi.verbum = 'haelde'; },
    ': der hældes i en si, så brug verbet "si-daase"');
  // Uden kniv og uden skylning drænes noget (spinaten): også dåse-billedet
  forventFejl('opskrifter/spinattaerte.json', (d) => { trinMed(d, 'Hæld spinaten i en si.').st.tumbi.verbum = 'haelde'; },
    ': der hældes i en si, så brug verbet "si-daase"');
  forventFejl('opskrifter/linse-dhal.json', (d) => { trinMed(d, 'Hæld linserne i en si, og skyl dem.').st.tumbi.verbum = 'haelde'; },
    ': der skylles, så brug verbet "skylle" (billedet til «haelde» er en målekande over en skål): «Hæld linserne i en si, og skyl dem.»');
  // Også uden en si i teksten
  forventFejl('opskrifter/sommer-cupcakes.json', (d) => { trinMed(d, 'Skyl jordbærrene.').st.tumbi.verbum = 'haelde'; },
    ': der skylles, så brug verbet "skylle"');
  forventFejl('opskrifter/fiskefrikadeller-med-dilddip.json', (d) => { trinMed(d, 'Pluk dilden i små dotter.').st.tumbi.verbum = 'smuldre'; },
    ': der plukkes blade, så brug verbet "plukke" (billedet til «smuldre» er en terning, der smuldres): «Pluk dilden i små dotter.»');
  // Salatbladene har ikonet «kaal», så her er det teksten, der fanger dem
  forventFejl('opskrifter/smash-burgere-med-ost.json', (d) => { trinMed(d, 'Pil fire blade af salaten, og skyl dem.').st.tumbi.verbum = 'smuldre'; },
    ': der plukkes blade, så brug verbet "plukke"');
});

// Review af v12 18-11 (mellem): «Hæld pastaen i en si.» med «haelde» og "varme" fik rådet «si-daase». Med kogende vand er
// det «si» (gryden over dørslaget), og den kolde dåse «si-daase» afvises, når hjælpen er "varme"
test('et si-trin med kogende vand ("varme") er «si», ikke den kolde dåse «si-daase» (review 18-11)', () => {
  const pasta = (d) => trinMed(d, 'Hæld pastaen i en si.').st.tumbi;
  const fejl = forventFejl('opskrifter/pastasalat-med-squash.json', (d) => { pasta(d).verbum = 'haelde'; },
    'trin 3: der sies med kogende vand ("voksen_hjaelp": "varme"), så brug verbet "si" (billedet til «haelde» er en målekande over en skål): «Hæld pastaen i en si.»');
  assert.ok(!fejl.some((f) => f.includes('"si-daase"')), 'rådet må ikke være «si-daase»:\n  ' + fejl.join('\n  '));
  forventFejl('opskrifter/pastasalat-med-squash.json', (d) => { pasta(d).verbum = 'si-daase'; },
    'trin 3: "si-daase" er en kold dåse; med kogende vand er verbet "si": «Hæld pastaen i en si.»');
});

// Review af v12 18-11 (lav): reglen vogtede kun mod «haelde». Den vogter nu også valget mellem de tre si-verber, og
// «si-daase», «skylle» og «plukke» står kun på et trin, hvis tekst passer til billedet
test('si-daase, skylle og plukke står kun, hvor teksten passer, og byttes ikke om (review 18-11)', () => {
  // Med dåseåbneren er det dåsen, også når der skylles bagefter, og uden kniv sien under hanen
  forventFejl('opskrifter/kikaerteburger.json', (d) => { trinMed(d, 'Hæld kikærterne i en si, og skyl dem.').st.tumbi.verbum = 'skylle'; },
    ': der hældes i en si, så brug verbet "si-daase" (billedet til «skylle» er en si under vandhanen): «Hæld kikærterne i en si, og skyl dem.»');
  forventFejl('opskrifter/linse-dhal.json', (d) => { trinMed(d, 'Hæld linserne i en si, og skyl dem.').st.tumbi.verbum = 'si-daase'; },
    ': der skylles, så brug verbet "skylle" (billedet til «si-daase» er en åben dåse over en si i vasken): «Hæld linserne i en si, og skyl dem.»');
  // Uden si og uden skylning, også saft og mos «gennem en si» ned i kanden (de hældes)
  const ingenSi = (verbum) => ': verbet "' + verbum + '" er ' + (verbum === 'skylle' ? 'en si under vandhanen' : 'en åben dåse over en si i vasken')
    + ', men teksten hælder ikke noget i en si og skyller ikke (saft og mos «gennem en si» hældes med "haelde"): «';
  forventFejl('opskrifter/bedste-venners-pizza.json', (d) => { trinMed(d, 'Drys oregano over.').st.tumbi.verbum = 'si-daase'; }, ingenSi('si-daase') + 'Drys oregano over.»');
  forventFejl('opskrifter/rugbroedsaften.json', (d) => { trinMed(d, 'Pil skallen af æggene.').st.tumbi.verbum = 'skylle'; }, ingenSi('skylle') + 'Pil skallen af æggene.»');
  forventFejl('opskrifter/lyseroed-limonade.json', (d) => { trinMed(d, 'Hæld mosen gennem en si ned i kanden.').st.tumbi.verbum = 'si-daase'; },
    ingenSi('si-daase') + 'Hæld mosen gennem en si ned i kanden.»');
  // «plukke» kræver blade i teksten: ikke æggene, ikke tørret oregano (ikonet «krydderurt» alene er ikke blade, der plukkes)
  // og ikke jordbærrenes grønne top (U5)
  const ingenBlade = ': verbet "plukke" er blade, der plukkes af en kvist, men teksten plukker ingen blade («Pluk …» eller «Pil … blade …»; jordbærrenes grønne top er "pille"): «';
  forventFejl('opskrifter/rugbroedsaften.json', (d) => { trinMed(d, 'Pil skallen af æggene.').st.tumbi.verbum = 'plukke'; }, ingenBlade + 'Pil skallen af æggene.»');
  forventFejl('opskrifter/bedste-venners-pizza.json', (d) => { trinMed(d, 'Drys oregano over.').st.tumbi.verbum = 'plukke'; }, ingenBlade + 'Drys oregano over.»');
  forventFejl('opskrifter/regnbue-smoothie.json', (d) => { trinMed(d, 'Pil de grønne blade af jordbærrene.').st.tumbi.verbum = 'plukke'; },
    ingenBlade + 'Pil de grønne blade af jordbærrene.»');
});

// Review af v12 18-11 (lav): «Pil fire blade af salaten, og skyl dem.» med «haelde» fik rådet «skylle». Pluk-teksten regnes
// først: bladene plukkes, og skylningen hører med. Kun teksten tæller, ikke ikonet «krydderurt» (det sidder også på tørret
// oregano og paprika), så «Kom basilikum, kerner, ost og hvidløg i bægeret.» hældes stadig
test('blade, der plukkes og skylles, er «plukke», ikke «skylle» (review 18-11)', () => {
  const salat = 'Pil fire blade af salaten, og skyl dem.';
  for (const [verbum, billede] of [['haelde', 'en målekande over en skål'], ['skylle', 'en si under vandhanen']]) {
    const fejl = forventFejl('opskrifter/smash-burgere-med-ost.json', (d) => { trinMed(d, salat).st.tumbi.verbum = verbum; },
      ': der plukkes blade, så brug verbet "plukke" (billedet til «' + verbum + '» er ' + billede + '): «' + salat + '»');
    assert.ok(!fejl.some((f) => f.includes('der skylles')), 'si/skyl-rådet springes over, når der plukkes blade:\n  ' + fejl.join('\n  '));
  }
  forventGyldig('opskrifter/bolle-med-spegepoelse-og-pesto.json', (d) => {
    const { st } = trinMed(d, 'Kom basilikum, kerner, ost og hvidløg i bægeret.');
    assert.equal(st.tumbi.verbum, 'haelde');
    assert.ok(st.tumbi.ikoner.includes('krydderurt'));
  });
});

// Review af v12 18-11 (lav): «Smuldr oregano over.» med ikonet «krydderurt» fik rådet «plukke». Tørret oregano smuldres,
// så «smuldre» vurderes kun efter teksten («Pluk …», «Pil … blade …»)
test('tørrede krydderurter smuldres: «smuldre» vurderes kun efter teksten (review 18-11)', () => {
  forventGyldig('opskrifter/bedste-venners-pizza.json', (d) => {
    const { st } = trinMed(d, 'Drys oregano over.');
    assert.deepEqual(st.tumbi.ikoner, ['krydderurt']);
    st.text = 'Smuldr oregano over.';
    st.tumbi.verbum = 'smuldre';
  });
  forventFejl('opskrifter/fiskefrikadeller-med-dilddip.json', (d) => { trinMed(d, 'Pluk dilden i små dotter.').st.tumbi.verbum = 'smuldre'; },
    ': der plukkes blade, så brug verbet "plukke" (billedet til «smuldre» er en terning, der smuldres): «Pluk dilden i små dotter.»');
});

// Review af v12 18-11 (lav): ordmønstrene i si- og pluk-reglen (SKYL_ORD, GENNEM_SI, PLUK_TEKST og SI_ORD), én test hver
test('«skyld» er ikke en skylning (review 18-11)', () => {
  forventGyldig('opskrifter/bedste-venners-pizza.json', (d) => {
    const { st } = trinMed(d, 'Hæld majsen i en si.');
    st.text = 'Hæld majsen i skålen for en sikkerheds skyld.';
    st.tumbi.verbum = 'haelde';
  });
});

test('saft «gennem en fin si» hældes som «gennem en si» (review 18-11)', () => {
  for (const tekst of ['Hæld mosen gennem en fin si ned i kanden.', 'Hæld mosen gennem den fine si ned i kanden.']) {
    forventGyldig('opskrifter/lyseroed-limonade.json', (d) => { trinMed(d, 'Hæld mosen gennem en si ned i kanden.').st.text = tekst; });
  }
});

test('«Pil salatbladene af …» og «Pil et blad af …» er blade, der plukkes (review 18-11)', () => {
  for (const [fil, gammel, tekst] of [
    ['kylling-salatbaade-med-ris', 'Pil bladene af salaten, og skyl dem.', 'Pil salatbladene af, og skyl dem.'],
    ['smash-burgere-med-ost', 'Pil fire blade af salaten, og skyl dem.', 'Pil et blad af salaten.'],
  ]) {
    forventFejl('opskrifter/' + fil + '.json', (d) => {
      const { st } = trinMed(d, gammel);
      st.text = tekst;
      st.tumbi.verbum = 'smuldre';
    }, ': der plukkes blade, så brug verbet "plukke" (billedet til «smuldre» er en terning, der smuldres): «' + tekst + '»');
  }
});

test('et dørslag er en si (review 18-11)', () => {
  for (const tekst of ['Hæld majsen i et dørslag.', 'Hæld majsen i dørslaget.']) {
    forventFejl('opskrifter/bedste-venners-pizza.json', (d) => {
      const { st } = trinMed(d, 'Hæld majsen i en si.');
      st.text = tekst;
      st.tumbi.verbum = 'haelde';
    }, ': der hældes i en si, så brug verbet "si-daase" (billedet til «haelde» er en målekande over en skål): «' + tekst + '»');
  }
});

test('kødet tjekkes i trinnet, der koger, ikke når barnet smager (review F7)', () => {
  let nr;
  forventFejl('opskrifter/japansk-keema-karry.json', (d) => {
    const t = trinMed(d, 'Smag på karryen.');
    nr = t.nr;
    t.st.tumbi.note += ' Kødet skal være gennemstegt uden noget lyserødt.';
  }, ': barnet smager her, så tjekket af kødet hører til i trinnet før, der steger eller koger');
  assert.equal(nr, 13);
  // Med stort forbogstav i starten af en sætning gælder reglen også
  forventFejl('opskrifter/japansk-keema-karry.json', (d) => { trinMed(d, 'Smag på karryen.').st.tumbi.note += ' Lyserødt kød skal tilbage i gryden.'; },
    ': barnet smager her, så tjekket af kødet hører til i trinnet før');
  // Kun «gennemstegt» (review K6: med begge ord i samme note overlevede en mutant, der kun kendte «lyserød»)
  forventFejl('opskrifter/japansk-keema-karry.json', (d) => { trinMed(d, 'Smag på karryen.').st.tumbi.note += ' Er kødet gennemstegt?'; },
    ': barnet smager her, så tjekket af kødet hører til i trinnet før');
});

test('en ret med karry, der nævner sine allergener, nævner også karryen (review F8)', () => {
  forventFejl('opskrifter/kylling-i-karry.json', (d) => { d.description = erstat(d.description, 'bouillonens og karryens pakke', 'bouillonens pakke'); },
    '«description» nævner allergenerne, men ikke karryen (den kan have selleri, sennep eller gluten)');
  forventFejl('opskrifter/kylling-i-karry.json', (d) => {
    const st = d.recipeInstructions[0].tumbi;
    st.note = erstat(st.note, 'bouillonens og karryens pakke', 'bouillonens pakke');
  }, 'noten i trin 1 nævner allergenerne, men ikke karryen');
  // En ret med karry nævner altid sine allergener, også når karryen er den eneste (tillæg til review F8, 17-11)
  forventFejl('opskrifter/kyllingekarry.json', (d) => { d.description = erstat(d.description, ' Allergener: afhænger af karryen; tjek pakken, fx for selleri, sennep og gluten.', ''); },
    'retten har karry, så «description» skal nævne allergenerne');
  forventFejl('opskrifter/kyllingekarry.json', (d) => { delete d.recipeInstructions[0].tumbi.note; },
    'retten har karry, så noten i trin 1 skal nævne allergenerne');
  // En note, der ikke nævner allergenerne, er ikke nok (review K4: uden mønsteret «Retten (kan )indeholde» slap den igennem)
  forventFejl('opskrifter/kyllingekarry.json', (d) => { d.recipeInstructions[0].tumbi.note = 'Med sæbe.'; },
    'retten har karry, så noten i trin 1 skal nævne allergenerne');
});

// Review K1-K3 (17-11): allergenerne i en købt vare afhænger af mærket, så teksten sender den voksne til pakken
test('en karryret sender den voksne til pakken for købte varer (review K1-K3)', () => {
  forventFejl('opskrifter/linse-dhal.json', (d) => { d.description = erstat(d.description, 'tjek naanbrødets og karryens pakke', 'tjek karryens pakke'); },
    '«description»: allergenerne i naanbrødet afhænger af mærket, så teksten skal sende den voksne til pakken');
  forventFejl('opskrifter/linse-dhal.json', (d) => {
    const st = d.recipeInstructions[0].tumbi;
    st.note = erstat(st.note, 'Tjek naanbrødets og karryens pakke', 'Tjek karryens pakke');
  }, 'noten i trin 1: allergenerne i naanbrødet afhænger af mærket');
  // K2: ketchuppen kan have selleri eller sennep
  forventFejl('opskrifter/japansk-keema-karry.json', (d) => {
    const st = d.recipeInstructions[0].tumbi;
    st.note = erstat(st.note, 'Tjek karryens og ketchuppens pakke for flere allergener, fx selleri og sennep.', 'Tjek karryen for sennep og selleri.');
  }, 'noten i trin 1: allergenerne i ketchuppen afhænger af mærket');
  // K3: bouillonen kan have selleri, soja eller sennep, så «Tjek bouillonen for selleri» er for smal
  forventFejl('opskrifter/boller-i-karry.json', (d) => {
    d.description = erstat(d.description, 'tjek bouillonens og karryens pakke for flere allergener, fx selleri, soja og sennep',
      'tjek bouillonen for selleri; tjek karryens pakke for flere allergener, fx sennep');
  }, '«description»: allergenerne i bouillonen afhænger af mærket');
  forventFejl('opskrifter/koedkaal-med-makaroni.json', (d) => {
    const st = d.recipeInstructions[0].tumbi;
    st.note = erstat(st.note, 'Tjek makaroniens, bouillonens og karryens pakke for flere allergener, fx æg, selleri, soja og sennep.',
      'Tjek makaroniens og karryens pakke for flere allergener, fx æg, selleri og sennep. Tjek bouillonen for selleri.');
  }, 'noten i trin 1: allergenerne i bouillonen afhænger af mærket');
});

// Review K3 (17-11, ensartet ordlyd): pakken nævnes med eksempler efter «fx», så teksten ikke lover en fuld liste
// («oftest selleri, nogle gange soja eller sennep»)
test('en karryret nævner pakkens allergener med «fx», ikke som en fuld liste (review K3)', () => {
  forventFejl('opskrifter/boller-i-karry.json', (d) => {
    d.description = erstat(d.description, 'for flere allergener, fx selleri, soja og sennep', 'for allergener (oftest selleri, nogle gange soja eller sennep)');
  }, '«description»: pakken nævnes med eksempler efter «fx»');
  forventFejl('opskrifter/japansk-keema-karry.json', (d) => {
    const st = d.recipeInstructions[0].tumbi;
    st.note = erstat(st.note, 'pakke for flere allergener, fx selleri og sennep', 'pakke for selleri og sennep');
  }, 'noten i trin 1: pakken nævnes med eksempler efter «fx»');
  // «fx» skal stå i samme led som pakken, ikke et andet sted i teksten
  forventFejl('opskrifter/kylling-i-karry.json', (d) => {
    d.description = erstat(d.description, 'for flere allergener, fx selleri, soja og sennep.', 'for selleri, soja og sennep. Spis fx med naan.');
  }, '«description»: pakken nævnes med eksempler efter «fx»');
});

// Review K10 (17-11): allergener, en vare altid har (naanbrødet er gluten, yoghurten mælk), står fast i teksten. Pakken
// nævnes kun for resten. K15: makaronien er gluten, og dens pakke nævnes (den kan have æg)
test('en karryret nævner de faste allergener før pakken, og makaronien har sin pakke (review K10 og K15)', () => {
  forventFejl('opskrifter/linse-dhal.json', (d) => { d.description = erstat(d.description, 'Allergener: gluten (naanbrødet) og mælk', 'Allergener: mælk'); },
    '«description»: «naan» har altid gluten, så det står fast før pakken: «Allergener: gluten …»');
  forventFejl('opskrifter/linse-dhal.json', (d) => {
    const st = d.recipeInstructions[0].tumbi;
    st.note = erstat(st.note, 'Retten indeholder gluten (naanbrødet) og mælk (yoghurten).', 'Retten indeholder mælk (yoghurten).');
  }, 'noten i trin 1: «naan» har altid gluten, så det står fast før pakken: «Retten indeholder gluten …»');
  forventFejl('opskrifter/linse-dhal.json', (d) => {
    const st = d.recipeInstructions[0].tumbi;
    st.note = erstat(st.note, 'Retten indeholder gluten (naanbrødet) og mælk (yoghurten).', 'Retten indeholder gluten (naanbrødet).');
  }, 'noten i trin 1: «yoghurt» har altid mælk');
  // «Retten kan indeholde» er ikke fast
  forventFejl('opskrifter/koedkaal-med-makaroni.json', (d) => {
    const st = d.recipeInstructions[0].tumbi;
    st.note = erstat(st.note, 'Retten indeholder gluten (hvede i makaronien).', 'Retten kan indeholde gluten.');
  }, 'noten i trin 1: «makaroni» har altid gluten');
  forventFejl('opskrifter/koedkaal-med-makaroni.json', (d) => { d.description = erstat(d.description, 'tjek makaroniens, bouillonens', 'tjek bouillonens'); },
    '«description»: allergenerne i makaronien afhænger af mærket');
  // Kokosmælk er ikke mælk: kyllingekarryen nævner ingen faste allergener og er gyldig
  forventGyldig('opskrifter/kyllingekarry.json', () => {});
});

test('dejen er ikke rå efter stegning eller bagning', () => {
  const rul = (text) => ({ '@type': 'HowToStep', text, tumbi: { verbum: 'rulle' } });
  forventGyldig('opskrifter/pandekager.json', (d) => { d.recipeInstructions.splice(10, 0, rul('Rul pandekagen sammen.')); });
  forventGyldig('opskrifter/hytteostboller.json', (d) => { d.recipeInstructions.splice(13, 0, rul('Rul bollerne i et viskestykke.')); });
  forventFejl('opskrifter/pandekager.json', (d) => {
    d.recipeInstructions[8].tumbi.verbum = 'koge';
    d.recipeInstructions.splice(10, 0, rul('Rul pandekagen sammen.'));
  }, 'trin 11: rører råt kød eller æg (aeg) (dejen med aeg fra trin 7 er stadig rå)');
});

test('andre ingredienser mellem råt kød/æg og håndvasken', () => {
  forventFejl('opskrifter/pandekager.json', (d) => {
    d.recipeInstructions.splice(7, 0, { '@type': 'HowToStep', text: 'Hæld sukker i.', tumbi: { verbum: 'haelde', ikoner: ['sukker'] } });
  }, 'trin 8: rører sukker med hænder, der har rørt råt kød eller æg i trin 7');
});

// Står råt kød eller æg i ingredienserne, men på intet trin, kan validatoren ikke se, hvornår hænderne skal vaskes
test('råt kød og æg i ingredienserne skal stå på et trin', () => {
  const udenIkon = (ik) => (d) => {
    for (const s of d.recipeInstructions) {
      if (!s.tumbi.ikoner) continue;
      s.tumbi.ikoner = s.tumbi.ikoner.filter((x) => x !== ik);
      if (!s.tumbi.ikoner.length) delete s.tumbi.ikoner;
    }
  };
  forventFejl('opskrifter/pandekager.json', udenIkon('aeg'), '«aeg» står i ingredienserne, men intet trin har ikonet');
  forventFejl('opskrifter/frikadeller.json', udenIkon('koed'), '«koed» står i ingredienserne, men intet trin har ikonet');
});

// Reglerne for råt kød og æg bygger på ikonet. Står der æg eller kød i ingrediensen, skal ikonet være «koed» eller «aeg»,
// ellers slipper «3 æg» med mælke-ikonet uden håndvask (code review 19-10). Trinenes ikon skiftes med, så kun ordet afslører det
test('æg og kød i ingredienserne skal have ikonet koed eller aeg', () => {
  forventFejl('opskrifter/pandekager.json', (d) => {
    d.tumbi.ingredienser[2].ikon = 'maelk';
    for (const s of d.recipeInstructions) if (s.tumbi.ikoner) s.tumbi.ikoner = s.tumbi.ikoner.map((x) => (x === 'aeg' ? 'maelk' : x));
  }, 'ingrediens 3: «æg» er råt kød eller æg, så ikonet skal være "koed" eller "aeg", fandt "maelk"');
  forventFejl('opskrifter/koedsovs.json', (d) => {
    d.tumbi.ingredienser[1].ikon = 'tomat';
    for (const s of d.recipeInstructions) if (s.tumbi.ikoner) s.tumbi.ikoner = s.tumbi.ikoner.filter((x) => x !== 'koed');
  }, 'ingrediens 2: «oksekød» er råt kød eller æg, så ikonet skal være "koed" eller "aeg", fandt "tomat"');
  // Stammen fanger alle bøjninger og sammensatte ord (code review 3, 19-10): æggeblommer, laksefilet, baconterninger,
  // og kød, fars, flæsk og rejer inde i ordet
  forventFejl('opskrifter/pandekager.json', (d) => {
    d.recipeIngredient[2] = '3 æggeblommer';
    d.tumbi.ingredienser[2].ikon = 'maelk';
    for (const s of d.recipeInstructions) if (s.tumbi.ikoner) s.tumbi.ikoner = s.tumbi.ikoner.map((x) => (x === 'aeg' ? 'maelk' : x));
  }, 'ingrediens 3: «æggeblommer» er råt kød eller æg, så ikonet skal være "koed" eller "aeg", fandt "maelk"');
  // En ny linje sidst i kødsovsen (ingrediens 13) med et ikon, der ikke er råt. Mængden er tallet og enheden
  const ny = (linje, ikon) => (d) => {
    udenUgeplan(d);
    udenBrug(d);
    d.recipeIngredient.push(linje);
    d.tumbi.ingredienser.push({ ikon, maengde: linje.split(' ').slice(0, linje.split(' ').length > 2 ? 2 : 1).join(' ') });
  };
  for (const [linje, ord] of [
    ['200 g laksefilet', 'laksefilet'], ['100 g baconterninger', 'baconterninger'], ['300 g torskefilet', 'torskefilet'],
    ['200 g tigerrejer', 'tigerrejer'], ['200 g stegeflæsk', 'stegeflæsk'], ['400 g kyllingebryst', 'kyllingebryst'],
    ['1 stk medisterpølse', 'medisterpølse'], ['500 g oksefars', 'oksefars'], ['2 æggehvider', 'æggehvider'],
  ]) {
    forventFejl('opskrifter/koedsovs.json', ny(linje, 'ost'), 'ingrediens 13: «' + ord + '» er råt kød eller æg, så ikonet skal være "koed" eller "aeg", fandt "ost"');
  }
  // Undtagelserne: kogt bouillon og fond, fiskesauce og «ægte»
  for (const linje of ['1 l kyllingebouillon', '1 l kyllingefond', '2 tsk fiskesauce', '1 l fiskefond']) forventGyldig('opskrifter/koedsovs.json', ny(linje, 'bouillon'));
  // Færdige pølser og pålæg (20-10): ikonerne «poelse» og «skinke». «kyllingetern» kan være rå og er ikke undtaget
  forventGyldig('opskrifter/koedsovs.json', ny('10 kyllingepølser', 'poelse'));
  forventGyldig('opskrifter/koedsovs.json', ny('100 g kyllingepålæg', 'skinke'));
  forventFejl('opskrifter/koedsovs.json', ny('100 g kyllingetern', 'skinke'), 'ingrediens 13: «kyllingetern» er råt kød eller æg, så ikonet skal være "koed" eller "aeg", fandt "skinke"');
  forventGyldig('opskrifter/koedsovs.json', ny('1 tsk ægte vanilje', 'sukker'));
});

// En pause (vente) med råt kød eller æg på hænderne: barnet går fra køkkenet uden at vaske sig.
// Pandekager får en pause mellem æggene (trin 7) og vasken
test('ingen pause med råt kød eller æg på hænderne', () => {
  forventFejl('opskrifter/pandekager.json', (d) => {
    d.recipeInstructions.splice(7, 0, { '@type': 'HowToStep', text: 'Lad dejen hvile.', tumbi: { verbum: 'vente', timer_sek: 600 } });
  }, 'trin 8: en pause med råt kød eller æg på hænderne fra trin 7');
});

// En timer med råt kød eller æg på hænderne er også en pause (code review 21-10 fund 5): kødsovsen brunede kødet i
// 8 minutter med timer på trinnet, hvor barnet lagde det rå kød i gryden, og håndvasken kom først bagefter
test('ingen timer med råt kød eller æg på hænderne', () => {
  // Kødsovsen som før 22-10: timeren på trinnet med kødet
  forventFejl('opskrifter/koedsovs.json', (d) => { d.recipeInstructions[3].tumbi.timer_sek = 480; },
    'trin 4: en timer med råt kød eller æg på hænderne');
  // Pandekager: et trin med timer mellem æggene (trin 7) og vasken, uden ingredienser, så kun timer-reglen kan fange det
  forventFejl('opskrifter/pandekager.json', (d) => {
    d.recipeInstructions.splice(7, 0, { '@type': 'HowToStep', text: 'Pisk dejen i 2 minutter.', tumbi: { verbum: 'piske', timer_sek: 120 } });
  }, 'trin 8: en timer med råt kød eller æg på hænderne fra trin 7');
  // Æltningen med timer er barnets eget arbejde i dejen, ikke en pause (pizzasneglene, trin 7), men kun æltningen
  forventGyldig('opskrifter/pizzasnegle.json', (d) => { assert.equal(d.recipeInstructions[6].tumbi.verbum, 'aelte'); });
  forventFejl('opskrifter/pizzasnegle.json', (d) => { d.recipeInstructions[6].tumbi.verbum = 'roere'; },
    'trin 7: en timer med råt kød eller æg på hænderne fra trin 6');
  // Æltningen er kun undtaget, når det rå er i dejen: efter kødet i gryden står barnet ved timeren med råt på hænderne
  forventFejl('opskrifter/koedsovs.json', (d) => {
    d.recipeInstructions.splice(4, 0, { '@type': 'HowToStep', text: 'Ælt dejen i 5 minutter.', tumbi: { verbum: 'aelte', timer_sek: 300 } });
  }, 'trin 5: en timer med råt kød eller æg på hænderne fra trin 4');
});

// Dej med råt æg (eller kød) er først indarbejdet efter æltningen: en vask mellem ægget og æltningen er ikke nok.
// Boller får et æg i dejen før æltningen (trin 7), og efter æltningen rører barnet salt
test('dej med råt æg: hænderne vaskes efter æltningen, ikke før', () => {
  const aeg = { '@type': 'HowToStep', text: 'Rør ægget i dejen.', tumbi: { verbum: 'roere', ikoner: ['aeg'] } };
  const vask = { '@type': 'HowToStep', text: 'Vask hænderne.', tumbi: { verbum: 'vaske-haender' } };
  const salt = { '@type': 'HowToStep', text: 'Drys salt på.', tumbi: { verbum: 'drysse', ikoner: ['salt'] } };
  const aelteIdx = (d) => d.recipeInstructions.findIndex((s) => s.tumbi.verbum === 'aelte');
  // Æg, vask, ælt, salt: saltet røres med æg-dej på fingrene
  forventFejl('opskrifter/boller.json', (d) => {
    const a = aelteIdx(d);
    d.recipeInstructions.splice(a, 0, aeg, vask);
    d.recipeInstructions.splice(a + 3, 0, salt);
  }, 'trin 10: rører salt med hænder, der har rørt råt kød eller æg i trin 9 (dejen med aeg fra trin 7');
  // Æg, ælt, og ingen vask før saltet (meldes allerede fra æg-trinnet)
  forventFejl('opskrifter/boller.json', (d) => {
    const a = aelteIdx(d);
    d.recipeInstructions.splice(a, 0, aeg);
    delete d.recipeInstructions[a + 1].tumbi.ikoner;
    d.recipeInstructions.splice(a + 2, 0, salt);
  }, 'trin 9: rører salt med hænder, der har rørt råt kød eller æg i trin 7.');
  // Æg, ælt, vask, salt: i orden
  forventGyldig('opskrifter/boller.json', (d) => {
    const a = aelteIdx(d);
    d.recipeInstructions.splice(a, 0, aeg);
    delete d.recipeInstructions[a + 1].tumbi.ikoner;
    d.recipeInstructions.splice(a + 2, 0, vask, salt);
  });
});

test('ingrediens-ikoner skal være kendte og passe til mængden', () => {
  forventFejl('opskrifter/pandekager.json', (d) => { d.tumbi.ingredienser[0].ikon = 'kanel'; }, 'ingrediens 1: ukendt ikon "kanel"');
  forventFejl('opskrifter/pandekager.json', (d) => { d.tumbi.ingredienser[0].maengde = '3 dl'; }, 'ingrediens 1: mængden «3 dl» passer ikke til «200 g hvedemel»');
  forventFejl('opskrifter/pandekager.json', (d) => { d.tumbi.ingredienser.pop(); }, '«tumbi.ingredienser» har 6 linjer, men recipeIngredient har 7');
  forventFejl('opskrifter/pandekager.json', (d) => { d.recipeInstructions[1].tumbi.ikoner = ['chorizo']; }, 'trin 2: ikonet «chorizo» er ikke blandt rettens ingredienser');
});

test('navne, som alle objekter arver (constructor, toString), er ikke gyldige id\'er', () => {
  forventFejl('opskrifter/pandekager.json', (d) => { d.tumbi.ingredienser[0].ikon = 'constructor'; }, 'ingrediens 1: ukendt ikon "constructor"');
  forventFejl('opskrifter/pandekager.json', (d) => { d.recipeInstructions[2].tumbi.ikoner = ['toString']; }, 'trin 3: ukendt ikon "toString"');
  forventFejl('opskrifter/pandekager.json', (d) => { d.recipeInstructions[2].tumbi.verbum = 'valueOf'; }, 'trin 3: ukendt verbum "valueOf"');
  forventFejl('opskrifter/pandekager.json', (d) => { Object.assign(d.recipeInstructions[2].tumbi, { voksen: true, voksen_hjaelp: 'toString' }); },
    'trin 3: «voksen_hjaelp» skal være "kniv", "varme", "andet", fandt "toString"');
});

// Ugeplanen (docs/ugeplan-plan.md, afsnit 4). iUgeplan giver kødsovsen alle felterne (de samme, uanset om den rigtige
// opskrift har dem), så hver test kan ødelægge én ting. Linjerne følger recipeIngredient; basisvarerne har ingen mængde
const KOEDSOVS_VARER = [
  ['olie'], ['hakket-oksekoed', 500, 'g'], ['loeg', 1, 'stk'], ['hvidloeg', 2, 'fed'], ['gulerod', 2, 'stk'], ['hakkede-tomater', 800, 'g'],
  ['tomatpure', 30, 'g'], ['oregano'], ['salt'], ['peber'], ['spaghetti', 400, 'g'], ['revet-ost', 100, 'g'],
];
function iUgeplan(d) {
  Object.assign(d.tumbi, { ugeplan: true, portioner: 4, pris_kr: 90, pris_dato: '2026-10', groent_g: 1100 });
  // Retten med mere grønt (js/groent.js) har sin egen pris og sit eget grønt: lavere pris og mindst lige så meget grønt
  if (d.tumbi.mere_groent) Object.assign(d.tumbi.mere_groent, { pris_kr: 67, groent_g: 1100 });
  d.tumbi.ingredienser.forEach((x, i) => {
    const [vare, antal, enhed] = KOEDSOVS_VARER[i];
    delete x.antal;
    delete x.enhed;
    Object.assign(x, antal === undefined ? { vare } : { vare, antal, enhed });
  });
}
// Den rigtige kødsovs er i ugeplanen. Tests af andre regler, der tilføjer en linje uden «vare» eller et tredje knivtrin, tager den ud først
function udenUgeplan(d) { delete d.tumbi.ugeplan; }
// Kødsovsen har «brug» på trinnene (v21), så en ny linje på listen skulle også bruges. Det er ikke den regel, testen handler om
const udenBrug = (d) => { for (const s of [...d.recipeInstructions, ...(d.tumbi.mere_groent?.nye_trin ?? [])]) delete s.tumbi.brug; };
const KS = 'opskrifter/koedsovs.json';
const ugeplanFejl = (ret, forventet) => forventFejl(KS, (d) => { iUgeplan(d); ret(d); }, forventet);
const ugeplanGyldig = (ret) => forventGyldig(KS, (d) => { iUgeplan(d); ret(d); });

test('en ret i ugeplanen med alle felterne er gyldig', () => {
  ugeplanGyldig(() => {});
  // Grænserne selv er gyldige: 1 og 12 portioner, intet grønt, præcis en time, og en basisvare med en mængde
  ugeplanGyldig((d) => { Object.assign(d.tumbi, { portioner: 1, groent_g: 0 }); d.totalTime = 'PT1H'; });
  ugeplanGyldig((d) => { d.tumbi.portioner = 12; Object.assign(d.tumbi.ingredienser[0], { antal: 1, enhed: 'spsk' }); });
  // Enhederne med samme dimension som varen: kg for gram, dl, l, spsk og tsk for ml
  // Kødet i kg: rettelsen med mere grønt (det halve) har grundrettens enhed
  ugeplanGyldig((d) => { Object.assign(d.tumbi.ingredienser[1], { antal: 0.5, enhed: 'kg' }); d.tumbi.mere_groent.ingredienser[0].antal = 0.25; });
});

test('tumbi.ugeplan kræver portioner, pris, prisens måned, grønt og noten om pris og grønt', () => {
  for (const k of ['portioner', 'pris_kr', 'pris_dato', 'groent_g', 'ugeplan_kilde']) ugeplanFejl((d) => { delete d.tumbi[k]; }, '«tumbi.ugeplan» kræver «tumbi.' + k + '»');
  for (const v of ['ja', false, 1]) ugeplanFejl((d) => { d.tumbi.ugeplan = v; }, '«tumbi.ugeplan» skal være true (udelad feltet');
  // Uden ugeplanen kræves felterne ikke (de rigtige retter uden felterne er gyldige: «de rigtige opskrifter er gyldige»)
  forventGyldig(KS, (d) => { iUgeplan(d); delete d.tumbi.ugeplan; delete d.tumbi.portioner; });
});

test('portioner, pris, prisens måned og grønt har faste grænser', () => {
  for (const v of [0, 13, 4.5, '4', null]) ugeplanFejl((d) => { d.tumbi.portioner = v; }, '«tumbi.portioner» skal være et heltal fra 1 til 12');
  for (const v of [0, -5, 12.5, '90']) ugeplanFejl((d) => { d.tumbi.pris_kr = v; }, '«tumbi.pris_kr» skal være et heltal over 0');
  for (const v of ['2026-13', '2026-00', '10-2026', '2026-10-01', '2026-1', 202610]) ugeplanFejl((d) => { d.tumbi.pris_dato = v; }, '«tumbi.pris_dato» skal være ÅÅÅÅ-MM');
  for (const v of [-1, 1.5, '100']) ugeplanFejl((d) => { d.tumbi.groent_g = v; }, '«tumbi.groent_g» skal være et heltal fra 0');
  // Også uden ugeplanen: står feltet der, skal det være gyldigt
  forventFejl(KS, (d) => { d.tumbi.portioner = 0; }, '«tumbi.portioner» skal være et heltal fra 1 til 12');
});

test('en ret i ugeplanen tager højst en time og har højst to trin med kniv, rivejern eller blender', () => {
  ugeplanFejl((d) => { d.totalTime = 'PT1H5M'; }, '«totalTime» er 65 min, men en ret i ugeplanen tager højst 60 min');
  // Kødsovsen har 2 (hak og riv). Et tredje er for meget i ugeplanen, men i orden uden den
  const tredje = (d) => d.recipeInstructions.splice(3, 0, { '@type': 'HowToStep', text: 'Skær løget i ringe.', tumbi: { verbum: 'skaere', voksen: true, voksen_hjaelp: 'kniv', ikoner: ['loeg'] } });
  ugeplanFejl(tredje, 'en ret i ugeplanen har højst 2 trin med kniv, rivejern eller blender (skånsomt for hænderne), fandt 3');
  forventGyldig(KS, (d) => { udenUgeplan(d); tredje(d); });
  forventGyldig(KS, (d) => { udenUgeplan(d); d.totalTime = 'PT1H5M'; });
});

test('hver ingredienslinje i ugeplanen har en kendt vare og en mængde, der kan lægges sammen', () => {
  ugeplanFejl((d) => { delete d.tumbi.ingredienser[1].vare; }, 'ingrediens 2: mangler «vare» (retten er i ugeplanen');
  // Object.hasOwn: arvede navne er ikke varer eller enheder
  for (const v of ['constructor', 'toString', 'hakket kød', 7]) ugeplanFejl((d) => { d.tumbi.ingredienser[1].vare = v; }, 'ingrediens 2: ukendt vare ' + JSON.stringify(v));
  for (const e of ['dåse', 'constructor', 'G']) ugeplanFejl((d) => { d.tumbi.ingredienser[5].enhed = e; }, 'ingrediens 6: ukendt enhed ' + JSON.stringify(e));
  // Rumfang og vægt kan ikke lægges sammen: «2 spsk tomatpuré» skrives som 30 g
  ugeplanFejl((d) => { Object.assign(d.tumbi.ingredienser[6], { antal: 2, enhed: 'spsk' }); },
    'ingrediens 7: enheden «spsk» kan ikke lægges sammen med varen «tomatpure» (i «g»): skriv mængden om til g, kg');
  ugeplanFejl((d) => { d.tumbi.ingredienser[3].enhed = 'stk'; }, 'ingrediens 4: enheden «stk» kan ikke lægges sammen med varen «hvidloeg» (i «fed»)');
  for (const v of [0, -1, '800', null]) ugeplanFejl((d) => { d.tumbi.ingredienser[5].antal = v; }, 'ingrediens 6: «antal» skal være et tal over 0');
  ugeplanFejl((d) => { delete d.tumbi.ingredienser[5].enhed; }, 'ingrediens 6: «antal» og «enhed» følges ad');
  ugeplanFejl((d) => { delete d.tumbi.ingredienser[5].antal; }, 'ingrediens 6: «antal» og «enhed» følges ad');
  ugeplanFejl((d) => { delete d.tumbi.ingredienser[1].antal; delete d.tumbi.ingredienser[1].enhed; }, 'ingrediens 2: mangler «antal» og «enhed» (kun basisvarer');
  // Også uden ugeplanen: en vare, der står der, skal være kendt, og ukendte felter fanges (en stavefejl som «enheder»)
  forventFejl('opskrifter/pandekager.json', (d) => { d.tumbi.ingredienser[0].vare = 'hvedemel'; }, 'ingrediens 1: ukendt vare "hvedemel"');
  forventFejl('opskrifter/pandekager.json', (d) => { d.tumbi.ingredienser[0].enheder = 'g'; }, 'ingrediens 1: ukendt felt «enheder»');
});

// Indkøbsvarerne i js/katalog.js. validerVarer får en ødelagt kopi af VARER; de rigtige tjekkes også af valider()
test('indkøbsvarerne har en kendt afdeling, en grundenhed, et ikon og en gyldig pakke', () => {
  const varer = (aendr) => { const v = structuredClone(VARER); aendr(v); return validerVarer({ VARER: v, AFDELINGER, ENHEDER, INGREDIENSER }); };
  const forvent = (aendr, tekst) => { const f = varer(aendr); assert.ok(f.some((x) => x.includes(tekst)), 'forventede «' + tekst + '», fik:\n  ' + f.join('\n  ')); };
  assert.deepEqual(varer(() => {}), []);
  for (const a of ['slik', 'constructor']) forvent((v) => { v['hakkede-tomater'].afd = a; }, 'VARER «hakkede-tomater»: ukendt afdeling "' + a + '"');
  forvent((v) => { v['hakkede-tomater'].enhed = 'kg'; }, '«enhed» skal være en grundenhed (faktor 1), fandt «kg»');
  forvent((v) => { v['hakkede-tomater'].enhed = 'dåse'; }, 'ukendt enhed "dåse"');
  forvent((v) => { v['hakkede-tomater'].ikon = 'rumraket'; }, 'ukendt ikon "rumraket"'); // «banan» er et ikon siden isdesserterne (02-11-2026)
  for (const p of [[0, 'dåse', 'dåser'], [400, 'dåse'], [12.5, 'dåse', 'dåser'], ['400', 'dåse', 'dåser'], [400, '', 'dåser'], 400]) {
    forvent((v) => { v['hakkede-tomater'].pakke = p; }, '«pakke» skal være [indhold i varens enhed (heltal over 0), ental, flertal]');
  }
  forvent((v) => { v.salt.afd = 'toer'; }, 'VARER «salt»: «basis»: true og afdelingen «basis» følges ad');
  forvent((v) => { v.loeg.afd = 'basis'; }, 'VARER «loeg»: «basis»: true og afdelingen «basis» følges ad');
  forvent((v) => { v.salt.basis = 'ja'; }, '«basis» skal være true');
  forvent((v) => { v.loeg.skjul = true; }, '«skjul» gælder kun basisvarer');
  forvent((v) => { v.salt.pakke = [1000, 'pose', 'poser']; }, 'en basisvare har ingen «pakke»');
  forvent((v) => { v.loeg.pris = 5; }, 'VARER «loeg»: ukendt felt «pris»');
  forvent((v) => { delete v.loeg.navn; }, 'VARER «loeg»: «navn» skal være en tekst');
  forvent((v) => { v['Hakket Kød'] = { ...v['hakket-oksekoed'] }; }, 'VARER «Hakket Kød»: id\'et skal være små bogstaver');
});

// Kød og fisk (mærkerne vegetar og fisk i js/maerker.js): en vare med et kød- eller fiskeikon skal have «slags», også
// chorizo og makrel, som har deres egne ikoner
test('en vare med kød eller fisk har «slags»: "koed" eller "fisk"', () => {
  const varer = (aendr, ikoner = INGREDIENSER) => { const v = structuredClone(VARER); aendr(v); return validerVarer({ VARER: v, AFDELINGER, ENHEDER, INGREDIENSER: ikoner }); };
  const forvent = (aendr, tekst, ikoner) => { const f = varer(aendr, ikoner); assert.ok(f.some((x) => x.includes(tekst)), 'forventede «' + tekst + '», fik:\n  ' + f.join('\n  ')); };
  for (const id of ['hakket-oksekoed', 'chorizo', 'makrel-tomat', 'tun', 'partypoelser', 'skinketern', 'gyoza', 'laksefileter']) {
    forvent((v) => { delete v[id].slags; }, 'VARER «' + id + '»: ikonet «' + VARER[id].ikon + '» er kød eller fisk, så varen skal have «slags»: "koed" eller "fisk"');
  }
  // En ny kødvare uden feltet
  forvent((v) => { v.oksesteg = { navn: 'Oksesteg', afd: 'koel', enhed: 'g', ikon: 'koed' }; }, 'VARER «oksesteg»: ikonet «koed» er kød eller fisk');
  for (const s of ['kød', 'Koed', 'vegetar', '', null, true, 'constructor']) {
    forvent((v) => { v['hakket-oksekoed'].slags = s; }, 'VARER «hakket-oksekoed»: «slags» skal være "koed" eller "fisk" (udelad feltet ellers), fandt ' + JSON.stringify(s));
  }
  // Også på en vare uden kød- eller fiskeikon skal værdien være gyldig
  forvent((v) => { v.loeg.slags = 'groent'; }, 'VARER «loeg»: «slags» skal være "koed" eller "fisk"');
  // Grøntsagsbouillonen er ikke kød
  assert.equal(VARER.bouillonterninger.slags, undefined);
  // Et ikon på listen, der ikke findes (omdøbt), meldes
  const { makrel, ...udenMakrel } = INGREDIENSER;
  assert.ok(makrel);
  forvent(() => {}, 'KOED_FISK_IKONER: ukendt ikon "makrel"', udenMakrel);
});

test('manglende grafik for et verbum, en ret eller en gruppe', () => {
  const m = kopi();
  try {
    fs.rmSync(path.join(m, grafikVerbum('aelte')));  // SVG eller malet (MALET i js/katalog.js)
    fs.rmSync(path.join(m, 'grafik/ret-boller.webp'));
    fs.rmSync(path.join(m, 'grafik/gruppe-kylling.svg'));
    const { fejl } = valider(m);
    assert.ok(fejl.includes(grafikVerbum('aelte') + ': billedet mangler (verbum «aelte»)'), fejl.join('\n'));
    assert.ok(fejl.includes('grafik/ret-boller.webp: billedet mangler (retten «boller»)'), fejl.join('\n'));
    assert.ok(fejl.includes('grafik/gruppe-kylling.svg: billedet mangler (gruppen «kylling»)'), fejl.join('\n'));
  } finally { ryd(m); }
});

// «Mere grønt i maden» (js/groent.js): kødsovsen har rettelsen i «tumbi.mere_groent» (250 g kød i stedet for 500, 100 g
// røde linser og 3 dl vand efter tomatpuréen, ét nyt trin efter trin 7). Kopien er det langsomme, så alle tilfældene
// bruger den samme: hvert tilfælde ændrer kødsovsen (d) og rettelsen (p) og forventer en fejl med teksten, eller ingen (null)
function groenTilfaelde(tilfaelde) {
  const m = kopi();
  try {
    const grund = laes(m, KS);
    assert.ok(grund.tumbi.mere_groent, 'kødsovsen skal have «tumbi.mere_groent»');
    for (const [navn, ret, forventet] of tilfaelde) {
      const d = structuredClone(grund);
      ret(d, d.tumbi.mere_groent);
      skriv(m, KS, d);
      const { fejl } = valider(m);
      if (forventet === null) assert.deepEqual(fejl, [], navn);
      else assert.ok(fejl.some((f) => f.includes(forventet)), navn + ': forventede en fejl med «' + forventet + '», fik:\n  ' + fejl.join('\n  '));
    }
  } finally { ryd(m); }
}
const linje = (tekst, vare, ikon, antal, enhed, efter = 6) => ({ efter, tekst, ikon, maengde: tekst.split(' ').slice(0, 2).join(' '), vare, antal, enhed });
const G = 'opskrifter/koedsovs.json: «tumbi.mere_groent»: ';
const GR = 'opskrifter/koedsovs.json (mere grønt): ';

test('mere grønt: rettelsen er gyldig, og grænserne for kød, linser og vand holder', () => {
  groenTilfaelde([
    ['kødsovsen med mere grønt', () => {}, null],
    ['kødet på 45 %', (d, p) => { p.ingredienser[0] = { i: 1, tekst: '225 g hakket oksekød', antal: 225 }; }, null],
    ['kødet på 55 %', (d, p) => { p.ingredienser[0] = { i: 1, tekst: '275 g hakket oksekød', antal: 275 }; }, null],
    ['vandet i ml', (d, p) => { Object.assign(p.nye_ingredienser[1], { antal: 300, enhed: 'ml' }); }, null],
    ['linser og vand på grænserne (75 g og 2-4 gange)', (d, p) => {
      p.nye_ingredienser = [linje('75 g røde linser', 'roede-linser', 'linser', 75, 'g'), linje('150 ml vand', 'vand', 'vand', 150, 'ml')];
    }, null],
    ['linser og vand på grænserne (125 g og 4 gange)', (d, p) => {
      p.nye_ingredienser = [linje('125 g røde linser', 'roede-linser', 'linser', 125, 'g'), linje('5 dl vand', 'vand', 'vand', 5, 'dl')];
    }, null],
    ['uden ugeplan, pris og grønt', (d, p) => {
      for (const k of ['ugeplan', 'pris_kr', 'groent_g']) delete d.tumbi[k];
      delete p.pris_kr;
      delete p.groent_g;
    }, null],
  ]);
});

test('mere grønt: formen på rettelsen', () => {
  groenTilfaelde([
    ['i uden for grundretten', (d, p) => { p.ingredienser[0].i = 12; }, G + 'ingredienser 1: «i» skal være et heltal fra 0 til 11'],
    ['efter uden for grundretten', (d, p) => { p.nye_trin[0].efter = 13; }, G + 'nye_trin 1: «efter» skal være et heltal fra -1 til 12'],
    ['lyd i opskriften', (d, p) => { p.nye_trin[0].tumbi.lyd = 'groen-8'; }, G + 'nye_trin 1: «tumbi.lyd» skrives ikke i opskriften'],
    ['ukendt felt', (d, p) => { p.trinn = []; }, G + 'ukendt felt «trinn»'],
    ['vare på en skiftet linje', (d, p) => { p.ingredienser[0].vare = 'roede-linser'; }, G + 'ingredienser 1: ukendt felt «vare»'],
    ['pris uden grundrettens', (d) => { delete d.tumbi.pris_kr; }, G + '«pris_kr» skal stå der, præcis når grundretten har «tumbi.pris_kr»'],
    ['ikke et objekt', (d) => { d.tumbi.mere_groent = []; }, G + '«tumbi.mere_groent» skal være et objekt'],
  ]);
});

test('mere grønt: halvt hakket kød, røde linser, vand og ét nyt trin', () => {
  groenTilfaelde([
    ['intet hakket kød', (d) => { d.tumbi.ingredienser[1].vare = 'hakket-spinat'; }, G + 'grundretten har intet hakket kød'],
    ['kødet er ikke skiftet', (d, p) => { p.ingredienser = []; }, G + 'ingrediens 2 («500 g hakket oksekød») er hakket kød: skift den til det halve i «ingredienser»'],
    ['for meget kød', (d, p) => { p.ingredienser[0] = { i: 1, tekst: '300 g hakket oksekød', antal: 300 }; }, G + 'ingrediens 2 («500 g hakket oksekød»): kødet skal være det halve (45-55 % af 500 g), fandt 300 g'],
    ['for lidt kød', (d, p) => { p.ingredienser[0] = { i: 1, tekst: '200 g hakket oksekød', antal: 200 }; }, G + 'ingrediens 2 («500 g hakket oksekød»): kødet skal være det halve (45-55 % af 500 g), fandt 200 g'],
    ['mængden passer ikke til antal', (d, p) => { p.ingredienser[0].tekst = '200 g hakket oksekød'; }, G + 'ingrediens 2 i retten med mere grønt: mængden er «200 g», men «antal» er 250'],
    ['ingen linser', (d, p) => { p.nye_ingredienser.splice(0, 1); }, G + 'der mangler en ny linje med røde linser'],
    ['for mange linser', (d, p) => { p.nye_ingredienser[0] = linje('150 g røde linser', 'roede-linser', 'linser', 150, 'g'); }, G + 'røde linser: 150 g, men det skal være 30-50 % af det fjernede kød (250 g), altså 75-125 g'],
    ['for få linser', (d, p) => { p.nye_ingredienser[0] = linje('70 g røde linser', 'roede-linser', 'linser', 70, 'g'); }, G + 'røde linser: 70 g'],
    ['linser i grundretten', (d) => { d.tumbi.ingredienser[11].vare = 'roede-linser'; }, G + 'grundretten har allerede røde linser'],
    ['intet vand', (d, p) => { p.nye_ingredienser.splice(1, 1); }, G + 'vand: 0 ml mere end grundretten, men 100 g linser skal have 200-400 ml'],
    ['vand uden antal', (d, p) => { delete p.nye_ingredienser[1].antal; delete p.nye_ingredienser[1].enhed; }, G + 'vand: 0 ml mere end grundretten'],
    ['for meget vand', (d, p) => { p.nye_ingredienser[1] = linje('1 l vand', 'vand', 'vand', 1, 'l'); }, G + 'vand: 1000 ml mere end grundretten'],
    ['intet nyt trin', (d, p) => { p.nye_trin = []; }, G + 'der skal være præcis ét nyt trin i «nye_trin», fandt 0'],
    ['to nye trin', (d, p) => { p.nye_trin.push({ efter: 7, '@type': 'HowToStep', text: 'Rør i gryden.', tumbi: { verbum: 'roere', voksen: true, voksen_hjaelp: 'varme' } }); }, G + 'der skal være præcis ét nyt trin i «nye_trin», fandt 2'],
    ['det nye trin uden linser', (d, p) => { p.nye_trin[0].tumbi.ikoner = ['vand']; }, G + 'det nye trin skal vise linserne'],
    ['linserne til sidst koger ikke', (d, p) => { p.nye_trin[0].efter = 11; }, G + 'linserne skal koge mindst 15 min, men timerne fra trinnet med linserne og frem er 0 min'],
    ['prisen er ikke lavere', (d, p) => { p.pris_kr = 86; }, G + '«pris_kr» (86 kr.) skal være lavere end grundrettens (86 kr.)'],
    ['mindre grønt', (d, p) => { p.groent_g = 1000; }, G + '«groent_g» (1000 g) må ikke være mindre end grundrettens (1070 g)'],
    ['noten nævner ikke linserne', (d) => { d.tumbi.ugeplan_kilde = 'Prisen er et skøn.'; }, G + '«tumbi.ugeplan_kilde» skal også sige, hvordan prisen med mere grønt er regnet'],
  ]);
});

// Retten med mere grønt tjekkes efter alle reglerne for en ret: fejlene har «(mere grønt)» efter filnavnet
test('mere grønt: retten med mere grønt overholder reglerne for en ret', () => {
  groenTilfaelde([
    ['kniv i det nye trin', (d, p) => { p.nye_trin[0].text = 'Hak linserne og hæld dem i.'; }, GR + 'trin 8: teksten nævner «Hak»'],
    // Retten med mere grønt får sin egen totalTime med de ekstra timerminutter oveni (js/groent.js, code review
    // opskrifter-1): 25 min mere i det nye trin giver 50 + 25 = 75 min, og det er for langt til ugeplanen. Før stod
    // grundrettens 50 min, og fejlen var «kortere end timerne tilsammen (63 min)»
    ['timerne er længere end grundrettens totalTime', (d, p) => { p.nye_trin[0].tumbi.timer_sek = 1500; }, GR + '«totalTime» er 75 min, men en ret i ugeplanen tager højst 60 min'],
    ['10 min timer i det nye trin: totalTime 60 min, inden for ugeplanen', (d, p) => { p.nye_trin[0].tumbi.timer_sek = 600; }, null],
    ['ukendt ikon', (d, p) => { p.nye_ingredienser[0].ikon = 'rumraket'; }, GR + 'ingrediens 8: ukendt ikon "rumraket"'],
    ['mængden passer ikke til teksten', (d, p) => { p.nye_ingredienser[0].maengde = '200 g'; }, GR + 'ingrediens 8: mængden «200 g» passer ikke til «100 g røde linser»'],
    ['ukendt verbum', (d, p) => { p.nye_trin[0].tumbi.verbum = 'hælde'; }, GR + 'trin 8: ukendt verbum "hælde"'],
    ['en vare, der ikke findes', (d, p) => { p.nye_ingredienser[0].vare = 'linser'; }, GR + 'ingrediens 8: ukendt vare "linser"'],
  ]);
});

test('lydlisten må kun nævne filer, der findes', () => {
  forventFejl('lyd/liste.json', (d) => { d.filer = ['pandekager/3.mp3']; }, '«pandekager/3.mp3» står på listen, men filen lyd/pandekager/3.mp3 findes ikke');
  forventFejl('lyd/liste.json', (d) => { d.filer = ['pandekager/99.mp3']; }, 'retten har kun 11 trin');
  forventFejl('lyd/liste.json', (d) => { d.filer = ['pandekager/timer-optaget-99.mp3']; }, 'retten har kun 11 trin');
  forventFejl('lyd/liste.json', (d) => { d.filer = ['pandekager/ingrediens-99.mp3']; }, 'ingredienser');
  // Uden tal efter «ingrediens-» blev nummeret NaN, og NaN < 1 og NaN > 7 er begge falske (code review 19-10)
  forventFejl('lyd/liste.json', (d) => { d.filer = ['pandekager/ingrediens-x.mp3']; }, 'ingredienser');
  forventFejl('lyd/liste.json', (d) => { d.filer = ['pandekager/ingrediens-1x.mp3']; }, 'ingredienser');
  forventFejl('lyd/liste.json', (d) => { d.filer = ['pandekager/hej.mp3']; }, 'ukendt replik for en ret');
  forventFejl('lyd/liste.json', (d) => { d.filer = ['faelles/hej.mp3']; }, 'ukendt fælles replik');
  forventFejl('lyd/liste.json', (d) => { d.filer = ['faelles/timer-optaget-99.mp3']; }, 'ingen ret har 99 trin');
  // Ugeplanen: <ret>/uge.mp3 kun for retter i ugeplanen, kun de tre dyr i DYR (også Bo bliver færdig fra 28-10), og ugen
  // har 7 dage
  forventFejl('lyd/liste.json', (d) => { d.filer = ['pandekager/uge.mp3']; }, '«pandekager/uge.mp3»: retten er ikke med i ugeplanen');
  forventFejl('lyd/liste.json', (d) => { d.filer = ['faelles/uge-faerdig-ulv.mp3']; }, 'ukendt fælles replik');
  forventFejl('lyd/liste.json', (d) => { d.filer = ['faelles/uge-dag-8.mp3']; }, 'ukendt fælles replik');
  // Mere grønt (js/groent.js): groen-<nr> og groen-ingrediens-<n> kun for retter med en rettelse, og inden for retten med
  // mere grønt (kødsovsen: 14 trin og 14 ingredienser). Timeren kan være i et af dens trin
  forventFejl('lyd/liste.json', (d) => { d.filer = ['koedsovs/groen-8.mp3']; }, '«koedsovs/groen-8.mp3» står på listen, men filen lyd/koedsovs/groen-8.mp3 findes ikke');
  forventFejl('lyd/liste.json', (d) => { d.filer = ['koedsovs/groen-15.mp3']; }, '«koedsovs/groen-15.mp3»: retten med mere grønt har kun 14 trin');
  forventFejl('lyd/liste.json', (d) => { d.filer = ['koedsovs/groen-x.mp3']; }, '«koedsovs/groen-x.mp3»: retten med mere grønt har kun 14 trin');
  forventFejl('lyd/liste.json', (d) => { d.filer = ['koedsovs/groen-ingrediens-15.mp3']; }, 'retten med mere grønt har kun 14 ingredienser');
  forventFejl('lyd/liste.json', (d) => { d.filer = ['koedsovs/groen-ingrediens-1x.mp3']; }, 'retten med mere grønt har kun 14 ingredienser');
  forventFejl('lyd/liste.json', (d) => { d.filer = ['pandekager/groen-1.mp3']; }, '«pandekager/groen-1.mp3»: retten har ingen udgave med mere grønt');
  forventFejl('lyd/liste.json', (d) => { d.filer = ['koedsovs/timer-optaget-15.mp3']; }, '«koedsovs/timer-optaget-15.mp3»: retten har kun 14 trin');
  const m = kopi();
  try {
    // Inden for grænserne er der kun fejlen om den manglende fil
    const filer = ['koedsovs/groen-14.mp3', 'koedsovs/groen-ingrediens-14.mp3', 'koedsovs/timer-optaget-14.mp3'];
    skriv(m, 'lyd/liste.json', { version: 1, filer });
    assert.deepEqual(valider(m).fejl, filer.map((f) => 'lyd/liste.json: «' + f + '» står på listen, men filen lyd/' + f + ' findes ikke'));
  } finally { ryd(m); }
});

test('kommandolinjen giver exit 1 og fejlen på stderr', () => {
  const m = kopi();
  try {
    const d = laes(m, 'opskrifter/chorizo-pasta.json');
    d.recipeInstructions[0].tumbi.verbum = 'vaske';
    skriv(m, 'opskrifter/chorizo-pasta.json', d);
    const k = spawnSync(process.execPath, [path.join(ROD, 'test/test-opskrifter.js'), m], { encoding: 'utf8' });
    assert.equal(k.status, 1);
    assert.match(k.stderr, /opskrifter\/chorizo-pasta\.json: trin 1: ukendt verbum "vaske"/);
    const ok = spawnSync(process.execPath, [path.join(ROD, 'test/test-opskrifter.js')], { encoding: 'utf8' });
    assert.equal(ok.status, 0, ok.stderr);
    assert.match(ok.stdout, new RegExp('^OK: ' + ANTAL_RETTER + ' retter'));
  } finally { ryd(m); }
});
