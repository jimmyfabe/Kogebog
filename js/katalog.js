// katalog.js — de faste id'er, som opskrifterne må bruge. Én kilde for appen og for test/test-opskrifter.js.
// Billederne ligger i grafik/ med præcis disse navne (verbum-<id>, ing-<id>, dyr-<navn>, ret-<id>).
import { dansk } from './sprog.js';

// De 12 verber fra docs/gennemgang.md, 7 nye (18-10-2026), 6 nye (19-10-2026) og 2 til Halloween-retterne (20-10-2026):
// «pynte» (læg en oliven, en negl eller en stilk på) og «sproejte» (klem ketchup ud af flasken). Navnet bruges som alt-tekst.
export const VERBER = {
  'roere': 'røre',
  'haelde': 'hælde',
  'skaere': 'skære',
  'aelte': 'ælte',
  'rulle': 'rulle',
  'vende': 'vende',
  'stege': 'stege',
  'koge': 'koge',
  'maale': 'måle',
  'vaske-haender': 'vaske hænder',
  'vente': 'vente',
  'smage': 'smage',
  'smoere': 'smøre',
  'mose': 'mose',
  'bage': 'bage',
  'piske': 'piske',
  'drysse': 'drysse',
  'rive': 'rive',
  'pensle': 'pensle',
  'tage-ud': 'tage ud',
  'tage-ud-form': 'tage formen ud',
  'si': 'si',
  'kagerulle': 'rulle ud',
  'pakke-ind': 'pakke ind',
  'smuldre': 'smuldre',
  'pynte': 'pynte',
  'sproejte': 'sprøjte',
  // 4 til jule-retterne (01-11-2026): udstikkeren i dejen, forme kranse og kugler, pille æg og rejer, og smelte chokolade
  // eller smør (altid den voksne: en skål over en varm gryde)
  'stikke-ud': 'stikke ud',
  'forme': 'forme',
  'pille': 'pille',
  'smelte': 'smelte',
  // Smoothies og milkshakes (05-11-2026): altid den voksne, også når alt i kanden er koldt, for blenderen har knive
  'blende': 'blende',
  // Drikkene (05-11-2026): «ryste» er en lukket dåse, «klemme» citrusfrugt, som den voksne har skåret over, og «dyppe» glassets
  // kant i saft og krymmel. Barnet kan alle tre selv
  'ryste': 'ryste',
  'klemme': 'klemme',
  'dyppe': 'dyppe',
  // Kyllingenuggets i rispapir (review U1 og U3, 15-11-2026): dyppe-billedet er et glas i krymmel, og drysse-billedet ost
  // på en pizza. «dyppe-vand» er et ark rispapir i en dyb tallerken med vand, «drysse-skaal» ost ned i en skål
  'dyppe-vand': 'dyppe i vand',
  'drysse-skaal': 'drysse i skålen',
  // v12 (18-11-2026): «haelde» er en målekande over en skål og «smuldre» en terning, der smuldres. «si-daase» er en åben dåse
  // over en si i vasken (kold: ingen damp og ingen grydelapper som i «si»), «skylle» en si under vandhanen, og «plukke»
  // blade, der plukkes af en kvist ned i en skål
  'si-daase': 'hælde i en si',
  'skylle': 'skylle',
  'plukke': 'plukke',
};

// Verber, der altid kræver en voksen, og hvilken slags hjælp. Rivejernet skærer, blenderen har knive, «bage» og «tage-ud» er altid ovnen
// («tage-ud» er en flad plade, «tage-ud-form» en dyb form), «si» er kogende vand gennem dørslaget, og «smelte» er varmt.
export const VOKSEN_KRAV = {
  'skaere': 'kniv',
  'rive': 'kniv',
  'blende': 'kniv',
  'stege': 'varme',
  'koge': 'varme',
  'vende': 'varme',
  'bage': 'varme',
  'tage-ud': 'varme',
  'tage-ud-form': 'varme',
  'si': 'varme',
  'smelte': 'varme',
};

// Verber, barnet kan selv, når der er koldt: piske dej, pensle boller, mose, drysse ost, pynte, sprøjte ketchup, stikke ud,
// forme, pille, ryste, klemme, dyppe og plukke. Er der varme med (varmt fedt, en varm gryde eller pande, et lunt æg), skal den
// voksne hjælpe, og så er det for varmens skyld, aldrig kniven.
// Validatoren kan ikke se, om der er varme; det skriver opskriften med «voksen». Den tjekker, at hjælpen er «varme».
// «si-daase» og «skylle» står ikke her: dåseåbneren og blenderkanden («Skyl kanden under hanen.») er den voksnes for knivens
// skyld. «si-daase» står heller ikke i VOKSEN_KRAV, for dåseåbneren tæller ikke i ugeplanens kniv-loft (UGEPLAN_MAKS_KNIV i
// test/test-opskrifter.js tæller kun kniv-verberne i VOKSEN_KRAV). Ugeplanens viste «N knivtrin» (knivtrin i js/model.js)
// tæller dåseåbneren med, for den går efter voksen_hjaelp «kniv», ikke efter verbet
export const KUN_VARME_HJAELP = ['piske', 'pensle', 'mose', 'drysse', 'pynte', 'sproejte', 'stikke-ud', 'forme', 'pille', 'ryste', 'klemme', 'dyppe',
  'dyppe-vand', 'drysse-skaal', 'plukke'];

// Hvad den voksne hjælper med («voksen_hjaelp»): ikonet i trekanten, navnet til skærmlæseren og mærket i printet. «andet» er
// et trin, den voksne gør, uden kniv og uden varme (potasken i honninghjerter ætser): et udråbstegn, for en kniv eller en
// flamme ville sige noget forkert
export const VOKSEN_HJAELP = {
  kniv: { ikon: 'kniv', label: dansk('En voksen hjælper: kniv.'), maerke: dansk('Voksen: kniv') },
  varme: { ikon: 'flamme', label: dansk('En voksen hjælper: varme.'), maerke: dansk('Voksen: varme') },
  andet: { ikon: 'udraab', label: dansk('En voksen gør det her.'), maerke: dansk('Voksen') },
};
// Alt andet end de tre (en opskrift, validatoren ikke har set) er varme, som voksenFarer i js/model.js
export const voksenSlags = (slags) => (Object.hasOwn(VOKSEN_HJAELP, String(slags)) ? VOKSEN_HJAELP[slags] : VOKSEN_HJAELP.varme);

// Ingrediens-ikonerne (grafik/ing-<id>.svg). Navnet bruges som alt-tekst.
export const INGREDIENSER = {
  'mel': 'mel',
  'sukker': 'sukker',
  'salt': 'salt',
  'peber': 'peber',
  'aeg': 'æg',
  'maelk': 'mælk',
  'smoer': 'smør',
  'olie': 'olie',
  'vand': 'vand',
  'gaer': 'gær',
  'koed': 'hakket kød',
  'loeg': 'løg',
  'hvidloeg': 'hvidløg',
  'gulerod': 'gulerod',
  'tomat': 'hakkede tomater',
  'tomatpure': 'tomatpuré',
  'krydderurt': 'krydderurter',
  'spaghetti': 'spaghetti',
  'ost': 'ost',
  'chorizo': 'chorizo',
  'flode': 'fløde',
  'bouillon': 'bouillon',
  'havregryn': 'havregryn',
  'syltetoej': 'syltetøj',
  'kartoffel': 'kartofler',
  'broed': 'brød',
  'chokolade': 'chokolade',
  'kakao': 'kakao',
  'rasp': 'rasp',
  'hytteost': 'hytteost',
  'kerner': 'kerner',
  'tun': 'tun på dåse',
  'yoghurt': 'yoghurt',
  'skinke': 'skinke (pålæg)',
  'bagepulver': 'bagepulver',
  'kokos': 'kokosmel',
  'pizzadej': 'pizzadej',
  'poelse': 'pølser',
  'ketchup': 'ketchup',
  'oliven': 'sorte oliven',
  'majs': 'majs',
  'peberfrugt': 'peberfrugt',
  'flodeost': 'flødeost',
  'spinat': 'spinat',
  // De billige aftensretter (22-10-2026)
  'aerter': 'ærter',
  'broccoli': 'broccoli',
  'linser': 'røde linser',
  'boenner': 'bønner',
  'ris': 'ris',
  'tortilla': 'tortillas',
  'agurk': 'agurk',
  'blomkaal': 'blomkål',
  'soja': 'soja',
  'honning': 'honning',
  'kaal': 'kål',
  'makrel': 'makrel i tomat',
  'kikaerter': 'kikærter',
  'bulgur': 'bulgur',
  // De sunde hverdagsretter (31-10-2026): æbler i kikærteboller og muffins, syltede rødbeder til vegetarbiksen
  'aeble': 'æble',
  'roedbede': 'rødbeder',
  // De hurtige hverdagsretter, runde 2 (31-10-2026): porrer i suppen, frosne gyoza, mayonnaise, citron til laksen og ananas
  'porre': 'porre',
  'gyoza': 'gyoza',
  'mayonnaise': 'mayonnaise',
  'citron': 'citron',
  'ananas': 'ananas',
  // De hurtige hverdagsretter, runde 3 (31-10-2026): champignon i kyllingetærten og jægergryden, frosne bær i den frosne yoghurt
  'champignon': 'champignon',
  'baer': 'bær',
  // Jule-retterne (01-11-2026, docs/jul-plan-01-11-2026.md afsnit 3b). «krydderi» er de tørrede julekrydderier (kanel,
  // kardemomme, nelliker, ingefær), «rosiner» al tørret frugt (også dadler og svesker), «krymmel» også perlesukker,
  // «noedder» valnødder og hasselnødder, og «appelsin» også skal, juice og marmelade
  'marcipan': 'marcipan',
  'mandler': 'mandler',
  'krydderi': 'krydderier',
  'sirup': 'sirup',
  'appelsin': 'appelsin',
  'rosiner': 'rosiner',
  'krymmel': 'krymmel',
  'pebernoedder': 'pebernødder',
  'noedder': 'nødder',
  'eddike': 'eddike',
  // Isdesserterne (02-11-2026): «is» er købt is i bøtte (vanilje og chokolade), «smaakager» købte cookies og småkager
  'is': 'is',
  'banan': 'banan',
  'smaakager': 'småkager',
  // Julemiddag og julefrokost (02-11-2026): «selleri» er bladselleri, «asparges» hvide asparges (også snitter på dåse)
  'selleri': 'bladselleri',
  'asparges': 'asparges',
  // Nytår (02-11-2026): «sennep» er sennep i glas (fx sød fransk sennep)
  'sennep': 'sennep',
  // Drikke, cupcakes og kager (05-11-2026, docs/drikke-plan-05-11-2026.md). Te kun som rooibos og frugt-te: uden koffein, så
  // sort og grøn te slet ikke kan vælges. «isterninger» er frosset vand («is» er flødeis), «slik» er pynten på cupcakes
  'mango': 'mango',
  'kiwi': 'kiwi',
  'vandmelon': 'vandmelon',
  'avocado': 'avocado',
  'ingefaer': 'ingefær',
  'groenkaal': 'grønkål',
  'lime': 'lime',
  'mynte': 'mynte',
  'fersken': 'fersken',
  'blomme': 'blomme',
  'paere': 'pære',
  'jordbaer': 'jordbær',
  'danskvand': 'danskvand',
  'hyldeblomst': 'hyldeblomst',
  'rooibos': 'rooibos-te',
  'frugt-te': 'frugt-te',
  'kokosmaelk': 'kokosmælk',
  'isterninger': 'isterninger',
  'karamelsauce': 'karamelsauce',
  'hvid-chokolade': 'hvid chokolade',
  'chokoladeknapper': 'chokoladeknapper',
  'skumfiduser': 'skumfiduser',
  'isvaffel': 'isvaffel',
  'muffinforme': 'muffinforme',
  'flormelis': 'flormelis',
  'konditorfarve': 'konditorfarve',
  'slik': 'slik',
  // Saft er koncentrat på flaske (hindbær og solbær). Hyldeblomstsaft bruger «hyldeblomst»
  'saft': 'saft',
  // Madpakken (v9, 09-11-2026). Spegepølse er færdigt pålæg (også salami), ikke råt kød
  'squash': 'squash',
  'spegepoelse': 'spegepølse',
  // Kyllingenuggets i rispapir (v10, 14-11-2026): tørre ark af ris, der bliver bløde i lunkent vand
  'rispapir': 'rispapir',
  // Tortellini i cremet tomatsovs (v11, 16-11-2026): fyldt pasta fra kølen
  'tortellini': 'tortellini',
};

// Trinnets eget billede (v21, docs/v21-plan-26-12-2026.md): feltet «billede» på et trin vælger grafik/trin-<id>.svg i stedet
// for verbets billede. alt er alt-teksten (vises med tx). kar: true er en scene, der kun tegner karret og en pil: appen
// lægger selv trinnets første 1-4 ingredienser i den tomme zone over det (js/trinkort.js og .kar-ting i app.css). underlag
// er de ingredienser, tegningen selv viser («Læg salat i hver bolle»): de lægges ikke også over den
export const TRINBILLEDER = {
  'i-skaal': { alt: 'ned i en skål', kar: true },
  'i-gryde': { alt: 'ned i en gryde', kar: true },
  'i-pande': { alt: 'ned på en pande', kar: true },
  'i-kande': { alt: 'ned i en kande', kar: true },
  'i-glas': { alt: 'ned i et glas', kar: true },
  'i-form': { alt: 'ned i et ovnfast fad', kar: true },
  'paa-plade': { alt: 'hen på en bageplade med bagepapir', kar: true },
  'paa-tallerken': { alt: 'hen på en tallerken', kar: true },
  'drys-over': { alt: 'drysse ned over maden', kar: true },
  'maal-vaegt': { alt: 'måle på en køkkenvægt', kar: true },
  'maal-dl': { alt: 'måle i et decilitermål', kar: true },
  'maal-ske': { alt: 'måle med en måleske', kar: true },
  'aeg-slaa': { alt: 'slå et æg ud i en skål' },
  'aeg-dele': { alt: 'dele et æg i blomme og hvide' },
  'haeld-vand-fra': { alt: 'hælde vandet fra i vasken' },
  'i-koeleskab': { alt: 'sætte skålen i køleskabet' },
  'i-fryser': { alt: 'sætte bøtten i fryseren' },
  'koele-af': { alt: 'lade kagerne køle af på en rist' },
  'haeve': { alt: 'lade dejen hæve under et viskestykke' },
  'taend-ovn': { alt: 'tænde ovnen' },
  'hvile': { alt: 'lade maden hvile under låg' },
  // 27-12-2026: «pynte» og «drysse» viste en oliven på et brød og ost på en pizza, uanset hvad retten var (UI-review)
  'oven-paa': { alt: 'oven på maden', kar: true },
  'haand': { alt: 'gøre det med hånden' },
  'paa-pizza': { alt: 'hen på pizzaen', kar: true },
  'paa-broed': { alt: 'hen på brødet', kar: true, underlag: ['broed', 'tortilla'] },
  'paa-rugbroed': { alt: 'hen på rugbrødet', kar: true, underlag: ['rugbroed'] },
  'paa-bolle': { alt: 'hen på bollen', kar: true, underlag: ['boller'] },
  'paa-steg': { alt: 'hen på stegen', kar: true, underlag: ['steg'] },
  'paa-bordet': { alt: 'hen på bordet', kar: true },
  'sovs-i-form': { alt: 'hælde sovsen i fadet' },
  'i-kop': { alt: 'ned i en kop', kar: true },
  'forme-i-plade': { alt: 'sætte papirforme i muffinpladen' },
  'boef-paa-bolle': { alt: 'lægge bøffen på bollen' },
  'klip': { alt: 'klippe med en saks' },
  'dyp-i-dip': { alt: 'dyppe i en skål med dip' },
  // 28-12-2026: rispapiret viste en flute i folie, en dejkugle og en tallerken (UI-review v22)
  'paa-rispapir': { alt: 'midt på et ark rispapir', kar: true, underlag: ['rispapir'] },
  'fold-rispapir': { alt: 'folde rispapiret ind over fyldet' },
  'rul-rispapir': { alt: 'rulle rispapiret stramt sammen' },
};

// Barnets sætning («sker») på de to verber, der går igen i næsten alle retter, når trinnet ikke har sin egen. Den skal passe
// til alle trin med verbet: hænder før maden og efter råt kød, og en smagsprøve på både sovs, kage og smoothie
export const SKER_STANDARD = {
  'vaske-haender': 'Gnid med sæbe, til det skummer mellem alle fingrene.',
  'smage': 'Pust først, hvis det er varmt, og mærk så smagen på tungen.',
};

// Ikoner for råt kød og råt æg: efter dem skal der komme et trin med «vaske-haender».
// Tun på dåse, skinke (pålæg) og pølser (færdige) er ikke rå, så de står ikke her. Rå fisk og råt svinekød bruger «koed».
export const RAA_IKONER = ['koed', 'aeg'];

// ---------- Kødbakken ----------
// «koed» betyder råt kød eller rå fisk i reglerne (håndvasken og validatoren), så id'et skiftes aldrig i en opskrift eller i
// VARER. Men billedet er en bakke rødt hakkekød, og det er kun rigtigt for hakket gris, okse og kalv («Læg laksen på en
// plade» viste hakkekød, UI-review 27-12-2026). visIkon vælger derfor, hvad skærmen viser: efter varen, ellers efter linjens
// ord. Kender den hverken varen eller ordet, bliver det kødbakken, og test/test-trinfejl.js og vaerktoej/tjek-ret.js
// siger til, når linjen ikke er hakket kød. navn er alt-teksten. Rækkefølgen tæller: «hakket kylling» står før «kylling»
export const KOED_BILLEDER = {
  'hakket-kylling': { navn: 'hakket kylling', varer: ['hakket-kylling'], ord: /hakket (?:kylling|kalkun)/iu },
  'koedboller': { navn: 'kødboller', varer: ['koedboller'], ord: /kødboll/iu },
  'fiskepinde': { navn: 'fiskepinde', varer: ['fiskepinde'], ord: /fiskepind/iu },
  'leverpostej': { navn: 'leverpostej', varer: [], ord: /postej/iu },
  'rejer': { navn: 'rejer', varer: ['rejer'], ord: /(?<!\p{L})reje/iu },
  'medister': { navn: 'medister', varer: ['medister'], ord: /medister/iu },
  'bacon': { navn: 'bacon', varer: ['bacon-tern'], ord: /bacon|stegeflæsk/iu },
  'kotelet': { navn: 'koteletter', varer: ['svinekoteletter'], ord: /kotelet/iu },
  'steg': { navn: 'et stykke kød', varer: [], ord: /flæskesteg|andebryst|hamburgerryg/iu },
  'skinke': { navn: 'skinke (pålæg)', varer: [], ord: /skinke/iu },
  'laks': { navn: 'laks', varer: ['laksefileter', 'varmroeget-laks'], ord: /(?<!\p{L})laks/iu },
  'fisk': { navn: 'fisk', varer: ['fiskefars', 'fiskefileter'], ord: /fisk|torsk|rødspætte/iu },
  'kylling': { navn: 'kylling', varer: ['kyllingebryst', 'kyllingelaar', 'kyllingelaarfilet', 'kyllingeunderlaar'], ord: /kylling/iu },
};
const HAKKET_ORD = /kød|fars/iu; // sådan nævner et trin linjen med kødbakken
export const HAKKET_KOED = /(?<!\p{L})hakket (?:gris|svin|okse|kalv|lam)/iu; // det, kødbakken er

// ---------- Andre varer med deres eget billede ----------
// Samme idé, hvor ét ikon dækker varer, der ikke ligner hinanden: laurbærblade og karry viste kanelstænger, grønne bønner
// røde bønner, lasagneplader spaghetti og rugbrød en flute (UI-review 27-12-2026). Ikonet i opskriften er uændret. Skærmen
// viser billedet her, når linjen har varen eller ordet, ellers ikonets eget
export const VARE_BILLEDER = {
  'laurbaer': { ikon: 'krydderi', navn: 'laurbærblade', varer: [], ord: /laurbær/iu },
  'karry': { ikon: 'krydderi', navn: 'karry', varer: ['karry'], ord: /karry/iu },
  // Paprikaen viste et bundt grønne krydderurter (UI-review 30-12-2026)
  'paprika': { ikon: 'krydderurt', navn: 'paprika', varer: ['paprika'], ord: /paprika/iu },
  // Kun de hele: stødte nelliker er et pulver som kanel og ingefær
  'nelliker': { ikon: 'krydderi', navn: 'hele nelliker', varer: [], ord: /(?<!stødte? )nellike/iu },
  'groenne-boenner': { ikon: 'boenner', navn: 'grønne bønner', varer: ['groenne-boenner'], ord: /grønne bønner/iu },
  'lasagneplader': { ikon: 'spaghetti', navn: 'lasagneplader', varer: ['lasagneplader'], ord: /lasagneplade/iu },
  // Al kort pasta. «Fuldkornspasta» uden mere er kort, men varen bruges også til spaghetti, så den vælges efter linjens ord
  'penne': { ikon: 'spaghetti', navn: 'pasta', varer: ['penne', 'makaroni', 'suppehorn'], ord: /penne|makaroni|suppehorn|fusilli|pasta/iu },
  'rugbroed': { ikon: 'broed', navn: 'rugbrød', varer: ['rugbroed'], ord: /rugbrød/iu },
  'boller': { ikon: 'broed', navn: 'boller', varer: ['burgerboller'], ord: /bolle/iu },
  'aebleskiver': { ikon: 'broed', navn: 'æbleskiver', varer: [], ord: /æbleskive/iu },
  'tarteletter': { ikon: 'broed', navn: 'tarteletter', varer: [], ord: /tartelet/iu },
};

// Hvordan et trin nævner en linje, der vises med ikonets eget billede: kødbakken er «kødet» eller «farsen»
const EGET_ORD = { 'koed': HAKKET_ORD, 'krydderi': /kanel|kardemomme|ingefær|allehånde|peber|nellike/iu, 'boenner': /(?<!grønne )bønne/iu, 'spaghetti': /spaghetti|nudler/iu, 'broed': /(?<!rug)brød/iu, 'krydderurt': /krydderurt|persille|dild|purløg|basilikum|oregano|timian|rosmarin|mynte|koriander|salvie|estragon|karse/iu };
// ikon → [[billede, { varer, ord }], …] for de ikoner, der har flere billeder
const BILLEDER = new Map(Object.keys(EGET_ORD).map((ikon) => [ikon, Object.entries(ikon === 'koed' ? KOED_BILLEDER : VARE_BILLEDER).filter(([, b]) => ikon === 'koed' || b.ikon === ikon)]));

// Billedet til et ikon (grafik/ing-<svar>.svg). vare er linjens «vare», tekst er linjen på dansk
export function visIkon(ikon, vare = null, tekst = '') {
  const alle = BILLEDER.get(ikon);
  if (!alle) return ikon;
  // «hakket oksekød til bacon-burgere» er kødbakken: det, der står først, er varen
  const hakket = ikon === 'koed' ? tekst.search(HAKKET_KOED) : -1;
  const fund = alle.find(([, b]) => b.varer.includes(vare)) || alle.find(([, b]) => b.ord.test(tekst) && (hakket < 0 || tekst.search(b.ord) < hakket));
  return fund ? fund[0] : ikon;
}
const visLinje = (l) => visIkon(l.ikon, l.vare, l.tekst);
const ordTil = (ikon, vis) => (vis === ikon ? EGET_ORD[ikon] : BILLEDER.get(ikon).find(([id]) => id === vis)[1].ord);

// Billederne til et trins ikoner. «koed» på trinnet siger ikke hvilken linje, så det er den, trinnet bruger («brug»), ellers
// rettens eneste, ellers dem, teksten nævner («Hæld bacon og kød i en kold gryde.» viser begge). Det samme gælder de andre
// ikoner med flere billeder. linjer er rettens ingredienser ({ ikon, vare, tekst }), brug er trinnets «brug», og teksterne
// er på dansk
export function visTrin(ikoner, tekst, linjer, brug = []) {
  const vis = (ik) => {
    if (!BILLEDER.has(ik)) return [ik];
    const mine = linjer.filter((l) => l.ikon === ik);
    const brugt = mine.filter((l) => brug.some((b) => linjer[b.i] === l));
    const naevnt = mine.filter((l) => ordTil(ik, visLinje(l)).test(tekst));
    const valgt = [brugt, mine.length === 1 ? mine : naevnt, mine].find((x) => x.length);
    return valgt ? valgt.map(visLinje) : [visIkon(ik, null, tekst)];
  };
  return [...new Set(ikoner.flatMap(vis))];
}

// ---------- Scenen til «pynte» og «drysse» ----------
// Verbets eget billede er en oliven på et brød og ost på en pizza. De viste det på 232 trin, også på fisk, kager og gryder
// (UI-review 27-12-2026). Har trinnet ikke sit eget «billede», er det en neutral scene med trinnets ingredienser over
export const STANDARDSCENE = { 'pynte': 'oven-paa', 'drysse': 'drys-over' };

// Sådan nævner et trin en ingrediens. Kun dem, retterne har brug for i trinOrd nedenfor
const TRIN_ORD = { 'aeg': /(?<!\p{L})(?:spejl)?æg/iu, 'champignon': /champignon|svampe/iu, 'kartoffel': /kartof/iu,
  'rosiner': /dad(?:del|ler)/iu, 'ost': /mozzarella/iu, 'salt': /(?<!\p{L})salt(?:et)?(?!\p{L})/iu, 'peber': /(?<!\p{L})peber(?:et)?(?!\p{L})/iu };
// «oven på risene», «over æblerne», «på din kartoffel»: det ord, der kommer efter, er stedet
const STED = '(?<!\\p{L})(?:på|over|i|mellem)(?: \\p{L}+){0,2}? \\p{L}*';

// Rettens linjer, som et «pynte»- eller «drysse»-trin nævner: sted er maden, der ligger der i forvejen («Drys paprika over
// kyllingen»), og naevnt er resten. naevnt bruges, når trinnets ikoner ikke siger, hvad der lægges på. Det er med vilje, at de
// mangler dér: stegt mad («Læg bacon og svampe oven på postejerne») og salt fra en lille skål med rå fingre («Drys saltet
// ned i rillerne») ville give falske fund i håndvask-reglen
export function trinOrd(verbum, tekst, linjer) {
  const ud = { sted: [], naevnt: [] };
  if (!Object.hasOwn(STANDARDSCENE, verbum)) return ud;
  for (const l of linjer) {
    const ord = BILLEDER.has(l.ikon) ? ordTil(l.ikon, visLinje(l)) : TRIN_ORD[l.ikon];
    if (!ord || !ord.test(tekst)) continue;
    const liste = new RegExp(STED + '(?:' + ord.source + ')', 'iu').test(tekst) ? ud.sted : ud.naevnt;
    if (!liste.includes(visLinje(l))) liste.push(visLinje(l));
  }
  return ud;
}

// Scenen på et trin: { id, ikoner }. id er et af TRINBILLEDER eller null (verbets billede), og ikoner lægges over karret.
// trinnet kommer fra js/model.js, og alle er dets egne billeder og dem fra «brug»
export function trinScene({ verbum, billede = null, sted = [], naevnt = [] }, alle) {
  const standard = Object.hasOwn(STANDARDSCENE, verbum) ? STANDARDSCENE[verbum] : null;
  const id = billede || standard;
  const valgt = id ? TRINBILLEDER[id] : null;
  if (!valgt || !valgt.kar) return { id, ikoner: [] };
  let ikoner = alle;
  if (standard) {
    const oven = alle.filter((v) => !sted.includes(v) && !(valgt.underlag || []).includes(v));
    ikoner = [oven, naevnt, alle].find((x) => x.length) || [];
  }
  // Et kar uden noget at komme i er en tom skål med en pil: så hellere verbets billede, eller hånden
  return ikoner.length ? { id, ikoner } : { id: standard ? 'haand' : null, ikoner };
}

// Navnet på billedet (alt-teksten), på dansk: tx() oversætter det
export const visNavn = (vis) => INGREDIENSER[vis] || (KOED_BILLEDER[vis] || VARE_BILLEDER[vis] || { navn: vis }).navn;

export const DYR = {
  bo: 'Bo, kok-bjørnen',
  rosa: 'Rosa, den lille ræv',
  pip: 'Pip, det lille pindsvin',
};

// Forsidens billedknapper (opskrifter/index.json bestemmer rækkefølgen, docs/forside-sortering-05-11-2026.md hvad der
// står hvor). Navnet står på knappen og siges af stemmen (js/replikker.js); billedet er grafikGruppe nedenfor, og farven
// står i app.css under [data-gruppe]. Fra 05-11-2026 afløser de Aftensmad og Bagning. Madpakke (v9, 09-11-2026) er den
// 11. knap (docs/madpakke-plan-09-11-2026.md). Kød blev delt i Gris og Ko i v11 (15-11-2026), så der er 12 knapper.
// Ingen gemte data har gruppens id (kun rettens), så delingen kræver ingen migrering
export const GRUPPER = {
  'pasta-og-nudler': 'Pasta og nudler',
  'kylling': 'Kylling',
  'fisk': 'Fisk',
  'gris': 'Gris',
  'ko': 'Ko',
  'groent': 'Grønt',
  'broed-og-pizza': 'Brød og pizza',
  'madpakke': 'Madpakke',
  'soede-sager': 'Søde sager',
  'drikke': 'Drikke',
  'jul': 'Jul og nytår',
  'halloween': 'Halloween',
};

// De gamle navne lever videre, så den voksne stadig kan finde retterne: «aftensmad» i søgningen og som chip i kataloget
// finder de seks grupper, Aftensmad blev delt i, og «bagning» finder Brød og pizza. Kun søgeord, ingen knapper og ingen lyd
export const AFTENSMAD = 'aftensmad';
export const AFTENSMAD_NAVN = 'Aftensmad';
export const AFTENSMAD_GRUPPER = ['pasta-og-nudler', 'kylling', 'fisk', 'gris', 'ko', 'groent'];
// … og «kød» finder stadig pølser, skinke, medister og koteletter i Gris og Ko (to ord i én streng: js/soeg.js
// lægger felterne på hver sin linje, og et ord kan stå hvor som helst i feltet)
const KOED_GRUPPER = ['gris', 'ko'];
const KOED_NAVN = 'Kød';
export function gruppeSoegeord(id) {
  if (KOED_GRUPPER.includes(id)) return AFTENSMAD_NAVN + ' ' + KOED_NAVN;
  if (AFTENSMAD_GRUPPER.includes(id)) return AFTENSMAD_NAVN;
  return id === 'broed-og-pizza' ? 'Bagning' : null;
}

// Grafikken. Pladsholderne er SVG; skiftes de til PNG i fase 2, rettes det kun her.
export const GRAFIK_MAPPE = 'grafik/';
export const GRAFIK_ENDELSE = '.svg';
// Retternes billeder er tegnet af Codex (21-10-2026): 640 px WebP med gennemsigtig bund (vaerktoej/ret-billede-til-webp.py)
export const GRAFIK_RET_ENDELSE = '.webp';

// ---------- Trinnenes billeder ----------
// De malede trinbilleder (v22, 27-12-2026): Bo, Rosa og Pip laver selv handlingen. MALET er det ene sted, der siger, hvem der
// har et: står id'et her, viser skærmen grafik/verbum-<id>.webp eller grafik/trin-<id>.webp, ellers den gamle SVG-tegning, så
// en halv samling aldrig giver et hul. Et nyt billede laves med vaerktoej/trin-billede-til-webp.py, og filen skal også stå i
// FILER i sw.js. Tegningerne (tegnetVerbum, tegnetTrin) er stadig reserven og printets 9 mm-ikoner (js/print.js)
export const MALET = {
  verbum: [
    'bage', 'drysse', 'haelde', 'koge', 'maale', 'piske', 'pynte', 'roere', 'rulle', 'skaere', 'smage', 'smuldre', 'stege', 'tage-ud',
    'vaske-haender', 'vente',
  ],
  // «haand» er med vilje ikke her: et malet dyr gør altid noget bestemt, og de 13 trin med den laver hver sit (UI-review v22)
  trin: [
    'drys-over', 'fold-rispapir', 'haeve', 'i-form', 'i-glas', 'i-gryde', 'i-kande', 'i-kop', 'i-pande', 'i-skaal', 'maal-dl', 'maal-vaegt', 'oven-paa',
  ],
};
const MALET_ENDELSE = '.webp';
export const tegnetVerbum = (id) => GRAFIK_MAPPE + 'verbum-' + id + GRAFIK_ENDELSE;
export const tegnetTrin = (id) => GRAFIK_MAPPE + 'trin-' + id + GRAFIK_ENDELSE;
export const grafikVerbum = (id) => (MALET.verbum.includes(id) ? GRAFIK_MAPPE + 'verbum-' + id + MALET_ENDELSE : tegnetVerbum(id));
export const grafikTrin = (id) => (MALET.trin.includes(id) ? GRAFIK_MAPPE + 'trin-' + id + MALET_ENDELSE : tegnetTrin(id));

export const grafikIngrediens = (id) => GRAFIK_MAPPE + 'ing-' + id + GRAFIK_ENDELSE;
export const grafikDyr = (navn) => GRAFIK_MAPPE + 'dyr-' + navn + GRAFIK_ENDELSE;
export const grafikRet = (id) => GRAFIK_MAPPE + 'ret-' + id + GRAFIK_RET_ENDELSE;
// Tre af knapperne genbruger ingrediensernes tegning. De andre har grafik/gruppe-<id>.svg (også chippen «Aftensmad»)
const GRUPPE_BILLEDE = { 'pasta-og-nudler': 'ing-spaghetti', 'groent': 'ing-broccoli', 'broed-og-pizza': 'ing-broed' };
export const grafikGruppe = (id) => GRAFIK_MAPPE + (Object.hasOwn(GRUPPE_BILLEDE, id) ? GRUPPE_BILLEDE[id] : 'gruppe-' + id) + GRAFIK_ENDELSE;
export const GRAFIK_FAERDIG = GRAFIK_MAPPE + 'faerdig' + GRAFIK_ENDELSE;

// Højst så mange ord i en trin-tekst («højst ca. 8 ord»; 9 giver plads til «ca.»).
export const MAKS_ORD = 9;

// Ugeplanen og indkøbslisten (docs/ugeplan-plan.md, afsnit 4). En ret i ugeplanen («tumbi.ugeplan»: true) har på hver
// ingredienslinje en «vare» herfra, og «antal» + «enhed» i en enhed med samme dimension som varens. js/indkoeb.js lægger
// mængderne sammen i varens enhed og runder op til sidst.

// Butikkens afdelinger i den rækkefølge, man går rundt: frosten sidst, så den er kold, når man kommer hjem. «basis» er
// ikke en afdeling, men blokken «Tjek, at I har» (salt, peber, olie og krydderier, som ikke lægges sammen)
export const AFDELINGER = {
  'groent': 'Frugt og grønt',
  'broed': 'Brød',
  'toer': 'Dåser og tørvarer',
  'koel': 'Køl',
  'frost': 'Frost',
  'basis': 'Tjek, at I har',
};

// Enhederne i en opskrifts «enhed»: dimensionen og hvor mange af grundenheden (faktor 1), én er. Kun samme dimension
// kan lægges sammen: «spsk» er rumfang (15 ml), aldrig gram
export const ENHEDER = {
  'g': { dim: 'vaegt', faktor: 1 },
  'kg': { dim: 'vaegt', faktor: 1000 },
  'ml': { dim: 'rumfang', faktor: 1 },
  'dl': { dim: 'rumfang', faktor: 100 },
  'l': { dim: 'rumfang', faktor: 1000 },
  'spsk': { dim: 'rumfang', faktor: 15 },
  'tsk': { dim: 'rumfang', faktor: 5 },
  'stk': { dim: 'stk', faktor: 1 },
  'fed': { dim: 'fed', faktor: 1 },
};

// Indkøbsvarerne. «enhed» er en grundenhed (faktor 1) i den dimension, butikken sælger i: tomatpuré sælges i gram, så en
// opskrift med «2 spsk» skriver 30 g. «ikon» er et af INGREDIENSER. «pakke»: [indhold i varens enhed, ental, flertal]
// giver «2 dåser (800 g)», og en pakke med indholdet 1 giver kun «1 bundt». «basis»: står kun under «Tjek, at I har» uden mængde (og må undlade «antal»). «skjul»: står
// ikke på listen (vand fra hanen). Pakkestørrelserne er almindelige størrelser i danske supermarkeder, ikke én butiks.
// «slags»: 'koed' eller 'fisk' på hver vare med kød eller fisk, også færdige som pølser og tun. Mærkerne vegetar og fisk
// (js/maerker.js) bygger på det, for ikonet siger det ikke altid (chorizo, makrel). Bouillonterningerne er grøntsagsbouillon
export const VARER = {
  // Frugt og grønt
  'loeg': { navn: 'Løg', afd: 'groent', enhed: 'stk', ikon: 'loeg' },
  'hvidloeg': { navn: 'Hvidløg', afd: 'groent', enhed: 'fed', ikon: 'hvidloeg' },
  'gulerod': { navn: 'Gulerødder', afd: 'groent', enhed: 'stk', ikon: 'gulerod' },
  'persille': { navn: 'Persille', afd: 'groent', enhed: 'stk', ikon: 'krydderurt', pakke: [1, 'bundt', 'bundter'] },
  'agurk': { navn: 'Agurk', afd: 'groent', enhed: 'stk', ikon: 'agurk' },
  'smaa-kartofler': { navn: 'Små kartofler', afd: 'groent', enhed: 'g', ikon: 'kartoffel' },
  'revet-gulerod': { navn: 'Revne gulerødder', afd: 'groent', enhed: 'g', ikon: 'gulerod' },
  'snittet-kaal': { navn: 'Snittet kål', afd: 'groent', enhed: 'g', ikon: 'kaal' },
  'peberfrugt': { navn: 'Peberfrugt', afd: 'groent', enhed: 'stk', ikon: 'peberfrugt' },
  'kartofler': { navn: 'Kartofler', afd: 'groent', enhed: 'g', ikon: 'kartoffel' },
  'aebler': { navn: 'Æbler', afd: 'groent', enhed: 'stk', ikon: 'aeble' },
  'porre': { navn: 'Porrer', afd: 'groent', enhed: 'stk', ikon: 'porre' },
  'citron': { navn: 'Citron', afd: 'groent', enhed: 'stk', ikon: 'citron' },
  'icebergsalat': { navn: 'Icebergsalat', afd: 'groent', enhed: 'stk', ikon: 'kaal' },
  'spidskaal': { navn: 'Spidskål', afd: 'groent', enhed: 'g', ikon: 'kaal' },
  'champignon': { navn: 'Champignon', afd: 'groent', enhed: 'g', ikon: 'champignon', pakke: [250, 'bakke', 'bakker'] },
  'cherrytomater': { navn: 'Cherrytomater', afd: 'groent', enhed: 'g', ikon: 'tomat', pakke: [250, 'bakke', 'bakker'] },
  'hvidkaal': { navn: 'Hvidkål', afd: 'groent', enhed: 'g', ikon: 'kaal' },
  'tomater': { navn: 'Tomater', afd: 'groent', enhed: 'stk', ikon: 'tomat' },
  'frisk-spinat': { navn: 'Frisk spinat', afd: 'groent', enhed: 'g', ikon: 'spinat' },
  // De asiatiske retter (v22, 27-12-2026). Frisk broccoli og blomkål bliver sprøde i ovnen, det gør de frosne ikke, så de er
  // egne varer ved siden af «Broccoli» og «Blomkål» fra frost
  'broccoli': { navn: 'Broccoli (frisk)', afd: 'groent', enhed: 'g', ikon: 'broccoli' },
  'blomkaal': { navn: 'Blomkål (frisk)', afd: 'groent', enhed: 'g', ikon: 'blomkaal' },
  'appelsin': { navn: 'Appelsiner', afd: 'groent', enhed: 'stk', ikon: 'appelsin' },
  'mango': { navn: 'Mango', afd: 'groent', enhed: 'stk', ikon: 'mango' },
  // Brød
  'tortillas': { navn: 'Tortillas', afd: 'broed', enhed: 'stk', ikon: 'tortilla' },
  // Egen vare, så indkøbslisten ikke lægger dem sammen med hvide tortillas (fuldkorn i det foldede fladbrød; review 31-10)
  'fuldkornstortillas': { navn: 'Fuldkorns\u00adtortillas', afd: 'broed', enhed: 'stk', ikon: 'tortilla' },
  'rugbroed': { navn: 'Rugbrød', afd: 'broed', enhed: 'g', ikon: 'broed' },
  'toastbroed': { navn: 'Toastbrød', afd: 'broed', enhed: 'g', ikon: 'broed' },
  'naan': { navn: 'Naanbrød', afd: 'broed', enhed: 'g', ikon: 'broed' },
  'burgerboller': { navn: 'Burgerboller (fuldkorn)', afd: 'broed', enhed: 'stk', ikon: 'broed', pakke: [4, 'pose', 'poser'] },
  'grovbroed': { navn: 'Grovbrød', afd: 'broed', enhed: 'g', ikon: 'broed' },
  // Dåser og tørvarer
  'hakkede-tomater': { navn: 'Hakkede tomater', afd: 'toer', enhed: 'g', ikon: 'tomat', pakke: [400, 'dåse', 'dåser'] },
  'passata': { navn: 'Tomatpassata', afd: 'toer', enhed: 'g', ikon: 'tomat', pakke: [500, 'flaske', 'flasker'] },
  'tomatpure': { navn: 'Tomatpuré', afd: 'toer', enhed: 'g', ikon: 'tomatpure', pakke: [140, 'tube', 'tuber'] },
  'spaghetti': { navn: 'Spaghetti', afd: 'toer', enhed: 'g', ikon: 'spaghetti', pakke: [500, 'pakke', 'pakker'] },
  'fuldkornspasta': { navn: 'Fuldkornspasta', afd: 'toer', enhed: 'g', ikon: 'spaghetti', pakke: [500, 'pakke', 'pakker'] },
  // Bløde bindestreger som ved «Grøntsagsblanding»: på 360 px brød e2e 29-10 dem som «Grøntsagsbouil|lon» og «Madlav|ningsfløde»
  'bouillonterninger': { navn: 'Grøntsags\u00adbouillon (terninger)', afd: 'toer', enhed: 'stk', ikon: 'bouillon', pakke: [8, 'pakke', 'pakker'] },
  'tun': { navn: 'Tun i vand', afd: 'toer', enhed: 'g', ikon: 'tun', pakke: [185, 'dåse', 'dåser'], slags: 'fisk' },
  'havregryn': { navn: 'Havregryn', afd: 'toer', enhed: 'g', ikon: 'havregryn', pakke: [1000, 'pose', 'poser'] },
  'penne': { navn: 'Penne', afd: 'toer', enhed: 'g', ikon: 'spaghetti', pakke: [500, 'pakke', 'pakker'] },
  'roede-linser': { navn: 'Røde linser', afd: 'toer', enhed: 'g', ikon: 'linser' },
  'ris': { navn: 'Ris', afd: 'toer', enhed: 'g', ikon: 'ris' },
  // Egen vare, så indkøbslisten ikke lægger dem sammen med hvide ris (fuldkorn efter kostrådene; code review K8, 31-10)
  'brune-ris': { navn: 'Brune ris (fuldkorn)', afd: 'toer', enhed: 'g', ikon: 'ris' },
  // Egen vare til den cremede ostris: grødris bliver cremet, det gør jasminris ikke
  'groedris': { navn: 'Grødris', afd: 'toer', enhed: 'g', ikon: 'ris' },
  'kidneyboenner': { navn: 'Kidneybønner', afd: 'toer', enhed: 'stk', ikon: 'boenner', pakke: [1, 'dåse', 'dåser'] },
  'sorte-boenner': { navn: 'Sorte bønner', afd: 'toer', enhed: 'stk', ikon: 'boenner', pakke: [1, 'dåse', 'dåser'] },
  'majs': { navn: 'Majs', afd: 'toer', enhed: 'stk', ikon: 'majs', pakke: [1, 'dåse', 'dåser'] },
  'tacokrydderi': { navn: 'Tacokrydderi (mildt)', afd: 'toer', enhed: 'stk', ikon: 'krydderurt', pakke: [1, 'pose', 'poser'] },
  'kokosmaelk': { navn: 'Kokosmælk', afd: 'toer', enhed: 'stk', ikon: 'kokosmaelk', pakke: [1, 'dåse', 'dåser'] },
  // Små dåser let kokosmælk til den milde kartoffelkarry: mindre mættet fedt efter kostrådene (review 31-10)
  'let-kokosmaelk': { navn: 'Let kokosmælk', afd: 'toer', enhed: 'ml', ikon: 'kokosmaelk', pakke: [165, 'lille dåse', 'små dåser'] },
  'nudler': { navn: 'Nudler', afd: 'toer', enhed: 'g', ikon: 'spaghetti' },
  'suppehorn': { navn: 'Suppehorn', afd: 'toer', enhed: 'g', ikon: 'spaghetti' },
  'makaroni': { navn: 'Makaroni', afd: 'toer', enhed: 'g', ikon: 'spaghetti' },
  'hvide-boenner-tomat': { navn: 'Hvide bønner i tomat', afd: 'toer', enhed: 'stk', ikon: 'boenner', pakke: [1, 'dåse', 'dåser'] },
  'hvide-boenner': { navn: 'Hvide bønner', afd: 'toer', enhed: 'stk', ikon: 'boenner', pakke: [1, 'dåse', 'dåser'] },
  'mel': { navn: 'Hvedemel', afd: 'toer', enhed: 'g', ikon: 'mel' },
  'rasp': { navn: 'Rasp', afd: 'toer', enhed: 'g', ikon: 'rasp' },
  'makrel-tomat': { navn: 'Makrel i tomat', afd: 'toer', enhed: 'stk', ikon: 'makrel', pakke: [1, 'dåse', 'dåser'], slags: 'fisk' },
  'kikaerter': { navn: 'Kikærter', afd: 'toer', enhed: 'stk', ikon: 'kikaerter', pakke: [1, 'dåse', 'dåser'] },
  'bulgur': { navn: 'Bulgur', afd: 'toer', enhed: 'g', ikon: 'bulgur' },
  'fajitakrydderi': { navn: 'Fajitakrydderi (mildt)', afd: 'toer', enhed: 'stk', ikon: 'krydderurt', pakke: [1, 'pose', 'poser'] },
  'lasagneplader': { navn: 'Lasagneplader (fuldkorn)', afd: 'toer', enhed: 'g', ikon: 'spaghetti', pakke: [500, 'pakke', 'pakker'] },
  'roedbeder': { navn: 'Syltede rødbeder', afd: 'toer', enhed: 'g', ikon: 'roedbede' },
  'ananas': { navn: 'Ananasringe', afd: 'toer', enhed: 'stk', ikon: 'ananas', pakke: [1, 'dåse', 'dåser'] },
  // Små poser à 40 g: den eneste størrelse, Rema 1000 har (discount-tilpasningen 01-11-2026)
  'hoisin': { navn: 'Hoisinsauce', afd: 'toer', enhed: 'g', ikon: 'soja', pakke: [40, 'pose', 'poser'] },
  // v11 (16-11-2026): sesamfrø à 150 g (Rema 1000) til honningkyllingen og risbollerne
  'sesam': { navn: 'Sesamfrø', afd: 'toer', enhed: 'g', ikon: 'kerner', pakke: [150, 'pose', 'poser'] },
  // v22 (27-12-2026): majsstivelsen gør de sur-søde sovser tykke og blanke. Rispapir tælles i ark, uden pakke: antallet i en
  // pakke skifter mellem mærkerne
  'majsstivelse': { navn: 'Majsstivelse (maizena)', afd: 'toer', enhed: 'g', ikon: 'mel', pakke: [400, 'pakke', 'pakker'] },
  'risnudler': { navn: 'Risnudler', afd: 'toer', enhed: 'g', ikon: 'spaghetti', pakke: [200, 'pakke', 'pakker'] },
  'rispapir': { navn: 'Rispapir (ark)', afd: 'toer', enhed: 'stk', ikon: 'rispapir' },
  // Køl
  'hakket-oksekoed': { navn: 'Hakket oksekød', afd: 'koel', enhed: 'g', ikon: 'koed', pakke: [500, 'bakke', 'bakker'], slags: 'koed' },
  // Chorizo i skiver à 80 g (Rema 1000), som chorizo-pastaen bruger fra discount-tilpasningen 01-11-2026
  'chorizo': { navn: 'Chorizo', afd: 'koel', enhed: 'g', ikon: 'chorizo', pakke: [80, 'pakke', 'pakker'], slags: 'koed' },
  'flodeost': { navn: 'Flødeost', afd: 'koel', enhed: 'g', ikon: 'flodeost', pakke: [200, 'bæger', 'bægre'] },
  'madlavningsflode': { navn: 'Madlavnings\u00adfløde', afd: 'koel', enhed: 'ml', ikon: 'flode', pakke: [250, 'bæger', 'bægre'] },
  // Id'et er stadig «parmesan», men retterne bruger den billigere revne hårde ost fra 01-11-2026 (discount-tilpasningen)
  'parmesan': { navn: 'Revet hård ost', afd: 'koel', enhed: 'g', ikon: 'ost', pakke: [100, 'pose', 'poser'] },
  'revet-ost': { navn: 'Revet ost', afd: 'koel', enhed: 'g', ikon: 'ost', pakke: [175, 'pose', 'poser'] },
  'skiveost': { navn: 'Skiveost', afd: 'koel', enhed: 'g', ikon: 'ost' },
  'graesk-yoghurt': { navn: 'Græsk yoghurt', afd: 'koel', enhed: 'g', ikon: 'yoghurt', pakke: [500, 'bæger', 'bægre'] },
  'aeg': { navn: 'Æg', afd: 'koel', enhed: 'stk', ikon: 'aeg', pakke: [10, 'bakke', 'bakker'] },
  'smoer': { navn: 'Smør', afd: 'koel', enhed: 'g', ikon: 'smoer', pakke: [250, 'pakke', 'pakker'] },
  'yoghurt': { navn: 'Yoghurt naturel', afd: 'koel', enhed: 'g', ikon: 'yoghurt', pakke: [1000, 'bæger', 'bægre'] },
  'pizzadej': { navn: 'Pizzadej (rulle)', afd: 'koel', enhed: 'stk', ikon: 'pizzadej', pakke: [1, 'rulle', 'ruller'] },
  'butterdej': { navn: 'Butterdej (rulle)', afd: 'koel', enhed: 'stk', ikon: 'pizzadej', pakke: [1, 'rulle', 'ruller'] },
  'creme-fraiche': { navn: 'Creme fraiche', afd: 'koel', enhed: 'g', ikon: 'yoghurt' },
  'fiskefars': { navn: 'Fiskefars', afd: 'koel', enhed: 'g', ikon: 'koed', slags: 'fisk' },
  'kyllingebryst': { navn: 'Kyllingebryst', afd: 'koel', enhed: 'g', ikon: 'koed', slags: 'koed' },
  'kyllingelaar': { navn: 'Kyllingeoverlår', afd: 'koel', enhed: 'g', ikon: 'koed', slags: 'koed' },
  // Egne varer: lårfileten er uden ben og skind, og underlåret spises med fingrene (v22, 27-12-2026)
  'kyllingelaarfilet': { navn: 'Kyllingelårfilet', afd: 'koel', enhed: 'g', ikon: 'koed', slags: 'koed' },
  'kyllingeunderlaar': { navn: 'Kyllinge\u00adunderlår', afd: 'koel', enhed: 'g', ikon: 'koed', slags: 'koed' },
  'hakket-svinekoed': { navn: 'Hakket svinekød', afd: 'koel', enhed: 'g', ikon: 'koed', slags: 'koed' },
  'svinekoteletter': { navn: 'Svine\u00adkoteletter', afd: 'koel', enhed: 'g', ikon: 'koed', slags: 'koed' },
  'bacon-tern': { navn: 'Bacon i tern', afd: 'koel', enhed: 'g', ikon: 'koed', slags: 'koed' },
  'maelk': { navn: 'Mælk', afd: 'koel', enhed: 'ml', ikon: 'maelk', pakke: [1000, 'karton', 'kartoner'] },
  'hakket-kylling': { navn: 'Hakket kylling', afd: 'koel', enhed: 'g', ikon: 'koed', slags: 'koed' },
  'hakket-oksekoed-groent': { navn: 'Hakket oksekød med grønt', afd: 'koel', enhed: 'g', ikon: 'koed', slags: 'koed' },
  'medister': { navn: 'Medister', afd: 'koel', enhed: 'g', ikon: 'koed', slags: 'koed' },
  'partypoelser': { navn: 'Partypølser', afd: 'koel', enhed: 'g', ikon: 'poelse', slags: 'koed' },
  'kyllingepoelser': { navn: 'Kyllingepølser', afd: 'koel', enhed: 'g', ikon: 'poelse', pakke: [300, 'pakke', 'pakker'], slags: 'koed' },
  'hytteost': { navn: 'Hytteost', afd: 'koel', enhed: 'g', ikon: 'hytteost' },
  'skyr': { navn: 'Skyr naturel', afd: 'koel', enhed: 'g', ikon: 'yoghurt', pakke: [1000, 'bæger', 'bægre'] },
  'skinketern': { navn: 'Skinketern', afd: 'koel', enhed: 'g', ikon: 'skinke', pakke: [150, 'pakke', 'pakker'], slags: 'koed' },
  'gnocchi': { navn: 'Gnocchi', afd: 'koel', enhed: 'g', ikon: 'kartoffel', pakke: [500, 'pakke', 'pakker'] },
  // v11 (16-11-2026): frisk tortellini à 250 g fra kølen. Rema 1000 har kun den med bacon, skinke og ost, så den er kød
  'tortellini': { navn: 'Tortellini', afd: 'koel', enhed: 'g', ikon: 'tortellini', pakke: [250, 'pakke', 'pakker'], slags: 'koed' },
  // Færdig at spise, men «laks» i ingredienslinjen kræver ikonet «koed» og en håndvask. Uden pakke: 100 og 125 g findes
  'varmroeget-laks': { navn: 'Varmrøget laks', afd: 'koel', enhed: 'g', ikon: 'koed', slags: 'fisk' },
  // Frost. Uden pakke: posernes størrelse skifter mellem butikkerne, så listen viser gram
  'aerter': { navn: 'Ærter', afd: 'frost', enhed: 'g', ikon: 'aerter' },
  'broccoliblanding': { navn: 'Broccoli', afd: 'frost', enhed: 'g', ikon: 'broccoli' },
  'suppeurter': { navn: 'Suppeurter', afd: 'frost', enhed: 'g', ikon: 'gulerod' },
  // Den bløde bindestreg deler ordet mellem «Grøntsags» og «blanding»: på 360 px brød det som «Grøntsagsblan|ding»
  // (UI-review 27-10). Den fjernes i tekstudgaven (tekst() i js/indkoeb.js)
  'groentsagsblanding': { navn: 'Grøntsags\u00adblanding (uden bønner)', afd: 'frost', enhed: 'g', ikon: 'aerter' },
  'hakket-spinat': { navn: 'Hakket spinat', afd: 'frost', enhed: 'g', ikon: 'spinat' },
  'helbladet-spinat': { navn: 'Helbladet spinat', afd: 'frost', enhed: 'g', ikon: 'spinat' },
  'aerter-gulerod': { navn: 'Ærter og gulerødder', afd: 'frost', enhed: 'g', ikon: 'aerter' },
  'blomkaalsblanding': { navn: 'Blomkål', afd: 'frost', enhed: 'g', ikon: 'blomkaal' },
  'rodfrugter': { navn: 'Rodfrugter', afd: 'frost', enhed: 'g', ikon: 'gulerod' },
  'kartoffelbaade': { navn: 'Kartoffelbåde', afd: 'frost', enhed: 'g', ikon: 'kartoffel' },
  'fiskepinde': { navn: 'Fiskepinde', afd: 'frost', enhed: 'g', ikon: 'koed', slags: 'fisk' },
  'wokblanding': { navn: 'Wokblanding (uden bønner)', afd: 'frost', enhed: 'g', ikon: 'broccoli' },
  'groenne-boenner': { navn: 'Grønne bønner', afd: 'frost', enhed: 'g', ikon: 'boenner' },
  'koedboller': { navn: 'Kødboller (færdige)', afd: 'frost', enhed: 'g', ikon: 'koed', slags: 'koed' },
  'rosenkaal': { navn: 'Rosenkål', afd: 'frost', enhed: 'g', ikon: 'kaal' },
  'kartoffelskiver': { navn: 'Kartoffelskiver', afd: 'frost', enhed: 'g', ikon: 'kartoffel' },
  'fiskefileter': { navn: 'Hvide fiskefileter', afd: 'frost', enhed: 'g', ikon: 'koed', slags: 'fisk' },
  'laksefileter': { navn: 'Laksefileter', afd: 'frost', enhed: 'g', ikon: 'koed', slags: 'fisk' },
  'gyoza': { navn: 'Gyoza med kylling', afd: 'frost', enhed: 'g', ikon: 'gyoza', slags: 'koed' },
  // Kogte og pillede. «koed» er rå fisk i reglerne, så retten har en håndvask, og skærmen viser rejer (KOED_BILLEDER)
  'rejer': { navn: 'Rejer (kogte, pillede)', afd: 'frost', enhed: 'g', ikon: 'koed', slags: 'fisk' },
  // Tjek, at I har
  'salt': { navn: 'Salt', afd: 'basis', enhed: 'g', ikon: 'salt', basis: true },
  'peber': { navn: 'Peber', afd: 'basis', enhed: 'g', ikon: 'peber', basis: true },
  'olie': { navn: 'Olie', afd: 'basis', enhed: 'ml', ikon: 'olie', basis: true },
  'oregano': { navn: 'Tørret oregano', afd: 'basis', enhed: 'ml', ikon: 'krydderurt', basis: true },
  'hvidloegspulver': { navn: 'Hvidløgspulver', afd: 'basis', enhed: 'ml', ikon: 'hvidloeg', basis: true },
  'paprika': { navn: 'Paprika', afd: 'basis', enhed: 'ml', ikon: 'krydderurt', basis: true },
  'spidskommen': { navn: 'Stødt spidskommen', afd: 'basis', enhed: 'ml', ikon: 'krydderurt', basis: true },
  'karry': { navn: 'Karry (mild)', afd: 'basis', enhed: 'ml', ikon: 'krydderi', basis: true },
  'soja': { navn: 'Soja', afd: 'basis', enhed: 'ml', ikon: 'soja', basis: true },
  'honning': { navn: 'Honning', afd: 'basis', enhed: 'ml', ikon: 'honning', basis: true },
  'eddike': { navn: 'Eddike', afd: 'basis', enhed: 'ml', ikon: 'eddike', basis: true },
  'ketchup': { navn: 'Ketchup', afd: 'basis', enhed: 'ml', ikon: 'ketchup', basis: true },
  'mayonnaise': { navn: 'Mayonnaise', afd: 'basis', enhed: 'ml', ikon: 'mayonnaise', basis: true },
  'ribsgele': { navn: 'Ribsgelé', afd: 'basis', enhed: 'ml', ikon: 'syltetoej', basis: true },
  'bagepulver': { navn: 'Bagepulver', afd: 'basis', enhed: 'ml', ikon: 'bagepulver', basis: true },
  'vand': { navn: 'Vand', afd: 'basis', enhed: 'ml', ikon: 'vand', basis: true, skjul: true },
};
