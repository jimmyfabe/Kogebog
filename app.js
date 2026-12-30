// app.js — Tumbi Køkken: forside → gruppe → ret → ét trin pr. skærm → færdig.
// Ruterne står i adressen (#/gruppe/<id>, #/ret/<id>/trin/<nr>), så tilbage-knappen og en genindlæsning virker. Retten med
// mere grønt (js/groent.js) har «/groen» efter id'et (#/ret/<id>/groen/trin/<nr>), og grundretten, låst af et link fra
// telefonen, har «/grund» (#/ret/<id>/grund/trin/<nr>, js/vis.js). Linkets portioner står efter udgaven
// (#/ret/<id>/grund/n6/trin/<nr>, retDele i js/vis.js).
// Al tekst fra opskrifterne sættes som tekst (textContent), aldrig som HTML.
import { el, attr, ikon, svgEl, ledLinje, retNavn, udeltInterval, sideSprog } from './js/dom.js';
import { hentIndex, hentRet } from './js/data.js';
import * as Tale from './js/tale.js';
import * as R from './js/replikker.js';
import * as Timer from './js/timer.js';
import * as Lager from './js/lager.js';
import * as Ugeplan from './js/ugeplan.js';
import * as VoksenDel from './js/voksen-del.js';
import * as Trinkort from './js/trinkort.js';
import { portionerFraHusstand, faktorFor, skaleretIngrediens, brugLinje, voksenNoter, portionerTekst } from './js/skaler.js';
import { holdKnap } from './js/hold.js';
import { trekant, voksenNaeste } from './js/voksen.js';
import { voksenFarer, erLynhurtig, harTid, LYN_MIN, fortsaetMs } from './js/model.js';
import { valgt, GROENT_TEKST } from './js/groent.js';
import { GRUPPER, DYR, voksenSlags, visNavn, grafikIngrediens, grafikDyr, grafikRet, grafikGruppe, GRAFIK_FAERDIG } from './js/katalog.js';
import { formaterTid, varighed, varighedTale, idag, dagNavn } from './js/tid.js';
import { minutterTekst, utenBloede, medBloede, kortNavn } from './js/tekst.js';
import { holdSammen } from './js/indkoeb.js';
import { UDGAVE } from './js/version.js';
import * as Opdater from './js/opdater.js';
import { soeg, soegeord } from './js/soeg.js';
import { FAVORITTER, HASH_SOEG, hashGruppe, gruppeRute, forsideGrupper, gruppeRetter, gruppeAf, tilbageFraRet, rulleplads, ugeBaandData } from './js/grupper.js';
import { visRute, laesVisLink, portionerTil, udgaveDel, nDel, retDele, linkUdgave, printDel } from './js/vis.js';
import { sprog, tx, saetSprog, htmlLang, kunDansk, retLang } from './js/sprog.js';

// ?hurtig=1 (kun til test): alle timere varer 2 sekunder
const HURTIG = new URLSearchParams(location.search).get('hurtig') === '1';
const SPAERRE_MS = 350; // et dobbelttryk må ikke springe et trin over
const RING_OMKREDS = 2 * Math.PI * 54;

const rod = document.getElementById('app');
const meddelelse = document.getElementById('meddelelse');

const S = {
  ids: null,          // alle retter i rækkefølgen fra index.json, også dem uden en oversættelse: lageret skal kende dem alle
  grupper: [],        // forsidens grupper fra index.json: [{ id, retter }], på engelsk kun med de oversatte retter
  indexFejl: null,
  retter: new Map(),  // id → model eller HentFejl
  valgtKort: null,    // gruppeskærmen og søgningen: første tryk siger navnet, andet åbner
  fra: null,          // hvor retten blev åbnet: { hash, ret, y }. Rettens tilbage-pil og rullepladsen bagefter (js/grupper.js)
  soegTekst: '',      // lupens søgetekst, kun i hukommelsen, til forsiden vises igen
  spaerTil: 0,
  vistHash: null,
  oprydning: [],
  listeBesked: null,  // indkøbslisten: en besked efter hentningen (fx at en ret ikke kunne findes)
  lavetNu: null,      // retten, hvis sidste trin lige er gjort: færdig-skærmen gemmer, at den er lavet
  forsideDato: null,  // datoen (ÅÅÅÅ-MM-DD), forsidens ugebånd blev tegnet med: en ny dag tegner forsiden igen (nyDag)
};

// ---------- Hjælpere ----------

const klik = (fn) => (e) => {
  if (performance.now() < S.spaerTil) return;
  fn(e);
};

function knap(tekst, { klasse = '', ikonNavn, ikonEfter = false, label, onclick } = {}) {
  const ik = ikonNavn ? ikon(ikonNavn) : null;
  return el('button', { type: 'button', class: 'knap ' + klasse, 'aria-label': label, onclick: onclick && klik(onclick) },
    ikonEfter ? null : ik, tekst ? el('span', { tekst }) : null, ikonEfter ? ik : null);
}

function billede(src, alt, klasse) {
  return el('img', { src, alt, class: klasse, draggable: 'false', decoding: 'async' });
}

// ⚡ på tallerkenens hjørne, når retten tager højst LYN_MIN minutter i alt (erLynhurtig i js/model.js). Et billede, ikke
// et ord, for børnene kan næsten ikke læse. Mærket ligger oven på billedet, så kortets mål ikke ændrer sig.
// Skærmlæseren får teksten for sig (lynTekst), og den står efter navnet, så navnet kommer først
const lynTekstNu = () => tx('Hurtig: højst {n} minutter', { n: LYN_MIN });
function lynMaerke(m) {
  return erLynhurtig(m) ? el('span', { class: 'lyn', 'aria-hidden': 'true' }, ikon('lyn', 'lyn-ikon')) : null;
}
function lynTekst(m) {
  return erLynhurtig(m) ? el('span', { class: 'sr-kun', tekst: '. ' + lynTekstNu() + '.' }) : null;
}

// Minuttallet (fx «25 min») i tallerkenens nederste venstre hjørne, over for ⚡, kun på forsidens kort: til den voksne,
// der skal se, hvor lang tid retten tager i alt (Jimmy 31-10). Tallet er aria-hidden, og skærmlæseren får tiden som ord
// efter navnet (tidTekst: «. 25 minutter.»). Står ⚡-teksten bagefter, giver den punktummet, så navnet ikke får «..»
function tidMaerke(m) {
  return harTid(m) ? el('span', { class: 'kort-tid', 'aria-hidden': 'true', tekst: minutterTekst(m.minutter) }) : null;
}
function tidTekst(m) {
  return harTid(m) ? el('span', { class: 'sr-kun', tekst: '. ' + varighedTale(m.minutter * 60) + (erLynhurtig(m) ? '' : '.') }) : null;
}

function annoncer(tekst) {
  meddelelse.textContent = '';
  setTimeout(() => { meddelelse.textContent = utenBloede(tekst); }, 30);
}

// udg: «groen» (retten med mere grønt), «grund» (grundretten, låst af et link) eller null (udgaveDel i js/vis.js). n:
// linkets portioner eller null (nDel). Begge står i adressen, så Start, trinene og Tilbage bliver i den udgave og med de
// portioner, retten blev åbnet med (adresseUdgave og adresseN)
const hashFor = {
  forside: () => '#/',
  gruppe: hashGruppe,
  ret: (id, udg, n) => '#/ret/' + id + udgaveDel(udg) + nDel(n),
  trin: (id, nr, udg, n) => hashFor.ret(id, udg, n) + '/trin/' + nr,
  faerdig: (id, udg, n) => hashFor.ret(id, udg, n) + '/faerdig',
};

function rute() {
  const v = visRute(location.hash);
  if (v) return v;
  const u = Ugeplan.rute(location.hash);
  if (u) return u;
  const g = gruppeRute(location.hash);
  if (g) return g;
  const d = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  if (d[0] === 'ret' && d[1]) {
    // «/groen» efter id'et: retten med mere grønt, uanset kontakten på denne enhed (fx fra «Ugens retter» på telefonen).
    // «/grund»: grundretten, låst af et link (js/vis.js), uanset kontakten. En timer på retten står stadig først (udgave()).
    // «/n6»: linkets 6 portioner (retDele). Et forkert antal («n13», «n06») giver den faste tekst til et link (vis())
    const r = retDele(d.slice(2));
    if (!r) return { side: 'ugyldig', id: d[1] };
    const groen = r.udg === 'groen';
    const grund = r.udg === 'grund';
    if (r.side === 'trin') return { side: 'trin', id: d[1], nr: Number.parseInt(r.nr, 10), groen, grund, n: r.n };
    if (r.side === 'faerdig') return { side: 'faerdig', id: d[1], groen, grund, n: r.n };
    return { side: 'ret', id: d[1], groen, grund, n: r.n };
  }
  return { side: 'forside' };
}

// Skift skærm med det samme (inde i trykket), så oplæsningen bagefter stadig tæller som en del af trykket.
// En ny skærm stopper oplæsningen og det, der skulle siges bagefter (hashchange gør det ikke: vis() har sat vistHash)
function naviger(hash, efter) {
  if (location.hash !== hash) { Tale.stop(); location.hash = hash; }
  vis();
  if (efter) efter();
}

// ---------- Fælles dele ----------

function timerPille() {
  const tal = el('span', { class: 'pille-tal' });
  // «Tiden er gået» afløser tallet, når tiden er gået. På smalle skærme får fremskridtet sin egen række under pillen (app.css)
  const slut = el('span', { class: 'pille-slut', tekst: tx('Tiden er gået') });
  const b = el('button', { type: 'button', class: 'knap pille', hidden: true }, ikon('ur'), tal, slut);
  // Til timerens trin i timerens udgave. En timer i grundretten får «/grund», når kontakten ellers ville vælge udgaven med
  // mere grønt, også fra forsiden: ellers viste trinene den anden udgave (et andet trin), når timeren var stoppet (code
  // review runde 2, MELLEM). Linkets portioner følger med, når adressen er timerens ret
  b.addEventListener('click', klik(() => {
    const t = Timer.aktuel();
    if (!t) return;
    const m = S.retter.get(t.ret);
    const hentet = m && !(m instanceof Error);
    const grund = hentet && t.groen !== true && Boolean(m.groen) && Lager.mereGroentPaa(kendte(m));
    const udg = t.groen === true ? 'groen' : grund ? 'grund' : hentet ? adresseUdgave(m) : null;
    naviger(hashFor.trin(t.ret, t.nr, udg, hentet ? adresseN(m) : null));
  }));
  function tegn() {
    const t = Timer.aktuel();
    const r = rute();
    const m = S.retter.get(t ? t.ret : '');
    // Uden «/groen» i adressen følger retten timeren (udgave()). Med «/groen» og en timer i grundretten er det et andet trin
    const andenUdgave = t && r.groen && t.groen !== true && Boolean(m && !(m instanceof Error) && m.groen);
    const her = t && r.side === 'trin' && r.id === t.ret && r.nr === t.nr && !andenUdgave;
    b.hidden = !t || her;
    if (!t || her) return;
    const s = Timer.status();
    const navn = R.timerHvor(m && m.navn ? m : null, t.nr, false, sprog());
    b.classList.toggle('faerdig', s.faerdig);
    tal.textContent = formaterTid(s.restSek);
    attr(b, 'aria-label', (s.faerdig ? tx('Timeren er færdig') : tx('Timer: {tid} tilbage', { tid: formaterTid(s.restSek) })) + tx('. Gå til {navn}.', { navn }));
  }
  S.oprydning.push(Timer.lyt(tegn));
  tegn();
  return b;
}

// Huset fører til forsiden. Med tilbage (en adresse, kun retten) står en pil i stedet: to knapper til venstre gav
// advarslen «Sammen med en voksen» for lidt plads på iPhone
// tilbage: adressen bag pilen (uden: huset til forsiden). tekst: pilen får et ord ved siden af og label som navn
// (ugeplanens «Voksne» tilbage til voksendelens menu)
function topbar(midte, tilbage = null, { tekst = '', label = tx('Tilbage') } = {}) {
  const tilbageTryk = () => { Tale.stop(); naviger(tilbage); };
  return el('header', { class: 'topbar' },
    tilbage && tekst ? knap(tekst, { klasse: 'lille topbar-tilbage', ikonNavn: 'tilbage', label, onclick: tilbageTryk })
      : tilbage ? knap('', { klasse: 'rund', ikonNavn: 'tilbage', label: tx('Tilbage'), onclick: tilbageTryk })
        : knap('', { klasse: 'rund', ikonNavn: 'hjem', label: tx('Til forsiden'), onclick: () => { Tale.stop(); naviger(hashFor.forside()); } }),
    el('div', { class: 'topbar-midte' }, midte || null),
    timerPille());
}

function statusSkaerm({ titel, tekst, handling, laeser = false }) {
  // Kan dyret ikke hentes (første besøg uden net), viste WebKit en grå ramme med «?». «mangler» skjuler det, men pladsen
  // står, så knapperne under det ikke rykker (app.css, review U5)
  const dyr = billede(grafikDyr(laeser ? 'pip' : 'bo'), '', 'status-dyr');
  dyr.addEventListener('error', () => dyr.classList.add('mangler'));
  return el('main', { class: 'skaerm status-skaerm' },
    el('div', { class: 'status-boks' + (laeser ? ' henter' : '') },
      dyr,
      el('h1', { tabindex: '-1', tekst: titel }),
      tekst ? el('p', { tekst }) : null,
      handling || null));
}

function henterSkaerm() {
  return statusSkaerm({ titel: tx('Henter opskrifterne …'), laeser: true });
}

function fejlSkaermRet(id, fejl) {
  const findesIkke = fejl && fejl.findesIkke;
  return statusSkaerm({
    titel: findesIkke ? tx('Den opskrift findes ikke') : tx('Opskriften kunne ikke hentes'),
    tekst: findesIkke
      ? tx('Måske er den blevet omdøbt. Vælg en ret på forsiden.')
      : tx('Tjek internetforbindelsen, og prøv igen. Virker det stadig ikke, så vælg en anden ret.'),
    handling: el('div', { class: 'status-knapper' },
      findesIkke ? null : knap(tx('Prøv igen'), { klasse: 'primaer', ikonNavn: 'igen', onclick: () => { S.retter.delete(id); indlaes(); } }),
      knap(tx('Til forsiden'), { ikonNavn: 'hjem', onclick: () => naviger(hashFor.forside()) })),
  });
}

// ---------- Kortene (gruppeskærmen og søgningen) ----------

// Gruppens billede står i kortets hjørne: den grønne og den røde cirkel kan ikke skelnes ved farveblindhed (UI-review 5).
// Pynt for skærmlæseren: kortets navn er rettens navn. data-gruppe står på kortet, så en blandet liste (favoritter og
// søgning) får rigtig farve. En ret, der ikke kunne hentes, får intet kort, men kommer på listen fejlede
function kortTil(id, gruppe, fejlede) {
  const m = S.retter.get(id);
  if (!m) return el('li', { class: 'kort-plads' }, el('div', { class: 'kort tomt', 'aria-hidden': 'true' }));
  if (m instanceof Error) { fejlede.push(id); return null; }
  // Tiden er den udgave, retten viser, når den åbnes: med kontakten stod hyrdetærten til 50 min her og 1 t på retten (UI-review 02-11)
  const u = udgave(m);
  const kendtGruppe = typeof gruppe === 'string' && Object.hasOwn(GRUPPER, gruppe);
  const b = el('button', { type: 'button', class: 'kort' + (S.valgtKort === id ? ' valgt' : ''), 'data-ret': id },
    kendtGruppe ? el('span', { class: 'kort-gruppe', 'aria-hidden': 'true' }, billede(grafikGruppe(gruppe), '')) : null,
    el('span', { class: 'kort-billede' }, billede(grafikRet(id), ''), tidMaerke(u), lynMaerke(u)),
    // Intet kort ord alene på en linje (review V3, kortNavn i js/tekst.js), og skærmlæseren får navnet uden delingen (K9)
    retNavn(m.navn, 'kort-navn', retLang(m)),
    kunDansk(m) ? el('span', { class: 'voksen-dag-under', tekst: kunDansk(m) }) : null,
    el('span', { class: 'kort-aabn', 'aria-hidden': 'true' }, ikon('naeste'), el('span', { tekst: tx('Tryk igen') })),
    tidTekst(u),
    lynTekst(u));
  b.addEventListener('click', klik(() => kortTryk(id, b)));
  return el('li', { class: 'kort-plads', 'data-gruppe': kendtGruppe ? gruppe : null }, b);
}

// Retten åbnes herfra: dens pil fører tilbage hertil, og skærmen står, hvor den stod (tilbageFraRet og gendanPlads).
// y: pladsen bagefter, hvis den ikke er den samme som nu (Katalog giver 0, når listen er filtreret)
function huskFra(ret, y = window.scrollY) {
  S.fra = { hash: location.hash, ret, y };
}

// Andet tryk på en ret: den åbnes, og dens pil fører tilbage hertil. Navnet, og har retten voksen-trin, bagefter én gang,
// at den laves sammen med en voksen (null: kun navnet)
function aabnRet(id) {
  const m = udgave(S.retter.get(id));
  huskFra(id);
  naviger(hashFor.ret(id), () => Tale.sig(R.retAaben(m), { derefter: R.voksenStart(m) }));
}

// Første tryk på en ret: navnet og «Tryk igen for at starte». Spærren, så et dobbelttryk ikke også åbner den
function sigValgt(id) {
  S.spaerTil = performance.now() + SPAERRE_MS;
  Tale.sig(R.retValgt(udgave(S.retter.get(id))));
}

function kortTryk(id, b) {
  if (S.valgtKort === id) {
    S.valgtKort = null;
    aabnRet(id);
    return;
  }
  S.valgtKort = id;
  for (const k of rod.querySelectorAll('.kort.valgt')) k.classList.remove('valgt');
  b.classList.add('valgt');
  sigValgt(id);
}

// «Én opskrift kunne ikke læses (…)»: til den voksne, så en ret ikke forsvinder i stilhed. Ingen fejl: null
function hentFejlLinje(fejlede) {
  return fejlede.length ? el('p', { class: 'fejl-linje', role: 'status', tekst: fejlede.length === 1
    ? tx('Én opskrift kunne ikke læses ({ids}). Prøv at genindlæse siden.', { ids: fejlede.join(', ') })
    : tx('{antal} opskrifter kunne ikke læses ({ids}). Prøv at genindlæse siden.', { antal: fejlede.length, ids: fejlede.join(', ') }) }) : null;
}

const tilForsiden = () => knap(tx('Til forsiden'), { ikonNavn: 'hjem', onclick: () => naviger(hashFor.forside()) });

function listeFejlSkaerm() {
  return statusSkaerm({
    titel: tx('Opskrifterne kunne ikke hentes'),
    tekst: tx('Tjek internetforbindelsen, og prøv igen.'),
    handling: el('div', { class: 'status-knapper' },
      knap(tx('Prøv igen'), { klasse: 'primaer', ikonNavn: 'igen', onclick: () => indlaes() }), tilForsiden()),
  });
}

// ---------- #/vis: et link fra telefonen (js/vis.js) ----------

// Et link, der ikke passer præcis. Fast tekst og intet oplæst: intet fra adressen kommer på skærmen
function visFejlSkaerm() {
  return statusSkaerm({
    titel: tx('Linket kan ikke\u00a0åbnes'),
    tekst: tx('Måske er linket skåret over i beskeden, eller iPad\'en har en ældre udgave af Tumbi Køkken. Send linket igen fra telefonen, eller vælg retten på forsiden.'),
    handling: el('div', { class: 'status-knapper' }, tilForsiden()),
  });
}

// Et gyldigt link skifter adressen til retten med history.replaceState, så Tilbage i browseren ikke åbner linket igen.
// Udgaven og portionerne står i den nye adresse («/grund/n6»), som er den eneste kilde: intet ligger i hukommelsen, og
// intet gemmes i localStorage (låsen til voksendelen er lukket: laasFor i js/voksen-del.js kender ikke #/vis). Pilen fra
// retten fører til børnenes forside (tilbageFraRet i js/grupper.js, som «I dag»-kortet). Svar: skærmen, eller null, når
// retten skal vises
function visLinkSkaerm(rest) {
  if (S.indexFejl) return listeFejlSkaerm();
  if (!S.ids) return henterSkaerm();
  const r = laesVisLink(rest, S.ids, S.retter);
  if (r.fejl === 'henter') return henterSkaerm();
  if (r.fejl === 'hentning') return fejlSkaermRet(r.id, S.retter.get(r.id));
  if (!r.ok) return visFejlSkaerm();
  S.fra = { hash: hashFor.forside(), ret: r.id, y: 0 };
  // «/groen» eller «/grund» og «/n6», så en genindlæsning midt i trinene og printets «Tilbage» viser samme ret
  history.replaceState(null, '', hashFor.ret(r.id, linkUdgave(r.groen, S.retter.get(r.id)), r.n));
  // Retten er en ny skærm, også når den allerede stod på samme adresse (et nyt link til den ret, der vises): rul op, og
  // flyt fokus til overskriften (visSkaerm)
  S.vistHash = null;
  return null;
}

// ---------- Forsiden ----------

// Favoritterne, børnene ser: dem, der står i en gruppe (på engelsk kun de oversatte, som resten af listerne)
const visteFavoritter = (familie) => familie.favoritter.filter((id) => S.grupper.some((g) => g.retter.includes(id)));

// En billedknap: et tryk åbner gruppen og siger navnet. Skærmen skifter først, så en stemme, der ikke kommer, ikke kan
// holde navigationen tilbage. Tallerkenen er hvid på gruppens farve; billedet er pynt, for knappens navn står på den
function gruppeKnap(id) {
  const navn = tx(GRUPPER[id]);
  const b = knap('', { klasse: 'gruppe-knap', label: navn, onclick: () => naviger(hashFor.gruppe(id), () => Tale.sig(R.gruppe(id))) });
  b.setAttribute('data-gruppe', id);
  b.append(el('span', { class: 'gruppe-knap-plade' }, billede(grafikGruppe(id), '')), el('span', { class: 'gruppe-knap-navn', tekst: navn }));
  return b;
}

// Hjertet ud over billedknapperne: kun når der findes en favorit
function favoritKnap() {
  const b = knap('', { klasse: 'rund forside-favoritter', label: tx('Favoritter'), onclick: () => naviger(hashFor.gruppe(FAVORITTER), () => Tale.sig(R.FAVORITTER)) });
  b.append(VoksenDel.hjerteIkon());
  return b;
}

// Ugebåndet (v18, designforslag 1 fra 06-12-2026; afløser «I dag»-kortet fra v10): ugens dage under dugen. Ugeplanen
// (kog-uge-v1) og ✓ (kog-familie-v1.lavet) læses kun, og ugeBaandData i js/grupper.js afgør, om der er et bånd. I dag er
// fremhævet og valgt på forhånd, så ét tryk åbner dagens ret som kortet før. En anden dag: første tryk siger retten
// («Tryk igen for at starte»), andet åbner den, som kortene i grupperne. Valget ligger kun her og ikke i S.valgtKort, for
// samme ret kan stå på to dage. En fri dag og en ret, der ikke kunne hentes, har intet tryk, men skærmlæseren får dagen.
// Knapperne er ikke .kort: e2e tæller forsidens kort (0) og rulningens kort. Pilen fra retten fører tilbage til forsiden
function ugeBaand(data) {
  let valgt = null;
  const tryk = (b, id) => {
    if (valgt === b) { aabnRet(id); return; }
    if (valgt) valgt.classList.remove('valgt');
    valgt = b;
    b.classList.add('valgt');
    sigValgt(id);
  };
  const dage = data.dage.map((d) => {
    const m = d.ret ? S.retter.get(d.ret) : null;
    const iDag = d.naar === 'idag';
    const dagKort = iDag ? tx('I dag') : dagNavn(d.i).slice(0, 3);
    if (!m || m instanceof Error) {
      return el('li', { class: 'uge-dag ' + d.naar + ' fri' },
        el('span', { class: 'uge-dagnavn', 'aria-hidden': 'true', tekst: dagKort }),
        el('span', { class: 'uge-plade tom', 'aria-hidden': 'true' }),
        el('span', { class: 'sr-kun', tekst: dagNavn(d.i) + ': ' + (d.ret ? tx('retten kunne ikke hentes.') : tx('ingen ret.')) }));
    }
    // aria-label kan kun have ét sprog: rettens navn vejer tungest. Dagen og mærket, man ser, er stadig på appens sprog
    const lang = retLang(m);
    const dagLang = lang && htmlLang();
    const b = el('button', {
      type: 'button', class: 'knap uge-ret' + (iDag ? ' valgt' : ''), lang, 'data-ret': m.id, 'data-gruppe': gruppeAf(m.id, S.grupper),
      'aria-label': (iDag ? tx('I dag laver vi {navn}', { navn: m.navn }) : dagNavn(d.i) + ': ' + m.navn + '.' + (d.lavet ? ' ' + tx('Lavet.') : ''))
        + (kunDansk(m) ? ' (' + kunDansk(m) + ')' : ''),
    },
      iDag ? null : el('span', { class: 'uge-dagnavn', lang: dagLang, tekst: dagKort }),
      el('span', { class: 'uge-plade' }, billede(grafikRet(m.id), ''),
        d.lavet ? el('span', { class: 'uge-lavet', 'aria-hidden': 'true' }, ikon('tjek')) : null),
      iDag ? el('span', { class: 'uge-tekst' }, el('span', { class: 'uge-naar', lang: dagLang, tekst: [tx('I dag'), kunDansk(m)].filter(Boolean).join(' · ') }), el('span', { class: 'uge-navn', tekst: kortNavn(m.navn) })) : null,
      iDag && Object.hasOwn(DYR, d.af) ? billede(grafikDyr(d.af), '', 'uge-dyr') : null);
    if (iDag) valgt = b;
    b.addEventListener('click', klik(() => tryk(b, m.id)));
    return el('li', { class: 'uge-dag ' + d.naar + (d.lavet ? ' lavet' : '') }, b);
  });
  return el('section', { class: 'forside-uge ' + (data.naeste ? 'naeste' : 'denne') + (valgt ? ' med-idag' : ''), 'aria-labelledby': 'uge-titel' },
    el('h2', { class: 'uge-titel', id: 'uge-titel', tekst: data.naeste ? tx('Næste uge · uge {nr}', { nr: data.nr }) : tx('Denne uge · uge {nr}', { nr: data.nr }) }),
    el('ol', { class: 'uge-dage', role: 'list' }, dage));
}

function forside() {
  S.fra = null;
  S.soegTekst = '';
  S.forsideDato = idag();
  planlaegNyDag();
  let indhold;
  if (S.indexFejl) {
    indhold = el('div', { class: 'status-boks' },
      billede(grafikDyr('bo'), '', 'status-dyr'),
      el('h2', { tekst: tx('Opskrifterne kunne ikke hentes') }),
      el('p', { tekst: tx('Tjek internetforbindelsen, og prøv igen.') }),
      knap(tx('Prøv igen'), { klasse: 'primaer', ikonNavn: 'igen', onclick: () => indlaes() }));
  } else if (!S.ids) {
    indhold = el('div', { class: 'status-boks henter' }, billede(grafikDyr('pip'), '', 'status-dyr'), el('p', { tekst: tx('Henter opskrifterne …') }));
  } else if (!S.ids.length) {
    // Til forælderen, ikke til udvikleren: hvordan man lægger en opskrift ind, står i CLAUDE.md
    indhold = el('div', { class: 'status-boks' },
      billede(grafikDyr('bo'), '', 'status-dyr'),
      el('h2', { tekst: tx('Der er ingen opskrifter endnu') }),
      el('p', { tekst: tx('Kogebogen er tom lige nu. Hent listen igen om lidt.') }),
      // S.ids = null, så skærmen viser «Henter opskrifterne …», mens listen hentes (en tom liste er ikke null)
      knap(tx('Hent opskrifterne igen'), { klasse: 'primaer', ikonNavn: 'igen', onclick: () => { S.ids = null; indlaes(); } }));
  } else {
    const { knapper, ukendte } = forsideGrupper(S.grupper);
    // Listen er nyere end koden. En app på hjemmeskærmen har ingen genindlæs-knap, så appen henter selv den nye udgave
    // (tjekNyUdgave), og forsiden genindlæses, når den har taget over (genindlaesTilNyUdgave). Uden service worker sker
    // der intet af sig selv, så dér beder teksten om at genindlæse (code review L4)
    if (ukendte.length) tjekNyUdgave();
    indhold = el('div', { class: 'forside-indhold' },
      el('nav', { 'aria-label': tx('Vælg slags mad') }, el('ul', { class: 'gruppe-knapper', role: 'list' }, knapper.map((id) => el('li', {}, gruppeKnap(id))))),
      hentFejlLinje(S.ids.filter((id) => S.retter.get(id) instanceof Error)),
      ukendte.length ? el('p', { class: 'fejl-linje', role: 'status', tekst: tx('Listen har grupper, denne udgave ikke kender ({grupper}).', { grupper: ukendte.join(', ') }) + ' ' +
        (MED_SW ? tx('Den nye udgave hentes og vises af sig selv om lidt.') : tx('Genindlæs siden.')) }) : null);
  }
  const harRetter = Boolean(S.ids && S.ids.length);
  const top = el('header', { class: 'forside-top' },
    billede(grafikDyr('rosa'), '', 'forside-dyr'),
    el('div', { class: 'forside-titel' },
      el('h1', { tabindex: '-1', tekst: tx('Tumbi Køkken') }),
      // Hårdt mellemrum: «dag?» stod alene på sidste linje på 390 px
      el('p', { tekst: tx('Hvad skal vi lave i\u00a0dag?') })),
    // Lupen er den voksnes: børnene kan næsten ikke læse, så den er mindre end deres knapper og står i dugens hjørne
    harRetter ? knap('', { klasse: 'rund forside-lup', ikonNavn: 'lup', label: tx('Søg efter en ret'), onclick: () => naviger(HASH_SOEG, () => rod.querySelector('.soeg-felt')?.focus()) }) : null,
    billede(grafikDyr('bo'), '', 'forside-dyr'));
  // Voksendelen (js/voksen-del.js: husstand, ugens udvalg, favoritter, ugeplan og indkøbsliste): bag et hold på 2 s som
  // print, så et barn ikke kommer derind ved et tilfælde
  // v18: «Ugeplan: hold» (før «Voksne: hold»), som børnenes vej tilbage til ugeplanen: voksendelens forside er ugeplanen
  const voksne = holdKnap({
    klasse: 'lille voksen-hold voksen-knap',
    label: tx('Ugeplan: hold knappen inde i 2 sekunder for at åbne voksendelen.'),
    indhold: [ikon('kalender'), el('span', { tekst: tx('Ugeplan: hold') })],
    naarFaerdig: () => VoksenDel.aabn(),
  });
  const familie = harRetter ? Lager.hentFamilie(S.ids) : null;
  const plan = harRetter ? Lager.hentUge(S.ids) : null;
  const uge = plan ? ugeBaandData(plan, S.forsideDato, familie.lavet) : null;
  // Ingen ret i denne eller næste uge: grupperne som før og en stille linje til den voksne ved holdet. Ikke ved en plan fra
  // en nyere udgave: den findes, men kan ikke læses her
  const ingenPlan = plan && !plan.laast && !uge ? el('p', { class: 'forside-uge-tom', id: 'forside-uge-tom', tekst: tx('Ingen ugeplan endnu') }) : null;
  if (ingenPlan) voksne.setAttribute('aria-describedby', 'forside-uge-tom');
  const bund = harRetter ? el('div', { class: 'forside-voksen' }, visteFavoritter(familie).length ? favoritKnap() : null, voksne, ingenPlan) : null;
  // Timeren og ugebåndet i én beholder: over hinanden, på skærme på langs ved siden af hinanden (app.css, review U6)
  const nu = el('div', { class: 'forside-nu' }, el('div', { class: 'forside-timer' }, timerPille()), uge ? ugeBaand(uge) : null);
  // Røsts licens kræver, at man får at vide, at stemmen er en computerstemme, før den taler (sikkerhedsreview 20-10).
  // Før stod det kun på printet. Versionsnummeret står under, så den voksne kan se, om iPad'en har den nye udgave (js/version.js),
  // og hente en ny (js/opdater.js: linjen under nummeret og knappen). Knappen er rolig med vilje: den er ikke til børnene
  return el('main', { class: 'skaerm forside' }, top, nu, indhold, bund,
    el('p', { class: 'forside-fod', tekst: tx('Stemmen er en computerstemme (Røst\u00a0fra\u00a0Alexandra\u00a0Instituttet).') }),
    el('div', { class: 'forside-udgave' },
      el('p', { class: 'forside-fod forside-version', tekst: 'Version ' + UDGAVE }, Opdater.nyLinje('span', 'udgave-fejl')),
      Opdater.nyKnap(el('button', { type: 'button', class: 'udgave-knap', tekst: tx('Hent ny udgave'), onclick: klik(hentNyUdgave) }))));
}

// ---------- Gruppeskærmen ----------

// Kun den gruppes retter, med kortene fra før. Huset i topbaren fører tilbage til forsiden
function gruppeSkaerm(id) {
  if (S.indexFejl) return listeFejlSkaerm();
  if (!S.ids) return henterSkaerm();
  const erFavoritter = id === FAVORITTER;
  const familie = erFavoritter ? Lager.hentFamilie(S.ids) : null;
  // En nyere udgave har gemt familien: favoritterne findes, men de kan ikke læses, så «ingen favoritter endnu» ville være
  // forkert. En app på hjemmeskærmen har ingen genindlæs-knap, så skærmen har sin egen
  if (familie?.laast) {
    return statusSkaerm({
      titel: tx('Favoritterne kan ikke vises'),
      tekst: tx('De er gemt af en nyere udgave. Genindlæs siden.'),
      handling: el('div', { class: 'status-knapper' },
        knap(tx('Genindlæs siden'), { klasse: 'primaer', ikonNavn: 'igen', onclick: () => location.reload() }), tilForsiden()),
    });
  }
  const retter = gruppeRetter(id, S.grupper, familie ? visteFavoritter(familie) : []);
  if (!retter) return statusSkaerm({ titel: tx('Den gruppe findes ikke'), tekst: tx('Måske er den blevet omdøbt. Vælg en gruppe på forsiden.'), handling: tilForsiden() });
  if (!retter.length) return statusSkaerm({ titel: tx('Der er ingen favoritter endnu'), tekst: tx('Når en ret er færdig, kan I trykke på hjertet. Så står den her.'), handling: tilForsiden() });
  const fejlede = [];
  const kort = retter.map((r) => kortTil(r.id, r.gruppe, fejlede)).filter(Boolean);
  return el('main', { class: 'skaerm gruppe-skaerm' },
    topbar(),
    el('section', { class: 'gruppe', 'data-gruppe': id },
      el('h1', { class: 'gruppe-navn', tabindex: '-1' },
        el('span', { class: 'gruppe-ikon' }, erFavoritter ? VoksenDel.hjerteIkon() : billede(grafikGruppe(id), '')),
        el('span', { tekst: erFavoritter ? tx('Favoritter') : tx(GRUPPER[id]) })),
      el('ul', { class: 'kort-gitter' }, kort)),
    hentFejlLinje(fejlede));
}

// ---------- Lupen (#/soeg) ----------

// Til den voksne, derfor ét felt og en liste og ingen stemme. Kortene er de samme som på gruppeskærmen. En tom søgning viser
// ikke alle retter, men hvad man kan skrive. Kun listen og tallet tegnes om (Safari lukker tastaturet, hvis feltet tegnes om)
function soegSkaerm() {
  if (S.indexFejl) return listeFejlSkaerm();
  if (!S.ids) return henterSkaerm();
  const alle = VoksenDel.soegePoster();
  const id = 'soeg-forside';
  const tal = el('p', { id: id + '-tal', class: 'soeg-tal', role: 'status' });
  const boks = el('div', { class: 'soeg-resultat' });
  const form = VoksenDel.soegeForm({ id, vaerdi: S.soegTekst, naarSkrevet: (tekst) => { S.soegTekst = tekst; tegn(); } });
  function tegn() {
    if (!soegeord(S.soegTekst).length) {
      tal.textContent = '';
      boks.replaceChildren(el('p', { class: 'soeg-vejledning', tekst: tx('Skriv navnet på en ret, en ingrediens eller et ord som «jul» eller «aftensmad».') }));
      return;
    }
    const vist = soeg(alle, S.soegTekst);
    tal.textContent = VoksenDel.visTekst(vist.length, alle.length);
    boks.replaceChildren(vist.length
      ? el('ul', { class: 'kort-gitter' }, vist.map((p) => kortTil(p.m.id, p.gruppeId, [])))
      : VoksenDel.ingenTraef(S.soegTekst, { ryd: form.ryd }));
  }
  tegn();
  return el('main', { class: 'skaerm soeg-skaerm' },
    topbar(),
    el('section', { class: 'gruppe' },
      el('h1', { class: 'gruppe-navn', tabindex: '-1' },
        el('span', { class: 'gruppe-ikon' }, ikon('lup')),
        el('span', { tekst: tx('Find en ret') })),
      form.form,
      tal,
      boks),
    hentFejlLinje(S.ids.filter((x) => S.retter.get(x) instanceof Error)));
}

// ---------- Retten ----------

// Kræver retten en voksen, står trekanterne fra trinene (kniven, flammen) øverst, og teksten siger det til den voksne.
// Samme besked siges én gang, når retten åbnes (R.voksenStart). I topbaren, så retten ikke bliver højere på langs
function startAdvarsel(m) {
  const farer = voksenFarer(m);
  if (!farer.length) return null;
  const hvad = farer.length > 1 ? tx('Varme og skarpe ting') : farer[0] === 'kniv' ? tx('Skarpe ting') : tx('Varme ting');
  return el('p', { class: 'start-advarsel' },
    el('span', { class: 'start-trekanter' }, farer.map((f) => trekant(f))),
    el('span', { class: 'start-advarsel-tekst' }, el('strong', { tekst: tx('Sammen med en voksen') }), el('span', { tekst: hvad })));
}

// Retterne, lageret må kende, når retten m vises: id'erne fra index.json. Fejlede en ny hentning af listen (S.ids er
// null), vises en ret, der allerede er hentet, stadig, og så kender lageret kun den
const kendte = (m) => S.ids || [m.id];

// Den udgave af retten, børnene laver, og den voksne ser og printer: med halvt kød og halvt røde linser, når voksendelens
// «Mere grønt i maden» er slået til, og retten har en (js/groent.js). Ellers grundretten. Valget læses, hver gang en
// skærm tegnes, så kontakten gælder fra næste skærm. Har retten en timer (også en, hvor tiden er gået), er det timerens
// udgave, til timeren er stoppet: udgaven med mere grønt har et trin mere, så kontakten midt i retten flyttede ellers
// timerens trin til et andet trin uden timer, og den kunne ikke stoppes (code review kode-1).
// Er retten åbnet med et link fra telefonen, er det linkets udgave, også når kontakten på iPad'en siger noget andet: retten
// skal være den, dagen har på telefonen. grund: adressen har «/grund» (linket låste grundretten; «/groen» vælger vis()
// selv). Timeren står stadig først. Åbnes retten fra forsiden (#/ret/<id>), vælger kontakten
const udgave = (m, grund = false) => {
  const t = Timer.aktuel();
  if (t && t.ret === m.id) return valgt(m, t.groen === true);
  if (grund) return valgt(m, false);
  return valgt(m, Lager.mereGroentPaa(kendte(m)));
};

// Udgaven, adressen bærer videre fra retten m (den udgave, skærmen viser) til trinene, færdig-skærmen og printet:
// «groen» for retten med mere grønt; «grund», når adressen har «/grund» (et link har låst grundretten), og retten har en
// udgave med mere grønt, som kontakten ellers ville vælge efter en genindlæsning; ellers null, så kontakten og en timer
// vælger som før (udgave())
function adresseUdgave(m) {
  if (m.erGroen === true) return 'groen';
  if (!m.groen) return null;
  const r = rute();
  return r.grund && r.id === m.id ? 'grund' : null;
}

// Linkets portioner, adressen bærer videre fra retten m: n fra «/n6», når adressen er retten m (eller et af dens trin
// eller færdig-skærmen), ellers null
function adresseN(m) {
  const r = rute();
  const retten = r.side === 'ret' || r.side === 'trin' || r.side === 'faerdig';
  return retten && r.id === m.id && r.n ? r.n : null;
}

// Timeren a står på trin nr i udgaven m af retten (samme ret, samme nummer og samme udgave)
const timerPaa = (a, m, nr) => Boolean(a) && a.ret === m.id && a.nr === nr && (a.groen === true) === (m.erGroen === true);

// Portionerne (docs/foraeldredel.md, afsnit 4): { n, faktor }, eller null, når der hverken er en dag i ugeplanen eller
// en husstand, retten ikke har talportioner (bage- og søde retter), eller faktoren er 1. Med null vises retten som før.
// Rækkefølgen (portionerTil i js/vis.js): et link fra telefonen («/n6» i adressen, adresseN), så dagens n, så husstanden.
// Står retten i ugeplanen, gælder dagens antal (i dag, hvis retten står dér, ellers den første dag med retten), så retten
// passer til indkøbslisten. Husstanden er kun reserven. Printknappen tager samme n (retSkaerm)
function skalering(m) {
  const p = Lager.hentUge(kendte(m));
  const i = p.uge ? (Date.parse(idag()) - Date.parse(p.uge)) / 86400000 : -1;
  const dag = (p.dage[i] && p.dage[i].ret === m.id ? p.dage[i] : null) || p.dage.find((d) => d && d.ret === m.id);
  const f = Lager.hentFamilie(kendte(m));
  const n = portionerTil({ n: adresseN(m), dag, husstand: () => portionerFraHusstand(f.voksne, f.boern, f.barnAndel) });
  const faktor = n ? faktorFor(m, n) : null;
  return faktor && faktor !== 1 ? { n, faktor } : null;
}

function retSkaerm(m) {
  const sk = skalering(m);
  const tid = m.minutter ? minutterTekst(m.minutter) : '';
  // Regnet om: «Til 6 portioner» i stedet for opskriftens «4 personer», markeret som de skalerede mængder
  const meta = sk
    ? ledLinje('p', { class: 'meta' }, [el('span', { class: 'skaleret', tekst: tx('Til {portioner}', { portioner: portionerTekst(sk.n) }) }), tid])
    : (m.portioner || tid ? ledLinje('p', { class: 'meta' }, [m.portioner, tid]) : null);
  const linjer = m.ingredienser.map((x, i) => (sk ? skaleretIngrediens(m, i, sk.faktor) : { maengde: x.maengde, navn: x.navn, tekst: x.tekst, skaleret: false }));
  // Linjerne til den voksne under titlen: at retten kun findes på dansk (i den engelske app), at den skal begyndes dagen før
  // (ellers står det først på trin 1), at den er med mere grønt, og hvad mængderne er regnet om til
  const noter = [...(kunDansk(m) ? [kunDansk(m)] : []), ...(m.trin.some((t) => t.nattenOver) ? [tx('Begynd dagen før: noget skal stå natten over.')] : []), ...(m.erGroen ? [tx(GROENT_TEKST)] : []), ...(sk ? voksenNoter(m, sk.faktor, linjer, { billeder: m.trin.some((t) => t.brug.length > 0) }) : [])];
  const ingr = m.ingredienser.map((x, i) => {
    const l = linjer[i];
    const b = el('button', { type: 'button', class: 'ingr', lang: retLang(m), 'aria-label': l.tekst },
      x.vis ? billede(grafikIngrediens(x.vis), '', 'ingr-ikon') : null,
      l.maengde ? el('span', { class: 'ingr-maengde' + (l.skaleret ? ' skaleret' : ''), tekst: l.maengde }) : null,
      // Navnet bøjes med mængden («1 gulerod», «2 gulerødder»), som i printet: begge fra skaleretIngrediens. Lange ord får
      // bløde bindestreger, så den smalle kolonne ikke deler dem midt i ordet uden tegn (review V1), og et tal hænger sammen med
      // ordet efter («80 g», «15 %», «1 tsk», review V10). Knappens aria-label og stemmen (l.tekst) har ingen af delene
      el('span', { class: 'ingr-navn', tekst: medBloede(holdSammen(l.navn)) }));
    // Røst har kun lyd til opskriftens egne mængder: en skaleret linje siges af iPad-stemmen (js/replikker.js) på rettens sprog
    b.addEventListener('click', klik(() => (l.skaleret
      ? Tale.sig(R.ingrediensSkaleret(l.tekst, m.sprog), { knap: b })
      : Tale.sig(R.ingrediens(m, i), { knap: b }))));
    return el('li', {}, b);
  });

  // «Fortsæt» kun i den udgave, trinnummeret er gemt fra: med mere grønt er trin 9 et andet trin end i grundretten
  const sidste = Lager.hent().sidste;
  const fortsaetNr = sidste && sidste.ret === m.id && (sidste.groen === true) === (m.erGroen === true) && sidste.nr > 1 && sidste.nr <= m.trin.length && Date.now() - sidste.tid < fortsaetMs(m)
    ? sidste.nr : 0;
  // Gik man ud midt i retten, er «Fortsæt» den store knap, og «Start forfra» siger, hvad den gør.
  // «Fortsæt» står først i bunden, så Tab når den først (på iPhone og iPad på højkant står den også øverst);
  // på de brede skærme flytter app.css den til højre som «Næste»
  const fortsaet = fortsaetNr
    ? knap(tx('Fortsæt ved trin {nr}', { nr: fortsaetNr }), { klasse: 'primaer fortsaet', ikonNavn: 'naeste', ikonEfter: true, onclick: () => gaaTilTrin(m, fortsaetNr) })
    : null;
  const start = fortsaetNr
    ? knap(tx('Start forfra'), { klasse: 'start forfra', ikonNavn: 'igen', onclick: () => gaaTilTrin(m, 1) })
    : knap(tx('Start'), { klasse: 'primaer start', ikonNavn: 'naeste', ikonEfter: true, onclick: () => gaaTilTrin(m, 1) });

  const print = holdKnap({
    klasse: 'lille print-knap',
    label: tx('Print opskriften til den voksne. Hold knappen inde i 2 sekunder.'),
    indhold: [ikon('print'), el('span', { tekst: tx('Print: hold') })],
    // Samme udgave i printet og i dets «Tilbage til opskriften»: groen=1, eller grund=1, når et link har låst grundretten.
    // Linkets n kommer med, også når det er opskriftens egne portioner (faktor 1, intet regnet om), så «Tilbage» beholder
    // det og ikke skifter til dagens eller husstandens portioner
    naarFaerdig: () => {
      const n = adresseN(m) ?? (sk ? sk.n : null);
      location.href = 'print.html?ret=' + encodeURIComponent(m.id) + (n ? '&n=' + n : '') + printDel(adresseUdgave(m));
    },
    naarKort: () => Tale.sig(R.PRINT_HOLD),
  });

  // «Læs op» læser skærmen: navnet og, har retten voksen-trin, «Sammen med en voksen» (code review 21-10 fund 6: et tryk på
  // en ingrediens midt i navnet slettede ellers voksen-replikken fra åbningen, og så hørte den voksne den aldrig)
  const hoejttaler = knap('', { klasse: 'rund stor-rund', ikonNavn: 'hoejttaler', label: tx('Læs op') });
  hoejttaler.addEventListener('click', klik(() => Tale.sig(R.retAaben(m), { knap: hoejttaler, derefter: R.voksenStart(m) })));

  const bund = el('footer', { class: 'handlinger' },
    fortsaet,
    print,
    el('span', { class: 'skub' }),
    start);
  const skaerm = el('main', { class: 'skaerm ret' },
    topbar(startAdvarsel(m), tilbageFraRet(m.id, S.grupper, S.fra)),
    el('div', { class: 'ret-indhold' },
      el('section', { class: 'ret-hoved' },
        el('div', { class: 'ret-billede' }, billede(grafikRet(m.id), '')),
        el('div', { class: 'ret-titel' },
          // Som på kortene: intet kort stykke alene til sidst, og skærmlæseren får navnet uden delingen (review V11 og K9)
          el('h1', { tabindex: '-1' }, retNavn(m.navn, 'titel-navn', retLang(m))),
          hoejttaler),
        meta,
        noter.length ? el('div', { class: 'voksen-linjer' }, noter.map((t) => el('p', { class: 'voksen-linje', tekst: t }))) : null),
      el('section', { class: 'ret-ingredienser', 'aria-labelledby': 'ingr-titel' },
        el('h2', { id: 'ingr-titel', tekst: tx('Det skal I bruge') }),
        el('ul', { class: 'ingr-gitter' }, ingr))),
    bund);
  foelgBund(skaerm, bund);
  return skaerm;
}

// ---------- Trinene ----------

// Med «Læs op» (b, også mellemrum) siges trinnet og så barnets sætning (R.sker). Når et trin kommer frem af sig selv, kun
// trinnet: ellers taler appen, mens de allerede er i gang
function sigTrin(m, t, b) {
  if (b) Tale.sig(R.trin(m, t), { knap: b, derefter: R.sker(m, t) });
  else Tale.sig(R.trin(m, t), { knap: rod.querySelector('.laes-op') });
}

// En ingrediens på trinnet (brugLinje). Røst har kun lyd til hele linjer med opskriftens egen mængde: en del af en linje og
// en mængde, der er regnet om, siges af iPad-stemmen
function sigLinje(m, l, b) {
  if (l.hel && !l.skaleret) Tale.sig(R.ingrediens(m, l.i), { knap: b });
  else Tale.sig(R.ingrediensSkaleret(l.tekst, m.sprog), { knap: b });
}

function gaaTilTrin(m, nr) {
  const t = m.trin[nr - 1];
  naviger(hashFor.trin(m.id, nr, adresseUdgave(m), adresseN(m)), () => sigTrin(m, t));
}

function fremskridt(m, nr) {
  const dele = m.trin.map((t) => el('span', { class: t.nr < nr ? 'gjort' : t.nr === nr ? 'nu' : '' }));
  return el('div', { class: 'fremskridt-boks' },
    el('div', { class: 'fremskridt', 'aria-hidden': 'true' }, dele),
    el('p', { class: 'trin-nr', tekst: tx('Trin {nr} af {antal}', { nr, antal: m.trin.length }) }));
}

// Timeren rulles frem over den faste bund, når den starter, når «Start timer» siger, at en anden timer kører, og når tiden
// er gået: på lave skærme lå ringen, «Stop» og forklaringen under bunden (667×375, 844×390 og 390×844), og «Ok» kom under
// bunden, når blokken voksede med «Tiden er gået!» (UI-review 5). Uden animation ved «mindre bevægelse»
function rulFrem(e) {
  e.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

function timerBlok(m, t) {
  const sek = varighed(t.timerSek, HURTIG);
  const blok = el('div', { class: 'timer' });
  const rest = svgEl('circle', { class: 'rest', cx: 60, cy: 60, r: 54, 'stroke-dasharray': RING_OMKREDS.toFixed(2) });
  const ring = svgEl('svg', { viewBox: '0 0 120 120', 'aria-hidden': 'true' });
  ring.append(svgEl('circle', { class: 'spor', cx: 60, cy: 60, r: 54 }), rest);
  const tal = el('span', { class: 'timer-tal' });
  const ringBoks = el('div', { class: 'timer-ring', role: 'timer', 'aria-label': tx('Tid tilbage') }, ring, tal);
  const startKnap = knap('', { klasse: 'timer-start', label: tx('Start timeren på {tid}', { tid: varighedTale(sek) }) });
  startKnap.append(ikon('ur'), el('span', { class: 'timer-start-tekst' }, el('span', { tekst: tx('Start timer') }), el('strong', { tekst: formaterTid(sek) })));
  // Appen har én timer ad gangen: kører en anden, sletter et tryk her den ikke (fx sovsen på trin 8, når spaghettien skal i)
  const optagetTekst = el('p', { class: 'timer-optaget' });
  // En anden timer, der stadig kører. En færdig timer tæller med vilje ikke: «Start timer» her erstatter den
  const andenTimer = () => {
    const a = Timer.aktuel();
    return a && !a.faerdig && !timerPaa(a, m, t.nr) ? a : null;
  };
  // Rettens model, hvis den er hentet (ellers siger teksten kun «trin 8»), i den udgave, timerens trinnummer hører til
  const timerRet = (a) => {
    const r = S.retter.get(a.ret);
    return r && !(r instanceof Error) ? valgt(r, a.groen === true) : null;
  };
  const hvor = (a) => R.timerHvor(timerRet(a), a.nr, a.ret === m.id);
  startKnap.addEventListener('click', klik(() => {
    const a = andenTimer();
    if (a) {
      Tale.sig(R.timerOptaget(timerRet(a), a.nr, a.ret === m.id), { knap: startKnap });
      rulFrem(blok);
      return;
    }
    Timer.start(m.id, t.nr, sek, { groen: m.erGroen === true });
    annoncer(tx('Timeren er startet: {tid}.', { tid: varighedTale(sek) }));
    rulFrem(blok);
  }));
  const stopKnap = knap(tx('Stop'), { klasse: 'lille', ikonNavn: 'stop', label: tx('Stop timeren'), onclick: () => Timer.stop() });
  const okKnap = knap(tx('Ok'), { klasse: 'primaer lille-primaer', ikonNavn: 'tjek', label: tx('Ok, tiden er gået. Slå timeren fra.'), onclick: () => Timer.stop() });
  let varFaerdig = false;
  let vistUden = ''; // 'start' eller 'optaget': tegn kun om, når det skifter (ellers mister knappen fokus hvert kvarte sekund)
  // Mens «Start timer» trykkes, tegnes blokken ikke om. Løber en anden timer ud midt i trykket, forsvinder forklaringen,
  // og knappen hopper ca. 200 px mod midten: slippet lander ved siden af knappen, og der kommer intet click (målt i
  // WebKit 22-10-2026: 0/6 tryk på 600 ms startede timeren). Blokken tegnes om, når click er kommet, eller 600 ms efter
  // slippet (trykket gik ved siden af). Loftet på 10 s er kun til et pointerup, der aldrig kom
  let trykkes = false;
  let slipVagt = 0;
  const slipEfter = (ms) => {
    clearTimeout(slipVagt);
    slipVagt = setTimeout(() => { trykkes = false; tegn(); }, ms);
  };
  startKnap.addEventListener('pointerdown', () => { trykkes = true; slipEfter(10000); });
  for (const type of ['pointerup', 'pointercancel', 'pointerleave']) startKnap.addEventListener(type, () => { if (trykkes) slipEfter(600); });
  startKnap.addEventListener('click', () => { if (trykkes) slipEfter(0); });
  S.oprydning.push(() => clearTimeout(slipVagt));

  // Nyt indhold i blokken. Stod fokus i blokken (Tab, VoiceOver), flyttes det til knappen, der afløser den gamle:
  // ellers faldt fokus til body, når «Start timer», «Stop» eller «Ok» forsvandt (UI-review 5)
  function skift(fokus, ...born) {
    const havdeFokus = blok.contains(document.activeElement);
    blok.replaceChildren(...born);
    if (havdeFokus) fokus.focus({ preventScroll: true });
  }

  function tegn() {
    const a = Timer.aktuel();
    const min = timerPaa(a, m, t.nr);
    if (!min) {
      varFaerdig = false;
      const anden = andenTimer();
      if (anden) {
        const tekst = tx('Der kører allerede en timer på {hvor}.', { hvor: hvor(anden) });
        if (optagetTekst.textContent !== tekst) optagetTekst.textContent = tekst;
      }
      const ny = anden ? 'optaget' : 'start';
      if (vistUden !== ny && !trykkes) {
        vistUden = ny;
        blok.className = 'timer' + (anden ? ' optaget' : '');
        startKnap.setAttribute('aria-disabled', anden ? 'true' : 'false');
        if (anden) skift(startKnap, startKnap, optagetTekst);
        else skift(startKnap, startKnap);
      }
      return;
    }
    vistUden = '';
    const s = Timer.status();
    rest.setAttribute('stroke-dashoffset', (RING_OMKREDS * (1 - s.andel)).toFixed(2));
    tal.textContent = formaterTid(s.restSek);
    blok.className = 'timer ' + (s.faerdig ? 'faerdig' : 'koerer');
    if (s.faerdig) {
      if (!varFaerdig) {
        varFaerdig = true;
        skift(okKnap, ringBoks, el('p', { class: 'timer-faerdig-tekst', tekst: tx('Tiden er gået!') }), okKnap);
        annoncer(tx('Tiden er gået.'));
        // Blokken er højere nu: rul «Ok» frem over bunden. Kun når tiden går, mens trinnet ses. Kommer man til trinnet
        // med en timer, der allerede er færdig (fx fra pillen), er blokken ikke på siden endnu, og skærmen står øverst
        if (blok.isConnected) rulFrem(blok);
      }
    } else if (!blok.contains(stopKnap)) {
      skift(stopKnap, ringBoks, stopKnap);
    }
  }
  S.oprydning.push(Timer.lyt(tegn));
  tegn();
  return blok;
}

// «Til den voksne»: noten først (ofte sikkerhed, så den står øverst på en lille skærm), og så «goer» som punkter. Uden
// «goer» er det noten alene, som før v21. skala: portionerne, når symbolernes mængder er regnet om, for teksterne er skrevet
// til opskriftens. Et interval i noten («5-10 min.») brydes ikke ved bindestregen (review V15)
function voksenBoks(m, t, skala, note = t.note) {
  if (!note && !t.goer.length && !skala) return null;
  // Rettens egne tekster er danske på en ret, der kun findes på dansk (retLang); resten følger appen
  const lang = retLang(m);
  const hvem = el('span', { class: 'note-hvem', lang: lang && htmlLang(), tekst: tx('Til den voksne: ') });
  if (!t.goer.length && !skala) return el('p', { class: 'note', lang }, hvem, udeltInterval(note));
  const linjer = [
    skala ? { x: [tx('Billederne viser mængden til {portioner}. Teksten er skrevet til {n}.', { portioner: portionerTekst(skala.n), n: m.uge.portioner })], lang: null } : null,
    note ? { x: udeltInterval(note), lang } : null,
  ].filter(Boolean);
  return el('div', { class: 'note voksen-boks' + (linjer.length ? '' : ' kun-goer') },
    el('div', { class: 'voksen-noter' }, (linjer.length ? linjer : [{ x: '', lang: null }]).map((l, i) => el('p', { lang: l.lang }, i ? null : hvem, l.x))),
    t.goer.length ? el('ul', { class: 'goer', role: 'list', lang }, t.goer.map((x) => el('li', {}, udeltInterval(x)))) : null);
}

// Hjælper den voksne med «andet» end kniv og varme (i dag kun potaske, der kan ætse), er notens første sætning advarslen. Den
// står lige under trinnet og ikke i boksen nederst: dér lå den under bunden på 1180×690, 390×664 og 844×340 (UI-review 27-12-2026)
function delAdvarsel(t) {
  const [, foerst, resten] = (t.voksen && t.voksenSlags === 'andet' && /^(.+?[.!])(?:\s+(\p{Lu}.*))?$/su.exec(t.note)) || [];
  return foerst ? { advar: foerst, note: resten || '' } : { advar: null, note: t.note };
}

// Stregen over bunden, når skærmen er højere end vinduet og ruller bag den (.over-indhold i app.css). Skærmen er mindst så
// høj som vinduet, så dens højde ændrer sig også, når vinduet eller mængden af tekst gør. Uden ResizeObserver: ingen streg
function foelgBund(skaerm, bund) {
  if (typeof ResizeObserver !== 'function') return;
  const vagt = new ResizeObserver(() => bund.classList.toggle('over-indhold', skaerm.offsetHeight > document.documentElement.clientHeight + 1));
  vagt.observe(skaerm);
  S.oprydning.push(() => vagt.disconnect());
}

function trinSkaerm(m, nr) {
  const t = m.trin[nr - 1];
  // Ingredienserne, der kommer i på dette trin («brug»), i de portioner, retten vises i
  const sk = t.brug.length ? skalering(m) : null;
  const linjer = t.brug.map((b) => brugLinje(m, b, sk ? sk.faktor : 1));
  const sker = R.sker(m, t);
  const sidst = nr === m.trin.length;
  Lager.gem({ sidste: { ret: m.id, nr, tid: Date.now(), groen: m.erGroen === true } });

  // ved-timer: rund højttaler ved siden af timeren (eller symbolerne, når der er en advarsel) på telefonen (app.css)
  const { advar, note } = delAdvarsel(t);
  const laesOp = knap(tx('Læs op'), { klasse: 'laes-op' + (t.timerSek || advar ? ' ved-timer' : ''), ikonNavn: 'hoejttaler' });
  laesOp.addEventListener('click', klik(() => sigTrin(m, t, laesOp)));

  // Voksen-trin: en gul advarselstrekant med kniven, flammen eller et udråbstegn, uden tekst (børnene kan ikke læse)
  const advarsel = t.voksen
    ? trekant(t.voksenSlags, { klasse: 'voksen-trekant', label: tx(voksenSlags(t.voksenSlags).label) })
    : null;

  // Med «brug» er symbolerne knapper med mængden, ellers trinnets ikoner som før
  const aabn = (l, b) => Trinkort.aabnKort(l, b, { skaerm, bagved, lang: retLang(m), laesOp: (k) => sigLinje(m, l, k), stop: () => Tale.stop() });
  const ikoner = linjer.length ? Trinkort.symboler(linjer, aabn, retLang(m), t.vis) : t.vis.length
    ? el('ul', { class: 'trin-ikoner' + (t.timerSek ? '' : ' uden-timer'), 'aria-label': tx('Det skal bruges') },
      t.vis.map((v) => el('li', {}, billede(grafikIngrediens(v), tx(visNavn(v))))))
    : null;

  // Ringer timeren, mens kortet er åbent, lukker kortet, så «Ok» kan ses. Et kort, der åbnes bagefter, bliver stående
  if (linjer.length) {
    let ringet = Boolean(Timer.status()?.faerdig);
    S.oprydning.push(Timer.lyt(() => {
      const nu = Boolean(Timer.status()?.faerdig);
      if (nu && !ringet) Trinkort.luk();
      ringet = nu;
    }));
  }

  const frem = () => {
    if (sidst) {
      S.lavetNu = m.id; // færdig-skærmen gemmer, at retten er lavet
      naviger(hashFor.faerdig(m.id, adresseUdgave(m), adresseN(m)), () => Tale.sig(R.FAERDIG));
    } else gaaTilTrin(m, nr + 1);
  };
  const tilbage = () => {
    if (nr > 1) gaaTilTrin(m, nr - 1);
    else { Tale.stop(); naviger(hashFor.ret(m.id, adresseUdgave(m), adresseN(m))); }
  };

  const naesteTekst = sidst ? tx('Færdig') : tx('Næste');
  // Et kort tryk på et voksen-trin siger ingenting: knappen ryster, og trekanten vipper (js/voksen.js)
  const naeste = t.voksen
    ? voksenNaeste({ tekst: naesteTekst, trekant: advarsel, naarFaerdig: frem })
    : knap(naesteTekst, { klasse: 'primaer naeste', ikonNavn: sidst ? 'tjek' : 'naeste', ikonEfter: true, onclick: frem });

  // Med «goer» får boksen til den voksne hele bredden under billedet og teksten (app.css), ellers står noten under teksten
  const boks = voksenBoks(m, t, linjer.some((l) => l.skaleret) ? sk : null, note);
  const bred = t.goer.length > 0;
  const bagved = [
    topbar(fremskridt(m, nr)),
    el('section', { class: 'scene' + (t.voksen ? ' voksen' : '') + (bred ? ' med-goer' : ''), 'aria-labelledby': 'trin-tekst' },
      advarsel,
      Trinkort.sceneBillede(t, linjer),
      el('div', { class: 'trin-tekst' + (advar ? ' med-advarsel' : '') },
        el('h1', { id: 'trin-tekst', tabindex: '-1', lang: retLang(m), tekst: t.tekst }),
        advar ? el('p', { class: 'note advar', lang: retLang(m) }, udeltInterval(advar)) : null,
        sker ? el('p', { class: 'sker', lang: retLang(m), tekst: sker.tekst }) : null,
        ikoner,
        el('div', { class: 'trin-knapper' }, laesOp, t.timerSek ? timerBlok(m, t) : null),
        bred ? null : boks),
      bred ? boks : null),
    el('footer', { class: 'handlinger' },
      knap(tx('Tilbage'), { klasse: 'tilbage', ikonNavn: 'tilbage', label: tx('Tilbage'), onclick: tilbage }),
      el('span', { class: 'skub' }),
      naeste),
  ];
  const skaerm = el('main', { class: 'skaerm trin', 'data-verbum': t.verbum }, bagved);
  foelgBund(skaerm, bagved.at(-1));
  // En tast, der holdes inde (e.repeat), gør ikke noget igen — fx mellemrum, der stadig er nede efter et voksen-hold
  skaerm.tastatur = (e) => {
    if (Trinkort.tast(e)) return; // det store kort er åbent
    if (e.key === 'ArrowRight' && !t.voksen) { e.preventDefault(); if (!e.repeat && performance.now() >= S.spaerTil) frem(); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); if (!e.repeat && performance.now() >= S.spaerTil) tilbage(); }
    else if (e.key === ' ' && (document.activeElement === document.body || document.activeElement.tagName === 'H1')) { e.preventDefault(); if (!e.repeat) sigTrin(m, t, laesOp); }
  };
  return skaerm;
}

// ---------- Færdig ----------

// Til den voksne, når færdig-skærmen ikke kunne gemme «lavet» eller hjertet: lageret er fuldt eller slået fra, eller en
// nyere udgave har gemt voksendelen (FAERDIG_NYERE)
const FAERDIG_FEJL = () => tx('Det kunne ikke gemmes på denne enhed. Måske er privat browsing slået til, eller lageret er fuldt.');
const FAERDIG_NYERE = () => tx('Det kunne ikke gemmes, fordi voksendelen er gemt med en nyere udgave. Genindlæs siden, så hentes den nye udgave.');

function faerdigSkaerm(m) {
  Lager.gem({ sidste: null });
  const fejl = el('p', { class: 'voksen-linje', role: 'alert', hidden: true, tekst: Lager.hentFamilie(kendte(m)).laast ? FAERDIG_NYERE() : FAERDIG_FEJL() });
  // Retten er lavet («ny for os» i voksendelen): kun når man kom fra sidste trin, så en genindlæsning ikke tæller igen
  if (S.lavetNu === m.id) {
    S.lavetNu = null;
    fejl.hidden = Boolean(Lager.markerLavet(m.id, idag(), kendte(m)));
  }
  // Hjertet (favorit) i topbaren: et ikon uden tekst, og skærmens højde er den samme (knapperne skal ses uden at rulle)
  const hjerte = knap('', { klasse: 'rund hjerte-knap', label: tx('Favorit: {navn}', { navn: m.navn }), onclick: () => {
    const f = Lager.skiftFavorit(m.id, kendte(m));
    if (f) hjerte.setAttribute('aria-pressed', String(f.favoritter.includes(m.id)));
    fejl.hidden = Boolean(f);
  } });
  hjerte.append(VoksenDel.hjerteIkon());
  hjerte.setAttribute('aria-pressed', String(Lager.hentFamilie(kendte(m)).favoritter.includes(m.id)));
  const konfetti = el('div', { class: 'konfetti', 'aria-hidden': 'true' }, Array.from({ length: 14 }, (_, i) => el('span', { class: 'k' + (i % 4) })));
  const hoejttaler = knap(tx('Læs op'), { ikonNavn: 'hoejttaler' });
  hoejttaler.addEventListener('click', klik(() => Tale.sig(R.FAERDIG, { knap: hoejttaler })));
  return el('main', { class: 'skaerm faerdig' },
    topbar(hjerte),
    konfetti,
    el('div', { class: 'faerdig-indhold' },
      billede(GRAFIK_FAERDIG, tx('Bo, Rosa og Pip fejrer, at maden er færdig'), 'faerdig-billede'),
      el('h1', { tabindex: '-1', tekst: tx('Færdig!') }),
      el('p', { class: 'faerdig-tekst', tekst: tx('Godt gået. Velbekomme!') }),
      fejl,
      el('div', { class: 'status-knapper' },
        hoejttaler,
        knap(tx('Til forsiden'), { klasse: 'primaer', ikonNavn: 'hjem', onclick: () => naviger(hashFor.forside()) }))));
}

// ---------- Visning ----------

function vis() {
  for (const fn of S.oprydning.splice(0)) fn();
  // Kun forside() sætter datoen igen, så nyDag aldrig tegner en anden skærm om. rute() giver 'forside' for #/voksen…, og
  // før stod datoen forældet, når voksendelen blev vist: tekst i et felt og fokus forsvandt (review M1, v18)
  S.forsideDato = null;
  // På de voksnes skærm er voksendelens forside startskærmen: en ny udgave hentes dér, som på børnenes forside nedenfor.
  // Kun når den vises efter et adresseskift, ikke når voksendelen tegner samme skærm igen (tegnIgen, fx efter «Gør skærmen
  // til de voksnes igen»): så forsvandt det, knappen lige havde gjort, i en genindlæsning (review CR-L2, 24-11)
  if (VoksenDel.voksenSide(location.hash) && location.hash !== S.vistHash && genindlaesTilNyUdgave()) return;
  // Voksendelen (#/voksen…) viser selv sin skærm gennem visSkaerm. En anden adresse lukker dens lås, så pilen fra en ret
  // ender på holdet, og rullepladsen venter, til holdet er klaret: først da står skærmen, retten blev åbnet fra, der
  if (VoksenDel.rute(location.hash)) {
    S.valgtKort = null;
    if (VoksenDel.erLaastOp()) gendanPlads();
    genindlaesEfterBesked();
    return;
  }
  const r = rute();
  // Har en ny udgave taget over, mens barnet var i en ret, hentes den nu, hvor børnenes forside skal vises. Forsiden
  // tegnes ikke først: genindlæsningen viser den alligevel, og dens billeder ville blive afbrudt midt i hentningen
  if (r.side === 'forside' && genindlaesTilNyUdgave()) return;
  let skaerm;
  if (r.side === 'forside') {
    skaerm = forside();
  } else if (r.side === 'gruppe') {
    skaerm = gruppeSkaerm(r.id);
  } else if (r.side === 'soeg') {
    skaerm = soegSkaerm();
  } else if (r.side === 'vis') {
    skaerm = visLinkSkaerm(r.rest);
    // Et gyldigt link har skiftet adressen til retten: vis den (rute() giver nu retten, så det sker kun én gang)
    if (!skaerm) { vis(); return; }
  } else if (r.uge) {
    skaerm = Ugeplan.skaerm(r);
  } else if (r.side === 'ugyldig') {
    // Et forkert antal portioner i #/ret/<id>/n…: «/n» kommer kun fra et link, så den faste tekst til et link
    skaerm = visFejlSkaerm();
  } else {
    const m = S.retter.get(r.id);
    if (!m && (!S.ids || S.ids.includes(r.id)) && !S.indexFejl) skaerm = henterSkaerm();
    else if (!m) skaerm = fejlSkaermRet(r.id, S.indexFejl || { findesIkke: true });
    else if (m instanceof Error) skaerm = fejlSkaermRet(r.id, m);
    // «/groen» i adressen vælger retten med mere grønt; «/grund» grundretten, når ingen timer på retten står i den anden
    // udgave; ellers kontakten, en timer eller et link på retten (udgave()). «/grund» på en ret uden mere grønt er retten
    else {
      skaerm = retternesSkaerm(r, r.groen ? valgt(m, true) : udgave(m, r.grund));
      if (r.side === 'ret' && m.proevIgen && location.hash !== S.vistHash) proevOversaettelse(m);
    }
  }
  if (r.side !== 'gruppe' && r.side !== 'soeg') S.valgtKort = null;
  visSkaerm(skaerm);
  gendanPlads();
}

// Retten er åbnet på dansk, fordi oversættelsen ikke kunne hentes (proevIgen i js/data.js): prøv igen, hver gang den åbnes, og
// tegn den om, når oversættelsen er her. Er barnet gået i gang med trinene imens, venter det til næste gang, så skærmen og
// stemmen ikke skifter sprog midt i retten
async function proevOversaettelse(m) {
  const sp = sprog();
  const ny = await hentRet(m.id, sp).catch(() => null);
  if (!ny || ny.proevIgen || sp !== sprog() || S.retter.get(m.id) !== m) return;
  const r = rute();
  const her = r.id === m.id;
  if (her && (r.side === 'trin' || r.side === 'faerdig')) return;
  S.retter.set(m.id, ny);
  // Er adressen lige skiftet, tegner hashchange skærmen
  if (her && r.side === 'ret' && location.hash === S.vistHash) tegnPaaStedet();
}

// Tegner den åbne ret om uden at flytte noget for den, der er i gang med den (review M2, 26-12): fokus bliver på den samme
// knap, og ingrediensen med fokus, ellers den øverste, man kan se, bliver på samme sted på skærmen. Pladsen måles før og
// efter: linjen «Kun på dansk» er væk, så ingredienserne er rykket, og browserens eget rulleanker kender ikke de nye elementer.
// Er der ikke rullet, bliver retten stående øverst
function tegnPaaStedet() {
  const dele = () => [...rod.querySelectorAll('h1, button')];
  const top = (e) => e.getBoundingClientRect().top;
  const ses = (e) => Boolean(e) && e.classList.contains('ingr') && top(e) >= 0 && top(e) < window.innerHeight;
  const foer = dele();
  const fokus = foer.indexOf(document.activeElement);
  const anker = window.scrollY > 0 ? (ses(foer[fokus]) ? fokus : foer.findIndex(ses)) : -1;
  const plads = anker < 0 ? 0 : top(foer[anker]);
  vis();
  const efter = dele();
  if (efter[anker]) window.scrollTo(0, window.scrollY + top(efter[anker]) - plads);
  efter[fokus]?.focus({ preventScroll: true });
}

// Tilbage fra en ret: skærmen, retten blev åbnet fra, står, hvor den stod, og fokus er på kortet. Én gang: bagefter gælder
// det igen, at en ny adresse starter øverst (visSkaerm)
function gendanPlads() {
  const y = rulleplads(S.fra, location.hash);
  if (y === null) return;
  const { ret } = S.fra;
  S.fra = null;
  window.scrollTo(0, y);
  for (const k of rod.querySelectorAll('.kort[data-ret]')) {
    if (k.dataset.ret === ret) k.focus({ preventScroll: true });
  }
}

// Retten, et trin eller færdig-skærmen for udgaven u (med eller uden mere grønt). Et trinnummer, udgaven ikke har, er en fejl
function retternesSkaerm(r, u) {
  if (r.side === 'ret') return retSkaerm(u);
  if (r.side === 'faerdig') return faerdigSkaerm(u);
  if (Number.isInteger(r.nr) && r.nr >= 1 && r.nr <= u.trin.length) return trinSkaerm(u, r.nr);
  return fejlSkaermRet(r.id, { findesIkke: true });
}

// Viser en færdig skærm. Ved en ny adresse rulles op, og fokus går til overskriften. js/voksen-del.js bruger den også
function visSkaerm(skaerm) {
  const skiftet = S.vistHash !== location.hash;
  S.vistHash = location.hash;
  S.tastatur = skaerm.tastatur || null;
  rod.replaceChildren(skaerm);
  S.spaerTil = performance.now() + SPAERRE_MS;
  if (skiftet) {
    window.scrollTo(0, 0);
    const h = skaerm.querySelector('h1');
    if (h) h.focus({ preventScroll: true });
  }
}

window.addEventListener('hashchange', () => {
  if (location.hash !== S.vistHash) { Tale.stop(); vis(); }
});

// ---------- En ny dag ----------
// Forsidens ugebånd viser dagen, forsiden blev tegnet (S.forsideDato). Er datoen skiftet, mens forsiden står, tegnes den
// igen: ved midnat (en iPad, der står fremme natten over) og når appen kommer frem igen (visibilitychange, og pageshow fra
// browserens bfcache). Før viste den gårsdagens ret, til der blev trykket. Kun på forsiden og kun en ny dag, så forsiden
// ikke tegnes om under barnets finger. vis() spørger først efter en ny udgave (genindlaesTilNyUdgave), som når forsiden
// vises efter et adresseskift, så kommerFrem og genindlaesEfterBesked nedenfor er urørte. Svar: true, når den blev tegnet
function nyDag() {
  if (!S.forsideDato || S.forsideDato === idag()) return false;
  if (location.hash !== S.vistHash || rute().side !== 'forside') return false;
  vis();
  return true;
}

// Et ur til lige efter næste midnat. vis() rydder det (S.oprydning), når en anden skærm vises. Kommer det for tidligt
// (uret er stillet, eller enheden har sovet), stilles det igen
function planlaegNyDag() {
  const nu = new Date();
  const midnat = new Date(nu.getFullYear(), nu.getMonth(), nu.getDate() + 1, 0, 0, 1);
  const ur = setTimeout(() => {
    if (S.forsideDato === idag()) planlaegNyDag();
    else nyDag();
  }, Math.max(1000, midnat - nu));
  S.oprydning.push(() => clearTimeout(ur));
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') nyDag();
});
window.addEventListener('pageshow', (e) => {
  if (e.persisted) nyDag();
});

// ---------- En ny udgave ----------
// Jimmy havde 19-11-2026 v9 på iPhonen, selvom v12 var live. sw.js installerer en ny udgave og tager over (skipWaiting og
// clients.claim), men den side, der allerede er åben, kører videre med den gamle kode. Måske spørger iOS også kun efter en
// ny sw.js, når appen startes forfra, og ikke, når den hentes frem fra baggrunden (ikke afprøvet på iPhone/iPad). Og en app
// på hjemmeskærmen har ingen genindlæs-knap. Derfor spørger appen selv, når den kommer frem igen (visibilitychange og
// pageshow), og genindlæser selv, når den nye udgave har taget over (controllerchange). Men kun på børnenes forside (og på
// de voksnes skærm voksendelens forside, erStartskaerm): midt i en ret eller i voksendelen må skærmen ikke skifte under
// barnet eller den voksne, så dér venter genindlæsningen, til forsiden vises næste gang (vis()).
const MED_SW = 'serviceWorker' in navigator && location.protocol !== 'file:';
let nyUdgaveKlar = false;   // en ny service worker har taget over en side, der allerede var styret af en gammel
let nyUdgaveKl = 0;         // hvornår (Date.now()) den første nye udgave tog over: en besked venter højst 60 s fra da
let genindlaeser = false;   // højst én genindlæsning pr. ny udgave (location.reload() er ikke øjeblikkelig)
let genindlaesOpgivet = false; // genindlæsningen skete ikke inden for GENINDLAES_MS: næste forsøg, når appen kommer frem
const GENINDLAES_MS = 10000;
let udgaveTjekket = false;  // forsidens ukendte grupper beder højst én gang pr. sideindlæsning om en ny udgave
let udgaveFejl = null;      // klokkeslættet («18:41»), da en ny udgave sidst ikke kunne installeres (code review M1)
// v20.1 (26-12): før spurgte appen kun ved indlæsning, og når den kom frem igen. En hentning, der fejlede, blev derfor ikke
// prøvet igen, før nogen lukkede og åbnede appen, og der var ingen knap
let registrering = null;    // navigator.serviceWorker.register: null, til den første er lykkedes
let spoergUr = null;        // det næste spørgsmål af sig selv (planlaegSpoerg)
let forsoegNr = 0;          // forsøg i træk, der skal følges op på (Opdater.venteTid)
let trykket = false;        // nogen har trykket på «Hent ny udgave»: følg også op på «intet nyt» (se forsoegSlut)
let pladsMangler = false;   // service workeren kunne ikke gemme den nye udgave: lageret er fuldt

// Skærmen, der må genindlæses under: børnenes forside, og på de voksnes skærm (kog-enhed-v1, ikke givet til børnene)
// voksendelens forside #/voksen, som appen starter på dér (bud 3: telefonen kom aldrig forbi børnenes forside og blev på
// den gamle udgave). Ikke andre steder i voksendelen, og ikke på en anden enhed: dér ligger låsen kun i hukommelsen, så en
// genindlæsning ville lukke den. Og ikke, mens forsiden har en besked, eller en venter på den (fx «Ugeplanen er hentet»
// efter «Brug ugeplanen»): den forsvandt i genindlæsningen (review CR-L2, 24-11). Men kun til både den nye udgave og
// beskeden har stået i 60 s (v17, VoksenDel.beskedVenterTil)
function erStartskaerm() {
  if (VoksenDel.voksenSide(location.hash)) return /^#\/voksen\/?$/.test(location.hash) && Lager.erVoksenSkaerm() && !(Date.now() < VoksenDel.beskedVenterTil(nyUdgaveKl));
  return rute().side === 'forside';
}

// En besked på voksendelens forside holder genindlæsningen tilbage (erStartskaerm). Står forsiden stadig, når de 60 s er
// gået, genindlæses den af sig selv, også når ingen trykker eller går væk fra den (v17: før ventede de voksnes skærm for
// altid). Kaldes, når en ny udgave tager over, og hver gang voksendelen har tegnet en skærm: en ny besked flytter
// tidspunktet, og en anden side end forsiden stopper uret (næste forsøg er, når forsiden vises igen, i vis())
let beskedUr = null;
function genindlaesEfterBesked() {
  clearTimeout(beskedUr);
  beskedUr = null;
  if (!nyUdgaveKlar) return;
  const vent = VoksenDel.beskedVenterTil(nyUdgaveKl) - Date.now();
  if (!(vent > 0 && vent < Infinity)) return;
  beskedUr = setTimeout(() => {
    beskedUr = null;
    if (!genindlaesTilNyUdgave()) genindlaesEfterBesked();
  }, vent);
}

// Svar: true, når siden genindlæses. fraKnap: nogen har lige trykket på «Hent ny udgave», så det sker også i «Mere», med en
// besked på skærmen og efter en opgivet genindlæsning. En timer holder den tilbage alligevel
function genindlaesTilNyUdgave(fraKnap = false) {
  if (!nyUdgaveKlar || (!fraKnap && (genindlaesOpgivet || !erStartskaerm()))) return false;
  if (!MED_SW && !navigator.onLine) return false; // intet er gemt på enheden: det ville give browserens fejlside
  if (genindlaeser) return true;
  // En kørende timer venter også, til nogen trykker «Stop»: efter en genindlæsning kræver alarmens lyd og skærmlåsen et
  // nyt tryk (browserens regel for lyd; ikke afprøvet på iPhone/iPad). Timer.gendan genskaber tiden, men ikke lyden, og
  // barnet venter måske på ovnen. En færdig timer ringer, og alarmen må ikke dø i en genindlæsning, heller ikke når den nye
  // udgave tager over lige efter, at appen er kommet frem (code review M2, v13b). Men kun i 60 s efter, at den er blevet
  // færdig: ellers holdt en færdig timer, som ingen kvitterede for, appen på den gamle udgave for altid (code review 2,
  // LAV, v14). Reglen står kun her og i Timer.holderOpdateringTilbage
  if (Timer.holderOpdateringTilbage()) return false;
  genindlaeser = true;
  // location.reload() er ikke øjeblikkelig, og imens står den gamle skærm: den må ikke kunne trykkes på (code review L2),
  // og tastaturlytteren nederst springer over den. Nødudgangen sættes før reload(), så den også gælder, hvis den fejler
  rod.inert = true;
  setTimeout(opgivGenindlaesning, GENINDLAES_MS);
  location.reload();
  return true;
}

// Nødudgang (v13-review, 19-11): genindlæsningen er ikke sket efter GENINDLAES_MS. Skærmen kan bruges igen, og forsiden
// tegnes uden at prøve igen med det samme (ellers låste den igen og igen). Næste forsøg er, når appen kommer frem igen
function opgivGenindlaesning() {
  genindlaeser = false;
  genindlaesOpgivet = true;
  rod.inert = false;
  Opdater.vis(null);
  vis();
}

// Forsiden viser grupper, denne udgave ikke kender: listen (netværk først) er nyere end koden (cache først). Spørg efter
// den nye udgave med det samme i stedet for at vente på, at appen kommer frem igen
function tjekNyUdgave() {
  if (!MED_SW || udgaveTjekket) return;
  udgaveTjekket = true;
  navigator.serviceWorker.ready.then(spoergEfterNyUdgave).catch(() => { /* ingen registrering: appen virker bare online */ });
}

// Spørger efter en ny sw.js. reg.update() afvises, når sw.js ikke kan hentes (serveren svarer ikke, eller svaret er ikke
// sw.js). Med net siger forsidens fod det til den voksne (v13-review, 19-11: før blev det slugt); uden net er det ventet og
// tavst. Lykkes den, uden at en ny udgave er på vej, er en gammel fejltekst forældet. Er en ny udgave på vej (installing),
// følger foelgInstallation den. Fejlede den allerførste installation, er registreringen tom, og så registreres der igen
function spoergEfterNyUdgave(reg) {
  planlaegSpoerg(Opdater.ROLIG_MS); // også når svaret aldrig kommer
  const spurgt = reg && (reg.active || reg.installing || reg.waiting) ? reg.update().then(() => reg) : tilmeld();
  return spurgt.then(async (r) => {
    foelgInstallation(r.installing);
    if (r.waiting) r.waiting.postMessage({ type: 'kog-tag-over' });
    if (r.installing || r.waiting || nyUdgaveKlar) return;
    if (await andenUdgaveStyrer()) nyUdgaveTogOver();
    else forsoegSlut('intet-nyt');
  }, () => forsoegSlut('fejl', navigator.onLine));
}

// Siden kører én udgave, men service workeren giver filer fra en anden: den nye tog over, uden at siden fik det at vide (fx
// mens den blev indlæst). Så ville «Fandt ingen nyere» være forkert, og siden blive på den gamle, til appen startes igen
async function andenUdgaveStyrer() {
  if (!navigator.serviceWorker.controller) return false;
  try {
    const m = /UDGAVE = '([^']+)'/.exec(await (await fetch('js/version.js')).text());
    return Boolean(m) && m[1] !== UDGAVE;
  } catch (e) {
    return false; // kan ikke afgøres: som før
  }
}

// Det næste spørgsmål af sig selv, som når appen kommer frem igen (kommerFrem). Er den skjult til den tid, sker det dér
function planlaegSpoerg(ms) {
  clearTimeout(spoergUr);
  spoergUr = setTimeout(() => {
    if (document.visibilityState === 'visible') kommerFrem(registrering);
  }, ms);
}

// Et forsøg er slut: 'hentet' (den nye udgave er installeret), 'intet-nyt' eller 'fejl'. Efter en fejl prøves igen efter 2, 5
// og 12 minutter, og det samme efter et tryk uden noget nyt: lige efter en udgivelse kan en CDN-kant give den gamle sw.js i
// op til 10 minutter, så «Fandt ingen nyere» følges op af sig selv. sigDet: den voksne skal se fejlen, også når ingen har trykket
function forsoegSlut(udfald, sigDet = false) {
  forsoegNr = udfald === 'fejl' || (udfald === 'intet-nyt' && trykket) ? forsoegNr + 1 : 0;
  planlaegSpoerg(Opdater.venteTid(forsoegNr));
  if (udfald !== 'fejl') saetUdgaveFejl(null);
  else if (sigDet) saetUdgaveFejl(klokken());
  if (Opdater.iGang()) {
    if (udfald === 'intet-nyt') Opdater.vis('ingenNyere');
    else if (udfald === 'fejl') Opdater.vis(!navigator.onLine ? 'net' : pladsMangler ? 'plads' : 'fejl');
  } else if (udfald !== 'hentet') Opdater.vis(null); // et gammelt svar på et tryk
  pladsMangler = false;
}

// «Hent ny udgave» (forsiden og voksendelens «Mere»). Rører hverken localStorage eller lydens cache: der spørges kun efter en ny
// sw.js, og er den nye udgave der allerede, genindlæses siden
function hentNyUdgave() {
  if (Opdater.iGang()) return;
  trykket = true;
  forsoegNr = 0;
  if (!MED_SW) nyUdgaveKlar = navigator.onLine; // uden service worker er en genindlæsning den nyeste udgave, men kun med net
  if (nyUdgaveKlar) startNyUdgave();
  else if (!navigator.onLine) Opdater.vis('net');
  else {
    Opdater.vis('leder');
    spoergEfterNyUdgave(registrering);
  }
}

// Efter et tryk er den nye udgave klar. En kørende timer holder den tilbage (genindlaesTilNyUdgave), og så siger linjen det
function startNyUdgave() {
  Opdater.vis(Timer.holderOpdateringTilbage() ? 'timer' : 'klar');
  genindlaesTilNyUdgave(true);
}

// Den nye udgave har taget over. Har nogen trykket på knappen, og står den der endnu, genindlæses med det samme; ellers kun på
// forsiden (erStartskaerm), så intet skifter midt i en ret
function nyUdgaveTogOver() {
  if (!nyUdgaveKlar) nyUdgaveKl = Date.now();
  nyUdgaveKlar = true;
  genindlaesOpgivet = false; // endnu en ny udgave: prøv igen
  if (Opdater.iGang() && Opdater.paaSkaermen()) { startNyUdgave(); return; }
  Opdater.vis(null);
  if (!genindlaesTilNyUdgave()) genindlaesEfterBesked();
}

// Til den voksne i sin egen linje under «Version …» i forsidens fod (.udgave-fejl er display: block i app.css; UI-review
// LAV, v13b). Kort, så den ikke fylder for børnene
const udgaveFejlTekst = () => (udgaveFejl ? tx('Ny udgave kunne ikke hentes kl.\u00a0{kl}', { kl: udgaveFejl }) : '');
const klokken = (d = new Date()) => String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');

// Sætter (eller fjerner, med null) fejlen. Kun linjens tekst skiftes: resten af skærmen tegnes ikke om under barnets finger
function saetUdgaveFejl(kl) {
  udgaveFejl = kl;
  Opdater.tegn();
}

// Følger én installation af en ny sw.js (code review M1). reg.update() er løst, så snart sw.js er hentet, så en
// installation, der fejler (en fil mangler, nettet falder ud midt i de mange filer), kan kun ses på arbejderens tilstand:
// den går til «redundant» uden at have været installeret. Den gamle udgave kører videre, og forsidens versionslinje siger
// det til den voksne; næste forsøg er efter 2 minutter (forsoegSlut), eller når appen kommer frem igen. Tavs ved første
// installation (siden er ikke styret og har allerede den nyeste kode) og uden net (det er ventet)
const fulgte = new WeakSet();
function foelgInstallation(arbejder) {
  if (!arbejder || fulgte.has(arbejder)) return;
  fulgte.add(arbejder);
  const opdatering = Boolean(navigator.serviceWorker.controller);
  let installeret = false;
  arbejder.addEventListener('statechange', () => {
    if (arbejder.state === 'redundant') {
      // En installeret udgave, der senere afløses af en nyere, er ikke en fejl
      if (!installeret) forsoegSlut('fejl', opdatering && navigator.onLine);
    } else if (arbejder.state !== 'installing' && !installeret) {
      installeret = true;
      forsoegSlut('hentet');
    }
  });
}

// Appen kommer frem igen. Har en ny udgave taget over, mens en timer kørte, og er timeren stoppet nu, genindlæses
// forsiden (code review L1: før skete der intet, før barnet forlod forsiden og kom tilbage). Ellers spørges der efter
// en ny sw.js. Uden net fejler det stille, og appen kører videre med den udgave, den har.
// En timer, også en færdig i de første 60 s, venter (genindlaesTilNyUdgave): er tiden gået, mens appen var skjult, har
// timerens egen visibilitychange lige startet alarmen, og den må ikke dø i en genindlæsning (v13-review, 19-11)
function kommerFrem(reg) {
  genindlaesOpgivet = false;
  if (genindlaesTilNyUdgave()) return;
  spoergEfterNyUdgave(reg);
}

// Alt om en ny udgave, startet én gang nederst i filen (code review L5: før to «if (MED_SW)»-blokke)
function startOpdatering() {
  if (!MED_SW) return;
  // Første installation tager også en side, der ikke var styret (clients.claim). Den har allerede den nyeste kode, så den
  // genindlæses ikke. Variablen følger hvert skift, så den næste nye udgave genkendes
  let styret = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    const varStyret = styret;
    styret = Boolean(navigator.serviceWorker.controller);
    if (varStyret) nyUdgaveTogOver();
    else if (Opdater.iGang()) forsoegSlut('intet-nyt');
  });
  // Hvor langt installationen er (meld i sw.js)
  navigator.serviceWorker.addEventListener('message', (e) => {
    const d = e.data;
    if (!d || d.type !== 'kog-opdatering') return;
    if (d.fejl === 'plads') pladsMangler = true;
    else Opdater.fremgang(d.faerdig, d.alle);
  });
  window.addEventListener('online', () => {
    if (document.visibilityState === 'visible') spoergEfterNyUdgave(registrering);
  });
  window.addEventListener('load', () => {
    tilmeld().then((reg) => {
      planlaegSpoerg(Opdater.ROLIG_MS);
      // Med forsoegNr er de hurtige forsøg i gang, og de når selv forbi de 12 minutter
      setTimeout(() => { if (!forsoegNr && document.visibilityState === 'visible') kommerFrem(registrering); }, Opdater.START_MS);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') kommerFrem(reg);
      });
      // Siden kommer tilbage fra browserens bfcache (code review L3). Den første pageshow er siden, der lige er indlæst.
      // Hvilken af de to iOS sender, når en app på hjemmeskærmen hentes frem, er ikke afprøvet på iPhone/iPad
      window.addEventListener('pageshow', (e) => {
        if (e.persisted) kommerFrem(reg);
      });
    }).catch(() => { /* uden service worker virker appen bare kun online */ });
  });
}

// Registrerer sw.js og følger dens installationer: en, der allerede var i gang, og hver ny (updatefound)
function tilmeld() {
  return navigator.serviceWorker.register('sw.js', { scope: './' }).then((reg) => {
    foelgInstallation(reg.installing);
    if (reg !== registrering) reg.addEventListener('updatefound', () => foelgInstallation(reg.installing));
    registrering = reg;
    return reg;
  });
}

// Mens siden genindlæses, står den gamle skærm, og dens tastatur må ikke skifte adresse (rod.inert stopper kun tryk)
document.addEventListener('keydown', (e) => {
  if (genindlaeser || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
  if (S.tastatur) S.tastatur(e);
});

async function indlaes() {
  const sp = sprog();
  S.indexFejl = null;
  if (!S.ids) vis();
  try {
    const ix = await hentIndex(sp);
    if (sp !== sprog()) return; // sproget skiftede undervejs (js/voksen-del.js): det nye indlaes() tegner
    S.grupper = ix.grupper;
    S.ids = ix.ids;
  } catch (e) {
    if (sp !== sprog()) return;
    S.indexFejl = e;
    S.ids = null;
    vis();
    return;
  }
  await Promise.all(S.ids.filter((id) => !(S.retter.get(id) && !(S.retter.get(id) instanceof Error))).map(async (id) => {
    try {
      const m = await hentRet(id, sp);
      if (sp === sprog()) S.retter.set(id, m);
    } catch (e) {
      if (sp === sprog()) S.retter.set(id, e);
    }
  }));
  if (sp !== sprog()) return;
  S.vistHash = null; // skærmen skifter fra «Henter …» til indholdet: tegn igen, og flyt fokus til overskriften
  vis();
}

// De voksnes skærm (kog-enhed-v1, startAdresse i js/voksen-del.js): en start uden dybt link går til voksendelens forside.
// Før første vis(), så børnenes forside ikke tegnes først, og med history.replaceState (intet ekstra punkt i historikken)
// Sproget (kog-enhed-v1) sættes før første vis(), så intet tegnes på det forkerte sprog. Dansk, når intet er gemt
saetSprog(Lager.hentEnhed().sprog);
sideSprog(htmlLang());
const startHash = VoksenDel.startAdresse(location.hash, Lager.hentEnhed());
if (startHash) history.replaceState(null, '', startHash);
Ugeplan.init({ S, knap, klik, billede, lynMaerke, lynTekst, topbar, statusSkaerm, naviger, annoncer, indlaes, vis, huskFra,
  voksne: (hash) => VoksenDel.aabn(hash), fraVoksne: () => VoksenDel.fraVoksne() });
// Er intet sket så længe efter et tryk (nettet hænger), følges der op som efter en fejl
Opdater.init({ annoncer, fejlTekst: udgaveFejlTekst, stilstand: () => forsoegSlut('fejl') });
VoksenDel.init({ hentNyUdgave, S, knap, klik, billede, lynMaerke, lynTekst, topbar, statusSkaerm, naviger, annoncer, indlaes, vis, visSkaerm, huskFra });
Trinkort.init({ S, knap, klik, billede, SPAERRE_MS });
Timer.gendan();
Tale.hentLydListe();
indlaes();
startOpdatering();
