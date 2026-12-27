// brug-regler.js — reglerne for de fire felter fra v21 (docs/v21-plan-26-12-2026.md): brug, goer, sker og billede på et trin.
// Bruges af test/test-opskrifter.js (alle retter, også med mere grønt), test/test-brug.js og vaerktoej/tjek-ret.js (én ret).
// Ren: får opskriftens JSON og svarer med en liste af fejl uden filnavn, fx
//   trin 7: «brug» 1: i 40 findes ikke (retten har linjerne 0-10)
//   i 4 («350 g hvedemel»): bruges ikke i noget trin
// En ret uden «brug» i noget trin er lovlig: så tjekkes kun goer, sker og billede på de trin, der har dem.
import { TRINBILLEDER } from '../js/katalog.js';
import { antalOrd } from '../js/tekst.js';
import { skalerMaengde } from '../js/skaler.js';

export const TRIN_FELTER = ['brug', 'goer', 'sker', 'billede'];
export const GOER_MAKS = 3; // sætninger pr. trin
export const GOER_MAKS_TEGN = 110;
export const SKER_MAKS_ORD = 12;
// Så meget må summen af delene afvige: «6 spsk» og «10 ml» er 1 dl, men «1 dl» delt i tre spiseskefulde går ikke helt op
const TOLERANCE = 0.02;

const erTekst = (v) => typeof v === 'string' && v.trim() !== '';
const erObjekt = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

// ---------- Mængderne ----------

// Enheder, der kan lægges sammen: [slags, antal i slagsens grundenhed]. Vægt i g og rumfang i ml (1 tsk = 5 ml, 1 spsk =
// 15 ml). Alt andet («fed», «dåse») er sin egen slags, og et tal uden enhed er stk.
const ENHEDER = new Map([
  ['g', ['vægt', 1]], ['kg', ['vægt', 1000]],
  ['ml', ['rumfang', 1]], ['cl', ['rumfang', 10]], ['dl', ['rumfang', 100]], ['l', ['rumfang', 1000]],
  ['tsk', ['rumfang', 5]], ['spsk', ['rumfang', 15]],
  ['stk.', ['stk.', 1]],
  ...[['knivspids', 'knivspidser'], ['skive', 'skiver'], ['blad', 'blade'], ['dåse', 'dåser'], ['lille dåse', 'små dåser'], ['pose', 'poser'],
    ['pakke', 'pakker'], ['rulle', 'ruller'], ['plade', 'plader'], ['fed', 'fed'], ['glas', 'glas']]
    .flatMap(([ental, flertal]) => [[ental, [ental, 1]], [flertal, [ental, 1]]]),
]);
const BROEK = { '½': 0.5, '¼': 0.25, '¾': 0.75 };

// «ca. 2,5 dl» → { slags: 'rumfang', antal: 250 }. null, når teksten ikke kan læses (et interval, en ukendt enhed)
export function laesMaengde(tekst) {
  const m = /^(?:ca\. )?(\d+(?:,\d+)?|\d*[½¼¾])(?: (.+))?$/.exec(String(tekst).trim());
  if (!m) return null;
  const b = BROEK[m[1].slice(-1)];
  const tal = b ? Number(m[1].slice(0, -1) || 0) + b : Number(m[1].replace(',', '.'));
  const e = m[2] === undefined ? ['stk.', 1] : ENHEDER.get(m[2]);
  return e && tal > 0 ? { slags: e[0], antal: tal * e[1] } : null;
}

const paent = (x) => String(Math.round(x * 100) / 100).replace('.', ',');
const iGrund = ({ slags, antal }) => paent(antal) + ' ' + (slags === 'vægt' ? 'g' : slags === 'rumfang' ? 'ml' : slags);

// ---------- brug ----------

// Formen på ét trins «brug». gyldige får de punkter, der kan regnes med: { trin, i, maengde }
function brugFormFejl(brug, hvor, trin, linjer, gyldige) {
  if (!Array.isArray(brug) || !brug.length) return [hvor + ': «brug» skal være en liste med mindst ét { "i": … } (udelad feltet, når intet kommer i)'];
  const fejl = [];
  const sete = new Set();
  brug.forEach((b, k) => {
    const f = (besked) => fejl.push(hvor + ': «brug» ' + (k + 1) + ': ' + besked);
    if (!erObjekt(b)) { f('skal være { "i": … } eller { "i": …, "maengde": "…" }, fandt ' + JSON.stringify(b)); return; }
    for (const n of Object.keys(b)) if (n !== 'i' && n !== 'maengde') f('ukendt felt «' + n + '»');
    if (!Number.isInteger(b.i) || b.i < 0 || b.i >= linjer.length) {
      f('i ' + JSON.stringify(b.i) + ' findes ikke (retten har linjerne 0-' + (linjer.length - 1) + ', den første er 0)');
      return;
    }
    const linje = linjer[b.i];
    if (sete.has(b.i)) { f(linje.navn + ' står to gange i samme trin'); return; }
    sete.add(b.i);
    if (b.maengde !== undefined) {
      if (!erTekst(b.maengde)) { f('«maengde» skal være en tekst som "2 spsk" (udelad den, når hele linjen bruges), fandt ' + JSON.stringify(b.maengde)); return; }
      if (!linje.maengde) { f(linje.navn + ' har ingen mængde i opskriften, så skriv { "i": ' + b.i + ' } uden «maengde»'); return; }
    }
    gyldige.push({ trin, i: b.i, maengde: b.maengde });
  });
  return fejl;
}

// Én linje over alle trin: hele linjen højst én gang, og delene er tilsammen hele linjen
function linjeFejl(linje, punkter, skaleres) {
  const hvor = linje.navn;
  const trinNr = (p) => p.map((x) => x.trin).join(' og ');
  const hele = punkter.filter((p) => p.maengde === undefined);
  const dele = punkter.filter((p) => p.maengde !== undefined);
  if (!punkter.length) return linje.maengde ? [hvor + ': bruges ikke i noget trin («brug» på det trin, hvor den kommer i)'] : [];
  if (hele.length > 1) return [hvor + ': hele linjen bruges i trin ' + trinNr(hele) + ', men den kommer kun i én gang. Skriv den på det første trin, eller del den med «maengde»'];
  if (hele.length && dele.length) return [hvor + ': hele linjen bruges i trin ' + trinNr(hele) + ', og en del i trin ' + trinNr(dele) + ': sammen er det mere end linjen'];
  if (!dele.length) return [];
  const ialt = laesMaengde(linje.maengde);
  if (!ialt) return [hvor + ': mængden «' + linje.maengde + '» kan ikke deles (den er ikke et tal med en kendt enhed), så brug hele linjen'];
  const fejl = [];
  let sum = 0;
  for (const p of dele) {
    const d = laesMaengde(p.maengde);
    const f = (besked) => fejl.push('trin ' + p.trin + ', ' + hvor + ': «' + p.maengde + '» ' + besked);
    if (!d) f('kan ikke læses. Skriv et tal og en enhed, fx "2 spsk" eller "½ dl"');
    else if (d.slags !== ialt.slags) f('kan ikke lægges sammen med «' + linje.maengde + '»: skriv den i ' + (ialt.slags === 'vægt' ? 'g eller kg' : ialt.slags === 'rumfang' ? 'tsk, spsk, dl eller l' : ialt.slags));
    // Retten kan regnes om til flere portioner: så skal delen også kunne (ellers viste symbolet den gamle mængde)
    else if (skaleres && skalerMaengde(p.maengde, 2).advarsel === 'ukendt') f('kan ikke regnes om til flere portioner: skriv den i tsk, spsk, dl, l, g eller kg');
    else sum += d.antal;
  }
  if (fejl.length) return fejl;
  if (Math.abs(sum - ialt.antal) > ialt.antal * TOLERANCE) {
    fejl.push(hvor + ': delene i trin ' + trinNr(dele) + ' er tilsammen ' + iGrund({ ...ialt, antal: sum }) + ', men linjen er ' + iGrund(ialt)
      + (sum > ialt.antal ? ' (for meget)' : ' (der mangler ' + iGrund({ ...ialt, antal: ialt.antal - sum }) + ')'));
  }
  return fejl;
}

// ---------- goer, sker og billede ----------

function goerFejl(st, hvor) {
  if (!Array.isArray(st.goer) || !st.goer.length || st.goer.length > GOER_MAKS) return [hvor + ': «goer» skal være en liste med 1-' + GOER_MAKS + ' sætninger, fandt ' + (Array.isArray(st.goer) ? st.goer.length : JSON.stringify(st.goer))];
  return st.goer.flatMap((x, k) => {
    const n = hvor + ': «goer» ' + (k + 1);
    if (!erTekst(x)) return [n + ' skal være en tekst, der ikke er tom'];
    return [
      x.length > GOER_MAKS_TEGN ? n + ' er for lang (' + x.length + ' tegn, højst ' + GOER_MAKS_TEGN + '): «' + x + '»' : null,
      erTekst(st.note) && st.note.toLowerCase().includes(x.trim().replace(/[.!?]$/, '').toLowerCase()) ? n + ' gentager «note»: «' + x + '»' : null,
    ].filter(Boolean);
  });
}

function skerFejl(st, hvor) {
  if (!erTekst(st.sker)) return [hvor + ': «sker» skal være en sætning, fandt ' + JSON.stringify(st.sker)];
  const ord = antalOrd(st.sker);
  const er = (besked) => hvor + ': «sker» ' + besked + ': «' + st.sker + '»';
  return [
    ord > SKER_MAKS_ORD ? er('er for lang (' + ord + ' ord, højst ' + SKER_MAKS_ORD + ')') : null,
    /[\p{Nd}½¼¾]/u.test(st.sker) ? er('må ikke have cifre (den er til barnet, og mængden står på symbolet)') : null,
    /[.!?…]\s+\S/u.test(st.sker.trim()) ? er('skal være én sætning') : null,
  ].filter(Boolean);
}

// Kødbakken (ikonet «koed») er rødt hakkekød. Over et kar står den stort midt i billedet, så dér må den kun være hakket gris,
// okse og kalv. Fisk, kylling, bacon, skinke og en hel steg får verbets billede, til de har deres egne ikoner (UI-review
// 27-12-2026: «Læg laksen på en plade» viste en bakke hakkekød). De små symboler under teksten er som før.
// Svaret er den linje i retten, der ikke er hakket kød, eller null. Trinnets «brug» siger hvilken; uden «brug» er det alle
const HAKKET_KOED = /(?<!\p{L})hakket (?:gris|svin|okse|kalv|lam)/iu;
export function forkertKoed(json, st) {
  const tekster = Array.isArray(json && json.recipeIngredient) ? json.recipeIngredient : [];
  const ekstra = (json && json.tumbi && Array.isArray(json.tumbi.ingredienser)) ? json.tumbi.ingredienser : [];
  const koed = tekster.map((tekst, i) => ({ tekst, i })).filter(({ i }) => ekstra[i] && ekstra[i].ikon === 'koed');
  const valgt = koed.filter(({ i }) => Array.isArray(st.brug) && st.brug.some((b) => b && b.i === i));
  const viser = valgt.length || (Array.isArray(st.ikoner) && st.ikoner.includes('koed'));
  return viser ? ((valgt.length ? valgt : koed).find(({ tekst }) => !HAKKET_KOED.test(tekst)) || { tekst: null }).tekst : null;
}

function billedeFejl(st, hvor, json) {
  if (typeof st.billede !== 'string' || !Object.hasOwn(TRINBILLEDER, st.billede)) {
    return [hvor + ': ukendt billede ' + JSON.stringify(st.billede) + ' — brug et af: ' + Object.keys(TRINBILLEDER).join(', ')];
  }
  // Et kar uden noget på vej ned i det: appen viser så verbets billede i stedet (sceneBillede i js/trinkort.js)
  const ting = [st.brug, st.ikoner].some((x) => Array.isArray(x) && x.length);
  if (!TRINBILLEDER[st.billede].kar) return [];
  if (!ting) return [hvor + ': billedet «' + st.billede + '» viser ingredienserne på vej ned, så trinnet skal have «brug» (eller «ikoner»)'];
  const forkert = forkertKoed(json, st);
  return forkert ? [hvor + ': billedet «' + st.billede + '» viser en bakke rødt hakkekød, men retten har «' + forkert + '»: fjern «billede», så verbets billede vises'] : [];
}

// ---------- Hele retten ----------

// Alle fejl i de fire felter. json er opskriften (også retten med mere grønt fra medMereGroent)
export function trinFeltFejl(json) {
  const trin = Array.isArray(json && json.recipeInstructions) ? json.recipeInstructions : [];
  const tumbi = erObjekt(json && json.tumbi) ? json.tumbi : {};
  const linjer = (Array.isArray(json && json.recipeIngredient) ? json.recipeIngredient : []).map((tekst, i) => ({
    navn: 'i ' + i + ' («' + tekst + '»)',
    maengde: ((Array.isArray(tumbi.ingredienser) ? tumbi.ingredienser : [])[i] || {}).maengde || '',
  }));
  const fejl = [];
  const gyldige = [];
  let medBrug = false;
  let brugFejl = false;
  trin.forEach((s, k) => {
    const st = s && erObjekt(s.tumbi) ? s.tumbi : {};
    const hvor = 'trin ' + (k + 1);
    if ('brug' in st) {
      const f = brugFormFejl(st.brug, hvor, k + 1, linjer, gyldige);
      medBrug = true;
      brugFejl ||= f.length > 0;
      fejl.push(...f);
    }
    if ('goer' in st) fejl.push(...goerFejl(st, hvor));
    if ('sker' in st) fejl.push(...skerFejl(st, hvor));
    if ('billede' in st) fejl.push(...billedeFejl(st, hvor, json));
  });
  // Først når hvert «brug» kan læses: ellers får én stavefejl hver linje til at se ubrugt ud
  if (medBrug && !brugFejl) linjer.forEach((l, i) => fejl.push(...linjeFejl(l, gyldige.filter((p) => p.i === i), tumbi.portioner !== undefined)));
  return fejl;
}

// Oversættelsen (opskrifter/en/<id>.json): goer og sker på samme pladser som i den danske ret, så mange sætninger og så korte.
// Mangler de, vises felterne ikke på engelsk; det er lovligt og nævnes ikke her
export function engelskFeltFejl(da, en) {
  const trin = Array.isArray(en && en.recipeInstructions) ? en.recipeInstructions : [];
  return trin.flatMap((e, k) => {
    const st = (((da.recipeInstructions || [])[k] || {}).tumbi) || {};
    const hvor = 'en, trin ' + (k + 1);
    const ud = [];
    if (erObjekt(e) && 'goer' in e) {
      ud.push(...goerFejl(e, hvor));
      const n = Array.isArray(st.goer) ? st.goer.length : 0;
      if (Array.isArray(e.goer) && e.goer.length !== n) ud.push(hvor + ': «goer» har ' + e.goer.length + ' sætninger, men den danske ret har ' + n);
    }
    if (erObjekt(e) && 'sker' in e) {
      ud.push(...skerFejl(e, hvor));
      if (!erTekst(st.sker)) ud.push(hvor + ': «sker» står på engelsk, men ikke på dansk');
    }
    return ud;
  });
}
