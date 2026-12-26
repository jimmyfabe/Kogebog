// opdater.js — «Hent ny udgave» (v20.1, 26-12-2026): knappen og statuslinjen ved versionsnummeret, på børnenes forside og i
// voksendelens «Mere», og hvor længe appen venter, før den spørger igen. Service workeren og genindlæsningen står i app.js
// («En ny udgave»). Intet gemmes: hverken i localStorage eller i nogen cache.
import { el } from './dom.js';
import { tx } from './sprog.js';
import { UDGAVE } from './version.js';

const MIN = 60000;
// Efter en fejl prøves igen 2, 5 og 12 minutter efter den første (altså 2, 3 og 7 minutter fra forsøg til forsøg). En CDN-kant
// kan give en gammel fil i op til 10 minutter efter en udgivelse (Pages: max-age=600), så det sidste ligger efter det.
// Derefter, og når alt er i orden, hver 30. minut, så længe appen er fremme
const IGEN_MS = [2 * MIN, 3 * MIN, 7 * MIN];
export const ROLIG_MS = 30 * MIN;
// Én gang så længe efter start: startes appen lige efter en udgivelse, kan kanten have den gamle sw.js (review af v20.1, L3)
export const START_MS = 12 * MIN;
// nr: hvor mange forsøg i træk der skal følges op på (0: ingen)
export const venteTid = (nr) => IGEN_MS[nr - 1] ?? ROLIG_MS;

// Hvad det sidste tryk på knappen er nået til: { slags, faerdig, alle }, eller null. Teksten laves, når den vises (sproget)
const TEKST = {
  leder: () => tx('Leder…'),
  henter: (s) => tx('Henter {faerdig} af {alle}', { faerdig: s.faerdig, alle: s.alle }),
  klar: () => tx('Klar. Starter igen…'),
  timer: () => tx('Klar. Starter igen, når timeren er stoppet'),
  // Ikke «Du har den nyeste»: lige efter en udgivelse kan en CDN-kant stadig have den gamle sw.js
  ingenNyere: () => tx('Fandt ingen nyere (du har {nr})', { nr: UDGAVE.split(' ')[0] }),
  net: () => tx('Intet net'),
  fejl: () => tx('Kunne ikke hente alt. Prøver igen om lidt'),
  plads: () => tx('Der er ikke plads nok på enheden. Slet noget, og prøv igen'),
};
const I_GANG = new Set(['leder', 'henter', 'klar']);
const STILSTAND_MS = 90000; // sker der intet så længe, er forsøget slut (K.stilstand), og knappen kan bruges igen

let status = null;
let linjen = null;    // elementerne på den skærm, der vises nu
let knappen = null;
let stilstandUr = null;
let K = { annoncer: () => {}, fejlTekst: () => '', stilstand: () => {} };

// annoncer(tekst): til skærmlæseren. fejlTekst(): en hentning, ingen trykkede på, der ikke lykkedes («Ny udgave kunne ikke
// hentes kl. …»), eller ''. stilstand(): der er intet sket i STILSTAND_MS, efter at nogen trykkede
export function init(k) {
  K = k;
  status = null;
}

const tekst = () => (status ? TEKST[status.slags](status) : K.fejlTekst());
export function tegn() {
  if (linjen) linjen.textContent = tekst();
  if (knappen) knappen.setAttribute('aria-disabled', String(iGang()));
}

export const iGang = () => Boolean(status) && I_GANG.has(status.slags);
// Står knappen stadig på skærmen? Er den, der trykkede, gået ind i en ret, genindlæses der ikke midt i den
export const paaSkaermen = () => Boolean(knappen && knappen.isConnected);

// slags: en nøgle i TEKST, eller null, når der intet er at sige. Kun linjens tekst skiftes, så skærmen ikke tegnes om under en
// finger. Skærmlæseren får hvert skift, men ikke hvert tal
export function vis(slags, tal = {}) {
  const nyt = slags && status?.slags !== slags;
  status = slags ? { slags, ...tal } : null;
  clearTimeout(stilstandUr);
  stilstandUr = iGang() ? setTimeout(() => K.stilstand(), STILSTAND_MS) : null;
  tegn();
  if (nyt) K.annoncer(tekst());
}

// Service workerens «faerdig af alle» (meld i sw.js). Vises kun efter et tryk: ellers hentes der i stilhed
export function fremgang(faerdig, alle) {
  if (status && (status.slags === 'leder' || status.slags === 'henter')) vis('henter', { faerdig, alle });
}

// Linjen og knappen til den skærm, der tegnes nu. Et gammelt svar («Fandt ingen nyere», «Intet net») følger ikke med
export function nyLinje(tag, klasse) {
  if (status && (status.slags === 'ingenNyere' || status.slags === 'net')) status = null;
  linjen = el(tag, { class: klasse, tekst: tekst() });
  return linjen;
}

export function nyKnap(b) {
  knappen = b;
  tegn();
  return knappen;
}
