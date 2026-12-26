// trinkort.js — trinnets ingredienser på skærmen (v21, docs/v21-plan-26-12-2026.md): scenen med ingredienserne på vej ned i
// karret, symbolerne med mængden under, og det store kort, når barnet trykker på et symbol.
// app.js giver sine hjælpere med init() (som til js/ugeplan.js) og læser selv op: her er kun laesOp og stop som kald.
// En linje er svaret fra brugLinje i js/skaler.js: { i, ikon, maengde, navn, tekst, hel, skaleret }
import { el, attr } from './dom.js';
import { VERBER, INGREDIENSER, TRINBILLEDER, grafikVerbum, grafikTrin, grafikIngrediens } from './katalog.js';
import { medBloede } from './tekst.js';
import { holdSammen } from './indkoeb.js';
import { tx } from './sprog.js';

let H = null; // { S, knap, klik, billede, SPAERRE_MS } fra app.js
export function init(hjaelpere) { H = hjaelpere; }

const SCENE_MAKS = 3; // så mange ingredienser er der plads til over karret
const MANGE = 3; // flere symboler end det deler rækken (.mange), så de ikke skubber noten ned under kanten
const LANG = 8; // et mål med flere tegn («1 knivspids») får mindre skrift og må brydes

const maalKlasse = (klasse, maengde) => klasse + (maengde.length > LANG ? ' lang' : '');

// ---------- Scenen ----------

// Billedet i den runde ramme: trinnets eget («billede»), ellers verbets. Et kar uden noget at komme i er en tom skål med en
// pil, så dér vises verbets billede også. To ingredienser med samme billede (kanel og nelliker) lægges der én gang, så der
// er plads til den næste. Kan trinnets billede ikke hentes (en ny opskrift uden net), tager verbets over
export function sceneBillede(t, linjer) {
  const valgt = t.billede ? TRINBILLEDER[t.billede] : null;
  const alle = linjer.length ? linjer.map((l) => l.ikon) : t.ikoner;
  const ikoner = valgt && valgt.kar ? [...new Set(alle)].filter(Boolean).slice(0, SCENE_MAKS) : [];
  const eget = valgt && (!valgt.kar || ikoner.length) ? valgt : null;
  const verbumAlt = VERBER[t.verbum] ? tx(VERBER[t.verbum]) : '';
  const img = H.billede(eget ? grafikTrin(t.billede) : grafikVerbum(t.verbum), eget ? tx(eget.alt) : verbumAlt, 'verbum-billede');
  const ting = ikoner.length
    ? el('div', { class: 'kar-ting', 'data-antal': ikoner.length, 'aria-hidden': 'true' }, ikoner.map((ik) => H.billede(grafikIngrediens(ik), '')))
    : null;
  const ramme = el('figure', { class: 'verbum-ramme anim-' + t.verbum + (ting ? ' kar' : '') }, img, ting);
  let reserve = !eget;
  img.addEventListener('error', () => {
    if (reserve) return;
    reserve = true;
    ramme.classList.remove('kar');
    if (ting) ting.remove();
    attr(img, 'alt', verbumAlt);
    attr(img, 'src', grafikVerbum(t.verbum));
  });
  return ramme;
}

// ---------- Symbolerne ----------

// Navnet uden det efter komma eller parentes: «hvedemel (til bordet)» → «hvedemel»
const kortTingNavn = (navn) => navn.split(/\s*[,(]/)[0];

// Et symbol pr. ingrediens i trinnet: billedet og mængden, og et tryk åbner kortet. Navnet står kun, når to symboler har
// samme billede (kanel og nelliker), for ellers kan den voksne ikke se forskel, og når der ingen mængde er («salt»).
// Skærmlæseren får hele linjen. lang er rettens sprog, når den kun findes på dansk (retLang i js/sprog.js). ikoner er trinnets
// egne: dem, ingen linje viser (kogevandet, det revne løg), står efter symbolerne uden mængde og kan ikke trykkes på
export function symboler(linjer, aabn, lang = null, ikoner = []) {
  const ens = (l) => linjer.filter((x) => x.ikon === l.ikon).length > 1;
  const rest = ikoner.filter((ik) => !linjer.some((l) => l.ikon === ik));
  return el('ul', { class: 'trin-symboler' + (linjer.length + rest.length > MANGE ? ' mange' : ''), role: 'list', 'aria-label': tx('Det skal bruges') },
    linjer.map((l) => {
      const b = el('button', { type: 'button', class: 'symbol', lang, 'aria-label': l.tekst, 'aria-haspopup': 'dialog' },
        l.ikon ? H.billede(grafikIngrediens(l.ikon), '', 'symbol-billede') : null,
        l.maengde ? el('span', { class: maalKlasse('symbol-maengde', l.maengde), tekst: l.maengde }) : null,
        ens(l) || !l.maengde ? el('span', { class: 'symbol-navn', tekst: medBloede(holdSammen(kortTingNavn(l.navn))) }) : null);
      b.addEventListener('click', H.klik(() => aabn(l, b)));
      return el('li', {}, b);
    }),
    rest.map((ik) => el('li', { class: 'symbol-rest' }, H.billede(grafikIngrediens(ik), INGREDIENSER[ik] ? tx(INGREDIENSER[ik]) : ik, 'symbol-billede'))));
}

// ---------- Det store kort ----------

let aabent = null; // { luk, boks, foerste, sidste } for det åbne kort: højst ét ad gangen

// Åbner kortet for linjen l. fra er symbolet, der blev trykket på: kortet vokser ud af det, og fokus går tilbage til det.
// bagved er resten af skærmen (inert, mens kortet er åbent). laesOp(knap) siger linjen, stop() stopper oplæsningen
export function aabnKort(l, fra, { skaerm, bagved, laesOp, stop, lang = null }) {
  if (aabent) aabent.luk({ fokus: false });
  const kryds = H.knap('', { klasse: 'rund kort-luk', ikonNavn: 'kryds', label: tx('Luk'), onclick: () => dette.luk() });
  const laes = H.knap(tx('Læs op'), { ikonNavn: 'hoejttaler', onclick: () => laesOp(laes) });
  const boks = el('div', { class: 'ting-kort', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'ting-kort-titel' },
    kryds,
    l.ikon ? el('div', { class: 'ting-kort-plade' }, H.billede(grafikIngrediens(l.ikon), '')) : null,
    el('div', { class: 'ting-kort-tekst' },
      // Skærmlæseren får linjen hel og uden bløde bindestreger (som retNavn i js/dom.js)
      el('h2', { id: 'ting-kort-titel', lang },
        l.maengde ? el('span', { class: maalKlasse('ting-kort-maengde', l.maengde), 'aria-hidden': 'true', tekst: l.maengde }) : null,
        el('span', { class: 'ting-kort-navn', 'aria-hidden': 'true', tekst: medBloede(holdSammen(l.navn)) }),
        el('span', { class: 'sr-kun', tekst: l.tekst })),
      laes));
  const bag = el('div', { class: 'ting-kort-bag' }, boks);
  // Kun et tryk ved siden af kortet lukker, ikke et tryk på kortet selv
  bag.addEventListener('click', H.klik((e) => { if (e.target === bag) dette.luk(); }));
  const dette = {
    boks, foerste: kryds, sidste: laes,
    luk({ fokus = true } = {}) {
      if (aabent !== dette) return;
      aabent = null;
      bag.remove();
      for (const e of bagved) e.inert = false;
      stop();
      H.S.spaerTil = performance.now() + H.SPAERRE_MS; // et dobbelttryk på krydset må ikke ramme det, der lå under
      if (fokus && fra.isConnected) fra.focus({ preventScroll: true });
    },
  };
  aabent = dette;
  // Trinskift, Tilbage og en gentegning (vis() i app.js) tager kortet med sig og stopper lyden
  H.S.oprydning.push(() => dette.luk({ fokus: false }));
  // Hvor symbolet står i forhold til skærmens midte, hvor kortet ender (@keyframes kort-frem i app.css)
  const r = fra.getBoundingClientRect();
  bag.style.setProperty('--fra-x', Math.round(r.left + r.width / 2 - window.innerWidth / 2) + 'px');
  bag.style.setProperty('--fra-y', Math.round(r.top + r.height / 2 - window.innerHeight / 2) + 'px');
  skaerm.append(bag);
  for (const e of bagved) e.inert = true;
  kryds.focus({ preventScroll: true });
  H.S.spaerTil = performance.now() + H.SPAERRE_MS; // et dobbelttryk på symbolet må ikke lukke kortet igen
  laesOp(laes);
}

// Lukker kortet, hvis det er åbent (når timeren ringer: ellers ligger «Tiden er gået!» og «Ok» bag kortet)
export function luk() { aabent?.luk(); }

// Tasterne, mens kortet er åbent: Escape lukker, Tab bliver i kortet (også uden inert, iOS under 15.5), og pilene skifter
// ikke trin. Svaret er true, når kortet har taget tasten
export function tast(e) {
  if (!aabent) return false;
  if (e.key === 'Escape') {
    e.preventDefault();
    if (!e.repeat) aabent.luk();
  } else if (e.key === 'Tab') {
    const { boks, foerste, sidste } = aabent;
    const nu = document.activeElement;
    const ud = !boks.contains(nu) || nu === (e.shiftKey ? foerste : sidste);
    if (ud) {
      e.preventDefault();
      (e.shiftKey ? sidste : foerste).focus({ preventScroll: true });
    }
  }
  return true;
}
