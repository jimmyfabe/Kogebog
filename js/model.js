// model.js — gør en opskrift (schema.org/Recipe + «tumbi») til det, skærmene og printet bruger. Ingen DOM.
import { isoTilMinutter, delIngrediens } from './tekst.js';
import { medMereGroent } from './groent.js';
import { TRINBILLEDER, trinOrd, visIkon, visTrin } from './katalog.js';

// ---------- Engelsk (v20, docs/engelsk-plan-08-12-2026.md) ----------
// En oversættelse (opskrifter/en/<id>.json) har kun tekstfelterne, på samme pladser som i den danske ret:
//   { id, name, description, recipeYield, tool: [], recipeIngredient: [], maengde: [], recipeInstructions: [{ text, note?, goer?, sker? }], kilde }
// maengde[i] er mængden i starten af recipeIngredient[i] («2 tins»), '' hvor den danske ret ingen mængde har. Tal, verber,
// ikoner, timere, varer og ugeplanens felter kommer fra den danske ret. oversaet() giver den danske ret med de engelske
// tekster og inLanguage 'en'; passer oversættelsen ikke til retten (andet antal, en tom tekst, en note for meget), kastes
// en fejl, så retten aldrig vises halvt oversat. «Mere grønt» (tumbi.mere_groent) har ingen oversættelse endnu.
// «goer» og «sker» (v21) er ekstra hjælp: mangler de i oversættelsen, eller passer de ikke, vises de ikke på engelsk (aldrig
// den danske tekst). «brug» er fælles, og js/skaler.js oversætter dens mængder
const erTekst = (x) => typeof x === 'string' && x.trim() !== '';
function tjek(ok, hvad) {
  if (!ok) throw new Error('oversættelsen passer ikke: ' + hvad);
}
function tekster(en, dansk, felt) {
  const liste = en[felt];
  tjek(Array.isArray(liste) && liste.length === (dansk[felt] || []).length && liste.every(erTekst), felt);
  return liste;
}
const danskeTekster = (json) => ({ ingredienser: json.recipeIngredient || [], trin: (json.recipeInstructions || []).map((s) => s.text), noter: (json.recipeInstructions || []).map((s) => s.tumbi?.note || '') });
export function oversaet(json, en) {
  const t = json.tumbi || {};
  tjek(en && typeof en === 'object' && en.id === t.id, 'id');
  tjek(!t.mere_groent, 'retten har «mere grønt»');
  tjek(erTekst(en.name), 'name');
  for (const felt of ['description', 'recipeYield']) tjek(!json[felt] || erTekst(en[felt]), felt);
  const ingredienser = tekster(en, json, 'recipeIngredient');
  const ekstra = t.ingredienser || [];
  tjek(Array.isArray(en.maengde) && en.maengde.length === ingredienser.length, 'maengde');
  ingredienser.forEach((x, i) => {
    const m = en.maengde[i];
    const dansk = (ekstra[i] || {}).maengde || '';
    tjek(typeof m === 'string' && (m === '' ? dansk === '' : dansk !== '' && x.startsWith(m)), 'maengde ' + (i + 1));
  });
  const trin = en.recipeInstructions;
  tjek(Array.isArray(trin) && trin.length === (json.recipeInstructions || []).length, 'recipeInstructions');
  const nyeTrin = (json.recipeInstructions || []).map((s, i) => {
    const e = trin[i] || {};
    const st = s.tumbi || {};
    tjek(erTekst(e.text) && (st.note ? erTekst(e.note) : e.note === undefined), 'trin ' + (i + 1));
    const { goer, sker, ...faelles } = st;
    const dansk = tekstListe(goer);
    return { ...s, text: e.text, tumbi: {
      ...faelles,
      ...(st.note ? { note: e.note } : {}),
      ...(dansk.length && tekstListe(e.goer).length === dansk.length ? { goer: e.goer } : {}),
      ...(erTekst(sker) && erTekst(e.sker) ? { sker: e.sker } : {}),
    } };
  });
  return {
    ...json,
    inLanguage: 'en',
    name: en.name,
    ...(json.description ? { description: en.description } : {}),
    ...(json.recipeYield ? { recipeYield: en.recipeYield } : {}),
    tool: json.tool ? tekster(en, json, 'tool') : json.tool,
    recipeIngredient: ingredienser,
    recipeInstructions: nyeTrin,
    tumbi: {
      ...t,
      // Billederne af kød og fisk vælges efter de danske ord (visIkon i js/katalog.js)
      dansk: danskeTekster(json),
      kilde: t.kilde ? (tjek(erTekst(en.kilde), 'kilde'), en.kilde) : t.kilde,
      ...(t.ingredienser ? { ingredienser: ekstra.map((x, i) => ({ ...x, maengde: en.maengde[i] })) } : {}),
    },
  };
}

// ---------- Mere forklaring (v21, docs/v21-plan-26-12-2026.md) ----------
// Fire valgfri felter på et trin: brug (hvilke ingredienser, der kommer i nu), goer (sådan gør den voksne), sker (hvad
// barnet kan se, høre eller dufte) og billede (en scene i stedet for verbets billede). En ugyldig værdi springes over, så
// trinnet altid vises; vaerktoej/brug-regler.js siger, hvad der er galt (test/test-opskrifter.js og vaerktoej/tjek-ret.js)
const tekstListe = (x) => (Array.isArray(x) ? x.filter(erTekst) : []);

// [{ i, maengde }]: i er indekset i ingredienserne (0-baseret), maengde kun den del, der bruges nu («2 spsk»), eller null
// for hele linjen. Hver ingrediens højst én gang pr. trin
function laesBrug(brug, antal) {
  const ud = [];
  for (const b of Array.isArray(brug) ? brug : []) {
    if (!b || typeof b !== 'object' || !Number.isInteger(b.i) || b.i < 0 || b.i >= antal || ud.some((x) => x.i === b.i)) continue;
    if (b.maengde !== undefined && !erTekst(b.maengde)) continue;
    ud.push({ i: b.i, maengde: b.maengde === undefined ? null : b.maengde.trim() });
  }
  return ud;
}

const NATTEN_OVER = /natten over|til i morgen/iu;
// Står det kun i noten, skal det være noget, I skal («Frossen torsk skal tø op … natten over»), ikke noget, I må
const SKAL_NATTEN_OVER = /(?<!\p{L})skal (?!ikke)[^.:]*natten over/iu;
const LANG_VENT = new RegExp(NATTEN_OVER.source + '|til næste dag|mindst \\d+ timer', 'iu');

// Så længe viser retten «Fortsæt ved trin nr» (ms): 12 timer, men to døgn i de retter, hvor maden venter til næste dag.
// Kransekagen lægges i køleskabet om aftenen og rulles først næste eftermiddag (30-12-2026)
export const FORTSAET_MS = 12 * 3600 * 1000;
export const FORTSAET_LANG_MS = 48 * 3600 * 1000;
export function fortsaetMs(m) {
  return m.trin.some((t) => t.langVent) ? FORTSAET_LANG_MS : FORTSAET_MS;
}

export function lavModel(json) {
  const t = json.tumbi || {};
  const dansk = t.dansk || danskeTekster(json);
  const ingredienser = (json.recipeIngredient || []).map((tekst, i) => {
    const ekstra = (t.ingredienser || [])[i] || {};
    const { maengde, navn } = delIngrediens(tekst, ekstra.maengde);
    // ikon er til reglerne, vis er billedet på skærmen: det er forskelligt for kød, fisk og fx laurbærblade (visIkon i js/katalog.js)
    return { tekst, maengde, navn, ikon: ekstra.ikon || null, vis: visIkon(ekstra.ikon || null, ekstra.vare, dansk.ingredienser[i]), lyd: ekstra.lyd || null };
  });
  const linjer = dansk.ingredienser.map((tekst, i) => ({ ...(t.ingredienser || [])[i], tekst }));
  const trin = (json.recipeInstructions || []).map((s, i) => {
    const st = s.tumbi || {};
    const brug = laesBrug(st.brug, ingredienser.length);
    return {
      nr: i + 1,
      tekst: s.text,
      verbum: st.verbum,
      // «voksen: true» = en voksen hjælper (advarselstrekanten); voksen_hjaelp siger hvorfor (kniv, varme eller andet). Validatoren kræver begge.
      voksen: st.voksen === true || Boolean(st.voksen_hjaelp),
      voksenSlags: st.voksen_hjaelp || null,
      timerSek: Number.isInteger(st.timer_sek) && st.timer_sek > 0 ? st.timer_sek : null,
      note: st.note || '',
      // Trinnet varer til næste dag («Sæt skålen i fryseren natten over.»): så huskes stedet længere (fortsaetMs)
      langVent: LANG_VENT.test(dansk.trin[i]),
      // Retten siger det på sin egen side («Begynd dagen før»), også når det kun står i noten (nytårstorsken)
      nattenOver: NATTEN_OVER.test(dansk.trin[i]) || SKAL_NATTEN_OVER.test(dansk.noter[i]),
      ikoner: st.ikoner || [],
      vis: visTrin(st.ikoner || [], dansk.trin[i], linjer, brug),
      ...trinOrd(st.verbum, dansk.trin[i], linjer),
      brug,
      goer: tekstListe(st.goer),
      sker: erTekst(st.sker) ? st.sker.trim() : '',
      billede: typeof st.billede === 'string' && Object.hasOwn(TRINBILLEDER, st.billede) ? st.billede : null,
      lyd: st.lyd || null,
    };
  });
  const groen = medMereGroent(json);
  return {
    id: t.id,
    // Rettens sprog: 'en' for en oversat ret (oversaet), ellers dansk. Replikkerne og skaleringen følger det
    sprog: json.inLanguage === 'en' ? 'en' : 'da',
    navn: json.name,
    beskrivelse: json.description || '',
    portioner: json.recipeYield || '',
    minutter: isoTilMinutter(json.totalTime),
    aktivMinutter: isoTilMinutter(json.prepTime),
    afproevet: t.afproevet === true,
    kilde: t.kilde || '',
    redskaber: json.tool || [],
    ingredienser,
    trin,
    // Ugeplanen (docs/ugeplan-plan.md): kun når «tumbi.ugeplan» er true, ellers null. «tumbi» er opskriftens egne felter,
    // som saml() i js/indkoeb.js læser dem ({ ret: { tumbi }, n }). Validatoren kræver felterne, når ugeplan er true
    uge: t.ugeplan === true ? { tumbi: t, portioner: t.portioner, prisKr: t.pris_kr, groentG: t.groent_g } : null,
    // «Mere grønt i maden» (js/groent.js): samme ret med halvt kød og halvt røde linser, eller null, når opskriften ingen
    // «tumbi.mere_groent» har. Dens ingredienser og trin har «lyd» (filen, stemmen siger dem med: js/replikker.js), og
    // erGroen er true. Hvilken af de to der vises, vælger valgt() i js/groent.js
    groen: groen ? { ...lavModel(groen), erGroen: true } : null,
    erGroen: false,
  };
}

// Retten har en tid i alt (totalTime) at vise: et positivt antal minutter. Uden tid (null) eller med 0 minutter (en fejl
// i opskriften) vises intet minuttal og intet ⚡
export function harTid(m) {
  return Boolean(m) && Number.isFinite(m.minutter) && m.minutter > 0;
}

// Lynhurtig ret: højst LYN_MIN minutter i alt (totalTime). Får ⚡ på tallerkenen, hvor retterne vælges (forsiden og
// ugeplanen)
export const LYN_MIN = 20;
export function erLynhurtig(m) {
  return harTid(m) && m.minutter <= LYN_MIN;
}

// Hvad den voksne hjælper med i retten: ['kniv'], ['varme'] eller ['kniv', 'varme'] (altid i den rækkefølge), [] når
// barnet kan lave hele retten selv. Et voksen-trin uden kniv tæller som varme, som flammen i printet og på skærmen, men
// «andet» (potasken i honninghjerter) er hverken varmt eller skarpt og siges ikke, når retten åbnes: trinnet viser det selv.
// Bruges til trekanterne, når retten åbnes, og til replikken, der siges dér (js/replikker.js)
export function voksenFarer(m) {
  const trin = m.trin.filter((t) => t.voksen && t.voksenSlags !== 'andet');
  return ['kniv', 'varme'].filter((f) => trin.some((t) => (t.voksenSlags === 'kniv') === (f === 'kniv')));
}

// Antal trin, hvor en voksen hjælper med kniven (voksen_hjaelp «kniv»): skære og rive, men også dåseåbneren («Hæld majsen
// i en si.» med kniv). 0 = mærket «ingen kniv» (js/maerker.js), ellers «N knivtrin» i ugeplanen (js/ugeplan.js), så de
// to altid er enige (Jimmys valg A, 01-11-2026)
export function knivtrin(m) {
  return m.trin.filter((t) => Boolean(t) && t.voksen === true && t.voksenSlags === 'kniv').length;
}
