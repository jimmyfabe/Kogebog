// plankode.js — ugeplanen som en kode i linket #/hent/<kode> (docs/ugeplan-plan.md, afsnit 3). Ren logik: ingen DOM og
// intet lager. Koden er v1.<mandag ÅÅÅÅMMDD>.<syv dage adskilt af ~>.<kontrolsum>, hvor en dag er tom (fri aften) eller
// <id>_<portioner>, fx v1.20261026.koedsovs_4~~bolognese-one-pot_6~~~~.a3f9. Den har kun tegn uden URL-kodning, så
// Beskeder ikke skærer linket over. Kontrolsummen (FNV-1a, 4 hex) fanger et afskåret link; den er ikke sikkerhed.
// v2 (02-11-2026) er v1 med feltet «g» før kontrolsummen: «Mere grønt i maden» (js/groent.js) var slået til på iPad'en,
// så telefonen regner listen med halvt kød og røde linser uden at kende iPad'ens indstilling, fx
// v2.20261026.koedsovs_4~~~~~~.g.7529. Er den slået fra, er koden præcis den samme v1 som før (ældre telefoner kan læse
// den); en v2-kode giver «Opdatér appen» på en telefon fra før v2. Kontrolsummen dækker også «g».
// afkod() er streng: en kode, der ikke passer præcis, afvises helt (ingen delvis indlæsning). Fra adressen kommer kun
// id'er, der står i «retter», og tal, der er tjekket, videre, og fejlbeskederne er faste (intet fra adressen vises)
import { ID_RE } from './data.js';
import { dansk, tx } from './sprog.js';

export const MAKS_LAENGDE = 400; // tjekkes, før noget andet sker: en gyldig kode er højst 324 tegn (v2: 326)
export const MAKS_ID = 40;
export const MAKS_DAGE_VAEK = 56; // ugens mandag højst 8 uger før eller efter i dag
export const BESKED_NYERE = dansk('Lavet med en nyere udgave. Opdatér appen.');
export const BESKED_UGYLDIG = dansk('Linket kan ikke læses.');
export const BESKED_GAMMEL = dansk('Linket er for gammelt.');
// Teksten under BESKED_GAMMEL på skærmene (#/hent og #/voksen/brug): ét sted (review CR-L5, 24-11)
export const GAMMEL_TEKST = 'Linket er til en uge, der ligger mere end ' + MAKS_DAGE_VAEK / 7 + ' uger tilbage. Lav en ny ugeplan, og send linket igen.';

const TEGN_RE = /^[a-z0-9._~-]*$/;
// En dag: tom eller id_portioner med portioner 1-12 uden foranstillet nul. Hele koden er præcis syv dage
const DAG = '(?:[a-z0-9]+(?:-[a-z0-9]+)*_(?:[1-9]|1[0-2]))?';
const DAGE = '(' + DAG + '(?:~' + DAG + '){6})';
const KODE_RE = new RegExp('^v1\\.([0-9]{8})\\.' + DAGE + '\\.([0-9a-f]{4})$');
const KODE2_RE = new RegExp('^v2\\.([0-9]{8})\\.' + DAGE + '\\.g\\.([0-9a-f]{4})$');
const NYERE_RE = /^v(?:[3-9]|[1-9][0-9]+)\./;
const DAG_MS = 86400000;

const erPortioner = (n) => Number.isInteger(n) && n >= 1 && n <= 12;
const erId = (id) => typeof id === 'string' && id.length <= MAKS_ID && ID_RE.test(id);

// FNV-1a, 32 bit
export function fnv1a(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

// De 32 bit foldet til 16 (4 hex med små bogstaver) over alt før det sidste punktum
export function kontrolsum(krop) {
  const h = fnv1a(krop);
  return ((h >>> 16) ^ (h & 0xffff)).toString(16).padStart(4, '0');
}

// UTC-tiden for en rigtig mandag, ellers null (30-02 og år 0099 er ikke rigtige datoer her)
function mandag(aar, md, dag) {
  const ms = Date.UTC(aar, md - 1, dag);
  const d = new Date(ms);
  const rigtig = d.getUTCFullYear() === aar && d.getUTCMonth() === md - 1 && d.getUTCDate() === dag;
  return rigtig && d.getUTCDay() === 1 ? ms : null;
}

// En rigtig mandag som ÅÅÅÅ-MM-DD, som kod() godtager den. lager.js gemmer kun sådan en uge, så en gemt plan altid kan
// kodes (sikkerhed S1, 23-10: en tirsdag i kog-uge-v1 fik kod() til at kaste, og #/uge kunne ikke åbnes)
export function erMandag(uge) {
  const m = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/.exec(typeof uge === 'string' ? uge : '');
  return Boolean(m) && mandag(Number(m[1]), Number(m[2]), Number(m[3])) !== null;
}

// uge: mandagen som ÅÅÅÅ-MM-DD; dage: syv dage, hver null (fri aften) eller { ret, n }; mereGroent: true giver v2.
// Kaster ved forkerte data
export function kod(uge, dage, { mereGroent = false } = {}) {
  const m = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/.exec(typeof uge === 'string' ? uge : '');
  if (!m || mandag(Number(m[1]), Number(m[2]), Number(m[3])) === null) throw new RangeError('kod: uge skal være en mandag (ÅÅÅÅ-MM-DD)');
  if (!Array.isArray(dage) || dage.length !== 7) throw new RangeError('kod: der skal være 7 dage');
  if (typeof mereGroent !== 'boolean') throw new RangeError('kod: mereGroent skal være true eller false');
  const felter = dage.map((d) => {
    if (d === null) return '';
    if (!d || !erId(d.ret) || !erPortioner(d.n)) throw new RangeError('kod: en dag er null eller { ret, n } med n fra 1 til 12');
    return d.ret + '_' + d.n;
  });
  const krop = (mereGroent ? 'v2.' : 'v1.') + m[1] + m[2] + m[3] + '.' + felter.join('~') + (mereGroent ? '.g' : '');
  return krop + '.' + kontrolsum(krop);
}

// retter: id'erne på retterne i ugeplanen (fra index.json og med «tumbi.ugeplan»: true); idag: en Date.
// Svar: { ok: true, uge, dage, ukendte, mereGroent, kode } eller { ok: false, fejl: 'nyere' | 'gammel' | 'ugyldig', besked }.
// mereGroent er true for en v2-kode (listen regnes med retterne med mere grønt). Et gyldigt id,
// der ikke står i «retter», giver en tom dag og tæller i «ukendte». «kode» er genskrevet fra det godkendte og er den,
// der gemmes
export function afkod(kode, { retter, idag = new Date() } = {}) {
  if (!Array.isArray(retter)) throw new TypeError('afkod: retter skal være en liste');
  if (!(idag instanceof Date) || Number.isNaN(idag.getTime())) throw new TypeError('afkod: idag skal være en dato');
  const nej = (fejl) => ({ ok: false, fejl, besked: fejl === 'nyere' ? BESKED_NYERE : fejl === 'gammel' ? BESKED_GAMMEL : BESKED_UGYLDIG });
  // 1. Længden og tegnene, før noget deles op
  if (typeof kode !== 'string' || kode.length > MAKS_LAENGDE || !TEGN_RE.test(kode)) return nej('ugyldig');
  // 2. Hele koden i ét udtryk (v1 eller v2); en nyere udgave genkendes kun på begyndelsen
  const m = KODE_RE.exec(kode) || KODE2_RE.exec(kode);
  if (!m) return nej(NYERE_RE.test(kode) ? 'nyere' : 'ugyldig');
  const mereGroent = kode.startsWith('v2.');
  const [, dato, felter, sum] = m;
  if (kontrolsum(kode.slice(0, -5)) !== sum) return nej('ugyldig');
  // 3. En rigtig mandag tæt på i dag, og id'erne
  const ms = mandag(Number(dato.slice(0, 4)), Number(dato.slice(4, 6)), Number(dato.slice(6)));
  const iDag = Date.UTC(idag.getFullYear(), idag.getMonth(), idag.getDate());
  if (ms === null) return nej('ugyldig');
  // Mere end 8 uger tilbage: et rigtigt link til en gammel plan, ikke et afskåret (code review U4, 23-10). Mere end 8 uger
  // frem laver appen kun med et forkert ur, så det er «ugyldig» som før
  if (iDag - ms > MAKS_DAGE_VAEK * DAG_MS) return nej('gammel');
  if (ms - iDag > MAKS_DAGE_VAEK * DAG_MS) return nej('ugyldig');
  let ukendte = 0;
  const dage = [];
  for (const f of felter.split('~')) {
    if (f === '') {
      dage.push(null);
      continue;
    }
    const [id, n] = f.split('_');
    if (!erId(id)) return nej('ugyldig');
    // includes, aldrig opslag i et objekt: «constructor» er ikke en ret
    if (!retter.includes(id)) {
      ukendte++;
      dage.push(null);
      continue;
    }
    dage.push({ ret: id, n: Number(n) });
  }
  const uge = dato.slice(0, 4) + '-' + dato.slice(4, 6) + '-' + dato.slice(6);
  return { ok: true, uge, dage, ukendte, mereGroent, kode: kod(uge, dage, { mereGroent }) };
}

// Linket i feltet «Sæt linket ind» (eller kun koden): det, der står efter «#/hent/» eller «#/voksen/brug/» (review CR-L4,
// 24-11), til første mellemrum («… Hilsen far»), med «%7E» tilbage til «~» (nogle apps koder tilden). Et punktum eller
// komma efter linket fjernes; koden slutter altid med kontrolsummens hex-tegn. Teksten skæres først til MAKS_TEKST tegn:
// rensningen til sidst er kvadratisk i længden (200.000 tegn tog 29,5 s, review S-L4). Svaret skal altid gennem afkod()
// (code review U9, 23-10)
export const MAKS_TEKST = 4000; // feltet har maxlength 2000
const LINK_RE = /#\/(?:hent|voksen\/brug)\//;
export function kodeFraTekst(tekst) {
  const t = String(tekst || '').slice(0, MAKS_TEKST).trim();
  const m = LINK_RE.exec(t);
  return (m ? t.slice(m.index + m[0].length) : t).split(/\s/)[0].replace(/%7e/gi, '~').replace(/[^a-z0-9]+$/, '');
}

// Teksten til ukendte retter: kun tallet, aldrig id'et fra adressen
export const ukendtTekst = (n) => (n === 1 ? tx('1 ret kunne ikke findes') : tx('{n} retter kunne ikke findes', { n }));

// Bud 3 (docs/v16-to-skaerme.md): et afkodet link (afkod(...) med ok) bliver ugeplanen. plan: den gemte plan
// (Lager.hentUge); retter: id'erne, der kan stå i ugeplanen nu (null: alle i linket); mereGroent: familiens flag nu.
// Hver dag bliver { ret, n, af }, hvor «af» beholdes, når samme ret står på samme dag i samme uge, ellers 'bo' (et «af»
// uden for DYR får rensUge til at smide dagen væk). En ret, der ikke står i «retter», bliver en tom dag og tæller i
// «ukendte». Planens n og prBarn bliver; rettet = nu. Svar: { plan, mereGroent, groentSkifter, ukendte, samme, erstatter,
// tom }, hvor «samme» er samme uge, samme ret og n hver dag og samme grønt-flag, og «erstatter» er en anden, ikke-tom plan.
// Begge regnes ud fra den gemte plan, som den står, uden filteret «retter»: en gemt dag med en ret, der ikke kunne hentes,
// forsvinder med linkets plan, så den plan er hverken tom eller den samme (review CR-L1/S-L1, 24-11). iBogen: id'erne på
// retterne, der stadig findes, også dem, der ikke kunne hentes (null: alle). En gemt dag med en anden ret er en tom dag, når
// «samme» regnes: linket kan ikke have den, så enhedens egen indkøbsliste fik ellers en anden ugeplan end enheden
export function ugeFraLink(plan, afkodet, { retter = null, iBogen = null, mereGroent = false, nu = Date.now() } = {}) {
  if (!plan || !Array.isArray(plan.dage) || plan.dage.length !== 7) throw new TypeError('ugeFraLink: plan skal have 7 dage');
  if (!afkodet || afkodet.ok !== true || !erMandag(afkodet.uge) || !Array.isArray(afkodet.dage) || afkodet.dage.length !== 7) {
    throw new TypeError('ugeFraLink: afkodet skal være et godkendt link fra afkod()');
  }
  if (retter !== null && !Array.isArray(retter)) throw new TypeError('ugeFraLink: retter skal være en liste eller null');
  const kendt = (id) => retter === null || retter.includes(id);
  const gemt = plan.dage.map((d) => d || null);
  let ukendte = afkodet.ukendte || 0;
  const dage = afkodet.dage.map((d, i) => {
    if (!d) return null;
    if (!kendt(d.ret)) {
      ukendte++;
      return null;
    }
    const gl = gemt[i];
    return { ret: d.ret, n: d.n, af: plan.uge === afkodet.uge && gl && gl.ret === d.ret ? gl.af : 'bo' };
  });
  const sammeDage = plan.uge === afkodet.uge && dage.every((d, i) => {
    const gl = gemt[i] && (iBogen === null || iBogen.includes(gemt[i].ret)) ? gemt[i] : null;
    return d === null ? gl === null : gl !== null && gl.ret === d.ret && gl.n === d.n;
  });
  const groentSkifter = afkodet.mereGroent !== Boolean(mereGroent);
  return {
    plan: { uge: afkodet.uge, dage, n: plan.n, prBarn: plan.prBarn, rettet: nu },
    mereGroent: afkodet.mereGroent,
    groentSkifter,
    ukendte,
    samme: sammeDage && !groentSkifter,
    erstatter: gemt.some(Boolean) && !sammeDage,
    tom: !dage.some(Boolean),
  };
}
