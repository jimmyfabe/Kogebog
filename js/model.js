// model.js — gør en opskrift (schema.org/Recipe + «tumbi») til det, skærmene og printet bruger. Ingen DOM.
import { isoTilMinutter, delIngrediens } from './tekst.js';
import { medMereGroent } from './groent.js';

// ---------- Engelsk (v20, docs/engelsk-plan-08-12-2026.md) ----------
// En oversættelse (opskrifter/en/<id>.json) har kun tekstfelterne, på samme pladser som i den danske ret:
//   { id, name, description, recipeYield, tool: [], recipeIngredient: [], maengde: [], recipeInstructions: [{ text, note? }], kilde }
// maengde[i] er mængden i starten af recipeIngredient[i] («2 tins»), '' hvor den danske ret ingen mængde har. Tal, verber,
// ikoner, timere, varer og ugeplanens felter kommer fra den danske ret. oversaet() giver den danske ret med de engelske
// tekster og inLanguage 'en'; passer oversættelsen ikke til retten (andet antal, en tom tekst, en note for meget), kastes
// en fejl, så retten aldrig vises halvt oversat. «Mere grønt» (tumbi.mere_groent) har ingen oversættelse endnu
const erTekst = (x) => typeof x === 'string' && x.trim() !== '';
function tjek(ok, hvad) {
  if (!ok) throw new Error('oversættelsen passer ikke: ' + hvad);
}
function tekster(en, dansk, felt) {
  const liste = en[felt];
  tjek(Array.isArray(liste) && liste.length === (dansk[felt] || []).length && liste.every(erTekst), felt);
  return liste;
}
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
    return { ...s, text: e.text, tumbi: { ...st, ...(st.note ? { note: e.note } : {}) } };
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
      kilde: t.kilde ? (tjek(erTekst(en.kilde), 'kilde'), en.kilde) : t.kilde,
      ...(t.ingredienser ? { ingredienser: ekstra.map((x, i) => ({ ...x, maengde: en.maengde[i] })) } : {}),
    },
  };
}

export function lavModel(json) {
  const t = json.tumbi || {};
  const ingredienser = (json.recipeIngredient || []).map((tekst, i) => {
    const ekstra = (t.ingredienser || [])[i] || {};
    const { maengde, navn } = delIngrediens(tekst, ekstra.maengde);
    return { tekst, maengde, navn, ikon: ekstra.ikon || null, lyd: ekstra.lyd || null };
  });
  const trin = (json.recipeInstructions || []).map((s, i) => {
    const st = s.tumbi || {};
    return {
      nr: i + 1,
      tekst: s.text,
      verbum: st.verbum,
      // «voksen: true» = en voksen hjælper (advarselstrekanten); voksen_hjaelp siger hvorfor (kniv eller varme). Validatoren kræver begge.
      voksen: st.voksen === true || Boolean(st.voksen_hjaelp),
      voksenSlags: st.voksen_hjaelp || null,
      timerSek: Number.isInteger(st.timer_sek) && st.timer_sek > 0 ? st.timer_sek : null,
      note: st.note || '',
      ikoner: st.ikoner || [],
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
// barnet kan lave hele retten selv. Et voksen-trin uden kniv tæller som varme, som flammen i printet og på skærmen.
// Bruges til trekanterne, når retten åbnes, og til replikken, der siges dér (js/replikker.js)
export function voksenFarer(m) {
  const trin = m.trin.filter((t) => t.voksen);
  return ['kniv', 'varme'].filter((f) => trin.some((t) => (t.voksenSlags === 'kniv') === (f === 'kniv')));
}

// Antal trin, hvor en voksen hjælper med kniven (voksen_hjaelp «kniv»): skære og rive, men også dåseåbneren («Hæld majsen
// i en si.» med kniv). 0 = mærket «ingen kniv» (js/maerker.js), ellers «N knivtrin» i ugeplanen (js/ugeplan.js), så de
// to altid er enige (Jimmys valg A, 01-11-2026)
export function knivtrin(m) {
  return m.trin.filter((t) => Boolean(t) && t.voksen === true && t.voksenSlags === 'kniv').length;
}
