// trinfejl.js — finder trin, hvor tekst, symboler, billede og ingrediensliste ikke passer sammen. Kør:
//   node vaerktoej/trinfejl.js                 en oversigt: antal pr. slags
//   node vaerktoej/trinfejl.js <id> [<id> …]   alle fund i de retter
//   node vaerktoej/trinfejl.js --rapport <fil> hele listen som Markdown
// Det er et læsehjælpemiddel: det går efter ord, så hvert fund skal læses af et menneske. Kun tre slags er sikre nok til en
// test (test/test-trinfejl.js): et æg, der slås ud, et kar, teksten selv nævner, og en vare, der vejes (billedForslag).
// Ren bortset fra kørslen nederst: tjekRet(json) får opskriften og svarer med [{ slags, trin, besked }]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RAA_IKONER } from '../js/katalog.js';
import { medMereGroent } from '../js/groent.js';
import { laesMaengde, forkertKoed } from './brug-regler.js';

const ROD = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const SLAGS = {
  'ikke-i-retten': 'Trinnets tekst nævner en ingrediens, der ikke er på ingredienslisten',
  'ikke-i-retten-note': 'Noten nævner en ingrediens, der ikke er på ingredienslisten',
  'aldrig-brugt': 'En ingrediens på listen bruges aldrig i et trin (hverken tekst, note eller symbol)',
  'aldrig-naevnt': 'En ingrediens vises kun som symbol på et trin og nævnes aldrig i tekst eller note',
  'billede': 'Billedet viser noget andet end teksten',
  'symbol-for-meget': 'Trinnet viser et symbol, som hverken tekst eller note nævner',
  'symbol-mangler': 'Teksten nævner en ingrediens, som trinnets symboler ikke viser',
  'maengde': 'Mængderne i trinene passer ikke til ingredienslisten',
};

// ---------- Ordene ----------

// En ingrediens: [navn, ordene i trinnene, ordene på ingredienslisten]. Begge er hele ord med de bøjninger, der bruges
// (\p{L}, så æ, ø og å er bogstaver). Uden det tredje led er ordene de samme begge steder
const ORD = [
  ['æg', 'æg|ægget|æggene|ægge(?:blomme|hvide)\\p{L}*'],
  ['vaniljesukker', 'vaniljesukker(?:et)?'],
  ['sukker', 'sukker(?:et)?|rørsukker(?:et)?', '\\p{L}*sukker|brun farin|sukkerperler'],
  ['brun farin', 'farin(?:en)?'],
  ['flormelis', 'flormelis(?:sen|en)?'],
  ['kokosmel', 'kokosmel(?:et)?', 'kokosmel|kokos'],
  ['mel', 'mel|melet|(?:hvede|grahams|rug|fuldkornshvede|durum)mel(?:et)?', '(?!kokos)\\p{L}*mel|melede'],
  ['hjortetakssalt', 'hjortetakssalt(?:et)?'],
  ['potaske', 'potaske[n]?'],
  ['natron', 'natron(?:en)?'],
  ['bagepulver', 'bagepulver(?:et)?'],
  ['salt', 'salt(?:et)?|flagesalt(?:et)?', 'salt|flagesalt'],
  ['peber', 'peber(?:et)?', 'peber|peberkorn'],
  ['kokosmælk', 'kokosmælk(?:en)?'],
  ['mælk', 'mælk(?:en)?|(?:let|sød|mini)mælk(?:en)?', '\\p{L}*mælk'],
  ['smør', 'smørret|(?<=[\\p{L}\\d,½] )smør(?! (?:den|det|dem|et|lidt|\\p{L}+(?:en|et|ne)))', 'smør'],
  ['olie', '(?:oliven|raps)?olien?', '\\p{L}*olie'],
  ['gær', 'gær(?:en)?'],
  ['kylling', 'kylling(?:en|e\\p{L}+)?', 'kylling\\p{L}*'],
  ['kød', '(?:okse|grise|svine|kalve)?kød(?:et)?', '\\p{L}*kød|fars|\\p{L}+fars|kylling\\p{L}*|\\p{L}*flæsk\\p{L}*|andebryst|hamburgerryg|svinekoteletter|kødboller|medister'],
  ['laks', 'laks(?:en)?|laksefilet\\p{L}*', 'laks\\p{L}*|lakseportioner'],
  ['torsk', 'torsk(?:en)?', 'torsk\\p{L}*|\\p{L}*fiskefileter'],
  ['fisk', 'fisk(?:en|ene)?|fiskefilet\\p{L}*|fiskepind\\p{L}*', '\\p{L}*fisk\\p{L}*|laks\\p{L}*|torsk\\p{L}*|tun|makrel|lakseportioner'],
  ['rejer', 'rejer(?:ne)?', '\\p{L}*rejer'],
  ['bacon', 'bacon(?:en|tern\\p{L}*)?', 'bacon\\p{L}*'],
  ['skinke', 'skinken?|skinketern(?:ene)?', 'skinke\\p{L}*|hamburgerryg'],
  ['spegepølse', 'spegepølsen?'],
  ['chorizo', 'chorizoen?', 'chorizo'],
  ['pølser', 'pølser(?:ne)?|pølsen?|cocktailpølser(?:ne)?', '\\p{L}*pølser?|medister'],
  ['tun', 'tun(?:en)?'],
  ['makrel', 'makrel(?:len)?'],
  ['leverpostej', '(?:lever)?postej(?:en|er|erne)?', 'leverpostej'],
  ['hvidløgspulver', 'hvidløgspulver(?:et)?'],
  ['hvidløg', 'hvidløg(?:et|ene)?|hvidløgsfed', 'hvidløg|hvidløgspulver|hvidløgsdressing'],
  ['purløg', 'purløg(?:et)?'],
  ['løg', '(?:rød)?løg(?:et|ene)?', 'løg|rødløg|løgpulver|suppeurter|grøntsagsblanding'],
  ['gulerod', 'gulerod(?:en)?|gulerødder(?:ne)?', 'gulerod|gulerødder|suppeurter|grøntsagsblanding'],
  ['tomatpuré', 'tomatpuré(?:en)?', 'tomatpuré|pizzasauce'],
  ['passata', '(?:tomat)?passata(?:en)?', 'tomatpassata|passata'],
  ['tomat', '(?:cherry)?tomat(?:en|er|erne)?', '\\p{L}*tomat\\p{L}*'],
  ['persille', 'persille(?:n|blad\\p{L}*)?', 'persille\\p{L}*'],
  ['basilikum', 'basilikum(?:men|blad\\p{L}*)?', 'basilikum'],
  ['dild', 'dild(?:en)?'],
  ['mynte', 'mynten?|mynteblad\\p{L}*', 'mynte'],
  ['timian', 'timian(?:en)?'],
  ['oregano', 'oregano(?:en)?'],
  ['rosmarin', 'rosmarin(?:en)?'],
  ['koriander', 'koriander(?:en)?'],
  ['laurbærblad', 'laurbærblad\\p{L}*'],
  ['karry', 'karry(?:en)?'],
  ['paprika', 'paprika(?:en)?'],
  ['spidskommen', 'spidskommen(?:en)?'],
  ['kanelstang', 'kanelstænger(?:ne)?|kanelstang(?:en)?', 'kanelst(?:ang|ænger)'],
  ['kanel', 'kanel(?:en)?|kanelsukker(?:et)?', 'kanel|kanelst(?:ang|ænger)'],
  ['kardemomme', 'kardemommen?'],
  ['nelliker', 'nellike(?:n|r|rne)?'],
  ['ingefær', 'ingefær(?:en)?'],
  ['muskat', 'muskat(?:nød)?(?:den)?', 'muskat|muskatnød'],
  ['allehånde', 'allehånde'],
  ['nudler', 'nudler(?:ne)?', '\\p{L}*nudler'],
  ['lasagneplader', 'lasagneplader(?:ne)?', '\\p{L}*lasagneplader'],
  ['makaroni', 'makaroni(?:en)?', 'makaroni|\\p{L}*pasta|penne|suppehorn'],
  ['spaghetti', 'spaghetti(?:en)?', '\\p{L}*spaghetti'],
  ['pasta', 'pasta(?:en)?|penne', '\\p{L}*pasta|penne|\\p{L}*spaghetti|makaroni|tortellini|gnocchi|\\p{L}*lasagneplader|suppehorn|\\p{L}*nudler'],
  ['gnocchi', 'gnocchi(?:erne)?'],
  ['tortellini', 'tortellini(?:en|erne)?'],
  ['flødeost', 'flødeost(?:en)?'],
  ['hytteost', 'hytteost(?:en)?'],
  ['mozzarella', 'mozzarella(?:en|erne)?', 'mozzarella\\p{L}*|\\p{L}*ost'],
  ['parmesan', 'parmesan(?:en)?', 'parmesan|\\p{L}*ost'],
  ['ost', 'ost(?:en)?', '\\p{L}*ost|mozzarella\\p{L}*|parmesan|cheddar'],
  ['fløde', '(?:madlavnings|piske)?flød(?:e|en|eskum|eskummet)', '\\p{L}*fløde'],
  ['creme fraiche', 'creme fraichen?|cremefraichen?', 'creme fraiche'],
  ['yoghurt', 'yoghurt(?:en)?', 'yoghurt|skyr'],
  ['skyr', 'skyr(?:en)?', 'skyr|yoghurt'],
  ['bouillon', 'bouillon(?:en)?|bouillonterning(?:en|er|erne)?', '\\p{L}*bouillon\\p{L}*|\\p{L}*fond'],
  ['havregryn', 'havregryn(?:ene)?'],
  ['ribsgelé', 'ribsgelé(?:en)?'],
  ['syltetøj', '(?:hindbær)?syltetøj(?:et)?', '\\p{L}*syltetøj|\\p{L}*marmelade|ribsgelé'],
  ['kartofler', 'kartof(?:fel|len|ler|lerne|fel\\p{L}+)', 'kartof\\p{L}*'],
  ['rugbrød', 'rugbrød(?:et)?', 'rugbrød'],
  ['brød', 'brød(?:et|ene)?', '\\p{L}*brød|flutes|\\p{L}*boller|tortillas|\\p{L}*tortillas'],
  ['chokoladeknapper', 'chokoladeknap(?:per|perne)?'],
  ['chokolade', '(?:mælke|mørk )?chokolade(?:n|stykker\\p{L}*)?', '\\p{L}*chokolade\\p{L}*'],
  ['kakao', 'kakao(?:en)?'],
  ['rasp', 'rasp(?:en)?'],
  ['sesam', 'sesam(?:frø(?:ene)?)?', 'sesamfrø'],
  ['pizzadej', 'pizzadej(?:en)?'],
  ['ketchup', 'ketchup(?:pen)?'],
  ['oliven', 'oliven(?:en|er|erne|skive\\p{L}*)?', 'oliven'],
  ['majs', 'majs(?:en|ene)?'],
  ['peberfrugt', 'peberfrugt(?:en|er|erne)?', 'peberfrugt(?:er)?'],
  ['spinat', 'spinat(?:en|klump\\p{L}*)?', 'spinat'],
  ['ærter', 'ærter(?:ne)?', 'ærter|grøntsagsblanding'],
  ['broccoli', 'broccoli(?:en)?', 'broccoli|grøntsagsblanding|wokblanding'],
  ['linser', 'linser(?:ne)?'],
  ['bønner', '(?:kidney|butter)?bønner(?:ne)?|butterbeans', '\\p{L}*bønner|butterbeans'],
  ['kikærter', 'kikærter(?:ne)?'],
  ['risengrød', 'risengrød(?:en)?', 'risengrød|grødris'],
  ['ris', 'ris|risene', '\\p{L}*ris|risengrød'],
  ['tortilla', 'tortilla(?:s|en|er|erne|sene)?', '\\p{L}*tortillas'],
  ['agurk', 'agurk(?:en|er|erne)?', 'agurk'],
  ['blomkål', 'blomkål(?:en)?', 'blomkål|grøntsagsblanding'],
  ['rosenkål', 'rosenkål(?:en|ene)?'],
  ['grønkål', 'grønkål(?:en)?'],
  ['rødkål', 'rødkål(?:en)?'],
  ['kål', '(?:hvid|spids)?kål(?:en)?', '\\p{L}*kål'],
  ['salat', '(?:iceberg)?salat(?:en|blad\\p{L}*)?', '\\p{L}*salat\\p{L}*|kål|\\p{L}*kål'],
  ['soja', 'soja(?:en|sovs|sauce)?', 'soja\\p{L}*'],
  ['honning', 'honning(?:en)?'],
  ['bulgur', 'bulgur(?:en)?'],
  ['æblemost', 'æblemost(?:en)?'],
  ['æble', 'æble(?:t|r|rne|skive\\p{L}*|båd\\p{L}*|tern\\p{L}*)?', '\\p{L}*æble\\p{L}*'],
  ['rødbede', 'rødbede(?:n|r|rne)?', 'rødbeder?'],
  ['porre', 'porre(?:n|r|rne)?', 'porrer?|suppeurter'],
  ['gyoza', 'gyoza(?:en|er|erne)?', 'gyoza'],
  ['mayonnaise', 'mayonnaisen?', 'mayonnaise'],
  ['citron', 'citron(?:en|er|erne|saft|saften|skal|skallen|båd\\p{L}*)?', 'citron\\p{L}*'],
  ['lime', 'lime(?:n|ne|saft|saften)?', 'lime'],
  ['ananas', 'ananas(?:sen|ring\\p{L}*|juice)?', 'ananas\\p{L}*'],
  ['champignon', 'champignon(?:en|er|erne|ene)?', 'champignon'],
  ['jordbær', 'jordbær(?:ret|rene)?'],
  ['blåbær', 'blåbær(?:rene)?'],
  ['hindbær', 'hindbær(?:rene)?', 'hindbær\\p{L}*'],
  ['bær', 'bær|bærrene', '\\p{L}*bær\\p{L}*'],
  ['marcipan', 'marcipan(?:en)?'],
  ['mandler', 'mandler(?:ne)?', 'mandler'],
  ['sirup', 'sirup(?:pen)?'],
  ['appelsin', 'appelsin(?:en|er|erne|saft|saften|juice|juicen|skal|skallen|båd\\p{L}*)?', 'appelsin\\p{L}*'],
  ['rosiner', 'rosiner(?:ne)?'],
  ['krymmel', '(?:jule)?krym(?:mel|let|len|mlen)', '\\p{L}*krymmel|sukkerperler|sukkerkugler'],
  ['pebernødder', 'pebernød(?:der|derne|den)?', 'pebernødder'],
  ['nødder', '(?:val|hassel)?nød(?:der|derne|den)?', '(?!peber)\\p{L}*nødder|mandler'],
  ['eddike', '\\p{L}*eddiken?', '\\p{L}*eddike|balsamico'],
  ['isterninger', 'isterning(?:er|erne)?', 'isterninger'],
  ['banan', 'banan(?:en|er|erne)?', 'banan(?:er)?'],
  ['småkager', 'småkager(?:ne)?', '\\p{L}*kager|cookies|\\p{L}*kiks|makroner'],
  ['selleri', 'selleri(?:en)?|bladselleri(?:en)?', 'bladselleri|selleri|suppeurter'],
  ['asparges', 'asparges(?:ene)?', 'asparges\\p{L}*|aspargessnitter'],
  ['sennep', 'sennep(?:pen)?'],
  ['mango', 'mango(?:en)?'],
  ['kiwi', 'kiwi(?:en|er|erne)?', 'kiwi(?:er)?'],
  ['vandmelon', '(?:vand)?melon(?:en)?', 'vandmelon'],
  ['avocado', 'avocado(?:en|er|erne)?', 'avocado(?:er)?'],
  ['fersken', 'fersken(?:en)?|ferskner(?:ne)?', 'fersken|ferskner'],
  ['blommer', 'blommer(?:ne)?', 'blommer|æg'],
  ['pære', 'pære(?:n|r|rne)?', 'pærer?'],
  ['danskvand', 'danskvand(?:en)?'],
  ['saft', 'hyldeblomstsaft(?:en)?|solbærsaft(?:en)?', '\\p{L}*saft'],
  ['karamelsauce', 'karamelsaucen?'],
  ['skumfiduser', 'skumfidus(?:en|er|erne)?', 'skumfiduser'],
  ['konditorfarve', 'konditorfarven?'],
  ['rispapir', 'rispapir(?:et)?'],
  ['suppeurter', 'suppeurter(?:ne)?'],
  ['squash', 'squash(?:en)?'],
  ['butterdej', 'butterdej(?:en)?'],
  ['naanbrød', 'naanbrød(?:et|ene)?'],
  ['sød chilisauce', 'sød chilisauce'],
  ['vand', 'vand(?:et)?|\\p{L}+vand(?:et)?', '\\p{L}*vand'],
];
// Vand kommer fra hanen, så det må nævnes uden at stå på listen. Ordet er her kun, for at en vandlinje tæller som brugt
const FRI = new Set(['vand']);
const hel = (kilde) => new RegExp('(?<!\\p{L})(?:' + kilde + ')(?!\\p{L})', 'u');
const MAD = ORD.map(([navn, trin, liste]) => ({ navn, trin: hel(trin), liste: hel(liste || trin) }));

// Ord, der ligner en ingrediens, men er noget andet (fjernes, før der ledes)
const IKKE_MAD = /[Ff]isk (?:kerner|skaller|laurbær)\p{L}*|er salte?(?!\p{L})|salte? nok|kartoffelmoser\p{L}*|kartoffelskræller\p{L}*|smørebræt|peberkorn|æggekop\p{L}*|æggeskal\p{L}*|æggeur\p{L}*|saltet vand|usaltet|smørekniv\p{L}*|smørepind\p{L}*|kødben|brødkniv\p{L}*|kødhammer|isbakke\p{L}*|løg-|melblanding\p{L}*|brød-? og/gu;
const rens = (t) => String(t || '').normalize('NFC').replace(/\u00ad/g, '').replace(IKKE_MAD, ' ');
const smaat = (t) => t.replace(/^\p{Lu}/u, (c) => c.toLowerCase());
// «Smør» forrest i en sætning er verbet, så kun sætningens andre ord gøres små
const saetninger = (t) => rens(t).split(/(?<=[.!?:])\s+/u).filter(Boolean);
const naevnt = (t) => { const s = saetninger(t).map((x) => (/^Smør /u.test(x) ? x : smaat(x))).join(' '); return MAD.filter((m) => m.trin.test(s)); };
// Kun et forslag, en advarsel eller en allergen, ikke noget, der kommer i nu
const VALGFRI = /(?<!\p{L})(?:fx|evt\.?|eventuelt|eller|ellers|uden|ikke|ingen|aldrig|hvis|server\p{L}*|smag\p{L}*|allergener?|indeholde[rt]?|spor|tjek|i stedet|også godt|som|ligner|passer|kan også|gerne|mangler|erstat\p{L}*|vælg|størrelse|bliver til|om vinteren|om sommeren)(?!\p{L})/iu;

// ---------- Billederne ----------

// Karret, som teksten siger, at det kommer ned i eller hen på: «i en stor skål», «i den kolde gryde», «på tallerkenen»
const ORD_IMELLEM = '(?:(?:en|et|den|det|de|hver|hvert|sin|sit|jeres|to|fire|anden|andet|første|sidste|samme|lille|små|stor|store|stort|dyb|dybt|dybe|kold|kolde|ren|rene|varm|varme|mellemstor|ovnfast|smurt|smurte|høj|bred|tør|tørre) )*';
const KAR = [
  ['i-skaal', 'i', 'skål(?:en|e|ene)?|røreskål(?:en)?'],
  ['i-gryde', 'i', '(?:kartoffel|suppe)?gryden?'],
  ['i-pande', 'i|på', '(?:sauter|stege|wok)?panden?'],
  ['i-kande', 'i', '(?:blender)?kanden?|blenderen?'],
  ['i-glas', 'i', 'glas|glasset|glassene'],
  ['i-form', 'i', 'fad|fadet|form(?:en)?|bradepanden?|brødform(?:en)?|springform(?:en)?'],
  ['paa-plade', 'på', '(?:bage)?plade(?:n|r|rne)?'],
  ['paa-tallerken', 'på', 'tallerken(?:en|er|erne)?|tallerkner(?:ne)?'],
].map(([id, forhold, kar]) => ({ id, re: new RegExp('(?<!\\p{L})(?:' + forhold + ') ' + ORD_IMELLEM + '(?:' + kar + ')(?!\\p{L})', 'gu') }));

// Karret i teksten, når der er præcis ét. «Hæld mælken fra kanden i skålen»: «fra kanden» er ikke et mål, så det tæller ikke
export function karIText(tekst) {
  const t = rens(tekst).toLowerCase();
  const fund = KAR.filter((k) => [...t.matchAll(k.re)].length);
  return fund.length === 1 ? fund[0].id : null;
}

// Verber, hvis billede viser én bestemt vare, også når trinnet handler om en anden: mælk fra en kande i en skål (haelde), ost
// på en pizza (drysse), en oliven på et brød (pynte) og et litermål (maale)
const FAST_BILLEDE = { haelde: 'mælk, der hældes fra en kande i en skål', drysse: 'ost på en pizza', pynte: 'en oliven, der lægges på et brød', maale: 'et litermål med dej i' };
const FRA = /(?<!\p{L})(?:vandet|lagen|saften|olien|fedtet) (?:fra|af)(?!\p{L})/iu; // hældes væk, ikke i
const RIST = /(?<!\p{L})(?:op|ud) (?:på|af)(?!\p{L})/iu;

// Det billede (TRINBILLEDER), som teksten selv entydigt siger, eller null. Bruges til rettelserne og af testen. Med retten
// (json) er svaret også null, når karret ville vise en bakke hakkekød for fx laks (forkertKoed i vaerktoej/brug-regler.js)
export function billedForslag(s, json = null) {
  const st = (s && s.tumbi) || {};
  if (!Object.hasOwn(FAST_BILLEDE, st.verbum)) return null;
  const ikoner = Array.isArray(st.brug) && st.brug.length ? null : (Array.isArray(st.ikoner) ? st.ikoner : []);
  const tekst = String(s.text);
  if (FRA.test(tekst)) return null;
  if (st.verbum === 'drysse' && ikoner && ikoner.length && /(?<!\p{L})(?:på|over) maden(?!\p{L})/u.test(tekst)) return 'drys-over';
  if (st.verbum === 'haelde' && /^Slå (?:(?:de )?\d+ |et |to |tre )?æg(?:get|gene)?(?!\p{L})/u.test(tekst)) return 'aeg-slaa';
  if (ikoner && !ikoner.length) return null; // et kar uden noget på vej ned viser verbets billede
  if (st.verbum === 'maale' && /^Mål (?:de )?\d+ g(?!\p{L})/u.test(tekst)) return 'maal-vaegt';
  const kar = karIText(tekst);
  if (!kar || (RIST.test(tekst) && kar !== 'paa-plade')) return null;
  // Krydderi og isterninger drysset i en kande eller et glas venter på ejerens valg (CLAUDE.md, «Billedet til drysse»)
  if (st.verbum === 'drysse' && (kar === 'i-kande' || kar === 'i-glas')) return null;
  if (json && forkertKoed(json, st)) return null;
  return kar;
}

// ---------- Mængderne ----------

const TAL = '(?:\\d+(?:,\\d+)?|\\d*[½¼¾])';
const ENHED = '(?:g|kg|dl|ml|cl|l|tsk|spsk|knivspids(?:er)?|fed|dåser?|poser?|pakker?|skiver?|glas|plader?)';
const MAENGDE = new RegExp('(?<![\\p{L}\\d,½¼¾-])(' + TAL + ')(?: (' + ENHED + '))?((?: \\p{L}+){1,3})', 'gu');

// Mængderne med ingrediensens navn i ét trin (tekst og note): Map navn → [{ slags, antal, tekst }]
function maengderI(tekst) {
  const ud = new Map();
  for (const m of rens(tekst).matchAll(MAENGDE)) {
    const ord = m[3].trim().split(' ');
    // Det første ord, der er en ingrediens («1 tsk tørret oregano»). «2 dl af mælken» og «1 fed hvidløg» fanges også
    let hit = null;
    for (let k = 1; k <= ord.length && !hit; k++) hit = MAD.find((x) => x.trin.test(' ' + ord.slice(0, k).join(' '))) || null;
    if (!hit) continue;
    const v = laesMaengde(m[1] + (m[2] ? ' ' + m[2] : ''));
    // «2 skiver på hver bolle» er pr. stk., ikke i alt
    if (v && !/^[^.,:]*(?<!\p{L})(?:hver|hvert|pr\.)(?!\p{L})/u.test(rens(tekst).slice(m.index))) ud.set(hit.navn, [...(ud.get(hit.navn) || []), { ...v, tekst: (m[1] + (m[2] ? ' ' + m[2] : '')) }]);
  }
  return ud;
}

const GRUND = { vægt: 'g', rumfang: 'ml' };
// Ordet er det, handlingen handler om, ikke stedet: «Smuldr smørret ud i melet» handler om smørret. Alt efter det første
// forholdsord («over kyllingen», «til pastaen», «med soja») er stedet
const STED = /(?<!\p{L})(?:over|på|i|til|fra|af|med|ved|om|under|mellem|langs|mens|oven|ind|ud|op|ned|sammen)(?!\p{L}).*$/iu;
const vis = (slags, antal) => String(Math.round(antal * 100) / 100).replace('.', ',') + ' ' + (GRUND[slags] || slags);

function maengdeFund(linjer, trin) {
  const fund = [];
  const pr = trin.map((s) => maengderI(s.text + ' ' + (s.tumbi.note || '')));
  for (const m of MAD) {
    if (FRI.has(m.navn)) continue;
    const mine = linjer.filter((l) => l.foerst === m);
    // En linje med to mængder («½ tsk hjortetakssalt (eller 1 tsk bagepulver)») kan ikke lægges sammen
    if (mine.some((l) => /\(eller |[½¼¾\d] \p{L}+ .*eller [\d½¼¾]/u.test(l.tekst))) continue;
    if (!mine.length) continue;
    const steder = pr.flatMap((p, k) => (p.get(m.navn) || []).map((v) => ({ ...v, nr: k + 1 })));
    if (!steder.length) continue;
    // Også den del, der står inde i en anden linje: «3 l vand og 1 tsk salt til pastaen» har 1 tsk salt
    const inde = linjer.filter((l) => l.foerst !== m).flatMap((l) => maengderI(l.tekst).get(m.navn) || []);
    const mg = [...mine.map((l) => laesMaengde(l.maengde)), ...inde].filter(Boolean);
    if (mg.length !== mine.length + inde.length || new Set([...mg, ...steder].map((v) => v.slags)).size !== 1) continue;
    const slags = mg[0].slags;
    const ialt = mg.reduce((a, v) => a + v.antal, 0);
    // Det samme tal i tekst og note på ét trin er én mængde
    const set = [...new Map(steder.map((v) => [v.nr + '|' + v.antal, v])).values()];
    const sum = set.reduce((a, v) => a + v.antal, 0);
    const uden = trin.some((s, k) => !pr[k].has(m.navn) && m.trin.test(smaat(rens(s.text))));
    const enkelt = set.every((v) => mg.some((x) => Math.abs(x.antal - v.antal) <= x.antal * 0.02) || Math.abs(v.antal - ialt) <= ialt * 0.02);
    const hvor = set.map((v) => v.tekst + ' (trin ' + v.nr + ')').join(' + ');
    if (sum > ialt * 1.02 && !enkelt) fund.push({ slags: 'maengde', trin: set.at(-1).nr, besked: m.navn + ': ' + hvor + ' er ' + vis(slags, sum) + ', men listen har ' + vis(slags, ialt) });
    else if (sum < ialt * 0.98 && !uden) fund.push({ slags: 'maengde', trin: set[0].nr, besked: m.navn + ': kun ' + hvor + ' er nævnt, men listen har ' + vis(slags, ialt) });
  }
  return fund;
}

// ---------- Hele retten ----------

// Ord i teksten, der dækker flere ting på én gang, så et symbol uden sit eget ord er i orden
const SAMLEORD = /(?<!\p{L})(?:dej\p{L}*|fars\p{L}*|fyld\p{L}*|krydderi\p{L}*|kryddersmør\p{L}*|grønt\p{L}*|det hele|resten|sovs\p{L}*|sauce\p{L}*|suppe\p{L}*|dressing\p{L}*|marinade\p{L}*|glasur\p{L}*|creme\p{L}*|frosting\p{L}*|mos(?:en)?|blanding\p{L}*|pynt\p{L}*|frugt\p{L}*|alt|dem|den|det|bøf\p{L}*|frikadelle\p{L}*|bolle\p{L}*|kage\p{L}*|kugle\p{L}*|juice\p{L}*|pakke\p{L}*|pande\p{L}*|smoothie\p{L}*|te(?:en|poser\p{L}*)?|vand\p{L}*|is(?:en)?|skiver\p{L}*|stykker\p{L}*|tern\p{L}*)(?!\p{L})/iu;

// Linjens egen vare: det ord, der står først («3 l vand og 1 tsk salt til pastaen» er vand), og det længste af dem
const foersteOrd = (t) => MAD.map((m) => ({ m, x: m.liste.exec(t) })).filter((o) => o.x)
  .sort((a, b) => a.x.index - b.x.index || b.x[0].length - a.x[0].length || b.m.navn.length - a.m.navn.length).map((o) => o.m)[0] || null;

export function tjekRet(json) {
  const ekstra = json.tumbi.ingredienser || [];
  const linjer = json.recipeIngredient.map((tekst, i) => {
    const t = smaat(rens(tekst));
    return { i, tekst, ikon: (ekstra[i] || {}).ikon, maengde: (ekstra[i] || {}).maengde || '', ord: MAD.filter((m) => m.liste.test(t)), foerst: foersteOrd(t) };
  });
  const trin = json.recipeInstructions.map((s) => ({ text: s.text, tumbi: s.tumbi || {} }));
  // Det, retten hedder («Pebernødder», «Rug-pitabrød»), og det, der står på listen med symbolet for kød, er også i retten
  const iRetten = new Set([...linjer.flatMap((l) => l.ord), ...MAD.filter((m) => m.trin.test(smaat(rens(json.name))) || rens(json.name).toLowerCase().includes(m.navn) || FRI.has(m.navn))]);
  if (linjer.some((l) => l.ikon === 'koed')) iRetten.add(MAD.find((m) => m.navn === 'kød'));
  // «Rul dejen til en lang pølse» er en form
  if (trin.some((s) => /(?<!\p{L})rul(?!\p{L}).*(?<!\p{L})pølser?(?!\p{L})/iu.test(s.text))) iRetten.add(MAD.find((m) => m.navn === 'pølser'));
  const fund = [];
  const til = (slags, nr, besked) => fund.push({ slags, trin: nr, besked });

  trin.forEach((s, k) => {
    const nr = k + 1;
    const st = s.tumbi;
    const iTekst = naevnt(s.text);
    const iNote = naevnt(st.note);
    for (const m of iTekst) if (!iRetten.has(m)) til('ikke-i-retten', nr, '«' + s.text + '» nævner ' + m.navn);
    for (const x of saetninger(st.note)) {
      if (VALGFRI.test(x)) continue;
      for (const m of naevnt(x)) if (!iRetten.has(m) && !iTekst.includes(m)) til('ikke-i-retten-note', nr, '«' + s.text + '»: noten nævner ' + m.navn + ' («' + x + '»)');
    }

    // Symbolerne mod teksten: et trins brug er regnet ud af hver linje, så dér er symbolerne ikonerne på linjerne
    const ikoner = Array.isArray(st.brug) && st.brug.length ? st.brug.map((b) => linjer[b.i] && linjer[b.i].ikon) : (st.ikoner || []);
    const alleOrd = new Set([...iTekst, ...iNote]);
    for (const ik of new Set(ikoner)) {
      const mine = linjer.filter((l) => l.ikon === ik);
      if (!mine.length) { til('symbol-for-meget', nr, '«' + s.text + '» viser ' + ik + ', som ikke er på ingredienslisten'); continue; }
      if (mine.some((l) => l.ord.some((m) => alleOrd.has(m))) || mine.every((l) => !l.ord.length) || SAMLEORD.test(s.text)) continue;
      til('symbol-for-meget', nr, '«' + s.text + '» viser ' + mine.map((l) => '«' + l.tekst + '»').join(' og '));
    }
    if (ikoner.length) {
      // Råt kød og æg får kun symbolet, når det røres (håndvask-reglen), så dér er det med vilje væk bagefter
      for (const m of naevnt(rens(s.text).replace(STED, ''))) {
        if (FRI.has(m.navn)) continue;
        const mine = linjer.filter((l) => l.ord.includes(m) && l.ikon);
        if (mine.length && !mine.some((l) => ikoner.includes(l.ikon) || RAA_IKONER.includes(l.ikon))) til('symbol-mangler', nr, '«' + s.text + '» viser kun ' + ikoner.join(', ') + ', ikke ' + m.navn);
      }
    }

    // Billedet
    const kan = billedForslag(json.recipeInstructions[k], json);
    if (kan && st.billede && kan !== st.billede) til('billede', nr, '«' + s.text + '» viser ' + st.billede + ' (forslag: ' + kan + ')');
    else if (kan && !st.billede) til('billede', nr, '«' + s.text + '» viser ' + FAST_BILLEDE[st.verbum] + ' (forslag: ' + kan + ')');
    else if (!st.billede && Object.hasOwn(FAST_BILLEDE, st.verbum) && st.verbum !== 'maale') {
      const passer = { haelde: ['maelk', 'flode', 'yoghurt', 'kokosmaelk'], drysse: ['ost'], pynte: ['oliven'] }[st.verbum];
      if (st.verbum === 'haelde' && !ikoner.length && /(?<!\p{L})(?:dej|smoothie|milkshake|mælk|kakao)\p{L}*/iu.test(s.text)) return; // lyst og flydende
      if (!ikoner.some((ik) => passer.includes(ik))) til('billede', nr, '«' + s.text + '» viser ' + FAST_BILLEDE[st.verbum] + ' (intet entydigt forslag)');
    }
  });

  // Hver linje skal bruges et sted
  const altTekst = trin.map((s) => naevnt(s.text + ' ' + (s.tumbi.note || '') + ' ' + (s.tumbi.goer || []).join(' '))).flat();
  const altIkon = new Set(trin.flatMap((s) => s.tumbi.ikoner || []));
  const altBrug = new Set(trin.flatMap((s) => (s.tumbi.brug || []).map((b) => b.i)));
  for (const l of linjer) {
    const nav = l.ord.some((m) => altTekst.includes(m));
    if (nav || altBrug.has(l.i) || !l.ord.length && altIkon.has(l.ikon)) continue;
    if (!altIkon.has(l.ikon)) til('aldrig-brugt', 0, '«' + l.tekst + '»');
    else til('aldrig-naevnt', trin.findIndex((s) => (s.tumbi.ikoner || []).includes(l.ikon)) + 1, '«' + l.tekst + '» vises kun som symbolet ' + l.ikon);
  }
  fund.push(...maengdeFund(linjer, trin));
  return fund;
}

// Alle retter, også udgaven med mere grønt (kun de fund, grundretten ikke har): [{ id, navn, fund }]
export function tjekAlle(rod = ROD) {
  const laes = (sti) => JSON.parse(fs.readFileSync(path.join(rod, sti), 'utf8'));
  const ids = [...new Set(laes('opskrifter/index.json').grupper.flatMap((g) => g.retter))];
  return ids.map((id) => {
    const json = laes('opskrifter/' + id + '.json');
    const fund = tjekRet(json);
    if (json.tumbi.mere_groent) {
      const kendt = new Set(fund.map((f) => f.slags + f.besked));
      for (const f of tjekRet(medMereGroent(json))) if (!kendt.has(f.slags + f.besked)) fund.push({ ...f, groen: true });
    }
    return { id, navn: json.name, fund };
  });
}

// ---------- Kørslen ----------

const antalPr = (retter, slags) => retter.reduce((n, r) => n + r.fund.filter((f) => f.slags === slags).length, 0);

function rapport(retter) {
  const ud = [];
  for (const [slags, tekst] of Object.entries(SLAGS)) {
    const r = retter.flatMap((x) => x.fund.filter((f) => f.slags === slags).map((f) => ({ ...f, id: x.id })));
    ud.push('### ' + tekst + ' (' + r.length + ')', '');
    if (r.length) ud.push('| Ret | Trin | Fejl |', '|---|---|---|', ...r.map((f) => '| ' + f.id + (f.groen ? ' (mere grønt)' : '') + ' | ' + (f.trin || '-') + ' | ' + f.besked.replace(/\|/g, '/') + ' |'), '');
  }
  return ud.join('\n');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = process.argv.slice(2);
  const retter = tjekAlle();
  if (arg[0] === '--rapport') {
    if (!arg[1]) { console.error('Brug: node vaerktoej/trinfejl.js --rapport <fil.md>'); process.exit(2); }
    fs.writeFileSync(arg[1], rapport(retter) + '\n');
  } else if (arg.length) {
    for (const r of retter.filter((x) => arg.includes(x.id))) for (const f of r.fund) console.log(r.id + (f.groen ? ' (mere grønt)' : '') + ' trin ' + f.trin + ' [' + f.slags + '] ' + f.besked);
  }
  for (const s of Object.keys(SLAGS)) console.log(String(antalPr(retter, s)).padStart(5) + '  ' + s);
  console.log(retter.length + ' retter');
}
