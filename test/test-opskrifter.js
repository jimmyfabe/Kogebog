// test-opskrifter.js — tjekker alle opskrifter, index.json, lydlisten og grafikken. Kun Node's standardbibliotek.
// Kør:  node test/test-opskrifter.js [rodmappe]      (standard: repoets rod)
// Exit 0 = alt i orden. Exit 1 = mindst én fejl; hver fejl står på sin egen linje med fil og trin.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  VERBER, VOKSEN_KRAV, KUN_VARME_HJAELP, VOKSEN_HJAELP, INGREDIENSER, KOED_BILLEDER, VARE_BILLEDER, RAA_IKONER, DYR, GRUPPER, MAKS_ORD,
  VARER, AFDELINGER, ENHEDER, grafikVerbum, grafikIngrediens, grafikDyr, grafikRet, grafikGruppe, GRAFIK_FAERDIG,
} from '../js/katalog.js';
import { isoTilMinutter, antalOrd } from '../js/tekst.js';
import * as R from '../js/replikker.js';
import { harMereGroent, patchFejl, medMereGroent } from '../js/groent.js';
import { trinFeltFejl, TRIN_FELTER } from '../vaerktoej/brug-regler.js';

const ROD = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const TOP_NOEGLER = new Set([
  '@context', '@type', 'name', 'description', 'image', 'inLanguage', 'recipeYield', 'prepTime', 'cookTime',
  'totalTime', 'recipeIngredient', 'tool', 'recipeInstructions', 'tumbi', 'recipeCategory', 'recipeCuisine', 'keywords',
]);
const PAAKRAEVET = [
  '@context', '@type', 'name', 'description', 'image', 'inLanguage', 'recipeYield', 'totalTime',
  'recipeIngredient', 'tool', 'recipeInstructions', 'tumbi',
];
const TRIN_NOEGLER = new Set(['verbum', 'voksen', 'voksen_hjaelp', 'timer_sek', 'note', 'ikoner', ...TRIN_FELTER]);
const RET_TUMBI = new Set(['id', 'version', 'afproevet', 'kilde', 'ingredienser', 'ugeplan', 'portioner', 'pris_kr', 'pris_dato', 'groent_g', 'ugeplan_kilde', 'mere_groent']);
const INGR_NOEGLER = new Set(['ikon', 'maengde', 'vare', 'antal', 'enhed']);
// Ugeplanen (docs/ugeplan-plan.md, afsnit 4): felterne, en ret med «tumbi.ugeplan»: true skal have, og dens grænser.
// En time fra hjemkomst til aftensmad, og højst 2 trin med kniv, rivejern eller blender (skånsomt for hænderne). Dåseåbneren
// tæller ikke med i loftet, men appen viser den som et knivtrin («N knivtrin», knivtrin i js/model.js; Jimmys valg A 01-11)
const UGEPLAN_FELTER = ['portioner', 'pris_kr', 'pris_dato', 'groent_g', 'ugeplan_kilde'];
const UGEPLAN_MAKS_MIN = 60;
const UGEPLAN_MAKS_KNIV = 2;
const KNIV_VERBER = Object.keys(VOKSEN_KRAV).filter((v) => VOKSEN_KRAV[v] === 'kniv'); // skaere, rive og blende
const PRIS_DATO_RE = /^20\d\d-(?:0[1-9]|1[0-2])$/; // ÅÅÅÅ-MM
const VARE_NOEGLER = new Set(['navn', 'afd', 'enhed', 'ikon', 'pakke', 'basis', 'skjul', 'slags']);
// Kød eller fisk i en vare («slags», mærkerne vegetar og fisk i js/maerker.js). En vare med et af disse ikoner skal have
// «slags». Listen er udtrykkelig, for en regel efter ikonet «koed» alene missede chorizo og makrel (docs/foraeldredel.md)
const SLAGS = ['koed', 'fisk'];
const KOED_FISK_IKONER = ['koed', 'chorizo', 'skinke', 'poelse', 'gyoza', 'tun', 'makrel'];
const ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ISO_RE = /^P(?:\d+D)?(?:T(?:\d+H)?(?:\d+M)?(?:\d+S)?)?$/;
const MAKS_TIMER_SEK = 4 * 3600;
const BLANDER = ['roere', 'haelde', 'piske']; // verber, der blander en ingrediens i dejen eller farsen
// Verber, hvor hænderne rører dejen eller farsen. «forme» (kranse, kugler, medisterboller) og «stikke-ud» (udstikkeren i
// dejen) rører også det rå, der er rørt i (jul, 01-11-2026)
const HAENDER_I_DEJ = ['aelte', 'rulle', 'kagerulle', 'forme', 'stikke-ud'];
const HAENDER_PAA_OVERFLADEN = ['pynte', 'pakke-ind', 'smuldre', ...HAENDER_I_DEJ]; // verber, hvor hænderne rører det, der er penslet
// Verber, hvor timeren måler barnets eget arbejde i det rå («Ælt dejen i 8 minutter»): hænderne er i dejen hele tiden og
// vaskes lige bagefter, så det er ikke en pause (code review 21-10 fund 5 gælder kødet, der bruner, mens barnet venter)
const TIMER_MAALER_HAENDERNE = ['aelte'];
const TAGE_UD = ['tage-ud', 'tage-ud-form']; // efter ovnen: en flad plade eller en dyb form
const BLAD_IKONER = ['krydderurt', 'mynte', 'groenkaal']; // blade, der plukkes: «plukke», ikke æg-billedet til «pille» (U5, v12)
// Si og blade i trinteksten (v12, 18-11). Billedet til «haelde» er en målekande over en skål: en si i teksten er en dåsevare
// eller noget andet, der drænes («si-daase»), eller noget, der skylles («skylle», også uden si: «Skyl jordbærrene.»). Saft og
// mos «gennem en si ned i kanden» hældes stadig. Blade, der plukkes («Pluk …», «Pil bladene af persillen.», «Pil fire blade
// af salaten …»), er «plukke». Jordbærrenes grønne top pilles med æg-billedet til «pille» (U5: ikonet er bærret, ikke et blad)
// Review 18-11: et dørslag er en si; «gennem en fin si» (et eller to ord imellem) er også saft, der hældes; «skyld» er ikke
// en skylning; og «Pil salatbladene af …» og «Pil et blad af …» er også blade (sammensat ord og ental)
const SI_ORD = /(?<!\p{L})(?:si(?:en)?|dørslag(?:et)?)(?!\p{L})/iu;
const GENNEM_SI = /gennem\s+(?:\p{L}+\s+){0,2}(?:si(?:en)?|dørslag(?:et)?)(?!\p{L})/iu;
const SKYL_ORD = /(?<!\p{L})skyl(?!d)/iu;
const PLUK_TEKST = /^(?:pluk(?!\p{L})|pil(?!\p{L}).*blad(?:e|et|ene)?(?!\p{L}))/iu;
const TOPPEN_PILLES = /jordbær/iu;
// Verberne, si-reglen vælger imellem, hvad deres billede viser, og hvorfor et si-trin har sit verbum (i fejlbeskeden)
const SI_VERBER = ['haelde', 'si-daase', 'skylle'];
const BILLEDE = { 'haelde': 'en målekande over en skål', 'si-daase': 'en åben dåse over en si i vasken', 'skylle': 'en si under vandhanen',
  'pille': 'et æg', 'smuldre': 'en terning, der smuldres' };
const SI_GRUND = { 'si': 'der sies med kogende vand ("voksen_hjaelp": "varme")', 'si-daase': 'der hældes i en si', 'skylle': 'der skylles' };
// Købte varer i en ret med karry, hvis allergener afhænger af mærket: [varen i fejlbeskeden, ordet i teksten, ejefald i
// eksemplet]. Teksten sender den voksne til pakken og slår ikke allergenerne fast (review K1 17-11: «gluten (naanbrødet)»;
// K2: ketchuppen i keema-karryen var ikke nævnt; K3: «Tjek bouillonen for selleri», men den kan også have soja eller sennep)
// Pakken nævnes med eksempler efter «fx», så teksten ikke lover en fuld liste (review K3 17-11: «oftest selleri, nogle gange
// soja eller sennep»). Makaronien kan have æg (review K15 17-11: kødkålen sagde kun «Allergener: gluten»)
const PAKKE_VARER = [['naanbrødet', /naan/iu, 'naanbrødets'], ['ketchuppen', /ketchup/iu, 'ketchuppens'], ['bouillonen', /bouillon/iu, 'bouillonens'],
  ['makaronien', /makaroni/iu, 'makaroniens']];
// Allergener, en vare altid har, uanset mærket: [varen i ingredienserne, allergenet]. I en ret med karry står de fast i
// teksten, før pakken nævnes (review K10 17-11: naanbrødet er altid gluten, yoghurten altid mælk, men linse-dhalen sendte
// den voksne til naanbrødets pakke for gluten). Kokosmælk er ikke mælk
const ALTID_ALLERGENER = [
  [/naan|makaroni|pasta|spaghetti|nudler|hvede|havregryn/iu, 'gluten'],
  [/yoghurt|(?<!kokos)mælk|smør|fløde|(?<!\p{L})ost(?!\p{L})/iu, 'mælk'],
  [/(?<!\p{L})æg(?!\p{L})/iu, 'æg'],
  [/laks|torsk|fisk|(?<!\p{L})tun(?!\p{L})/iu, 'fisk'],
  [/soja/iu, 'soja'],
];
const FX = /(?<!\p{L})fx(?!\p{L})/u;
const VENTER = 'docs/venter-paa-billede'; // færdige retter uden retbillede (docs/venter-paa-billede/README.md)
// Ordvagten går efter stammen: hvert ord, der begynder med stammen (eller har den inde i sig, hvor det står), fanges med
// alle bøjninger («smelte», «skære», «æggeblommer»). En liste over tilladte former mangler altid en form, og så slipper
// den igennem i stilhed. De få ord, der ikke er kniv, varme eller råt, står som hele ord i UNDTAGELSER. Mangler et ord
// dér, giver det et falsk fund, som man ser og retter: skriv ordet i UNDTAGELSER med grunden.
// Kniv, rivejern og blender i trinteksten. Blenderen har flere navne: mixer, miks, foodprocessor og at purere. «kniv», «blend»,
// «mix», «miks» og «foodprocessor» også inde i ord (brødkniven, køkkenkniven, stavblenderen, håndmixeren)
const KNIV_ORD = /(?<!\p{L})(?:riv|hak|skær|skræl|pur[eé]r)\p{L}*|\p{L}*(?:kniv|blend|mix|miks|foodprocessor)\p{L}*/giu;
// To ældre trin, hvor den voksne kører stavblenderen i en kogende gryde. Den største fare er varmen, så de beholder «mose»
// med "varme" (billedet og mærket passer, og «mose» kan kun have varme-hjælp). Alle andre blender-trin skal have "kniv"
const VARM_STAVBLENDER = new Set([
  'groen-porre-kartoffelsuppe-med-bacondrys: Blend suppen glat med stavblenderen.',
  'orange-pasta-med-hemmelig-groentsagssovs: Blend sovsen helt glat.',
]);
// Varme i trinteksten. «kog» dækker også «kogeplade». «steg», «kog», «smelt», «komfur», «ovn» og «damp» også inde i ord
// (småkoge, gennemstegt, gaskomfur, bageovnen, vanddamp), «bag» kun forrest (ikke «tilbage»). Ikke «varm» og «brun» midt i
// teksten: de står i «en varm skive» og «brun farin»
const VARME_ORD = /(?<!\p{L})bag\p{L}*|\p{L}*(?:steg|kog|smelt|komfur|ovn|damp)\p{L}*/giu;
// «Varm mælken.»: bydeformen forrest i teksten er varme, også når verbet ikke er «koge»
const VARM_BYDEFORM = /^Varm(?=\s)/u;
// Redaktionelle noter («Kilden siger …», «(skøn)») står i «tumbi.kilde», ikke i det, der vises og læses op i køkkenet.
// Også efter stammen: «Kildeteksten», «skønsmæssig», «skønnede». «kildevand», «skønt» og «skønne» står i UNDTAGELSER
const REDAKTION = /(?<!\p{L})(?:kild|skøn)\p{L}*/giu;
// Råt kød og æg i en ingredienslinje. Så skal ikonet være et af RAA_IKONER, ellers kræver validatoren ingen håndvask.
// «æg» kun forrest (ikke «læg» og «vægt»), resten også inde i ord (oksekød, oksefars, stegeflæsk, tigerrejer).
// Tun (på dåse) og skinke (pålæg) er ikke rå og står ikke her
const RAA_ORD = /(?<!\p{L})æg\p{L}*|\p{L}*(?:kød|fars|flæsk|kylling|bacon|laks|torsk|fisk|reje|medister)\p{L}*/giu;
// Hele ord (små bogstaver), som stammerne rammer, men som ikke er kniv, varme, råt eller en redaktionel note
const UNDTAGELSER = new Set([
  // Kniv
  'knivspids', 'knivspidsen', 'knivspidser', // et mål: «en knivspids salt»
  'skærebræt', 'skærebrættet', 'hakkebræt', 'hakkebrættet', // brættet skærer ikke
  'rivejern', 'rivejernet', // redskabet nævnt for sig («Læg rivejernet frem»). At rive er «riv», «river», «rive»
  'smørekniv', 'smørekniven', // sløv: barnet smører selv (verbet «smoere» har intet krav)
  'paletkniv', 'paletkniven', // flad og sløv. Vendes der på panden, er det varmen, og den kræver verbet «vende»
  'hakket', 'hakkede', // allerede hakket («de hakkede tomater»), ligesom «skåret» og «revet», som stammerne ikke rammer
  'hakkebøf', 'hakkebøffen', 'hakkebøffer', 'hakkebøfferne', // en ret af fars, ikke en kniv
  // Varme. Ikke «bageplade»: pladen kan være varm
  'bagepapir', 'bagepapiret', // papiret, ikke ovnen
  'bagepulver', 'bagepulveret', // en ingrediens («Rør mel og bagepulver forsigtigt i.», blondie trin 10)
  'baguette', 'baguetten', 'baguetter', 'bagel', 'bagels', // brød, ikke ovnen
  'kogebog', 'kogebogen', // bogen
  'bagefter', 'bagved', // tid og sted. «bag» alene (forholdsordet) kan ikke skelnes fra «Bag bollerne.»: falsk fund med vilje
  'hovne', 'hovner', 'hovnet', 'dovne', 'sovne', // «ovn» inde i ordet: «Lad rosinerne hovne op.»
  'dampe', // en pause: «Lad kartoflerne dampe af.» Barnet rører dem ikke. «damper» og «dampende» er det varme
  // Råt
  'ægte', // «ægte vanilje»
  'kyllingebouillon', 'kyllingefond', 'kødbouillon', 'fiskebouillon', 'fiskefond', 'fiskesauce', // kogt og færdig: ikonet «bouillon»
  'kyllingepølser', // færdige (kogte) pølser, ligesom wienerpølser: ikonet «poelse». Rå pølse hedder «medister», som stammen fanger
  'kyllingepålæg', // pålæg er færdigt, ligesom skinke: ikonet «skinke». Ikke «kyllingetern»: de kan være rå
  // Redaktionelle ord (REDAKTION)
  'kildevand', // vand, ikke en kilde
  'skønt', // «skønt det tager tid» (selvom)
  'skønne', 'skønneste', // smukke: «to skønne gulerødder»
]);
// Det første ord i teksten, som stammen rammer, og som ikke er en undtagelse. Ellers null
function fund(re, tekst) {
  if (typeof tekst !== 'string') return null;
  for (const m of tekst.matchAll(re)) if (!UNDTAGELSER.has(m[0].toLowerCase())) return m;
  return null;
}
// Barnets sætninger («sker», v21): én fil pr. sætning, navngivet efter teksten (R.sker). At den er en sætning, appen siger, og er
// lavet af den, tjekker test-lyd.js
const LYD_SKER_RE = /^sker\/[0-9a-f]{12}\.mp3$/;
// Lydfilerne (js/replikker.js): <ret>/<trin>.mp3, <ret>/navn.mp3, <ret>/valgt.mp3, <ret>/ingrediens-<n>.mp3,
// <ret>/timer-optaget-<trin>.mp3, <ret>/uge.mp3 (kun retter i ugeplanen), <ret>/groen-<trin>.mp3 og
// <ret>/groen-ingrediens-<n>.mp3 (kun retter med mere grønt, js/groent.js) og faelles/<navn>.mp3
const LYD_RE = /^([a-z0-9]+(?:-[a-z0-9]+)*)\/(\d+|navn|valgt|ingrediens-\d+|timer-optaget-\d+|[a-z]+(?:-[a-z0-9]+)*)\.mp3$/;
// Børnenes valg af ugens mad (js/ugeplan.js): de samme fælles replikker som i vaerktoej/lav-taleliste.js
const UGE_FAELLES = [R.UGE_HVEM, R.HVILKEN_DAG, R.DAG_OPTAGET, R.UGE_TAK, R.ALLE_VALGT, R.UGE_FULD, R.GEM_FEJL, R.SIDE_FLERE,
  R.SIDE_FORRIGE, ...Object.keys(DYR).map(R.dyrVaelger), ...Object.keys(DYR).map(R.dyrFaerdig), ...[0, 1, 2, 3, 4, 5, 6].map(R.dag)];
const LYD_FAELLES = new Set(['faerdig', 'print-hold', 'voksen-start-begge', 'voksen-start-varme', 'voksen-start-kniv', 'gruppe-favoritter', ...Object.keys(GRUPPER).map((g) => 'gruppe-' + g),
  ...UGE_FAELLES.map((x) => /^faelles\/(.+)\.mp3$/.exec(x.fil)[1])]);

const erTekst = (v) => typeof v === 'string' && v.trim().length > 0;
const liste = (a) => a.join(', ');
const erHeltal = (v, fra, til) => Number.isInteger(v) && v >= fra && v <= til;

// «Mere grønt i maden» (js/groent.js): retter med hakket kød får halvt kød og halvt røde linser, vand til linserne og ét
// nyt trin. Formen på «tumbi.mere_groent» tjekker patchFejl; her tjekkes, at rettelsen gør det, den lover, og
// tjekMereGroent i valider() tjekker retten med mere grønt som enhver anden ret
const GROEN_KOED = [0.45, 0.55]; // det hakkede kød: halvdelen af grundrettens
const GROEN_LINSER = [0.3, 0.5]; // tørre røde linser i forhold til det fjernede kød (100 g linser for 250 g kød)
const GROEN_VAND = [2, 4]; // ml vand pr. g linser (3 dl til 100 g)
const GROEN_KOGETID = 900; // sek.: linserne koger mindst 15 min (timerne fra trinnet med linserne og frem; en grov kontrol)
const erHakketKoed = (vare) => typeof vare === 'string' && vare.startsWith('hakket-') && Object.hasOwn(VARER, vare) && VARER[vare].slags === 'koed';
const erLinser = (vare) => vare === 'roede-linser';
const erVand = (vare) => vare === 'vand';
const procent = (x) => Math.round(x * 100);

// Hvor meget en ret har af de varer, testen vælger, i varens grundenhed (g eller ml). Linjer uden «antal» tæller ikke
function vareMaengde(json, test) {
  const ti = json && json.tumbi && Array.isArray(json.tumbi.ingredienser) ? json.tumbi.ingredienser : [];
  let sum = 0;
  for (const x of ti) {
    if (x && test(x.vare) && typeof x.antal === 'number' && Object.hasOwn(ENHEDER, x.enhed)) sum += x.antal * ENHEDER[x.enhed].faktor;
  }
  return sum;
}

// «250 g» med «enhed» "g": tallet i mængden og «antal» skal være det samme, når enheden står i mængden
function tekstAntalFejl(hvor, x) {
  const m = /^(\d+(?:[.,]\d+)?) (\S+)$/.exec(x && typeof x.maengde === 'string' ? x.maengde : '');
  if (!m || m[2] !== x.enhed || Number(m[1].replace(',', '.')) === x.antal) return [];
  return [hvor + ': mængden er «' + x.maengde + '», men «antal» er ' + JSON.stringify(x.antal)];
}

// Det hakkede kød i grundretten: hver linje skal skiftes til det halve
function koedFejl(r, p) {
  const grund = Array.isArray(r.tumbi.ingredienser) ? r.tumbi.ingredienser : [];
  const skift = Array.isArray(p.ingredienser) ? p.ingredienser : [];
  const koed = grund.map((x, i) => [x, i]).filter(([x]) => x && erHakketKoed(x.vare));
  if (!koed.length) return ['grundretten har intet hakket kød (en vare «hakket-…» med «slags»: "koed" i «tumbi.ingredienser»)'];
  const fejl = [];
  const [fra, til] = GROEN_KOED;
  for (const [x, i] of koed) {
    const ny = skift.find((s) => s.i === i);
    const hvor = 'ingrediens ' + (i + 1) + ' («' + (Array.isArray(r.recipeIngredient) ? r.recipeIngredient[i] : '') + '»)';
    if (!ny) fejl.push(hvor + ' er hakket kød: skift den til det halve i «ingredienser»');
    else if (typeof x.antal === 'number' && typeof ny.antal === 'number' && (ny.antal < x.antal * fra || ny.antal > x.antal * til)) {
      fejl.push(hvor + ': kødet skal være det halve (' + procent(fra) + '-' + procent(til) + ' % af ' + x.antal + ' ' + x.enhed + '), fandt ' + ny.antal + ' ' + x.enhed);
    }
  }
  return fejl;
}

// Røde linser i forhold til det fjernede kød, og vand nok til at koge dem. r er grundretten, g retten med mere grønt
function linseFejl(r, g) {
  if (vareMaengde(r, erLinser) > 0) return ['grundretten har allerede røde linser'];
  const linser = vareMaengde(g, erLinser);
  if (linser <= 0) return ['der mangler en ny linje med røde linser i «nye_ingredienser» («vare»: "roede-linser" med «antal» og «enhed»)'];
  const fejl = [];
  const koed = vareMaengde(r, erHakketKoed) - vareMaengde(g, erHakketKoed);
  const [lFra, lTil] = [Math.ceil(koed * GROEN_LINSER[0]), Math.floor(koed * GROEN_LINSER[1])];
  if (koed > 0 && (linser < lFra || linser > lTil)) {
    fejl.push('røde linser: ' + linser + ' g, men det skal være ' + procent(GROEN_LINSER[0]) + '-' + procent(GROEN_LINSER[1]) + ' % af det fjernede kød (' + koed + ' g), altså ' + lFra + '-' + lTil + ' g');
  }
  const vand = vareMaengde(g, erVand) - vareMaengde(r, erVand);
  const [vFra, vTil] = [linser * GROEN_VAND[0], linser * GROEN_VAND[1]];
  if (vand < vFra || vand > vTil) {
    fejl.push('vand: ' + vand + ' ml mere end grundretten, men ' + linser + ' g linser skal have ' + vFra + '-' + vTil + ' ml (en ny linje med «vare»: "vand", «antal» og «enhed»)');
  }
  return fejl;
}

// Præcis ét nyt trin, som viser linserne, og tid nok til at koge dem
function groenTrinFejl(p, g) {
  const nye = Array.isArray(p.nye_trin) ? p.nye_trin : [];
  const harLinser = (s) => Boolean(s && s.tumbi && Array.isArray(s.tumbi.ikoner) && s.tumbi.ikoner.includes('linser'));
  const fejl = [];
  if (nye.length !== 1) fejl.push('der skal være præcis ét nyt trin i «nye_trin», fandt ' + nye.length);
  if (nye.length && !nye.some(harLinser)) fejl.push('det nye trin skal vise linserne (ikonet "linser" i «tumbi.ikoner»)');
  const k = g.recipeInstructions.findIndex(harLinser);
  if (k >= 0) {
    const sek = g.recipeInstructions.slice(k).reduce((sum, s) => sum + (s && s.tumbi && Number.isInteger(s.tumbi.timer_sek) ? s.tumbi.timer_sek : 0), 0);
    if (sek < GROEN_KOGETID) fejl.push('linserne skal koge mindst ' + GROEN_KOGETID / 60 + ' min, men timerne fra trinnet med linserne og frem er ' + Math.round(sek / 60) + ' min');
  }
  return fejl;
}

// Pris og grønt: linser er billigere end kød, og de tæller ikke som grønt. Noten om prisen siger, hvordan den er regnet
function prisFejl(t, p) {
  const fejl = [];
  if (Number.isInteger(t.pris_kr) && Number.isInteger(p.pris_kr) && p.pris_kr >= t.pris_kr) {
    fejl.push('«pris_kr» (' + p.pris_kr + ' kr.) skal være lavere end grundrettens (' + t.pris_kr + ' kr.): linser er billigere end kød');
  }
  if (Number.isInteger(t.groent_g) && Number.isInteger(p.groent_g) && p.groent_g < t.groent_g) {
    fejl.push('«groent_g» (' + p.groent_g + ' g) må ikke være mindre end grundrettens (' + t.groent_g + ' g); linser tæller ikke som grønt');
  }
  if ('pris_kr' in p && erTekst(t.ugeplan_kilde) && !/linser/i.test(t.ugeplan_kilde)) {
    fejl.push('«tumbi.ugeplan_kilde» skal også sige, hvordan prisen med mere grønt er regnet (nævn linserne)');
  }
  return fejl;
}

// Alt, rettelsen skal gøre. r er grundretten (formen er tjekket), g retten med mere grønt (medMereGroent)
export function groentIndholdFejl(r, g) {
  const p = r.tumbi.mere_groent;
  const fejl = [...koedFejl(r, p), ...linseFejl(r, g), ...groenTrinFejl(p, g), ...prisFejl(r.tumbi, p)];
  // Mængden på de nye og skiftede linjer (lyd groen-ingrediens-<n>) passer til «antal»
  g.tumbi.ingredienser.forEach((x, i) => {
    if (x && typeof x.lyd === 'string' && x.lyd.startsWith('groen-')) fejl.push(...tekstAntalFejl('ingrediens ' + (i + 1) + ' i retten med mere grønt', x));
  });
  return fejl;
}

// Indkøbsvarerne i js/katalog.js: afdeling, grundenhed, ikon og pakke skal passe sammen. Tager katalogets tabeller som
// argument, så test-validator.js kan prøve en ødelagt kopi. Giver en liste med fejl (tom, når alt er i orden)
export function validerVarer({ VARER: varer, AFDELINGER: afdelinger, ENHEDER: enheder, INGREDIENSER: ikoner }) {
  const fejl = [];
  // Et omdøbt ikon må ikke falde ud af listen i stilhed
  for (const i of KOED_FISK_IKONER) if (!Object.hasOwn(ikoner, i)) fejl.push('test/test-opskrifter.js: KOED_FISK_IKONER: ukendt ikon ' + JSON.stringify(i));
  for (const [id, v] of Object.entries(varer)) {
    const f = (besked) => fejl.push('js/katalog.js: VARER «' + id + '»: ' + besked);
    if (!ID_RE.test(id)) f('id\'et skal være små bogstaver, tal og bindestreg');
    if (!v || typeof v !== 'object') { f('skal være et objekt'); continue; }
    for (const k of Object.keys(v)) if (!VARE_NOEGLER.has(k)) f('ukendt felt «' + k + '»');
    if (!erTekst(v.navn)) f('«navn» skal være en tekst');
    if (!Object.hasOwn(afdelinger, v.afd)) f('ukendt afdeling ' + JSON.stringify(v.afd) + ' (lovlige: ' + liste(Object.keys(afdelinger)) + ')');
    if (!Object.hasOwn(enheder, v.enhed)) f('ukendt enhed ' + JSON.stringify(v.enhed));
    else if (enheder[v.enhed].faktor !== 1) f('«enhed» skal være en grundenhed (faktor 1), fandt «' + v.enhed + '»');
    if (!Object.hasOwn(ikoner, v.ikon)) f('ukendt ikon ' + JSON.stringify(v.ikon) + ' (ikonerne står i INGREDIENSER)');
    if ('basis' in v && v.basis !== true) f('«basis» skal være true (udelad feltet ellers)');
    if ('skjul' in v && v.skjul !== true) f('«skjul» skal være true (udelad feltet ellers)');
    if ((v.basis === true) !== (v.afd === 'basis')) f('«basis»: true og afdelingen «basis» følges ad');
    if (v.skjul === true && v.basis !== true) f('«skjul» gælder kun basisvarer (de lægges ikke sammen)');
    if ('slags' in v && !SLAGS.includes(v.slags)) f('«slags» skal være "koed" eller "fisk" (udelad feltet ellers), fandt ' + JSON.stringify(v.slags));
    if (KOED_FISK_IKONER.includes(v.ikon) && !('slags' in v)) f('ikonet «' + v.ikon + '» er kød eller fisk, så varen skal have «slags»: "koed" eller "fisk"');
    if ('pakke' in v) {
      const p = v.pakke;
      if (!Array.isArray(p) || p.length !== 3 || !Number.isInteger(p[0]) || p[0] <= 0 || !erTekst(p[1]) || !erTekst(p[2])) {
        f('«pakke» skal være [indhold i varens enhed (heltal over 0), ental, flertal], fandt ' + JSON.stringify(p));
      }
      if (v.basis === true) f('en basisvare har ingen «pakke» (den står uden mængde)');
    }
  }
  return fejl;
}

export function valider(rod = ROD) {
  const fejl = [];
  const fejlI = (fil, besked) => fejl.push(fil + ': ' + besked);
  const findes = (rel) => fs.existsSync(path.join(rod, rel));
  const tal = { retter: 0, venter: 0, trin: 0, timere: 0, voksentrin: 0 };

  function laesJson(rel) {
    let tekst;
    try {
      tekst = fs.readFileSync(path.join(rod, rel), 'utf8');
    } catch (e) {
      fejlI(rel, 'filen kan ikke læses (' + e.code + ')');
      return null;
    }
    try {
      return JSON.parse(tekst.replace(/^﻿/, ''));
    } catch (e) {
      fejlI(rel, 'er ikke gyldig JSON: ' + e.message);
      return null;
    }
  }

  for (const x of validerVarer({ VARER, AFDELINGER, ENHEDER, INGREDIENSER })) fejl.push(x);

  // Grafikken: ét billede pr. verbum, pr. ingrediens-ikon, pr. dyr og fejringen
  for (const v of Object.keys(VERBER)) if (!findes(grafikVerbum(v))) fejlI(grafikVerbum(v), 'billedet mangler (verbum «' + v + '»)');
  for (const i of [...Object.keys(INGREDIENSER), ...Object.keys(KOED_BILLEDER), ...Object.keys(VARE_BILLEDER)]) if (!findes(grafikIngrediens(i))) fejlI(grafikIngrediens(i), 'billedet mangler (ingrediens «' + i + '»)');
  for (const d of Object.keys(DYR)) if (!findes(grafikDyr(d))) fejlI(grafikDyr(d), 'billedet mangler (dyret «' + d + '»)');
  if (!findes(GRAFIK_FAERDIG)) fejlI(GRAFIK_FAERDIG, 'billedet mangler (fejringen)');

  // index.json og filerne skal passe sammen
  let filer = [];
  try {
    filer = fs.readdirSync(path.join(rod, 'opskrifter')).filter((n) => n.endsWith('.json') && n !== 'index.json').sort();
  } catch (e) {
    fejlI('opskrifter/', 'mappen kan ikke læses (' + e.code + ')');
  }
  // Forsidens afsnit: hver ret står i præcis én kendt gruppe (js/katalog.js GRUPPER), og grupperne har billeder
  for (const g of Object.keys(GRUPPER)) if (!findes(grafikGruppe(g))) fejlI(grafikGruppe(g), 'billedet mangler (gruppen «' + g + '»)');
  const index = laesJson('opskrifter/index.json');
  const IX = 'opskrifter/index.json';
  if (index) {
    if (index.version !== 2) fejlI(IX, '«version» skal være 2, fandt ' + JSON.stringify(index.version));
    for (const k of Object.keys(index)) if (k !== 'version' && k !== 'grupper') fejlI(IX, 'ukendt felt «' + k + '» (retterne står i «grupper»)');
    if (!Array.isArray(index.grupper) || !index.grupper.length) fejlI(IX, '«grupper» skal være en liste med mindst én gruppe');
    else {
      const gruppeAf = new Map(); // ret → gruppe
      const grupper = new Set();
      for (const g of index.grupper) {
        const gid = g && g.id;
        if (typeof gid !== 'string' || !Object.hasOwn(GRUPPER, gid)) { fejlI(IX, 'ukendt gruppe ' + (typeof gid === 'string' ? '«' + gid + '»' : JSON.stringify(gid)) + ' (lovlige: ' + liste(Object.keys(GRUPPER)) + ')'); continue; }
        if (grupper.has(gid)) fejlI(IX, 'gruppen «' + gid + '» står der to gange');
        grupper.add(gid);
        for (const k of Object.keys(g)) if (k !== 'id' && k !== 'retter') fejlI(IX, 'gruppen «' + gid + '»: ukendt felt «' + k + '»');
        if (!Array.isArray(g.retter) || !g.retter.length) { fejlI(IX, 'gruppen «' + gid + '» skal have mindst én ret i «retter»'); continue; }
        for (const id of g.retter) {
          if (typeof id !== 'string' || !ID_RE.test(id)) fejlI(IX, 'ugyldigt id ' + JSON.stringify(id));
          else if (gruppeAf.get(id) === gid) fejlI(IX, 'id «' + id + '» står der to gange');
          else if (gruppeAf.has(id)) fejlI(IX, '«' + id + '» står i to grupper (' + gruppeAf.get(id) + ' og ' + gid + '); en ret står i præcis én');
          else {
            if (!filer.includes(id + '.json')) fejlI(IX, 'retten «' + id + '» findes ikke (mangler opskrifter/' + id + '.json)');
            gruppeAf.set(id, gid);
          }
        }
      }
      for (const fil of filer) {
        if (!gruppeAf.has(fil.slice(0, -5))) fejlI('opskrifter/' + fil, 'står ikke i opskrifter/index.json');
      }
    }
  }

  // Retter, der venter på deres billede: samme krav, men uden billedet, index.json og lyden, så en rettelse dér ikke går i
  // stykker uden at nogen ser det, før retten flyttes ind (review L4, 31-10)
  let venter = [];
  if (findes(VENTER)) {
    try {
      venter = fs.readdirSync(path.join(rod, VENTER)).filter((n) => n.endsWith('.json')).sort();
    } catch (e) {
      fejlI(VENTER + '/', 'mappen kan ikke læses (' + e.code + ')');
    }
  }

  const trinAntal = new Map(); // id → antal trin (til lydlisten)
  const ingrAntal = new Map(); // id → antal ingredienser (til lydlisten)
  const iUgeplan = new Set(); // id'er på retter i ugeplanen (til lydlisten: <ret>/uge.mp3)
  const groenTrin = new Map(); // id → antal trin i retten med mere grønt (til lydlisten: <ret>/groen-<nr>.mp3)
  const groenIngr = new Map(); // id → antal ingredienser i retten med mere grønt
  let flestTrin = 0;
  const sete = new Set();
  // Én ret: r er den læste JSON, rel stien i fejlene, filId filnavnet uden .json. venterPaaBillede: retten ligger i
  // docs/venter-paa-billede (uden billede, index.json og lyd). groen: r er retten med mere grønt (medMereGroent), som
  // tjekkes efter grundretten: den har samme id og billede, «lyd» på ingredienser og trin, og tælles ikke for sig
  function tjekRet(r, { rel, filId, venterPaaBillede, groen = false }) {
    // OK-linjens trin, voksen-trin og timere er kun retterne i appen (opskrifter/), ikke dem, der venter (review 31-10)
    const taelt = venterPaaBillede || groen ? { trin: 0, voksentrin: 0, timere: 0 } : tal;
    const f = (besked) => fejlI(rel, besked);
    const redaktion = (hvor, v) => {
      const m = fund(REDAKTION, v);
      if (m) f(hvor + ': «' + m[0] + '» er en redaktionel note: den hører til i «tumbi.kilde», ikke i teksten, der vises: «' + v + '»');
    };
    if (typeof r !== 'object' || Array.isArray(r)) { f('skal være ét JSON-objekt'); return; }

    for (const k of PAAKRAEVET) if (!(k in r)) f('mangler «' + k + '»');
    for (const k of Object.keys(r)) if (!TOP_NOEGLER.has(k)) f('ukendt felt «' + k + '»');
    if ('@context' in r && r['@context'] !== 'https://schema.org') f('«@context» skal være "https://schema.org"');
    if ('@type' in r && r['@type'] !== 'Recipe') f('«@type» skal være "Recipe", fandt ' + JSON.stringify(r['@type']));
    for (const k of ['name', 'description', 'recipeYield']) if (k in r && !erTekst(r[k])) f('«' + k + '» skal være en tekst, der ikke er tom');
    for (const k of ['name', 'description', 'recipeYield']) redaktion('«' + k + '»', r[k]);
    if ('inLanguage' in r && r.inLanguage !== 'da') f('«inLanguage» skal være "da"');
    for (const k of ['prepTime', 'cookTime', 'totalTime']) {
      if (k in r && (typeof r[k] !== 'string' || !ISO_RE.test(r[k]) || isoTilMinutter(r[k]) == null)) f('«' + k + '» skal være en ISO 8601-varighed som "PT15M" eller "PT1H10M", fandt ' + JSON.stringify(r[k]));
    }

    // Retten: tumbi-objektet
    const t = r.tumbi;
    let id = filId;
    if (t && typeof t === 'object') {
      for (const k of Object.keys(t)) if (!RET_TUMBI.has(k)) f('ukendt felt «tumbi.' + k + '»');
      if (t.id !== filId) f('tumbi.id ' + JSON.stringify(t.id) + ' passer ikke til filnavnet «' + filId + '»');
      if (typeof t.id === 'string') id = t.id;
      if (!ID_RE.test(filId)) f('filnavnet skal være små bogstaver, tal og bindestreg (æ, ø og å skrives ae, oe og aa)');
      if (!groen && sete.has(id)) f('id «' + id + '» bruges også af en anden opskrift');
      sete.add(id);
      if (t.version !== 1) f('«tumbi.version» skal være 1');
      if (typeof t.afproevet !== 'boolean') f('«tumbi.afproevet» skal være true eller false');
      if (!erTekst(t.kilde)) f('«tumbi.kilde» skal være en tekst, fx "Egen tekst"');
      // Punktum + mellemrum + stort bogstav er en ny sætning («ca. 3 dl» er det ikke)
      else if (/\.\s+\p{Lu}/u.test(t.kilde) && !/[.!?]$/.test(t.kilde.trim())) f('«tumbi.kilde» har flere sætninger og skal slutte med punktum');
      // Kilden står på printet (js/print.js), så den må ikke vise en sti i projektet: den voksne kan ikke bruge den.
      // Sporbarheden står i CLAUDE.md (docs/research/) (UI-review V10, 23-10)
      if (erTekst(t.kilde)) {
        const sti = t.kilde.match(/\bdocs\/\S*|\b[\w-]+\.(?:md|json|js|html)\b/);
        if (sti) f('«tumbi.kilde» viser stien «' + sti[0] + '» på printet: skriv kilden uden sti, fx «Mængderne er fra vores research om billige retter (22-10-2026).»');
        // Printet viser ikke pris og grønt, så noten om dem står i «tumbi.ugeplan_kilde», som ingen side viser. Før stod
        // en lang sætning om 365discount og grønt i foden under hver ret i ugeplanen (UI-review 2, 23-10)
        // Ord med «pris» (kilopris, hyldepriser), «365 Discount» og «grønt» i alle bøjninger; kun «grøntsag…» er en vare
        const pris = t.kilde.match(/(?<!\p{L})(?:\p{L}*pris|365\s?discount|grønt(?!sag))/iu);
        if (pris) f('«tumbi.kilde» nævner «' + pris[0] + '», men printet viser ikke pris og grønt: skriv det i «tumbi.ugeplan_kilde»');
      }
      if ('ugeplan_kilde' in t && !(erTekst(t.ugeplan_kilde) && /[.!?]$/.test(t.ugeplan_kilde.trim()))) {
        f('«tumbi.ugeplan_kilde» skal være en tekst, der slutter med punktum (butik og metode for pris og grønt), fandt ' + JSON.stringify(t.ugeplan_kilde));
      }
      // Ugeplanen. Felterne tjekkes, når de står der, og kræves, når retten er med i ugeplanen
      if ('ugeplan' in t && t.ugeplan !== true) f('«tumbi.ugeplan» skal være true (udelad feltet, når retten ikke er med i ugeplanen), fandt ' + JSON.stringify(t.ugeplan));
      if (t.ugeplan === true) for (const k of UGEPLAN_FELTER) if (!(k in t)) f('«tumbi.ugeplan» kræver «tumbi.' + k + '»');
      if ('portioner' in t && !erHeltal(t.portioner, 1, 12)) f('«tumbi.portioner» skal være et heltal fra 1 til 12 (antal personer, opskriften er til), fandt ' + JSON.stringify(t.portioner));
      if ('pris_kr' in t && !erHeltal(t.pris_kr, 1, Infinity)) f('«tumbi.pris_kr» skal være et heltal over 0 (kr. for hele retten), fandt ' + JSON.stringify(t.pris_kr));
      if ('pris_dato' in t && !(typeof t.pris_dato === 'string' && PRIS_DATO_RE.test(t.pris_dato))) f('«tumbi.pris_dato» skal være ÅÅÅÅ-MM (måneden, prisen er fra), fandt ' + JSON.stringify(t.pris_dato));
      if ('groent_g' in t && !erHeltal(t.groent_g, 0, Infinity)) f('«tumbi.groent_g» skal være et heltal fra 0 (gram grønt i hele retten), fandt ' + JSON.stringify(t.groent_g));
    } else if ('tumbi' in r) f('«tumbi» skal være et objekt');
    const ugeplan = Boolean(t && typeof t === 'object' && t.ugeplan === true);
    if (ugeplan && !venterPaaBillede && !groen) iUgeplan.add(filId);

    if ('image' in r && r.image !== grafikRet(filId)) f('«image» skal være "' + grafikRet(filId) + '", fandt ' + JSON.stringify(r.image));
    if (!venterPaaBillede && !groen && !findes(grafikRet(filId))) fejlI(grafikRet(filId), 'billedet mangler (retten «' + filId + '»)');

    // Ingredienserne og deres ikoner
    const ingr = r.recipeIngredient;
    const retIkoner = new Set();
    if ('recipeIngredient' in r && (!Array.isArray(ingr) || !ingr.length || !ingr.every(erTekst))) f('«recipeIngredient» skal være en liste med tekster');
    if (Array.isArray(ingr)) ingr.forEach((x, i) => redaktion('ingrediens ' + (i + 1), x));
    if (Array.isArray(ingr) && !venterPaaBillede) (groen ? groenIngr : ingrAntal).set(filId, ingr.length);
    if ('tool' in r && (!Array.isArray(r.tool) || !r.tool.every(erTekst))) f('«tool» skal være en liste med tekster');
    if (Array.isArray(r.tool)) r.tool.forEach((x, i) => redaktion('redskab ' + (i + 1), x)); // printet viser dem under «Redskaber»
    if (t && typeof t === 'object' && Array.isArray(ingr)) {
      const ti = t.ingredienser;
      if (!Array.isArray(ti)) f('«tumbi.ingredienser» mangler: én { "ikon", "maengde" } pr. linje i recipeIngredient');
      else {
        if (ti.length !== ingr.length) f('«tumbi.ingredienser» har ' + ti.length + ' linjer, men recipeIngredient har ' + ingr.length);
        ti.forEach((x, i) => {
          const hvor = 'ingrediens ' + (i + 1);
          if (!x || typeof x !== 'object') { f(hvor + ': skal være { "ikon", "maengde" }'); return; }
          if (!Object.hasOwn(INGREDIENSER, x.ikon)) f(hvor + ': ukendt ikon ' + JSON.stringify(x.ikon) + ' — brug et af: ' + liste(Object.keys(INGREDIENSER)));
          else retIkoner.add(x.ikon);
          const raaOrd = fund(RAA_ORD, ingr[i]);
          if (raaOrd && !RAA_IKONER.includes(x.ikon)) f(hvor + ': «' + raaOrd[0] + '» er råt kød eller æg, så ikonet skal være ' + RAA_IKONER.map((r) => '"' + r + '"').join(' eller ') + ', fandt ' + JSON.stringify(x.ikon));
          if (typeof x.maengde !== 'string') f(hvor + ': «maengde» skal være en tekst (tom, hvis der ingen mængde er)');
          else if (x.maengde && typeof ingr[i] === 'string' && !ingr[i].startsWith(x.maengde + ' ')) f(hvor + ': mængden «' + x.maengde + '» passer ikke til «' + ingr[i] + '»');
          // En tom mængde regnes aldrig om og giver ingen voksen-linje (js/skaler.js), så en glemt mængde skal fanges her
          else if (x.maengde === '' && typeof ingr[i] === 'string' && /^[\d½¼¾]/.test(ingr[i])) f(hvor + ': linjen «' + ingr[i] + '» starter med et tal, men «maengde» er tom');
          for (const k of Object.keys(x)) if (!INGR_NOEGLER.has(k) && !(groen && k === 'lyd')) f(hvor + ': ukendt felt «' + k + '»');
          // Indkøbslisten: varen og mængden i en enhed, der kan lægges sammen med varens (kræves i ugeplanen)
          if (!('vare' in x)) { if (ugeplan) f(hvor + ': mangler «vare» (retten er i ugeplanen; varerne står i VARER i js/katalog.js)'); return; }
          if (typeof x.vare !== 'string' || !Object.hasOwn(VARER, x.vare)) { f(hvor + ': ukendt vare ' + JSON.stringify(x.vare) + ' (står ikke i VARER i js/katalog.js)'); return; }
          const v = VARER[x.vare];
          // Linjens billede er varens (review U8 17-11: karryen viste et bundt krydderurter, men varen er et krydderi)
          if (Object.hasOwn(INGREDIENSER, x.ikon) && x.ikon !== v.ikon) f(hvor + ': ikonet skal være varens ikon i VARER, "' + v.ikon + '" for «' + x.vare + '», fandt ' + JSON.stringify(x.ikon));
          if (('antal' in x) !== ('enhed' in x)) f(hvor + ': «antal» og «enhed» følges ad');
          else if (!('antal' in x)) { if (v.basis !== true) f(hvor + ': mangler «antal» og «enhed» (kun basisvarer som salt og peber må undlade dem)'); }
          else {
            if (typeof x.antal !== 'number' || !Number.isFinite(x.antal) || x.antal <= 0) f(hvor + ': «antal» skal være et tal over 0, fandt ' + JSON.stringify(x.antal));
            const samme = Object.keys(ENHEDER).filter((e) => ENHEDER[e].dim === ENHEDER[v.enhed].dim);
            if (typeof x.enhed !== 'string' || !Object.hasOwn(ENHEDER, x.enhed)) f(hvor + ': ukendt enhed ' + JSON.stringify(x.enhed) + ' (lovlige: ' + liste(Object.keys(ENHEDER)) + ')');
            else if (!samme.includes(x.enhed)) f(hvor + ': enheden «' + x.enhed + '» kan ikke lægges sammen med varen «' + x.vare + '» (i «' + v.enhed + '»): skriv mængden om til ' + liste(samme));
          }
        });
      }
    }

    // Karry kan have selleri og sennep. Nævner retten sine allergener, skal karryen være med (review F8 17-11: kylling i karry)
    const ingrTekst = Array.isArray(r.recipeIngredient) ? r.recipeIngredient.join(' ') : '';
    const trin1Note = Array.isArray(r.recipeInstructions) && r.recipeInstructions[0] && r.recipeInstructions[0].tumbi ? r.recipeInstructions[0].tumbi.note : '';
    if (/karry/iu.test(ingrTekst)) {
      const allergener = typeof r.description === 'string' ? (/Allergener:.*/u.exec(r.description) || [''])[0] : '';
      // Og retten nævner altid sine allergener, også når karryen er den eneste (tillæg til review F8 17-11: tre karryretter
      // nævnte ingen allergener, så reglen herunder fangede dem ikke)
      if (!allergener) f('retten har karry, så «description» skal nævne allergenerne med «Allergener: …» (karryen kan have selleri, sennep eller gluten)');
      if (typeof trin1Note !== 'string' || !/Retten (?:kan )?indeholde/u.test(trin1Note)) f('retten har karry, så noten i trin 1 skal nævne allergenerne med «Retten indeholder …» eller «Retten kan indeholde …»');
      for (const [hvor, tekst] of [['«description»', allergener], ['noten i trin 1', trin1Note]]) {
        if (typeof tekst === 'string' && /Allergener:|Retten (?:kan )?indeholde/u.test(tekst) && !/karry/iu.test(tekst)) f(hvor + ' nævner allergenerne, men ikke karryen (den kan have selleri, sennep eller gluten): «' + tekst + '»');
      }
      // Hver købt vare fra PAKKE_VARER står i samme sætning (eller led efter «;») som ordet «pakke» i begge tekster, og leddet
      // giver eksempler med «fx»
      for (const [vare, re, ejefald] of PAKKE_VARER) {
        if (!re.test(ingrTekst)) continue;
        for (const [hvor, tekst] of [['«description»', allergener], ['noten i trin 1', trin1Note]]) {
          if (typeof tekst !== 'string' || !tekst) continue; // en manglende tekst er meldt ovenfor
          const led = tekst.split(/[.;]/u).find((l) => re.test(l) && /pakke/iu.test(l));
          if (!led) f(hvor + ': allergenerne i ' + vare + ' afhænger af mærket, så teksten skal sende den voksne til pakken, fx «Tjek ' + ejefald + ' pakke for allergener, fx …»: «' + tekst + '»');
          else if (!FX.test(led)) f(hvor + ': pakken nævnes med eksempler efter «fx», så teksten ikke lover en fuld liste, fx «Tjek ' + ejefald + ' pakke for allergener, fx selleri og sennep»: «' + tekst + '»');
        }
      }
      // De faste allergener står før pakken: i «Allergener: …» før det første «;», og i sætningen «Retten indeholder …»
      const fast = [
        ['«description»', allergener ? allergener.split(';')[0] : null, 'Allergener: '],
        ['noten i trin 1', typeof trin1Note === 'string' && /Retten (?:kan )?indeholde/u.test(trin1Note) ? (/Retten indeholder[^.]*/u.exec(trin1Note) || [''])[0] : null, 'Retten indeholder '],
      ];
      for (const [re, allergen] of ALTID_ALLERGENER) {
        const vare = re.exec(ingrTekst);
        if (!vare) continue;
        for (const [hvor, tekst, start] of fast) {
          if (tekst !== null && !tekst.includes(allergen)) f(hvor + ': «' + vare[0] + '» har altid ' + allergen + ', så det står fast før pakken: «' + start + allergen + ' …»');
        }
      }
    }

    // brug, goer, sker og billede (v21): reglerne står i vaerktoej/brug-regler.js. At billedets SVG findes, tjekker
    // test/test-brug.js for alle på én gang
    trinFeltFejl(r).forEach(f);

    // Trinene
    const trin = r.recipeInstructions;
    if (!('recipeInstructions' in r)) { /* allerede meldt */ } else if (!Array.isArray(trin) || trin.length < 3) f('«recipeInstructions» skal være en liste med mindst 3 trin');
    else {
      if (!venterPaaBillede) {
        (groen ? groenTrin : trinAntal).set(filId, trin.length);
        flestTrin = Math.max(flestTrin, trin.length);
      }
      let timerSek = 0;
      const forurenet = new Set(); // trin, der allerede er meldt for at røre andet efter det rå
      let raaDej = null; // { trin, ikoner }: det seneste trin, der blandede noget råt i dejen, indtil der æltes, steges eller bages
      let raaPensling = null; // { trin, ikoner }: det seneste trin, der penslede med råt æg, indtil der steges eller bages
      let raaKoed = null; // { trin, ikoner }: det seneste trin med råt kød, indtil der bages, steges eller koges
      trin.forEach((s, i) => {
        const hvor = 'trin ' + (i + 1);
        taelt.trin++;
        if (!s || s['@type'] !== 'HowToStep') f(hvor + ': «@type» skal være "HowToStep"');
        if (!s || !erTekst(s.text)) { f(hvor + ': mangler «text»'); return; }
        const ord = antalOrd(s.text);
        if (ord > MAKS_ORD) f(hvor + ': teksten er for lang (' + ord + ' ord, højst ' + MAKS_ORD + '): «' + s.text + '»');
        redaktion(hvor, s.text);
        const st = s.tumbi;
        if (!st || typeof st !== 'object') { f(hvor + ': mangler «tumbi» med et verbum'); return; }
        for (const k of Object.keys(st)) if (!TRIN_NOEGLER.has(k) && !(groen && k === 'lyd')) f(hvor + ': ukendt felt «tumbi.' + k + '»');
        if (!Object.hasOwn(VERBER, st.verbum)) f(hvor + ': ukendt verbum ' + JSON.stringify(st.verbum) + ' — brug et af: ' + liste(Object.keys(VERBER)));
        if ('voksen_hjaelp' in st && !Object.hasOwn(VOKSEN_HJAELP, st.voksen_hjaelp)) f(hvor + ': «voksen_hjaelp» skal være ' + liste(Object.keys(VOKSEN_HJAELP).map((x) => '"' + x + '"')) + ', fandt ' + JSON.stringify(st.voksen_hjaelp));
        // «voksen: true» viser advarselstrekanten; «voksen_hjaelp» siger hvorfor (kniven eller flammen). De to følges ad.
        if ('voksen' in st && st.voksen !== true) f(hvor + ': «voksen» skal være true (udelad feltet, når barnet kan selv), fandt ' + JSON.stringify(st.voksen));
        else if (st.voksen === true && !('voksen_hjaelp' in st)) f(hvor + ': "voksen": true kræver også «voksen_hjaelp» ("kniv", "varme" eller "andet")');
        if ('voksen_hjaelp' in st && st.voksen !== true) f(hvor + ': «voksen_hjaelp» kræver også "voksen": true');
        // Siger teksten selv, at den voksne gør det, skal trinnet ligne de andre voksen-trin (UI-review 27-12: potasken i
        // honninghjerter, der ætser, stod uden trekant og ramme, og barnet kunne trykke «Næste»)
        if (/(?<!\p{L})voks(?:en|ne)(?!\p{L})/iu.test(s.text) && st.voksen !== true) f(hvor + ': teksten siger, at den voksne gør det, så trinnet skal have "voksen": true og «voksen_hjaelp» ("kniv", "varme" eller "andet"): «' + s.text + '»');
        const krav = Object.hasOwn(VOKSEN_KRAV, st.verbum) ? VOKSEN_KRAV[st.verbum] : undefined;
        if (krav && (st.voksen !== true || st.voksen_hjaelp !== krav)) f(hvor + ': verbet «' + st.verbum + '» skal have "voksen": true og "voksen_hjaelp": "' + krav + '"');
        // Piske, pensle, mose og drysse kan barnet selv; hjælper den voksne, er det for varmens skyld (varmt fedt, gryde, pande)
        if (KUN_VARME_HJAELP.includes(st.verbum) && 'voksen_hjaelp' in st && st.voksen_hjaelp !== 'varme') f(hvor + ': verbet «' + st.verbum + '» kan barnet selv. Hjælper den voksne, er det for varmens skyld: brug "voksen_hjaelp": "varme", fandt ' + JSON.stringify(st.voksen_hjaelp));
        // Billedet til «drysse» er ost på en pizza. Drysses der i en skål, har det sit eget billede (review U4 17-11: bagepulver i naan-dejen)
        if (st.verbum === 'drysse' && /(?<!\p{L})skål(?:en)?(?!\p{L})/u.test(s.text)) f(hvor + ': der drysses i en skål, så brug verbet "drysse-skaal" (billedet til «drysse» er en pizza): «' + s.text + '»');
        // Billedet til «pille» er et æg, der får skallen pillet af, og til «smuldre» en terning, der smuldres. Blade, der
        // plukkes, har deres eget billede, efter ikonet (krydderurter og grønkål) eller teksten (salatbladene har ikonet
        // «kaal»). Review U5 17-11: persillen i hvidløgsnaan viste et æg; v12 18-11: 8 blad-trin viste terningen.
        // Pluk-teksten regnes først (review 18-11: «Pil fire blade af salaten, og skyl dem.» fik rådet «skylle»): så er også
        // «haelde», «si-daase» og «skylle» «plukke», og si-reglen herunder springes over. Kun teksten, ikke ikonet: «krydderurt»
        // sidder også på tørret oregano og paprika. Det gælder også «smuldre» («Smuldr oregano over.»: review 18-11); kun
        // «pille» går også efter ikonet
        const bladeTekst = PLUK_TEKST.test(s.text) && !TOPPEN_PILLES.test(s.text);
        const blade = (Array.isArray(st.ikoner) && st.ikoner.some((ik) => BLAD_IKONER.includes(ik))) || bladeTekst;
        if ((st.verbum === 'pille' && blade) || ((st.verbum === 'smuldre' || SI_VERBER.includes(st.verbum)) && bladeTekst)) f(hvor + ': der plukkes blade, så brug verbet "plukke" (billedet til «' + st.verbum + '» er ' + BILLEDE[st.verbum] + '): «' + s.text + '»');
        // «plukke» står kun, hvor teksten plukker blade (review 18-11)
        if (st.verbum === 'plukke' && !bladeTekst) f(hvor + ': verbet "plukke" er blade, der plukkes af en kvist, men teksten plukker ingen blade («Pluk …» eller «Pil … blade …»; jordbærrenes grønne top er "pille"): «' + s.text + '»');
        // En si eller en skylning med målekanden til «haelde» (v12 18-11: ca. 70 trin). Med kogende vand ("varme") er det «si»
        // (gryden over dørslaget; review 18-11). Med dåseåbneren («kniv») er det dåsen, også når der skylles bagefter; uden kniv
        // er det dåsen, når intet skylles (spinaten drænes), ellers sien under hanen. Reglen vogter også valget mellem de tre
        // (review 18-11), og «si-daase» og «skylle» står ikke på et trin uden en si eller en skylning
        const si = SI_ORD.test(s.text) && !GENNEM_SI.test(s.text);
        const skyl = SKYL_ORD.test(s.text);
        const siVerbum = bladeTekst || !SI_VERBER.includes(st.verbum) ? st.verbum : !si && !skyl ? 'haelde' : si && st.voksen_hjaelp === 'varme' ? 'si'
          : si && (st.voksen_hjaelp === 'kniv' || !skyl) ? 'si-daase' : 'skylle';
        if (siVerbum === 'haelde' && st.verbum !== 'haelde') f(hvor + ': verbet "' + st.verbum + '" er ' + BILLEDE[st.verbum] + ', men teksten hælder ikke noget i en si og skyller ikke (saft og mos «gennem en si» hældes med "haelde"): «' + s.text + '»');
        else if (siVerbum === 'si' && st.verbum === 'si-daase') f(hvor + ': "si-daase" er en kold dåse; med kogende vand er verbet "si": «' + s.text + '»');
        else if (siVerbum !== st.verbum) f(hvor + ': ' + SI_GRUND[siVerbum] + ', så brug verbet "' + siVerbum + '" (billedet til «' + st.verbum + '» er ' + BILLEDE[st.verbum] + '): «' + s.text + '»');
        // Ordvagten: nævner teksten kniv, rivejern eller varme, er det den voksnes trin, uanset verbet, og hjælpen passer
        // til ordet. «voksen_hjaelp» er én værdi, så et trin med både kniv og varme skal deles i to
        const kniv = fund(KNIV_ORD, s.text);
        const varme = fund(VARME_ORD, s.text) || VARM_BYDEFORM.exec(s.text);
        const farlig = kniv || varme;
        if (farlig && st.voksen !== true) f(hvor + ': teksten nævner «' + farlig[0] + '» (kniv, rivejern, blender eller varme), så trinnet skal have "voksen": true og «voksen_hjaelp»: «' + s.text + '»');
        else if (kniv && varme) f(hvor + ': teksten nævner både «' + kniv[0] + '» (kniv) og «' + varme[0] + '» (varme), men «voksen_hjaelp» kan kun være én af dem: del trinnet i to: «' + s.text + '»');
        else if (farlig && Object.hasOwn(VOKSEN_HJAELP, st.voksen_hjaelp)) {
          const skal = kniv && !VARM_STAVBLENDER.has(filId + ': ' + s.text) ? 'kniv' : 'varme';
          if (st.voksen_hjaelp !== skal) f(hvor + ': teksten nævner «' + farlig[0] + '» (' + (skal === 'kniv' ? 'kniv, rivejern eller blender' : 'varme') + '), så «voksen_hjaelp» skal være "' + skal + '", fandt ' + JSON.stringify(st.voksen_hjaelp) + ': «' + s.text + '»');
        }
        if (st.voksen === true) taelt.voksentrin++;
        if ('timer_sek' in st) {
          if (!Number.isInteger(st.timer_sek) || st.timer_sek <= 0) f(hvor + ': «timer_sek» skal være et positivt heltal (sekunder), fandt ' + JSON.stringify(st.timer_sek));
          else if (st.timer_sek > MAKS_TIMER_SEK) f(hvor + ': «timer_sek» er over 4 timer (' + st.timer_sek + ')');
          else { timerSek += st.timer_sek; taelt.timere++; }
        }
        if ('note' in st && !erTekst(st.note)) f(hvor + ': «note» skal være en tekst, der ikke er tom');
        // Kødet tjekkes, før barnet smager: tjekket hører til i trinnet, der steger eller koger (review F7 17-11: keema-karryen)
        if (st.verbum === 'smage' && typeof st.note === 'string' && /gennemstegt|lyserød/iu.test(st.note)) f(hvor + ': barnet smager her, så tjekket af kødet hører til i trinnet før, der steger eller koger: «' + st.note + '»');
        redaktion(hvor + ' (noten)', st.note);
        for (const x of Array.isArray(st.goer) ? st.goer : []) redaktion(hvor + ' («goer»)', x);
        redaktion(hvor + ' («sker»)', st.sker);
        if ('ikoner' in st) {
          if (!Array.isArray(st.ikoner) || !st.ikoner.length) f(hvor + ': «ikoner» skal være en liste med mindst ét ikon');
          else for (const ik of st.ikoner) {
            if (!Object.hasOwn(INGREDIENSER, ik)) f(hvor + ': ukendt ikon ' + JSON.stringify(ik));
            else if (!retIkoner.has(ik)) f(hvor + ': ikonet «' + ik + '» er ikke blandt rettens ingredienser');
          }
        }
        // Råt kød og æg. Dej eller fars med noget råt i er først indarbejdet efter æltningen: et trin, der ælter, former eller
        // ruller dejen ud efter et trin, der rører, hælder eller pisker det rå i, rører det rå igen, også selvom hænderne er
        // vasket imellem
        const egneRaa = (Array.isArray(st.ikoner) ? st.ikoner : []).filter((ik) => RAA_IKONER.includes(ik));
        let raa = egneRaa;
        let hvorfra = '';
        if (HAENDER_I_DEJ.includes(st.verbum) && raaDej) {
          raa = [...new Set([...egneRaa, ...raaDej.ikoner])];
          hvorfra = ' (dejen med ' + liste(raaDej.ikoner) + ' fra trin ' + raaDej.trin + ' er stadig rå)';
        }
        // Æg til pensling ligger råt på overfladen, til der bages: et trin, der pynter eller former det penslede, rører det
        // rå æg igen (code review 20-10: stilken blev stukket i calzonen efter håndvasken)
        if (HAENDER_PAA_OVERFLADEN.includes(st.verbum) && raaPensling) {
          raa = [...new Set([...raa, ...raaPensling.ikoner])];
          hvorfra += ' (' + liste(raaPensling.ikoner) + ' fra penslingen i trin ' + raaPensling.trin + ' er stadig råt)';
        }
        // At pensle noget med råt kød i rører det rå kød igen: penslen og hånden, der holder bidden (review K1 15-11:
        // nuggets-bidderne blev penslet efter håndvasken). «koge» tæller her, modsat dejen: det er kødet, der koges
        // (juleskinken, før den glaseres)
        if (st.verbum === 'pensle' && raaKoed && !egneRaa.includes('koed')) {
          raa = [...new Set([...raa, ...raaKoed.ikoner])];
          hvorfra += ' (' + liste(raaKoed.ikoner) + ' fra trin ' + raaKoed.trin + ' er stadig råt)';
        }
        // Efter æltningen er det rå indarbejdet, og efter stegningen eller bagningen er dejen ikke rå. «koge» med vilje ikke:
        // det er ofte noget andet, der varmes (smør eller mælk i en lille gryde), mens dejen er rå
        if (['aelte', 'bage', 'stege'].includes(st.verbum)) raaDej = null;
        // «Lad bollerne bage» er også ovnen: en pause med varme (verbet «vente», voksen og varme) bager ægget
        if (['bage', 'stege'].includes(st.verbum) || (st.verbum === 'vente' && st.voksen_hjaelp === 'varme')) raaPensling = null;
        if (st.verbum === 'pensle' && egneRaa.length) raaPensling = { trin: i + 1, ikoner: egneRaa };
        if (['bage', 'stege', 'koge'].includes(st.verbum) || (st.verbum === 'vente' && st.voksen_hjaelp === 'varme')) raaKoed = null;
        if (egneRaa.includes('koed')) raaKoed = { trin: i + 1, ikoner: ['koed'] };
        if (BLANDER.includes(st.verbum) && egneRaa.length) raaDej = { trin: i + 1, ikoner: [...new Set([...(raaDej?.ikoner ?? []), ...egneRaa])] };
        const vask = trin.findIndex((x, k) => k > i && x && x.tumbi && x.tumbi.verbum === 'vaske-haender');
        // En timer på trinnet med det rå er også en pause: barnet venter ved timeren med råt på hænderne og trykker på
        // iPad'en (code review 21-10 fund 5: kødet blev brunet 5-8 min med timer før håndvasken). Timeren hører til trinnet
        // efter vasken
        if (raa.length && st.timer_sek !== undefined && !TIMER_MAALER_HAENDERNE.includes(st.verbum)) {
          f(hvor + ': en timer med råt kød eller æg på hænderne (' + liste(raa) + ')' + hvorfra + '. Læg det rå i uden timer, vask hænderne, og start timeren på trinnet efter');
        }
        if (raa.length && vask < 0) {
          f(hvor + ': rører råt kød eller æg (' + liste(raa) + ')' + hvorfra + ', men der kommer ikke et «vaske-haender»-trin bagefter');
        } else if (raa.length) {
          // Indtil hænderne er vasket, må barnet kun røre det rå (ellers kommer kødet over på mælkekartonen og saltet),
          // og der må ikke være en pause: så går barnet fra køkkenet med råt på hænderne. Æltningen med timer er kun
          // undtaget, når det rå er rørt i dejen (ægget i pizzadejen), ikke når det er kødet i gryden
          const iDejen = BLANDER.includes(st.verbum) || HAENDER_I_DEJ.includes(st.verbum);
          for (let k = i + 1; k < vask; k++) {
            if (trin[k] && trin[k].tumbi && trin[k].tumbi.verbum === 'vente' && !forurenet.has(k)) {
              forurenet.add(k);
              f('trin ' + (k + 1) + ': en pause med råt kød eller æg på hænderne fra trin ' + (i + 1) + hvorfra + '. Vask hænderne før pausen');
              continue;
            }
            if (trin[k] && trin[k].tumbi && trin[k].tumbi.timer_sek !== undefined && !(iDejen && TIMER_MAALER_HAENDERNE.includes(trin[k].tumbi.verbum)) && !forurenet.has(k)) {
              forurenet.add(k);
              f('trin ' + (k + 1) + ': en timer med råt kød eller æg på hænderne fra trin ' + (i + 1) + hvorfra + '. Vask hænderne før timeren');
              continue;
            }
            const ik = trin[k] && trin[k].tumbi && Array.isArray(trin[k].tumbi.ikoner) ? trin[k].tumbi.ikoner : [];
            const andre = ik.filter((x) => !RAA_IKONER.includes(x));
            if (andre.length && !forurenet.has(k)) {
              forurenet.add(k);
              f('trin ' + (k + 1) + ': rører ' + liste(andre) + ' med hænder, der har rørt råt kød eller æg i trin ' + (i + 1) + hvorfra + '. Flyt trinnet, så det rå kommer sidst før «vaske-haender»');
            }
          }
        }
      });
      // Æg til pensling er råt, til retten bages eller steges: uden det spises ægget råt (code review 2, 20-10)
      if (raaPensling) f('trin ' + raaPensling.trin + ': penslet med råt æg (' + liste(raaPensling.ikoner) + '), men der bages eller steges ikke bagefter');
      // Råt kød og æg skal stå på det trin, hvor de røres: ellers kan validatoren ikke se, hvornår hænderne skal vaskes
      const raaITrin = new Set(trin.flatMap((s) => (s && s.tumbi && Array.isArray(s.tumbi.ikoner) ? s.tumbi.ikoner : [])));
      for (const ik of RAA_IKONER) {
        if (retIkoner.has(ik) && !raaITrin.has(ik)) f('«' + ik + '» står i ingredienserne, men intet trin har ikonet, så det kan ikke ses, hvornår hænderne skal vaskes');
      }
      // Når tiden i ovnen er gået, er pladen eller formen varm: efter et bage-trin (med eller uden timer) tager den voksne
      // det ud («tage-ud» med pladen eller «tage-ud-form» med en dyb form, begge altid voksen og varme). Bages der videre
      // (flutes uden staniol), kommer udtagningen efter det sidste bage-trin
      const verbum = (s) => s && s.tumbi && s.tumbi.verbum;
      trin.forEach((s, i) => {
        if (verbum(s) !== 'bage' || verbum(trin[i + 1]) === 'bage') return;
        if (!TAGE_UD.includes(verbum(trin[i + 1]))) {
          f('trin ' + (i + 1) + ': når tiden i ovnen er gået, tager en voksen det ud: trinnet efter skal have verbet "tage-ud" (fx «Tag pladen ud af ovnen.») eller "tage-ud-form" (fx «Tag formen ud af ovnen.»)');
        }
      });
      if (trin[0] && trin[0].tumbi && trin[0].tumbi.verbum !== 'vaske-haender') f('trin 1 skal være «Vask hænderne.» (verbum "vaske-haender")');
      const total = isoTilMinutter(r.totalTime);
      if (total != null && timerSek / 60 > total) f('«totalTime» (' + total + ' min) er kortere end timerne tilsammen (' + Math.ceil(timerSek / 60) + ' min)');
      if (ugeplan) {
        if (total != null && total > UGEPLAN_MAKS_MIN) f('«totalTime» er ' + total + ' min, men en ret i ugeplanen tager højst ' + UGEPLAN_MAKS_MIN + ' min');
        const kniv = trin.filter((s) => s && s.tumbi && KNIV_VERBER.includes(s.tumbi.verbum)).length;
        if (kniv > UGEPLAN_MAKS_KNIV) f('en ret i ugeplanen har højst ' + UGEPLAN_MAKS_KNIV + ' trin med kniv, rivejern eller blender (skånsomt for hænderne), fandt ' + kniv + ': brug frosne hakkede grøntsager, dåser eller revet ost');
      }
    }
    if (!groen && harMereGroent(r)) tjekMereGroent(r, { rel, filId, venterPaaBillede });
  }

  // «Mere grønt i maden»: rettelsens form (patchFejl), at den gør det, den lover (groentIndholdFejl), og retten med mere
  // grønt efter alle reglerne for en ret (fejlene står med «(mere grønt)» efter filnavnet)
  function tjekMereGroent(r, { rel, filId, venterPaaBillede }) {
    const f = (besked) => fejlI(rel, '«tumbi.mere_groent»: ' + besked);
    const form = patchFejl(r);
    if (form.length) { form.forEach(f); return; }
    let g;
    try {
      g = medMereGroent(r);
    } catch (e) {
      f(e.message);
      return;
    }
    groentIndholdFejl(r, g).forEach(f);
    tjekRet(g, { rel: rel + ' (mere grønt)', filId, venterPaaBillede, groen: true });
  }

  for (const [mappe, fil] of [...filer.map((n) => ['opskrifter', n]), ...venter.map((n) => [VENTER, n])]) {
    const venterPaaBillede = mappe === VENTER;
    const rel = mappe + '/' + fil;
    const r = laesJson(rel);
    if (!r) continue;
    if (venterPaaBillede) tal.venter++;
    else tal.retter++;
    tjekRet(r, { rel, filId: fil.slice(0, -5), venterPaaBillede });
  }

  // Lydlisten: hver fil skal findes og høre til en rigtig ret og et rigtigt trin (eller en ingrediens).
  // At hver fil også er en replik, appen siger, og er lavet af den rigtige tekst, tjekker test-lyd.js
  if (findes('lyd/liste.json')) {
    const lyd = laesJson('lyd/liste.json');
    if (lyd) {
      if (lyd.version !== 1) fejlI('lyd/liste.json', '«version» skal være 1');
      if (!Array.isArray(lyd.filer)) fejlI('lyd/liste.json', '«filer» skal være en liste');
      else for (const fil of lyd.filer) {
        if (LYD_SKER_RE.test(String(fil))) {
          if (!findes('lyd/' + fil)) fejlI('lyd/liste.json', '«' + fil + '» står på listen, men filen lyd/' + fil + ' findes ikke');
          continue;
        }
        const m = LYD_RE.exec(String(fil));
        if (!m) { fejlI('lyd/liste.json', 'ugyldigt filnavn ' + JSON.stringify(fil) + ' (forventer fx "<ret>/<trin>.mp3", "<ret>/navn.mp3" eller "faelles/faerdig.mp3")'); continue; }
        const nr = Number((/\d+$/.exec(m[2]) || [])[0]);
        if (m[1] === 'faelles') {
          const timer = /^timer-optaget-\d+$/.test(m[2]);
          if (!LYD_FAELLES.has(m[2]) && !timer) fejlI('lyd/liste.json', '«' + fil + '»: ukendt fælles replik');
          else if (timer && (!Number.isInteger(nr) || nr < 1 || nr > flestTrin)) fejlI('lyd/liste.json', '«' + fil + '»: ingen ret har ' + nr + ' trin');
        } else if (!trinAntal.has(m[1])) fejlI('lyd/liste.json', '«' + fil + '»: retten «' + m[1] + '» findes ikke');
        else if (/^ingrediens-/.test(m[2])) {
          if (!Number.isInteger(nr) || nr < 1 || nr > (ingrAntal.get(m[1]) || 0)) fejlI('lyd/liste.json', '«' + fil + '»: retten har kun ' + ingrAntal.get(m[1]) + ' ingredienser');
        } else if (/^\d+$/.test(m[2])) {
          if (!Number.isInteger(nr) || nr < 1 || nr > trinAntal.get(m[1])) fejlI('lyd/liste.json', '«' + fil + '»: retten har kun ' + trinAntal.get(m[1]) + ' trin');
        } else if (/^timer-optaget-/.test(m[2])) {
          // Timeren kan også være i retten med mere grønt, som kan have flere trin
          const n = Math.max(trinAntal.get(m[1]), groenTrin.get(m[1]) || 0);
          if (!Number.isInteger(nr) || nr < 1 || nr > n) fejlI('lyd/liste.json', '«' + fil + '»: retten har kun ' + n + ' trin');
        } else if (/^groen-/.test(m[2])) {
          const ingrediens = /^groen-ingrediens-/.test(m[2]);
          const n = (ingrediens ? groenIngr : groenTrin).get(m[1]);
          const gyldig = ingrediens ? /^groen-ingrediens-\d+$/.test(m[2]) : /^groen-\d+$/.test(m[2]);
          if (n === undefined) fejlI('lyd/liste.json', '«' + fil + '»: retten har ingen udgave med mere grønt');
          else if (!gyldig || nr < 1 || nr > n) fejlI('lyd/liste.json', '«' + fil + '»: retten med mere grønt har kun ' + n + (ingrediens ? ' ingredienser' : ' trin'));
        } else if (m[2] === 'uge') {
          if (!iUgeplan.has(m[1])) fejlI('lyd/liste.json', '«' + fil + '»: retten er ikke med i ugeplanen');
        } else if (m[2] !== 'navn' && m[2] !== 'valgt') fejlI('lyd/liste.json', '«' + fil + '»: ukendt replik for en ret');
        if (!findes('lyd/' + fil)) fejlI('lyd/liste.json', '«' + fil + '» står på listen, men filen lyd/' + fil + ' findes ikke');
      }
    }
  }

  return { fejl, tal };
}

// Kørt direkte (ikke importeret af test-validator.js)
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const rod = path.resolve(process.argv[2] || ROD);
  const { fejl, tal } = valider(rod);
  if (fejl.length) {
    console.error('FEJL i opskrifterne (' + fejl.length + '):');
    for (const x of fejl) console.error('  - ' + x);
    process.exit(1);
  }
  console.log('OK: ' + tal.retter + ' retter (og ' + tal.venter + ', der venter på billedet), ' + tal.trin + ' trin, ' + tal.voksentrin + ' voksen-trin, ' + tal.timere + ' timere — grafik og index.json passer.');
}
