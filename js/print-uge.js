// print-uge.js — ugeplanen på papir: print.html?uge (docs/ugeplan-plan.md, afsnit 3: vej (c), når telefonen ikke kan
// bruges). Side 1 er ugen med syv rækker (dagen, rettens billede, navn, tid, personer og dyret, der valgte), side 2 er
// indkøbslisten med □ efter afdeling. Planen læses af lageret (kog-uge-v1 gennem js/lager.js), ikke af adressen, og
// listen regnes af js/indkoeb.js som på skærmen. Med «Mere grønt i maden» (familien i js/lager.js) er retterne og listen
// dem med mere grønt (js/groent.js), som i ugeplanen. Al tekst sættes som tekst (js/dom.js)
import { el, sideTitel } from './dom.js';
import { hentIndex, hentRet } from './data.js';
import * as Lager from './lager.js';
import { saml, grupper, manglerTekst, holdSammen } from './indkoeb.js';
import { DYR, grafikRet, grafikDyr } from './katalog.js';
import { dagNavn, ugeNr, dagDato, planMandag } from './tid.js';
import { tx, kunDansk } from './sprog.js';
import { minutterTekst } from './tekst.js';
import { UDGAVE } from './version.js';
import { valgt } from './groent.js';

const dyrNavn = (af) => DYR[af].split(',')[0];

// ark, printKnap og tilbage er print.html's elementer, besked(titel, tekst) print.js' fejlside
export async function printUge({ ark, printKnap, tilbage, besked }) {
  tilbage.href = 'index.html#/voksen';
  tilbage.textContent = tx('Tilbage til ugeplanen');
  printKnap.textContent = tx('Print ugeplanen');
  sideTitel(tx('Ugeplan') + ' · ' + tx('Tumbi Køkken'));
  besked(tx('Ugeplan'), tx('Henter ugeplanen …'));
  let ids;
  try {
    ids = (await hentIndex()).ids;
  } catch (e) {
    besked(tx('Ugeplanen kunne ikke hentes'), tx('Tjek, at enheden er på nettet, og genindlæs siden.'));
    return;
  }
  // null: planen, som den er gemt. En dag med en ret, kogebogen ikke har længere, er ikke en fri aften (review M1, 26-12)
  const p = Lager.hentUge(null);
  if (p.laast) {
    besked(tx('Ugeplanen er lavet med en nyere udgave'), tx('Genindlæs siden, så hentes den nye udgave af Tumbi Køkken.'));
    return;
  }
  if (!p.dage.some(Boolean)) {
    besked(tx('Ugeplanen er tom'), tx('Vælg retter i ugeplanen, og åbn så printet igen.'));
    return;
  }
  // Hver ret hentes én gang. En ret, der ikke kan hentes (null i hentet), står som en fejl på sin dag og mangler på listen
  // (det står der). En ret, der ikke står i index.json længere, hentes ikke (undefined i hentet)
  const unikke = [...new Set(p.dage.filter(Boolean).map((d) => d.ret))].filter((id) => ids.includes(id));
  const mereGroent = Lager.mereGroentPaa(ids);
  const hentet = new Map(await Promise.all(unikke.map((id) => hentRet(id).then((m) => [id, valgt(m, mereGroent)], () => [id, null]))));
  tegn(ark, p, hentet);
  printKnap.disabled = false;
}

function tegn(ark, p, hentet) {
  const uge = p.uge || planMandag();
  const nr = ugeNr(uge);
  sideTitel(tx('Ugeplan uge {nr}', { nr }) + ' · ' + tx('Tumbi Køkken'));
  const periode = dagDato(uge, 0) + '–' + dagDato(uge, 6);

  const dage = p.dage.map((d, i) => {
    const m = d ? hentet.get(d.ret) : null;
    const navn = !d ? tx('Fri aften') : m ? m.navn : m === null ? tx('Opskriften kunne ikke hentes') : tx('Ukendt ret');
    // En ret uden for ugeplanen står som på voksendelens forside: intet billede og grunden under navnet (review U14)
    const kendt = Boolean(m && m.uge);
    const meta = !d || m === null ? null : kendt ? [m.minutter ? minutterTekst(m.minutter) : '', d.n + ' ' + tx('pers.'), m.erGroen ? tx('mere grønt') : '', kunDansk(m)].filter(Boolean).join(' · ')
      : tx('Retten er ikke længere i ugeplanen.');
    return el('li', { class: 'uge-dag' + (d ? '' : ' fri') },
      el('p', { class: 'uge-dag-navn' }, el('span', { tekst: dagNavn(i) }), el('span', { class: 'uge-dato', tekst: dagDato(uge, i) })),
      kendt ? el('img', { class: 'uge-billede', src: grafikRet(m.id), alt: '' }) : el('span', { class: 'uge-billede tom', 'aria-hidden': 'true' }),
      el('div', { class: 'uge-ret' },
        el('p', { class: 'uge-ret-navn', tekst: navn }),
        meta ? el('p', { class: 'meta', tekst: meta }) : null),
      d && Object.hasOwn(DYR, d.af)
        ? el('p', { class: 'uge-af' }, el('img', { src: grafikDyr(d.af), alt: '' }), el('span', { tekst: tx('Valgt af {navn}', { navn: dyrNavn(d.af) }) }))
        : null);
  });

  // Listen: kun dage, hvis ret er hentet og står i ugeplanen (som «Send til telefon» i js/ugeplan.js)
  const valg = p.dage.filter(Boolean).map((d) => ({ m: hentet.get(d.ret), n: d.n })).filter((x) => x.m && x.m.uge)
    .map((x) => ({ ret: { tumbi: x.m.uge.tumbi }, n: x.n }));
  // Dagene, der ikke kom på listen, med grunden: opskriften kunne ikke hentes (null), eller retten er ikke længere i
  // ugeplanen (eller i kogebogen, undefined). Kun det første kan genindlæsning hjælpe på (code review U6, 23-10)
  const ikkeHentet = p.dage.filter((d) => d && hentet.get(d.ret) === null).length;
  const ikkeIPlanen = p.dage.filter((d) => d && hentet.get(d.ret) !== null && !hentet.get(d.ret)?.uge).length;
  // «Genindlæs siden» står lige efter sætningen om opskrifterne, der ikke kunne hentes (code review F5, 23-10)
  const mangler = [manglerTekst(ikkeHentet, 0) + (ikkeHentet ? ' ' + tx('Genindlæs siden for at prøve igen.') : ''), manglerTekst(0, ikkeIPlanen)]
    .filter(Boolean).join(' ');
  const afdelinger = grupper(saml(valg)).map((g) => el('section', { class: 'afd' + (g.afd === 'basis' ? ' basis' : '') },
    el('h3', { tekst: g.navn }),
    el('ul', { class: 'tjek' }, g.varer.map((v) => el('li', {},
      el('span', { class: 'vare-navn', tekst: v.navn }),
      v.maengde ? el('span', { class: 'maengde', tekst: holdSammen(v.maengde) }) : null)))));

  ark.replaceChildren(
    el('section', { class: 'uge-side', 'aria-labelledby': 'p-uge' },
      el('header', { class: 'uge-hoved' },
        el('h1', { id: 'p-uge', tekst: tx('Ugeplan · uge {nr}', { nr }) }),
        el('p', { class: 'meta', tekst: periode })),
      el('ol', { class: 'uge-dage', role: 'list' }, dage)),
    el('section', { class: 'liste-side', 'aria-labelledby': 'p-liste' },
      el('header', { class: 'uge-hoved' },
        el('h2', { id: 'p-liste', tekst: tx('Indkøbsliste · uge {nr}', { nr }) }),
        el('p', { class: 'meta', tekst: periode })),
      mangler ? el('p', { class: 'liste-note', tekst: mangler }) : null,
      afdelinger.length ? el('div', { class: 'afdelinger' }, afdelinger) : el('p', { class: 'liste-note', tekst: tx('Der er ingen varer på listen.') }),
      el('footer', { class: 'fod' },
        el('p', { tekst: tx('Tjek selv pakkerne for allergener.') }),
        el('p', { tekst: tx('Mængderne er lagt sammen for hele ugen og rundet op.') }),
        el('p', { tekst: 'Version ' + UDGAVE }))));
}
