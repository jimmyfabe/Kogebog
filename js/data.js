// data.js — henter opskrifterne (opskrifter/index.json og opskrifter/<id>.json).
// Engelsk (v20, docs/engelsk-plan-08-12-2026.md): på engelsk lægges opskrifter/en/<id>.json over retten (oversaet i
// js/model.js), og grupperne har kun de oversatte retter (opskrifter/en/index.json). ids har altid ALLE retter: lageret læser
// og skriver ugeplanen, udvalget og favoritterne ud fra dem, så et sprogskift aldrig sletter noget gemt (review H1, 26-12).
// En ret uden en oversættelse, der passer, er den danske (sprog 'da'), og skærmene viser kunDansk (js/sprog.js) ved den. Kan
// opskrifter/en/index.json ikke hentes, gælder det alle retter, og grupperne har dem alle
import { lavModel, oversaet } from './model.js';
import { sprog } from './sprog.js';

export const ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export class HentFejl extends Error {
  constructor(besked, { findesIkke = false } = {}) {
    super(besked);
    this.findesIkke = findesIkke;
  }
}

async function hentJson(sti) {
  let r;
  try {
    r = await fetch(sti);
  } catch (e) {
    throw new HentFejl('ingen forbindelse');
  }
  if (r.status === 404) throw new HentFejl('findes ikke', { findesIkke: true });
  if (!r.ok) throw new HentFejl('serveren svarede ' + r.status);
  try {
    return await r.json();
  } catch (e) {
    throw new HentFejl('filen kan ikke læses');
  }
}

// Løftet om id'erne i opskrifter/en/index.json (et Set), så hentRet kun spørger efter de oversættelser, der findes. Kan filen
// ikke hentes eller læses, er svaret null, og løftet glemmes, så den næste, der spørger, prøver igen
let oversatte = null;
async function laesOversatte() {
  try {
    const { retter } = await hentJson('opskrifter/en/index.json');
    if (Array.isArray(retter)) return new Set(retter);
  } catch (e) {
    /* alle retter vises på dansk */
  }
  oversatte = null;
  return null;
}
const hentOversatte = () => (oversatte = laesOversatte());

// index.json har forsidens afsnit i rækkefølge, hvert med sine retter: { grupper: [{ id, retter }], ids }, hvor ids er
// alle retter i forsidens rækkefølge, også dem, grupperne ikke viser på engelsk. En ret, der står to gange (også i samme
// gruppe), vises kun første gang, og en gruppe, der står to gange, springes over anden gang (validatoren tillader ingen af
// delene)
export async function hentIndex(sp = sprog()) {
  const [j, oversat] = await Promise.all([hentJson('opskrifter/index.json'), sp === 'en' ? hentOversatte() : null]);
  if (!j || !Array.isArray(j.grupper)) throw new HentFejl('listen over retter mangler');
  const ids = [];
  const grupper = [];
  for (const g of j.grupper) {
    if (!g || typeof g.id !== 'string' || !ID_RE.test(g.id) || !Array.isArray(g.retter)) continue;
    if (grupper.some((x) => x.id === g.id)) continue;
    const retter = [];
    for (const id of g.retter) {
      if (typeof id !== 'string' || !ID_RE.test(id) || ids.includes(id)) continue;
      ids.push(id);
      if (!oversat || oversat.has(id)) retter.push(id);
    }
    grupper.push({ id: g.id, retter });
  }
  return { grupper, ids };
}

// Den oversatte ret, eller den danske, når oversættelsen mangler, ikke kan hentes eller ikke passer (fx et andet antal trin,
// mens den ene fil er nyere end den anden): en ret kan altid åbnes (review M2, 26-12)
function medTekster(json, en) {
  try {
    return en ? oversaet(json, en) : json;
  } catch (e) {
    return json;
  }
}

// Oversættelsen (en, eller null), og om den findes. Filen hentes kun, når opskrifter/en/index.json har retten: et svar, der
// ikke er gemt, venter sw.js på, så printet af en dansk ret kunne hænge på wifi uden internet. Er listen ukendt, findes den måske
async function hentOversaettelse(id) {
  const ids = await (oversatte || hentOversatte());
  if (ids && !ids.has(id)) return { en: null, findes: false };
  return { en: ids ? await hentJson('opskrifter/en/' + id + '.json').catch(() => null) : null, findes: true };
}

// proevIgen: retten er dansk, fordi oversættelsen ikke kunne hentes eller ikke passede. app.js prøver igen, når retten åbnes
export async function hentRet(id, sp = sprog()) {
  if (!ID_RE.test(id)) throw new HentFejl('ugyldigt navn', { findesIkke: true });
  const [json, { en, findes }] = await Promise.all([hentJson('opskrifter/' + id + '.json'), sp === 'en' ? hentOversaettelse(id) : { en: null, findes: false }]);
  let m;
  try {
    m = lavModel(medTekster(json, en));
  } catch (e) {
    throw new HentFejl('opskriften kan ikke læses (' + e.message + ')'); // fx en forkert «tumbi.mere_groent» (js/groent.js)
  }
  if (!m.navn || !m.trin.length || m.id !== id) throw new HentFejl('opskriften er ufuldstændig');
  m.proevIgen = findes && m.sprog !== 'en';
  return m;
}
