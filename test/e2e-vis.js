// e2e-vis.js — «Vis på iPad'en» (v15, js/vis.js) i WebKit. Køres af test-e2e.js med E2E_DELE=vis, som giver sine
// hjælpere med (H). Parseren og knappens adresse prøves uden browser i test-vis.js, test-forside.js og test-voksen-del.js.
// iPhone (390×844): arket under en udfyldt dag har knappen (mindst 48 px, inden for skærmen), og uden delearket kopieres
// linket til den rigtige adresse, også med «Mere grønt i maden». iPad (1180×820): linket åbnet som fra Beskeder viser
// retten med mere grønt til 6 portioner og linserne, intet gemmes, «Start» og trinene virker, og pilen går til
// forsiden. Et dårligt link viser den faste tekst, intet fra adressen, og «Til forsiden» virker. Et link til grundretten
// med «Mere grønt i maden» slået til på iPad'en viser grundretten, også efter en genindlæsning midt i trinene, og retten
// står stadig til linkets 6 portioner efter genindlæsningen og efter printets «Tilbage til opskriften» (rettelsesrunde 2:
// «/n6» i adressen). Desuden på alle tre skærme: beskeden under arkets knapper er lige så bred som knapperne.
import { lavModel } from '../js/model.js';
import { planMandag } from '../js/tid.js';

const RET = 'koedsovs';

export async function vis(browser, H) {
  await telefon(browser, H);
  await ipad(browser, H);
  await beskedBredde(browser, H);
}

// Forbi voksendelens hold (låsen lukker på forsiden, så holdet står der igen ved hver runde)
async function forbiLaasen(H, side, sel) {
  await side.waitForSelector('.voksen-vagt, ' + sel);
  if (await side.locator('.voksen-vagt').count()) {
    await side.locator('.voksen-vagt').first().scrollIntoViewIfNeeded();
    await H.hold(side, '.voksen-vagt');
  }
  await side.waitForSelector(sel);
}

// Adressen skiftes i samme dokument (som gaaTil i e2e-voksen.js): en ny indlæsning midt i hentningen af opskrifterne
// afbryder den, og det tæller som fejl
async function gaaTil(side, h) {
  const skift = await side.evaluate((x) => {
    if (location.hash === x) return false;
    document.querySelector('main')?.setAttribute('data-gammel', '');
    location.hash = x;
    return true;
  }, h);
  if (skift) await side.waitForFunction(() => !document.querySelector('main[data-gammel]'), null, { timeout: 6000 });
}

// Kødsovsen torsdag til 6 personer. groen: «Mere grønt i maden» er slået til (kog-familie-v1). Forsiden er vist, dvs.
// alle opskrifter er hentet (indlaes i app.js tegner først, når de er), og planen læses, hver gang en skærm tegnes
async function medPlan(side, groen) {
  const plan = { v: 1, uge: planMandag(new Date()), dage: [null, null, null, { ret: RET, af: 'rosa', n: 6 }, null, null, null], n: 4, prBarn: 1, rettet: Date.now() };
  const familie = { v: 1, voksne: null, boern: null, barnAndel: 0.7, udvalg: null, favoritter: [], lavet: {}, mereGroent: groen };
  await gaaTil(side, '#/');
  await side.waitForSelector('.gruppe-knap');
  await side.evaluate(({ p, f }) => {
    localStorage.clear();
    localStorage.setItem('kog-uge-v1', JSON.stringify(p));
    localStorage.setItem('kog-familie-v1', JSON.stringify(f));
  }, { p: plan, f: familie });
  await gaaTil(side, '#/voksen');
}

async function telefon(browser, H) {
  const { BASE, SKAERME, nySide, tjek, tjekLayout, foto, venterPaa } = H;
  const skaerm = SKAERME[1];
  const n = skaerm.navn;
  console.log('[' + n + '] vis på iPad\'en: knappen under dagen og linket i udklipsholderen');
  const { ctx, side } = await nySide(browser, skaerm, { serviceWorkers: 'block' });
  await ctx.addInitScript(() => {
    window.__kopieret = [];
    Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: (t) => { window.__kopieret.push(t); return Promise.resolve(); } } });
  });
  await side.goto(BASE + '/index.html');
  for (const groen of [false, true]) {
    const hvor = n + (groen ? ' (mere grønt)' : '');
    await medPlan(side, groen);
    await forbiLaasen(H, side, '.voksen-uge');
    // Arket huskes i hukommelsen (aabenDag i js/ugeplan.js): står det allerede åbent, ville et tryk lukke det
    if (!await side.locator('#dag-ark-3').count()) await H.tryk(side, '[data-fokus="dag-3"]');
    await side.waitForSelector('#dag-ark-3');
    const sel = '#dag-ark-3 [data-fokus="dag-3-ipad"]';
    await side.locator(sel).scrollIntoViewIfNeeded();
    const k = await side.evaluate((s) => {
      const b = document.querySelector(s);
      if (!b) return null;
      const r = b.getBoundingClientRect();
      return { tag: b.tagName, tekst: b.textContent.trim(), b: Math.round(r.width), h: Math.round(r.height), venstre: r.left, hoejre: r.right, bredde: innerWidth };
    }, sel);
    tjek(k && k.tag === 'BUTTON' && k.tekst === 'Vis på iPad\'en', hvor + ': arket har knappen «Vis på iPad\'en» (' + JSON.stringify(k) + ')');
    tjek(k && k.h >= 48 && k.b >= 48, hvor + ': knappen er mindst 48 px (' + (k && k.b + '×' + k.h) + ')');
    tjek(k && k.venstre >= 0 && k.hoejre <= k.bredde, hvor + ': knappen står inden for skærmen (' + (k && Math.round(k.venstre) + '-' + Math.round(k.hoejre)) + ' af ' + (k && k.bredde) + ')');
    if (!groen) {
      await tjekLayout(side, hvor + ' arket med «Vis på iPad\'en»');
      await foto(side, n + '-vis-paa-ipad-knap', { fullPage: true });
    }
    await side.evaluate(() => { window.__kopieret = []; });
    await H.tryk(side, sel);
    await venterPaa(side, () => window.__kopieret.length === 1, null, hvor + ': knappen kopierer linket');
    const url = BASE + '/index.html#/vis/' + RET + (groen ? '/groen' : '') + '/6';
    const kopi = await side.evaluate(() => window.__kopieret[0]);
    tjek(kopi === url, hvor + ': udklipsholderen har ' + url + ' (fandt ' + kopi + ')');
    const besked = await side.locator('#dag-ark-3 .uge-besked').textContent().catch(() => '');
    tjek(besked === 'Linket er kopieret. Send det til\u00a0iPad\'en.', hvor + ': beskeden i arket (' + besked + ')');
    tjek(await side.evaluate(() => document.activeElement?.dataset.fokus) === 'dag-3-ipad', hvor + ': fokus bliver på knappen');
  }
  tjek(side.fejl.length === 0, n + ' (vis på iPad\'en): ' + side.fejl.join(' | '));
  await ctx.close();
}

// Rettelsesrunde 2, LAV 5 (22-11): over 700 px var beskeden under arkets knapper hele arkets bredde (229-1085 mod
// knappernes 229-625 px på iPad'en). Nu flugter dens kanter med knappernes gitter på alle tre skærme (højst 1 px)
async function beskedBredde(browser, H) {
  const { BASE, SKAERME, nySide, tjek, foto, venterPaa } = H;
  for (const skaerm of SKAERME) {
    const n = skaerm.navn;
    console.log('[' + n + '] vis på iPad\'en: beskeden under arkets knapper er lige så bred som knapperne');
    const { ctx, side } = await nySide(browser, skaerm, { serviceWorkers: 'block' });
    await ctx.addInitScript(() => {
      Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.resolve() } });
    });
    await side.goto(BASE + '/index.html');
    await medPlan(side, false);
    await forbiLaasen(H, side, '.voksen-uge');
    if (!await side.locator('#dag-ark-3').count()) await H.tryk(side, '[data-fokus="dag-3"]');
    await side.waitForSelector('#dag-ark-3');
    await side.locator('#dag-ark-3 [data-fokus="dag-3-ipad"]').scrollIntoViewIfNeeded();
    await H.tryk(side, '#dag-ark-3 [data-fokus="dag-3-ipad"]');
    await venterPaa(side, () => document.querySelector('#dag-ark-3 .uge-besked'), null, n + ': beskeden står i arket');
    const m = await side.evaluate(() => {
      const kant = (e) => { const r = e.getBoundingClientRect(); return { v: Math.round(r.left), h: Math.round(r.right) }; };
      const ark = document.getElementById('dag-ark-3');
      return { gitter: kant(ark.querySelector('.voksen-dag-handlinger')), besked: kant(ark.querySelector('.uge-besked')), bredde: innerWidth };
    });
    const ens = (x, y) => Math.abs(x - y) <= 1;
    tjek(ens(m.besked.v, m.gitter.v) && ens(m.besked.h, m.gitter.h) && m.besked.h <= m.bredde,
      n + ': beskeden flugter med knapperne (besked ' + m.besked.v + '-' + m.besked.h + ', knapper ' + m.gitter.v + '-' + m.gitter.h + ')');
    if (skaerm === SKAERME[0]) {
      await side.locator('#dag-ark-3 .uge-besked').scrollIntoViewIfNeeded();
      await foto(side, n + '-vis-paa-ipad-besked');
    }
    tjek(side.fejl.length === 0, n + ' (beskeden under arkets knapper): ' + side.fejl.join(' | '));
    await ctx.close();
  }
}

async function ipad(browser, H) {
  const { BASE, SKAERME, RETTER, nySide, tjek, tjekLayout, foto, venterPaa, h1 } = H;
  const skaerm = SKAERME[0];
  const n = skaerm.navn;
  console.log('[' + n + '] vis på iPad\'en: linket åbner retten med mere grønt til 6, og et dårligt link');
  const groen = lavModel(RETTER[RET]).groen;
  const { ctx, side } = await nySide(browser, skaerm, { serviceWorkers: 'block' });
  const lageret = () => side.evaluate(() => JSON.stringify(Object.entries(localStorage).sort()));
  // Retten er tegnet, når opskrifterne er hentet; «Henter opskrifterne …» er også en statusskærm
  const faerdig = '#app > main.ret, #app > main.status-skaerm .status-boks:not(.henter) h1';

  // Linket åbnes som fra Beskeder: en ny indlæsning af siden
  await side.goto(BASE + '/index.html#/vis/' + RET + '/groen/6');
  await side.waitForSelector(faerdig);
  tjek(await side.evaluate(() => location.hash) === '#/ret/' + RET + '/groen/n6', n + ': adressen er skiftet til retten (' + await side.evaluate(() => location.hash) + ')');
  const skaleret = await side.locator('.meta .skaleret').textContent().catch(() => null);
  tjek(skaleret === 'Til 6 portioner', n + ': «Til 6 portioner» (' + skaleret + ')');
  const ingr = await side.evaluate(() => [...document.querySelectorAll('.ingr')].map((b) => b.getAttribute('aria-label')));
  tjek(ingr.some((t) => /røde linser/.test(t)), n + ': linserne står i ingredienserne (' + ingr.length + ' linjer)');
  tjek(await lageret() === '[]', n + ': linket gemmer intet i localStorage');
  await tjekLayout(side, n + ' retten fra linket', { knapperSes: true });
  await foto(side, n + '-vis-ret');

  // «Start» og trinene
  await H.tryk(side, '.start');
  await venterPaa(side, (h) => location.hash === h, '#/ret/' + RET + '/groen/n6/trin/1', n + ': «Start» åbner trin 1 med mere grønt');
  tjek(await side.locator('.trin-nr').textContent() === 'Trin 1 af ' + groen.trin.length, n + ': trinene er udgavens med mere grønt (' + groen.trin.length + ')');
  tjek(!groen.trin[0].voksen, 'testen regner med, at trin 1 ikke er et voksen-trin');
  await H.tryk(side, '.naeste');
  await venterPaa(side, (h) => location.hash === h, '#/ret/' + RET + '/groen/n6/trin/2', n + ': «Næste» går til trin 2');
  await H.tryk(side, '.handlinger .tilbage');
  await venterPaa(side, (h) => location.hash === h, '#/ret/' + RET + '/groen/n6/trin/1', n + ': «Tilbage» går til trin 1');
  await H.tryk(side, '.handlinger .tilbage');
  await venterPaa(side, (h) => location.hash === h, '#/ret/' + RET + '/groen/n6', n + ': «Tilbage» fra trin 1 går til retten');
  tjek(await side.locator('.meta .skaleret').textContent().catch(() => null) === 'Til 6 portioner', n + ': retten står stadig til 6');
  await H.tryk(side, '.topbar .knap[aria-label="Tilbage"]');
  await venterPaa(side, () => location.hash === '#/' && Boolean(document.querySelector('.gruppe-knap')), null, n + ': pilen fra retten går til børnenes forside');

  // Dårlige links: den faste tekst, intet fra adressen og vejen til forsiden. Trinene har gemt, hvor man kom til (kog-v1,
  // som altid), så lageret sammenlignes før og efter hvert link
  for (const del of ['/' + RET + '/groen/06', '/%3Cimg%20src=x%3Ehej', '/constructor', '/' + RET + '/13']) {
    const foer = await lageret();
    await side.goto('about:blank'); // et nyt dokument, som når linket åbnes fra Beskeder
    await side.goto(BASE + '/index.html#/vis' + del);
    await side.waitForSelector(faerdig);
    const titel = await h1(side);
    tjek(titel === 'Linket kan ikke\u00a0åbnes', n + ' #/vis' + del + ': den faste tekst (' + titel + ')');
    const r = await side.evaluate(() => ({ tekst: document.querySelector('#app').textContent, img: document.querySelectorAll('#app img[src="x"]').length }));
    tjek(!/hej|<img|06|13|constructor/.test(r.tekst) && r.img === 0, n + ' #/vis' + del + ': intet fra adressen på skærmen');
    tjek(await lageret() === foer, n + ' #/vis' + del + ': intet gemt');
  }
  await tjekLayout(side, n + ' et dårligt link');
  await foto(side, n + '-vis-daarligt-link');
  await H.tryk(side, 'main.status-skaerm button:has-text("Til forsiden")');
  await venterPaa(side, () => location.hash === '#/' && Boolean(document.querySelector('.gruppe-knap')), null, n + ': «Til forsiden» fra den faste tekst');

  // Review L7 (22-11): et link til grundretten på en iPad, hvor «Mere grønt i maden» er slået til, viser grundretten, også
  // efter en genindlæsning midt i trinene («/grund» i adressen, review M1). Udgaven med mere grønt har et trin mere, så
  // «Trin x af N» viser udgaven på hvert trin, og trinteksten på det første trin, der er forskelligt
  const grund = lavModel(RETTER[RET]);
  const forskel = grund.trin.findIndex((t, i) => t.tekst !== groen.trin[i].tekst) + 1;
  const hn = n + ' (mere grønt slået til, link til grundretten)';
  tjek(forskel > 2 && !grund.trin[0].voksen, 'testen regner med, at trin 1 ikke er et voksen-trin, og at trin 1 og 2 er ens (første forskel: trin ' + forskel + ')');
  await side.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('kog-familie-v1', JSON.stringify({ v: 1, voksne: null, boern: null, barnAndel: 0.7, udvalg: null, favoritter: [], lavet: {}, mereGroent: true }));
  });
  await side.goto('about:blank');
  await side.goto(BASE + '/index.html#/vis/' + RET + '/6');
  await side.waitForSelector(faerdig);
  const gHash = await side.evaluate(() => location.hash);
  const LAAST = '#/ret/' + RET + '/grund/n6';
  tjek(gHash === LAAST, hn + ': adressen låser grundretten og de 6 portioner (' + gHash + ')');
  // Retten i den låste udgave og til 6 portioner: ingen linser og «Til 6 portioner» (iPad'en har ingen dag og ingen
  // husstand, så uden «/n6» stod opskriftens egne 4 personer)
  const retNu = () => side.evaluate(() => ({
    hash: location.hash,
    skaleret: document.querySelector('.meta .skaleret')?.textContent ?? null,
    linser: [...document.querySelectorAll('.ingr')].some((b) => /røde linser/.test(b.getAttribute('aria-label'))),
    linjer: document.querySelectorAll('.ingr').length,
  }));
  const tjekRet = async (hvad) => {
    const r = await retNu();
    tjek(r.hash === LAAST && r.skaleret === 'Til 6 portioner' && !r.linser && r.linjer > 0, hn + ': ' + hvad + ': grundretten til 6 portioner (' + JSON.stringify(r) + ')');
  };
  await tjekRet('retten fra linket');
  await H.tryk(side, '.start');
  await venterPaa(side, (h) => location.hash === h, LAAST + '/trin/1', hn + ': «Start» åbner grundrettens trin 1');
  await H.tryk(side, '.naeste');
  await venterPaa(side, (h) => location.hash === h, LAAST + '/trin/2', hn + ': «Næste» går til trin 2');
  const trinEfterGenindlaesning = async (nr, hvad) => {
    await side.reload();
    await side.waitForSelector('.trin-nr');
    const t = { hash: await side.evaluate(() => location.hash), nr: await side.locator('.trin-nr').textContent(), titel: await h1(side) };
    const ventet = { hash: LAAST + '/trin/' + nr, nr: 'Trin ' + nr + ' af ' + grund.trin.length, titel: grund.trin[nr - 1].tekst };
    tjek(JSON.stringify(t) === JSON.stringify(ventet), hn + ': ' + hvad + ' efter en genindlæsning er grundrettens (' + JSON.stringify(t) + ')');
  };
  await trinEfterGenindlaesning(2, 'trin 2');
  // Rettelsesrunde 2, M1 (22-11): efter genindlæsningen midt i trinene gik retten fra «Til 6 portioner» til «4 personer».
  // «Tilbage» to gange fra trin 2 er retten igen: stadig 6 portioner og grundretten
  await H.tryk(side, '.handlinger .tilbage');
  await venterPaa(side, (h) => location.hash === h, LAAST + '/trin/1', hn + ': «Tilbage» efter genindlæsningen går til trin 1');
  await H.tryk(side, '.handlinger .tilbage');
  await venterPaa(side, (h) => location.hash === h && document.querySelector('main.ret'), LAAST, hn + ': «Tilbage» fra trin 1 går til retten');
  await tjekRet('retten efter en genindlæsning midt i trinene');
  await foto(side, n + '-vis-ret-efter-genindlaesning');
  // Printet fra retten: n=6 og grund=1, og «Tilbage til opskriften» (en ny indlæsning) beholder begge
  await side.locator('.print-knap').scrollIntoViewIfNeeded();
  await H.hold(side, '.print-knap');
  await venterPaa(side, () => location.pathname.endsWith('/print.html') && document.querySelector('.tjek li'), null, hn + ': «Print» åbner printet');
  const pr = await side.evaluate(() => ({
    search: location.search,
    meta: document.querySelector('.hoved .meta')?.textContent ?? '',
    linser: [...document.querySelectorAll('.tjek li')].some((li) => /røde linser/.test(li.textContent)),
    tilbage: document.getElementById('tilbage').getAttribute('href'),
  }));
  tjek(pr.search === '?ret=' + RET + '&n=6&grund=1' && pr.meta.startsWith('Til 6 portioner') && !pr.linser, hn + ': printet er grundretten til 6 portioner (' + JSON.stringify(pr) + ')');
  tjek(pr.tilbage === 'index.html' + LAAST, hn + ': «Tilbage til opskriften» går til ' + LAAST + ' (' + pr.tilbage + ')');
  await H.tryk(side, '#tilbage');
  await venterPaa(side, () => location.pathname.endsWith('/index.html') && document.querySelector('main.ret .meta'), null, hn + ': «Tilbage til opskriften» åbner retten');
  await tjekRet('retten efter printets «Tilbage til opskriften»');
  // Og trinene derfra, efter en genindlæsning på det første trin, der er anderledes med mere grønt
  await gaaTil(side, LAAST + '/trin/' + forskel);
  await trinEfterGenindlaesning(forskel, 'trin ' + forskel + ' (det første, der er anderledes med mere grønt)');
  tjek(side.fejl.length === 0, n + ' (vis på iPad\'en): ' + side.fejl.join(' | '));
  await ctx.close();
}
