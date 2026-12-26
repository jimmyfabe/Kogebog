// replikker.js — alt, appen siger højt: teksten og lydfilen (lyd/<fil>) for hver replik. Ingen DOM.
// Én kilde for app.js og vaerktoej/lav-taleliste.js, så en lydfil altid siger præcis det, appen ellers ville sige
// med iPad-stemmen. Ny tekst, der skal læses op, skrives her (test/test-lyd.js fejler, hvis app.js går udenom).
// Engelsk (v20, docs/engelsk-plan-08-12-2026.md): teksten går gennem tx() fra js/sprog.js. Den danske tekst er byte for
// byte som før, så Røst-filen passer. En replik på et andet sprog har ingen fil ({ tekst, fil: null, sprog }), og tale.js
// lader iPad-stemmen sige den på det sprog: en dansk fil må aldrig spilles til en engelsk tekst
import { GRUPPER, DYR, SKER_STANDARD } from './katalog.js';
import { noegleAf } from './tekst.js';
import { voksenFarer } from './model.js';
import { DAGE } from './tid.js';
import { sprog, tx, dansk, vedSkift } from './sprog.js';

const r = (tekst, fil, sp = sprog()) => (sp === 'da' ? { tekst, fil } : { tekst, fil: null, sprog: sp });
// En rets replikker følger rettens sprog (js/model.js sætter m.sprog), ikke appens. En model uden sprog er dansk
const rs = (m) => m.sprog || 'da';

// De faste replikker skifter sprog med appen: de bygges her og igen ved hvert skift (vedSkift). ESM-bindingerne er
// levende, så R.FAERDIG i app.js altid er den nyeste
export let FAERDIG, PRINT_HOLD, FAVORITTER, VOKSEN_START;
export let UGE_HVEM, HVILKEN_DAG, DAG_OPTAGET, UGE_TAK, ALLE_VALGT, UGE_FULD, GEM_FEJL, SIDE_FLERE, SIDE_FORRIGE;

// Når retten åbnes, lige efter navnet: har den trin med kniv eller varme, siges det her, én gang. Før sagde hvert
// voksen-trin og hvert kort tryk på «Næste» «Hent en voksen», og det blev man træt af at høre på (Jimmy 21-10-2026).
// Trinene viser i stedet en gul trekant. Tre udgaver efter js/model.js' voksenFarer
const FARE = { begge: dansk('Der er varme og skarpe ting.'), varme: dansk('Der er varme ting.'), kniv: dansk('Der er skarpe ting.') };
const voksenStartR = (slags, sp) => r(
  tx('Den her ret laver du sammen med en voksen. {fare} Når du ser trekanten, holder den voksne knappen inde.', { fare: tx(FARE[slags], null, sp) }, sp),
  'faelles/voksen-start-' + slags + '.mp3', sp);

function faste() {
  FAERDIG = r(tx('Færdig! Godt gået. Velbekomme.'), 'faelles/faerdig.mp3');
  PRINT_HOLD = r(tx('Den voksne holder knappen inde for at printe.'), 'faelles/print-hold.mp3');
  FAVORITTER = r(tx('Favoritter'), 'faelles/gruppe-favoritter.mp3');
  VOKSEN_START = Object.fromEntries(Object.keys(FARE).map((slags) => [slags, voksenStartR(slags, sprog())]));
  UGE_HVEM = r(tx('Hvem skal vælge mad?'), 'faelles/uge-hvem.mp3');
  HVILKEN_DAG = r(tx('Hvilken dag skal I spise det?'), 'faelles/uge-hvilken-dag.mp3');
  DAG_OPTAGET = r(tx('Der er allerede mad på den dag. Tryk på en anden dag.'), 'faelles/uge-dag-optaget.mp3');
  UGE_TAK = r(tx('Tak! Nu står det på ugeplanen. Hvem skal vælge nu?'), 'faelles/uge-tak.mp3');
  ALLE_VALGT = r(tx('Tak! Nu har I begge valgt. Vis ugeplanen til en voksen.'), 'faelles/uge-alle-valgt.mp3');
  UGE_FULD = r(tx('Nu er hele ugen fuld. Godt gået! Vis ugeplanen til en voksen.'), 'faelles/uge-fuld.mp3');
  // Valget kunne ikke gemmes (lageret er fuldt eller slået fra): barnet viser skærmen til en voksen (code review U7,
  // 23-10). Ikke «Hent en voksen»: den sætning er taget ud af alle replikker (Jimmy 21-10, test-lyd.js)
  GEM_FEJL = r(tx('Det virkede ikke. Vis skærmen til en voksen.'), 'faelles/uge-gem-fejl.mp3');
  // Pilene mellem siderne med retter siger, hvad der skete (code review U8, 23-10)
  SIDE_FLERE = r(tx('Her er mere mad.'), 'faelles/uge-side-flere.mp3');
  SIDE_FORRIGE = r(tx('Her er maden fra før.'), 'faelles/uge-side-forrige.mp3');
}
faste();
vedSkift(faste);

// Forsidens billedknapper: «Pasta og nudler», «Kylling», «Søde sager» … og hjertet
export const gruppe = (id) => r(tx(GRUPPER[id]), 'faelles/gruppe-' + id + '.mp3');

// Forsiden: første tryk på et kort. Retten: andet tryk og højttaleren
export const retValgt = (m) => r(tx('{navn}. Tryk igen for at starte.', { navn: m.navn }, rs(m)), m.id + '/valgt.mp3', rs(m));
export const retAaben = (m) => r(tx('{navn}. Det skal I bruge.', { navn: m.navn }, rs(m)), m.id + '/navn.mp3', rs(m));

// null, når barnet kan lave hele retten selv
export const voksenStart = (m) => {
  const f = voksenFarer(m);
  return f.length ? voksenStartR(f.length > 1 ? 'begge' : f[0], rs(m)) : null;
};

// i tæller fra 0 (som m.ingredienser), filen fra 1. En ret med mere grønt (js/groent.js) har «lyd» på hver linje og hvert
// trin: filen, der siger netop den tekst (et uændret punkt har grundrettens fil, et nyt eller skiftet sin egen)
export const ingrediens = (m, i) => r(m.ingredienser[i].tekst, m.id + '/' + (m.ingredienser[i].lyd || 'ingrediens-' + (i + 1)) + '.mp3', rs(m));

// Replikker uden lydfil: teksten afhænger af husstanden i voksendelen, så Røst kan ikke lave lyden på forhånd. fil er null,
// og tale.js lader iPad-stemmen sige teksten. Kun replikkerne i UDEN_LYD må mangle på talelisten (test/test-lyd.js)
export const UDEN_LYD = ['ingrediensSkaleret'];
// En ingredienslinje regnet om til husstandens portioner (js/skaler.js), fx «450 g pasta» i stedet for «300 g pasta», eller
// en del af en linje på et trin («2 spsk hvedemel», brugLinje)
export const ingrediensSkaleret = (tekst, sp = sprog()) => r(tekst, null, sp);

// Også et voksen-trin siger kun trinnet: at en voksen hjælper, siger trekanten på skærmen (og voksenStart)
export const trin = (m, tr) => r(tr.tekst, m.id + '/' + (tr.lyd || tr.nr) + '.mp3', rs(m));

// Barnets sætning på trinnet («sker», v21): trinnets egen, ellers verbets faste (SKER_STANDARD), ellers null. Skærmen viser
// samme tekst. Mange trin deler en sætning, så filen hedder efter teksten og ikke efter trinnet: lyd/sker/<nøgle>.mp3.
// Findes den ikke i lyd/liste.json, siger iPad-stemmen sætningen med det samme (kanSpilles i js/tale.js)
export function sker(m, tr) {
  const fast = Object.hasOwn(SKER_STANDARD, tr.verbum) ? tx(SKER_STANDARD[tr.verbum], null, rs(m)) : '';
  const tekst = tr.sker || fast;
  return tekst ? r(tekst, 'sker/' + noegleAf(tekst) + '.mp3', rs(m)) : null;
}

// Hvor den anden timer kører: «trin 8» i samme ret (eller når retten ikke er hentet), ellers «Kødsovs, trin 8».
// timerRet er rettens model eller null. Bruges både til teksten på skærmen og til oplæsningen
export const timerHvor = (timerRet, nr, samme, sp = sprog()) => (samme || !timerRet
  ? tx('trin {nr}', { nr }, sp)
  : tx('{navn}, trin {nr}', { navn: timerRet.navn, nr }, sp));

export const timerOptaget = (timerRet, nr, samme) => {
  const sp = timerRet ? rs(timerRet) : sprog();
  return r(tx('Der kører allerede en timer på {hvor}. Stop den først.', { hvor: timerHvor(timerRet, nr, samme, sp) }, sp),
    samme || !timerRet ? 'faelles/timer-optaget-' + nr + '.mp3' : timerRet.id + '/timer-optaget-' + nr + '.mp3', sp);
};

// ---------- Børnene vælger ugens mad (#/uge/vaelg i js/ugeplan.js) ----------
// Børnene kan næsten ikke læse: hvert trin siger, hvad man skal, og hvert tryk siger, hvad man trykkede på.
// Dyrene hedder kun deres fornavn her (Bo, Rosa, Pip)
const dyrNavn = (id) => DYR[id].split(',')[0];
export const dyrVaelger = (id) => r(tx('{navn} vælger. Tryk på den mad, du har lyst til.', { navn: dyrNavn(id) }), 'faelles/uge-vaelger-' + id + '.mp3');
// Rosa og Pip har valgt så mange retter, som den voksne har sagt (1 eller 2). Bo (den voksne) har ingen grænse
export const dyrFaerdig = (id) => r(tx('{navn} har valgt. Nu er det en andens tur.', { navn: dyrNavn(id) }), 'faelles/uge-faerdig-' + id + '.mp3');
export const ugeRet = (m) => r(tx('{navn}. Tryk på fluebenet for at vælge.', { navn: m.navn }, rs(m)), m.id + '/uge.mp3', rs(m));
// i tæller fra 0 (mandag), filen fra 1
export const dag = (i) => r(tx('{dag}. Tryk på fluebenet for at vælge.', { dag: tx(DAGE[i]) }), 'faelles/uge-dag-' + (i + 1) + '.mp3');
