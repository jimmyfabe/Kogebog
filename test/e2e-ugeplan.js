// e2e-ugeplan.js — ugeplanen og indkøbslisten i WebKit (docs/ugeplan-plan.md). Køres af test-e2e.js med
// E2E_DELE=ugeplan, som giver sine hjælpere med (H). Det forventede regnes af appens egen kode (kod, saml, grupper),
// så testen ser, at skærmen viser det, modulerne regner ud.
// Telefonen (390×844): linket gemmer listen og skifter adressen til #/indkoeb, afkrydsninger overlever en genindlæsning,
// «Har vi», basisvarerne, samme link igen, et nyt link («Erstat listen?»), feltet «Sæt linket ind» og fjendtlige koder,
// hvor intet fra adressen må komme i DOM'en, og lageret ikke må ændres.
// iPad (1180×820) og desktop (1280×800): den voksnes ugeplan, der fra v11 er voksendelens forside (#/voksen): dagene,
// vælg-tilstanden (#/voksen/dag/<n>) med filtrene og rækkefølgen, arket under en dag med portionerne, «Byt ret» og
// «Fjern», og under «Mere» «Send til telefon» (falsk delark, og linket åbnes på en telefon), «Del som tekst», kopiering
// og feltet uden delark og «Ny uge». Reglen om, at en dag, hvis opskrift ikke kunne hentes, ikke forsvinder, når en anden
// dag gemmes. Forsiden og «Mere» på 360 og 390 px, iPad'en på højkant og på langs og desktop.
// Børnene (iPad): dyrene, fire retter pr. side med pilene, dagbrikkerne, optagne dage, én eller to retter pr. barn,
// stemmen ved hvert tryk (den falske stemme), fejlskærmen, når lageret er fuldt, og skærmene på højkant og telefonen.
// Printet (desktop): print.html?uge fra «Print» under «Mere», ugen på side 1 og listen på side 2 (også i printvisning på
// A4-bredde), en tom plan og en ret, der ikke kan hentes.
// Uden net (alle tre skærme): service workeren i en rigtig WebKit-profil, testens egen server stoppes, og så skal
// børnenes valg, linket og listen og printet stadig virke.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import http from 'node:http';
import { spawn, execFileSync } from 'node:child_process';
import { hentPlaywright } from '../vaerktoej/lav-ikoner.js';
import { kod } from '../js/plankode.js';
import { lavModel, erLynhurtig } from '../js/model.js';
import { saml, grupper, tekst as listeTekst } from '../js/indkoeb.js';
import { planMandag, ugeNr } from '../js/tid.js';
import { tilTale } from '../js/tekst.js';
import * as R from '../js/replikker.js';
import { UDGAVE } from '../js/version.js';

const LISTE = 'kog-liste-v1';
const DAG_MS = 86400000;
const plusDage = (dato, n) => new Date(Date.parse(dato + 'T00:00:00Z') + n * DAG_MS).toISOString().slice(0, 10);

export async function ugeplan(browser, H) {
  await telefon(browser, H);
  await listeOrd(browser, H);
  await oversigtIpad(browser, H);
  await mereGroentLinje(browser, H);
  await boernValg(browser, H);
  await oversigtDesktop(browser, H);
  await ugePrint(browser, H);
  await udenNet(H);
}

// Det, listen skal vise for en plan: afdelingerne (uden basis) med varernes navne og basisvarerne for sig
function forventet(H, dage) {
  const valg = dage.filter(Boolean).map((d) => ({ ret: H.RETTER[d.ret], n: d.n }));
  const varer = saml(valg);
  const g = grupper(varer);
  return {
    varer,
    afd: g.filter((x) => x.afd !== 'basis').map((x) => ({ navn: x.navn, varer: x.varer.map((v) => v.navn) })),
    basis: (g.find((x) => x.afd === 'basis') || { varer: [] }).varer.map((v) => v.navn),
  };
}

const lager = (side) => side.evaluate((k) => localStorage.getItem(k), LISTE);
const hash = (side) => side.evaluate(() => location.hash);

// Listen, som den står på skærmen: afdelingernes overskrifter og varer, tallet øverst og de afkrydsede
const listeNu = (side) => side.evaluate(() => {
  const afd = [...document.querySelectorAll('.liste-krop > .afd:not(.har-vi-afd)')]
    .filter((s) => s.querySelector('[data-vare]') && !s.querySelector('.ret-link'))
    .map((s) => ({ navn: s.querySelector('h2').textContent, varer: [...s.querySelectorAll('li[data-vare] .vare-navn')].map((e) => e.textContent) }));
  const koebtSidst = [...document.querySelectorAll('.liste-krop > .afd ul.varer')].every((ul) => {
    const k = [...ul.children].map((li) => li.classList.contains('koebt'));
    return k.indexOf(true) === -1 || k.slice(k.indexOf(true)).every(Boolean);
  });
  return {
    h1: document.querySelector('h1')?.textContent || '',
    uge: document.querySelector('.liste-uge')?.textContent || '',
    tal: document.querySelector('.liste-tal')?.textContent || '',
    afd,
    koebt: [...document.querySelectorAll('li.koebt .vare-navn')].map((e) => e.textContent),
    trykket: [...document.querySelectorAll('.vare[aria-pressed="true"]')].length,
    harVi: [...document.querySelectorAll('.har-vi-afd .vare-navn')].map((e) => e.textContent),
    basisLukket: Boolean(document.querySelector('details.tjek-basis:not([open])')),
    basis: [...document.querySelectorAll('.basis-varer li')].map((e) => e.textContent),
    retter: [...document.querySelectorAll('.ret-link')].map((a) => a.getAttribute('href')),
    koebtSidst,
  };
});

// Ugeplanen til den voksne er voksendelens forside (#/voksen, v11) og ligger bag voksendelens lås (laasFor i
// js/voksen-del.js), også på de gamle adresser #/uge og #/uge/dag/<n>: efter en ny indlæsning, forsiden eller børnenes
// valg kommer holdet først. Venter på holdet eller på sel, holder holdet, hvis det står der, og venter så på sel
async function forbiLaasen(H, side, sel) {
  await side.waitForSelector('.voksen-vagt, ' + sel);
  if (await side.locator('.voksen-vagt').count()) await H.hold(side, '.voksen-vagt');
  await side.waitForSelector(sel);
}

// Åbner linket, som når man trykker på det i Beskeder: en ny indlæsning af siden
async function aabn(side, BASE, hashDel) {
  await side.goto('about:blank');
  await side.goto(BASE + '/index.html' + hashDel);
}

// Varernes navne på en smal telefon: et ord deles kun ved en blød bindestreg (eller af Safaris orddeling, som WebKit på
// pc'en ikke har). Før brød «Grøntsagsblanding» som «Grøntsagsblan|ding» på 360 px (UI-review 27-10). Alle varer i
// ugeplanens retter, syv retter pr. liste
async function listeOrd(browser, H) {
  const { BASE, SKAERME, RETTER, nySide, tjek, vent, venterPaa } = H;
  console.log('[iphone] ugeplan: varernes navne deles ikke midt i ordet');
  const uge = planMandag(new Date());
  const IPLAN = Object.keys(RETTER).filter((id) => RETTER[id].tumbi.ugeplan === true);
  const { ctx, side } = await nySide(browser, SKAERME[1], { serviceWorkers: 'block' });
  for (const [b, h] of [[360, 780], [390, 844]]) {
    await side.setViewportSize({ width: b, height: h });
    const delt = new Set();
    const bloede = new Set();
    let varer = 0;
    for (let i = 0; i < IPLAN.length; i += 7) {
      const dage = Array.from({ length: 7 }, (_, j) => (IPLAN[i + j] ? { ret: IPLAN[i + j], n: 4 } : null));
      await side.goto(BASE + '/index.html#/indkoeb');
      await side.evaluate((k) => localStorage.removeItem(k), LISTE);
      await side.goto(BASE + '/index.html#/hent/' + kod(uge, dage));
      await venterPaa(side, () => location.hash === '#/indkoeb' && document.querySelector('.liste-tal'), null, 'iphone ' + b + '×' + h + ': listen til retterne ' + (i + 1) + '-' + (i + 7));
      await vent(100);
      const r = await side.evaluate(() => {
        const ud = [];
        const navne = [...document.querySelectorAll('.vare-navn')];
        for (const e of navne) {
          const t = e.firstChild;
          // Ordene mellem mellemrum og bløde bindestreger: hver del skal stå på én linje
          for (const m of t.data.matchAll(/[^\s\u00ad]+/g)) {
            const rg = document.createRange();
            rg.setStart(t, m.index);
            rg.setEnd(t, m.index + m[0].length);
            if (new Set([...rg.getClientRects()].filter((x) => x.width > 0).map((x) => Math.round(x.top))).size > 1) ud.push(m[0]);
          }
        }
        // Knappernes navn og billedernes alt-tekst har ingen bløde bindestreger (UI-review 29-10: «Har vi: Grøntsags-bouillon»)
        const bloede = [...document.querySelectorAll('[aria-label],[alt]')].flatMap((e) => [e.getAttribute('aria-label'), e.getAttribute('alt')])
          .filter((l) => l && /\u00ad/.test(l));
        return { delt: ud, varer: navne.length, bloede };
      });
      r.delt.forEach((x) => delt.add(x));
      r.bloede.forEach((x) => bloede.add(x.replace(/\u00ad/g, '|')));
      varer += r.varer;
    }
    tjek(!delt.size, 'iphone ' + b + '×' + h + ': ingen varenavne deles midt i ordet (' + varer + ' varer; delt: ' + [...delt].join(', ') + ')');
    tjek(!bloede.size, 'iphone ' + b + '×' + h + ': knappernes navn og alt-tekst har ingen bløde bindestreger (' + [...bloede].join(', ') + ')');
  }
  tjek(!side.fejl.length, 'iphone varernes navne: ' + side.fejl.join(' | '));
  await ctx.close();
}

async function telefon(browser, H) {
  const { BASE, SKAERME, nySide, tjek, tjekLayout, foto, tryk, vent, venterPaa, h1, maal } = H;
  const skaerm = SKAERME[1];
  const n = skaerm.navn;
  console.log('[' + n + '] ugeplan: linket, indkøbslisten og fjendtlige koder');
  const uge = planMandag(new Date());
  const dage = [{ ret: 'koedsovs', n: 4 }, null, { ret: 'tunfrikadeller', n: 2 }, null, { ret: 'chorizo-pasta', n: 6 }, null, null];
  const kode = kod(uge, dage);
  const F = forventet(H, dage);
  const ialt = F.afd.reduce((s, a) => s + a.varer.length, 0);
  // Ingen service worker her: den gemmer filerne, og delen offline tester den for sig
  const { ctx, side } = await nySide(browser, skaerm, { serviceWorkers: 'block' });
  const dialoger = [];
  side.on('dialog', (d) => { dialoger.push(d.message()); d.dismiss().catch(() => {}); });

  // 1. Ingen liste endnu: feltet «Sæt linket ind»
  await side.goto(BASE + '/index.html#/indkoeb');
  await side.waitForSelector('#link-felt');
  // «endnu» hænger på ordet før med et hårdt mellemrum (review V14, 17-11)
  tjek(await h1(side) === 'Der er ingen indkøbsliste\u00a0endnu', n + ': tom liste skal sige «Der er ingen indkøbsliste endnu» (' + await h1(side) + ')');
  tjek(await side.locator('label[for="link-felt"]').textContent() === 'Sæt linket ind', n + ': feltet skal hedde «Sæt linket ind»');
  await tjekLayout(side, n + ' tom indkøbsliste');
  await foto(side, n + '-ugeplan-tom-liste');

  // 2. Feltet: noget, der ikke er et link, giver den faste fejl; et link med et punktum efter (fra beskeden) virker
  await side.fill('#link-felt', 'Hej! MARK-felt-123');
  await tryk(side, '.link-knap');
  const feltFejl = await side.locator('#link-fejl').textContent();
  tjek(/^Linket kan ikke læses\./.test(feltFejl), n + ': et forkert link i feltet skal give «Linket kan ikke læses» (' + feltFejl + ')');
  tjek(!(await side.evaluate(() => document.getElementById('app').textContent)).includes('MARK-felt'), n + ': teksten fra feltet må ikke vises');
  tjek(await lager(side) === null, n + ': et forkert link må ikke gemme noget');
  // Et link til en plan over 8 uger tilbage: iPad'en viser ikke «Send» for sådan en plan, så feltet beder om en ny plan
  // (code review F4, 23-10)
  await side.fill('#link-felt', BASE + '/index.html#/hent/' + kod(plusDage(uge, -70), dage));
  await tryk(side, '.link-knap');
  const gammelFejl = await side.locator('#link-fejl').textContent();
  tjek(gammelFejl === 'Linket er for gammelt. Lav en ny ugeplan, og send linket igen.',
    n + ': et for gammelt link i feltet skal bede om en ny plan (' + gammelFejl + ')');
  tjek(await lager(side) === null, n + ': et for gammelt link må ikke gemme noget');
  await side.fill('#link-felt', 'Her er listen: ' + BASE + '/index.html#/hent/' + kode + '.');
  await tryk(side, '.link-knap');
  await venterPaa(side, () => location.hash === '#/indkoeb' && document.querySelector('.liste-tal'), null, n + ': linket i feltet skal åbne listen');
  const gemt = JSON.parse(await lager(side) || '{}');
  tjek(gemt.kode === kode && gemt.uge === uge, n + ': listen skal gemmes med koden og ugen (' + gemt.kode + ', ' + gemt.uge + ')');
  tjek(JSON.stringify(gemt.varer) === JSON.stringify(F.varer), n + ': de gemte varer skal være saml() af ugens retter');

  // 3. Listen: afdelingerne i butikkens rækkefølge, basisvarerne lukket for sig og ugens retter
  let l = await listeNu(side);
  tjek(l.h1 === 'Indkøbsliste' && l.uge === 'Uge ' + ugeNr(uge), n + ': overskriften og ugen (' + l.h1 + ' · ' + l.uge + ')');
  tjek(JSON.stringify(l.afd) === JSON.stringify(F.afd), n + ': afdelingerne og varerne skal være grupper() af listen: ' + JSON.stringify(l.afd));
  tjek(l.tal === '0 af ' + ialt + ' købt', n + ': tallet øverst (' + l.tal + ', ventede 0 af ' + ialt + ')');
  tjek(l.basisLukket && l.basis.length === F.basis.length, n + ': «Tjek, at I har» skal være lukket og have ' + F.basis.length + ' varer (' + l.basis.length + ')');
  tjek(JSON.stringify(l.retter) === JSON.stringify(['#/ret/koedsovs', '#/ret/tunfrikadeller', '#/ret/chorizo-pasta']), n + ': ugens retter: ' + l.retter.join(', '));
  await tjekLayout(side, n + ' indkøbsliste');
  await foto(side, n + '-ugeplan-liste', { fullPage: true });

  // 4. Tre varer krydses af: de står overstreget nederst i afdelingen, og tallet følger med
  const krydset = [];
  for (let i = 0; i < 3; i++) {
    const navn = await side.locator('li[data-vare]:not(.koebt) .vare .vare-navn').first().textContent();
    await tryk(side, 'li[data-vare]:not(.koebt) .vare');
    krydset.push(navn);
  }
  l = await listeNu(side);
  tjek(l.tal === '3 af ' + ialt + ' købt' && l.trykket === 3, n + ': efter tre tryk: ' + l.tal + ', ' + l.trykket + ' trykket ned');
  tjek(krydset.every((v) => l.koebt.includes(v)), n + ': de afkrydsede varer: ' + l.koebt.join(', ') + ' (ventede ' + krydset.join(', ') + ')');
  tjek(l.koebtSidst, n + ': de købte varer skal stå nederst i deres afdeling');
  const fokus = await side.evaluate(() => document.activeElement?.closest('li.koebt')?.querySelector('.vare-navn')?.textContent || '');
  tjek(fokus === krydset[2], n + ': fokus skal følge den sidst afkrydsede vare (' + fokus + ')');
  // Varerne glider på plads (240 ms): billedet tages, når de står stille
  await side.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)));
  await foto(side, n + '-ugeplan-tre-koebt');
  await side.reload();
  await side.waitForSelector('.liste-tal');
  l = await listeNu(side);
  tjek(l.tal === '3 af ' + ialt + ' købt' && krydset.every((v) => l.koebt.includes(v)), n + ': afkrydsningerne skal overleve en genindlæsning (' + l.tal + ')');

  // 5. «Har vi»: varen flytter til «Har vi allerede» og tæller ikke med; «Skal købes» flytter den tilbage
  const harViNavn = await side.locator('li[data-vare]:not(.koebt) .vare-navn').first().textContent();
  await tryk(side, 'li[data-vare]:not(.koebt) .har-vi');
  l = await listeNu(side);
  tjek(l.harVi.includes(harViNavn) && l.tal === '3 af ' + (ialt - 1) + ' købt', n + ': «Har vi» flytter ' + harViNavn + ' (' + l.harVi.join(', ') + ', ' + l.tal + ')');
  tjek(JSON.parse(await lager(side)).harVi.length === 1, n + ': «Har vi» skal gemmes');
  await tryk(side, '.har-vi-afd .har-vi');
  l = await listeNu(side);
  tjek(!l.harVi.length && l.tal === '3 af ' + ialt + ' købt', n + ': «Skal købes» flytter varen tilbage (' + l.tal + ')');

  // 6. Basisvarerne kan foldes ud
  await tryk(side, 'details.tjek-basis summary');
  tjek(await side.locator('details.tjek-basis[open]').count() === 1, n + ': «Tjek, at I har» skal kunne foldes ud');

  // 7. Samme link igen: afkrydsningerne bliver
  await aabn(side, BASE, '#/hent/' + kode);
  await venterPaa(side, () => location.hash === '#/indkoeb' && document.querySelector('.liste-tal'), null, n + ': samme link igen skal vise listen');
  l = await listeNu(side);
  tjek(l.tal === '3 af ' + ialt + ' købt', n + ': samme link igen må ikke nulstille afkrydsningerne (' + l.tal + ')');
  // Samme link, hvor en app har kodet ~ som %7E (link-indpakning i mail eller beskeder): det er det samme link
  // (code review F6, 23-10)
  await aabn(side, BASE, '#/hent/' + kode.replaceAll('~', '%7E'));
  await venterPaa(side, () => location.hash === '#/indkoeb' && document.querySelector('.liste-tal'), null, n + ': linket med %7E skal vise listen');
  const tal7e = await side.evaluate(() => document.querySelector('.liste-tal')?.textContent || document.querySelector('h1')?.textContent);
  tjek(tal7e === '3 af ' + ialt + ' købt', n + ': linket med %7E er samme liste med afkrydsningerne (' + tal7e + ')');

  // 8. Et nyt link til næste uge: «Erstat listen for uge NN?» — først «Behold», så «Erstat»
  const uge2 = plusDage(uge, 7);
  const dage2 = [null, { ret: 'bolognese-one-pot', n: 4 }, null, null, null, null, null];
  const kode2 = kod(uge2, dage2);
  const F2 = forventet(H, dage2);
  const foer = await lager(side);
  await aabn(side, BASE, '#/hent/' + kode2);
  await side.waitForSelector('text=Erstat listen for uge ' + ugeNr(uge) + '?').catch(() => tjek(false, n + ': et nyt link skal spørge «Erstat listen for uge ' + ugeNr(uge) + '?»'));
  tjek(await lager(side) === foer, n + ': listen må ikke erstattes, før man har valgt');
  // «uge 44» står samlet, også på 360 px, hvor «Behold listen for uge 44» brydes (UI-review 2, 23-10)
  const vindue = side.viewportSize();
  await side.setViewportSize({ width: 360, height: 740 });
  const erstatBrud = await brudt(side, 'main', /[uU]ge\s\d+/);
  await side.setViewportSize(vindue);
  tjek(!erstatBrud.length, n + ' 360×740: «uge NN» står samlet på «Erstat listen?» (' + erstatBrud.join(', ') + ')');
  // «Erstat listen» har pilen rundt, ikke kurven fra «Hent listen» og «Indkøbsliste» (UI-review V9, 23-10)
  const erstatIkon = await side.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent.includes('Erstat listen'))?.querySelector('svg path')?.getAttribute('d') || '');
  tjek(erstatIkon.startsWith('M4.5 12a7.5'), n + ': «Erstat listen» har ikonet «igen» (pil rundt), ikke kurven (' + erstatIkon + ')');
  await tjekLayout(side, n + ' erstat listen');
  await foto(side, n + '-ugeplan-erstat');
  // Hver uges nummer står én gang: før stod den gamle uge i overskriften og på «Behold» (UI-review 27-10)
  const ugerPaa = () => side.evaluate(() => (document.querySelector('main').textContent.match(/[uU]ge\s\d+/g) || []).map((x) => x.replace(/\s/, ' ')));
  let uger = await ugerPaa();
  tjek(JSON.stringify(uger) === JSON.stringify(['uge ' + ugeNr(uge), 'uge ' + ugeNr(uge2)]),
    n + ': «Erstat listen?» nævner hver uge én gang (' + uger.join(', ') + ')');
  await tryk(side, 'button:has-text("Behold den gamle liste")');
  await venterPaa(side, () => location.hash === '#/indkoeb' && document.querySelector('.liste-tal'), null, n + ': «Behold listen» skal vise den gamle liste');
  tjek(await lager(side) === foer && (await listeNu(side)).tal === '3 af ' + ialt + ' købt', n + ': «Behold listen» beholder listen og afkrydsningerne');
  await aabn(side, BASE, '#/hent/' + kode2);
  await side.waitForSelector('button:has-text("Erstat listen")');
  await tryk(side, 'button:has-text("Erstat listen")');
  await venterPaa(side, () => location.hash === '#/indkoeb' && document.querySelector('.liste-tal'), null, n + ': «Erstat listen» skal vise den nye liste');
  l = await listeNu(side);
  const ialt2 = F2.afd.reduce((s, a) => s + a.varer.length, 0);
  tjek(JSON.parse(await lager(side)).kode === kode2 && l.uge === 'Uge ' + ugeNr(uge2) && l.tal === '0 af ' + ialt2 + ' købt',
    n + ': «Erstat listen» gemmer den nye liste uden afkrydsninger (' + l.uge + ', ' + l.tal + ')');
  tjek(JSON.stringify(l.afd) === JSON.stringify(F2.afd), n + ': den nye liste skal have den nye uges varer');
  // Et nyt link til samme uge (andre retter): teksten siger «samme uge» i stedet for ugens nummer en gang til
  await aabn(side, BASE, '#/hent/' + kod(uge2, [{ ret: 'koedsovs', n: 4 }, ...dage2.slice(1)]));
  await side.waitForSelector('button:has-text("Behold den gamle liste")');
  uger = await ugerPaa();
  tjek(JSON.stringify(uger) === JSON.stringify(['uge ' + ugeNr(uge2)]) && (await side.locator('main').textContent()).includes('en ny liste til samme uge'),
    n + ': et nyt link til samme uge nævner ugen én gang og siger «samme uge» (' + uger.join(', ') + ')');
  await tryk(side, 'button:has-text("Behold den gamle liste")');
  await venterPaa(side, () => location.hash === '#/indkoeb' && document.querySelector('.liste-tal'), null, n + ': «Behold den gamle liste» med samme uge skal vise listen');
  tjek(JSON.parse(await lager(side)).kode === kode2, n + ': «Behold den gamle liste» med samme uge beholder listen');

  // 9. Fjendtlige og ødelagte koder: kun faste tekster, intet fra adressen i DOM'en, og listen står urørt
  const gyldigUkendt = kod(uge, [{ ret: 'markukendt', n: 4 }, null, null, null, null, null, null]);
  const KODER = [
    ['<img src=x onerror=alert(1)>MARKa', 'Linket kan ikke læses'],
    ['%3Cscript%3Ealert(1)%3C/script%3EMARKb', 'Linket kan ikke læses'],
    ['"><svg onload=alert(1)>MARKc', 'Linket kan ikke læses'],
    // v2 er linket med «Mere grønt i maden» (js/plankode.js, 02-11): en nyere udgave er nu v3 og op, og v2 uden «.g» er ødelagt
    ['v3.20261026.markd_4~~~~~~.0000', 'Lavet med en nyere udgave. Opdatér appen'],
    ['v2.20261026.markg_4~~~~~~.0000', 'Linket kan ikke læses'],
    ['__proto__marke', 'Linket kan ikke læses'],
    ['constructor', 'Linket kan ikke læses'],
    [kode.slice(0, -4) + 'ffff', 'Linket kan ikke læses'], // forkert kontrolsum
    [kode.slice(0, 30), 'Linket kan ikke læses'], // skåret over i beskeden
    ['v1.' + 'markf'.repeat(1000), 'Linket kan ikke læses'],
    [kod(plusDage(uge, -70), dage), 'Linket er for gammelt'], // en plan fra for 10 uger siden er ikke skåret over (U4, 23-10)
    [gyldigUkendt, 'Der er ingen retter i ugeplanen'], // gyldig kode, men retten findes ikke: id'et må ikke vises
  ];
  const foerFjendtlig = await lager(side);
  for (const [k, titel] of KODER) {
    await aabn(side, BASE, '#/hent/' + k);
    await side.waitForSelector('main h1');
    await side.waitForFunction(() => !document.querySelector('.status-boks.henter'));
    // Teksten i #app og skærmlæserens linje (body har også <noscript>-teksten «JavaScript»), og #app's HTML for attributter
    // (role="alert" og ikonernes <svg> er appens egne, så de ord tjekkes kun i teksten)
    const r = await side.evaluate(() => ({
      h1: document.querySelector('h1').textContent,
      tekst: (document.getElementById('app').textContent + ' ' + document.getElementById('meddelelse').textContent + ' ' + document.title).toLowerCase(),
      html: document.getElementById('app').outerHTML.toLowerCase(),
    }));
    const kort = k.slice(0, 40);
    tjek(r.h1 === titel, n + ': koden «' + kort + '» skal give «' + titel + '» (' + r.h1 + ')');
    const fundet = [
      ...['mark', 'alert', 'script', 'svg', 'img', 'onerror', 'onload', '__proto__', 'constructor'].filter((m) => r.tekst.includes(m)),
      ...['mark', 'onerror', 'onload', '__proto__', 'constructor', 'src="x"', 'src=x'].filter((m) => r.html.includes(m)).map((m) => 'html: ' + m),
    ];
    tjek(!fundet.length, n + ': koden «' + kort + '» kom ind i siden: ' + fundet.join(', '));
    tjek(await lager(side) === foerFjendtlig, n + ': koden «' + kort + '» må ikke ændre listen');
  }
  tjek(!dialoger.length, n + ': en fjendtlig kode åbnede en dialog: ' + dialoger.join(' | '));
  await side.waitForSelector('text=1 ret kunne ikke findes').catch(() => tjek(false, n + ': en ukendt ret skal tælles («1 ret kunne ikke findes»)'));
  await aabn(side, BASE, '#/hent/' + KODER[0][0]);
  await side.waitForSelector('#link-felt');
  await tjekLayout(side, n + ' linket kan ikke læses');
  await foto(side, n + '-ugeplan-fjendtlig');

  // 10. Listen på 360 px og på langs (844×390)
  await aabn(side, BASE, '#/indkoeb');
  await side.waitForSelector('.liste-tal');
  for (const [b, h] of [[360, 740], [844, 390]]) {
    await side.setViewportSize({ width: b, height: h });
    await vent(150);
    await tjekLayout(side, n + ' indkøbsliste ' + b + '×' + h);
    await foto(side, n + '-ugeplan-liste-' + b + 'x' + h);
    // Lange varenavne deles med bindestreg (som på forsidens kort), og tal og enhed står på samme linje: før stod der
    // «Madlavningsfl|øde» og «1 pakke (500 | g)» på 360 px (UI-review V2, 23-10)
    const v2 = await side.evaluate(() => {
      const udenDeling = [...document.querySelectorAll('.vare-navn')].filter((e) => {
        const cs = getComputedStyle(e);
        return (cs.hyphens || cs.webkitHyphens) !== 'auto';
      }).length;
      const delt = [];
      for (const e of document.querySelectorAll('li[data-vare] .vare-maengde')) {
        const t = e.firstChild;
        if (!t || t.nodeType !== 3) continue;
        for (const m of t.data.matchAll(/[\d½][\d,]*[ \u00a0]+[^ \u00a0()]+/g)) {
          const r = document.createRange();
          r.setStart(t, m.index);
          r.setEnd(t, m.index + m[0].length);
          if (new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size > 1) delt.push(m[0]);
        }
      }
      return { udenDeling, delt, ialt: document.querySelectorAll('li[data-vare] .vare-maengde').length };
    });
    tjek(!v2.udenDeling, n + ' indkøbsliste ' + b + '×' + h + ': ' + v2.udenDeling + ' varenavne deles uden bindestreg');
    tjek(v2.ialt > 0 && !v2.delt.length, n + ' indkøbsliste ' + b + '×' + h + ': tal og enhed delt over to linjer: ' + v2.delt.join(', ') + ' (' + v2.ialt + ' mængder)');
    // Varenavnet har plads til et ord på 12 bogstaver: på 360 px havde det 98 px, og «Gulerødder» og «Kidneybønner» blev
    // delt midt i ordet (UI-review 2, 23-10). Pladsen er fra navnets venstre kant til knappens indre højre kant
    if (b === 360) {
      const plads = await side.evaluate(() => [...document.querySelectorAll('li[data-vare] .vare')].filter((v) => !v.closest('.har-vi-afd')).map((v) => {
        const r = v.getBoundingClientRect();
        return Math.round(r.right - parseFloat(getComputedStyle(v).paddingRight) - v.querySelector('.vare-tekst').getBoundingClientRect().left);
      }));
      tjek(plads.length > 0 && Math.min(...plads) >= 130, n + ' indkøbsliste 360×740: varenavnet har mindst 130 px (mindst ' + Math.min(...plads) + ' px i ' + plads.length + ' varer)');
      maal.push(n + ' indkøbsliste 360×740: varenavnet har mindst ' + Math.min(...plads) + ' px');
    }
  }
  await side.setViewportSize(skaerm.viewport);
  tjek(!side.fejl.length, n + ' ugeplan: ' + side.fejl.join(' | '));
  await ctx.close();

  // 11. En af ugens retter kan ikke hentes: intet gemmes, og «Prøv igen» henter den
  const f = await nySide(browser, skaerm, { serviceWorkers: 'block' });
  await f.side.route('**/opskrifter/tunfrikadeller.json', (r) => r.abort());
  await f.side.goto(BASE + '/index.html#/hent/' + kode);
  await f.side.waitForSelector('text=Opskrifterne kunne ikke hentes').catch(() => tjek(false, n + ': en ret, der ikke kan hentes, skal give en fejl'));
  tjek(await lager(f.side) === null, n + ': listen må ikke gemmes uden alle ugens retter');
  await f.side.unroute('**/opskrifter/tunfrikadeller.json');
  await tryk(f.side, 'button:has-text("Prøv igen")');
  await venterPaa(f.side, () => location.hash === '#/indkoeb' && document.querySelector('.liste-tal'), null, n + ': «Prøv igen» skal hente retten og vise listen');
  tjek(JSON.parse(await lager(f.side) || '{}').kode === kode, n + ': efter «Prøv igen» skal listen være gemt');
  tjek(!f.side.fejl.filter((x) => !/tunfrikadeller\.json/.test(x)).length, n + ' ret fejler: ' + f.side.fejl.join(' | '));
  await f.ctx.close();

  // 12. Lageret er slået fra (privat browsing): en fast fejl, ikke en tom liste
  const p = await nySide(browser, skaerm, { serviceWorkers: 'block' });
  await p.ctx.addInitScript(() => { Storage.prototype.setItem = () => { throw new DOMException('Fuldt', 'QuotaExceededError'); }; });
  await p.side.goto(BASE + '/index.html#/hent/' + kode);
  await p.side.waitForSelector('text=Listen kunne ikke gemmes på telefonen').catch(() => tjek(false, n + ': et lager, der ikke kan skrives, skal give «Listen kunne ikke gemmes på telefonen»'));
  tjek(!p.side.fejl.length, n + ' uden lager: ' + p.side.fejl.join(' | '));
  await p.ctx.close();

  // 13. To faner med samme liste (linket trykket to gange): et tryk i hver fane gemmer begge afkrydsninger, og når den
  //     ene fane erstatter listen, skriver den anden aldrig den gamle uges afkrydsninger ind i den nye (code review U1, 23-10)
  const t = await nySide(browser, skaerm, { serviceWorkers: 'block' });
  // window.__ingenStorage stopper storage-hændelsen, før appen får den (lytteren her står først)
  await t.ctx.addInitScript(() => addEventListener('storage', (e) => { if (window.__ingenStorage) e.stopImmediatePropagation(); }));
  const fane2 = await t.ctx.newPage();
  fane2.fejl = [];
  fane2.on('pageerror', (e) => fane2.fejl.push('pageerror: ' + e.message));
  await t.side.goto(BASE + '/index.html#/hent/' + kode);
  await venterPaa(t.side, () => location.hash === '#/indkoeb' && document.querySelector('.liste-tal'), null, n + ' to faner: linket i fane 1 skal vise listen');
  await fane2.goto(BASE + '/index.html#/indkoeb');
  await fane2.waitForSelector('.liste-tal');
  const vid = await t.side.evaluate(() => [...document.querySelectorAll('li[data-vare]')].map((li) => li.dataset.vare));
  await tryk(t.side, 'li[data-vare="' + vid[0] + '"] .vare');
  await tryk(fane2, 'li[data-vare="' + vid[1] + '"] .vare');
  let to = JSON.parse(await lager(t.side) || '{}');
  tjek(JSON.stringify([...(to.koebt || [])].sort()) === JSON.stringify([vid[0], vid[1]].sort()),
    n + ' to faner: et tryk i hver fane skal gemme begge afkrydsninger (' + JSON.stringify(to.koebt) + ', ventede ' + vid[0] + ' og ' + vid[1] + ')');
  await venterPaa(t.side, (x) => document.querySelector('.liste-tal')?.textContent === x, '2 af ' + ialt + ' købt', n + ' to faner: fane 1 skal vise afkrydsningen fra fane 2');
  tjek(await fane2.locator('.liste-tal').textContent() === '2 af ' + ialt + ' købt', n + ' to faner: fane 2 viser begge afkrydsninger (' + await fane2.locator('.liste-tal').textContent() + ')');
  await tryk(t.side, 'li[data-vare="' + vid[2] + '"] .har-vi');
  to = JSON.parse(await lager(t.side) || '{}');
  tjek((to.harVi || []).join() === vid[2] && (to.koebt || []).length === 2, n + ' to faner: «Har vi» i fane 1 beholder fane 2s afkrydsning (' + JSON.stringify({ koebt: to.koebt, harVi: to.harVi }) + ')');
  // Fane 2 er ikke tegnet om (storage-hændelsen nåede ikke frem), da fane 1 krydsede en vare af. Et tryk på varen i fane 2,
  // hvor den står som ikke købt, skal krydse den af, ikke fjerne afkrydsningen (code review F1, 23-10)
  await fane2.evaluate(() => { window.__ingenStorage = true; });
  await tryk(t.side, 'li[data-vare="' + vid[3] + '"] .vare');
  tjek(await fane2.locator('li[data-vare="' + vid[3] + '"] .vare').getAttribute('aria-pressed') === 'false',
    n + ' to faner: fane 2 skal stå, som før fane 1 krydsede af (testens forudsætning)');
  await tryk(fane2, 'li[data-vare="' + vid[3] + '"] .vare');
  await fane2.evaluate(() => { window.__ingenStorage = false; });
  to = JSON.parse(await lager(t.side) || '{}');
  const pressed = await fane2.locator('li[data-vare="' + vid[3] + '"] .vare').getAttribute('aria-pressed');
  tjek(pressed === 'true' && (to.koebt || []).includes(vid[3]),
    n + ' to faner: et tryk i en fane, der ikke er tegnet om, gør det, knappen viste (aria-pressed ' + pressed + ', ' + JSON.stringify(to.koebt) + ')');
  // Fane 2 erstatter listen med næste uges. Fane 1 skal vise den nye liste, og et tryk dér gemmer kun det ene tryk
  await aabn(fane2, BASE, '#/hent/' + kode2);
  await fane2.waitForSelector('button:has-text("Erstat listen")');
  await tryk(fane2, 'button:has-text("Erstat listen")');
  await venterPaa(fane2, () => location.hash === '#/indkoeb' && document.querySelector('.liste-tal'), null, n + ' to faner: «Erstat listen» i fane 2');
  await venterPaa(t.side, (x) => document.querySelector('.liste-uge')?.textContent === x, 'Uge ' + ugeNr(uge2), n + ' to faner: fane 1 skal vise den nye uge, når fane 2 har erstattet listen');
  await tryk(t.side, 'li[data-vare]:not(.koebt) .vare');
  to = JSON.parse(await lager(t.side) || '{}');
  tjek(to.kode === kode2 && (to.koebt || []).length === 1 && !(to.harVi || []).length,
    n + ' to faner: efter erstatningen gemmer et tryk i fane 1 kun det ene tryk i den nye liste (' + JSON.stringify({ kode: to.kode === kode2 ? 'kode2' : to.kode, koebt: to.koebt, harVi: to.harVi }) + ')');
  tjek(!t.side.fejl.length && !fane2.fejl.length, n + ' to faner: ' + [...t.side.fejl, ...fane2.fejl].join(' | '));
  await t.ctx.close();
  maal.push(n + ' ugeplan: listen har ' + ialt + ' varer i ' + F.afd.length + ' afdelinger og ' + F.basis.length + ' basisvarer; ' + KODER.length + ' fjendtlige koder');
}

// ---------- Den voksnes ugeplan: voksendelens forside (#/voksen, v11) ----------

const UGE = 'kog-uge-v1';
const ugeLager = (side) => side.evaluate((k) => JSON.parse(localStorage.getItem(k) || 'null'), UGE);
const minutter = (iso) => {
  const m = /^PT(?:(\d+)H)?(?:(\d+)M)?$/.exec(iso || '');
  return m ? Number(m[1] || 0) * 60 + Number(m[2] || 0) : null;
};

// Summen i bunden, regnet her fra opskrifternes JSON: prisen for de valgte portioner og dagene med grønt
function sumTekst(H, dage) {
  let kr = 0;
  let g = 0;
  for (const d of dage) {
    if (!d) continue;
    const t = H.RETTER[d.ret].tumbi;
    kr += (t.pris_kr * d.n) / t.portioner;
    if (t.groent_g > 0) g++;
  }
  // Hårde mellemrum i begge led, så «dage» ikke står alene på næste linje (UI-review V6, 23-10)
  return 'Ca.\u00a0' + Math.round(kr / 10) * 10 + '\u00a0kr.\u00a0· grønt\u00a0' + g + '\u00a0af\u00a07\u00a0dage';
}

// Planen på forsiden: rettens navn og dagens portioner pr. dag (null for en tom dag)
const raekker = (side) => side.evaluate(() => [...document.querySelectorAll('.voksen-uge > .voksen-dag')].map((d) => (d.classList.contains('voksen-dag-tom')
  ? null : { navn: d.querySelector('.voksen-dag-ret-navn').textContent, under: (d.querySelector('.voksen-dag-under')?.textContent || '').replace(/\s+/g, ' ') })));
const tekstAf = (side, sel) => side.evaluate((s) => (document.querySelector(s)?.textContent || '').replace(/\s+/g, ' ').trim(), sel);
const fokusNu = (side) => side.evaluate(() => document.activeElement?.dataset.fokus || '');

// Arket under en udfyldt dag (portionerne, «Byt ret», «Fjern», «Åbn retten»): foldes ud med et tryk på dagen, når det
// ikke står der. Det glemmes, når man går til en anden side i voksendelen
async function aabnArk(H, side, i) {
  if (await side.locator('[data-fokus="dag-' + i + '"][aria-expanded="true"]').count()) return;
  await H.tryk(side, '[data-fokus="dag-' + i + '"]');
  await side.waitForSelector('#dag-ark-' + i);
}
// Review M2 (22-11, v15): arkets fire knapper under dag i stod i tre ujævne rækker på 360, 390 og 768 px. Hver række er nu
// enten én knap i hele bredden eller to lige brede knapper, og kanterne flugter med knappernes gitter. Rækkefølgen på
// skærmen er DOM'ens (Tab følger det, man ser), og alle er mindst 48 px. På telefonen (højst 700 px) er rækkerne
// «Åbn retten» / «Vis på iPad'en» / «Byt ret» og «Fjern», og gitteret er hele arkets bredde
async function tjekArkKnapper(H, side, i, bredde, hvor) {
  const m = await side.evaluate((nr) => {
    const ark = document.getElementById('dag-ark-' + nr);
    const g = ark?.querySelector('.voksen-dag-handlinger');
    if (!g) return null;
    const rund = (r) => ({ v: Math.round(r.left), h: Math.round(r.right), t: Math.round(r.top), b: Math.round(r.width), hoej: Math.round(r.height) });
    const st = getComputedStyle(ark);
    const a = ark.getBoundingClientRect();
    return {
      gitter: rund(g.getBoundingClientRect()),
      arkIndhold: { v: Math.round(a.left + parseFloat(st.paddingLeft)), h: Math.round(a.right - parseFloat(st.paddingRight)) },
      knapper: [...g.querySelectorAll('.knap')].map((k) => ({ tekst: k.textContent.trim(), ...rund(k.getBoundingClientRect()) })),
    };
  }, i);
  if (!m) { H.tjek(false, hvor + ': arkets knapper findes ikke'); return; }
  const raekker = [];
  for (const k of m.knapper) {
    const r = raekker.find((x) => Math.abs(x[0].t - k.t) <= 1);
    if (r) r.push(k); else raekker.push([k]);
  }
  const ens = (x, y) => Math.abs(x - y) <= 1;
  const fejl = [];
  raekker.forEach((r, nr) => {
    const navne = r.map((k) => k.tekst).join(' | ');
    if (r.length === 1 && !(ens(r[0].v, m.gitter.v) && ens(r[0].h, m.gitter.h))) fejl.push('række ' + (nr + 1) + ' (' + navne + ') står alene uden at fylde rækken');
    if (r.length === 2 && !(ens(r[0].v, m.gitter.v) && ens(r[1].h, m.gitter.h) && ens(r[0].b, r[1].b))) fejl.push('række ' + (nr + 1) + ' (' + navne + ') er ikke to lige brede knapper fra kant til kant');
    if (r.length > 2) fejl.push('række ' + (nr + 1) + ' har ' + r.length + ' knapper (' + navne + ')');
  });
  const visuel = raekker.flat().map((k) => k.tekst).join();
  if (visuel !== m.knapper.map((k) => k.tekst).join()) fejl.push('rækkefølgen på skærmen (' + visuel + ') er ikke DOM\'ens');
  const smaa = m.knapper.filter((k) => k.b < 48 || k.hoej < 48).map((k) => k.tekst + ' ' + k.b + '×' + k.hoej);
  if (smaa.length) fejl.push('under 48 px: ' + smaa.join(', '));
  if (bredde <= 700) {
    const forventet = [["Åbn retten"], ["Vis på iPad'en"], ['Byt ret', 'Fjern']];
    if (JSON.stringify(raekker.map((r) => r.map((k) => k.tekst))) !== JSON.stringify(forventet)) fejl.push('rækkerne på telefonen er ' + JSON.stringify(raekker.map((r) => r.map((k) => k.tekst))));
    if (!(ens(m.gitter.v, m.arkIndhold.v) && ens(m.gitter.h, m.arkIndhold.h))) fejl.push('gitteret (' + m.gitter.v + '-' + m.gitter.h + ') fylder ikke arket (' + m.arkIndhold.v + '-' + m.arkIndhold.h + ')');
  }
  H.tjek(!fejl.length, hvor + ': arkets knapper står i hele rækker med flugtende kanter (' + (fejl.join('; ') || raekker.map((r) => r.map((k) => k.tekst + ' ' + k.b + 'px').join(' | ')).join(' / ')) + ')');
}
// «Mere» (ugeplanens handlinger og familien) fra forsiden, og «Tilbage» til forsiden
async function tilMere(H, side) {
  await H.tryk(side, '[data-fokus="mere"]');
  await side.waitForSelector('main.voksen-mere-side');
}
async function tilForsiden(H, side) {
  await H.tryk(side, 'main .knap[aria-label="Tilbage til voksendelen"]');
  await side.waitForSelector('main.voksen-forside .voksen-uge');
}
// Tab, til elementet med data-fokus har fokus (højst maks tryk)
async function tabTil(side, fokus, maks = 60) {
  for (let i = 0; i < maks; i++) {
    await side.keyboard.press('Tab');
    if (await fokusNu(side) === fokus) return true;
  }
  return false;
}
// Antal varer på listen til dagene (uden basisvarerne), som boblen «Indkøbsliste» skal vise det
const antalVarer = (H, dage) => forventet(H, dage).afd.reduce((s, a) => s + a.varer.length, 0);

const fakeDeling = () => {
  window.__delt = [];
  window.__delAfbryd = false;
  Object.defineProperty(navigator, 'share', {
    configurable: true,
    value: (d) => {
      window.__delt.push(JSON.parse(JSON.stringify(d)));
      return window.__delAfbryd ? Promise.reject(new DOMException('Lukket', 'AbortError')) : Promise.resolve();
    },
  });
};

// Står elementet helt inden for skærmen, som den står nu (uden at rulle)? Venter op til 3 s, så en blød rulning kan nå
// at blive færdig (UI-review V1, 23-10)
const sesHelt = (side, sel) => side.waitForFunction((s) => {
  const r = document.querySelector(s)?.getBoundingClientRect();
  return Boolean(r) && r.top >= 0 && r.bottom <= innerHeight;
}, sel, { timeout: 3000 }).then(() => true, () => false).then(async (ok) => {
  const r = await side.evaluate((s) => { const b = document.querySelector(s)?.getBoundingClientRect(); return b ? Math.round(b.top) + '-' + Math.round(b.bottom) + ' af ' + innerHeight : 'findes ikke'; }, sel);
  return { ok, r };
});

// Linjer med led delt af « · » (metalinjen under retten, summen): leddene, der er brudt over to linjer (UI-review V5 og
// V6, 23-10). At prikken ikke står ved linjens kant, måler test/e2e-skaermfund.js (fund 7). sel: elementerne, der måles.
// En tekst med prik uden led (<span class="led">) meldes også, så tjekket ikke bliver tomt i stilhed
const brudteLed = (side, sel) => side.evaluate((s) => {
  const delt = [];
  for (const e of document.querySelectorAll(s)) {
    if (e.textContent.includes('·') && !e.querySelector('.led')) delt.push('uden led: ' + e.textContent);
    for (const led of e.querySelectorAll('.led')) {
      if (new Set([...led.getClientRects()].filter((x) => x.width > 0).map((x) => Math.round(x.top))).size > 1) delt.push(led.textContent);
    }
  }
  return delt;
}, sel);

async function oversigtIpad(browser, H) {
  const { BASE, SKAERME, RETTER, nySide, tjek, tjekLayout, tjekKnapOrd, foto, tryk, hold, vent, venterPaa, h1, maal } = H;
  const skaerm = SKAERME[0];
  const n = skaerm.navn;
  // Lav skærm (KOMPAKT i js/voksen-del.js): filtrene starter foldet sammen og foldes sammen efter et valg
  const kompakt = skaerm.viewport.width <= 700 || skaerm.viewport.height <= 900;
  console.log('[' + n + '] ugeplan: forsiden, vælg-tilstanden, arket under dagen, Send til telefon og Ny uge');
  const IPLAN = Object.keys(RETTER).filter((id) => RETTER[id].tumbi.ugeplan === true);
  const { ctx, side } = await nySide(browser, skaerm, { serviceWorkers: 'block' });
  await ctx.addInitScript(fakeDeling);

  // 1. Forsiden: ugeplanen er voksendelens forside bag et hold («Ugeplan: hold»). Et kort tryk bliver på forsiden
  await side.goto(BASE + '/index.html');
  await side.waitForSelector('.voksen-knap');
  await tryk(side, '.voksen-knap');
  tjek(!(await hash(side)).startsWith('#/voksen'), n + ': et kort tryk på «Ugeplan» må ikke åbne voksendelen');
  tjek(await side.locator('.voksen-knap.mind').count() === 1, n + ': et kort tryk på «Ugeplan» skal vise, at knappen skal holdes');
  await hold(side, '.voksen-knap');
  await venterPaa(side, () => location.hash === '#/voksen' && document.querySelector('main.voksen-forside .voksen-uge'), null, n + ': holdet på «Ugeplan» skal åbne ugeplanen');

  // 2. En tom plan: syv tomme dage med «+ Vælg ret», hjælpen med «Lad børnene vælge», ingen sum og intet tal på listen
  tjek(await h1(side) === 'Ugeplan', n + ': forsidens overskrift (' + await h1(side) + ')');
  tjek(JSON.stringify(await raekker(side)) === JSON.stringify(Array(7).fill(null)), n + ': en ny plan har syv tomme dage');
  const tom = await side.evaluate(() => ({
    hjaelp: document.querySelector('.voksen-uge-tom p')?.textContent || '',
    boern: (document.querySelector('.voksen-uge-tom [data-fokus="boern"]')?.textContent || '').trim(),
    hent: (document.querySelector('.voksen-uge-tom [data-fokus="hent-telefon"]')?.textContent || '').trim(),
    sum: document.querySelectorAll('.uge-sum').length,
    tal: document.querySelectorAll('.voksen-boble-tal').length,
    vaelg: [...document.querySelectorAll('.voksen-dag-vaelg')].map((e) => e.textContent.trim()),
  }));
  tjek(tom.hjaelp.startsWith('Ugen er tom.') && tom.boern === 'Lad børnene vælge' && tom.hent === 'Hent fra telefonen' && !tom.sum && !tom.tal && tom.vaelg.length === 7 && tom.vaelg.every((t) => t === 'Vælg ret'),
    n + ': den tomme uge har hjælpen, «Lad børnene vælge», «Hent fra telefonen», «Vælg ret» på alle dage, ingen sum og intet tal ved listen (' + JSON.stringify(tom) + ')');
  tjek((await tekstAf(side, '.voksen-undertitel')).startsWith('Uge ' + ugeNr(planMandag(new Date())) + ' · '), n + ': ugenummeret (' + await tekstAf(side, '.voksen-undertitel') + ')');
  await tjekLayout(side, n + ' tom ugeplan');
  await tjekKnapOrd(side, '.voksen-bobler .knap, .voksen-dag-vaelg, .voksen-boern', n + ' tom ugeplan');
  await foto(side, n + '-ugeplan-tom');
  // v18: «Hent fra telefonen» åbner «Mere» med fokus i feltet til linket, og feltet er rullet frem, så det kan ses
  await tryk(side, '.voksen-uge-tom [data-fokus="hent-telefon"]');
  await venterPaa(side, () => location.hash === '#/voksen/mere' && document.activeElement?.id === 'plan-link-felt', null, n + ': «Hent fra telefonen» åbner «Mere» med fokus i feltet til linket');
  await vent(800);
  const felt = await side.evaluate(() => { const r = document.getElementById('plan-link-felt').getBoundingClientRect(); return { top: Math.round(r.top), bund: Math.round(r.bottom), H: innerHeight }; });
  tjek(felt.top >= 0 && felt.bund <= felt.H, n + ': feltet til linket kan ses efter «Hent fra telefonen» (' + JSON.stringify(felt) + ')');
  await side.evaluate(() => { location.hash = '#/voksen'; });
  await venterPaa(side, () => document.querySelector('main.voksen-forside .voksen-uge'), null, n + ': tilbage på ugeplanen efter «Mere»');
  await vent(400);

  // 3. Mandag: den tomme dag åbner vælg-tilstanden med alle retter i ugeplanen, filtrene, rækkefølgen og «Vælg»
  await tryk(side, '[data-fokus="dag-0"]');
  await venterPaa(side, () => location.hash === '#/voksen/dag/1' && document.querySelector('main.voksen-vaelg .voksen-raekke'), null, n + ': den tomme mandag skal åbne vælg-tilstanden');
  tjek(await h1(side) === 'Vælg ret til mandag', n + ': vælg-tilstandens overskrift (' + await h1(side) + ')');
  const ids = () => side.evaluate(() => [...document.querySelectorAll('main.voksen-vaelg .voksen-liste .voksen-raekke')].map((r) => r.dataset.ret));
  tjek((await ids()).length === IPLAN.length, n + ': vælg-tilstanden skal vise alle ' + IPLAN.length + ' retter i ugeplanen (' + (await ids()).length + ')');
  await tjekLayout(side, n + ' vælg ret');
  await foto(side, n + '-ugeplan-vaelg-ret');
  // En chip i filtrene: er de foldet sammen, foldes de ud først
  const chip = async (fokus) => {
    if (!await side.evaluate(() => document.querySelector('main .voksen-filtre').open)) await tryk(side, 'main .voksen-filtre > summary');
    await tryk(side, '[data-fokus="' + fokus + '"]');
  };
  const sorteret = (a) => JSON.stringify([...a].sort());
  await chip('filter-hurtig');
  const hurtige = IPLAN.filter((id) => erLynhurtig(lavModel(RETTER[id])));
  tjek(hurtige.length > 1 && sorteret(await ids()) === sorteret(hurtige), n + ': «Hurtig» viser de ' + hurtige.length + ' lynhurtige retter (' + (await ids()).join(', ') + ')');
  tjek(await side.locator('[data-fokus="filter-hurtig"]').getAttribute('aria-pressed') === 'true', n + ': et valgt filter har aria-pressed');
  tjek(await fokusNu(side) === (kompakt ? 'filtre-vaelg' : 'filter-hurtig'), n + ': fokus står på ' + (kompakt ? 'linjen med valget, når filtrene foldes sammen' : 'filteret') + ' (' + await fokusNu(side) + ')');
  await chip('sorter-billig');
  const pp = (id) => RETTER[id].tumbi.pris_kr / RETTER[id].tumbi.portioner;
  const foersteBillig = (await ids())[0];
  tjek(pp(foersteBillig) === Math.min(...hurtige.map(pp)), n + ': «Billigst først» sætter den billigste pr. portion først (' + foersteBillig + ')');
  tjek(await tekstAf(side, 'main .voksen-filtre-valgt') === 'Hurtig, Billigst først', n + ': linjen siger, hvad der er valgt (' + await tekstAf(side, 'main .voksen-filtre-valgt') + ')');
  await chip('filter-hurtig');
  await chip('sorter-billig');
  tjek((await ids()).length === IPLAN.length, n + ': uden filtre står alle retter der igen');
  // «Højst 40 min» fra den gamle «Vælg ret» (review F1, 16-11): kun retterne på højst 40 minutter i alt
  await chip('sorter-hverdag');
  const hverdag = IPLAN.filter((id) => { const t = lavModel(RETTER[id]).minutter; return t > 0 && t <= 40; });
  tjek(hverdag.length > hurtige.length && sorteret(await ids()) === sorteret(hverdag), n + ': «Højst 40 min» viser de ' + hverdag.length + ' retter på højst 40 min (' + (await ids()).length + ')');
  await chip('sorter-hverdag');
  tjek((await ids()).length === IPLAN.length, n + ': uden «Højst 40 min» står alle retter der igen');
  await tryk(side, 'li[data-ret="koedsovs"] .vaelg-ret');
  await venterPaa(side, () => location.hash === '#/voksen' && document.querySelector('.voksen-dag[data-dag="0"][data-ret="koedsovs"]'), null, n + ': «Vælg» skal gå til forsiden med mandag udfyldt');
  const uge = planMandag(new Date());
  let gemt = await ugeLager(side);
  tjek(gemt && gemt.uge === uge && JSON.stringify(gemt.dage[0]) === JSON.stringify({ ret: 'koedsovs', af: 'bo', n: 4 }),
    n + ': mandag skal gemmes som kødsovs, valgt af Bo, 4 pers. (' + JSON.stringify(gemt && gemt.dage[0]) + ')');
  tjek(await fokusNu(side) === 'dag-0', n + ': fokus står på mandag efter valget (' + await fokusNu(side) + ')');
  // Onsdag og fredag
  for (const [i, id] of [[2, 'tunfrikadeller'], [4, 'chorizo-pasta']]) {
    await tryk(side, '[data-fokus="dag-' + i + '"]');
    await side.waitForSelector('li[data-ret="' + id + '"] .vaelg-ret');
    await tryk(side, 'li[data-ret="' + id + '"] .vaelg-ret');
    await side.waitForSelector('.voksen-dag[data-dag="' + i + '"][data-ret="' + id + '"]');
  }
  let r = await raekker(side);
  tjek(r[0] && r[0].navn === RETTER.koedsovs.name && r[0].under === '4 portioner' && r[2] && r[2].navn === RETTER.tunfrikadeller.name && r[4] && r[1] === null,
    n + ': forsiden skal vise mandag, onsdag og fredag: ' + JSON.stringify(r));
  let dage = (await ugeLager(side)).dage.map((d) => (d ? { ret: d.ret, n: d.n } : null));
  tjek(await tekstAf(side, '.voksen-boble-tal') === antalVarer(H, dage) + ' varer', n + ': «Indkøbsliste» har tallet ' + antalVarer(H, dage) + ' varer (' + await tekstAf(side, '.voksen-boble-tal') + ')');

  // 4. Arket under onsdag: tid, pris, grønt og kniv, hvem der valgte, portionerne og de fire handlinger. + to gange og
  //    − én gang: fokus bliver på knappen, og dagen siger 5 portioner. Escape lukker arket
  await aabnArk(H, side, 2);
  const ark = await side.evaluate(() => {
    const a = document.getElementById('dag-ark-2');
    const k = document.querySelector('[data-fokus="dag-2"]');
    return { udfoldet: k.getAttribute('aria-expanded'), styrer: k.getAttribute('aria-controls'), af: a.querySelector('.dag-af')?.textContent || '',
      meta: Boolean(a.querySelector('.dag-meta')), knapper: [...a.querySelectorAll('.voksen-dag-handlinger .knap')].map((b) => b.textContent.trim()) };
  });
  tjek(ark.udfoldet === 'true' && ark.styrer === 'dag-ark-2' && ark.af === 'Valgt af Bo' && ark.meta && ark.knapper.join() === "Åbn retten,Vis på iPad'en,Byt ret,Fjern",
    n + ': arket under onsdag har metalinjen, «Valgt af Bo» og Åbn retten, Vis på iPad\'en, Byt ret og Fjern (' + JSON.stringify(ark) + ')');
  for (const k of ['plus', 'plus', 'minus']) await tryk(side, '[data-fokus="dag-2-' + k + '"]');
  gemt = await ugeLager(side);
  r = await raekker(side);
  tjek(gemt.dage[2].n === 5 && r[2].under === '5 portioner' && await tekstAf(side, '#dag-ark-2 .stepper-tal') === '5 pers.',
    n + ': onsdag skal have 5 portioner (' + gemt.dage[2].n + ', ' + r[2].under + ')');
  tjek(await fokusNu(side) === 'dag-2-minus', n + ': fokus bliver på «−»');
  dage = gemt.dage.map((d) => (d ? { ret: d.ret, n: d.n } : null));
  tjek(await side.locator('.uge-sum').textContent() === sumTekst(H, dage), n + ': summen (' + await side.locator('.uge-sum').textContent() + ', ventede ' + sumTekst(H, dage) + ')');
  await tjekLayout(side, n + ' ugeplan');
  await foto(side, n + '-ugeplan', { fullPage: true });
  await side.keyboard.press('Escape');
  await venterPaa(side, () => !document.getElementById('dag-ark-2'), null, n + ': Escape lukker arket');
  tjek(await fokusNu(side) === 'dag-2' && await side.locator('[data-fokus="dag-2"]').getAttribute('aria-expanded') === 'false', n + ': efter Escape står fokus på onsdag (' + await fokusNu(side) + ')');

  // 5. Den hele plan læses, før der gemmes: kan onsdagens opskrift ikke hentes, står dagen stadig der, også når en
  // anden dag ændres (code review af trin 1-5)
  await side.route('**/opskrifter/tunfrikadeller.json', (x) => x.abort());
  await side.reload();
  await forbiLaasen(H, side, '.voksen-uge');
  tjek((await tekstAf(side, '.voksen-dag[data-dag="2"] .voksen-dag-under')).includes('kunne ikke hentes'), n + ': en ret, der ikke kan hentes, skal sige det');
  await aabnArk(H, side, 0);
  await tryk(side, '[data-fokus="dag-0-plus"]');
  gemt = await ugeLager(side);
  tjek(JSON.stringify(gemt.dage[2]) === JSON.stringify({ ret: 'tunfrikadeller', af: 'bo', n: 5 }) && gemt.dage[0].n === 5,
    n + ': onsdag må ikke forsvinde, når mandag ændres, mens onsdagens opskrift ikke kan hentes (' + JSON.stringify(gemt.dage) + ')');
  // «Del som tekst» (under «Mere») siger, at onsdag mangler på listen, i teksten og i beskeden (code review U5, 23-10).
  // Delearkets liste (window.__delt) starter forfra ved genindlæsningen herunder
  const MANGLER = 'Én dag mangler på listen, fordi opskriften ikke kunne hentes.';
  await tilMere(H, side);
  await tryk(side, 'button:has-text("Del som tekst")');
  await venterPaa(side, () => window.__delt.length === 1, null, n + ': «Del som tekst» skal åbne delearket, også når en opskrift mangler');
  const manglerDelt = (await side.evaluate(() => (window.__delt[0] || {}).text)) || '';
  tjek(manglerDelt.startsWith('Indkøbsliste uge ' + ugeNr(uge) + '\n\n' + MANGLER + '\n\n'), n + ': teksten siger under overskriften, at en dag mangler (' + manglerDelt.slice(0, 90) + ')');
  tjek((await side.locator('.uge-besked').textContent()).endsWith(MANGLER), n + ': beskeden siger, at en dag mangler på listen');
  await side.unroute('**/opskrifter/tunfrikadeller.json');
  await tilForsiden(H, side);
  await aabnArk(H, side, 0);
  await tryk(side, '[data-fokus="dag-0-minus"]'); // mandag tilbage til 4
  await side.reload();
  await forbiLaasen(H, side, '.voksen-uge');

  // 6. Fjern fredag: dagen er tom igen, og fokus står på den
  await aabnArk(H, side, 4);
  await tryk(side, '[data-fokus="dag-4-fjern"]');
  gemt = await ugeLager(side);
  tjek(gemt.dage[4] === null && (await raekker(side))[4] === null, n + ': «Fjern» gør fredag tom');
  tjek(await fokusNu(side) === 'dag-4', n + ': fokus går til fredag, der nu siger «Vælg ret» (' + await fokusNu(side) + ')');
  dage = gemt.dage.map((d) => (d ? { ret: d.ret, n: d.n } : null));
  const kode = kod(uge, dage);

  // 7. Send til telefon (under «Mere»): delearket får linket, og linket åbner den samme liste på en telefon
  await tilMere(H, side);
  await tryk(side, 'button:has-text("Send til telefon")');
  await venterPaa(side, () => window.__delt.length === 1, null, n + ': «Send til telefon» skal åbne delearket');
  const delt = await side.evaluate(() => window.__delt);
  tjek(delt[0] && delt[0].url === BASE + '/index.html#/hent/' + kode && delt[0].title === 'Indkøbsliste uge ' + ugeNr(uge),
    n + ': delearket skal have linket til ugens kode (' + JSON.stringify(delt[0]) + ')');
  tjek((await side.locator('.uge-besked').textContent()).includes('Åbn linket på telefonen'), n + ': efter delingen står, hvad man gør på telefonen');
  tjek(await fokusNu(side) === 'send', n + ': fokus bliver på «Send til telefon»');
  let syn = await sesHelt(side, '.uge-besked');
  tjek(syn.ok, n + ': beskeden efter «Send til telefon» står inden for skærmen (' + syn.r + ')');
  const tlf = await nySide(browser, SKAERME[1], { serviceWorkers: 'block' });
  await tlf.side.goto(delt[0].url);
  await venterPaa(tlf.side, () => location.hash === '#/indkoeb' && document.querySelector('.liste-tal'), null, n + ': linket fra delearket skal åbne listen på telefonen');
  const F = forventet(H, dage);
  const tlfListe = await listeNu(tlf.side);
  tjek(JSON.stringify(tlfListe.afd) === JSON.stringify(F.afd), n + ': telefonens liste skal være ugens varer: ' + JSON.stringify(tlfListe.afd));
  tjek(!tlf.side.fejl.length, n + ' telefonen: ' + tlf.side.fejl.join(' | '));
  await tlf.ctx.close();
  // Lukker man delearket selv, sker der ingenting
  await side.evaluate(() => { window.__delAfbryd = true; });
  await tryk(side, 'button:has-text("Send til telefon")');
  await vent(200);
  tjek((await side.locator('.uge-besked').textContent()).includes('Åbn linket på telefonen'), n + ': et lukket deleark ændrer ikke beskeden');
  await side.evaluate(() => { window.__delAfbryd = false; });

  // 8. Del som tekst: én vare pr. linje under afdelingernes overskrifter
  await tryk(side, 'button:has-text("Del som tekst")');
  await venterPaa(side, () => window.__delt.length === 3, null, n + ': «Del som tekst» skal åbne delearket');
  const tekst = (await side.evaluate(() => window.__delt[2])).text;
  tjek(tekst === 'Indkøbsliste uge ' + ugeNr(uge) + '\n\n' + listeTekst(F.varer), n + ': teksten skal være tekst() af ugens varer');
  syn = await sesHelt(side, '.uge-besked');
  tjek(syn.ok, n + ': beskeden efter «Del som tekst» står inden for skærmen (' + syn.r + ')');
  tjek(await side.locator('a.knap[href="print.html?uge"]').count() === 1, n + ': «Print» skal pege på print.html?uge');
  await foto(side, n + '-ugeplan-sendt');

  // 9. Ny uge (under «Mere»): et kort tryk gør intet, et hold på 2 s tømmer planen
  await tryk(side, '.ny-uge');
  tjek((await ugeLager(side)).dage.filter(Boolean).length === 2, n + ': et kort tryk på «Ny uge» må ikke tømme planen');
  await hold(side, '.ny-uge');
  await side.waitForSelector('text=Planen er tømt');
  const tomtBrud = await brudt(side, '.uge-besked', /[uU]ge\s\d+/);
  tjek(!tomtBrud.length, n + ': «uge NN» står samlet i «Planen er tømt» (' + tomtBrud.join(', ') + ')');
  gemt = await ugeLager(side);
  tjek(gemt.dage.every((d) => d === null) && gemt.uge === planMandag(new Date()), n + ': «Ny uge» tømmer planen (' + JSON.stringify(gemt.dage) + ')');
  await tilForsiden(H, side);
  tjek(JSON.stringify(await raekker(side)) === JSON.stringify(Array(7).fill(null)), n + ': forsiden er tom efter «Ny uge»');

  // 10. Forsiden og «Mere» på en telefon (360 og 390 px), iPad'en på højkant og på langs og desktop: ingen vandret rulning,
  //     knapper på mindst 48 px uden et ord alene på en linje, metalinjen og summen brydes kun mellem leddene, «Fjern» står
  //     på linje med «Byt ret», og «Ny uge» står samlet
  await side.evaluate((p) => { localStorage.setItem('kog-uge-v1', JSON.stringify(p)); }, { ...gemt, dage: [{ ret: 'koedsovs', af: 'rosa', n: 4 }, null, { ret: 'tunfrikadeller', af: 'pip', n: 12 }, null, null, { ret: 'bolognese-one-pot', af: 'bo', n: 6 }, null] });
  await side.reload();
  await forbiLaasen(H, side, '.voksen-uge');
  for (const [b, h] of [[360, 740], [390, 844], [820, 1180], [1180, 820], [1280, 800]]) {
    await side.setViewportSize({ width: b, height: h });
    await vent(150);
    const hvor = n + ' ugeplan ' + b + '×' + h;
    await aabnArk(H, side, 2);
    await side.evaluate(() => scrollTo(0, 0));
    await tjekLayout(side, hvor);
    await tjekKnapOrd(side, '.voksen-bobler .knap, .voksen-dag-vaelg, .voksen-dag-handlinger .knap, .voksen-bund .knap', hvor);
    await foto(side, n + '-ugeplan-' + b + 'x' + h, { fullPage: true });
    const led = await brudteLed(side, '.voksen-dag-ark .dag-meta');
    tjek(!led.length, hvor + ': metalinjen brydes kun mellem leddene (brudt: ' + led.join(' | ') + ')');
    const sumLed = await brudteLed(side, '.uge-sum');
    tjek(!sumLed.length, hvor + ': summen brydes kun mellem leddene (brudt: ' + sumLed.join(' | ') + ')');
    // «Fjern» står på linje med «Byt ret»: på 390 og 360 px brød «Fjern» alene ned på sin egen linje (UI-review 27-10)
    const linje = await side.evaluate(() => {
      const top = (s) => Math.round(document.querySelector(s)?.getBoundingClientRect().top ?? -1);
      return { byt: top('[data-fokus="dag-2-byt"]'), fjern: top('[data-fokus="dag-2-fjern"]') };
    });
    tjek(linje.byt >= 0 && linje.byt === linje.fjern, hvor + ': «Fjern» står på linje med «Byt ret» (' + JSON.stringify(linje) + ')');
    await tjekArkKnapper(H, side, 2, b, hvor);
    await tilMere(H, side);
    await tjekLayout(side, hvor + ' «Mere»');
    await tjekKnapOrd(side, '.voksen-mere-side .voksen-knapper .knap, .voksen-mere-side .boern-vaelger', hvor + ' «Mere»');
    const nyBrud = await brudt(side, '.ny-uge', /Ny\suge/);
    tjek(!nyBrud.length, hvor + ': «Ny uge» står samlet på knappen (' + nyBrud.join(', ') + ')');
    await foto(side, n + '-ugeplan-mere-' + b + 'x' + h, { fullPage: true });
    await tilForsiden(H, side);
  }

  // 11. Kan valget i vælg-tilstanden ikke gemmes (lageret er fuldt), står beskeden ved retten, og man bliver i
  //     vælg-tilstanden. Et nyt tryk gemmer, når lageret virker igen (code review U2, 23-10)
  await side.setViewportSize(skaerm.viewport);
  await side.evaluate(() => {
    const gl = Storage.prototype.setItem;
    Storage.prototype.setItem = function (noegle, v) {
      if (window.__lagerFejl && noegle === 'kog-uge-v1') throw new DOMException('Fuldt', 'QuotaExceededError');
      return gl.call(this, noegle, v);
    };
    window.__lagerFejl = true;
  });
  await valgHash(side, '#/voksen/dag/2');
  await side.waitForSelector('li[data-ret="koedsovs"] .vaelg-ret');
  const foerFejl = JSON.stringify(await ugeLager(side));
  await tryk(side, 'li[data-ret="koedsovs"] .vaelg-ret');
  await venterPaa(side, () => document.querySelector('.uge-besked.fejl'), null, n + ': et valg, der ikke kan gemmes, skal sige det i vælg-tilstanden');
  tjek(await hash(side) === '#/voksen/dag/2', n + ': et valg, der ikke kan gemmes, bliver i vælg-tilstanden (' + await hash(side) + ')');
  tjek(JSON.stringify(await ugeLager(side)) === foerFejl, n + ': intet gemmes, når lageret fejler');
  tjek(await side.evaluate(() => Boolean(document.querySelector('li[data-ret="koedsovs"] .uge-besked.fejl'))), n + ': fejlbeskeden står ved retten, der blev valgt');
  tjek(await side.evaluate(() => document.activeElement?.closest('[data-ret]')?.dataset.ret) === 'koedsovs', n + ': fokus bliver på rettens knap');
  await tjekLayout(side, n + ' vælg ret: kunne ikke gemme');
  await foto(side, n + '-ugeplan-vaelg-ret-fejl');
  await side.evaluate(() => { window.__lagerFejl = false; });
  // (Uden rettelsen står siden nu på forsiden: tilbage til dagen, så resten af testen kan køre videre)
  if (await hash(side) !== '#/voksen/dag/2') {
    await valgHash(side, '#/voksen/dag/2');
    await side.waitForSelector('li[data-ret="koedsovs"] .vaelg-ret');
  }
  await tryk(side, 'li[data-ret="koedsovs"] .vaelg-ret');
  await venterPaa(side, () => location.hash === '#/voksen' && document.querySelector('.voksen-dag[data-dag="1"][data-ret="koedsovs"]'), null, n + ': når lageret virker igen, gemmer «Vælg» og går til forsiden');
  tjek(((await ugeLager(side)).dage[1] || {}).ret === 'koedsovs' && !(await side.locator('.uge-besked.fejl').count()),
    n + ': tirsdag er gemt, og fejlbeskeden er væk (' + JSON.stringify((await ugeLager(side)).dage[1]) + ')');
  tjek(!side.fejl.filter((x) => !/tunfrikadeller\.json/.test(x)).length, n + ' ugeplanen: ' + side.fejl.join(' | '));
  await ctx.close();
  maal.push(n + ' ugeplan: ' + IPLAN.length + ' retter i ugeplanen, ' + hurtige.length + ' lynhurtige');
}

// «Mere grønt i maden»: prisen er lavere, og metalinjen siger hvorfor, både i arket under dagen og i vælg-tilstanden (begge
// får retten i udgaven med mere grønt). Retter uden en udgave, og alle retter med kontakten fra, siger det ikke (UI-review
// 02-11)
async function mereGroentLinje(browser, H) {
  const { BASE, SKAERME, RETTER, nySide, tjek, venterPaa } = H;
  const skaerm = SKAERME[0];
  const n = skaerm.navn;
  console.log('[' + n + '] ugeplan: «mere grønt» i metalinjen');
  const IPLAN = Object.keys(RETTER).filter((id) => RETTER[id].tumbi.ugeplan === true);
  const medGroent = IPLAN.filter((id) => 'mere_groent' in RETTER[id].tumbi);
  const uden = IPLAN.find((id) => !medGroent.includes(id));
  const ORD = 'mere grønt';
  const { ctx, side } = await nySide(browser, skaerm, { serviceWorkers: 'block' });
  await side.goto(BASE + '/index.html');
  await side.waitForSelector('.gruppe-knap');
  const dage = [medGroent[0], uden, null, null, null, null, null].map((ret) => (ret ? { ret, af: 'bo', n: 4 } : null));
  await side.evaluate(([uge, d]) => localStorage.setItem('kog-uge-v1', JSON.stringify({ v: 1, uge, dage: d, n: 4, prBarn: 1, rettet: null })), [planMandag(new Date()), dage]);
  for (const til of [true, false]) {
    const hvor = n + ' kontakten ' + (til ? 'til' : 'fra');
    await side.evaluate((v) => localStorage.setItem('kog-familie-v1', JSON.stringify({ v: 1, mereGroent: v })), til);
    await aabn(side, BASE, '#/voksen');
    await forbiLaasen(H, side, '.voksen-uge');
    const plan = [];
    for (const i of [0, 1]) {
      await aabnArk(H, side, i);
      plan.push(await side.evaluate((x) => (document.querySelector('#dag-ark-' + x + ' .dag-meta')?.textContent || '').replace(/\s/g, ' '), i));
    }
    tjek(plan.length === 2 && plan[0].includes(ORD) === til && !plan[1].includes(ORD),
      hvor + ': arket under dagen siger «mere grønt» kun ved ' + medGroent[0] + ' med kontakten til (' + JSON.stringify(plan) + ')');
    if (til) {
      await aabnArk(H, side, 0);
      await side.setViewportSize({ width: 360, height: 780 });
      const led = await brudteLed(side, '.voksen-dag-ark .dag-meta');
      tjek(!led.length, hvor + ' 360 px: metalinjen brydes kun mellem leddene (brudt: ' + led.join(' | ') + ')');
      await side.setViewportSize(skaerm.viewport);
    }
    await aabn(side, BASE, '#/voksen/dag/3');
    await forbiLaasen(H, side, 'main.voksen-vaelg .voksen-raekke');
    await venterPaa(side, () => document.querySelector('main.voksen-vaelg .voksen-raekke .dag-meta'), null, hvor + ': vælg-tilstanden');
    const valg = await side.evaluate(() => [...document.querySelectorAll('main.voksen-vaelg .voksen-liste .voksen-raekke')]
      .map((r) => [r.dataset.ret, (r.querySelector('.dag-meta')?.textContent || '').replace(/\s/g, ' ')]));
    const forkert = valg.filter(([id, t]) => t.includes(ORD) !== (til && medGroent.includes(id))).map(([id]) => id);
    tjek(valg.length === IPLAN.length && !forkert.length,
      hvor + ': vælg-tilstanden siger «mere grønt» ved ' + (til ? medGroent.length : 0) + ' af ' + valg.length + ' retter (forkert: ' + forkert.join(', ') + ')');
  }
  tjek(side.fejl.length === 0, n + ' (mere grønt i metalinjen): ' + side.fejl.join(' | '));
  await ctx.close();
}

// Desktop: uden delearket kopieres linket og teksten, og kan det heller ikke, står de i et felt. Tastaturet når det hele:
// fra forsiden til «Mere» og derfra «Send til telefon»
async function oversigtDesktop(browser, H) {
  const { BASE, SKAERME, nySide, tjek, tjekLayout, foto, vent, venterPaa } = H;
  const skaerm = SKAERME[2];
  const n = skaerm.navn;
  console.log('[' + n + '] ugeplan: forsiden og «Mere» uden delearket og med tastaturet');
  const { ctx, side } = await nySide(browser, skaerm, { serviceWorkers: 'block' });
  await ctx.addInitScript(() => {
    window.__kopieret = [];
    window.__kopiFejl = false;
    Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: (t) => (window.__kopiFejl ? Promise.reject(new DOMException('Nej', 'NotAllowedError')) : (window.__kopieret.push(t), Promise.resolve())) },
    });
  });
  const uge = planMandag(new Date());
  const plan = { v: 1, uge, dage: [null, { ret: 'cremet-koedsovs', af: 'bo', n: 4 }, null, { ret: 'koedsovs', af: 'rosa', n: 6 }, null, null, null], n: 4, prBarn: 1, rettet: Date.now() };
  await side.goto(BASE + '/index.html');
  await side.evaluate((p) => localStorage.setItem('kog-uge-v1', JSON.stringify(p)), plan);
  // Den gamle adresse #/uge (et bogmærke) sendes videre til forsiden #/voksen
  await side.goto(BASE + '/index.html#/uge');
  await forbiLaasen(H, side, '.voksen-uge');
  tjek(await hash(side) === '#/voksen', n + ': #/uge sendes videre til #/voksen (' + await hash(side) + ')');
  const dage = plan.dage.map((d) => (d ? { ret: d.ret, n: d.n } : null));
  const url = BASE + '/index.html#/hent/' + kod(uge, dage);
  tjek(await side.locator('.uge-sum').textContent() === sumTekst(H, dage), n + ': summen (' + await side.locator('.uge-sum').textContent() + ')');
  await tjekLayout(side, n + ' ugeplan');
  await foto(side, n + '-ugeplan', { fullPage: true });

  // Tastatur: Tab til «Mere» og Enter, så Tab til «Send til telefon» og Enter kopierer linket
  tjek(await tabTil(side, 'mere'), n + ': Tab skal nå «Mere» på forsiden');
  const ringMere = await side.evaluate(() => { const s = getComputedStyle(document.activeElement); return { stil: s.outlineStyle, bredde: parseFloat(s.outlineWidth) }; });
  tjek(ringMere.stil !== 'none' && ringMere.bredde >= 3, n + ': fokus skal kunne ses på «Mere» (' + JSON.stringify(ringMere) + ')');
  await vent(420);
  await side.keyboard.press('Enter');
  await venterPaa(side, () => location.hash === '#/voksen/mere' && document.querySelector('main.voksen-mere-side'), null, n + ': Enter på «Mere» åbner «Mere»');
  await vent(420);
  tjek(await tabTil(side, 'send'), n + ': Tab skal nå «Send til telefon»');
  const ring = await side.evaluate(() => { const s = getComputedStyle(document.activeElement); return { stil: s.outlineStyle, bredde: parseFloat(s.outlineWidth) }; });
  tjek(ring.stil !== 'none' && ring.bredde >= 3, n + ': fokus skal kunne ses på «Send til telefon» (' + JSON.stringify(ring) + ')');
  await vent(420);
  await side.keyboard.press('Enter');
  await venterPaa(side, () => window.__kopieret.length === 1, null, n + ': Enter på «Send til telefon» skal kopiere linket');
  tjek((await side.evaluate(() => window.__kopieret[0])) === url, n + ': det kopierede link (' + await side.evaluate(() => window.__kopieret[0]) + ')');
  tjek((await side.locator('.uge-besked').textContent()).includes('Linket er kopieret'), n + ': beskeden efter kopieringen');
  // Udklipsholderen afviser: linket og teksten står i et felt
  await side.evaluate(() => { window.__kopiFejl = true; });
  await vent(420);
  await side.locator('button:has-text("Send til telefon")').click();
  await side.waitForSelector('input.kopi-felt');
  tjek(await side.locator('input.kopi-felt').inputValue() === url, n + ': feltet skal have linket');
  let syn = await sesHelt(side, '.uge-besked');
  tjek(syn.ok, n + ': feltet med linket står inden for skærmen (' + syn.r + ')');
  await vent(420);
  await side.locator('button:has-text("Del som tekst")').click();
  await side.waitForSelector('textarea.kopi-felt');
  const F = forventet(H, dage);
  tjek(await side.locator('textarea.kopi-felt').inputValue() === 'Indkøbsliste uge ' + ugeNr(uge) + '\n\n' + listeTekst(F.varer), n + ': feltet skal have listen som tekst');
  syn = await sesHelt(side, '.uge-besked');
  tjek(syn.ok, n + ': feltet med listen står inden for skærmen (' + syn.r + ')');
  await tjekLayout(side, n + ' «Mere» med felt');
  await foto(side, n + '-ugeplan-felt', { fullPage: true });
  // «Ny uge» med tastaturet: mellemrum holdes i 2 s
  await side.focus('[data-fokus="ny-uge"]');
  await side.keyboard.down('Space');
  await vent(2300);
  await side.keyboard.up('Space');
  await side.waitForSelector('text=Planen er tømt');
  tjek((await ugeLager(side)).dage.every((d) => d === null), n + ': mellemrum holdt på «Ny uge» tømmer planen');
  // En plan fra for 10 uger siden: telefonen ville afvise linket, så «Send til telefon» er væk under «Mere», og
  // «Indkøbsliste» på forsiden har intet tal. Advarslen siger, hvor «Ny uge» står. «Del som tekst» virker stadig (code
  // review U4, 23-10)
  await side.evaluate((p) => localStorage.setItem('kog-uge-v1', JSON.stringify(p)), { ...plan, uge: plusDage(uge, -70), rettet: Date.now() });
  await side.reload();
  await forbiLaasen(H, side, 'main.voksen-mere-side');
  const knapper = await side.evaluate(() => [...document.querySelectorAll('.voksen-mere-side .voksen-knapper .knap')].map((b) => b.textContent.trim()));
  tjek(!knapper.some((t) => t.includes('Send til telefon')) && knapper.some((t) => t.includes('Del som tekst')),
    n + ': en plan fra for 10 uger siden kan ikke sendes, men kan deles som tekst (' + knapper.join(', ') + ')');
  await tilForsiden(H, side);
  const gammel = await side.evaluate(() => ({
    advarsel: (document.querySelector('.uge-advarsel')?.textContent || '').replace(/\s/g, ' '), // hårde mellemrum som almindelige
    tal: document.querySelectorAll('.voksen-boble-tal').length,
  }));
  tjek(gammel.advarsel.includes('mere end 8 uger') && gammel.tal === 0, n + ': advarslen siger, at planen er for gammel, og listen har intet tal (' + JSON.stringify(gammel) + ')');
  // Advarslen siger, hvor «Ny uge» står, og at den tømmer planen (UI-review V7, 23-10)
  tjek(gammel.advarsel.includes('«Ny uge» under «Mere»') && gammel.advarsel.includes('tømme planen'), n + ': advarslen siger, at «Ny uge» står under «Mere» og tømmer planen (' + gammel.advarsel + ')');
  const advBrud = await brudt(side, '.uge-advarsel', /Ny\suge|[uU]ge\s\d+/);
  tjek(!advBrud.length, n + ': «Ny uge» og «uge NN» står samlet i advarslen (' + advBrud.join(', ') + ')');
  await tjekLayout(side, n + ' ugeplan for gammel');
  await foto(side, n + '-ugeplan-gammel', { fullPage: true });
  tjek(!side.fejl.length, n + ' ugeplanen: ' + side.fejl.join(' | '));
  await ctx.close();
}

// ---------- Børnene vælger (#/uge/vaelg) på iPad'en ----------

// Det, stemmen sagde sidst (den falske stemme i test-e2e.js), og det, den skal sige: replikkens tekst i talform
const sagt = (side) => side.evaluate(() => (window.__tale[window.__tale.length - 1] || {}).tekst || '');
// (En replik, der ikke findes i den udgave, der testes, giver en tekst, stemmen aldrig siger, i stedet for en fejl)
const siger = (replik) => (replik ? tilTale(replik.tekst) : '«replikken findes ikke»');
const VAELG = 'button.knap.primaer.naeste';
const valgHash = (side, h) => side.evaluate((x) => { location.hash = x; }, h);

// Ord, der skal stå sammen («uge 44», «Ny uge»): mellemrummet er hårdt, og ordene står på samme linje. Før brød de på
// 360 og 390 px som «uge | 44» og «Ny | uge» (UI-review 2, 23-10). Giver de steder i sel, hvor det ikke holder
const brudt = (side, sel, re) => side.evaluate(({ sel, kilde }) => {
  const fejl = [];
  for (const e of document.querySelectorAll(sel)) {
    const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
    for (let t; (t = w.nextNode());) {
      for (const m of t.data.matchAll(new RegExp(kilde, 'g'))) {
        const r = document.createRange();
        r.setStart(t, m.index);
        r.setEnd(t, m.index + m[0].length);
        const linjer = new Set([...r.getClientRects()].filter((x) => x.width > 0).map((x) => Math.round(x.top))).size;
        if (m[0].includes(' ') || linjer > 1) fejl.push('«' + m[0] + '» (' + (m[0].includes(' ') ? 'blødt mellemrum, ' : '') + linjer + ' linjer)');
      }
    }
  }
  return fejl;
}, { sel, kilde: re.source });

const dyrNu = (side) => side.evaluate(() => [...document.querySelectorAll('.dyr-kort')].map((b) => ({
  dyr: b.dataset.dyr,
  navn: b.querySelector('.kort-navn').textContent,
  faerdig: b.classList.contains('faerdig') && Boolean(b.querySelector('.dyr-tjek')),
  pladser: b.querySelectorAll('.dyr-plads').length,
  fyldte: b.querySelectorAll('.dyr-plads.fyldt img').length,
})));
const kortNu = (side) => side.evaluate(() => [...document.querySelectorAll('.ret-kort')].map((b) => ({
  id: b.dataset.ret,
  valgt: b.classList.contains('valgt') && b.getAttribute('aria-pressed') === 'true',
  top: Math.round(b.getBoundingClientRect().top),
})));
const brikkerNu = (side) => side.evaluate(() => [...document.querySelectorAll('.dag-brik')].map((b) => ({
  navn: b.querySelector('.brik-navn').textContent,
  optaget: b.classList.contains('optaget'),
  valgt: b.classList.contains('valgt'),
  ret: (b.querySelector('.brik-tallerken img')?.getAttribute('src') || '').replace(/^grafik\/ret-|\.webp$/g, ''),
  dyr: (b.querySelector('.brik-dyr')?.getAttribute('src') || '').replace(/^grafik\/dyr-|\.svg$/g, ''),
  top: Math.round(b.getBoundingClientRect().top),
  farve: getComputedStyle(b).backgroundColor,
})));

async function boernValg(browser, H) {
  const { BASE, SKAERME, RETTER, nySide, tjek, tjekLayout, foto, tryk, hold, vent, venterPaa, h1, maal } = H;
  const skaerm = SKAERME[0];
  const n = skaerm.navn;
  console.log('[' + n + '] ugeplan: børnene vælger med dyrene, billederne og stemmen');
  const IPLAN = Object.keys(RETTER).filter((id) => RETTER[id].tumbi.ugeplan === true);
  // Uden udvalg og favoritter ser børnene højst 12 nye retter (BOERN_KORT i js/ugeplan.js, fase 1 b), ikke alle
  const VIST = Math.min(IPLAN.length, 12);
  const sider = Math.ceil(VIST / 4);
  const ret = (id) => ({ id, navn: RETTER[id].name });
  const uge = planMandag(new Date());
  const hvem = (hvor) => venterPaa(side, () => location.hash === '#/uge/vaelg' && document.querySelector('.dyr-gitter, ol.dag-brikker'), null, n + ': ' + hvor);
  const { ctx, side } = await nySide(browser, skaerm, { serviceWorkers: 'block' });
  // Står overskriften og retterne (eller dagene) stille, når et tryk får «Vælg» frem? Før blev bunden 20 px højere, og
  // indholdet hoppede 10 px op (iPad på langs og på højkant, UI-review 27-10). Siden er målt, så en rulning ikke tæller
  const stille = async (sel, hvor) => {
    const pos = () => side.evaluate(() => ['.valg-hoved h1', '.ret-gitter, .dag-brikker']
      .map((s) => Math.round((document.querySelector(s).getBoundingClientRect().top + scrollY) * 10) / 10));
    const foer = await pos();
    await tryk(side, sel);
    await vent(100);
    const efter = await pos();
    tjek(await side.locator(VAELG).count() === 1 && efter.every((y, i) => Math.abs(y - foer[i]) < 0.5),
      hvor + ': overskriften og ' + (sel.includes('dag') ? 'dagene' : 'retterne') + ' står stille, når «Vælg» dukker op (før ' + foer.join(', ') + ', efter ' + efter.join(', ') + ')');
  };

  // 1. Fra «Mere»: «Børnene vælger» åbner dyrene, og stemmen spørger, hvem der skal vælge
  await side.goto(BASE + '/index.html#/voksen/mere');
  await forbiLaasen(H, side, '.boern-vaelger');
  await tryk(side, '.boern-vaelger');
  await hvem('«Børnene vælger» skal åbne #/uge/vaelg');
  tjek(await h1(side) === 'Hvem skal vælge?', n + ': første trins overskrift (' + await h1(side) + ')');
  tjek(await sagt(side) === siger(R.UGE_HVEM), n + ': stemmen spørger, hvem der skal vælge (' + await sagt(side) + ')');
  let d = await dyrNu(side);
  tjek(JSON.stringify(d.map((x) => [x.dyr, x.navn])) === JSON.stringify([['bo', 'Bo'], ['rosa', 'Rosa'], ['pip', 'Pip']]), n + ': dyrene Bo, Rosa og Pip (' + JSON.stringify(d) + ')');
  tjek(d[0].pladser === 0 && d[1].pladser === 1 && d[2].pladser === 1 && !d.some((x) => x.faerdig), n + ': én ret pr. barn: Rosa og Pip har hver én tom plads, Bo ingen (' + JSON.stringify(d) + ')');
  await tjekLayout(side, n + ' børnene: hvem');
  await foto(side, n + '-boern-hvem');

  // 2. Rosa: fire retter pr. side, pilene og første tryk, der siger navnet
  await tryk(side, '.dyr-kort[data-dyr="rosa"]');
  await venterPaa(side, () => location.hash === '#/uge/vaelg/rosa' && document.querySelector('.ret-gitter'), null, n + ': Rosa skal åbne retterne');
  tjek(await h1(side) === 'Rosa vælger mad', n + ': andet trins overskrift (' + await h1(side) + ')');
  tjek(await sagt(side) === siger(R.dyrVaelger('rosa')), n + ': stemmen siger, at Rosa vælger (' + await sagt(side) + ')');
  let k = await kortNu(side);
  tjek(k.length === Math.min(4, VIST), n + ': fire retter pr. side (' + k.length + ')');
  tjek(await side.locator('.side-prikker span').count() === sider, n + ': uden udvalg er der ' + sider + ' sider (højst 12 retter, ikke alle ' + IPLAN.length + ')');
  tjek(new Set(k.map((x) => x.top)).size === 1, n + ': retterne står på én række på iPad på langs');
  tjek(await side.locator(VAELG).count() === 0, n + ': fluebenet vises først, når en ret er trykket på');
  tjek(await side.locator('.side-forrige').evaluate((b) => b.disabled && getComputedStyle(b).visibility === 'hidden'), n + ': på første side er pilen tilbage væk');
  // Sidepilene har deres eget ikon: på telefonen står pilen tilbage lige over «Tilbage» (UI-review 2, 23-10)
  const pilIkon = await side.evaluate(() => ['.side-forrige', '.side-naeste', '.valg-bund .tilbage']
    .map((s) => [...document.querySelectorAll(s + ' svg path')].map((p) => p.getAttribute('d')).join(' ')));
  tjek(pilIkon.every(Boolean) && new Set(pilIkon).size === 3, n + ': sidepilene har et andet ikon end «Tilbage» (' + JSON.stringify(pilIkon) + ')');
  await tjekLayout(side, n + ' børnene: retter');
  await foto(side, n + '-boern-retter');
  const [a, b] = k.map((x) => x.id);
  await stille('.ret-kort[data-ret="' + a + '"]', n + ' børnene: retter');
  k = await kortNu(side);
  tjek(k.filter((x) => x.valgt).map((x) => x.id).join() === a, n + ': første tryk markerer retten (' + JSON.stringify(k) + ')');
  tjek(await sagt(side) === siger(R.ugeRet(ret(a))), n + ': stemmen siger rettens navn (' + await sagt(side) + ')');
  tjek(await side.locator(VAELG).count() === 1, n + ': fluebenet vises, når en ret er trykket på');
  tjek(await side.evaluate(() => document.activeElement?.dataset.ret) === a, n + ': fokus bliver på retten');
  await tryk(side, '.ret-kort[data-ret="' + b + '"]');
  tjek((await kortNu(side)).filter((x) => x.valgt).map((x) => x.id).join() === b, n + ': kun den sidst trykkede ret er markeret');
  if (sider > 1) {
    await tryk(side, '.side-naeste');
    k = await kortNu(side);
    // Pilene taler som alle andre tryk på børneskærmene (code review U8, 23-10)
    tjek(await sagt(side) === siger(R.SIDE_FLERE), n + ': pilen frem siger, at der er mere mad (' + await sagt(side) + ')');
    tjek(k.length === Math.min(4, VIST - 4) && !k.some((x) => x.id === a || x.id === b), n + ': pilen viser de næste retter (' + k.map((x) => x.id).join(', ') + ')');
    tjek(!k.some((x) => x.valgt) && await side.locator(VAELG).count() === 0, n + ': en ny side har ingen markeret ret');
    tjek(await side.evaluate(() => Boolean(document.querySelectorAll('.side-prikker span')[1]?.classList.contains('nu'))), n + ': prikken for side 2 er fyldt');
    if (sider === 2) tjek(await side.evaluate(() => Boolean(document.activeElement?.classList.contains('side-forrige'))), n + ': på sidste side går fokus til pilen tilbage');
    await foto(side, n + '-boern-retter-side-2');
    await tryk(side, '.side-forrige');
    tjek((await kortNu(side))[0].id === a, n + ': pilen tilbage viser første side igen');
    tjek(await sagt(side) === siger(R.SIDE_FORRIGE), n + ': pilen tilbage siger, at maden fra før er der igen (' + await sagt(side) + ')');
  }

  // 3. Hvilken dag? Rosas ret på mandag
  await tryk(side, '.ret-kort[data-ret="' + a + '"]');
  await tryk(side, VAELG);
  await venterPaa(side, (h) => location.hash === h && document.querySelector('.dag-brikker'), '#/uge/vaelg/rosa/' + a, n + ': fluebenet skal åbne dagene');
  tjek(await h1(side) === 'Hvilken dag?', n + ': tredje trins overskrift (' + await h1(side) + ')');
  tjek(await sagt(side) === siger(R.HVILKEN_DAG), n + ': stemmen spørger om dagen (' + await sagt(side) + ')');
  // «Tilbage» fra dagene siger, hvem der vælger, som da barnet kom til retterne (code review U8, 23-10). Så frem igen
  await tryk(side, '.valg-bund button.tilbage');
  await venterPaa(side, () => location.hash === '#/uge/vaelg/rosa' && document.querySelector('.ret-gitter'), null, n + ': «Tilbage» fra dagene skal vise retterne');
  tjek(await sagt(side) === siger(R.dyrVaelger('rosa')), n + ': «Tilbage» fra dagene siger, at Rosa vælger (' + await sagt(side) + ')');
  await tryk(side, '.ret-kort[data-ret="' + a + '"]');
  await tryk(side, VAELG);
  await venterPaa(side, (h) => location.hash === h && document.querySelector('.dag-brikker'), '#/uge/vaelg/rosa/' + a, n + ': fluebenet skal åbne dagene igen');
  let br = await brikkerNu(side);
  tjek(br.map((x) => x.navn).join() === 'Mandag,Tirsdag,Onsdag,Torsdag,Fredag,Lørdag,Søndag' && !br.some((x) => x.optaget || x.valgt || x.ret), n + ': syv frie dage (' + JSON.stringify(br.map((x) => x.navn)) + ')');
  tjek(new Set(br.map((x) => x.top)).size === 1, n + ': de syv dage står på én række på iPad på langs');
  tjek(new Set(br.map((x) => x.farve)).size === 7, n + ': hver dag har sin egen farve');
  await tjekLayout(side, n + ' børnene: dage');
  await foto(side, n + '-boern-dage');
  await stille('.dag-brik[data-dag="0"]', n + ' børnene: dage');
  br = await brikkerNu(side);
  tjek(br[0].valgt && br[0].ret === a && br.filter((x) => x.valgt).length === 1, n + ': mandag er markeret og viser retten på tallerkenen');
  tjek(await sagt(side) === siger(R.dag(0)), n + ': stemmen siger dagen (' + await sagt(side) + ')');
  await foto(side, n + '-boern-dag-valgt');
  await tryk(side, VAELG);
  await hvem('fluebenet på dagen skal gå tilbage til dyrene');
  let gemt = await ugeLager(side);
  tjek(gemt && gemt.uge === uge && JSON.stringify(gemt.dage[0]) === JSON.stringify({ ret: a, af: 'rosa', n: 4 }), n + ': mandag gemmes som Rosas valg (' + JSON.stringify(gemt && gemt.dage) + ')');
  tjek(await sagt(side) === siger(R.UGE_TAK), n + ': stemmen siger tak (' + await sagt(side) + ')');
  d = await dyrNu(side);
  tjek(d[1].faerdig && d[1].fyldte === 1 && !d[2].faerdig && d[2].fyldte === 0, n + ': Rosa har valgt (flueben og rettens billede), Pip ikke (' + JSON.stringify(d) + ')');

  // 4. Rosa har valgt: et tryk siger, at det er en andens tur, og adressen til Rosas retter viser dyrene
  await tryk(side, '.dyr-kort[data-dyr="rosa"]');
  tjek(await hash(side) === '#/uge/vaelg' && await sagt(side) === siger(R.dyrFaerdig('rosa')), n + ': Rosa har valgt og bliver på dyrene (' + await sagt(side) + ')');
  await valgHash(side, '#/uge/vaelg/rosa');
  await vent(200);
  tjek(await h1(side) === 'Hvem skal vælge?', n + ': Rosa kan ikke vælge flere gennem adressen (' + await h1(side) + ')');

  // 5. Pip: mandag er optaget (Rosas ret og Rosa) og siger det, tirsdag vælges. Så har begge børn valgt
  await tryk(side, '.dyr-kort[data-dyr="pip"]');
  await side.waitForSelector('.ret-gitter');
  await tryk(side, '.ret-kort[data-ret="' + b + '"]');
  await tryk(side, VAELG);
  await side.waitForSelector('.dag-brikker');
  br = await brikkerNu(side);
  tjek(br[0].optaget && br[0].ret === a && br[0].dyr === 'rosa' && br.filter((x) => x.optaget).length === 1, n + ': mandag er optaget med Rosas ret (' + JSON.stringify(br[0]) + ')');
  tjek(await side.locator('.dag-brik[data-dag="0"]').getAttribute('aria-label') === 'Mandag: ' + RETTER[a].name + ', valgt af Rosa', n + ': den optagne dag har retten og dyret i sit navn');
  // force: Playwright (1.64) venter på, at en knap med aria-disabled="true" bliver «enabled», men browseren sender trykket
  await tryk(side, '.dag-brik[data-dag="0"]', { force: true });
  tjek(await sagt(side) === siger(R.DAG_OPTAGET) && !(await brikkerNu(side))[0].valgt && await side.locator(VAELG).count() === 0, n + ': en optaget dag siger det og kan ikke vælges (' + await sagt(side) + ')');
  await tryk(side, '.dag-brik[data-dag="1"]');
  await tryk(side, VAELG);
  await hvem('Pips valg skal gå tilbage til dyrene');
  gemt = await ugeLager(side);
  tjek(JSON.stringify(gemt.dage.slice(0, 2)) === JSON.stringify([{ ret: a, af: 'rosa', n: 4 }, { ret: b, af: 'pip', n: 4 }]), n + ': tirsdag gemmes som Pips valg, mandag er uændret (' + JSON.stringify(gemt.dage) + ')');
  tjek(await sagt(side) === siger(R.ALLE_VALGT), n + ': når begge børn har valgt, siger stemmen det (' + await sagt(side) + ')');

  // 6. Adresser, der ikke findes: et ukendt dyr viser dyrene, en ukendt ret viser retterne, og intet fra adressen kommer i DOM'en
  for (const [h, forventet] of [['#/uge/vaelg/constructor', 'Hvem skal vælge?'], ['#/uge/vaelg/xyzfjendtlig', 'Hvem skal vælge?'],
    ['#/uge/vaelg/bo/xyzfjendtlig', 'Bo vælger mad'], ['#/uge/vaelg/bo/constructor', 'Bo vælger mad']]) {
    await valgHash(side, h);
    await vent(200);
    const dom = await side.evaluate(() => document.getElementById('app').innerHTML + document.title);
    tjek(await h1(side) === forventet && !dom.includes('xyzfjendtlig') && !dom.includes('constructor'), n + ': ' + h + ' viser «' + await h1(side) + '»');
  }

  // 7. Kan valget ikke gemmes (lageret er fuldt): en fejlskærm til den voksne, og «Prøv igen» gemmer, når lageret virker
  await side.evaluate(() => {
    const gl = Storage.prototype.setItem;
    Storage.prototype.setItem = function (noegle, v) {
      if (window.__lagerFejl && noegle === 'kog-uge-v1') throw new DOMException('Fuldt', 'QuotaExceededError');
      return gl.call(this, noegle, v);
    };
    window.__lagerFejl = true;
  });
  await valgHash(side, '#/uge/vaelg/bo/' + a);
  await side.waitForSelector('.dag-brikker');
  await tryk(side, '.dag-brik[data-dag="2"]');
  await tryk(side, VAELG);
  await venterPaa(side, () => document.querySelector('h1')?.textContent === 'Valget kunne ikke gemmes', null, n + ': et fuldt lager skal give fejlskærmen');
  tjek((await ugeLager(side)).dage[2] === null, n + ': intet er gemt, når lageret fejler');
  await tjekLayout(side, n + ' børnene: kunne ikke gemme');
  await foto(side, n + '-boern-gem-fejl');
  // Fejlskærmen siger, at barnet skal vise skærmen til en voksen, og vejen til ugeplanen ligger bag et hold (code review U7, 23-10)
  tjek(await sagt(side) === siger(R.GEM_FEJL), n + ': fejlskærmen siger, at barnet skal vise skærmen til en voksen (' + await sagt(side) + ')');
  tjek(await side.locator('.til-ugeplan').count() === 1 && await side.locator('button:has-text("Til ugeplanen")').count() === 0,
    n + ': fejlskærmens vej til ugeplanen ligger bag et hold');
  // Uden lyd kan barnet se, at valget ikke blev gemt: dagen med retten og et orange kryds i stedet for den glade Bo, og
  // huset står øverst til venstre som på de andre børneskærme (UI-review V3, 23-10)
  const fejlBillede = await side.evaluate((ret) => {
    const brik = document.querySelector('.dag-brik.ikke-gemt');
    return {
      hus: document.querySelectorAll('.topbar button[aria-label="Til forsiden"]').length,
      dag: brik?.dataset.dag ?? null,
      ret: Boolean(brik?.querySelector('img[src*="' + ret + '"]')),
      kryds: Boolean(brik?.querySelector('.ikke-gemt-maerke svg')),
      gladBo: document.querySelectorAll('.status-dyr').length,
    };
  }, a);
  tjek(fejlBillede.hus === 1 && fejlBillede.dag === '2' && fejlBillede.ret && fejlBillede.kryds && !fejlBillede.gladBo,
    n + ': fejlskærmen viser dagen og retten med et kryds og har huset (' + JSON.stringify(fejlBillede) + ')');
  // Skærmen fylder hele bredden som de andre børneskærme, og bunden går ud til kanten (efter V3 ramte .gem-fejl også
  // <main class="… gem-fejl">, så hele skærmen blev 620 px bred og stod til venstre)
  const fejlBredde = await side.evaluate(() => ({
    main: Math.round(document.querySelector('main.boern-valg')?.getBoundingClientRect().width ?? 0),
    bund: Math.round(document.querySelector('.valg-bund')?.getBoundingClientRect().right ?? 0),
    vindue: innerWidth,
  }));
  tjek(fejlBredde.main === fejlBredde.vindue && fejlBredde.bund >= fejlBredde.vindue - 40,
    n + ': fejlskærmen fylder hele bredden som de andre børneskærme (' + JSON.stringify(fejlBredde) + ')');
  // «Prøv igen» gemmer det samme valg igen. Fejler lageret stadig, bliver fejlskærmen, og stemmen siger det igen
  const foerIgen = await side.evaluate(() => window.__tale.length);
  await tryk(side, 'button:has-text("Prøv igen")');
  await venterPaa(side, (i) => window.__tale.length > i, foerIgen, n + ': «Prøv igen» med et fuldt lager skal sige noget');
  tjek(await h1(side) === 'Valget kunne ikke gemmes' && await sagt(side) === siger(R.GEM_FEJL),
    n + ': «Prøv igen» med et fuldt lager bliver på fejlskærmen (' + await h1(side) + ', ' + await sagt(side) + ')');
  await side.evaluate(() => { window.__lagerFejl = false; });
  // (Uden rettelsen er «Prøv igen» væk her, og dagen er valgt: fluebenet gemmer, så resten af testen kan køre videre)
  if (await side.locator('button:has-text("Prøv igen")').count()) await tryk(side, 'button:has-text("Prøv igen")');
  else if (await side.locator(VAELG).count()) await tryk(side, VAELG);
  await hvem('«Prøv igen» skal gemme valget, når lageret virker');
  tjek(JSON.stringify((await ugeLager(side)).dage[2]) === JSON.stringify({ ret: a, af: 'bo', n: 4 }), n + ': «Prøv igen» gemmer Bos valg');
  tjek(await sagt(side) === siger(R.UGE_TAK), n + ': Bo får «Tak», ikke «I har begge valgt» (' + await sagt(side) + ')');

  // 8. Bo vælger den sidste frie dag: ugen er fuld, og den voksne tager over
  gemt = await ugeLager(side);
  await side.evaluate((p) => localStorage.setItem('kog-uge-v1', JSON.stringify(p)),
    { ...gemt, dage: gemt.dage.map((x, i) => x || (i === 6 ? null : { ret: a, af: 'bo', n: 4 })) });
  await valgHash(side, '#/uge/vaelg/bo');
  await side.waitForSelector('.ret-gitter');
  await tryk(side, '.ret-kort[data-ret="' + b + '"]');
  await tryk(side, VAELG);
  await side.waitForSelector('.dag-brikker');
  tjek((await brikkerNu(side)).filter((x) => x.optaget).length === 6, n + ': seks dage er optaget');
  await tryk(side, '.dag-brik[data-dag="6"]');
  await tryk(side, VAELG);
  await hvem('den sidste dag skal gå til «Ugen er fuld»');
  tjek(await h1(side) === 'Ugen er fuld' && await sagt(side) === siger(R.UGE_FULD), n + ': ugen er fuld (' + await h1(side) + ', ' + await sagt(side) + ')');
  br = await brikkerNu(side);
  tjek(br.length === 7 && br.every((x) => x.optaget && x.ret) && br[6].ret === b && br[6].dyr === 'bo', n + ': den fulde uge viser syv retter med dyrene');
  await tjekLayout(side, n + ' børnene: ugen er fuld');
  await foto(side, n + '-boern-fuld');

  // 9. Den voksne: et kort tryk på «Ugeplan: hold» bliver hos børnene, et hold går til voksendelens forside (ugeplanen)
  await tryk(side, '.til-ugeplan');
  tjek(await hash(side) === '#/uge/vaelg', n + ': et kort tryk på «Ugeplan: hold» bliver hos børnene');
  await hold(side, '.til-ugeplan');
  await venterPaa(side, () => location.hash === '#/voksen' && document.querySelector('main.voksen-forside .voksen-uge'), null, n + ': holdet skal gå til ugeplanen');

  // 9b. Bo vælger, så længe der er en fri dag ud over dem, børnene mangler: før kunne Bo tage seks dage, og Pip fik ingen
  //     tur (UI-review 27-10). Med fem af Bos retter og to frie dage er Bo færdig, og Pip har stadig en dag, når Rosa har valgt
  const boFem = Array.from({ length: 7 }, (_, i) => (i < 5 ? { ret: a, af: 'bo', n: 4 } : null));
  await side.evaluate((p) => localStorage.setItem('kog-uge-v1', JSON.stringify(p)), { ...gemt, prBarn: 1, dage: boFem });
  await valgHash(side, '#/uge/vaelg');
  await hvem('fem af Bos retter');
  d = await dyrNu(side);
  tjek(d[0].faerdig && d[0].pladser === 5 && !d[1].faerdig && !d[2].faerdig,
    n + ': med fem af Bos retter og to frie dage er Bo færdig, Rosa og Pip ikke (' + JSON.stringify(d) + ')');
  await tryk(side, '.dyr-kort[data-dyr="bo"]');
  tjek(await hash(side) === '#/uge/vaelg' && await sagt(side) === siger(R.dyrFaerdig('bo')),
    n + ': et tryk på Bo siger, at det er en andens tur (' + await hash(side) + ', ' + await sagt(side) + ')');
  await valgHash(side, '#/uge/vaelg/bo');
  await vent(200);
  tjek(await h1(side) === 'Hvem skal vælge?', n + ': Bos retter kan ikke åbnes, når Bo er færdig (' + await h1(side) + ')');
  await side.evaluate((p) => localStorage.setItem('kog-uge-v1', JSON.stringify(p)),
    { ...gemt, prBarn: 1, dage: boFem.map((x, i) => (i === 5 ? { ret: b, af: 'rosa', n: 4 } : x)) });
  await valgHash(side, '#/uge/vaelg/pip');
  await vent(200);
  tjek(await h1(side) === 'Pip vælger mad' && await side.locator('.ret-kort').count() > 0,
    n + ': Pip får sin tur, når Bo har fem dage og Rosa én (' + await h1(side) + ')');
  // 9c. Det samme med to retter pr. barn («Ny uge» beholder tallet, og den voksne lagde fem retter i ugeplanen): Rosa er
  //     færdig med én ret, når den sidste frie dag er Pips. Før var hun først færdig med to, tog begge dage, og Pip hørte
  //     «Nu er hele ugen fuld» (code review 28-10). Under Rosas flueben står kun hendes ene ret, ingen tom plads
  await side.evaluate((p) => localStorage.setItem('kog-uge-v1', JSON.stringify(p)),
    { ...gemt, prBarn: 2, dage: boFem.map((x, i) => (i === 5 ? { ret: b, af: 'rosa', n: 4 } : x)) });
  await valgHash(side, '#/uge/vaelg');
  await hvem('fem af Bos retter og én af Rosas, to retter pr. barn');
  d = await dyrNu(side);
  tjek(d[0].faerdig && d[1].faerdig && d[1].pladser === 1 && d[1].fyldte === 1 && !d[2].faerdig,
    n + ': to retter pr. barn, fem af Bos og én af Rosas: Bo og Rosa er færdige, Rosa med én plads, Pip ikke (' + JSON.stringify(d) + ')');
  await tryk(side, '.dyr-kort[data-dyr="rosa"]');
  tjek(await hash(side) === '#/uge/vaelg' && await sagt(side) === siger(R.dyrFaerdig('rosa')),
    n + ': et tryk på Rosa siger, at det er en andens tur (' + await hash(side) + ', ' + await sagt(side) + ')');
  await valgHash(side, '#/uge/vaelg/rosa');
  await vent(200);
  tjek(await h1(side) === 'Hvem skal vælge?', n + ': Rosas retter kan ikke åbnes, når den sidste frie dag er Pips (' + await h1(side) + ')');
  await valgHash(side, '#/uge/vaelg/pip');
  await vent(200);
  tjek(await h1(side) === 'Pip vælger mad' && await side.locator('.ret-kort').count() > 0,
    n + ': Pip får den sidste frie dag med to retter pr. barn (' + await h1(side) + ')');
  // Børnenes valg lukker låsen, så holdet kommer før ugeplanen (den gamle adresse #/uge sendes videre til #/voksen)
  await valgHash(side, '#/uge');
  await venterPaa(side, () => location.hash === '#/voksen' && document.querySelector('.voksen-vagt'), null, n + ': fra børnenes valg til #/uge viser holdet');
  await forbiLaasen(H, side, '.voksen-uge');
  await venterPaa(side, () => location.hash === '#/voksen' && document.querySelector('main.voksen-forside .voksen-uge'), null, n + ': tilbage til ugeplanen');

  // 10. To retter pr. barn: Rosa har to pladser, én fyldt, og er ikke færdig
  await side.evaluate((p) => localStorage.setItem('kog-uge-v1', JSON.stringify(p)),
    { ...gemt, prBarn: 2, dage: [{ ret: a, af: 'rosa', n: 4 }, null, null, null, null, null, null] });
  await tilMere(H, side);
  await tryk(side, '.boern-vaelger');
  await hvem('«Børnene vælger» med to retter pr. barn');
  d = await dyrNu(side);
  tjek(d[1].pladser === 2 && d[1].fyldte === 1 && !d[1].faerdig && d[2].pladser === 2 && d[2].fyldte === 0, n + ': to retter pr. barn: Rosa har én af to (' + JSON.stringify(d) + ')');

  // 11. Tastaturet: Enter på et dyr åbner retterne, Enter på en ret markerer den, og fokus bliver på den
  await side.locator('.dyr-kort[data-dyr="rosa"]').focus();
  await vent(400);
  await side.keyboard.press('Enter');
  await side.waitForSelector('.ret-gitter');
  await vent(400);
  await side.locator('.ret-kort').first().focus();
  await side.keyboard.press('Enter');
  await vent(100);
  tjek(await side.evaluate(() => Boolean(document.activeElement?.classList.contains('valgt'))), n + ': Enter markerer retten, og fokus bliver på den');

  // 12. iPad på højkant og telefonen: retterne to og to, dagene på flere rækker, dyrene side om side
  for (const [bredde, hoejde] of [[820, 1180], [390, 844], [360, 740]]) {
    await side.setViewportSize({ width: bredde, height: hoejde });
    for (const [h, navn] of [['#/uge/vaelg', 'hvem'], ['#/uge/vaelg/pip', 'retter'], ['#/uge/vaelg/pip/' + a, 'dage']]) {
      await valgHash(side, h);
      await vent(200);
      await tjekLayout(side, n + ' børnene ' + navn + ' ' + bredde + '×' + hoejde);
      if (bredde !== 360) await foto(side, n + '-boern-' + navn + '-' + bredde + 'x' + hoejde, { fullPage: true });
    }
    if (bredde === 820) {
      await valgHash(side, '#/uge/vaelg/pip');
      await vent(200);
      tjek(new Set((await kortNu(side)).map((x) => x.top)).size === 2, n + ': på højkant står retterne to og to');
    }
    // Også på højkant og på telefonen står retterne og dagene stille, når «Vælg» dukker op (UI-review 27-10). Et skift til
    // et andet dyr nulstiller valget, så «Vælg» ikke står der i forvejen
    await valgHash(side, '#/uge/vaelg/rosa');
    await vent(200);
    await valgHash(side, '#/uge/vaelg/pip');
    await side.waitForSelector('.ret-gitter');
    await vent(200);
    await stille('.ret-kort', n + ' børnene retter ' + bredde + '×' + hoejde);
    await valgHash(side, '#/uge/vaelg/pip/' + a);
    await side.waitForSelector('.dag-brikker');
    await vent(200);
    await stille('.dag-brik:not(.optaget)', n + ' børnene dage ' + bredde + '×' + hoejde);
    // På telefonen står «Vælg» og «Tilbage» inden for skærmen, når en ret eller en dag er valgt: før lå de 4-10 px under
    // bunden af 844, og Safaris adresselinje tager mere (UI-review V4, 23-10). På 360×740 lå «Vælg» næsten helt under
    // kanten: nu står bunden fast, og pilene kan rulles frem over den på hver side (UI-review 2, 23-10)
    if (bredde <= 390) {
      // Siden huskes på tværs af adresseskift (barn.side), så efter løkken på 390 stod 360 på sidste side: start på første
      await valgHash(side, '#/uge/vaelg/pip');
      await vent(200);
      for (let s = 0; s < 20 && await side.evaluate(() => !document.querySelector('.side-forrige').classList.contains('usynlig')); s++) {
        await tryk(side, '.side-forrige');
      }
      const forst = await side.evaluate(() => document.querySelector('.side-prikker')?.getAttribute('aria-label') ?? 'Side 1 af 1');
      tjek(/^Side 1 af /.test(forst), n + ' børnene ' + bredde + '×' + hoejde + ': tjekkene starter på første side (' + forst + ')');
      for (const [h, sel, navn] of [['#/uge/vaelg/pip', '.ret-kort', 'retter'], ['#/uge/vaelg/pip/' + a, '.dag-brik:not(.optaget)', 'dage']]) {
        await valgHash(side, h);
        await vent(200);
        await tryk(side, sel);
        const b = await side.evaluate(() => {
          scrollTo(0, 0);
          const bund = (s) => Math.round(document.querySelector(s)?.getBoundingClientRect().bottom ?? -1);
          return { vaelg: bund('button.knap.primaer.naeste'), tilbage: bund('.knap.tilbage'), hoejde: innerHeight };
        });
        tjek(b.vaelg > 0 && b.vaelg <= b.hoejde && b.tilbage > 0 && b.tilbage <= b.hoejde,
          n + ' børnene ' + navn + ' ' + bredde + '×' + hoejde + ': «Vælg» og «Tilbage» står inden for skærmen (' + JSON.stringify(b) + ')');
      }
      await valgHash(side, '#/uge/vaelg/pip');
      await vent(200);
      for (let s = 1; s <= 20; s++) {
        const p = await side.evaluate(() => {
          scrollTo(0, document.documentElement.scrollHeight);
          const r = (s) => document.querySelector(s).getBoundingClientRect();
          return { naeste: Math.round(r('.side-naeste').bottom), forrige: Math.round(r('.side-forrige').bottom),
            bund: Math.round(r('.valg-bund').top), hoejde: innerHeight, sidst: document.querySelector('.side-naeste').classList.contains('usynlig') };
        });
        tjek(p.naeste <= p.bund + 1 && p.forrige <= p.bund + 1 && p.bund < p.hoejde,
          n + ' børnene retter side ' + s + ' ' + bredde + '×' + hoejde + ': pilene kan rulles frem over bunden (' + JSON.stringify(p) + ')');
        if (p.sidst) break;
        await tryk(side, '.side-naeste');
      }
    }
  }

  // 12b. Den sidste side har færre retter, og de står i midten: før stod de tre til venstre på iPad'en på langs, og på
  //      højkant og telefonen stod den sidste alene til venstre (UI-review 27-10). Uden udvalg er det 12 retter, der går
  //      op i 4, så her får børnene et udvalg på 6: side 2 har 2 retter. Siden huskes, når skærmen skifter størrelse
  const udvalg12b = IPLAN.slice(0, 6);
  const rest = udvalg12b.length % 4;
  await side.setViewportSize(skaerm.viewport);
  await side.evaluate((ids) => localStorage.setItem('kog-familie-v1', JSON.stringify({ v: 1, udvalg: { ids, rettet: '2026-11-05' } })), udvalg12b);
  await side.goto(BASE + '/index.html#/uge/vaelg/pip');
  await side.waitForSelector('.ret-kort');
  await tryk(side, '.side-naeste');
  await venterPaa(side, (r) => document.querySelectorAll('.ret-kort').length === r, rest, n + ': side 2 med udvalget på 6');
  for (const [bredde, hoejde] of [[360, 740], [390, 844], [820, 1180], [1180, 820], [1280, 800]]) {
    await side.setViewportSize({ width: bredde, height: hoejde });
    await vent(150);
    const c = await side.evaluate(() => {
      const g = document.querySelector('.ret-gitter').getBoundingClientRect();
      const raekker = new Map();
      for (const k of document.querySelectorAll('.ret-kort')) {
        const r = k.getBoundingClientRect();
        const y = Math.round(r.top);
        const x = raekker.get(y) || { v: Infinity, h: -Infinity, n: 0 };
        raekker.set(y, { v: Math.min(x.v, r.left), h: Math.max(x.h, r.right), n: x.n + 1 });
      }
      return { kort: document.querySelectorAll('.ret-kort').length,
        raekker: [...raekker.values()].map((x) => ({ n: x.n, venstre: Math.round(x.v - g.left), hoejre: Math.round(g.right - x.h) })) };
    });
    tjek(c.kort === rest && c.raekker.every((x) => Math.abs(x.venstre - x.hoejre) <= 2),
      n + ' børnene ' + bredde + '×' + hoejde + ': den sidste sides ' + rest + ' retter står i midten (' + JSON.stringify(c) + ')');
  }

  tjek(await side.evaluate(() => window.__taleAfvist) === 0, n + ': stemmen blev aldrig afvist (al oplæsning kom i et tryk)');

  // 13. Pladserne under et dyr står på lige lange rækker (højst én i forskel): før stod de, så mange der var plads til,
  //     og seks blev til 5 + 1 på iPad'en, fem til 4 + 1 på højkant og fire til 3 + 1 på en bred telefon (UI-review 27-10).
  //     Efter tjekket af stemmen, for hver plan åbnes i et nyt dokument
  for (const antal of [4, 5, 6]) {
    const dage = Array.from({ length: 7 }, (_, i) => (i < antal ? { ret: IPLAN[i], af: 'bo', n: 4 } : null));
    await side.evaluate((p) => localStorage.setItem('kog-uge-v1', JSON.stringify(p)), { v: 1, uge, dage, n: 4, prBarn: 1, rettet: Date.now() });
    await side.goto(BASE + '/index.html#/uge/vaelg');
    await side.waitForSelector('.dyr-gitter');
    for (const [bredde, hoejde] of [[1180, 820], [1280, 800], [820, 1180], [744, 1133], [430, 932], [390, 844], [360, 740], [844, 390], [667, 375]]) {
      await side.setViewportSize({ width: bredde, height: hoejde });
      await vent(100);
      const raekker = await side.evaluate(() => [...document.querySelectorAll('.dyr-kort')].map((k) => {
        const r = new Map();
        for (const p of k.querySelectorAll('.dyr-plads')) {
          const y = Math.round(p.getBoundingClientRect().top);
          r.set(y, (r.get(y) || 0) + 1);
        }
        return { dyr: k.dataset.dyr, r: [...r.values()] };
      }));
      const bo = raekker.find((x) => x.dyr === 'bo');
      const skaeve = raekker.filter((x) => x.r.length && Math.max(...x.r) - Math.min(...x.r) > 1);
      tjek(bo.r.reduce((s, x) => s + x, 0) === antal && !skaeve.length,
        n + ' børnene ' + bredde + '×' + hoejde + ': Bos ' + antal + ' pladser står på lige lange rækker (' + bo.r.join(' + ') + ')');
    }
  }
  tjek(!side.fejl.length, n + ' børnene: ' + side.fejl.join(' | '));
  await ctx.close();
  maal.push(n + ' børnene: ' + VIST + ' af ' + IPLAN.length + ' retter på ' + sider + (sider === 1 ? ' side' : ' sider'));
}

// ---------- Printet: print.html?uge på desktop ----------

const printDage = (side) => side.evaluate(() => [...document.querySelectorAll('.uge-dag')].map((li) => ({
  dag: li.querySelector('.uge-dag-navn span').textContent,
  ret: li.querySelector('.uge-ret-navn').textContent,
  af: li.querySelector('.uge-af span')?.textContent || '',
  billede: (li.querySelector('img.uge-billede')?.getAttribute('src') || '').replace(/^grafik\/ret-|\.webp$/g, ''),
})));
const printListe = (side) => side.evaluate(() => [...document.querySelectorAll('.afd')].map((s) => ({
  navn: s.querySelector('h3').textContent,
  varer: [...s.querySelectorAll('li')].map((li) => li.querySelector('.vare-navn').textContent + '|' + (li.querySelector('.maengde')?.textContent || '')),
})));
// Printet viser mængden med hårde mellemrum mellem tal og enhed (holdSammen i js/indkoeb.js; UI-review V2, 23-10)
const holdSammen = (t) => t.replace(/([\d½]) (?=\S)/g, '$1\u00a0');
const listeFor = (H, dage) => grupper(forventet(H, dage).varer).map((g) => ({ navn: g.navn, varer: g.varer.map((v) => v.navn + '|' + holdSammen(v.maengde)) }));

async function ugePrint(browser, H) {
  const { BASE, SKAERME, RETTER, nySide, tjek, tjekLayout, foto, tryk, venterPaa, maal } = H;
  const skaerm = SKAERME[2];
  const n = skaerm.navn;
  console.log('[' + n + '] ugeplan: printet af ugen og indkøbslisten');
  const uge = planMandag(new Date());
  const { ctx, side } = await nySide(browser, skaerm, { serviceWorkers: 'block' });
  const ark = (fn, hvor) => venterPaa(side, fn, null, n + ': ' + hvor);

  // 1. En tom plan: en besked, og «Print» kan ikke trykkes
  await side.goto(BASE + '/print.html?uge');
  await ark(() => document.querySelector('#ark h1')?.textContent === 'Ugeplanen er tom', 'en tom plan skal sige «Ugeplanen er tom»');
  tjek(await side.locator('#print').isDisabled(), n + ': «Print» kan ikke trykkes, når planen er tom');
  tjek(await side.locator('#tilbage').getAttribute('href') === 'index.html#/voksen' && await side.locator('#tilbage').textContent() === 'Tilbage til ugeplanen',
    n + ': printets tilbage-knap går til ugeplanen');

  // 2. Tre retter, valgt af Rosa, Pip og Bo, og «Print» under «Mere»: side 1 er ugen, side 2 listen, som
  //    js/indkoeb.js regner den
  const dage = [{ ret: 'koedsovs', af: 'rosa', n: 4 }, null, { ret: 'tunfrikadeller', af: 'pip', n: 2 }, null, { ret: 'chorizo-pasta', af: 'bo', n: 6 }, null, null];
  await side.evaluate((p) => localStorage.setItem('kog-uge-v1', JSON.stringify(p)), { v: 1, uge, dage, n: 4, prBarn: 1, rettet: Date.now() });
  await side.goto(BASE + '/index.html#/voksen/mere');
  await forbiLaasen(H, side, 'a.print-link');
  await tryk(side, 'a.print-link');
  await ark(() => location.pathname.endsWith('/print.html') && location.search === '?uge' && document.querySelectorAll('.uge-dag').length === 7
    && !document.querySelector('#print').disabled, '«Print» under «Mere» skal åbne printet med syv dage');
  tjek(await side.locator('#ark h1').textContent() === 'Ugeplan · uge ' + ugeNr(uge), n + ': printets overskrift (' + await side.locator('#ark h1').textContent() + ')');
  tjek(await side.title() === 'Ugeplan uge ' + ugeNr(uge) + ' · Tumbi Køkken', n + ': sidens titel (' + await side.title() + ')');
  const p = await printDage(side);
  const ventet = dage.map((d, i) => ({
    dag: ['Mandag', 'Tirsdag', 'Onsdag', 'Torsdag', 'Fredag', 'Lørdag', 'Søndag'][i],
    ret: d ? RETTER[d.ret].name : 'Fri aften',
    af: d ? 'Valgt af ' + { rosa: 'Rosa', pip: 'Pip', bo: 'Bo' }[d.af] : '',
    billede: d ? d.ret : '',
  }));
  tjek(JSON.stringify(p) === JSON.stringify(ventet), n + ': ugens syv dage på printet (' + JSON.stringify(p) + ')');
  const liste = await printListe(side);
  tjek(JSON.stringify(liste) === JSON.stringify(listeFor(H, dage)), n + ': indkøbslisten på printet (' + JSON.stringify(liste).slice(0, 300) + ')');
  // Versionsnummeret (js/version.js) står i listens fod, så papiret viser, hvilken udgave det er lavet med
  tjek((await side.locator('.fod').textContent()).includes('Version ' + UDGAVE), n + ': versionsnummeret i printets fod');
  tjek(await side.evaluate(() => [...document.querySelectorAll('.afd li')].every((li) => parseFloat(getComputedStyle(li, '::before').borderTopWidth) > 0)),
    n + ': hver vare har et □');
  await tjekLayout(side, n + ' print af ugen');
  await foto(side, n + '-ugeplan-print', { fullPage: true });

  // 3. Som print på A4 (182 × 267 mm inden for margenerne, 96 dpi): værktøjslinjen er væk, listen starter på side 2,
  //    og ugen fylder højst én side
  await side.emulateMedia({ media: 'print' });
  await side.setViewportSize({ width: 688, height: 1009 });
  const pr = await side.evaluate(() => {
    const cs = getComputedStyle(document.querySelector('.liste-side'));
    return {
      vaerktoej: getComputedStyle(document.querySelector('.vaerktoej')).display,
      skift: cs.breakBefore || cs.pageBreakBefore,
      uge: Math.round(document.querySelector('.uge-side').getBoundingClientRect().height),
    };
  });
  tjek(pr.vaerktoej === 'none', n + ': værktøjslinjen skal ikke printes');
  tjek(pr.skift === 'page' || pr.skift === 'always', n + ': indkøbslisten skal starte på en ny side (' + pr.skift + ')');
  tjek(pr.uge <= 1009, n + ': ugen skal kunne være på én A4-side (' + pr.uge + ' px > 1009)');
  await foto(side, n + '-ugeplan-print-a4', { fullPage: true });
  maal.push(n + ' print af ugen: side 1 er ' + pr.uge + ' af 1009 px (A4 inden for margenerne)');
  await side.emulateMedia({ media: 'screen' });

  // 4. En ret, der ikke kan hentes: dagen siger det, og listen siger, at den mangler
  await side.route('**/opskrifter/tunfrikadeller.json', (r) => r.abort());
  await side.setViewportSize({ width: 390, height: 844 });
  await side.reload();
  await ark(() => document.querySelectorAll('.uge-dag').length === 7, 'printet med en ret, der ikke kan hentes');
  const p2 = await printDage(side);
  tjek(p2[2].ret === 'Opskriften kunne ikke hentes' && p2[0].ret === RETTER.koedsovs.name, n + ': en ret, der ikke kan hentes, står som en fejl på sin dag');
  tjek((await side.locator('.liste-note').textContent()).startsWith('Én dag mangler på listen'), n + ': listen siger, at en dag mangler');
  tjek(JSON.stringify(await printListe(side)) === JSON.stringify(listeFor(H, dage.map((d) => (d && d.ret === 'tunfrikadeller' ? null : d)))),
    n + ': listen har kun de retter, der kunne hentes');
  await tjekLayout(side, n + ' print af ugen 390×844');
  await foto(side, n + '-ugeplan-print-390x844', { fullPage: true });
  await side.unroute('**/opskrifter/tunfrikadeller.json');

  // 5. En ret, der ikke længere er i ugeplanen (pandekager), kunne godt hentes: listen siger den rigtige grund
  //    (code review U6, 23-10)
  await side.evaluate((p) => localStorage.setItem('kog-uge-v1', JSON.stringify(p)),
    { v: 1, uge, dage: dage.map((d, i) => (i === 6 ? { ret: 'pandekager', af: 'bo', n: 4 } : d)), n: 4, prBarn: 1, rettet: Date.now() });
  await side.reload();
  await ark(() => document.querySelectorAll('.uge-dag').length === 7 && !document.querySelector('#print').disabled, 'printet med en ret, der ikke er i ugeplanen');
  const note = (await side.locator('.liste-note').allTextContents()).join(' | ');
  tjek(note === 'Én dag mangler på listen, fordi retten ikke længere er i ugeplanen.', n + ': listen siger, at retten ikke er i ugeplanen (' + note + ')');
  // Dagen siger det også selv, som på voksendelens forside: intet billede og grunden under navnet (review U14)
  const soendag = await side.evaluate(() => {
    const li = document.querySelectorAll('.uge-dag')[6];
    return { billede: Boolean(li.querySelector('img.uge-billede')), meta: li.querySelector('.uge-ret .meta')?.textContent || '' };
  });
  tjek(!soendag.billede && soendag.meta === 'Retten er ikke længere i ugeplanen.', n + ': dagen med retten uden for ugeplanen siger det (' + JSON.stringify(soendag) + ')');
  tjek(JSON.stringify(await printListe(side)) === JSON.stringify(listeFor(H, dage)), n + ': listen har kun ugeplanens retter');

  // 6. Begge grunde på én gang: «Genindlæs siden» står efter sætningen om opskriften, der ikke kunne hentes, ikke efter
  //    retten uden for ugeplanen, som en genindlæsning ikke hjælper på (code review F5, 23-10)
  await side.route('**/opskrifter/tunfrikadeller.json', (r) => r.abort());
  await side.reload();
  await ark(() => document.querySelectorAll('.uge-dag').length === 7 && !document.querySelector('#print').disabled, 'printet med begge grunde');
  const note2 = (await side.locator('.liste-note').allTextContents()).join(' | ');
  tjek(note2 === 'Én dag mangler på listen, fordi opskriften ikke kunne hentes. Genindlæs siden for at prøve igen. '
    + 'Én dag mangler på listen, fordi retten ikke længere er i ugeplanen.', n + ': «Genindlæs siden» hører til opskriften, der ikke kunne hentes (' + note2 + ')');
  await side.unroute('**/opskrifter/tunfrikadeller.json');

  tjek(!side.fejl.filter((x) => !/tunfrikadeller\.json/.test(x)).length, n + ' print af ugen: ' + side.fejl.join(' | '));
  await ctx.close();
}

// ---------- Uden net: service workeren (sw.js) i en rigtig profil ----------
// De andre dele blokerer service workeren. Her får WebKit en rigtig profil, appen åbnes én gang med nettet, og så stoppes
// testens egen server (setOffline stopper også service workerens svar, så det tester ikke det, køkkenet oplever).
// Bagefter skal ugeplanen virke på alle tre skærme: børnenes valg på iPad'en, linket og listen på telefonen og printet på
// computeren. WebKit gemmer store svar 197 tegn under profilen, og over Windows' MAX_PATH mangler de i stilhed (målt i
// LEGO 22-10), så profilen ligger i en kort sti under %TEMP%\swm\ (højst 62 tegn). De tre skærme deler én profil (én
// installation), og alle har berøring (en profil har ét valg for berøring).

// ledigPort, nyFane og swFiler bruges også af test/e2e-opdatering.js
export const ledigPort = () => new Promise((ok, fejl) => {
  const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); });
  s.on('error', fejl);
});
const svarer = (url) => new Promise((ok) => http.get(url, (r) => { r.resume(); ok(true); }).on('error', () => ok(false)));
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
// Uden net venter trin 3-5 op til 20 s. Målt 23-10: siden kommer fra service workeren med det samme, men WebKits fetch
// til den stoppede server svarer ikke, så opskrifterne kommer først fra cachen efter sw.js' 4 s (index.json og så
// retterne: 6-8 s; efter code review F2 tager retterne cachen med det samme, når index.json ikke fik svar). Mod 1a3b580
// (uden de 4 s) kom de ikke inden for 20 s. Tiderne står i målingerne
const UDEN_NET_MS = 20000;
const tider = async (side, t0) => {
  const nav = await side.evaluate(() => { const e = performance.getEntriesByType('navigation')[0]; return e ? e.responseEnd : -1; }).catch(() => -1);
  return 'siden efter ' + (nav / 1000).toFixed(1) + ' s, indholdet efter ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s';
};

// Python startes direkte (ikke gennem py), så kill() stopper selve serveren og ikke kun py's starter
async function startServer(rod, port) {
  const python = execFileSync('py', ['-c', 'import sys; print(sys.executable)']).toString().trim();
  const server = spawn(python, ['-m', 'http.server', String(port), '--bind', '127.0.0.1', '--directory', rod], { stdio: 'ignore' });
  for (let i = 0; i < 50; i++) {
    if (await svarer('http://127.0.0.1:' + port + '/sw.js')) return server;
    await pause(200);
  }
  server.kill();
  throw new Error('testens egen server startede ikke på port ' + port);
}
// En server på porten, der tager imod forbindelserne, men aldrig svarer (svag 4G, wifi uden internet). Porten er lige
// sluppet af Python, så der prøves et par gange
async function haengendeServer(port) {
  for (let i = 0; i < 20; i++) {
    const forbindelser = new Set();
    const s = net.createServer((sok) => {
      forbindelser.add(sok);
      sok.on('error', () => {});
      sok.on('close', () => forbindelser.delete(sok));
    });
    const ok = await new Promise((r) => { s.once('error', () => r(false)); s.listen(port, '127.0.0.1', () => r(true)); });
    if (ok) return { stop: () => new Promise((r) => { for (const x of forbindelser) x.destroy(); s.close(() => r()); }) };
    await pause(250);
  }
  return null;
}

async function stopServer(server, port) {
  server.kill();
  for (let i = 0; i < 50 && await svarer('http://127.0.0.1:' + port + '/sw.js'); i++) await pause(100);
  return !(await svarer('http://127.0.0.1:' + port + '/sw.js'));
}

// FILER og INDHOLD, som de står i sw.js
export function swFiler(rod) {
  const kilde = fs.readFileSync(path.join(rod, 'sw.js'), 'utf8');
  const blok = /const FILER = \[([\s\S]*?)\];/.exec(kilde)[1];
  return { filer: [...blok.matchAll(/'([^']+)'/g)].map((m) => m[1]), indhold: /const INDHOLD = '([0-9a-f]+)'/.exec(kilde)[1] };
}

// En fane i profilen med samme vagter som nySide: konsolfejl, sidefejl, svar over 400 og forespørgsler, der fejler
export async function nyFane(ctx, skaerm) {
  const side = await ctx.newPage();
  await side.setViewportSize(skaerm.viewport);
  side.fejl = [];
  side.on('pageerror', (e) => side.fejl.push('pageerror: ' + e.message));
  side.on('console', (m) => {
    if (m.type() !== 'error') return;
    if (side.iFoto && /^Refused to apply a stylesheet/.test(m.text())) return; // testens eget <style>, se foto()
    side.fejl.push('console: ' + m.text());
  });
  side.on('response', (r) => { if (r.status() >= 400) side.fejl.push('HTTP ' + r.status() + ': ' + r.url()); });
  side.on('requestfailed', (r) => side.fejl.push('requestfailed: ' + r.url() + ' (' + (r.failure() || {}).errorText + ')'));
  return side;
}

async function udenNet(H) {
  const { ROD, RETTER, SKAERME, tjek, tjekLayout, foto, tryk, venterPaa, h1, maal, forfalskninger, LYD_TEKSTER } = H;
  const [ipad, iphone, desktop] = SKAERME;
  console.log('[alle] ugeplan: uden net (service workeren i en rigtig profil)');
  const mappe = path.join(os.tmpdir(), 'swm', 'k' + Date.now().toString(36));
  const profil = path.join(mappe, 'p');
  if (profil.length > 62) {
    tjek(false, 'uden net: profilstien er for lang til WebKits cache (' + profil.length + ' tegn, højst 62): ' + profil);
    return;
  }
  const { filer, indhold } = swFiler(ROD);
  const port = await ledigPort();
  const base = 'http://127.0.0.1:' + port;
  const uge = planMandag(new Date());
  let server = await startServer(ROD, port);
  let haenger = null; // trin 6: serveren, der aldrig svarer
  const ctx = await hentPlaywright().webkit.launchPersistentContext(profil, { viewport: ipad.viewport, hasTouch: true, deviceScaleFactor: 1, locale: 'da-DK' });
  try {
    await ctx.addInitScript(forfalskninger, LYD_TEKSTER);

    // 1. Med nettet: ugeplanen åbnes, Bo har mandag, og service workeren gemmer alle FILER i «kog-<INDHOLD>».
    //    Profilens egen første fane lukkes, når testens fane er åben (så profilen aldrig står uden en fane)
    const foerste = ctx.pages();
    let side = await nyFane(ctx, ipad);
    for (const s of foerste) await s.close();
    await side.goto(base + '/index.html#/voksen');
    await forbiLaasen(H, side, '.voksen-uge');
    await side.evaluate((p) => localStorage.setItem('kog-uge-v1', JSON.stringify(p)),
      { v: 1, uge, dage: [{ ret: 'koedsovs', af: 'bo', n: 4 }, null, null, null, null, null, null], n: 4, prBarn: 1, rettet: Date.now() });
    const sw = await side.evaluate(async (antal) => {
      if (!('serviceWorker' in navigator) || !window.caches) return { mangler: true };
      await Promise.race([navigator.serviceWorker.ready, new Promise((r) => setTimeout(r, 10000))]);
      let ud = {};
      for (let i = 0; i < 80; i++) {
        const navne = (await caches.keys()).filter((k) => k.startsWith('kog-') && !k.startsWith('kog-lyd-'));
        const gemt = navne.length === 1 ? (await (await caches.open(navne[0])).keys()).length : 0;
        ud = { navne, gemt, styret: Boolean(navigator.serviceWorker.controller) };
        if (ud.styret && gemt >= antal) break;
        await new Promise((r) => setTimeout(r, 250));
      }
      return ud;
    }, filer.length + 1); // FILER og sw-indhold.json (sw.js gemmer den til den næste udgave)
    if (sw.mangler) {
      tjek(false, 'uden net: WebKit har ingen service worker eller Cache API i en rigtig profil');
      return;
    }
    tjek(sw.styret, 'uden net: siden skal være styret af service workeren, før nettet forsvinder');
    tjek(sw.navne.join() === 'kog-' + indhold && sw.gemt === filer.length + 1,
      'uden net: cachen «kog-' + indhold + '» skal have alle ' + filer.length + ' FILER og sw-indhold.json (fik ' + sw.gemt + ' i ' + sw.navne.join(', ') + ')');
    tjek(side.fejl.length === 0, 'uden net, før serveren stoppes: ' + side.fejl.join(' | '));
    await side.close();

    // 2. Nettet forsvinder: testens server stoppes
    tjek(await stopServer(server, port), 'uden net: testens egen server skal være stoppet');
    server = null;

    // 3. iPad: Rosa vælger tirsdag uden net, og ugeplanen viser begge dage
    side = await nyFane(ctx, ipad);
    let t0 = Date.now();
    await side.goto(base + '/index.html#/uge/vaelg');
    await venterPaa(side, () => document.querySelector('.dyr-gitter'), null, 'ipad uden net: dyrene skal vises', UDEN_NET_MS);
    maal.push('ipad uden net: ' + await tider(side, t0));
    tjek(await side.evaluate(() => Boolean(navigator.serviceWorker.controller)), 'ipad uden net: siden skal komme fra service workeren');
    tjek(await h1(side) === 'Hvem skal vælge?', 'ipad uden net: «Hvem skal vælge?» (' + await h1(side) + ')');
    await tjekLayout(side, 'ipad uden net: hvem');
    await tryk(side, '.dyr-kort[data-dyr="rosa"]');
    await venterPaa(side, () => document.querySelector('.ret-kort'), null, 'ipad uden net: Rosa skal åbne retterne');
    // Billederne kan være på vej fra cachen, når kortene står der («billeder ikke indlæst: grafik/ret-cremet-koedsovs.webp»
    // i én af to kørsler 29-10, og billedet stod på skærmbilledet lige efter). Vent, til alle er færdige (også de fejlede)
    await side.waitForFunction(() => [...document.images].every((i) => i.complete), null, { timeout: 5000 }).catch(() => {});
    await tjekLayout(side, 'ipad uden net: retter');
    await foto(side, 'ipad-uden-net-retter');
    const valgt = await side.locator('.ret-kort').first().getAttribute('data-ret');
    await tryk(side, '.ret-kort[data-ret="' + valgt + '"]');
    await tryk(side, VAELG);
    await venterPaa(side, () => document.querySelector('.dag-brikker'), null, 'ipad uden net: fluebenet skal åbne dagene');
    await tryk(side, '.dag-brik[data-dag="1"]');
    await tryk(side, VAELG);
    await venterPaa(side, () => location.hash === '#/uge/vaelg' && document.querySelector('.dyr-gitter'), null, 'ipad uden net: valget skal gemmes');
    const plan = JSON.parse(await side.evaluate(() => localStorage.getItem('kog-uge-v1')) || '{}');
    tjek(plan.dage && plan.dage[1] && plan.dage[1].ret === valgt && plan.dage[1].af === 'rosa',
      'ipad uden net: Rosas ret skal stå på tirsdag (' + JSON.stringify(plan.dage) + ')');
    tjek(await sagt(side) === siger(R.UGE_TAK), 'ipad uden net: stemmen takker (' + await sagt(side) + ')');
    await valgHash(side, '#/voksen');
    await forbiLaasen(H, side, '.voksen-uge');
    await venterPaa(side, () => document.querySelectorAll('.voksen-uge > .voksen-dag').length === 7, null, 'ipad uden net: ugeplanen');
    const r = await raekker(side);
    tjek(r[0]?.navn === RETTER.koedsovs.name && r[1]?.navn === RETTER[valgt].name, 'ipad uden net: ugeplanen viser mandag og tirsdag (' + JSON.stringify(r.slice(0, 2)) + ')');
    await tjekLayout(side, 'ipad uden net: ugeplanen');
    await foto(side, 'ipad-uden-net-oversigt');
    tjek(side.fejl.length === 0, 'ipad uden net: ' + side.fejl.join(' | '));
    await side.close();

    // 4. Telefonen: linket til ugens plan (lavet her med kod(), som «Send til telefon» laver det) åbner listen uden net,
    //    og en afkrydsning overlever en genindlæsning
    const dage = [{ ret: 'koedsovs', n: 4 }, { ret: valgt, n: 4 }, null, null, null, null, null];
    side = await nyFane(ctx, iphone);
    t0 = Date.now();
    await side.goto(base + '/index.html#/hent/' + kod(uge, dage));
    await venterPaa(side, () => location.hash === '#/indkoeb' && document.querySelector('.liste-tal'), null, 'iphone uden net: linket skal åbne listen', UDEN_NET_MS);
    maal.push('iphone uden net: ' + await tider(side, t0));
    tjek(await side.evaluate(() => Boolean(navigator.serviceWorker.controller)), 'iphone uden net: listen skal komme fra service workeren');
    let l = await listeNu(side);
    tjek(JSON.stringify(l.afd) === JSON.stringify(forventet(H, dage).afd), 'iphone uden net: listen er grupper() af de to retter (' + JSON.stringify(l.afd).slice(0, 200) + ')');
    const vare = await side.locator('li[data-vare]:not(.koebt) .vare .vare-navn').first().textContent();
    await tryk(side, 'li[data-vare]:not(.koebt) .vare');
    await side.reload();
    await side.waitForSelector('.liste-tal');
    l = await listeNu(side);
    tjek(l.koebt.join() === vare, 'iphone uden net: afkrydsningen skal overleve en genindlæsning (' + l.koebt.join(', ') + ')');
    await side.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)));
    await tjekLayout(side, 'iphone uden net: listen');
    await foto(side, 'iphone-uden-net-liste');
    tjek(side.fejl.length === 0, 'iphone uden net: ' + side.fejl.join(' | '));
    await side.close();

    // 5. Computeren: printet af ugen og listen
    side = await nyFane(ctx, desktop);
    t0 = Date.now();
    await side.goto(base + '/print.html?uge');
    await venterPaa(side, () => document.querySelectorAll('.uge-dag').length === 7 && !document.querySelector('#print').disabled, null, 'desktop uden net: printet', UDEN_NET_MS);
    maal.push('desktop uden net: ' + await tider(side, t0));
    tjek(await side.evaluate(() => Boolean(navigator.serviceWorker.controller)), 'desktop uden net: printet skal komme fra service workeren');
    const p = await printDage(side);
    tjek(p[0]?.ret === RETTER.koedsovs.name && p[1]?.ret === RETTER[valgt]?.name && p[1]?.af === 'Valgt af Rosa',
      'desktop uden net: printet viser mandag og tirsdag (' + JSON.stringify(p.slice(0, 2)) + ')');
    tjek(JSON.stringify(await printListe(side)) === JSON.stringify(listeFor(H, dage)), 'desktop uden net: printets indkøbsliste');
    await tjekLayout(side, 'desktop uden net: printet');
    await foto(side, 'desktop-uden-net-print', { fullPage: true });
    tjek(side.fejl.length === 0, 'desktop uden net: ' + side.fejl.join(' | '));
    await side.close();
    maal.push('uden net: ' + filer.length + ' FILER i kog-' + indhold + '; børnenes valg, listen og printet virkede med serveren stoppet');

    // 6. Nettet tager imod, men svarer aldrig (svag 4G, wifi uden internet): en server på samme port, der aldrig svarer.
    //    Opskrifterne er netværk først, men kommer fra cachen efter 4 s, så linket åbner listen (code review U3, 23-10)
    haenger = await haengendeServer(port);
    tjek(Boolean(haenger), 'nettet svarer aldrig: den hængende server kunne ikke starte på port ' + port);
    if (haenger) {
      side = await nyFane(ctx, iphone);
      const t0 = Date.now();
      await side.goto(base + '/index.html#/hent/' + kod(uge, dage), { waitUntil: 'commit', timeout: 15000 }).catch(() => {});
      const kom = await venterPaa(side, () => location.hash === '#/indkoeb' && document.querySelector('.liste-tal'), null,
        'iphone, nettet svarer aldrig: linket skal åbne listen inden for 15 s', 15000);
      const sek = Math.round((Date.now() - t0) / 100) / 10;
      if (kom) {
        tjek(await side.evaluate(() => Boolean(navigator.serviceWorker.controller)), 'iphone, nettet svarer aldrig: siden skal komme fra service workeren');
        // Det er samme liste som i trin 4: varen, der blev krydset af dér, står nederst i sin afdeling, så rækkefølgen
        // sammenlignes ikke
        const sorteret = (afd) => JSON.stringify(afd.map((a) => ({ navn: a.navn, varer: [...a.varer].sort() })));
        const l6 = await listeNu(side);
        tjek(sorteret(l6.afd) === sorteret(forventet(H, dage).afd) && l6.koebt.join() === vare,
          'iphone, nettet svarer aldrig: listen er de to retter, og afkrydsningen fra trin 4 er der stadig (' + l6.koebt.join(', ') + ')');
      }
      maal.push('nettet svarer aldrig: listen ' + (kom ? 'kom efter ' + sek + ' s' : 'kom ikke inden for 15 s'));
      await side.close();
    }
  } finally {
    await ctx.close();
    if (haenger) await haenger.stop();
    if (server) await stopServer(server, port);
    try {
      fs.rmSync(mappe, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch (e) {
      maal.push('uden net: profilen ' + mappe + ' kunne ikke slettes (' + e.code + ')');
    }
  }
}
