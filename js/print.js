// print.js — A4-printet til den voksne: print.html?ret=<id>. Samme JSON som skærmene.
// print.html?ret=<id>&n=<1-12> regner mængderne om til n portioner (retten på skærmen, når husstanden er sat).
// print.html?ret=<id>&groen=1 er retten med mere grønt (js/groent.js), som retten på skærmen, når kontakten er slået til.
// print.html?ret=<id>&grund=1 er grundretten fra en ret, et link har låst (js/vis.js): «Tilbage til opskriften» er en ny
// indlæsning, så linket dér har «/grund», ellers ville kontakten vælge retten med mere grønt. Af samme grund får linket
// n med som «/n<n>» (tilbageAdresse i js/vis.js), ellers ville dagen eller husstanden vælge portionerne.
// print.html?uge er ugeplanen og indkøbslisten (js/print-uge.js).
// print.html?retter=<id>,<id> og print.html?alle er flere retter, hver på en ny side (js/print-flere.js), også med n og groen.
import { el, ikon, sideTitel, sideSprog, udeltInterval } from './dom.js';
import * as Lager from './lager.js';
import { saetSprog, htmlLang, tx, kunDansk } from './sprog.js';
import { hentRet, ID_RE } from './data.js';
import { varighedKort } from './tid.js';
import { minutterTekst } from './tekst.js';
import { faktorFor, skaleretIngrediens, voksenNoter, portionerTekst } from './skaler.js';
import { printUge } from './print-uge.js';
import { printFlere } from './print-flere.js';
import { valgt, GROENT_TEKST } from './groent.js';
import { UDGAVE } from './version.js';
import { voksenSlags } from './katalog.js';
import { trinBillede, medReserve } from './trinkort.js';
import { printUdgave, printN, tilbageAdresse } from './vis.js';

const ark = document.getElementById('ark');
const printKnap = document.getElementById('print');
const tilbage = document.getElementById('tilbage');
// Sproget står i enhedens indstillinger (Lager.hentEnhed). print.html er skrevet på dansk, så knapperne og ventebeskeden
// får deres tekst her
saetSprog(Lager.hentEnhed().sprog);
sideSprog(htmlLang());
sideTitel(tx('Opskrift til print') + ' · ' + tx('Tumbi Køkken'));
tilbage.textContent = tx('Tilbage til opskriften');
printKnap.textContent = tx('Print opskriften');
ark.replaceChildren(el('p', { class: 'besked', tekst: tx('Henter opskriften …') }));
const params = new URLSearchParams(location.search);
const id = params.get('ret') || '';
// Kun ét n, et helt tal fra 1 til 12, skrevet som tal uden fortegn og nuller foran. Alt andet giver opskriften, som den
// står (printN i js/vis.js, som «Tilbage til opskriften» også bruger)
const n = printN(params);
// Mere grønt kun med præcis ét groen=1. Alt andet, eller en ret uden en udgave med mere grønt, giver grundretten. Præcis ét
// grund=1 (uden groen=1) låser grundretten i «Tilbage til opskriften» (printUdgave i js/vis.js)
const udg = printUdgave(params);
const groen = udg === 'groen';

function besked(titel, tekst) {
  ark.replaceChildren(el('h1', { tekst: titel }), el('p', { class: 'besked', tekst }));
}

// En dato i kilden brydes ikke: «(22-10-2026)» stod som «(22-10-» og «2026)» på to linjer (UI-review 2, 23-10)
const medDatoer = (tekst) => tekst.split(/(\d{1,2}-\d{1,2}-\d{4})/).map((s, i) => (i % 2 ? el('span', { class: 'dato', tekst: s }) : s));

// Trinnets billede, det samme som på skærmen (trinBillede i js/trinkort.js), men uden ingredienserne over karret: de ville
// være 2-3 mm på papiret, og teksten står ved siden af. Før stod verbets, så «Hæld tomater i gryden» viste mælk i en skål.
// Papiret bruger SVG-tegningerne og ikke de malede (tegnet: true): 9 mm i sort-hvid er stregen tydelig, og et helt dyr ved et
// bord er en grå plet (set 27-12-2026)
function trinIkon(m, t) {
  const { src, alt, reserve } = trinBillede(t, t.brug.map((b) => m.ingredienser[b.i]), { tegnet: true });
  return medReserve(el('img', { class: 'trin-ikon', src, alt }), reserve);
}

// Én ret som en side: hovedet, ingredienserne og trinene. nr gør overskrifternes id'er unikke, når flere retter står
// på samme side (js/print-flere.js). Hver ret efter den første starter på en ny side (.ret-side i print.css)
function retArk(m, nr = 0) {
  // Faktor 1, og bage- og søde retter uden talportioner, printes som før
  const f = n ? faktorFor(m, n) : null;
  const faktor = f && f !== 1 ? f : null;
  // Mængden regnes om, og navneordet bøjes med («1 gulerod»), af samme funktion som på skærmen (retSkaerm i app.js)
  const linjer = faktor ? m.ingredienser.map((x, i) => skaleretIngrediens(m, i, faktor)) : null;
  const portioner = faktor ? tx('Til {portioner}', { portioner: portionerTekst(n) }) : m.portioner;
  const meta = [portioner, m.minutter ? tx('{tid} i alt', { tid: minutterTekst(m.minutter) }) : '', m.aktivMinutter ? tx('{tid} forberedelse', { tid: minutterTekst(m.aktivMinutter) }) : '']
    .filter(Boolean).join(' · ');

  const trin = m.trin.map((t) => el('li', { class: t.voksen ? 'voksen' : '' },
    trinIkon(m, t),
    el('div', { class: 'trin-krop' },
      el('p', { class: 'trin-tekst' },
        el('span', { tekst: t.tekst }),
        t.voksen ? el('span', { class: 'maerke' }, ikon(voksenSlags(t.voksenSlags).ikon), el('span', { tekst: tx(voksenSlags(t.voksenSlags).maerke) })) : null,
        t.timerSek ? el('span', { class: 'maerke' }, ikon('ur'), el('span', { tekst: varighedKort(t.timerSek) })) : null),
      t.note ? el('p', { class: 'note' }, udeltInterval(t.note)) : null)));

  // Det sidste trin og foden står i én blok, der ikke deles over to sider: foden står ikke alene øverst på side 2, og er
  // der ikke plads, kommer det sidste trin med over. Safari kender ikke break-before: avoid (webkit.org/b/294559), men nok
  // break-inside: avoid. Blokkens liste fortsætter nummereringen fra den første (CSS-tælleren «trin»)
  const sidste = trin.pop();
  let slutListe = null;
  if (sidste) {
    slutListe = el('ol', { class: 'trin', role: 'list', start: trin.length + 1 }, sidste);
    slutListe.style.counterReset = 'trin ' + trin.length;
  }

  const ingrId = 'p-ingr-' + nr;
  const trinId = 'p-trin-' + nr;
  return el('article', { class: 'ret-side', 'aria-label': m.navn },
    el('header', { class: 'hoved' },
      el('div', {},
        el('h1', { tekst: m.navn }),
        meta ? el('p', { class: 'meta', tekst: meta }) : null,
        m.erGroen ? el('p', { class: 'meta', tekst: tx(GROENT_TEKST) }) : null,
        kunDansk(m) ? el('p', { class: 'meta', tekst: kunDansk(m) }) : null,
        m.beskrivelse ? el('p', { class: 'beskrivelse', tekst: m.beskrivelse }) : null),
      m.afproevet ? null : el('p', { class: 'ikke-afproevet', tekst: tx('Ikke afprøvet') })),
    el('div', { class: 'spalter' },
      el('section', { class: 'ingredienser', 'aria-labelledby': ingrId },
        el('h2', { id: ingrId, tekst: tx('Ingredienser') }),
        el('ul', { class: 'tjek' }, m.ingredienser.map((x, i) => el('li', { tekst: linjer ? linjer[i].tekst : x.tekst }))),
        faktor ? voksenNoter(m, faktor, linjer).map((t) => el('p', { class: 'note', tekst: t })) : null,
        m.redskaber.length ? el('h2', { tekst: tx('Redskaber') }) : null,
        m.redskaber.length ? el('p', { class: 'redskaber', tekst: m.redskaber.join(', ') }) : null),
      el('section', { class: 'fremgang', 'aria-labelledby': trinId },
        el('h2', { id: trinId, tekst: tx('Sådan gør du') }),
        trin.length ? el('ol', { class: 'trin', role: 'list' }, trin) : null,
        el('div', { class: 'slut' },
          slutListe,
          el('footer', { class: 'fod' },
            el('p', { tekst: tx('Tjek selv pakkerne for allergener.') }),
            el('p', {}, tx('Tumbi Køkken') + ' · ', medDatoer(m.kilde || tx('Egen tekst'))),
            // Kilden gælder grundretten: mængderne med mere grønt (js/groent.js) er appens egne (code review opskrifter-3)
            m.erGroen ? el('p', { tekst: tx('Kød, røde linser og vand i udgaven med mere grønt er egne mængder.') }) : null,
            el('p', { tekst: tx('Stemmen er en computerstemme (Røst fra Alexandra Instituttet).') }),
            el('p', { tekst: 'Version ' + UDGAVE }))))));
}

function tegn(m) {
  sideTitel(m.navn + ' · ' + tx('Tumbi Køkken'));
  ark.replaceChildren(retArk(m));
  printKnap.disabled = false;
}

printKnap.addEventListener('click', () => window.print());

async function start() {
  if (!id || !ID_RE.test(id)) {
    besked(tx('Der mangler en opskrift'), tx('Åbn printet fra en ret i Tumbi Køkken (knappen «Print» på retten).'));
    return;
  }
  // Samme udgave som printet: uden «/groen» viste linket grundretten efter print af retten med mere grønt (UI-review 02-11),
  // og uden «/grund» retten med mere grønt efter print af en ret, et link havde låst til grundretten (review 22-11). Samme
  // portioner: uden «/n6» stod retten til dagens eller husstandens portioner bagefter (rettelsesrunde 2, 22-11)
  tilbage.href = tilbageAdresse(id, params);
  try {
    tegn(valgt(await hentRet(id), groen));
  } catch (e) {
    if (e.findesIkke) besked(tx('Den opskrift findes ikke'), tx('Gå tilbage, og vælg retten igen på forsiden.'));
    else besked(tx('Opskriften kunne ikke hentes'), tx('Tjek, at enheden er på nettet, og genindlæs siden.'));
  }
}

if (params.has('uge')) {
  printUge({ ark, printKnap, tilbage, besked })
    .catch(() => besked(tx('Ugeplanen kunne ikke vises'), tx('Genindlæs siden. Sker det igen, så åbn printet fra ugeplanen.')));
} else if (params.has('retter') || params.has('alle')) {
  printFlere({ ark, printKnap, tilbage, besked, params, retArk, groen })
    .catch(() => besked(tx('Retterne kunne ikke vises'), tx('Genindlæs siden. Sker det igen, så åbn printet fra «Retter» i voksendelen.')));
} else {
  start();
}
