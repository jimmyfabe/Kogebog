// tekst.js — rene tekstfunktioner (ingen DOM), testes i node.
import { sprog } from './sprog.js';

// ISO 8601-varighed (PT1H45M) → minutter. Ugyldig → null.
export function isoTilMinutter(iso) {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(String(iso || ''));
  if (!m || iso === 'P' || iso === 'PT') return null;
  const [, d, t, min, s] = m.map((x) => (x === undefined ? 0 : Number(x)));
  return d * 1440 + t * 60 + min + Math.round(s / 60);
}

// 105 → «1 t 45 min», 30 → «30 min». Hårde mellemrum (U+00A0), så tiden aldrig brydes over to linjer. Engelsk: «1 h 45 min»
const H = '\u00a0';
export function minutterTekst(min) {
  if (min == null) return '';
  const t = Math.floor(min / 60);
  const r = min % 60;
  const time = sprog() === 'en' ? 'h' : 't';
  if (!t) return r + H + 'min';
  return r ? t + H + time + H + r + H + 'min' : t + H + time;
}

// Teksten uden bløde bindestreger (U+00AD). De står i retternes og varernes navne (Grøntsags|blanding), så et langt ord
// kan deles på en smal skærm. Stemmen, skærmlæseren og en delt tekst skal ikke have dem (UI-review 29-10)
export const utenBloede = (t) => String(t).replace(/\u00ad/g, '');

// Bløde bindestreger i lange ord, kun til skærmen (review V1 17-11). Ingredienslisten delte navnene midt i ordet uden tegn:
// «grøntsagsb|ouillonter|ning», «kokosmæl|k» (WebKit, 158 af 1993 navne på 360 px, 108 på 390, 23 på 1180 og 58 på 1280).
// hyphens: auto deler kun, hvor browseren har en dansk ordbog, så delingen står her. Et ord på over ORD_MAKS bogstaver
// deles efter ORDLED: de første led i sammensatte ord («kyllinge·bryst») og nogle ord, der ikke er sammensatte, delt efter
// stavelsen («champig·non»). Det længste led, ordet begynder med, vinder, og resten deles på samme måde. Et led får kun en
// deling efter sig, når der er mindst ORD_REST bogstaver tilbage («appel·siner», ikke «appelsin·er»). ORD_MAKS er det
// længste stykke, der altid stod på én linje på 360 px (8: «kokosmæl», «champign»). Et ord, der allerede har en blød
// bindestreg (retternes navne), står urørt. Stemmen, skærmlæseren (attr i js/dom.js) og søgningen (js/soeg.js) får
// teksten uden dem: brug kun medBloede, hvor teksten vises. test-tid.js fejler på en ingrediens med et stykke på over
// ORD_MAKS bogstaver: skriv så ordets led her. Et kort led (fx «fin») deler også ord, det ikke er led i («Fin·skbrød»),
// så skriv hellere hele leddet («fin·valse»). «bouillon» og «chokolade» deles ikke («grøntsagsbouil-/lonterning»,
// «choko-/lade» på 360 px, review V9 og V16 17-11), selvom «chokolade» har 9 bogstaver (smalle bogstaver). Står et tegn
// lige efter ordet, deles det dog efter DELT_FOER_TEGN: «chokolade,» var bredere end ingredienskolonnen på 360 px og blev
// brudt foran kommaet uden bindestreg (e2e titler 17-11: blondie, flødeis uden ismaskine og banansplit)
export const ORD_MAKS = 8;
export const ORD_REST = 3;
const BLOED = '\u00ad';
const ORDLED = [
  // Første led i sammensatte ord (med bindebogstavet)
  'alle·hånde', 'ananas', 'ande', 'appel·sin', 'asparges', 'avo·cado', 'bage', 'banan', 'blad', 'blomst', 'bouillon', 'burger',
  'butter', 'cayenne', 'cherry', 'chili', 'chokolade', 'chokolade·is', 'cider', 'citron', 'cocktail', 'dansk', 'fajita',
  'fin·valse', 'fint', 'fiske', 'flage', 'flor', 'flæske', 'fløde', 'frisk', 'fuld·korns', 'færdig', 'grahams', 'groft',
  'græskar', 'grønt', 'grønt·sags', 'gule', 'gule·rods', 'ham·burger', 'hassel', 'havre', 'hel·bladet', 'hindbær',
  'hjorte·taks', 'hoisin', 'hvidløgs', 'hylde', 'iceberg', 'inder', 'is', 'jasmin', 'jule', 'kanel', 'kartof·fel', 'kidney',
  'kikærte', 'kirsebær', 'kokos', 'konditor', 'kyllinge', 'kød', 'lager', 'lakse', 'lasagne', 'laurbær', 'lever', 'løg',
  'mad', 'mad·lavnings', 'majs·stivelse', 'ris·nudler', 'mellem', 'mozza·rella', 'muffin', 'muskat', 'nudel', 'nytårs', 'oliven', 'party', 'pasta', 'peber', 'perle',
  'persille', 'pesto', 'piske', 'pizza', 'pynte', 'risen·grød', 'rod', 'rød', 'rør', 'salat', 'senneps', 'skinke', 'solbær',
  'solsikke', 'spege', 'spids', 'stege', 'sukker', 'suppe', 'svine', 'taco', 'toast', 'tomat', 'torske', 'val·nød',
  'val·nødder', 'vand', 'vanil·je', 'vanil·je·is', 'varm', 'wok', 'æble', 'ægge',
  // Ord, der ikke er sammensatte, delt efter stavelsen
  'abri·koser', 'balsa·mico', 'basi·likum', 'champig·non', 'clemen·tin', 'crou·toner', 'dres·sing', 'karde·momme', 'kartof·ler',
  'koncen·trat', 'konden·ser', 'kote·letter', 'mareng·sen', 'marme·lade', 'marsh·mallow', 'mayon·naise', 'pasteu·riser',
  'por·tioner', 'ser·vering', 'shak·shuka', 'skum·fiduser', 'spaghet·ti', 'tarte·let', 'ternin·ger', 'tortel·lini', 'tortil·las',
].map((l) => ({ hel: l.replace(/·/g, ''), delt: l.split('·') })).sort((a, b) => b.hel.length - a.hel.length);
// Hele ord over ORD_MAKS, der deles, når et tegn hænger fast lige efter dem (komma, punktum, parentes): ordet → delingen
const DELT_FOER_TEGN = new Map(['choko·lade'].map((l) => [l.replace('·', ''), l.indexOf('·')]));
const FAST_TEGN = /[,.;:!?)]/u;

function delOrd(ord) {
  if (ord.length <= ORD_MAKS) return ord;
  const lille = ord.toLowerCase();
  const led = ORDLED.find((l) => lille.startsWith(l.hel));
  if (!led) return ord;
  // Ordets egne bogstaver (et stort forbogstav bevares), delt som leddet
  let i = 0;
  const dele = led.delt.map((d) => ord.slice(i, (i += d.length)));
  const rest = ord.slice(i);
  if (rest.length < ORD_REST) return dele.join(BLOED) + rest;
  return dele.join(BLOED) + BLOED + delOrd(rest);
}

export function medBloede(tekst) {
  return String(tekst).replace(/\p{L}+/gu, (ord, i, hele) => {
    // Et ord med en blød bindestreg lige før eller efter sig er delt af forfatteren
    if (hele[i - 1] === BLOED || hele[i + ord.length] === BLOED) return ord;
    const n = DELT_FOER_TEGN.get(ord.toLowerCase());
    if (n && FAST_TEGN.test(hele[i + ord.length] ?? '')) return ord.slice(0, n) + BLOED + ord.slice(n);
    return delOrd(ord);
  });
}

// Rettens navn på et kort (review V3 17-11): på 360 px stod et kort ord alene på en linje («Kikærteburger / i /
// fuldkornsbolle», «Cowboybønner / med pølser og / majs»). Bløde bindestreger som ingredienserne, men navnet slutter
// aldrig med et stykke på højst 4 bogstaver efter en deling («Fiskepinde / med kartoffel- / både»), og et sidste ord på
// højst 4 bogstaver hænger sammen med ordet før (hårdt mellemrum: «og majs»). Kun til skærmen, som medBloede.
// Delingen bliver dog stående, når stykket, de to ville blive til, får over SAMLET_MAKS bogstaver: så er det forfatterens
// egen deling af et langt ord (review K12 17-11: «kransekagetårn», 14 bogstaver, kunne ikke deles). Målt 17-11 på alle 255
// navne: de stykker, koden selv samler, har højst 11 bogstaver («sennepssovs»)
export const SAMLET_MAKS = ORD_MAKS + 4;
const KORT_SIDST = new RegExp('(\\p{L}*)' + BLOED + '(\\p{L}{1,4})$', 'u');
export const kortNavn = (navn) => medBloede(navn)
  .replace(KORT_SIDST, (hel, foer, sidst) => (foer.length + sidst.length <= SAMLET_MAKS ? foer + sidst : hel))
  .replace(/ (\p{L}{1,4})$/u, H + '$1');

// ---------- Teksten til stemmen ----------
// Røst-stemmen (lyd/) læser teksten, som den står, og oversætter ikke cifre og tegn: «130 gram» blev til «tretnulsnul»,
// og «7 + 5 = 12» til «syv procent fem simpel tolv» (målt med talegenkenderen 19-10-2026: fejlrate 0,57 med cifre,
// 0,12 med ordene skrevet ud). Derfor skrives alle tal, enheder, brøker, tegn og forkortelser ud her.
// Skærmen viser stadig teksten med cifre; kun stemmen får ordene.
// Grænserne er Unicode (\p{L}), ikke \b: \b kender kun a-z, så «l» i «1 løg» og «g» i «2 gås» lignede en enhed.

const EN = ['nul', 'en', 'to', 'tre', 'fire', 'fem', 'seks', 'syv', 'otte', 'ni', 'ti', 'elleve', 'tolv', 'tretten', 'fjorten',
  'femten', 'seksten', 'sytten', 'atten', 'nitten'];
const TIERE = ['', '', 'tyve', 'tredive', 'fyrre', 'halvtreds', 'tres', 'halvfjerds', 'firs', 'halvfems'];

// 0-9999 som dansk talord: 21 «enogtyve», 130 «hundrede og tredive», 250 «to hundrede og halvtreds», 1000 «tusind».
// koen 't' (intetkøn) giver «et» for 1 («et æg»), ellers «en» («en deciliter»). Større tal læses ciffer for ciffer
export function talOrd(n, koen = 'n') {
  if (!Number.isInteger(n) || n < 0) throw new RangeError('talOrd: ' + n);
  if (n > 9999) return [...String(n)].map((c) => EN[Number(c)]).join(' ');
  if (n === 1) return koen === 't' ? 'et' : 'en';
  if (n < 20) return EN[n];
  if (n < 100) return (n % 10 ? EN[n % 10] + 'og' : '') + TIERE[Math.floor(n / 10)];
  if (n < 1000) {
    const h = Math.floor(n / 100);
    const s = h === 1 ? 'hundrede' : EN[h] + ' hundrede';
    return n % 100 ? s + ' og ' + talOrd(n % 100, koen) : s;
  }
  const r = n % 1000;
  const s = n < 2000 ? 'tusind' : EN[Math.floor(n / 1000)] + ' tusind';
  if (!r) return s;
  return s + (r < 100 ? ' og ' : r < 200 ? ' et ' : ' ') + talOrd(r, koen); // 1150 «tusind et hundrede og halvtreds»
}

// Enhederne efter et tal: [ental, flertal, køn]. «1 tsk» er «en teskefuld», «2 tsk» «to teskefulde», «1 g» «et gram»
const ENHED = {
  dl: ['deciliter', 'deciliter', 'n'],
  l: ['liter', 'liter', 'n'],
  g: ['gram', 'gram', 't'],
  kg: ['kilo', 'kilo', 't'],
  tsk: ['teskefuld', 'teskefulde', 'n'],
  spsk: ['spiseskefuld', 'spiseskefulde', 'n'],
  stk: ['stykke', 'stykker', 't'],
  '%': ['procent', 'procent', 'n'],
  '°': ['grad', 'grader', 'n'],
};

// Navneordets køn, når der ikke står en enhed: «1 stort løg» er «et stort løg», «½ løg» «et halvt løg».
// Kun ord, der står (eller kan stå) efter et tal i opskrifterne. null = et tillægsord uden køn («lille»): se på næste ord.
// Står et ord, der ikke er her, efter 1, ½ eller x,5, fejler test-tid.js og nævner ordet (så skrives det på listen)
export const KOEN = Object.freeze({
  'løg': 't', 'æg': 't', 'fed': 't', 'minut': 't', 'sekund': 't', 'stykke': 't', 'trin': 't', 'glas': 't', 'æble': 't', 'bæger': 't',
  'stort': 't', 'helt': 't', 'mildt': 't', 'rødt': 't', 'grønt': 't',
  'knivspids': 'n', 'dåse': 'n', 'gulerod': 'n', 'flute': 'n', 'bouillonterning': 'n', 'grøntsagsbouillonterning': 'n',
  'kugle': 'n', 'bolle': 'n', 'snegl': 'n', 'skive': 'n', 'time': 'n', 'citron': 'n', 'tomat': 'n', 'kartoffel': 'n',
  'pakke': 'n', 'pose': 'n', 'portion': 'n', 'kage': 'n', 'chorizo': 'n', 'rulle': 'n', 'mozzarella': 'n', 'peberfrugt': 'n',
  'stor': 'n', 'hel': 'n', 'mild': 'n', 'rød': 'n', 'grøn': 'n',
  'agurk': 'n', 'icebergsalat': 'n',
  // Kan stå efter et tal, når mængden er regnet om til husstanden (NAVNEORD nedenfor): «1 laksefilet», «1 pølse»
  'tortilla': 'n', 'fuldkornstortilla': 'n', 'porre': 'n', 'fuldkornsburgerbolle': 'n', 'laksefilet': 'n', 'pølse': 'n',
  'mozzarellakugle': 'n', 'oliven': 'n', 'pære': 'n',
  // Julens retter (01-11-2026): «½ appelsin», «1 kanelstang», «1 laurbærblad»
  'appelsin': 'n', 'kanelstang': 'n', 'laurbærblad': 't', 'nellike': 'n', 'sveske': 'n',
  // Isdesserterne (02-11-2026): «1 banan», «1 småkage»
  'banan': 'n', 'småkage': 'n',
  // Julemiddag og julefrokost (02-11-2026): «1 stilk bladselleri», «1 tartelet»
  'stilk': 'n', 'tartelet': 'n',
  // Nytår (02-11-2026): «1 clementin» (raket-frugtspyd ved færre portioner)
  'clementin': 'n',
  // Drikke, cupcakes og kager (05-11-2026): «1 mango», «½ avocado», «1 håndfuld spinat», «1 kvist mynte», «1 tepose»
  'ananas': 'n', 'avocado': 'n', 'blomme': 'n', 'båd': 'n', 'chokoladekiks': 'n', 'chokoladeknap': 'n', 'cupcake': 'n',
  'dråbe': 'n', 'fersken': 'n', 'håndfuld': 'n', 'ispind': 'n', 'isterning': 'n', 'isvaffel': 'n', 'kiks': 'n', 'kiwi': 'n',
  'kvist': 'n', 'lime': 'n', 'mango': 'n', 'muffinform': 'n', 'rødbede': 'n', 'skumfidus': 'n', 'tepose': 'n', 'vandmelon': 'n',
  'blåbær': 't', 'hindbær': 't', 'jordbær': 't', 'mynteblad': 't', 'tebrev': 't',
  'moden': 'n', 'modent': 't', 'frisk': 'n', 'friskt': 't', 'blød': 'n', 'blødt': 't', 'kold': 'n', 'koldt': 't',
  'hvid': 'n', 'hvidt': 't', 'gul': 'n', 'gult': 't', 'lyserød': 'n', 'lyserødt': 't',
  // Madpakker (09-11-2026): «½ bundt dild», «1 squash», «4 grove boller», «4 salatblade», «8 cherrytomater».
  // Pas på: «groft» som biord («1 groft revet gulerod») giver «et»; skriv «1 gulerod, groft revet» (test-skaler kræver
  // tillægsordene i KOEN)
  'bundt': 't', 'squash': 'n', 'salatblad': 't', 'cherrytomat': 'n', 'grov': 'n', 'groft': 't',
  // Kyllingenuggets og kebab (v10, 14-11-2026): «5 ark rispapir», «6 pitabrød»
  'ark': 't', 'pitabrød': 't',
  // Enhederne i flertal, som skaler.js giver med et halvt («2,5 dåser» er «to og en halv»)
  'dåser': 'n', 'poser': 'n', 'pakker': 'n', 'blad': 't', // «1 blad icebergsalat» ved 1 portion
  'lille': null, 'sort': null, 'orange': null,
});

// Navneord, der står efter et antal uden enhed, i ental og flertal: «1 gulerod», «2 gulerødder». js/skaler.js bøjer dem
// med boejNavn, når en mængde regnes om til husstanden. Står samme ord to gange (æg, løg, oliven), bøjes det udtrykkeligt
// ikke. Kønnet står kun i KOEN. Står et ord efter et antal uden enhed i en opskrift, men ikke her, fejler test-skaler.js
// og nævner ordet: skriv det her med begge former og dets køn i KOEN
export const NAVNEORD = Object.freeze({
  'agurk': 'agurker', 'appelsin': 'appelsiner', 'banan': 'bananer', 'bouillonterning': 'bouillonterninger', 'citron': 'citroner',
  'clementin': 'clementiner', 'flute': 'flutes',
  'fuldkornsburgerbolle': 'fuldkornsburgerboller', 'fuldkornstortilla': 'fuldkornstortillas',
  'grøntsagsbouillonterning': 'grøntsagsbouillonterninger', 'gulerod': 'gulerødder', 'icebergsalat': 'icebergsalater',
  'kanelstang': 'kanelstænger', 'kartoffel': 'kartofler', 'laksefilet': 'laksefileter', 'laurbærblad': 'laurbærblade',
  'mozzarellakugle': 'mozzarellakugler', 'nellike': 'nelliker', 'peberfrugt': 'peberfrugter',
  'porre': 'porrer', 'pølse': 'pølser', 'pære': 'pærer', 'småkage': 'småkager', 'stilk': 'stilke', 'sveske': 'svesker',
  'tartelet': 'tarteletter', 'tomat': 'tomater', 'tortilla': 'tortillas',
  'æble': 'æbler',
  // Drikke, cupcakes og kager (05-11-2026)
  'avocado': 'avocadoer', 'blomme': 'blommer', 'båd': 'både', 'bæger': 'bægre', 'chokoladeknap': 'chokoladeknapper', 'cupcake': 'cupcakes',
  'dråbe': 'dråber', 'fersken': 'ferskner', 'håndfuld': 'håndfulde', 'ispind': 'ispinde', 'isterning': 'isterninger', 'isvaffel': 'isvafler',
  'kiwi': 'kiwier', 'kugle': 'kugler', 'kvist': 'kviste', 'mango': 'mangoer', 'muffinform': 'muffinforme', 'mynteblad': 'mynteblade',
  'rødbede': 'rødbeder', 'skumfidus': 'skumfiduser', 'stykke': 'stykker', 'tebrev': 'tebreve', 'tepose': 'teposer', 'vandmelon': 'vandmeloner',
  // Madpakker (09-11-2026)
  'bolle': 'boller', 'bundt': 'bundter', 'cherrytomat': 'cherrytomater', 'salatblad': 'salatblade',
  // Uændret i flertal (kyllingenuggets og kebab, 14-11-2026: «ark» og «pitabrød»)
  'ark': 'ark', 'pitabrød': 'pitabrød',
  'løg': 'løg', 'oliven': 'oliven', 'æg': 'æg', 'squash': 'squash',
  'ananas': 'ananas', 'blåbær': 'blåbær', 'chokoladekiks': 'chokoladekiks', 'hindbær': 'hindbær', 'jordbær': 'jordbær', 'kiks': 'kiks', 'lime': 'lime',
});

// Tillægsord foran navneordet: [en-ord, et-ord, flertal] («en stor kartoffel», «et stort løg», «store kartofler»)
export const TILLAEGSORD = Object.freeze([
  ['stor', 'stort', 'store'], ['lille', 'lille', 'små'], ['rød', 'rødt', 'røde'], ['grøn', 'grønt', 'grønne'],
  ['sort', 'sort', 'sorte'], ['orange', 'orange', 'orange'],
  ['moden', 'modent', 'modne'], ['frisk', 'friskt', 'friske'], ['blød', 'blødt', 'bløde'], ['kold', 'koldt', 'kolde'],
  ['hel', 'helt', 'hele'], ['hvid', 'hvidt', 'hvide'], ['gul', 'gult', 'gule'], ['lyserød', 'lyserødt', 'lyserøde'],
  ['grov', 'groft', 'grove'],
].map((t) => Object.freeze(t)));

// Hver form (ental og flertal) → [ental, flertal], og hver form af et tillægsord → dets tre former
const NAVNEORD_FORM = new Map(Object.entries(NAVNEORD).flatMap(([e, f]) => [[e, [e, f]], [f, [e, f]]]));
const TILLAEG_FORM = new Map(TILLAEGSORD.flatMap((t) => t.map((form) => [form, t])));

// Navnet efter et antal uden enhed bøjet i ental eller flertal: «gulerødder» → «gulerod», «store kartofler (ca. 1 kg)» →
// «stor kartoffel (ca. 1 kg)». Et tillægsord foran følger med og bøjes efter navneordets køn i KOEN («et stort løg»), og
// et navneord efter «eller» bøjes også («æble eller pære»). Resten (komma, parentes, «til pensling») står som før.
// null, når navneordet ikke står i NAVNEORD
export function boejNavn(navn, flertal) {
  if (typeof navn !== 'string') throw new TypeError('boejNavn: navnet skal være en tekst, ikke ' + navn);
  if (typeof flertal !== 'boolean') throw new TypeError('boejNavn: flertal skal være true eller false, ikke ' + flertal);
  const m = /^(\p{L}+)(?: (\p{L}+))?/u.exec(navn);
  if (!m) return null;
  const tillaeg = m[2] !== undefined && TILLAEG_FORM.has(m[1]) ? TILLAEG_FORM.get(m[1]) : null;
  const ord = NAVNEORD_FORM.get(tillaeg ? m[2] : m[1]);
  if (!ord) return null;
  const foran = tillaeg ? tillaeg[flertal ? 2 : KOEN[ord[0]] === 't' ? 1 : 0] + ' ' : '';
  return foran + ord[flertal ? 1 : 0] + ellerBoejet(navn.slice(tillaeg ? m[0].length : m[1].length), flertal);
}

// «… eller pærer»: et navneord efter «eller» bøjes med. Et ukendt ord efter «eller» står som før
function ellerBoejet(rest, flertal) {
  if (!rest.startsWith(' eller ')) return rest;
  const b = boejNavn(rest.slice(' eller '.length), flertal);
  return b === null ? rest : ' eller ' + b;
}

const BROEK = { '½': 0.5, '¼': 0.25, '¾': 0.75 };
const TAL = '\\d+(?:,\\d+)?[½¼¾]?|[½¼¾]';
const MAENGDE = new RegExp('(?<![\\p{L}\\p{N}])(' + TAL + ')(?:\\s*-\\s*(' + TAL + '))?(?:\\s*(kg|dl|spsk|tsk|stk\\.?|g|l|%|°C|°)(?![\\p{L}\\p{N}]))?', 'gu');

// «1,5» → { hel: 1, rest: 0.5 }, «4½» → { hel: 4, rest: 0.5 }, «1,2» → { hel: 1, rest: 0.2, decimaler: '2' }
function delMaengde(a) {
  const [, hel, dec, b] = /^(\d*)(?:,(\d+))?([½¼¾])?$/.exec(a);
  const h = hel === '' ? 0 : Number(hel);
  if (b) return { hel: h, rest: BROEK[b] };
  if (dec && /^(?:50?|25|75)$/.test(dec)) return { hel: h, rest: Number('0.' + dec) };
  return { hel: h, rest: dec ? Number('0.' + dec) : 0, decimaler: dec };
}

// Mængden som ord, som man siger det til et barn: 0,5 «en halv» (intetkøn «et halvt»), 1,5 «halvanden» («halvandet kilo»),
// 1,25 «en og en kvart», 1,75 «en og trekvart», 2,5 «to og en halv», ellers «en komma to»
function maengdeOrd(a, koen) {
  const { hel, rest, decimaler } = delMaengde(a);
  if (decimaler) return talOrd(hel) + ' komma ' + (decimaler.startsWith('0') ? [...decimaler].map((c) => EN[Number(c)]).join(' ') : talOrd(Number(decimaler)));
  const t = koen === 't';
  const broek = rest === 0.5 ? (t ? 'et halvt' : 'en halv') : rest === 0.25 ? (t ? 'et kvart' : 'en kvart') : rest === 0.75 ? 'trekvart' : '';
  if (!broek) return talOrd(hel, koen);
  if (!hel) return broek;
  if (hel === 1 && rest === 0.5) return t ? 'halvandet' : 'halvanden';
  return talOrd(hel, koen) + ' og ' + broek;
}

// Ental efter højst 1 og efter 1,5, som stemmen siger det («halvanden teskefuld»), ellers flertal. js/skaler.js bøjer
// enheder og navne efter samme regel, så skærmen og stemmen altid er enige
export const erFlertal = (x) => x > 1 && x !== 1.5;

function flertal(a) {
  const { hel, rest } = delMaengde(a);
  return erFlertal(hel + rest);
}

// Hvor ordet efter tallet afgør, om det er «en» eller «et»: 1 (også 1,75), ½, ¼ og x,5/x,25 (ikke 2, 3 … eller ¾)
function koenBetyder(a) {
  const { hel, rest, decimaler } = delMaengde(a);
  return !decimaler && (rest === 0.5 || rest === 0.25 || hel % 100 === 1);
}

// Køn fra ordene efter tallet (højst to: «1 lille løg»). Et navneord i flertal slås op i ental, og et tillægsord uden køn
// («lille», «store») springes over, for en mængde regnet om til husstanden kan stå foran flertal: «2,5 store løg» er «to
// og et halvt», ikke «to og en halv» (js/skaler.js). undefined = ukendt
function koenEfter(rest) {
  const ord = rest.match(/^(?:\s+\p{L}+){1,2}/u);
  if (!ord) return undefined;
  for (const o of ord[0].trim().split(/\s+/)) {
    const lav = o.toLowerCase();
    const ental = NAVNEORD_FORM.has(lav) ? NAVNEORD_FORM.get(lav)[0] : lav;
    const k = Object.hasOwn(KOEN, ental) ? KOEN[ental] : TILLAEG_FORM.has(lav) ? null : undefined;
    if (k !== null) return k;
  }
  return undefined;
}

// Intet ord efter tallet, eller til/og/eller: tallet står for det sidst talte navneord («og 1 til pensling»)
const UDEN_NAVNEORD = /^(?:\s+(?:til|og|eller)(?!\p{L})|(?!\s+\p{L}))/iu;

function talTilOrd(tekst, ukendte) {
  // Kønnet på det sidst talte navneord: «3 æg (2 til dejen og 1 til pensling)» → «et til pensling». Kun når intet
  // navneord følger efter tallet: i «1 æg og 1 blomkål» er «blomkål» ukendt og meldes, ikke «et blomkål»
  let sidste = null;
  return tekst.replace(MAENGDE, (hele, a, b, enhed, pos, alt) => {
    let koen;
    let efter = '';
    if (enhed) {
      const [ental, flere, k] = ENHED[enhed.replace(/\.$/, '').replace('°C', '°')];
      koen = k;
      efter = ' ' + (flertal(b || a) ? flere : ental);
    } else if (/(?<!\p{L})trin\s+$/iu.test(alt.slice(0, pos))) koen = 't'; // «trin 1» er «trin et»
    else {
      const rest = alt.slice(pos + hele.length);
      koen = koenEfter(rest);
      if (koen) sidste = koen;
      else {
        const forrige = UDEN_NAVNEORD.test(rest) ? sidste : null;
        if (ukendte && (koenBetyder(a) || (b && koenBetyder(b))) && !forrige) ukendte.push(hele + rest.split(/[.,;:!?)]/)[0]);
        koen = forrige || 'n';
      }
    }
    return maengdeOrd(a, koen) + (b ? ' til ' + maengdeOrd(b, koen) : '') + efter;
  });
}

const FORKORTELSER = [
  [/(?<!\p{L})([Cc])a\.(?![\p{L}\p{N}])/gu, (_, c) => (c === 'C' ? 'Cirka' : 'cirka')],
  [/(?<!\p{L})([Ee])vt\.(?![\p{L}\p{N}])/gu, (_, e) => (e === 'E' ? 'Eventuelt' : 'eventuelt')],
  [/(?<!\p{L})([Ff])x(?![\p{L}\p{N}])/gu, (_, f) => (f === 'F' ? 'For eksempel' : 'for eksempel')],
];
// Enheder uden tal foran («Mål mel i dl»)
const ENHEDER_ALENE = [
  [/(?<!\p{L})dl(?![\p{L}\p{N}])/gu, 'deciliter'],
  [/(?<!\p{L})spsk(?![\p{L}\p{N}])/gu, 'spiseskefulde'],
  [/(?<!\p{L})tsk(?![\p{L}\p{N}])/gu, 'teskefulde'],
  [/(?<!\p{L})kg(?![\p{L}\p{N}])/gu, 'kilo'],
  [/(?<!\p{L})stk\.?(?=\s|$)/gu, 'stykker'],
  [/\s*%/g, ' procent'],
  [/\s*°C?/g, ' grader'],
];

function talegrund(tekst, ukendte) {
  let t = utenBloede(tekst) // den bløde bindestreg i «Havregryns|kugler» er kun til skærmen
    .replace(/([\d½¼¾])\s*[–—]\s*(?=[\d½¼¾])/g, '$1-') // tankestreg i «8–10» som bindestreg
    .replace(/(\d)\s+([½¼¾])/g, '$1$2') // «1 ½ dl» er «1½ dl»
    .replace(/\s*\+\s*/g, ' plus ')
    .replace(/\s*=\s*/g, ' er ')
    .replace(/\s*×\s*/g, ' gange ')
    .replace(/\s*÷\s*/g, ' delt med ');
  for (const [re, ud] of FORKORTELSER) t = t.replace(re, ud);
  t = talTilOrd(t, ukendte);
  for (const [re, ud] of ENHEDER_ALENE) t = t.replace(re, ud);
  t = t.replace(/\d+/g, (n) => talOrd(Number(n))); // cifre inde i et ord («B12»)
  return t.replace(/\s+/g, ' ').trim();
}

// Teksten, som stemmen siger den: «Mål 1,5 dl mælk.» → «Mål halvanden deciliter mælk.»
export function tilTale(tekst) {
  return talegrund(tekst, null);
}

// ---------- Teksten til den engelske stemme (iPad-stemmen, en-GB; docs/engelsk-plan-08-12-2026.md) ----------
// Der er ingen Røst-lyd på engelsk. iPad-stemmen læser cifre selv, men ikke forkortelserne og brøkerne: «2 tbsp» er
// «2 tablespoons», «½ tsp» «half a teaspoon», «10-12» «10 to 12» og «200°C» «200 degrees»
const ENHED_EN = {
  g: ['gram', 'grams'], kg: ['kilo', 'kilos'], ml: ['millilitre', 'millilitres'], l: ['litre', 'litres'],
  tsp: ['teaspoon', 'teaspoons'], tbsp: ['tablespoon', 'tablespoons'], min: ['minute', 'minutes'],
};
const BROEK_EN = { '½': 'half a', '¼': 'a quarter of a', '¾': 'three quarters of a' };
const HEL_BROEK_EN = { '½': ' and a half', '¼': ' and a quarter', '¾': ' and three quarters' };
// «1½ tsp», «0.5 l», «½ tsp», «2 tbsp». Enheden må ikke fortsætte i et ord («2 large»)
const MAENGDE_EN = /(?:(\d+(?:\.\d+)?)\s*)?([½¼¾])?\s*(kg|g|ml|l|tsp|tbsp|min)(?![\p{L}\p{N}])/gu;
function maengdeEn(hel, tal, broek, enhed) {
  if (!tal && !broek) return hel;
  const [en, flere] = ENHED_EN[enhed];
  if (!tal) return BROEK_EN[broek] + ' ' + en;
  if (broek) return tal + HEL_BROEK_EN[broek] + ' ' + flere;
  return tal + ' ' + (tal === '1' ? en : flere);
}
export function tilTaleEn(tekst) {
  return utenBloede(tekst)
    .replace(/(\d)\s*[-–—]\s*(?=\d)/g, '$1 to ')
    .replace(MAENGDE_EN, maengdeEn)
    .replace(/(\d)\s*([½¼¾])/g, (_, d, b) => d + HEL_BROEK_EN[b])
    .replace(/½/g, 'half').replace(/¼/g, 'a quarter').replace(/¾/g, 'three quarters')
    .replace(/(?<!\p{L})([Aa])pprox\.(?!\p{L})/gu, (_, a) => (a === 'A' ? 'About' : 'about'))
    .replace(/(?<!\p{L})([Ee])\.g\.(?!\p{L})/gu, (_, e) => (e === 'E' ? 'For example' : 'for example'))
    .replace(/(?<!\p{L})tbsp(?!\p{L})/gu, 'tablespoons')
    .replace(/(?<!\p{L})tsp(?!\p{L})/gu, 'teaspoons')
    .replace(/\s*°C?/g, ' degrees')
    .replace(/\s*&\s*/g, ' and ')
    .replace(/\s+/g, ' ').trim();
}

// Til test-tid.js: tal (1, ½, x,5), hvor kønnet ikke kunne ses (ordet efter står ikke i KOEN), så stemmen gætter «en»
export function ukendtKoen(tekst) {
  const ukendte = [];
  talegrund(tekst, ukendte);
  return ukendte;
}

// Antal ord i en sætning (tegnsætning tæller ikke)
export function antalOrd(tekst) {
  return String(tekst).split(/\s+/).filter((o) => /[\p{L}\p{N}]/u.test(o)).length;
}

// «2,5 dl hvedemel» + mængden «2,5 dl» → { maengde: '2,5 dl', navn: 'hvedemel' }
export function delIngrediens(tekst, maengde) {
  const m = String(maengde || '');
  if (m && tekst.startsWith(m)) return { maengde: m, navn: tekst.slice(m.length).trim() };
  return { maengde: '', navn: tekst };
}

// En stabil nøgle for en tekst: 12 hex-tegn (48 bit). To 32-bit-tal blandes tegn for tegn og med hinanden (cyrb53), så ens
// tekster altid får samme nøgle, og en lille ændring en helt anden. Bruges til navnet på en lydfil, som flere trin deler
// (sker i js/replikker.js). Ikke kryptering: crypto.subtle svarer først bagefter, og filnavnet skal bruges midt i et tryk.
// To forskellige tekster med samme nøgle stopper vaerktoej/lav-taleliste.js
export function noegleAf(tekst) {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (const tegn of String(tekst).normalize('NFC')) {
    const k = tegn.codePointAt(0);
    a = Math.imul(a ^ k, 2654435761);
    b = Math.imul(b ^ k, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return [b, a].map((x) => (x >>> 0).toString(16).padStart(8, '0')).join('').slice(0, 12);
}
