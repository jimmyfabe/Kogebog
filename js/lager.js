// lager.js — det eneste, der rører localStorage. Nøglen «kog-v1» har et versionsfelt.
// Indhold: { v: 1, sidste: { ret, nr, tid, groen? } | null, timer: { ret, nr, start, slut, sek, groen? } | null }
// groen: true står der kun, når trinnummeret hører til retten med mere grønt (js/groent.js), som har et trin mere end
// grundretten. Grundrettens data er som før feltet kom (uden en ny v: en ældre udgave af appen dropper bare feltet).
// timer er også gemt, når tiden er gået, til nogen trykker «Ok» (slut ligger så i fortiden).
// Der er ingen fremskridt eller børnedata her; mister vi det, mister man kun «Fortsæt» og en kørende timer.
// Ugeplanen, indkøbslisten, familien og enheden har deres egne nøgler længere nede (hentUge/gemUge/hentListe/gemListe/
// hentFamilie/gemFamilie/hentEnhed/gemEnhed).
import { VARER, DYR } from './katalog.js';
import { erMandag } from './plankode.js';

const NOEGLE = 'kog-v1';
const VERSION = 1;
const ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const tomt = () => ({ v: VERSION, sidste: null, timer: null });
const erNr = (n) => Number.isInteger(n) && n > 0;
// Kun true giver feltet; false, 'true' og alt andet giver grundretten uden feltet
const medGroen = (fra, ud) => (fra.groen === true ? { ...ud, groen: true } : ud);

function rens(j) {
  const ud = tomt();
  if (!j || typeof j !== 'object' || j.v !== VERSION) return ud; // ukendt eller ældre udgave: start forfra
  const s = j.sidste;
  if (s && ID_RE.test(String(s.ret)) && erNr(s.nr) && Number.isFinite(s.tid)) ud.sidste = medGroen(s, { ret: s.ret, nr: s.nr, tid: s.tid });
  const t = j.timer;
  if (t && ID_RE.test(String(t.ret)) && erNr(t.nr) && Number.isFinite(t.start) && Number.isFinite(t.slut) && erNr(t.sek)) {
    ud.timer = medGroen(t, { ret: t.ret, nr: t.nr, start: t.start, slut: t.slut, sek: t.sek });
  }
  return ud;
}

export function hent() {
  try {
    return rens(JSON.parse(localStorage.getItem(NOEGLE) || 'null'));
  } catch (e) {
    return tomt(); // privat browsing eller ødelagt JSON
  }
}

export function gem(aendring) {
  const ny = rens({ ...hent(), ...aendring, v: VERSION });
  try {
    localStorage.setItem(NOEGLE, JSON.stringify(ny));
  } catch (e) {
    /* lageret er fuldt eller slået fra: appen virker stadig, den husker bare ikke */
  }
  return ny;
}

// ---------- Ugeplanen og indkøbslisten (docs/ugeplan-plan.md, afsnit 3) ----------
//   kog-uge-v1 (iPad'en):    { v: 1, uge: 'ÅÅÅÅ-MM-DD' (en mandag), dage: [{ ret, af, n } | null] × 7, n, prBarn, rettet }
//   kog-liste-v1 (telefonen): { v: 1, kode, uge, varer: [{ id, m }], koebt: [id], harVi: [id], hentet }
// Alt renses ved læsning: ret skal stå i «retter» (index.json), varerne i VARER (Object.hasOwn), af er et af DYR
// (bo, rosa, pip: aldrig børnenes navne), n er 1-12, m er 0-100.000, og der er højst 200 varer.
// «retter» filtrerer kun det, der vises, og nye dage: gemUge renser den gemte plan for form og grænser, ikke for «retter»,
// så en kort liste (en hentning, der mangler) aldrig sletter gemte dage. Et felt sat til undefined er ingen ændring.
// Versionsvagten: et højere v er skrevet af en nyere udgave af appen. Det læses som tomt og skrivebeskyttes («laast»), så
// gammel kode fra service workerens cache aldrig skriver ovenpå. Et lavere v løftes ét trin ad gangen af MIGRER_*
// (v1 er den første udgave, så kæderne er tomme). rens() for kog-v1 nulstiller i stedet og må ikke kopieres hertil.
const UGE = 'kog-uge-v1';
const LISTE = 'kog-liste-v1';
const UGE_V = 1;
const LISTE_V = 1;
const MIGRER_UGE = {}; // { 1: (j) => samme data i v2 } den dag, v2 kommer
const MIGRER_LISTE = {};
const MAKS_VARER = 200;
const MAKS_M = 100000;
const MAKS_KODE = 400;
const MAKS_ID = 40; // samme grænse som et ret-id i linket (plankode.js)
export const MAKS_PORTIONER = 12; // n i ugeplanen, i linket (plankode.js) og i skaleringen (skaler.js)
const KODE_RE = /^[a-z0-9._~-]+$/;
const DATO_RE = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
const erPortioner = (n) => Number.isInteger(n) && n >= 1 && n <= MAKS_PORTIONER;
const erDato = (s) => typeof s === 'string' && DATO_RE.test(s);
const erRetId = (s) => typeof s === 'string' && s.length <= MAKS_ID && ID_RE.test(s);
const udenUndefined = (o) => Object.fromEntries(Object.entries(o ?? {}).filter(([, v]) => v !== undefined));

// Læser en nøgle gennem versionsvagten: { j, laast }, hvor j er data i den nuværende udgave eller null
function laesMedVagt(noegle, version, migrer) {
  let j;
  try {
    j = JSON.parse(localStorage.getItem(noegle) || 'null');
  } catch (e) {
    return { j: null, laast: false }; // privat browsing eller ødelagt JSON
  }
  if (!j || typeof j !== 'object') return { j: null, laast: false };
  if (typeof j.v === 'number' && j.v > version) return { j: null, laast: true };
  while (Number.isInteger(j.v) && j.v < version && Object.hasOwn(migrer, j.v)) j = migrer[j.v](j);
  return { j: j && j.v === version ? j : null, laast: false };
}

function skriv(noegle, data) {
  try {
    localStorage.setItem(noegle, JSON.stringify(data));
    return true;
  } catch (e) {
    return false; // lageret er fuldt eller slået fra
  }
}

// Beder browseren om ikke at rydde lageret af sig selv. Safari svarer efter sin egen vurdering; et nej er ingen fejl
function bevar() {
  try {
    const p = globalThis.navigator?.storage?.persist?.();
    if (p && typeof p.catch === 'function') p.catch(() => {});
  } catch (e) {
    /* findes ikke i denne browser */
  }
}

const tomUge = () => ({ v: UGE_V, uge: null, dage: [null, null, null, null, null, null, null], n: 4, prBarn: 1, rettet: null });

// erKendt(id): må retten stå her. Formen på id'et tjekkes altid
function rensUge(j, erKendt) {
  const ud = tomUge();
  if (!j) return ud;
  if (erMandag(j.uge)) ud.uge = j.uge; // kun en rigtig mandag: ellers kan planen ikke kodes til linket (S1)
  if (Array.isArray(j.dage) && j.dage.length === 7) {
    ud.dage = j.dage.map((d) => (d && erRetId(d.ret) && erKendt(d.ret) && typeof d.af === 'string' &&
      Object.hasOwn(DYR, d.af) && erPortioner(d.n) ? { ret: d.ret, af: d.af, n: d.n } : null));
  }
  if (erPortioner(j.n)) ud.n = j.n;
  if (j.prBarn === 1 || j.prBarn === 2) ud.prBarn = j.prBarn;
  if (Number.isFinite(j.rettet)) ud.rettet = j.rettet;
  return ud;
}

function tjekRetter(retter) {
  if (!Array.isArray(retter)) throw new TypeError('retter skal være en liste med id\'erne fra index.json');
}

// retter: id'erne på de retter, der må stå i planen, eller null: planen, som den er gemt (kun renset for form og grænser).
// Skal planen skrives igen eller printes, læses den med null, så en dag, listen ikke kender, ikke bliver til en tom dag.
// Svaret har altid «laast» (true: en nyere udgave har skrevet planen)
export function hentUge(retter) {
  if (retter !== null) tjekRetter(retter);
  const { j, laast } = laesMedVagt(UGE, UGE_V, MIGRER_UGE);
  return { ...rensUge(j, (id) => retter === null || retter.includes(id)), laast };
}

// Gemmer ændringen oven på den gemte plan og returnerer planen, som hentUge(retter) viser den (uden «laast»), eller
// null, når planen er låst, eller lageret fejler. En ny dag skal stå i «retter» eller allerede stå i den gemte plan
export function gemUge(aendring, retter) {
  tjekRetter(retter);
  const { j, laast } = laesMedVagt(UGE, UGE_V, MIGRER_UGE);
  if (laast) return null;
  const gl = rensUge(j, () => true);
  const tilladt = [...retter, ...gl.dage.filter(Boolean).map((d) => d.ret)];
  const ny = rensUge({ ...gl, ...udenUndefined(aendring), v: UGE_V }, (id) => tilladt.includes(id));
  if (!skriv(UGE, ny)) return null;
  bevar();
  return rensUge(ny, (id) => retter.includes(id));
}

const tomListe = () => ({ v: LISTE_V, kode: null, uge: null, varer: [], koebt: [], harVi: [], hentet: null });

function rensListe(j) {
  const ud = tomListe();
  if (!j) return ud;
  if (typeof j.kode === 'string' && j.kode.length <= MAKS_KODE && KODE_RE.test(j.kode)) ud.kode = j.kode;
  if (erDato(j.uge)) ud.uge = j.uge;
  if (Array.isArray(j.varer)) {
    for (const x of j.varer.slice(0, MAKS_VARER)) {
      if (!x || typeof x.id !== 'string' || !Object.hasOwn(VARER, x.id)) continue;
      if (!Number.isFinite(x.m) || x.m < 0 || x.m > MAKS_M || ud.varer.some((y) => y.id === x.id)) continue;
      ud.varer.push({ id: x.id, m: x.m });
    }
  }
  // Afkrydsningerne gælder kun varer på listen, hver én gang
  const ids = (a) => (Array.isArray(a)
    ? [...new Set(a.slice(0, MAKS_VARER).filter((id) => typeof id === 'string' && ud.varer.some((x) => x.id === id)))]
    : []);
  ud.koebt = ids(j.koebt);
  ud.harVi = ids(j.harVi);
  if (Number.isFinite(j.hentet)) ud.hentet = j.hentet;
  return ud;
}

// Svaret har altid «laast» (true: en nyere udgave har skrevet listen)
export function hentListe() {
  const { j, laast } = laesMedVagt(LISTE, LISTE_V, MIGRER_LISTE);
  return { ...rensListe(j), laast };
}

// Gemmer ændringen oven på den gemte liste og returnerer det gemte, eller null, når listen er låst, eller lageret fejler.
// Et felt sat til undefined er ingen ændring (som i gemUge): { varer: undefined } tømte før listen
export function gemListe(aendring) {
  const { j, laast } = laesMedVagt(LISTE, LISTE_V, MIGRER_LISTE);
  if (laast) return null;
  const ny = rensListe({ ...rensListe(j), ...udenUndefined(aendring), v: LISTE_V });
  return skriv(LISTE, ny) ? ny : null;
}

// fn kaldes, når en anden fane har ændret indkøbslisten (linket trykket to gange). Browseren sender kun hændelsen til
// de andre faner, aldrig til den, der skrev
export function vedListeAendring(fn) {
  globalThis.addEventListener?.('storage', (e) => {
    if (e.key === LISTE || e.key === null) fn();
  });
}

// ---------- Familien til voksendelen (docs/foraeldredel.md, afsnit 3) ----------
//   kog-familie-v1 (iPad'en): { v: 1, voksne, boern, barnAndel, udvalg: { ids, rettet } | null, favoritter: [id],
//                              lavet: { id: { gange, sidst } }, mereGroent }
// mereGroent: «Mere grønt i maden» (js/groent.js), kun true slår den til. Feltet kom til 02-11-2026 uden et nyt v: det er
// valgfrit med false som standard, så gemte data uden feltet læses som før (slået fra), og en ældre udgave, der ikke
// kender feltet, taber det bare ved næste skrivning (knappen er så slået fra igen). Intet andet gemt felt ændres.
// Kun ANTAL voksne og børn (0-8, null = ikke sat: appen opfører sig som før), aldrig navn, alder eller fødselsdag.
// Samme versionsvagt og samme regel for «retter» som kog-uge-v1: et id, der allerede er gemt, bevares ved en skrivning,
// selvom det ikke står i «retter», og et felt sat til undefined er ingen ændring.
const FAMILIE = 'kog-familie-v1';
const FAMILIE_V = 1;
const MIGRER_FAMILIE = {};
// MAKS_PERSONER, BARN_ANDEL og MAKS_UDVALG står kun her: js/skaler.js og js/voksen-del.js importerer dem
export const MAKS_PERSONER = 8;
export const BARN_ANDEL = 0.7; // standard: et barn på 5-9 år spiser 0,7 voksenportion (NNR2023, docs/foraeldredel.md afsnit 4)
export const MAKS_UDVALG = 24;
const MAKS_FAVORITTER = 200;
const MAKS_LAVET = 300;
const MAKS_GANGE = 999;
const erAntal = (n) => Number.isInteger(n) && n >= 0 && n <= MAKS_PERSONER;
const nyestFoerst = ([, a], [, b]) => (a.sidst < b.sidst) - (a.sidst > b.sidst);

export const tomFamilie = () => ({ v: FAMILIE_V, voksne: null, boern: null, barnAndel: BARN_ANDEL, udvalg: null, favoritter: [], lavet: {}, mereGroent: false });

// 0,4-1,0 i trin af 0,1, gemt med én decimal (0,1 + 0,6 bliver 0,7); alt andet giver standarden
function rensAndel(x) {
  if (!Number.isFinite(x)) return BARN_ANDEL;
  const t = Math.round(x * 10);
  return Math.abs(x * 10 - t) < 1e-9 && t >= 4 && t <= 10 ? t / 10 : BARN_ANDEL;
}

// Højst «maks» id'er fra listen, hver én gang og i samme rækkefølge
function rensIds(a, erKendt, maks) {
  const ud = [];
  if (!Array.isArray(a)) return ud;
  for (const id of a) {
    if (ud.length >= maks) break;
    if (erRetId(id) && erKendt(id) && !ud.includes(id)) ud.push(id);
  }
  return ud;
}

// Er der flere end MAKS_LAVET, forsvinder dem, der er lavet længst tid siden
function rensLavet(o, erKendt) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) return {};
  const ok = Object.entries(o).filter(([id, x]) => erRetId(id) && erKendt(id) && x && Number.isInteger(x.gange) &&
    x.gange >= 1 && x.gange <= MAKS_GANGE && erDato(x.sidst));
  return Object.fromEntries(ok.sort(nyestFoerst).slice(0, MAKS_LAVET).map(([id, x]) => [id, { gange: x.gange, sidst: x.sidst }]));
}

// erKendt(id): må retten stå her. Formen på id'et tjekkes altid
function rensFamilie(j, erKendt) {
  const ud = tomFamilie();
  if (!j) return ud;
  if (erAntal(j.voksne)) ud.voksne = j.voksne;
  if (erAntal(j.boern)) ud.boern = j.boern;
  if (!ud.voksne && !ud.boern) ud.voksne = ud.boern = null; // ingen at lave mad til (0 eller ikke sat) er ikke sat
  ud.barnAndel = rensAndel(j.barnAndel);
  const ids = rensIds(j.udvalg?.ids, erKendt, MAKS_UDVALG);
  if (ids.length) ud.udvalg = { ids, rettet: erDato(j.udvalg.rettet) ? j.udvalg.rettet : null };
  ud.favoritter = rensIds(j.favoritter, erKendt, MAKS_FAVORITTER);
  ud.lavet = rensLavet(j.lavet, erKendt);
  ud.mereGroent = j.mereGroent === true;
  return ud;
}

const gemteIds = (f) => [...(f.udvalg ? f.udvalg.ids : []), ...f.favoritter, ...Object.keys(f.lavet)];

// Fælles for gemFamilie, skiftFavorit og markerLavet: aendring(gl) regner ændringen ud fra den gemte familie (renset for
// form og grænser, ikke for «retter»), så en kort retter-liste aldrig sletter gemte id'er
function aendrFamilie(retter, aendring) {
  tjekRetter(retter);
  const { j, laast } = laesMedVagt(FAMILIE, FAMILIE_V, MIGRER_FAMILIE);
  if (laast) return null;
  const gl = rensFamilie(j, () => true);
  const tilladt = new Set([...retter, ...gemteIds(gl)]);
  const ny = rensFamilie({ ...gl, ...udenUndefined(aendring(gl)), v: FAMILIE_V }, (id) => tilladt.has(id));
  if (!skriv(FAMILIE, ny)) return null;
  bevar();
  return rensFamilie(ny, (id) => retter.includes(id));
}

// retter: id'erne på de retter, appen kender, eller null: familien, som den er gemt (som hentUge). Skal udvalget skrives igen,
// læses det med null, så en ret, listen ikke kender, ikke bliver slettet. Svaret har altid «laast» (true: en nyere udgave har
// skrevet familien)
export function hentFamilie(retter) {
  if (retter !== null) tjekRetter(retter);
  const { j, laast } = laesMedVagt(FAMILIE, FAMILIE_V, MIGRER_FAMILIE);
  return { ...rensFamilie(j, (id) => retter === null || retter.includes(id)), laast };
}

// Er «Mere grønt i maden» slået til på denne enhed? Kun et gemt true tæller (retter: som hentFamilie)
export const mereGroentPaa = (retter) => hentFamilie(retter).mereGroent === true;

// Gemmer ændringen oven på den gemte familie og returnerer familien, som hentFamilie(retter) viser den (uden «laast»),
// eller null, når familien er låst, eller lageret fejler
export function gemFamilie(aendring, retter) {
  return aendrFamilie(retter, () => aendring);
}

// Sætter eller fjerner hjertet på retten id. En ny favorit skal stå i «retter»
export function skiftFavorit(id, retter) {
  return aendrFamilie(retter, (gl) => ({
    favoritter: gl.favoritter.includes(id) ? gl.favoritter.filter((x) => x !== id) : [...gl.favoritter, id],
  }));
}

// Retten id er lavet på dato ('ÅÅÅÅ-MM-DD'): én gang mere (højst MAKS_GANGE), og sidst er dato
export function markerLavet(id, dato, retter) {
  if (!erDato(dato)) throw new TypeError('dato skal være en tekst som «2026-10-31»');
  return aendrFamilie(retter, (gl) => {
    const gange = Object.hasOwn(gl.lavet, id) ? gl.lavet[id].gange : 0;
    return { lavet: { ...gl.lavet, [id]: { gange: Math.min(gange + 1, MAKS_GANGE), sidst: dato } } };
  });
}

// ---------- Denne skærm (docs/v16-to-skaerme.md, bud 2) ----------
//   kog-enhed-v1 (hver enhed for sig): { v: 2, voksen, hosBoern, sprog }
// voksen: «De voksnes skærm» (kontakten under «Mere»): appen starter på voksendelens forside, og låsen står åben.
// hosBoern: skærmen er givet til børnene med «Børnenes køkken», til en voksen holder «Voksne» og trykker «Gør skærmen til
// de voksnes igen» på voksendelens forside (et hold alene giver kun 10 minutter, review S-L3). Kun true tæller i
// begge; ukendte felter falder fra. En manglende nøgle er { voksen: false, hosBoern: false }: appen opfører sig som før.
// sprog (v2, 08-12-2026, docs/engelsk-plan-08-12-2026.md): 'da' (standard) eller 'en', alt andet er dansk. Sproget hører
// til skærmen, ikke familien: en iPad kan være dansk og en anden engelsk.
// Samme versionsvagt som de andre nøgler (et højere v læses som tomt og skrives aldrig over), og nøglen følger aldrig med
// et link. v1 (v18 og før) løftes til v2 som dansk; det skrives først som v2, når noget gemmes
const ENHED = 'kog-enhed-v1';
const ENHED_V = 2;
const MIGRER_ENHED = { 1: (j) => ({ ...j, v: 2, sprog: 'da' }) };
const SPROG = ['da', 'en'];

export const tomEnhed = () => ({ v: ENHED_V, voksen: false, hosBoern: false, sprog: 'da' });

function rensEnhed(j) {
  const ud = tomEnhed();
  if (!j) return ud;
  ud.voksen = j.voksen === true;
  ud.hosBoern = j.hosBoern === true;
  if (SPROG.includes(j.sprog)) ud.sprog = j.sprog;
  return ud;
}

// Svaret har altid «laast» (true: en nyere udgave har skrevet nøglen; så er enheden som en uden nøglen)
export function hentEnhed() {
  const { j, laast } = laesMedVagt(ENHED, ENHED_V, MIGRER_ENHED);
  return { ...rensEnhed(j), laast };
}

// Gemmer ændringen oven på det gemte og returnerer det gemte, eller null, når nøglen er låst, eller lageret fejler. Et
// felt sat til undefined er ingen ændring
export function gemEnhed(aendring) {
  const { j, laast } = laesMedVagt(ENHED, ENHED_V, MIGRER_ENHED);
  if (laast) return null;
  const ny = rensEnhed({ ...rensEnhed(j), ...udenUndefined(aendring), v: ENHED_V });
  if (!skriv(ENHED, ny)) return null;
  bevar();
  return ny;
}

// De voksnes skærm, og den er ikke givet til børnene (bud 2 og 3): voksendelens lås står åben uden hold, «Send til
// telefon» hedder «Send til iPad'en», og en ny udgave må genindlæse på voksendelens forside. Læses af lageret hver gang
export function erVoksenSkaerm() {
  const e = hentEnhed();
  return e.voksen && !e.hosBoern;
}
