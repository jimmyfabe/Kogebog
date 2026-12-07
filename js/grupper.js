// grupper.js — forsidens billedknapper, gruppeskærmen og vejen tilbage: adresserne og listerne. Ren logik uden DOM, tale og
// lager (test/test-forside.js). Skærmene står i app.js. Forsiden husker intet valg: alt her regnes ud fra adressen,
// index.json og favoritterne.
//   #/gruppe/<id>         gruppens retter
//   #/gruppe/favoritter   hjertets retter (kun i hukommelsen: favoritterne står i familien, js/lager.js)
//   #/soeg                den voksnes søgning bag lupen
// Desuden forsidens ugebånd (ugeBaandData): ugeplanen og «lavet», som js/lager.js har læst, gjort til båndets dage.
import { GRUPPER } from './katalog.js';
import { dagIUgen, dageMellem, ugeNr } from './tid.js';

export const FAVORITTER = 'favoritter';
export const HASH_FORSIDE = '#/';
export const HASH_SOEG = '#/soeg';
export const hashGruppe = (id) => '#/gruppe/' + id;

const kendt = (id) => Object.hasOwn(GRUPPER, id);

// Adressen som rute, eller null, når den ikke er en af disse. Gruppen tjekkes først, når skærmen vises (gruppeRetter)
export function gruppeRute(hash) {
  const d = String(hash).replace(/^#\/?/, '').split('/').filter(Boolean);
  if (d[0] === 'gruppe' && d[1]) return { side: 'gruppe', id: d[1] };
  if (d[0] === 'soeg') return { side: 'soeg' };
  return null;
}

// Forsidens knapper i index.json's rækkefølge: de grupper, koden kender, og som har retter. ukendte: grupper i index.json,
// koden ikke har navn og billede til (en gammel udgave af koden med en ny liste). De må ikke forsvinde i stilhed
export function forsideGrupper(grupper) {
  return {
    knapper: grupper.filter((g) => kendt(g.id) && g.retter.length > 0).map((g) => g.id),
    ukendte: grupper.filter((g) => !kendt(g.id)).map((g) => g.id),
  };
}

// Den gruppe, retten står i, når koden kender den. Ellers null
export function gruppeAf(ret, grupper) {
  const g = grupper.find((x) => x.retter.includes(ret));
  return g && kendt(g.id) ? g.id : null;
}

// Retterne på gruppeskærmen id som [{ id, gruppe }] (gruppen giver kortets farve, også blandt favoritterne), eller null,
// når gruppen ikke findes eller er tom (den har heller ingen knap på forsiden). Favoritterne står i den rækkefølge, de fik
// hjertet, og kan være tomme: hjertet viser sin egen besked
export function gruppeRetter(id, grupper, favoritter = []) {
  if (id === FAVORITTER) return favoritter.map((ret) => ({ id: ret, gruppe: gruppeAf(ret, grupper) }));
  const g = kendt(id) ? grupper.find((x) => x.id === id) : null;
  return g && g.retter.length ? g.retter.map((ret) => ({ id: ret, gruppe: id })) : null;
}

// Rettens tilbage-pil: dertil, hvor retten blev åbnet (fra = { hash, ret, y }), ellers rettens gruppe, så en gammel adresse
// til en ret stadig fører et sted hen, og ellers forsiden
export function tilbageFraRet(ret, grupper, fra) {
  if (fra && fra.ret === ret) return fra.hash;
  const g = gruppeAf(ret, grupper);
  return g ? hashGruppe(g) : HASH_FORSIDE;
}

// Rullepladsen, der skal gendannes, når skærmen hash vises: kun på den skærm, retten blev åbnet fra. Ellers null
export function rulleplads(fra, hash) {
  return fra && fra.hash === hash && Number.isFinite(fra.y) ? fra.y : null;
}

// Listen skiftevis med én fra hver gruppe: index.json står efter gruppe, så der, hvor rækkefølgen afgør, hvad der bliver
// valgt eller vist først («Fyld op med nye» og børnenes bladren), var de første 20 retter pasta. Fast rækkefølge og ingen
// tilfældighed: grupperne står som i grupper, og inden for en gruppe gælder listens rækkefølge, så samme liste altid giver
// det samme. Svaret er præcis listens elementer: grupper tilføjer ingenting (en ret uden «uge» kommer ikke med gennem sin
// gruppe), og en ret, der ikke står i en gruppe, får sin tur sidst. idAf(x): elementets ret-id
export function blandet(liste, grupper, idAf) {
  const gruppeNr = new Map(grupper.flatMap((g, nr) => g.retter.map((id) => [id, nr])));
  const bunker = Array.from({ length: grupper.length + 1 }, () => []);
  for (const x of liste) bunker[gruppeNr.get(idAf(x)) ?? grupper.length].push(x);
  const ud = [];
  for (let runde = 0; ud.length < liste.length; runde++) {
    for (const bunke of bunker) if (runde < bunke.length) ud.push(bunke[runde]);
  }
  return ud;
}

// Forsidens ugebånd (v18): planen (kog-uge-v1, som Lager.hentUge giver den, med «laast») og datoen (ÅÅÅÅ-MM-DD, i dag) gjort
// til båndets dage, eller null, når der intet bånd er: ingen plan, en plan fra en nyere udgave (laast), ingen ret i ugen,
// eller en uge, der hverken er denne eller den næste (gået, eller længere ude). En plan til næste uge (dens mandag 1-7
// dage efter i dag) er «naeste»: ingen dag er i dag. lavet: kog-familie-v1.lavet ({ id: { gange, sidst } }). En dag før i
// dag er lavet, når dens ret sidst blev lavet netop den dag (Object.hasOwn: et arvet felt tæller ikke). Svar:
// { naeste, uge, nr, idag (0-6 eller -1), dage: [{ i, ret, af, naar: 'foer' | 'idag' | 'senere', lavet }] }
export function ugeBaandData(plan, dato, lavet) {
  if (!plan || plan.laast || !Array.isArray(plan.dage) || plan.dage.length !== 7 || !plan.dage.some(Boolean)) return null;
  const idag = dagIUgen(plan.uge, dato);
  const foran = dageMellem(dato, plan.uge);
  const naeste = idag < 0 && foran >= 1 && foran <= 7;
  if (idag < 0 && !naeste) return null;
  const erLavet = (ret, i) => Boolean(lavet && typeof lavet === 'object' && Object.hasOwn(lavet, ret) && lavet[ret] &&
    dagIUgen(plan.uge, lavet[ret].sidst) === i);
  const dage = plan.dage.map((d, i) => {
    const naar = naeste || i > idag ? 'senere' : i === idag ? 'idag' : 'foer';
    const ret = d ? d.ret : null;
    return { i, ret, af: d ? d.af : null, naar, lavet: Boolean(ret) && naar === 'foer' && erLavet(ret, i) };
  });
  return { naeste, uge: plan.uge, nr: ugeNr(plan.uge), idag, dage };
}
