// ugeplan.js — skærmene til ugeplanen og indkøbslisten (docs/ugeplan-plan.md, afsnit 1-3):
//   #/hent/<kode>  telefonen: gemmer listen fra linket og skifter adressen til #/indkoeb (history.replaceState)
//   #/indkoeb      telefonen: listen, der krydses af i butikken. Er den tom, kan linket sættes ind i et felt. Har listens
//                  link en anden plan end enhedens, står kortet «Brug som ugeplan» øverst (brugKort → #/voksen/brug/<kode>,
//                  hvor js/voksen-del.js viser ugen og gemmer den med brugLink; bud 3)
//   #/uge          gammel adresse: js/voksen-del.js sender den videre til #/voksen (voksendelens forside er ugeplanen),
//                  og #/uge/dag/<n> til #/voksen/dag/<n> (vælg en ret til dagen). Her står ugens dage og arket under en
//                  dag (ugeIndhold), handlingerne under «Mere» (ugeHandlinger: Send til telefon, på de voksnes skærm
//                  Send til iPad'en, Del som tekst, Print,
//                  Ny uge) og saetDag. Det hele ligger bag voksendelens lås (laasFor), #/uge/vaelg ikke
//   #/uge/vaelg    iPad: børnene vælger med dyrene, billederne og stemmen (hvem → ret → dag) blandt ugens udvalg fra
//                  voksendelen (favoritterne og nye retter, højst 12, når der intet udvalg er: retterTilBoern)
// Koden i linket kommer udefra. Den går kun gennem afkod() i js/plankode.js, og intet fra adressen kommer i DOM'en: fejlene
// er faste tekster, og listen gemmes med den genskrevne kode. Lageret røres kun gennem js/lager.js, og al tekst sættes
// som tekst (js/dom.js). app.js ejer ruterne og tilstanden (S) og giver sine hjælpere med init().
import { el, ikon, ledLinje, printLink, retNavn } from './dom.js';
import * as Lager from './lager.js';
import { afkod, kod, kodeFraTekst, ukendtTekst, ugeFraLink, BESKED_UGYLDIG, BESKED_NYERE, BESKED_GAMMEL, GAMMEL_TEKST } from './plankode.js';
import { saml, grupper, tekst as listeTekst, manglerTekst, holdSammen } from './indkoeb.js';
import { DYR, grafikIngrediens, grafikRet, grafikDyr } from './katalog.js';
import { ugeNr, dagDato, planMandag, ugenErGaaet, DAGE, dagNavn, dagLille } from './tid.js';
import { tx, dansk, kunDansk, retLang } from './sprog.js';
import { minutterTekst, utenBloede } from './tekst.js';
import { holdKnap } from './hold.js';
import { maerkerFor, MAERKER } from './maerker.js';
import { knivtrin } from './model.js';
import { valgt as udgaveAf } from './groent.js';
import { blandet } from './grupper.js';
import { visAdresse, harTalportioner } from './vis.js';
import { portionerTekst } from './skaler.js';
import * as Tale from './tale.js';
import * as R from './replikker.js';

// app.js: { S, knap, klik, billede, lynMaerke, lynTekst, topbar, statusSkaerm, naviger, annoncer, indlaes, vis, huskFra,
// voksne, fraVoksne }. voksne(hash) låser voksendelen op og går til hash, og fraVoksne() siger, om listen er åbnet fra
// voksendelens forside (js/voksen-del.js)
let K = null;
export function init(k) {
  K = k;
  // En anden fane har ændret indkøbslisten: listen, der står fremme her, tegnes igen ud fra lageret (code review U1, 23-10)
  Lager.vedListeAendring(() => {
    if (rute(location.hash)?.side === 'indkoeb') K.vis();
  });
}

// Ruterne. «kode» er resten af adressen efter «#/hent/», som den står: den afkodes ikke (afkod afviser «%» og alt andet,
// der ikke passer præcis)
export function rute(hash) {
  const raa = hash.replace(/^#\/?/, '');
  if (raa === 'hent' || raa.startsWith('hent/')) return { uge: true, side: 'hent', kode: raa.slice(5) };
  if (raa === 'indkoeb') return { uge: true, side: 'indkoeb' };
  if (raa === 'uge') return { uge: true, side: 'oversigt' };
  const dag = /^uge\/dag\/([1-7])$/.exec(raa);
  if (dag) return { uge: true, side: 'dag', i: Number(dag[1]) - 1 };
  // Dyret og retten tjekkes først i vaelgSkaerm (DYR og index.json): her kun, at de ligner et id
  const v = /^uge\/vaelg(?:\/([a-z]+)(?:\/([a-z0-9-]+))?)?$/.exec(raa);
  if (v) return { uge: true, side: 'vaelg', dyr: v[1] || null, ret: v[2] || null };
  if (raa.startsWith('uge/')) return { uge: true, side: 'oversigt' };
  return null;
}

let sidsteSide = null;
export function skaerm(r) {
  if (r.side !== 'indkoeb') K.S.listeBesked = null;
  if (r.side !== 'vaelg') barnFejl = false;
  // Beskederne under oversigtens knapper («Linket er kopieret») hører til den skærm, de kom på
  if (r.side !== sidsteSide) oversigtBesked = null;
  sidsteSide = r.side;
  // #/uge og #/uge/dag/<n> når aldrig hertil: js/voksen-del.js sender dem videre til #/voksen og #/voksen/dag/<n>
  // (nyAdresse), før app.js spørger her
  if (r.side === 'hent') return hentSkaerm(r.kode);
  if (r.side === 'vaelg') return vaelgSkaerm(r);
  return indkoebSkaerm();
}

// ---------- Fælles ----------

// Opskrifterne er hentet (også dem, der fejlede): først da kan et link læses og en liste regnes ud
const klar = () => Boolean(K.S.ids) && K.S.ids.every((id) => K.S.retter.has(id));
// «Mere grønt i maden» fra voksendelen (js/groent.js): er den slået til på denne enhed, viser og regner ugeplanen med
// retten med halvt kød og halvt røde linser (navnet er det samme, prisen, grønt og varerne er dens egne), og linket til
// telefonen siger det. Telefonen bruger linkets valg, ikke sit eget (hentSkaerm)
const mereGroent = () => Boolean(K.S.ids) && Lager.mereGroentPaa(K.S.ids);
// Retten i den udgave, groen siger (som standard denne enheds valg), eller null, når den ikke er hentet
const model = (id, groen = mereGroent()) => {
  const m = K.S.retter.get(id);
  return m && !(m instanceof Error) ? udgaveAf(m, groen) : null;
};

const henter = (titel) => K.statusSkaerm({ titel, laeser: true });

function hentFejl() {
  return K.statusSkaerm({
    titel: tx('Opskrifterne kunne ikke hentes'),
    tekst: tx('Listen regnes ud fra ugens opskrifter. Tjek internetforbindelsen, og prøv igen.'),
    handling: el('div', { class: 'status-knapper' },
      K.knap(tx('Prøv igen'), { klasse: 'primaer', ikonNavn: 'igen', onclick: () => {
        for (const [id, m] of K.S.retter) if (m instanceof Error) K.S.retter.delete(id);
        K.vis(); // «Henter …», mens de hentes igen
        K.indlaes();
      } })),
  });
}

// Nødudgangen: en hjemmeskærm-app deler ikke lager med Safari, så linket kan sættes ind her (afsnit 2, vej a2).
// Det, der skrives i feltet, vises aldrig: koden går gennem afkod, og kun den genskrevne kode kommer i adressen.
// Som standard telefonens felt til listen (#/hent/<kode>); planForm er samme felt til ugeplanen under «Mere» (bud 3),
// med sin egen hjælpetekst og en almindelig knap (review U-L6 og U-L7, 24-11: den gule knap fyldte 456 px på iPad'en)
const LINK_HJAELP = dansk('Hold fingeren på linket i beskeden, vælg Kopiér, og sæt det ind her.');
function linkForm({ id = 'link', navn = tx('Sæt linket ind'), hjaelp = tx(LINK_HJAELP), knapTekst = tx('Hent listen'), ikonNavn = 'kurv', primaer = true,
  til = '#/hent/' } = {}) {
  const felt = el('input', {
    id: id + '-felt', class: 'link-felt', type: 'text', inputmode: 'url', autocomplete: 'off', autocapitalize: 'none',
    autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'go', maxlength: '2000', 'aria-describedby': id + '-hjaelp ' + id + '-fejl',
  });
  const fejl = el('p', { id: id + '-fejl', class: 'felt-fejl', role: 'alert' });
  const form = el('form', { class: 'link-form', novalidate: true },
    el('label', { for: id + '-felt', class: 'felt-navn', tekst: navn }),
    el('p', { id: id + '-hjaelp', class: 'felt-hjaelp', tekst: hjaelp }),
    el('div', { class: 'link-raekke' }, felt,
      el('button', { type: 'submit', class: primaer ? 'knap primaer link-knap' : 'knap link-knap' }, ikon(ikonNavn), el('span', { tekst: knapTekst }))),
    fejl);
  const siger = (tekst) => {
    fejl.textContent = tekst;
    felt.setAttribute('aria-invalid', 'true');
    felt.focus();
  };
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const kode = kodeFraTekst(felt.value);
    if (!kode) { siger(tx('Feltet er tomt. Sæt hele linket fra beskeden ind.')); return; }
    if (!K.S.ids) { siger(tx('Opskrifterne er ikke hentet endnu. Vent et øjeblik, og prøv igen.')); return; }
    const r = afkod(kode, { retter: K.S.ids, idag: new Date() });
    if (!r.ok) {
      if (r.fejl === 'nyere') siger(tx(BESKED_NYERE));
      else if (r.fejl === 'gammel') siger(tx(BESKED_GAMMEL) + ' ' + tx('Lav en ny ugeplan, og send linket igen.'));
      else siger(tx(BESKED_UGYLDIG) + ' ' + tx('Tjek, at hele linket kom med.'));
      return;
    }
    K.naviger(til + r.kode);
  });
  return form;
}

// «Mere» → «Hent en ugeplan fra et link» (docs/v16-to-skaerme.md, bud 3): iPad'ens vej, når Tumbi ligger på
// hjemmeskærmen. Koden går til #/voksen/brug/<kode>, der viser ugen, før den bliver ugeplanen
export const planForm = () => linkForm({ id: 'plan-link', navn: tx('Hent en ugeplan fra et link'),
  hjaelp: tx('Sæt linket ind, som du kopierede i Safari eller fra en besked.'), knapTekst: tx('Hent'), ikonNavn: 'kalender', primaer: false,
  til: '#/voksen/brug/' });

// ---------- #/hent/<kode> ----------

let vent = null; // { kode, ny, ukendte }: et nyt link, mens telefonen har en anden liste («Erstat listen?»)
let gemFejlet = null; // koden, hvis liste ikke kunne gemmes efter «Erstat listen»

function tilListe(ukendte) {
  vent = null;
  K.S.listeBesked = ukendte ? ukendtTekst(ukendte) + '. ' + tx('Den er måske fjernet fra kogebogen.') : null;
  history.replaceState(null, '', '#/indkoeb');
}

// Knappen væk fra listens statusskærme: «Til ugeplanen», når listen er åbnet med boblen på voksendelens forside (som
// listeTopbar), ellers huset til børnenes forside, der lukker låsen (tillæg til review U2, 17-11)
const videreKnap = () => (K.fraVoksne?.()
  ? K.knap(tx('Til ugeplanen'), { ikonNavn: 'kalender', onclick: () => K.naviger('#/voksen') })
  : K.knap(tx('Til forsiden'), { ikonNavn: 'hjem', onclick: () => K.naviger('#/') }));

// Et link til en uge mere end 8 uger tilbage er ikke skåret over: den voksne laver en ny plan (code review U4, 23-10)
function linkFejl(fejl) {
  const [besked, tekst] = {
    nyere: [tx(BESKED_NYERE), tx('Telefonen har en ældre udgave af Tumbi Køkken. Genindlæs siden, og åbn linket igen.')],
    gammel: [tx(BESKED_GAMMEL), tx(GAMMEL_TEKST)],
  }[fejl] || [tx(BESKED_UGYLDIG), tx('Måske er linket skåret over i beskeden. Send det igen, eller sæt hele linket ind herunder.')];
  return K.statusSkaerm({
    titel: besked.replace(/\.$/, ''),
    tekst,
    handling: el('div', { class: 'status-handling' }, linkForm(),
      videreKnap()),
  });
}

// «Prøv igen» genindlæser siden: en app på hjemmeskærmen har ingen genindlæs-knap, så «Genindlæs siden» kunne ikke
// gøres (review K11, 17-11; samme knap som favoritterne i app.js)
const proevIgen = (foer = null) => K.knap(tx('Prøv igen'), { klasse: 'primaer', ikonNavn: 'igen', onclick: () => {
  if (foer) foer();
  location.reload();
} });

const nyereListe = () => K.statusSkaerm({
  titel: tx('Listen er lavet med en nyere udgave'),
  tekst: tx('Telefonen har en ældre udgave af Tumbi Køkken, som ikke må skrive i listen. Tryk på «Prøv igen», så henter telefonen den nye udgave.'),
  handling: el('div', { class: 'status-knapper' }, proevIgen(), videreKnap()),
});

// Overskriften på listen uden varer. «endnu» hænger på ordet før, så det ikke står alene på tredje linje på 360 px
// (review V14, 17-11)
const INGEN_LISTE = dansk('Der er ingen indkøbsliste\u00a0endnu');

const gemFejl = () => K.statusSkaerm({
  titel: tx('Listen kunne ikke gemmes på telefonen'),
  tekst: tx('Måske er privat browsing slået til, eller telefonen er fuld. Slå privat browsing fra, og åbn linket igen.'),
  handling: videreKnap(),
});

function hentSkaerm(kode) {
  if (K.S.indexFejl) return hentFejl();
  if (!klar()) return henter(tx('Henter indkøbslisten …'));
  // En app, der pakker linket ind (mail, beskeder), kan kode ~ som %7E. Det er det samme link (~ er et ureserveret tegn,
  // RFC 3986), så det laves om som i feltet (kodeFraTekst). afkod tjekker stadig resten (code review F6, 23-10)
  const r = afkod(kode.replace(/%7e/gi, '~'), { retter: K.S.ids, idag: new Date() });
  if (!r.ok) return linkFejl(r.fejl);
  if (gemFejlet === r.kode) { gemFejlet = null; return gemFejl(); }
  // Varerne regnes ud nu og gemmes (et øjebliksbillede, afsnit 3). Kunne en af ugens retter ikke hentes, gemmes intet:
  // ellers manglede dens varer på listen uden at nogen opdagede det
  let ukendte = r.ukendte;
  const valg = [];
  for (const d of r.dage) {
    if (!d) continue;
    if (K.S.retter.get(d.ret) instanceof Error) return hentFejl();
    const m = model(d.ret, r.mereGroent);
    if (!m || !m.uge) { ukendte++; continue; }
    valg.push({ ret: { tumbi: m.uge.tumbi }, n: d.n });
  }
  if (!valg.length) {
    return K.statusSkaerm({
      titel: tx('Der er ingen retter i ugeplanen'),
      tekst: (ukendte ? ukendtTekst(ukendte) + '. ' : '') + tx('Vælg retter i ugeplanen, og send linket igen.'),
      handling: videreKnap(),
    });
  }
  const ny = { kode: r.kode, uge: r.uge, varer: saml(valg), koebt: [], harVi: [], hentet: Date.now() };
  const gl = Lager.hentListe();
  if (gl.laast) return nyereListe();
  // Samme link igen: listen og afkrydsningerne bliver, som de er
  if (gl.kode === ny.kode) { tilListe(ukendte); return indkoebSkaerm(); }
  if (gl.varer.length) { vent = { kode: ny.kode, ny, ukendte }; return erstatSkaerm(gl, ny); }
  if (!Lager.gemListe(ny)) return gemFejl();
  tilListe(ukendte);
  return indkoebSkaerm();
}

// Telefonen har allerede en liste: den erstattes kun, når man siger det (man kan stå midt i butikken).
// «uge 44» har et hårdt mellemrum: på 360 px stod «44» alene på knappens anden linje (UI-review 2, 23-10)
function erstatSkaerm(gl, ny) {
  const glUge = gl.uge ? tx('uge\u00a0{nr}', { nr: ugeNr(gl.uge) }) : tx('den gamle uge');
  const tal = optaelling(grupper(gl.varer), new Set(gl.koebt), new Set(gl.harVi));
  // Hver uges nummer står én gang: før stod den gamle uge både i overskriften og på «Behold», og med et nyt link til samme
  // uge stod «uge 45» tre steder (UI-review 27-10)
  const nyUge = gl.uge && gl.uge === ny.uge ? tx('Det nye link er en ny liste til samme uge.') : tx('Det nye link er til uge\u00a0{nr}.', { nr: ugeNr(ny.uge) });
  return K.statusSkaerm({
    titel: tx('Erstat listen for {uge}?', { uge: glUge }),
    tekst: nyUge + ' ' + tx('På listen, der er på telefonen nu, er {koebt} af {ialt} købt.', { koebt: tal.koebt, ialt: tal.ialt }),
    handling: el('div', { class: 'status-knapper' },
      // Pilen rundt, ikke kurven: kurven betyder «hent», og Erstat sletter fluebenene på den gamle liste. Erstat er stadig
      // den gule knap, fordi et nyt link næsten altid sendes for at få den nye uges liste (UI-review V9, 23-10)
      K.knap(tx('Erstat listen'), { klasse: 'primaer', ikonNavn: 'igen', onclick: () => {
        const v = vent;
        if (!v) return;
        if (!Lager.gemListe(v.ny)) {
          gemFejlet = v.kode;
          K.vis();
          document.querySelector('main h1')?.focus();
          return;
        }
        tilListe(v.ukendte);
        K.vis();
      } }),
      K.knap(tx('Behold den gamle liste'), { onclick: () => { tilListe(0); K.vis(); } })),
  });
}

// ---------- #/indkoeb ----------

// Listens top: huset til børnenes forside, eller «Til ugeplanen», når listen er åbnet med boblen på voksendelens forside,
// og låsen stadig er åben (fraVoksne i js/voksen-del.js, review U2, 16-11)
const listeTopbar = () => (K.fraVoksne?.()
  ? K.topbar(null, '#/voksen', { tekst: tx('Til ugeplanen'), label: tx('Til ugeplanen') })
  : K.topbar());

// Varerne, der skal købes (ikke basisvarerne og ikke «Har vi»), og hvor mange af dem, der er købt
function optaelling(afd, koebt, harVi) {
  const ids = afd.filter((g) => g.afd !== 'basis').flatMap((g) => g.varer.map((v) => v.id)).filter((id) => !harVi.has(id));
  return { koebt: ids.filter((id) => koebt.has(id)).length, ialt: ids.length };
}

function indkoebSkaerm() {
  const liste = Lager.hentListe();
  if (liste.laast) return nyereListe();
  if (!liste.varer.length) {
    // Åbnet med boblen på voksendelens forside: ugeplanen kunne ikke blive til et link (en plan fra en nyere udgave, eller
    // en uge mere end 8 uger væk). Teksten er til den voksne ved ugeplanen. Feltet «Sæt linket ind» er til telefonen og
    // står ikke her (review K11, 17-11). «Prøv igen» genindlæser på #/voksen: låsen ligger kun i hukommelsen, så en
    // genindlæsning på #/indkoeb ville vise telefonens skærm med feltet. Holdet åbner så ugeplanen igen
    if (K.fraVoksne?.()) {
      return K.statusSkaerm({
        titel: tx(INGEN_LISTE),
        tekst: tx('Listen laves af ugeplanen, men den kunne ikke læses her. Tryk på «Prøv igen», så hentes den nyeste udgave. Er ugen mere end 8 uger væk, så hold «Ny uge» under «Mere» for at tømme planen.'),
        handling: el('div', { class: 'status-knapper' }, proevIgen(() => history.replaceState(null, '', '#/voksen')), videreKnap()),
      });
    }
    return K.statusSkaerm({
      titel: tx(INGEN_LISTE),
      tekst: tx('Tryk på linket i beskeden, så kommer listen her. Er Tumbi Køkken lagt på hjemmeskærmen, så kopiér linket, og sæt det ind herunder.'),
      handling: el('div', { class: 'status-handling' }, linkForm(),
        videreKnap()),
    });
  }
  return listeSkaerm(liste);
}

// Rækkernes placering før en ændring, så de kan glide på plads bagefter (en købt vare glider ned). Uden bevægelse ved
// «mindre bevægelse»
function placeringer(beholder) {
  return new Map([...beholder.querySelectorAll('[data-vare]')].map((e) => [e.dataset.vare, e.getBoundingClientRect().top]));
}
function glid(beholder, foer) {
  if (!foer.size || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  for (const e of beholder.querySelectorAll('[data-vare]')) {
    const top = foer.get(e.dataset.vare);
    if (top === undefined || typeof e.animate !== 'function') continue;
    const dy = top - e.getBoundingClientRect().top;
    if (Math.abs(dy) > 1) e.animate([{ transform: 'translateY(' + dy + 'px)' }, { transform: 'none' }], { duration: 240, easing: 'ease-out' });
  }
}

function listeSkaerm(liste) {
  const alle = grupper(liste.varer);
  const afdelinger = alle.filter((g) => g.afd !== 'basis');
  const basis = alle.find((g) => g.afd === 'basis');
  const st = { koebt: new Set(liste.koebt), harVi: new Set(liste.harVi), basisAaben: false };
  const tal = el('p', { class: 'liste-tal' });
  const fyld = el('span', { class: 'liste-maaler-fyld' });
  const krop = el('div', { class: 'liste-krop' });
  const advarsel = el('p', { class: 'liste-advarsel', role: 'alert', hidden: true,
    tekst: tx('Telefonen kunne ikke gemme afkrydsningen. Den er væk, når siden lukkes.') });
  // Et hurtigt dobbelttryk må ikke ramme varen, der glider op på den købte vares plads
  let spaerTil = 0;
  const spaer = (fn) => () => {
    if (performance.now() < spaerTil) return;
    spaerTil = performance.now() + 350;
    fn();
  };

  // Hvert tryk retter ét id i det, der er gemt nu, og gemmer begge felter i ét kald: en anden fane med samme liste kan
  // have krydset af imens. Er listen erstattet (eller låst) dér, tegnes den nye i stedet (code review U1, 23-10).
  // Kunne lageret ikke skrive sidst, er hukommelsen nyere end lageret og bruges i stedet. Svar: false, når skærmen er tegnet om
  let ikkeGemt = false;
  function aendr(fn) {
    const nu = Lager.hentListe();
    if (nu.laast || nu.kode !== liste.kode) {
      K.vis();
      document.querySelector('main h1')?.focus({ preventScroll: true });
      return false;
    }
    if (!ikkeGemt) Object.assign(st, { koebt: new Set(nu.koebt), harVi: new Set(nu.harVi) });
    fn();
    ikkeGemt = !Lager.gemListe({ koebt: [...st.koebt], harVi: [...st.harVi] });
    advarsel.hidden = !ikkeGemt;
    return true;
  }


  function vareKnap(v) {
    const koebt = st.koebt.has(v.id);
    const b = el('button', { type: 'button', class: 'vare', 'aria-pressed': String(koebt) },
      el('span', { class: 'vare-tjek', 'aria-hidden': 'true' }, ikon('tjek')),
      K.billede(grafikIngrediens(v.ikon), '', 'vare-ikon'),
      el('span', { class: 'vare-tekst' },
        el('span', { class: 'vare-navn', tekst: v.navn }),
        v.maengde ? el('span', { class: 'vare-maengde', tekst: holdSammen(v.maengde) }) : null));
    // Trykket gør det, knappen viser (koebt fra tegningen), ikke det modsatte af lageret: en fane, der ikke er tegnet om
    // efter en afkrydsning i en anden fane, må ikke fjerne den (code review F1, 23-10)
    b.addEventListener('click', spaer(() => {
      if (!aendr(() => { if (koebt) st.koebt.delete(v.id); else st.koebt.add(v.id); })) return;
      tegn(v.id, '.vare');
      const t = optaelling(alle, st.koebt, st.harVi);
      K.annoncer((st.koebt.has(v.id) ? tx('Købt: {navn}.', { navn: utenBloede(v.navn) }) : tx('Ikke købt: {navn}.', { navn: utenBloede(v.navn) }))
        + ' ' + tx('{koebt} af {ialt} købt.', { koebt: t.koebt, ialt: t.ialt }));
    }));
    return b;
  }

  function flytKnap(v, harVi) {
    const tekst = harVi ? tx('Skal købes') : tx('Har vi');
    return K.knap(tekst, { klasse: 'har-vi', label: tekst + ': ' + utenBloede(v.navn), onclick: spaer(() => {
      if (!aendr(() => { if (harVi) st.harVi.delete(v.id); else { st.harVi.add(v.id); st.koebt.delete(v.id); } })) return;
      tegn(v.id, '.har-vi');
      K.annoncer(harVi ? tx('{navn} skal købes.', { navn: utenBloede(v.navn) }) : tx('{navn} står under «Har vi allerede».', { navn: utenBloede(v.navn) }));
    }) });
  }

  // En afdeling: varerne, der mangler, først, og de købte nederst (overstreget)
  function afdeling(g) {
    const varer = g.varer.filter((v) => !st.harVi.has(v.id));
    if (!varer.length) return null;
    const orden = [...varer.filter((v) => !st.koebt.has(v.id)), ...varer.filter((v) => st.koebt.has(v.id))];
    return el('section', { class: 'afd', 'aria-labelledby': 'afd-' + g.afd },
      el('h2', { id: 'afd-' + g.afd, tekst: g.navn }),
      el('ul', { class: 'varer' }, orden.map((v) => el('li', { 'data-vare': v.id, class: st.koebt.has(v.id) ? 'koebt' : null },
        vareKnap(v), st.koebt.has(v.id) ? null : flytKnap(v, false)))));
  }

  function harViAfsnit() {
    const varer = afdelinger.flatMap((g) => g.varer).filter((v) => st.harVi.has(v.id));
    if (!varer.length) return null;
    return el('section', { class: 'afd har-vi-afd', 'aria-labelledby': 'afd-har-vi' },
      el('h2', { id: 'afd-har-vi', tekst: tx('Har vi allerede') }),
      el('ul', { class: 'varer' }, varer.map((v) => el('li', { 'data-vare': v.id },
        el('span', { class: 'vare vare-stille' },
          K.billede(grafikIngrediens(v.ikon), '', 'vare-ikon'),
          el('span', { class: 'vare-tekst' }, el('span', { class: 'vare-navn', tekst: v.navn }),
            v.maengde ? el('span', { class: 'vare-maengde', tekst: holdSammen(v.maengde) }) : null)),
        flytKnap(v, true)))));
  }

  // Salt, peber, olie og krydderier: lukket, uden for optællingen (afsnit 1)
  function basisBlok() {
    if (!basis) return null;
    const d = el('details', { class: 'tjek-basis', open: st.basisAaben },
      el('summary', {}, ikon('naeste', 'ikon pil'), el('span', { tekst: basis.navn + ' (' + basis.varer.length + ')' })),
      el('ul', { class: 'basis-varer' }, basis.varer.map((v) => el('li', {},
        K.billede(grafikIngrediens(v.ikon), '', 'vare-ikon'), el('span', { tekst: v.navn })))));
    d.addEventListener('toggle', () => { st.basisAaben = d.open; });
    return d;
  }

  // Ugens retter med links til opskrifterne. Koden er gemt af appen selv (renset i lager.js), men afkodes alligevel
  // strengt; er listen ældre end 8 uger, eller er opskrifterne ikke hentet, står afsnittet ikke der
  function retter() {
    if (!liste.kode || !K.S.ids) return null;
    const r = afkod(liste.kode, { retter: K.S.ids, idag: new Date() });
    if (!r.ok) return null;
    const links = r.dage.map((d, i) => {
      const m = d && model(d.ret, r.mereGroent);
      if (!m || !m.uge) return null;
      // Retten åbnes i linkets udgave (med «/groen»), ikke telefonens egen: ellers viste retten alt kødet og ingen linser,
      // mens listen havde linserne (code review kode-2). Rettens pil fører tilbage til listen
      // tabindex: Safari springer et link uden tabindex over med Tab (review R5, 15-11, som F2)
      return el('li', {}, el('a', { class: 'ret-link', href: '#/ret/' + m.id + (m.erGroen ? '/groen' : ''), tabindex: '0', onclick: () => K.huskFra(m.id) },
        K.billede(grafikRet(m.id), '', 'ret-link-billede'),
        el('span', { class: 'vare-tekst' },
          el('span', { class: 'vare-navn', lang: retLang(m), tekst: m.navn }),
          ledLinje('span', { class: 'vare-maengde' }, [dagNavn(i) + ' ' + dagDato(r.uge, i), d.n + ' ' + tx('pers.'), kunDansk(m)]))));
    }).filter(Boolean);
    if (!links.length) return null;
    return el('section', { class: 'afd', 'aria-labelledby': 'afd-retter' },
      el('h2', { id: 'afd-retter', tekst: tx('Ugens retter') }),
      el('ul', { class: 'varer ret-links' }, links));
  }

  // fokus: varen og knappen, der blev trykket på, så fokus følger varen, når den flytter sig
  function tegn(fokusVare, fokusSel) {
    const foer = placeringer(krop);
    const t = optaelling(alle, st.koebt, st.harVi);
    tal.textContent = tx('{koebt} af {ialt} købt', { koebt: t.koebt, ialt: t.ialt });
    fyld.style.setProperty('--andel', String(t.ialt ? t.koebt / t.ialt : 0));
    krop.replaceChildren(...[...afdelinger.map(afdeling), harViAfsnit(), basisBlok(), retter()].filter(Boolean));
    glid(krop, foer);
    if (fokusVare) {
      const li = krop.querySelector('[data-vare="' + fokusVare + '"]');
      const b = li && (li.querySelector(fokusSel) || li.querySelector('button'));
      if (b) b.focus({ preventScroll: true });
    }
  }
  tegn();

  return el('main', { class: 'skaerm indkoeb' },
    listeTopbar(),
    el('div', { class: 'liste' },
      el('header', { class: 'liste-hoved' },
        el('h1', { tabindex: '-1', tekst: tx('Indkøbsliste') }),
        el('p', { class: 'liste-uge', tekst: liste.uge ? tx('Uge {nr}', { nr: ugeNr(liste.uge) }) : '' })),
      el('div', { class: 'liste-status' }, tal, el('span', { class: 'liste-maaler', 'aria-hidden': 'true' }, fyld)),
      brugKort(liste),
      K.S.listeBesked ? el('p', { class: 'liste-besked', role: 'status', tekst: K.S.listeBesked }) : null,
      advarsel,
      krop));
}

// Bud 3: listen er hentet med et link til en anden ugeplan end den her. Kortet under overskriften er vejen til at bruge
// linket som ugeplan (#/voksen/brug/<kode> ligger bag låsen, så holdet kommer selv, når den er lukket). Intet kort, når
// planen allerede er den samme, linket ingen retter har, planen ikke kan skrives her (en nyere udgave), opskrifterne ikke
// er hentet endnu, eller listen er åbnet fra denne enheds egen ugeplan (boblen på voksendelens forside)
function brugKort(liste) {
  if (!liste.kode || K.fraVoksne?.()) return null;
  const l = laesLink(liste.kode);
  if (!l || !l.ok || l.samme || l.tom) return null;
  return el('div', { class: 'brug-kort' },
    el('p', { tekst: tx('Linket har en anden ugeplan end ugeplanen på denne skærm.') }),
    K.knap(tx('Brug som ugeplan'), { klasse: 'lille', ikonNavn: 'kalender', onclick: () => K.naviger('#/voksen/brug/' + l.kode) }));
}

// ---------- Ugeplanen: fælles for den voksne og barnet ----------

const dyrNavn = (af) => (Object.hasOwn(DYR, af) ? DYR[af].split(',')[0] : '');
// Børnenes valg: retterne i grupperne (på engelsk kun de oversatte). K.S.ids er alle retter, også dem uden en oversættelse
const iPlanen = () => {
  const groen = mereGroent();
  return K.S.grupper.flatMap((g) => g.retter).map((id) => model(id, groen)).filter((m) => m && m.uge);
};
// Prisen for de valgte portioner (opskriftens pris er for hele retten)
const prisFor = (m, n) => (m.uge.prisKr * n) / m.uge.portioner;
// «2 knivtrin» eller «ingen kniv»: tælles af knivtrin i js/model.js, som mærket «ingen kniv» (js/maerker.js) og filteret
// «Mindst kniv først» også bruger, så de aldrig er uenige. Også dåseåbneren med voksen-kniv tæller (Jimmys valg A, 01-11)
export function knivTekst(m) {
  const kniv = knivtrin(m);
  return kniv ? tx('{n} knivtrin', { n: kniv }) : tx('ingen kniv');
}

// Rækkefølgen i vælg-tilstanden (#/voksen/dag/<n> i js/voksen-del.js): «Mindst kniv først» efter knivtrin (som «N
// knivtrin»), «Billigst først» efter pris pr. portion, begge valgt: kniv først og så pris. Ellers som i planen. Giver en
// ny liste
export function sorterValg(retter, { kniv = false, billig = false } = {}) {
  const prisPP = (m) => m.uge.prisKr / m.uge.portioner;
  return [...retter].sort((a, b) => (kniv ? knivtrin(a) - knivtrin(b) : 0) || (billig ? prisPP(a) - prisPP(b) : 0));
}

// Tid, pris, grønt, kniv og «mere grønt» (derfor er prisen lavere) i én linje, som oversigten og valget viser dem. Hvert led
// holdes sammen med hårde mellemrum, så linjen kun brydes mellem leddene: før stod der «268 g grønt pr. | person» og
// «· 2 knivtrin» alene (UI-review V5, 23-10). Prikken skjules, hvor linjen brydes (ledLinje i js/dom.js)
const SKILLE_HEL = '\u00a0· ';
export function metaLinje(m, n) {
  return ledLinje('span', { class: 'dag-meta' }, [
    m.minutter ? minutterTekst(m.minutter) : '',
    tx('ca. {kr} kr.', { kr: Math.round(prisFor(m, n)) }),
    tx('{g} g grønt pr. person', { g: Math.round(m.uge.groentG / m.uge.portioner) }),
    knivTekst(m),
    m.erGroen ? tx('mere grønt') : '',
  ].filter(Boolean).map((led) => led.replace(/ /g, '\u00a0')), SKILLE_HEL);
}

// Planen, som den er gemt, uden et filter (null): den skrives igen af gemPlan, så en dag, hvis ret ikke kunne hentes, ikke
// er oversat eller ikke længere findes, skal stå der og ikke blive til en tom dag (review H1, 26-12). Også voksen-del.js
export const hentPlan = () => Lager.hentUge(null);

// ---------- #/voksen/brug/<kode>: et link bliver ugeplanen (docs/v16-to-skaerme.md, bud 3) ----------
// js/voksen-del.js tegner skærmen; her står læsningen og gemningen, så linket kun læses ét sted (afkod)

// Id'erne, der kan stå i ugeplanen, i den udgave groen siger (som hentSkaerm: retten skal have «uge»)
const ugeplanIds = (groen) => K.S.ids.filter((id) => model(id, groen)?.uge);

// Svar: null, før opskrifterne er hentet; { fejl: 'nyere' | 'gammel' | 'ugyldig', besked } for et link, afkod afviser;
// { fejl: 'hent' }, når en af linkets retter ikke kunne hentes; { fejl: 'laast' } for en plan fra en nyere udgave; ellers
// { ok: true, kode, afkodet, plan, mereGroent, groentSkifter, groentLaast, ukendte, samme, erstatter, tom } (ugeFraLink i
// plankode.js; groentLaast: linket har «Mere grønt i maden», men familien er gemt med en nyere udgave)
export function laesLink(kode) {
  if (!klar()) return null;
  // ~ som %7E er det samme link (som i hentSkaerm)
  const r = afkod(String(kode).replace(/%7e/gi, '~'), { retter: K.S.ids, idag: new Date() });
  if (!r.ok) return { fejl: r.fejl, besked: r.besked };
  if (r.dage.some((d) => d && K.S.retter.get(d.ret) instanceof Error)) return { fejl: 'hent' };
  const p = hentPlan();
  if (p.laast) return { fejl: 'laast' };
  return { ok: true, kode: r.kode, afkodet: r, groentLaast: familieLaast() && r.mereGroent, ...ugeFraLink(p, r, linkValg(r)) };
}

// Familien (kog-familie-v1) er gemt med en nyere udgave: «Mere grønt i maden» kan hverken læses eller gemmes her (appen
// viser grundretterne). Så sammenlignes linkets flag ikke med noget: det skifter ikke, «samme» afhænger kun af dagene,
// og intet skrives i familien (review CR-L3, 24-11)
const familieLaast = () => Lager.hentFamilie(K.S.ids).laast;
// iBogen: også retterne, der ikke kunne hentes, så kun dem, der er taget ud af kogebogen eller ugeplanen, tæller som tomme dage
const linkValg = (r) => ({
  retter: ugeplanIds(r.mereGroent),
  iBogen: K.S.ids.filter((id) => K.S.retter.get(id) instanceof Error || model(id, r.mereGroent)?.uge),
  mereGroent: familieLaast() ? r.mereGroent : mereGroent(),
});

// «Brug ugeplanen»: linkets uge bliver planen (gemPlan læser hele planen lige før), og linkets «Mere grønt i maden» gemmes
// i familien, når det skifter. Svar: { ok: true, groent: null | true | false, groentFejl, groentLaast } (groent: null =
// uændret; groentLaast som i laesLink) eller { ok: false, besked }
export function brugLink(kode) {
  const l = laesLink(kode);
  if (!l) return { ok: false, besked: tx('Opskrifterne er ikke hentet endnu. Vent et øjeblik, og prøv igen.') };
  if (!l.ok) return { ok: false, besked: l.besked || tx('Ugeplanen kan ikke bruges her lige nu. Gå tilbage, og prøv igen.') };
  const valg = linkValg(l.afkodet);
  let skifter = false;
  const ny = gemPlan((q) => {
    const u = ugeFraLink(q, l.afkodet, valg);
    skifter = u.groentSkifter;
    return u.plan;
  });
  oversigtBesked = null; // gemPlans fejltekst hører til forsiden og «Mere»; her siger svaret det
  if (!ny) return { ok: false, besked: tx('Ugeplanen kunne ikke gemmes på denne enhed. Måske er privat browsing slået til, eller lageret er fuldt.') };
  if (!skifter) return { ok: true, groent: null, groentFejl: false, groentLaast: l.groentLaast };
  return { ok: true, groent: l.afkodet.mereGroent, groentFejl: !Lager.gemFamilie({ mereGroent: l.afkodet.mereGroent }, K.S.ids) };
}

// Ændrer planen: læser altid hele planen lige før (som den er gemt, hentPlan), så en dag, der ikke er vist, aldrig gemmes
// tom (code review af trin 1-5). fn får en kopi og returnerer ændringen.
// Svar: den gemte plan eller null (låst af en nyere udgave, eller lageret fejler)
// oversigtBesked: { tekst, fejl?, felt?, feltNavn?, dag?, ipad? } under oversigtens knapper (dag: i den dags ark; ipad:
// fra «Vis på iPad'en», glemmes, når dagens portioner ændres)
let oversigtBesked = null;
function gemPlan(fn) {
  if (!klar()) return null;
  const p = hentPlan();
  if (p.laast) return null;
  const aendring = fn({ ...p, dage: [...p.dage] });
  const ny = Lager.gemUge({ ...aendring, uge: aendring.uge || p.uge || planMandag(), rettet: Date.now() }, K.S.ids);
  if (!ny) oversigtBesked = { tekst: tx('Planen kunne ikke gemmes på denne enhed. Måske er privat browsing slået til, eller lageret er fuldt.'), fejl: true };
  return ny;
}

// Tegner skærmen igen uden at skifte adresse, og giver fokus tilbage til knappen med data-fokus
function tegnIgen(fokus) {
  K.vis();
  if (fokus) document.querySelector('[data-fokus="' + fokus + '"]')?.focus({ preventScroll: true });
}

// Beskeden ruller siden, så et ekstra tryk på «Vis på iPad'en» kunne ramme «Fjern», der tømte dagen uden at spørge
// (UI-review runde 2, M1, set på iPad: ca. 43 px). Arkets «Fjern» gør derfor intet lige efter en besked
const FJERN_SPAERRE_MS = 600;
let fjernSpaerTil = 0;

// Efter «Send til telefon» og «Del som tekst»: beskeden under knapperne rulles frem, så vejledningen (og feltet) kan ses.
// Fokus bliver på knappen. På iPad'en lå beskeden under bunden (UI-review V1, 23-10). Uden animation ved «mindre bevægelse»
function visBesked(fokus) {
  fjernSpaerTil = performance.now() + FJERN_SPAERRE_MS;
  tegnIgen(fokus);
  document.querySelector('.uge-besked')?.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

// Linket til telefonen og varerne til «Del som tekst»: kun dage, hvis ret er hentet og står i ugeplanen, kommer på listen.
// «mangler» siger, hvor mange dage der ikke kom med, og hvorfor (som dagens række i oversigten: en fejl ved hentningen,
// ellers er retten ikke længere i ugeplanen)
function ugensData(p) {
  const uge = p.uge || planMandag();
  const groen = mereGroent();
  const dage = p.dage.map((d) => (d ? { ret: d.ret, n: d.n } : null));
  const valg = p.dage.filter(Boolean).map((d) => ({ m: model(d.ret, groen), n: d.n })).filter((x) => x.m && x.m.uge)
    .map((x) => ({ ret: { tumbi: x.m.uge.tumbi }, n: x.n }));
  const udenfor = p.dage.filter((d) => d && !(model(d.ret, groen) && model(d.ret, groen).uge));
  const ikkeHentet = udenfor.filter((d) => K.S.retter.get(d.ret) instanceof Error).length;
  return { uge, kode: kod(uge, dage, { mereGroent: groen }), varer: saml(valg), antal: valg.length, mangler: manglerTekst(ikkeHentet, udenfor.length - ikkeHentet) };
}

// ---------- #/voksen: ugen på voksendelens forside (js/voksen-del.js bygger skærmen) ----------
// voksen-del.js står for boblerne øverst, «Luk», låsen og #/voksen/dag/<n> (kataloget i vælg-tilstand). Her står ugens
// dage, summen, advarslen og hjælpen til en tom uge (ugeIndhold), handlingerne under «Mere» (ugeHandlinger) og det, der
// lægger en ret på en dag (saetDag). Et tryk på en tom dag går til vælg-tilstanden; et tryk på en udfyldt dag folder et
// lille ark ud under den med portionerne, «Åbn retten», «Vis på iPad'en» (et link til børnenes iPad, js/vis.js), «Byt ret»
// og «Fjern». Ét ark ad gangen, og kun i hukommelsen

let aabenDag = null; // dagen (0-6), hvis ark er foldet ud, eller null

// En ny side i voksendelen: beskeden og arket hørte til den side, de kom på
export function glemVisning() {
  oversigtBesked = null;
  aabenDag = null;
}

function medFokus(b, noegle) {
  b.dataset.fokus = noegle;
  return b;
}

function stepper({ vaerdi, navn, enhed, fokus, saet }) {
  return el('div', { class: 'stepper', role: 'group', 'aria-label': navn },
    medFokus(K.knap('', { klasse: 'rund trin-knap', ikonNavn: 'minus', label: tx('Færre: {navn}', { navn }), onclick: () => saet(vaerdi - 1, fokus + '-minus') }), fokus + '-minus'),
    el('output', { class: 'stepper-tal', tekst: vaerdi + '\u00a0' + enhed }),
    medFokus(K.knap('', { klasse: 'rund trin-knap', ikonNavn: 'plus', label: tx('Flere: {navn}', { navn }), onclick: () => saet(vaerdi + 1, fokus + '-plus') }), fokus + '-plus'));
}

// Lægger retten id på dag i (0 = mandag) gennem gemPlan, som læser hele planen lige før (M1). Den voksnes valg står som
// Bos (afsnit 1). Byttes en ret, beholder dagen dyret og portionerne. Svar: den gemte plan eller null
export function saetDag(i, id) {
  if (!Number.isInteger(i) || i < 0 || i >= DAGE.length) return null;
  return gemPlan((q) => {
    const gl = q.dage[i];
    q.dage[i] = { ret: id, af: gl ? gl.af : 'bo', n: gl ? gl.n : q.n };
    return { dage: q.dage };
  });
}

// Varerne, der skal købes til ugens plan (uden basisvarerne: salt, peber, olie), til boblen «Indkøbsliste». 0 uden plan
export function antalVarer() {
  if (!klar()) return 0;
  const p = hentPlan();
  if (p.laast) return 0;
  return grupper(ugensData(p).varer).filter((g) => g.afd !== 'basis').reduce((s, g) => s + g.varer.length, 0);
}

// En plan fra en nyere udgave: linjen på forsiden og «Mere», og statusskærmen til børnenes valg og vælg-tilstanden.
// Teksterne står kun her (review F6, 16-11)
const LAAST_TEKST = dansk('Ugeplanen er lavet med en nyere udgave af Tumbi Køkken, så den kan ikke ændres her. Genindlæs siden, så hentes den nye udgave.');
// handling: knappen væk fra skærmen (børnenes valg: huset; vælg-tilstanden: «Tilbage» til voksendelen)
export const laastPlanSkaerm = (handling = K.knap(tx('Til forsiden'), { ikonNavn: 'hjem', onclick: () => K.naviger('#/') })) => K.statusSkaerm({
  titel: tx('Ugeplanen er lavet med en nyere udgave'),
  tekst: tx('Denne enhed har en ældre udgave af Tumbi Køkken, som ikke må ændre planen. Genindlæs siden, så hentes den nye udgave.'),
  handling,
});

// Et link til en uge mere end 8 uger fra i dag afviser afkod (på telefonen og på #/hent/ her). Så går «Indkøbsliste» til
// den gemte liste, og advarslen siger, hvad den voksne gør; «Del som tekst» og «Print» virker stadig (U4, 23-10).
// «Ny uge» og «uge 44» har hårde mellemrum: på 390 px brød de som «Ny | uge» (UI-review 2, 23-10)
const kanSendes = (p, data) => !p.dage.some(Boolean) || afkod(data.kode, { retter: K.S.ids, idag: new Date() }).ok;
function advarselFor(p, data) {
  const uge = p.uge || planMandag();
  const hold = tx('hold «Ny\u00a0uge» under «Mere» for at tømme planen');
  const Hold = hold.charAt(0).toUpperCase() + hold.slice(1);
  const nyPlan = ' ' + tx('og lave en plan til uge\u00a0{nr}.', { nr: ugeNr(planMandag()) });
  const send = tilIpad() ? tx('ugeplanen kan ikke sendes til iPad\'en') : tx('listen kan ikke sendes til telefonen');
  if (!kanSendes(p, data) && ugenErGaaet(p.uge)) return tx('Uge\u00a0{nr} er mere end 8 uger siden, så {send}.', { nr: ugeNr(uge), send }) + ' ' + Hold + nyPlan;
  if (!kanSendes(p, data)) return tx('Uge\u00a0{nr} ligger mere end 8 uger fremme, så {send}. Tjek datoen på denne enhed, eller {hold}.', { nr: ugeNr(uge), send, hold });
  if (ugenErGaaet(p.uge)) return tx('Uge\u00a0{nr} er gået.', { nr: ugeNr(p.uge) }) + ' ' + Hold + nyPlan;
  return null;
}

// Arket under en udfyldt dag: tid, pris og kniv, hvem der valgte, portionerne og de fire handlinger
function dagArk(d, i, m, id) {
  const navn = dagNavn(i);
  const lille = dagLille(i);
  const kendt = Boolean(m && m.uge);
  const fejlVed = () => { if (oversigtBesked) oversigtBesked.dag = i; };
  const portioner = kendt ? stepper({ vaerdi: d.n, navn: tx('portioner {dag}', { dag: lille }), enhed: tx('pers.'), fokus: 'dag-' + i, saet: (n, fokus) => {
    if (n < 1 || n > 12) return;
    // Beskeden fra «Vis på iPad'en» hører til linket med det gamle antal (rettelsesrunde 2, LAV 4): den glemmes, så den
    // ikke står under et nyt antal, linket ikke har
    if (oversigtBesked && oversigtBesked.ipad && oversigtBesked.dag === i) oversigtBesked = null;
    if (gemPlan((q) => { if (q.dage[i]) q.dage[i] = { ...q.dage[i], n }; return { dage: q.dage }; })) K.annoncer(tx('{dag}: {n} personer.', { dag: navn, n }));
    else fejlVed();
    tegnIgen(fokus);
  } }) : null;
  const byt = medFokus(K.knap(tx('Byt ret'), { klasse: 'lille', ikonNavn: 'igen', label: tx('Byt retten {dag}', { dag: lille }), onclick: () => K.naviger('#/voksen/dag/' + (i + 1)) }), 'dag-' + i + '-byt');
  const fjern = medFokus(K.knap(tx('Fjern'), { klasse: 'lille', ikonNavn: 'kryds', label: tx('Fjern retten fra {dag}', { dag: lille }), onclick: () => {
    if (performance.now() < fjernSpaerTil) return;
    if (gemPlan((q) => { q.dage[i] = null; return { dage: q.dage }; })) {
      aabenDag = null;
      K.annoncer(tx('Retten er fjernet fra {dag}.', { dag: lille }));
    } else fejlVed();
    tegnIgen('dag-' + i);
  } }), 'dag-' + i + '-fjern');
  // Pilen fra retten fører tilbage hertil (huskFra i app.js). Retten ligger uden for låsen, så holdet kommer først.
  // voksen-dag-hel: «Åbn retten» og «Vis på iPad'en» står hver på sin hele række på telefonen (familie.css)
  const aabn = kendt ? medFokus(K.knap(tx('Åbn retten'), { klasse: 'lille voksen-dag-hel', label: tx('Åbn retten {navn}', { navn: m.navn }), onclick: () => {
    K.huskFra(m.id);
    K.naviger('#/ret/' + m.id);
  } }), 'dag-' + i + '-aabn') : null;
  // Linket til børnenes iPad (js/vis.js): retten i den udgave og med de portioner, arket viser
  const ipad = kendt ? medFokus(K.knap(tx('Vis på iPad\'en'), { klasse: 'lille voksen-dag-hel', ikonNavn: 'ipad', label: tx('Vis på iPad\'en: {navn}', { navn: m.navn }), onclick: () => visPaaIpad(i, m, d.n) }), 'dag-' + i + '-ipad') : null;
  // Rækkefølgen er den, man ser på telefonen (Åbn, Vis, så Byt og Fjern side om side), så Tab følger skærmen.
  // voksen-dag-bund: knapperne og beskeden under dem står i én beholder, så beskeden er lige så bred som knapperne
  // (familie.css; over 700 px var den hele arkets bredde, rettelsesrunde 2, LAV 5)
  return el('div', { class: 'voksen-dag-ark', id, role: 'group', 'aria-label': navn },
    kendt ? metaLinje(m, d.n) : null,
    kendt && dyrNavn(d.af) ? el('span', { class: 'dag-af' }, K.billede(grafikDyr(d.af), '', 'dag-dyr'), el('span', { tekst: tx('Valgt af {navn}', { navn: dyrNavn(d.af) }) })) : null,
    portioner ? el('div', { class: 'indstilling' }, el('span', { class: 'indstilling-navn', 'aria-hidden': 'true', tekst: tx('Portioner') }), portioner) : null,
    el('div', { class: 'voksen-dag-bund' },
      el('div', { class: 'voksen-dag-handlinger' }, aabn, ipad, byt, fjern),
      oversigtBesked && oversigtBesked.dag === i ? oversigtBeskedEl() : null));
}

// Arket under dagen ud eller ind. Fokus bliver på dagen, og et udfoldet ark rulles frem, hvis det står under kanten.
// En besked i en anden dags ark glemmes, så den ikke står der igen, når det ark foldes ud senere
function skiftArk(i) {
  if (oversigtBesked && oversigtBesked.dag != null && oversigtBesked.dag !== i) oversigtBesked = null;
  aabenDag = aabenDag === i ? null : i;
  tegnIgen('dag-' + i);
  if (aabenDag === i) document.querySelector('.voksen-dag-ark')?.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

// En dag på forsiden: hele rækken er én knap. Tom: «+ Vælg ret» (vælg-tilstanden). Udfyldt: billedet, navnet og
// portionerne, og et tryk folder arket ud. Navnet til skærmlæseren er det, der står («Tirsdag 17/11 Vælg ret»)
function forsideDag(p, d, i) {
  const hvornaar = el('span', { class: 'voksen-dag-hvornaar' },
    el('span', { class: 'voksen-dag-ugedag', tekst: dagNavn(i) }),
    el('span', { class: 'voksen-dag-dato', tekst: dagDato(p.uge || planMandag(), i) }));
  if (!d) {
    return el('li', { class: 'voksen-dag voksen-dag-tom', 'data-dag': String(i) },
      medFokus(el('button', { type: 'button', class: 'voksen-dag-knap', onclick: K.klik(() => K.naviger('#/voksen/dag/' + (i + 1))) },
        hvornaar, el('span', { class: 'voksen-dag-vaelg' }, ikon('plus'), el('span', { tekst: tx('Vælg ret') }))), 'dag-' + i));
  }
  const raa = K.S.retter.get(d.ret);
  const m = model(d.ret);
  const kendt = Boolean(m && m.uge);
  const aaben = aabenDag === i;
  const arkId = 'dag-ark-' + i;
  const under = kendt ? [d.n + '\u00a0' + (d.n === 1 ? tx('portion') : tx('portioner')), kunDansk(m)].filter(Boolean).join(' · ')
    : raa instanceof Error ? tx('Opskriften kunne ikke hentes. Tjek internetforbindelsen.') : tx('Retten er ikke længere i ugeplanen.');
  const knap = medFokus(el('button', {
    type: 'button',
    class: 'voksen-dag-knap',
    'aria-expanded': String(aaben),
    'aria-controls': aaben ? arkId : null,
    onclick: K.klik(() => skiftArk(i)),
  }, hvornaar,
  kendt ? K.billede(grafikRet(m.id), '', 'voksen-dag-billede') : null,
  el('span', { class: 'voksen-dag-ret' },
    el('span', { class: 'voksen-dag-ret-navn', lang: m && retLang(m), tekst: m ? m.navn : tx('Ukendt ret') }),
    el('span', { class: 'voksen-dag-under', tekst: under })),
  ikon('frem', 'ikon voksen-dag-pil')), 'dag-' + i);
  const li = el('li', { class: 'voksen-dag' + (kendt ? '' : ' voksen-dag-ukendt') + (aaben ? ' voksen-dag-aaben' : ''), 'data-dag': String(i), 'data-ret': d.ret },
    knap, aaben ? dagArk(d, i, m, arkId) : null);
  // Escape lukker arket, både fra dagen og fra knapperne i arket, og fokus står på dagen igen
  if (aaben) {
    li.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      aabenDag = null;
      tegnIgen('dag-' + i);
    });
  }
  return li;
}

// v18: en tom uge på en delt iPad har en vej til ugeplanen fra telefonen: «Mere» med fokus i feltet til linket. focus()
// med preventScroll, og feltet rulles selv frem (WebKit ruller ikke ved focus() fra et script). På de voksnes skærm (den
// er telefonen) står knappen ikke
function hentFraTelefonKnap() {
  return medFokus(K.knap(tx('Hent fra telefonen'), { klasse: 'lille', ikonNavn: 'telefon', onclick: () => K.naviger('#/voksen/mere', () => {
    const felt = document.getElementById('plan-link-felt');
    felt?.focus({ preventScroll: true });
    felt?.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }) }), 'hent-telefon');
}

// Forsidens indhold under boblerne: advarslen, hjælpen til en tom uge, de syv dage, summen og en besked. En plan fra en
// nyere udgave vises ikke (den kan ikke læses her): kun en fast tekst
export function ugeIndhold() {
  const p = hentPlan();
  if (p.laast) return [el('p', { class: 'uge-advarsel', role: 'status', tekst: tx(LAAST_TEKST) })];
  const data = ugensData(p);
  const harRetter = p.dage.some(Boolean);
  const advarsel = advarselFor(p, data);
  // Summen: prisen for de valgte portioner og dagene med grønt (ud af alle syv; en tom dag tæller som uden). Hårde
  // mellemrum i begge led: på 360 px stod «dage» alene på næste linje (UI-review V6, 23-10)
  let kr = 0;
  let groent = 0;
  for (const d of p.dage) {
    const m = d && model(d.ret);
    if (!m || !m.uge) continue;
    kr += prisFor(m, d.n);
    if (m.uge.groentG > 0) groent++;
  }
  const tom = harRetter ? null : el('div', { class: 'voksen-uge-tom' },
    el('p', { tekst: tx('Ugen er tom. Tryk på en dag, eller lad børnene vælge.') }),
    el('div', { class: 'voksen-uge-tom-knapper' },
      medFokus(boernKnap(tx('Lad børnene vælge'), 'voksen-boern'), 'boern'),
      tilIpad() ? null : hentFraTelefonKnap()));
  return [
    advarsel ? el('p', { class: 'uge-advarsel', role: 'status', tekst: advarsel }) : null,
    tom,
    el('ol', { class: 'voksen-uge', role: 'list', 'aria-label': tx('Ugens dage') }, p.dage.map((d, i) => forsideDag(p, d, i))),
    harRetter ? ledLinje('p', { class: 'uge-sum' }, [tx('Ca.\u00a0{kr}\u00a0kr.', { kr: Math.round(kr / 10) * 10 }), tx('grønt\u00a0{n}\u00a0af\u00a07\u00a0dage', { n: groent })], SKILLE_HEL) : null,
    oversigtBesked && oversigtBesked.dag == null ? oversigtBeskedEl() : null,
  ];
}

// «Mere» → «Ugeplanen»: send, del og print listen, portioner til nye retter, retter pr. barn, børnene vælger og «Ny uge»
export function ugeHandlinger() {
  const p = hentPlan();
  if (p.laast) return [el('p', { class: 'uge-advarsel', role: 'status', tekst: tx(LAAST_TEKST) })];
  const data = ugensData(p);
  const harRetter = p.dage.some(Boolean);
  const ipad = tilIpad();
  const knapper = harRetter ? el('div', { class: 'voksen-knapper' },
    kanSendes(p, data) ? medFokus(K.knap(ipad ? tx('Send til iPad\'en') : tx('Send til telefon'), { klasse: 'lille', ikonNavn: ipad ? 'ipad' : 'telefon', onclick: () => sendLink(data, ipad) }), 'send') : null,
    medFokus(K.knap(tx('Del som tekst'), { klasse: 'lille', ikonNavn: 'liste', onclick: () => delTekst(data) }), 'del'),
    // Samme printLink som voksendelen: tabindex til Safari (F2), navnet begynder med «Print» (L4), og fokus kommer
    // tilbage, når skærmen tegnes igen (review R5, 15-11)
    medFokus(printLink('Print', 'print.html?uge', tx('Print ugeplanen og indkøbslisten'), { klasse: 'lille' }), 'print'))
    : el('p', { class: 'voksen-hjaelp', tekst: ipad ? tx('Vælg mindst én ret på ugeplanen, så kan den sendes til iPad\'en, deles og printes.')
      : tx('Vælg mindst én ret på ugeplanen, så kan listen sendes til telefonen, deles og printes.') });

  const indstillinger = el('div', { class: 'uge-indstillinger' },
    el('div', { class: 'indstilling' }, el('span', { class: 'indstilling-navn', tekst: tx('Portioner til nye retter') }),
      stepper({ vaerdi: p.n, navn: tx('portioner til nye retter'), enhed: tx('pers.'), fokus: 'plan-n', saet: (n, fokus) => {
        if (n < 1 || n > 12) return;
        gemPlan(() => ({ n }));
        tegnIgen(fokus);
      } })),
    el('div', { class: 'indstilling' }, el('span', { class: 'indstilling-navn', id: 'ind-pr-barn', tekst: tx('Retter pr. barn') }),
      el('div', { class: 'valg-par', role: 'group', 'aria-labelledby': 'ind-pr-barn' }, [1, 2].map((x) => {
        const b = medFokus(K.knap(String(x), { klasse: 'lille valg', label: x === 1 ? tx('Én ret pr. barn') : tx('To retter pr. barn'), onclick: () => {
          gemPlan(() => ({ prBarn: x }));
          tegnIgen('pr-barn-' + x);
        } }), 'pr-barn-' + x);
        b.setAttribute('aria-pressed', String(p.prBarn === x));
        return b;
      }))),
    medFokus(boernKnap(tx('Børnene vælger')), 'boern'));

  const ny = harRetter || p.uge ? medFokus(holdKnap({
    klasse: 'lille voksen-hold ny-uge',
    label: tx('Ny uge: tømmer planen. Hold knappen inde i 2 sekunder.'),
    indhold: [ikon('igen'), el('span', { tekst: tx('Ny\u00a0uge: hold') })],
    naarFaerdig: () => {
      if (gemPlan(() => ({ dage: [null, null, null, null, null, null, null], uge: planMandag() }))) {
        oversigtBesked = { tekst: tx('Planen er tømt. Den nye plan er til uge\u00a0{nr}.', { nr: ugeNr(planMandag()) }) };
      }
      tegnIgen('ny-uge');
    },
  }), 'ny-uge') : null;

  return [knapper, oversigtBeskedEl(), indstillinger, ny ? el('div', { class: 'voksen-knapper' }, ny) : null];
}

// Delearket (AirDrop eller Beskeder), ellers udklipsholderen, ellers et felt, man selv kopierer fra.
// Svar: beskeden under knapperne, eller null, når man selv lukkede delearket (så står den forrige besked)
async function del(data, kopi, tekster) {
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share(data);
      return { tekst: tekster.delt };
    } catch (e) {
      if (e && e.name === 'AbortError') return null;
      // Delearket kan ikke bruges her (fx uden tilladelse): kopiér i stedet
    }
  }
  return kopier(kopi, tekster);
}

// Udklipsholderen, ellers et felt, man selv kopierer fra (også «Kopiér linket» på #/voksen/brug)
async function kopier(kopi, tekster) {
  try {
    await navigator.clipboard.writeText(kopi);
    return { tekst: tekster.kopieret };
  } catch (e) {
    return { tekst: tekster.felt, felt: kopi };
  }
}

// Bud 3: på de voksnes skærm (telefonen, når den ikke er givet til børnene) går linket til iPad'en, som kan bruge det som
// ugeplan («Brug som ugeplan» over listen); ellers til telefonen, der får indkøbslisten. Linket er det samme
const tilIpad = () => Lager.erVoksenSkaerm();

async function sendLink(data, ipad = false) {
  const url = new URL('#/hent/' + data.kode, location.href).href;
  const b = await del({ title: ipad ? tx('Ugeplan uge {nr}', { nr: ugeNr(data.uge) }) : tx('Indkøbsliste uge {nr}', { nr: ugeNr(data.uge) }), url }, url, ipad ? {
    delt: tx('Åbn linket på iPad\'en, og tryk på «Brug som ugeplan».'),
    kopieret: tx('Linket er kopieret. Send det til\u00a0iPad\'en.'),
    felt: tx('Kopiér linket herunder, og send det til\u00a0iPad\'en.'),
  } : {
    delt: tx('Åbn linket på telefonen. Så ligger listen dér, også uden net.'),
    kopieret: tx('Linket er kopieret. Sæt det ind i en besked til telefonen.'),
    felt: tx('Kopiér linket herunder, og send det til telefonen.'),
  });
  if (b) { oversigtBesked = ipad ? { ...b, feltNavn: tx('Linket til iPad\'en') } : b; visBesked('send'); }
}

// «Kopiér linket» på #/voksen/brug i en Safari-fane: linket #/hent/<kode> (koden fra laesLink), som feltet under «Mere»
// i Tumbi på hjemmeskærmen kan læse. Svar: beskeden til beskedBoks
export async function kopierLink(kode) {
  const url = new URL('#/hent/' + kode, location.href).href;
  const b = await kopier(url, {
    kopieret: tx('Linket er kopieret. Åbn Tumbi fra hjemmeskærmen, og sæt det ind under Mere.'),
    felt: tx('Kopiér linket herunder. Åbn Tumbi fra hjemmeskærmen, og sæt det ind under Mere.'),
  });
  return { ...b, feltNavn: tx('Linket til ugeplanen') };
}

// «Vis på iPad'en» under dag i: linket #/vis/… til retten m (den udgave, arket viser) og dagens n (js/vis.js). Beskeden
// står i arket under knapperne, og fokus bliver på knappen
async function visPaaIpad(i, m, n) {
  const url = new URL(visAdresse(m, n), location.href).href;
  const til = harTalportioner(m) ? ' ' + tx('til {portioner}', { portioner: portionerTekst(n) }) : '';
  const b = await del({ title: utenBloede(m.navn) + til + ' – ' + tx('åbn på iPad\'en'), url }, url, {
    delt: tx('Åbn linket på iPad\'en. Retten står klar, trin for trin.'),
    kopieret: tx('Linket er kopieret. Send det til\u00a0iPad\'en.'),
    felt: tx('Kopiér linket herunder, og send det til\u00a0iPad\'en.'),
  });
  if (b) { oversigtBesked = { ...b, dag: i, ipad: true, feltNavn: tx('Linket til iPad\'en') }; visBesked('dag-' + i + '-ipad'); }
}

// Mangler en dag på listen, står det under overskriften i teksten og sidst i beskeden (code review U5, 23-10)
async function delTekst(data) {
  const titel = tx('Indkøbsliste uge {nr}', { nr: ugeNr(data.uge) });
  const tekst = titel + '\n\n' + (data.mangler ? data.mangler + '\n\n' : '') + listeTekst(data.varer);
  const efter = data.mangler ? ' ' + data.mangler : '';
  const b = await del({ title: titel, text: tekst }, tekst, {
    delt: tx('Listen er delt som tekst. I Noter: markér linjerne, og tryk på tjeklisten.') + efter,
    kopieret: tx('Listen er kopieret. Sæt den ind i Noter, markér linjerne, og tryk på tjeklisten.') + efter,
    felt: tx('Kopiér listen herunder, og sæt den ind i Noter.') + efter,
  });
  if (b) { oversigtBesked = b; visBesked('del'); }
}

const oversigtBeskedEl = () => (oversigtBesked ? beskedBoks(oversigtBesked) : null);

// Beskeden { tekst, fejl?, felt?, feltNavn? } som boks, med feltet at kopiere fra, når udklipsholderen ikke kunne bruges
// (også voksendelens #/voksen/brug)
export function beskedBoks(b) {
  const flere = Boolean(b.felt) && b.felt.includes('\n');
  const felt = b.felt ? el(flere ? 'textarea' : 'input', { class: 'kopi-felt', readonly: true, rows: flere ? '8' : null,
    'aria-label': b.feltNavn || (flere ? tx('Listen som tekst') : tx('Linket til telefonen')) }) : null;
  if (felt) {
    felt.value = b.felt;
    felt.addEventListener('focus', () => felt.select());
  }
  return el('div', { class: 'uge-besked' + (b.fejl ? ' fejl' : ''), role: b.fejl ? 'alert' : 'status' }, el('p', { tekst: b.tekst }), felt);
}

// Giver iPad'en til børnene: de vælger med dyrene (#/uge/vaelg), og stemmen spørger, hvem der skal vælge. klasse:
// 'boern-vaelger' (app.css) i rækken med indstillingerne under «Mere», 'voksen-boern' (familie.css) på forsiden
function boernKnap(tekst, klasse = 'boern-vaelger') {
  const b = K.knap(tekst, { klasse, onclick: () => {
    nulstilBarn();
    K.naviger('#/uge/vaelg', () => Tale.sig(R.UGE_HVEM));
  } });
  b.prepend(K.billede(grafikDyr('rosa'), '', 'knap-dyr'));
  return b;
}

// ---------- #/uge/vaelg: børnene vælger ugens mad (iPad på langs) ----------
// Tre trin, hvert med sin adresse, så browserens «tilbage» går et trin tilbage:
//   #/uge/vaelg               «Hvem skal vælge?»: Bo, Rosa og Pip (dyrene, aldrig børnenes navne)
//   #/uge/vaelg/<dyr>         fire retter pr. side med pile til flere. Første tryk siger navnet, fluebenet vælger
//   #/uge/vaelg/<dyr>/<ret>   «Hvilken dag?»: syv dagbrikker. En optaget dag viser retten og dyret og siger, at den er optaget
// Rosa og Pip vælger hver højst p.prBarn retter (den voksne sætter 1 eller 2 i oversigten). Bo er den voksne og vælger,
// så længe der er en fri dag ud over dem, børnene mangler: før kunne Bo tage seks dage, og så fik Pip ingen tur
// (UI-review 27-10). Et barn med én ret er også færdigt, når der ikke er flere frie dage end børn uden en ret: med to
// retter pr. barn og fem retter fra oversigten tog Rosa begge frie dage, og Pip fik ingen (code review 28-10). I
// oversigten kan den voksne stadig fylde ugen selv. Børnene kan næsten ikke læse: hvert trin har
// «Læs op», og hvert tryk siger, hvad man trykkede på (R.… fra js/replikker.js, test/test-lyd.js). Planen gemmes kun
// gennem gemPlan, som læser hele planen lige før
const PR_SIDE = 4;
const BOERN = ['rosa', 'pip'];
const barn = { dyr: null, side: 0, ret: null, dag: null }; // valget undervejs (kun i hukommelsen, til det er bekræftet)
let barnFejl = false; // valget kunne ikke gemmes: den voksne får en fejlskærm

const valgtAf = (p, dyr) => p.dage.filter((d) => d && d.af === dyr).length;
const fri = (p) => p.dage.filter((d) => !d).length;
const boernMangler = (p) => BOERN.reduce((s, b) => s + Math.max(0, p.prBarn - valgtAf(p, b)), 0);
const udenRet = (p, dyr) => BOERN.filter((b) => b !== dyr && valgtAf(p, b) === 0).length;
const harValgt = (p, dyr) => (BOERN.includes(dyr)
  ? valgtAf(p, dyr) >= p.prBarn || (valgtAf(p, dyr) > 0 && fri(p) <= udenRet(p, dyr))
  : fri(p) <= boernMangler(p));
const ugenErFuld = (p) => p.dage.every(Boolean);
const nulstilBarn = () => Object.assign(barn, { dyr: null, side: 0, ret: null, dag: null });

// Uden et udvalg vælger børnene blandt højst BOERN_KORT retter (3 sider), og højst BOERN_HJERTER af dem er favoritter, så
// der altid er mindst 2, familien ikke har lavet (docs/fable-foraeldrekogebog-2026-11-10.md, fase 1 b)
export const BOERN_KORT = 12;
export const BOERN_HJERTER = 10;

// Retterne, børnene vælger mellem, i den rækkefølge de står på siderne. familie er hentFamilie fra js/lager.js, grupper
// index.json's grupper. Med et udvalg fra voksendelen: udvalgets retter, der stadig står i alle (ugeplan-retterne),
// blandet over grupperne, så første side ikke kun er pasta. Uden udvalg, eller når ingen af dets retter er tilbage:
// favoritterne først (de mindst nyligt lavede først, højst BOERN_HJERTER), og så retter, der aldrig er lavet (blandet over
// grupperne), til der er BOERN_KORT. Er der ikke nye nok, de mindst nyligt lavede. Ren funktion (test/test-udvalg.js)
export function retterTilBoern(alle, familie, grupper = []) {
  if (!Array.isArray(alle)) throw new TypeError('retterTilBoern: alle skal være en liste med ugeplan-retterne');
  const f = familie && typeof familie === 'object' ? familie : {};
  const gr = Array.isArray(grupper) ? grupper : [];
  const ids = f.udvalg && Array.isArray(f.udvalg.ids) ? f.udvalg.ids : [];
  const valgte = alle.filter((m) => ids.includes(m.id));
  if (valgte.length) return blandet(valgte, gr, (m) => m.id);
  const fav = Array.isArray(f.favoritter) ? f.favoritter : [];
  const lavet = f.lavet && typeof f.lavet === 'object' ? f.lavet : {};
  const erLavet = (m) => Object.hasOwn(lavet, m.id);
  const sidst = (m) => (erLavet(m) && lavet[m.id] && typeof lavet[m.id].sidst === 'string' ? lavet[m.id].sidst : '');
  const tidligstFoerst = (a, b) => (sidst(a) < sidst(b) ? -1 : sidst(a) > sidst(b) ? 1 : 0);
  const hjerter = alle.filter((m) => fav.includes(m.id)).sort(tidligstFoerst).slice(0, BOERN_HJERTER);
  const resten = alle.filter((m) => !fav.includes(m.id));
  const nye = blandet(resten.filter((m) => !erLavet(m)), gr, (m) => m.id);
  const lavede = resten.filter(erLavet).sort(tidligstFoerst);
  return [...hjerter, ...[...nye, ...lavede].slice(0, BOERN_KORT - hjerter.length)];
}
// Antal sider med PR_SIDE retter, mindst én (også uden retter)
export const sideAntal = (retter) => Math.max(1, Math.ceil(retter.length / PR_SIDE));

// Sideprikkerne: højst maks prikker i et vindue, der følger siden. Prikken ved kanten er lille, når der er flere sider
// den vej. 21 prikker på 198 px blev klemt til 4×16 px på en iPhone. Hvilken side det er, siger aria-label
export function prikVindue(side, sider, maks = 7) {
  const antal = Math.min(maks, sider);
  if (!(antal > 0)) return [];
  const nu = Math.min(Math.max(0, side), sider - 1);
  const fra = Math.min(Math.max(0, nu - Math.floor(antal / 2)), sider - antal);
  return Array.from({ length: antal }, (_, k) => ({
    nu: fra + k === nu,
    lille: (k === 0 && fra > 0) || (k === antal - 1 && fra + antal < sider),
  }));
}

// ✨ ny for os og ❤️ favorit på børnenes kort (maerkerFor i js/maerker.js): kun ikonet, med mærkets navn til skærmlæseren.
// De står efter rettens navn, som dyret i hjørnet, så navnet siges først
const BOERNE_MAERKER = { ny: 'maerke-ny', favorit: 'maerke-fav' };
const boerneMaerker = (m, familie) => maerkerFor(m, { familie })
  .filter((k) => Object.hasOwn(BOERNE_MAERKER, k))
  .map((k) => el('span', { class: 'maerke ' + BOERNE_MAERKER[k], role: 'img', 'aria-label': tx(MAERKER[k].navn), tekst: MAERKER[k].ikon }));

function vaelgSkaerm(r) {
  if (K.S.indexFejl) return hentFejl();
  if (!klar()) return henter(tx('Henter retterne …'));
  const p = hentPlan();
  if (p.laast) return laastPlanSkaerm();
  if (barnFejl) return barnGemFejl();
  const dyr = r.dyr && Object.hasOwn(DYR, r.dyr) ? r.dyr : null;
  if (!dyr || ugenErFuld(p) || harValgt(p, dyr)) return hvemSkaerm(p);
  if (barn.dyr !== dyr) Object.assign(barn, { dyr, side: 0, ret: null, dag: null });
  const m = r.ret && K.S.ids.includes(r.ret) ? model(r.ret) : null;
  if (m && m.uge) return dagValgSkaerm(p, dyr, m);
  return retValgSkaerm(p, dyr);
}

// Overskriften med «Læs op» ved siden af (børnene kan ikke læse den), og dyret eller retten foran
function valgHoved(titel, laesOp, billede) {
  return el('header', { class: 'valg-hoved' }, billede || null, el('h1', { tabindex: '-1', tekst: titel }), laesOp);
}

function valgSide(klasse, hoved, indhold, ...bund) {
  return el('main', { class: 'skaerm boern-valg ' + klasse },
    K.topbar(),
    el('div', { class: 'valg-indhold' }, hoved, indhold),
    el('footer', { class: 'handlinger valg-bund' }, bund));
}

// Den voksnes vej tilbage til ugeplanen (voksendelens forside): bag et hold, så et barn ikke kommer derud ved et
// tilfælde. Holdet låser voksendelen op igen (børnenes valg lukkede den), så oversigten ikke beder om et hold mere
const tilUgeplanen = () => holdKnap({
  klasse: 'lille voksen-hold til-ugeplan',
  label: tx('Ugeplan til den voksne. Hold knappen inde i 2 sekunder.'),
  indhold: [ikon('kalender'), el('span', { tekst: tx('Ugeplan: hold') })],
  naarFaerdig: () => K.voksne('#/voksen'),
});

// Dagens navn, tallerkenen (rettens billede, eller tom) og dyret, der har valgt. ny: retten, der vises på en fri dag,
// når barnet har trykket på den (så man kan se, hvor maden kommer til at stå)
function brikIndhold(d, i, ny) {
  const m = d ? model(d.ret) : ny;
  return [
    el('span', { class: 'brik-navn', tekst: dagNavn(i) }),
    el('span', { class: 'brik-tallerken' }, m ? K.billede(grafikRet(m.id), '') : null),
    d && Object.hasOwn(DYR, d.af) ? K.billede(grafikDyr(d.af), '', 'brik-dyr') : null,
  ];
}
const brikNavn = (d, i) => {
  if (!d) return dagNavn(i);
  const m = model(d.ret);
  return dagNavn(i) + ': ' + (m ? m.navn : tx('optaget')) + (Object.hasOwn(DYR, d.af) ? ', ' + tx('valgt af {navn}', { navn: dyrNavn(d.af) }) : '');
};

// Trin 1: hvem vælger? Under hvert dyr en plads pr. ret: Rosa og Pip har så mange, som de må vælge (fyldt med rettens
// billede, når de har valgt), Bo kun dem, han har valgt. Er et barn færdigt med færre (de frie dage gik til den anden),
// står kun dets retter der: ellers stod en tom plads under fluebenet
function hvemSkaerm(p) {
  if (ugenErFuld(p)) return fuldSkaerm(p);
  const kort = Object.keys(DYR).map((dyr) => {
    const faerdig = harValgt(p, dyr);
    const retter = p.dage.filter((d) => d && d.af === dyr).map((d) => model(d.ret));
    const antal = BOERN.includes(dyr) && !faerdig ? Math.max(p.prBarn, retter.length) : retter.length;
    const pladser = Array.from({ length: antal }, (_, k) => el('span', { class: 'dyr-plads' + (k < retter.length ? ' fyldt' : '') },
      retter[k] ? K.billede(grafikRet(retter[k].id), '') : null));
    const raekke = pladser.length ? el('span', { class: 'dyr-pladser' + (antal > 3 ? ' mange' : ''), 'aria-hidden': 'true' }, pladser) : null;
    // Fra fire pladser står de på to lige lange rækker (seks som 3 + 3): før stod de, så mange der var plads til, og seks
    // blev til 5 + 1 (UI-review 27-10). Er kortet for smalt til halvdelen, deler de sig videre (2 + 2 + 2 på telefonen)
    if (antal > 3) raekke.style.setProperty('--kolonner', String(Math.ceil(antal / 2)));
    return el('li', { class: 'kort-plads' }, el('button', {
      type: 'button',
      class: 'kort dyr-kort' + (faerdig ? ' faerdig' : ''),
      'data-dyr': dyr,
      'data-fokus': 'dyr-' + dyr,
      'aria-label': tx(DYR[dyr]) + (faerdig ? '. ' + tx('Har valgt.') : ''),
      onclick: K.klik(() => {
        if (harValgt(hentPlan(), dyr)) { Tale.sig(R.dyrFaerdig(dyr)); return; }
        Object.assign(barn, { dyr, side: 0, ret: null, dag: null });
        K.naviger('#/uge/vaelg/' + dyr, () => Tale.sig(R.dyrVaelger(dyr)));
      }),
    },
    el('span', { class: 'kort-billede' }, K.billede(grafikDyr(dyr), '')),
    el('span', { class: 'kort-navn', tekst: dyrNavn(dyr) }),
    raekke,
    faerdig ? el('span', { class: 'dyr-tjek', 'aria-hidden': 'true' }, ikon('tjek')) : null));
  });
  return valgSide('hvem',
    valgHoved(tx('Hvem skal vælge?'), K.knap(tx('Læs op'), { klasse: 'laes-op', ikonNavn: 'hoejttaler', onclick: (e) => Tale.sig(R.UGE_HVEM, { knap: e.currentTarget }) })),
    el('ul', { class: 'dyr-gitter', 'aria-label': tx('Dyrene') }, kort),
    tilUgeplanen());
}

// Alle syv dage har en ret: ugen vises som dagbrikkerne, og den voksne tager over
function fuldSkaerm(p) {
  return valgSide('fuld',
    valgHoved(tx('Ugen er fuld'), K.knap(tx('Læs op'), { klasse: 'laes-op', ikonNavn: 'hoejttaler', onclick: (e) => Tale.sig(R.UGE_FULD, { knap: e.currentTarget }) })),
    el('ol', { class: 'dag-brikker', role: 'list', 'aria-label': tx('Ugens mad') },
      p.dage.map((d, i) => el('li', { class: 'dag-brik optaget', 'data-dag': String(i), 'aria-label': brikNavn(d, i) }, brikIndhold(d, i)))),
    tilUgeplanen());
}

// Trin 2: fire retter pr. side. Første tryk siger navnet og markerer retten, fluebenet («Vælg») går videre til dagene.
// Retterne og rækkefølgen kommer fra retterTilBoern (et udvalg blandet over grupperne, ellers favoritterne først). Den
// voksnes vælg-tilstand (#/voksen/dag/<n>) har søgning og filtre
function retValgSkaerm(p, dyr) {
  const familie = Lager.hentFamilie(K.S.ids);
  const alle = retterTilBoern(iPlanen(), familie, K.S.grupper);
  const sider = sideAntal(alle);
  barn.side = Math.min(Math.max(barn.side, 0), sider - 1);
  const vist = alle.slice(barn.side * PR_SIDE, (barn.side + 1) * PR_SIDE);
  if (!vist.some((m) => m.id === barn.ret)) barn.ret = null;
  const af = new Map();
  for (const d of p.dage) if (d && !af.has(d.ret) && Object.hasOwn(DYR, d.af)) af.set(d.ret, d.af);

  const kort = vist.map((m) => {
    const valgt = barn.ret === m.id;
    return el('li', { class: 'kort-plads' }, el('button', {
      type: 'button',
      class: 'kort ret-kort' + (valgt ? ' valgt' : ''),
      'data-ret': m.id,
      'data-fokus': 'ret-' + m.id,
      'aria-pressed': String(valgt),
      onclick: K.klik(() => {
        barn.ret = m.id;
        tegnIgen('ret-' + m.id);
        Tale.sig(R.ugeRet(m));
      }),
    },
    el('span', { class: 'kort-billede' }, K.billede(grafikRet(m.id), ''), K.lynMaerke(m)),
    retNavn(m.navn, 'kort-navn', retLang(m)), // skærmlæseren får navnet uden delingen (review K9)
    boerneMaerker(m, familie),
    // Retten står allerede på planen: dyret, der valgte den, i hjørnet (den kan godt vælges igen)
    af.has(m.id) ? el('span', { class: 'kort-dyr' }, K.billede(grafikDyr(af.get(m.id)), tx('valgt af {navn}', { navn: dyrNavn(af.get(m.id)) }))) : null,
    K.lynTekst(m)));
  });

  // Pilene står i siderne som i en billedbog. Den, der ikke kan bruges, er usynlig (og ude af Tab), så kortene står stille
  const pil = (retning) => {
    const til = barn.side + retning;
    const kan = til >= 0 && til < sider;
    const b = medFokus(K.knap('', {
      klasse: 'rund stor-rund side-knap ' + (retning > 0 ? 'side-naeste' : 'side-forrige') + (kan ? '' : ' usynlig'),
      ikonNavn: retning > 0 ? 'frem' : 'forrige',
      label: retning > 0 ? tx('Flere retter') : tx('Forrige retter'),
      onclick: () => {
        Object.assign(barn, { side: til, ret: null });
        // Fokus bliver på pilen, eller går til den anden, når der ikke er flere sider den vej
        const igen = retning > 0 ? til + 1 < sider : til > 0;
        tegnIgen(igen === (retning > 0) ? 'side-naeste' : 'side-forrige');
        if (retning > 0) Tale.sig(R.SIDE_FLERE);
        else Tale.sig(R.SIDE_FORRIGE);
      },
    }), retning > 0 ? 'side-naeste' : 'side-forrige');
    b.disabled = !kan;
    return b;
  };
  const prikker = sider > 1
    ? el('div', { class: 'side-prikker', role: 'img', 'aria-label': tx('Side {n} af {sider}', { n: barn.side + 1, sider }) },
      prikVindue(barn.side, sider).map((prik) => el('span', { class: [prik.nu && 'nu', prik.lille && 'lille'].filter(Boolean).join(' ') || null })))
    : null;

  const valgt = barn.ret && model(barn.ret);
  const vaelg = valgt ? K.knap(tx('Vælg'), {
    klasse: 'primaer naeste',
    ikonNavn: 'tjek',
    ikonEfter: true,
    label: tx('Vælg {navn}', { navn: valgt.navn }),
    onclick: () => K.naviger('#/uge/vaelg/' + dyr + '/' + valgt.id, () => Tale.sig(R.HVILKEN_DAG)),
  }) : null;

  return valgSide('retter',
    valgHoved(tx('{navn} vælger mad', { navn: dyrNavn(dyr) }),
      K.knap(tx('Læs op'), { klasse: 'laes-op', ikonNavn: 'hoejttaler', onclick: (e) => Tale.sig(R.dyrVaelger(dyr), { knap: e.currentTarget }) }),
      K.billede(grafikDyr(dyr), '', 'valg-dyr')),
    alle.length
      ? el('div', { class: 'ret-blad' }, pil(-1), el('ul', { class: 'ret-gitter', 'aria-label': tx('Retter') }, kort), pil(1), prikker)
      : el('p', { class: 'uge-tom', tekst: tx('Der er ingen retter i ugeplanen endnu.') }),
    K.knap(tx('Tilbage'), { klasse: 'tilbage', ikonNavn: 'tilbage', onclick: () => K.naviger('#/uge/vaelg', () => Tale.sig(R.UGE_HVEM)) }),
    el('span', { class: 'skub' }),
    vaelg);
}

// Trin 3: hvilken dag? En fri dag markeres og siges ved første tryk, fluebenet gemmer. En optaget dag siger det bare
function dagValgSkaerm(p, dyr, m) {
  if (barn.ret !== m.id) Object.assign(barn, { ret: m.id, dag: null });
  if (barn.dag !== null && p.dage[barn.dag]) barn.dag = null;

  const brikker = p.dage.map((d, i) => {
    const valgt = barn.dag === i;
    return el('li', {}, el('button', {
      type: 'button',
      class: 'dag-brik' + (d ? ' optaget' : '') + (valgt ? ' valgt' : ''),
      'data-dag': String(i),
      'data-fokus': 'dag-' + i,
      'aria-label': brikNavn(d, i),
      'aria-pressed': d ? null : String(valgt),
      'aria-disabled': d ? 'true' : null,
      onclick: K.klik(() => {
        if (d) { Tale.sig(R.DAG_OPTAGET); return; }
        barn.dag = i;
        tegnIgen('dag-' + i);
        Tale.sig(R.dag(i));
      }),
    }, brikIndhold(d, i, valgt ? m : null)));
  });

  const vaelg = barn.dag !== null ? K.knap(tx('Vælg'), {
    klasse: 'primaer naeste',
    ikonNavn: 'tjek',
    ikonEfter: true,
    label: tx('Vælg {dag}', { dag: dagLille(barn.dag) }),
    onclick: () => gemBarnetsValg(dyr, m, barn.dag),
  }) : null;

  return valgSide('dage',
    valgHoved(tx('Hvilken dag?'),
      K.knap(tx('Læs op'), { klasse: 'laes-op', ikonNavn: 'hoejttaler', onclick: (e) => Tale.sig(R.HVILKEN_DAG, { knap: e.currentTarget }) }),
      el('span', { class: 'valg-ret' }, K.billede(grafikRet(m.id), m.navn))),
    el('ol', { class: 'dag-brikker', role: 'list', 'aria-label': tx('Ugens dage') }, brikker),
    K.knap(tx('Tilbage'), { klasse: 'tilbage', ikonNavn: 'tilbage', onclick: () => K.naviger('#/uge/vaelg/' + dyr, () => Tale.sig(R.dyrVaelger(dyr))) }),
    el('span', { class: 'skub' }),
    vaelg);
}

// Fluebenet på dagene, og «Prøv igen» på fejlskærmen: gemmer barnets valg (dyr, ret og dag), hvis dagen stadig er fri.
// Kan lageret ikke gemme, kommer fejlskærmen (igen), og stemmen beder barnet vise skærmen til en voksen
function gemBarnetsValg(dyr, m, i) {
  barnFejl = false;
  const q = hentPlan();
  if (q.dage[i]) {
    barn.dag = null;
    tegnIgen('dag-' + i);
    Tale.sig(R.DAG_OPTAGET);
    return;
  }
  if (harValgt(q, dyr)) { K.naviger('#/uge/vaelg', () => Tale.sig(R.dyrFaerdig(dyr))); return; }
  const ny = gemPlan((x) => {
    x.dage[i] = { ret: m.id, af: dyr, n: x.n };
    return { dage: x.dage };
  });
  if (!ny) {
    barnFejl = true;
    K.vis();
    document.querySelector('main h1')?.focus({ preventScroll: true });
    Tale.sig(R.GEM_FEJL);
    return;
  }
  nulstilBarn();
  K.annoncer(tx('{navn} står nu på {dag}.', { navn: m.navn, dag: dagLille(i) }));
  K.naviger('#/uge/vaelg', () => {
    if (ugenErFuld(ny)) Tale.sig(R.UGE_FULD);
    else if (BOERN.includes(dyr) && BOERN.every((b) => harValgt(ny, b))) Tale.sig(R.ALLE_VALGT);
    else Tale.sig(R.UGE_TAK);
  });
}

// Valget kunne ikke gemmes. Barnet hører, at det skal vise skærmen til en voksen; «Prøv igen» gemmer det samme valg igen, og vejen
// til oversigten ligger bag et hold som på de andre børneskærme (code review U7, 23-10)
function barnGemFejl() {
  const m = barn.ret && model(barn.ret);
  const igen = () => {
    if (barn.dyr && m && barn.dag !== null) gemBarnetsValg(barn.dyr, m, barn.dag);
    else { barnFejl = false; K.vis(); }
  };
  // Barnets valg står på skærmen: dagen med retten og et orange kryds (voksen-hjælpens farve), så man kan se, at det ikke
  // blev gemt, også uden lyd. Før stod den glade Bo fra statusskærmene der, og huset manglede (UI-review V3, 23-10)
  const i = barn.dag;
  const brik = m && i !== null ? el('div', { class: 'dag-brik ikke-gemt', 'data-dag': String(i), role: 'img', 'aria-label': dagNavn(i) + ': ' + m.navn + ', ' + tx('ikke gemt') },
    brikIndhold(null, i, m),
    el('span', { class: 'ikke-gemt-maerke', 'aria-hidden': 'true' }, ikon('kryds'))) : null;
  return valgSide('gem-fejl',
    valgHoved(tx('Valget kunne ikke gemmes'),
      K.knap(tx('Læs op'), { klasse: 'laes-op', ikonNavn: 'hoejttaler', onclick: (e) => Tale.sig(R.GEM_FEJL, { knap: e.currentTarget }) })),
    el('div', { class: 'gem-fejl-indhold' }, brik,
      el('p', { class: 'gem-fejl-tekst', tekst: tx('Denne enhed kunne ikke gemme ugeplanen. Måske er privat browsing slået til, eller lageret er fuldt. Den voksne kan prøve igen.') })),
    tilUgeplanen(),
    el('span', { class: 'skub' }),
    K.knap(tx('Prøv igen'), { klasse: 'primaer', ikonNavn: 'igen', onclick: igen }));
}
