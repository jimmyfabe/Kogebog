// skaler.js — skalerer opskriftens mængder til husstandens portioner (docs/foraeldredel.md, afsnit 4). Ren logik: ingen
// DOM, og fra js/lager.js kommer kun konstanterne. Indkøbslisten skalerer selv sine varer (saml i js/indkoeb.js); her er
// det mængderne, som de står på opskriften («300 g», «½ tsk», «2 dåser»). Tal skrives som i opskrifterne: ½ alene, ellers
// med decimalkomma (2,5 dl).

import { BARN_ANDEL, MAKS_PORTIONER } from './lager.js';
import { boejNavn, erFlertal } from './tekst.js';
import { tx } from './sprog.js';

// Et barn spiser som 0,7 voksen, og højst 12 portioner (samme grænse som n i ugeplanen og i linket): står i js/lager.js
export { BARN_ANDEL, MAKS_PORTIONER };

const erPortioner = (n) => Number.isInteger(n) && n >= 1 && n <= MAKS_PORTIONER;
const erAntal = (x) => x === null || (Number.isInteger(x) && x >= 0);

// Kommatal fra regningen (0,7 × 10 = 7,000000000000001) giver ikke en portion eller et trin mere
const ren = (x) => Math.round(x * 1e6) / 1e6;
const rund = (x, trin) => Math.round(ren(x / trin)) * trin;
const rundOp = (x, trin) => Math.ceil(ren(x / trin)) * trin;
// Mindst ét trin, men aldrig mere end mængden før skaleringen: «¼ tsk» halveret er stadig ¼ tsk, ikke ½
const mindst = (r, trin, x0) => Math.max(r, Math.min(trin, x0));

// Husstanden som hele portioner: voksne + barnAndel × børn, rundet op (rester er bedre end for lidt) og holdt inden for
// 1-12. null, når hverken voksne eller børn er sat (så opfører appen sig som før). Kun antal, aldrig hvem (regel 6)
export function portionerFraHusstand(voksne, boern, barnAndel = BARN_ANDEL) {
  if (!erAntal(voksne) || !erAntal(boern)) {
    throw new RangeError('portionerFraHusstand: voksne og børn skal være null eller et helt tal fra 0, ikke ' + voksne + ' og ' + boern);
  }
  if (typeof barnAndel !== 'number' || !(barnAndel > 0 && barnAndel <= 1)) {
    throw new RangeError('portionerFraHusstand: barnAndel skal være et tal over 0 og højst 1, ikke ' + barnAndel);
  }
  if (voksne === null && boern === null) return null;
  const n = Math.ceil(ren((voksne || 0) + barnAndel * (boern || 0)));
  return Math.min(MAKS_PORTIONER, Math.max(1, n));
}

// Faktoren fra rettens portioner til n. null, når retten ikke har talportioner (bage- og søde retter har et udbytte som
// «16 boller» og ingen tumbi.portioner), eller når n ikke er et helt tal fra 1 til 12
export function faktorFor(model, n) {
  const portioner = model && model.uge ? model.uge.portioner : null;
  if (!erPortioner(portioner) || !erPortioner(n)) return null;
  return n / portioner;
}

const BROEK = { '½': 0.5, '¼': 0.25, '¾': 0.75 };
const BROEK_TEKST = new Map([[0.25, '¼'], [0.5, '½'], [0.75, '¾']]);
// «ca. » (beholdes), tallet (2, 2,5, 2½ eller ½) og eventuelt ord efter et mellemrum: enheden
const MAENGDE_RE = /^(ca\. )?(\d+(?:,\d+)?|\d*[½¼¾])(?: (.+))?$/;

// «2,5» → 2.5, «2½» → 2.5, «½» → 0.5
function tilTal(t) {
  const b = BROEK[t.slice(-1)];
  if (b) return Number(t.slice(0, -1) || 0) + b;
  return Number(t.replace(',', '.'));
}

// 0.5 → «½», 2.5 → «2,5», 1.25 → «1,25». På engelsk med decimalpunktum: «2.5»
function talTekst(x, sp = 'da') {
  const r = Math.round(x * 100) / 100;
  return BROEK_TEKST.get(r) || (sp === 'en' ? String(r) : String(r).replace('.', ','));
}

// g og kg i gram: under 50 g til nærmeste 5 g, ellers 10 g. Fra 1 kg i kg med én decimal
function vaegt(g, g0, sp = 'da') {
  const r = mindst(rund(g, g < 50 ? 5 : 10), 5, g0);
  return r < 1000 ? talTekst(r, sp) + ' g' : talTekst(rund(g, 100) / 1000, sp) + ' kg';
}

// dl og l i dl: til nærmeste ½ dl. Under 1 l i dl, ellers i l
function rumfang(dl, dl0) {
  const r = mindst(rund(dl, 0.5), 0.5, dl0);
  return r < 10 ? talTekst(r) + ' dl' : talTekst(r / 10) + ' l';
}

// Antallet rundet efter enhedens regel: x er mængden efter skaleringen, x0 før
const TAL_REGLER = {
  halve: (x, x0) => mindst(rund(x, 0.5), 0.5, x0),
  hele: (x, x0) => mindst(rund(x, 1), 1, x0),
  form: (x) => Math.max(1, rundOp(x, 1)), // dej i rulle eller plade kan ikke deles: hele, rundet op
  stk: (x, x0) => mindst(x <= 3 ? rund(x, 0.5) : rund(x, 1), 0.5, x0),
  aeg: (x) => Math.max(1, rundOp(x, 1)), // et halvt æg kan ikke måles: altid hele, rundet op
};

// Enhederne efter tallet: [ental, flertal, regel, antal i grundenheden (g eller dl) for vægt og rumfang]
const ENHED = new Map([
  ['g', 'g', 'vaegt', 1], ['kg', 'kg', 'vaegt', 1000],
  ['dl', 'dl', 'rumfang', 1], ['l', 'l', 'rumfang', 10],
  ['tsk', 'tsk', 'halve'], ['spsk', 'spsk', 'halve'],
  ['knivspids', 'knivspidser', 'uaendret'],
  ['fed', 'fed', 'hele'], ['skive', 'skiver', 'hele'], ['blad', 'blade', 'hele'],
  ['dåse', 'dåser', 'halve'], ['lille dåse', 'små dåser', 'halve'], ['pose', 'poser', 'halve'], ['glas', 'glas', 'halve'],
  ['pakke', 'pakker', 'halve'],
  ['rulle', 'ruller', 'form'], ['plade', 'plader', 'form'],
  ['stk.', 'stk.', 'stk'],
].flatMap(([ental, flertal, regel, gange]) => {
  const e = { ental, flertal, regel, gange };
  return [[ental, e], [flertal, e]];
}));

// Emballage: i «2 dåser tun i vand (ca. 185 g)» er vægten i navnet pr. dåse, så tallene i navnet regnes ikke om
const EMBALLAGE = new Set(['dåse', 'lille dåse', 'pose', 'glas', 'pakke', 'rulle', 'plade']);
// En mængde for hele linjen inde i navnet: «(ca. 1 kg)», «ca. 400 g i alt», «(4 stk.)», «4 skiver til croutoner». Procent,
// «1 tsk salt til pastaen» og en mængde pr. stk. («à ca. 150 g», «(ca. 150 g pr. stk.)», «(4 skiver hver)») står altid
// som før. test-skaler.js går alle linjer med et tal i navnet igennem
const NAVN_MAENGDE_RE =
  /(?<![\p{L}\p{N},½¼¾])(?<!à )(?:ca\. (?:\d+(?:,\d+)?|\d*[½¼¾]) (?:kg|g|dl|l)|\d+ (?:stk\.|skiver))(?![\p{L}\p{N}]|\s+(?:pr\.|hver)(?!\p{L}))/gu;

// ---------- Engelsk (v20, docs/engelsk-plan-08-12-2026.md) ----------
// De engelske retter (opskrifter/en) skriver mængder med britiske enheder og decimalpunktum: «200 ml», «1.5 tsp», «2 tins».
// Rumfang i ml: under 100 ml til nærmeste 10 ml, ellers 50 ml (som ½ dl på dansk), fra 1000 ml i l
const MAENGDE_RE_EN = /^(approx\. )?(\d+(?:\.\d+)?|\d*[½¼¾])(?: (.+))?$/;
function rumfangMl(ml, ml0) {
  const r = mindst(rund(ml, ml < 100 ? 10 : 50), 10, ml0);
  return r < 1000 ? talTekst(r, 'en') + ' ml' : talTekst(r / 1000, 'en') + ' l';
}
const ENHED_EN = new Map([
  ['g', 'g', 'vaegt', 1], ['kg', 'kg', 'vaegt', 1000],
  ['ml', 'ml', 'rumfang', 1], ['l', 'l', 'rumfang', 1000],
  ['tsp', 'tsp', 'halve'], ['tbsp', 'tbsp', 'halve'],
  ['pinch', 'pinches', 'uaendret'],
  ['clove', 'cloves', 'hele'], ['slice', 'slices', 'hele'], ['leaf', 'leaves', 'hele'],
  ['tin', 'tins', 'halve'], ['small tin', 'small tins', 'halve'], ['bag', 'bags', 'halve'], ['jar', 'jars', 'halve'],
  ['pack', 'packs', 'halve'],
  ['roll', 'rolls', 'form'], ['sheet', 'sheets', 'form'],
].flatMap(([ental, flertal, regel, gange]) => {
  const e = { ental, flertal, regel, gange };
  return [[ental, e], [flertal, e]];
}));
const EMBALLAGE_EN = new Set(['tin', 'small tin', 'bag', 'jar', 'pack', 'roll', 'sheet']);
const NAVN_MAENGDE_RE_EN =
  /(?<![\p{L}\p{N}.½¼¾])approx\. (?:\d+(?:\.\d+)?|\d*[½¼¾]) (?:kg|g|ml|l)(?![\p{L}\p{N}]|\s+(?:each|per)(?!\p{L}))/gu;
// Navneordene, der bøjes efter et antal uden enhed («1 onion», «2 onions»). Længste først, så «red onion» vinder over
// «red». Et navn, der ikke står her, står som i opskriften (test/test-sprog.js går de engelske retter igennem)
const NAVNEORD_EN = [
  ['egg', 'eggs'], ['onion', 'onions'], ['red onion', 'red onions'], ['carrot', 'carrots'], ['banana', 'bananas'],
  ['pepper', 'peppers'], ['red pepper', 'red peppers'], ['courgette', 'courgettes'], ['potato', 'potatoes'],
  ['chicken thigh', 'chicken thighs'], ['chicken leg', 'chicken legs'], ['sausage', 'sausages'], ['tomato', 'tomatoes'],
  ['lemon', 'lemons'], ['apple', 'apples'], ['leek', 'leeks'], ['cucumber', 'cucumbers'],
].sort((a, b2) => b2[0].length - a[0].length);
export function boejNavnEn(navn, flertal) {
  for (const [ental, flere] of NAVNEORD_EN) {
    for (const [fra, til] of [[ental, flere], [flere, ental]]) {
      if (navn === fra || navn.startsWith(fra + ' ') || navn.startsWith(fra + ',')) return (flertal ? (fra === flere ? fra : flere) : (fra === ental ? fra : ental)) + navn.slice(fra.length);
    }
  }
  return null;
}
const erFlertalEn = (x) => x > 1;
// Sprogets regler til skalerMaengde og skaleretIngrediens
const REGLER = {
  da: { re: MAENGDE_RE, enhed: ENHED, emballage: EMBALLAGE, navnRe: NAVN_MAENGDE_RE, flertal: erFlertal, boej: boejNavn,
    rumfang: (x, x0) => rumfang(x, x0) },
  en: { re: MAENGDE_RE_EN, enhed: ENHED_EN, emballage: EMBALLAGE_EN, navnRe: NAVN_MAENGDE_RE_EN, flertal: erFlertalEn,
    boej: boejNavnEn, rumfang: rumfangMl },
};
const regler = (sp) => REGLER[sp === 'en' ? 'en' : 'da'];

// Mængden ganget med faktoren og rundet efter enheden: { tekst, advarsel }. advarsel er null, 'form' (dej i rulle eller
// plade, rundet op til hele: formen passer ikke) eller 'ukendt' (et interval eller en ukendt enhed som «1 stort»: teksten
// står uændret, for der gættes aldrig). En tom mængde («peber», «revet ost til servering») har intet at regne om: null.
// Faktor 1 giver altid den oprindelige tekst og null.
// vare er varens id i tumbi.ingredienser ('aeg' giver hele æg). sprog 'en': de engelske enheder og decimalpunktum
export function skalerMaengde(maengde, faktor, { vare, sprog: sp = 'da' } = {}) {
  if (typeof maengde !== 'string') throw new TypeError('skalerMaengde: mængden skal være en tekst, ikke ' + maengde);
  if (typeof faktor !== 'number' || !Number.isFinite(faktor) || faktor <= 0) {
    throw new RangeError('skalerMaengde: faktoren skal være et positivt tal, ikke ' + faktor);
  }
  if (faktor === 1 || maengde.trim() === '') return { tekst: maengde, advarsel: null };
  const ukendt = { tekst: maengde, advarsel: 'ukendt' };
  const rg = regler(sp);
  const m = rg.re.exec(maengde);
  if (!m) return ukendt;
  const [, ca = '', talDel, ord] = m;
  const x0 = tilTal(talDel);
  if (!(x0 > 0)) return ukendt;
  const x = x0 * faktor;
  if (ord === undefined) return { tekst: ca + talTekst(TAL_REGLER[vare === 'aeg' ? 'aeg' : 'stk'](x, x0), sp), advarsel: null };
  const e = rg.enhed.get(ord);
  if (!e) return ukendt;
  if (e.regel === 'uaendret') return { tekst: maengde, advarsel: null };
  if (e.regel === 'vaegt') return { tekst: ca + vaegt(x * e.gange, x0 * e.gange, sp), advarsel: null };
  if (e.regel === 'rumfang') return { tekst: ca + rg.rumfang(x * e.gange, x0 * e.gange), advarsel: null };
  const r = TAL_REGLER[e.regel](x, x0);
  return { tekst: ca + talTekst(r, sp) + ' ' + (rg.flertal(r) ? e.flertal : e.ental), advarsel: e.regel === 'form' ? 'form' : null };
}

// ---------- Retten og printet ved n portioner (retSkaerm i app.js og js/print.js) ----------

export const portionerTekst = (n) => (n === 1 ? tx('{n} portion', { n }) : tx('{n} portioner', { n }));

// Navnet efter den nye mængde: efter et antal uden enhed bøjet i ental eller flertal som enhederne («1 gulerod»,
// «2 gulerødder», «3 store løg»; boejNavn og NAVNEORD i js/tekst.js), ellers som før. Et navneord, der ikke står i
// NAVNEORD, står som i opskriften: test-skaler.js går alle retter igennem og fejler på det
function navnEfter(maengde, navn, sp = 'da') {
  const rg = regler(sp);
  const m = rg.re.exec(maengde);
  if (!m || m[3] !== undefined) return navn;
  const b = rg.boej(navn, rg.flertal(tilTal(m[2])));
  return b === null ? navn : b;
}

// Mængderne inde i navnet (NAVN_MAENGDE_RE) ganget med samme faktor som linjen, undtagen efter en emballage
function navnMaengder(navn, maengde, faktor, sp = 'da') {
  const rg = regler(sp);
  const m = rg.re.exec(maengde);
  const e = m && m[3] !== undefined ? rg.enhed.get(m[3]) : undefined;
  if (e && rg.emballage.has(e.ental)) return navn;
  return navn.replace(rg.navnRe, (x) => skalerMaengde(x, faktor, { sprog: sp }).tekst);
}

// Ingrediens nr. i i retten (en model fra lavModel med talportioner) ganget med faktoren: { maengde, navn, tekst,
// skaleret, advarsel }. Varen fra tumbi.ingredienser gør æg hele, og tal i navnet for hele linjen følger med
// («(ca. 1 kg)»). En mængde, der ikke ændres (tom, et interval, en knivspids), står uændret med opskriftens navn og er
// ikke markeret som skaleret; advarslen er skalerMaengdes. Skærmen (retSkaerm i app.js) viser maengde og navn, printet
// (js/print.js) tekst: de kommer begge herfra
export function skaleretIngrediens(m, i, faktor) {
  const x = m.ingredienser[i];
  const ekstra = (m.uge.tumbi.ingredienser || [])[i];
  const sp = m.sprog || 'da';
  const s = skalerMaengde(x.maengde, faktor, { vare: ekstra ? ekstra.vare : undefined, sprog: sp });
  if (s.tekst === x.maengde) return { maengde: x.maengde, navn: x.navn, tekst: x.tekst, skaleret: false, advarsel: s.advarsel };
  const navn = navnMaengder(navnEfter(s.tekst, x.navn, sp), x.maengde, faktor, sp);
  // Opskriftens tekst er mængden, mellemrum og navnet (delIngrediens i js/tekst.js): kun mængden og navnet skiftes ud
  const efter = x.tekst.slice(x.maengde.length);
  const mellem = efter.slice(0, efter.length - efter.trimStart().length);
  const hale = efter.trimStart().slice(x.navn.length);
  return { maengde: s.tekst, navn, tekst: s.tekst + mellem + navn + hale, skaleret: true, advarsel: s.advarsel };
}

// ---------- Trinnets ingredienser («brug», v21) ----------

// En del af en linje («2 spsk») står på dansk i opskriften, også når retten vises på engelsk: enheden og tallet oversættes
// her, ens med de engelske linjer (ml, tsp, komma til punktum). En mængde, der ikke kan læses, giver '' (symbolet står uden
// mængde), så der aldrig står dansk på en engelsk side
const DEL_EN = new Map([
  ['g', ['g', 1]], ['kg', ['kg', 1]], ['ml', ['ml', 1]], ['cl', ['ml', 10]], ['dl', ['ml', 100]], ['l', ['l', 1]],
  ['tsk', ['tsp', 1]], ['spsk', ['tbsp', 1]], ['knivspids', ['pinch', 1]], ['fed', ['clove', 1]], ['skive', ['slice', 1]],
  ['blad', ['leaf', 1]], ['dåse', ['tin', 1]], ['lille dåse', ['small tin', 1]], ['pose', ['bag', 1]], ['glas', ['jar', 1]],
  ['pakke', ['pack', 1]], ['rulle', ['roll', 1]], ['plade', ['sheet', 1]],
]);
export function delPaaEngelsk(maengde) {
  const m = MAENGDE_RE.exec(maengde);
  if (!m) return '';
  const [, ca, talDel, ord] = m;
  const foran = ca ? 'approx. ' : '';
  const x = tilTal(talDel);
  if (ord === undefined || ord === 'stk.') return foran + talTekst(x, 'en');
  const e = ENHED.get(ord);
  const til = DEL_EN.get(e ? e.ental : ord);
  if (!til) return '';
  const en = ENHED_EN.get(til[0]);
  const y = x * til[1];
  return foran + talTekst(y, 'en') + ' ' + (erFlertalEn(y) ? en.flertal : en.ental);
}

// «(ca. 1 kg)» i navnet gælder hele linjen og står ikke på en del af den
const udenParentes = (navn) => navn.replace(/\s*\([^()]*\d[^()]*\)/g, '');

// Én ingrediens på et trin: b er { i, maengde } fra m.trin[…].brug, og faktor er rettens (1 uden skalering). Svaret er
// { i, ikon, vis, maengde, navn, tekst, hel, skaleret }: vis er billedet (js/model.js), hel er true, når det er hele linjen,
// og skaleret, når mængden er regnet
// om. Er den hel og ikke skaleret, siger lydfilen til linjen netop «tekst» (js/replikker.js, ingrediens)
export function brugLinje(m, b, faktor = 1) {
  const x = m.ingredienser[b.i];
  const fast = { i: b.i, ikon: x.ikon, vis: x.vis, hel: b.maengde === null };
  if (fast.hel) {
    const l = faktor === 1 ? { maengde: x.maengde, navn: x.navn, tekst: x.tekst, skaleret: false } : skaleretIngrediens(m, b.i, faktor);
    return { ...fast, maengde: l.maengde, navn: l.navn, tekst: l.tekst, skaleret: l.skaleret };
  }
  const sp = m.sprog || 'da';
  const ekstra = m.uge ? (m.uge.tumbi.ingredienser || [])[b.i] : null;
  const del = sp === 'en' ? delPaaEngelsk(b.maengde) : b.maengde;
  const maengde = skalerMaengde(del, faktor, { vare: ekstra ? ekstra.vare : undefined, sprog: sp }).tekst;
  const navn = navnEfter(maengde, udenParentes(x.navn), sp);
  return { ...fast, maengde, navn, tekst: (maengde + ' ' + navn).trim(), skaleret: maengde !== del };
}

// Til den voksne, når mængderne er regnet om: trinene læses op og nævner stadig opskriftens mængder, ved mange eller få
// portioner passer fadet og tiden måske ikke, og advarslerne fra linjerne (skaleretIngrediens for hver ingrediens): en
// mængde, der ikke kunne regnes om, og dej, der er rundet op til hele. Faktor 1 giver ingen linjer. billeder: trinene har
// «brug» (v21), så symbolerne på trinene viser de nye mængder, og kun teksten er til opskriftens portioner (skærmen; printet
// har ingen symboler)
const FADE_OVER = 1.5;
const FADE_UNDER = 0.5;
export function voksenNoter(m, faktor, linjer, { billeder = false } = {}) {
  if (faktor === 1) return [];
  const ukendte = linjer.filter((l) => l.advarsel === 'ukendt').length;
  const n = m.uge.portioner;
  return [
    billeder ? tx('Trinenes tekst er til {n}. Billederne viser jeres mængder', { n }) : tx('Mængderne i trinene er til {n} — se ingredienslisten', { n }),
    faktor > FADE_OVER ? tx('Brug to fade — tiden kan blive længere') : faktor < FADE_UNDER ? tx('Hold øje med tiden') : null,
    ukendte ? (ukendte === 1 ? tx('Én mængde kunne ikke regnes om og står som til {n}', { n }) : tx('{antal} mængder kunne ikke regnes om og står som til {n}', { antal: ukendte, n })) : null,
    linjer.some((l) => l.advarsel === 'form') ? tx('Dej og form er rundet op til hele — formen passer måske ikke') : null,
  ].filter(Boolean);
}
