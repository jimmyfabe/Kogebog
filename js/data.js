// data.js — henter opskrifterne (opskrifter/index.json og opskrifter/<id>.json).
// Engelsk (v20, docs/engelsk-plan-08-12-2026.md): på engelsk lægges opskrifter/en/<id>.json over retten (oversaet i
// js/model.js), og grupperne har kun de oversatte retter (opskrifter/en/index.json). ids har altid ALLE retter: lageret læser
// og skriver ugeplanen, udvalget og favoritterne ud fra dem, så et sprogskift aldrig sletter noget gemt (review H1, 26-12).
// En ret uden en oversættelse, der passer, er den danske (sprog 'da'), og skærmene viser kunDansk (js/sprog.js) ved den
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

let oversatte = null; // id'erne i opskrifter/en/index.json, når hentIndex har læst den: hentRet spørger kun efter dem

// index.json har forsidens afsnit i rækkefølge, hvert med sine retter: { grupper: [{ id, retter }], ids }, hvor ids er
// alle retter i forsidens rækkefølge, også dem, grupperne ikke viser på engelsk. En ret, der står to gange (også i samme
// gruppe), vises kun første gang, og en gruppe, der står to gange, springes over anden gang (validatoren tillader ingen af
// delene)
export async function hentIndex(sp = sprog()) {
  const [j, en] = await Promise.all([hentJson('opskrifter/index.json'), sp === 'en' ? hentJson('opskrifter/en/index.json') : null]);
  if (!j || !Array.isArray(j.grupper)) throw new HentFejl('listen over retter mangler');
  if (en && !Array.isArray(en.retter)) throw new HentFejl('listen over de oversatte retter mangler');
  const oversat = en ? new Set(en.retter) : null;
  if (oversat) oversatte = oversat;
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

export async function hentRet(id, sp = sprog()) {
  if (!ID_RE.test(id)) throw new HentFejl('ugyldigt navn', { findesIkke: true });
  const medEn = sp === 'en' && (!oversatte || oversatte.has(id));
  const [json, en] = await Promise.all([hentJson('opskrifter/' + id + '.json'), medEn ? hentJson('opskrifter/en/' + id + '.json').catch(() => null) : null]);
  let m;
  try {
    m = lavModel(medTekster(json, en));
  } catch (e) {
    throw new HentFejl('opskriften kan ikke læses (' + e.message + ')'); // fx en forkert «tumbi.mere_groent» (js/groent.js)
  }
  if (!m.navn || !m.trin.length || m.id !== id) throw new HentFejl('opskriften er ufuldstændig');
  return m;
}
