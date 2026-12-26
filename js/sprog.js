// sprog.js — appens sprog: dansk (standard) eller engelsk (docs/engelsk-plan-08-12-2026.md). Ren: intet lager og ingen
// DOM. Valget gemmes i kog-enhed-v1 gennem js/lager.js; app.js og js/print.js sætter det her ved start og ved et skift.
// tx(dansk, værdier): den danske tekst er nøglen. På dansk kommer den tilbage som før (så Røst-lyden passer til teksten), på
// engelsk oversættelsen fra js/en.js. Mangler en oversættelse, vises den danske tekst, og test/test-sprog.js fejler på hver
// tx('…') i koden uden en. Oversæt, når skærmen tegnes, aldrig når et modul indlæses: så følger teksten et skift på stedet.
// {navn} i teksten erstattes af værdien med samme navn: tx('{navn}, trin {nr}', { navn, nr })
import { EN } from './en.js';

export const SPROG = Object.freeze(['da', 'en']);
let aktuelt = 'da';
const lyttere = new Set();

export const sprog = () => aktuelt;
export const erEngelsk = () => aktuelt === 'en';
export const erSprog = (s) => SPROG.includes(s);
// lang på <html>: VoiceOver og stavningen følger det
export const htmlLang = (s = aktuelt) => (s === 'en' ? 'en-GB' : 'da');

// Alt andet end 'en' er dansk. Lytterne (fx js/replikker.js' faste replikker) kaldes kun, når sproget skifter
export function saetSprog(s) {
  const nyt = s === 'en' ? 'en' : 'da';
  if (nyt === aktuelt) return aktuelt;
  aktuelt = nyt;
  for (const fn of lyttere) fn(aktuelt);
  return aktuelt;
}

// fn(sprog) kaldes ved hvert skift. Svaret fjerner lytteren igen
export function vedSkift(fn) {
  lyttere.add(fn);
  return () => lyttere.delete(fn);
}

const indsaet = (tekst, v) => (v ? tekst.replace(/\{(\w+)\}/g, (hel, k) => (Object.hasOwn(v, k) ? String(v[k]) : hel)) : tekst);

// En dansk tekst, der står i en konstant og oversættes, hvor den vises: KONST = dansk('…') og tx(KONST). Gør intet; den
// markerer teksten for test/test-sprog.js (som gettexts N_)
export const dansk = (tekst) => tekst;

// Er der en oversættelse af den danske tekst (til test/test-sprog.js og tx)
export const harOversaettelse = (dansk) => typeof dansk === 'string' && Object.hasOwn(EN, dansk);

export function tx(dansk, vaerdier = null, s = aktuelt) {
  const tekst = s === 'en' && harOversaettelse(dansk) ? EN[dansk] : dansk;
  return indsaet(String(tekst), vaerdier);
}

// Mærket ved en ret, der vises på dansk i den engelske app (modellen m fra js/model.js): «Only in Danish». Ellers ''
export const kunDansk = (m) => (aktuelt === 'en' && m.sprog !== 'en' ? tx('Kun på dansk') : '');
// lang på elementer med en sådan rets egen tekst (navnet, en ingrediens, et trin), så skærmlæseren udtaler den på dansk
// (WCAG 3.1.2). Ellers null: el() i js/dom.js sætter så intet
export const retLang = (m) => (kunDansk(m) ? htmlLang('da') : null);
