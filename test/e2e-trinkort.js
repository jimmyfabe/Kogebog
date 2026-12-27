// e2e-trinkort.js — «Mere forklaring» på trinnene (v21, docs/v21-plan-26-12-2026.md) i en rigtig browser: scenen med
// ingredienserne i karret, symbolerne med mængden og det store kort. Det, det falske DOM i test-forside.js ikke kan se:
// mål, rulning, rigtigt fokus, inert og «mindre bevægelse». Køres af test/test-e2e.js (E2E_DELE=trinkort).
// De ti retter med hele forklaringen (samme liste som EKSEMPLER i test-brug.js). E2E_TRINKORT_RETTER=a,b begrænser dem
const RETTER_MED = process.env.E2E_TRINKORT_RETTER ? process.env.E2E_TRINKORT_RETTER.split(',').map((x) => x.trim())
  : ['honninghjerter', 'boller-i-karry', 'koedsovs', 'frikadeller', 'pandekager', 'boller', 'kylling-i-karry', 'kartoffelmos', 'pladepizza', 'vanilje-cupcakes'];
const KORT_TRIN = '#/ret/boller-i-karry/trin/6'; // fire symboler, det sidste med et langt mål
const MAENGDE_MINDST = 48; // px på kortet, også for et langt mål: skal kunne læses fra bordet, en meter væk

export async function trinkort(browser, H) {
  for (const skaerm of H.SKAERME) {
    await alleTrin(browser, H, skaerm);
    await kortet(browser, H, skaerm);
  }
  for (const s of LAVE) await lavHoejde(browser, H, s);
  for (const s of FRIE) await fritBillede(browser, H, s);
  await mindreBevaegelse(browser, H);
}

// Lave skærme (UI-review 27-12-2026): en iPhone i Safari med adresselinjen og iPad'en i sit tastaturcover med Safaris linjer.
// knapper: «Læs op» og «Start timer» skal stå helt over bunden ved rulning 0
const LAVE = [
  { navn: 'iphone-safari', viewport: { width: 390, height: 664 }, hasTouch: true, knapper: true },
  { navn: 'ipad-cover', viewport: { width: 1180, height: 690 }, hasTouch: true, knapper: true },
];

// På 390×664 lå «Læs op» under bunden på 32 af 157 trin og «Start timer» på 6. Billedet må godt blive mindre, men ikke under
// BILLEDE_MINDST: det er det, børnene læser trinnet på. Ruller indholdet bag bunden, har den en streg (på telefonen altid)
const BILLEDE_MINDST = 100;
async function lavHoejde(browser, H, skaerm) {
  const { RETTER, nySide, tjek, tjekLayout } = H;
  const n = skaerm.navn;
  console.log('[' + n + '] mere forklaring: knapperne over bunden på ' + skaerm.viewport.width + '×' + skaerm.viewport.height);
  const { ctx, side } = await nySide(browser, skaerm, { serviceWorkers: 'block', reducedMotion: 'reduce' });
  for (const id of RETTER_MED) {
    for (let nr = 1; nr <= RETTER[id].recipeInstructions.length; nr++) {
      const hvor = n + ' ' + id + ' trin ' + nr;
      await gaaTil(H, side, '#/ret/' + id + '/trin/' + nr);
      const r = await side.evaluate(() => {
        const bund = document.querySelector('.handlinger');
        const top = bund.getBoundingClientRect().top;
        const under = (s) => { const e = document.querySelector(s); return e ? Math.round(e.getBoundingClientRect().bottom - top) : -1; };
        const stil = getComputedStyle(bund);
        return { harLaes: !!document.querySelector('.scene .laes-op'), laes: under('.scene .laes-op'), timer: under('.scene .timer-start'), ramme: Math.round(document.querySelector('.verbum-ramme').getBoundingClientRect().height),
          ruller: document.documentElement.scrollHeight > innerHeight + 1, streg: stil.boxShadow !== 'none' || parseFloat(stil.borderTopWidth) > 0 };
      });
      tjek(r.harLaes, hvor + ': «Læs op» mangler');
      if (skaerm.knapper) tjek(r.laes <= 0 && r.timer <= 0, hvor + ': under bunden: «Læs op» ' + r.laes + ' px, «Start timer» ' + r.timer + ' px');
      tjek(r.ramme >= BILLEDE_MINDST, hvor + ': billedet er kun ' + r.ramme + ' px');
      tjek(r.streg || !r.ruller, hvor + ': indholdet ruller bag bunden uden en streg');
      if (skaerm.viewport.width > 900) tjek(!r.streg || r.ruller, hvor + ': stregen står der, selvom intet ruller');
      await tjekLayout(side, hvor);
    }
  }
  tjek(side.fejl.length === 0, n + ' (lav højde): ' + side.fejl.join(' | '));
  await ctx.close();
}

// UI-review 27-12-2026: advarslen om potaske lå under bunden, og på 844×340 dækkede trekanten den første ingrediens over karret
const FRIE = [
  { navn: 'ipad-cover-frit', viewport: { width: 1180, height: 690 }, hasTouch: true },
  { navn: 'iphone-safari-frit', viewport: { width: 390, height: 664 }, hasTouch: true },
  { navn: 'iphone-langs-frit', viewport: { width: 844, height: 340 }, hasTouch: true },
  { navn: 'ipad-hoejkant-frit', viewport: { width: 768, height: 1024 }, hasTouch: true },
];
async function fritBillede(browser, H, skaerm) {
  const { RETTER, nySide, tjek } = H;
  const n = skaerm.navn;
  console.log('[' + n + '] advarslen over bunden, og trekanten fri af ingredienserne');
  const { ctx, side } = await nySide(browser, skaerm, { serviceWorkers: 'block', reducedMotion: 'reduce' });
  await gaaTil(H, side, '#/ret/honninghjerter/trin/4');
  const a = await side.evaluate(() => {
    const under = (s) => Math.round(document.querySelector(s).getBoundingClientRect().bottom - document.querySelector('.handlinger').getBoundingClientRect().top);
    return { advar: under('.advar'), laes: under('.laes-op'), rul: scrollY };
  });
  tjek(a.advar <= 0 && a.laes <= 0 && a.rul === 0, n + ' honninghjerter trin 4: under bunden uden at rulle: advarslen ' + a.advar + ' px, «Læs op» ' + a.laes + ' px');
  let sete = 0;
  for (const id of ['honninghjerter', 'boller-i-karry', 'koedsovs', 'frikadeller', 'kylling-i-karry']) {
    for (const [i, s] of RETTER[id].recipeInstructions.entries()) {
      if (!s.tumbi.voksen) continue;
      await gaaTil(H, side, '#/ret/' + id + '/trin/' + (i + 1));
      // Trekanten er smal øverst og bred nederst: overlappet måles linje for linje
      const px = await side.evaluate(() => {
        const t = document.querySelector('.voksen-trekant').getBoundingClientRect();
        return Math.round(Math.max(0, ...[...document.querySelectorAll('.kar-ting img')].flatMap((img) => {
          const b = img.getBoundingClientRect();
          const linjer = [];
          for (let y = Math.max(b.top, t.top); y <= Math.min(b.bottom, t.bottom); y++) {
            const halv = (t.width / 2) * ((y - t.top) / t.height);
            linjer.push(Math.min(b.right, t.left + t.width / 2 + halv) - Math.max(b.left, t.left + t.width / 2 - halv));
          }
          return linjer;
        })));
      });
      if (await side.locator('.kar-ting').count()) sete++;
      tjek(px <= 2, n + ' ' + id + ' trin ' + (i + 1) + ': trekanten dækker ' + px + ' px af en ingrediens');
    }
  }
  tjek(sete >= 3, n + ': kun ' + sete + ' voksen-trin med ingredienser over karret');
  if (skaerm.viewport.height < 521) {
    // Fem ikoner uden timer brød efter tre, selvom rækken var tom til højre
    await gaaTil(H, side, '#/ret/laks-med-sproed-rasp/trin/5');
    const r = await side.evaluate(() => [...document.querySelectorAll('.trin-ikoner > li')].map((e) => Math.round(e.getBoundingClientRect().top)));
    tjek(r.length === 5 && new Set(r).size === 1, n + ' laks trin 5: ikonerne står på ' + new Set(r).size + ' rækker (' + r.length + ' ikoner)');
  }
  if (skaerm.viewport.width > 900) {
    // Retten ruller bag den faste bund: så har bunden en streg, ellers ikke
    for (const id of ['laks-med-sproed-rasp', 'kakao-med-skumfiduser']) {
      await side.goto('about:blank');
      await side.goto(H.BASE + '/index.html#/ret/' + id);
      await side.waitForSelector('#app > .ret .handlinger');
      await side.waitForFunction(() => [...document.images].every((b) => b.complete) && (document.documentElement.scrollHeight > innerHeight + 1) === (getComputedStyle(document.querySelector('.handlinger')).boxShadow !== 'none'), null, { timeout: 3000 })
        .catch(() => tjek(false, n + ' ' + id + ': stregen over bunden passer ikke med, om retten ruller'));
    }
  }
  tjek(side.fejl.length === 0, n + ' (frit billede): ' + side.fejl.join(' | '));
  await ctx.close();
}

async function gaaTil(H, side, hash) {
  await side.goto('about:blank'); // nyt dokument: WebKit afviser over ca. 200 adresseskift pr. 10 s
  await side.goto(H.BASE + '/index.html' + hash);
  await side.waitForSelector('#app > .trin .handlinger');
  await side.waitForFunction(() => [...document.images].every((b) => b.complete), null, { timeout: 5000 });
}

// Hvert trin i eksempelretterne: på iPad og desktop er alt, også noten til den voksne, synligt uden at rulle, og på iPhone
// er «Næste» på skærmen hele tiden. Ingredienserne ligger over karret, og hvert symbol rummer sin tekst
async function alleTrin(browser, H, skaerm) {
  const { RETTER, nySide, tjek, tjekLayout } = H;
  const n = skaerm.navn;
  console.log('[' + n + '] mere forklaring: alle trin i ' + RETTER_MED.join(' og '));
  const { ctx, side } = await nySide(browser, skaerm, { serviceWorkers: 'block', reducedMotion: 'reduce' });
  for (const id of RETTER_MED) {
    for (let nr = 1; nr <= RETTER[id].recipeInstructions.length; nr++) {
      const hvor = n + ' ' + id + ' trin ' + nr;
      await gaaTil(H, side, '#/ret/' + id + '/trin/' + nr);
      const r = await side.evaluate(() => {
        const maal = (e) => { const b = e.getBoundingClientRect(); return { top: b.top, bund: b.bottom, venstre: b.left, hoejre: b.right, h: b.height }; };
        const ramme = maal(document.querySelector('.verbum-ramme'));
        const note = [...document.querySelectorAll('.note')].at(-1); // den nederste: en advarsel står for sig under trinnet
        const udenfor = [];
        for (const s of document.querySelectorAll('.symbol')) {
          const sb = maal(s);
          for (const b of s.children) {
            const o = document.createRange();
            o.selectNodeContents(b);
            const m = b.tagName === 'IMG' ? maal(b) : o.getBoundingClientRect();
            const [v, h] = b.tagName === 'IMG' ? [m.venstre, m.hoejre] : [m.left, m.right];
            if (v < sb.venstre + 2 || h > sb.hoejre - 2) udenfor.push(s.getAttribute('aria-label'));
          }
        }
        return {
          rul: document.documentElement.scrollHeight - innerHeight,
          noteUnder: note ? maal(note).bund - maal(document.querySelector('.handlinger')).top : -1,
          naeste: maal([...document.querySelectorAll('.handlinger .knap')].at(-1)).bund <= innerHeight,
          ting: [...document.querySelectorAll('.kar-ting img')].map((i) => (maal(i).bund - ramme.top) / ramme.h),
          udenfor,
        };
      });
      if (n !== 'iphone') tjek(r.rul <= 0 && r.noteUnder <= 0, hvor + ': siden ruller ' + r.rul + ' px, og noten er ' + Math.round(r.noteUnder) + ' px under bunden');
      tjek(r.naeste, hvor + ': «Næste» kan ikke ses');
      tjek(r.ting.every((x) => x > 0.3 && x < 0.45), hvor + ': ingredienserne ligger ikke lige over karret (' + r.ting.map((x) => x.toFixed(2)) + ')');
      tjek(!r.udenfor.length, hvor + ': teksten går ud over symbolet: ' + r.udenfor.join(', '));
      if ([6, 8].includes(nr)) await tjekLayout(side, hvor);
    }
  }
  tjek(side.fejl.length === 0, n + ' (alle trin): ' + side.fejl.join(' | '));
  await ctx.close();
}

const fokusPaa = (side) => side.evaluate(() => document.activeElement?.getAttribute('aria-label') || document.activeElement?.textContent || '');
const kortAabent = (side) => side.locator('.ting-kort').count();

async function kortet(browser, H, skaerm) {
  const { nySide, tjek, tjekLayout, foto, tryk, vent } = H;
  const n = skaerm.navn;
  console.log('[' + n + '] mere forklaring: det store kort');
  const { ctx, side } = await nySide(browser, skaerm, { serviceWorkers: 'block' });
  await gaaTil(H, side, KORT_TRIN);
  await side.evaluate(() => window.scrollTo(0, 60));
  const rullet = await side.evaluate(() => scrollY);
  await tryk(side, '.symbol >> nth=3');
  await side.waitForSelector('.ting-kort');
  await vent(400); // kortet er vokset ud
  const r = await side.evaluate(() => {
    const b = document.querySelector('.ting-kort').getBoundingClientRect();
    const m = document.querySelector('.ting-kort-maengde');
    const o = document.createRange();
    o.selectNodeContents(m);
    return { inde: b.left >= 0 && b.top >= 0 && b.right <= innerWidth && b.bottom <= innerHeight, midt: Math.abs((b.left + b.right) / 2 - innerWidth / 2),
      luft: b.right - o.getBoundingClientRect().right, px: parseFloat(getComputedStyle(m).fontSize), tekst: m.textContent, inert: [...document.querySelectorAll('#app > .trin > :not(.ting-kort-bag)')].every((e) => e.inert) };
  });
  tjek(r.inde && r.midt < 2, n + ': kortet er ikke helt på skærmen');
  tjek(r.luft >= 20, n + ': mængden er kun ' + Math.round(r.luft) + ' px fra kortets kant');
  tjek(r.px >= MAENGDE_MINDST, n + ': mængden på kortet er kun ' + r.px + ' px');
  tjek(r.tekst === '1 knivspids', n + ': kortet viser «' + r.tekst + '»');
  tjek(r.inert, n + ': siden bag kortet kan stadig bruges');
  tjek(await fokusPaa(side) === 'Luk', n + ': fokus er på «' + await fokusPaa(side) + '» og ikke på krydset');
  await tjekLayout(side, n + ' (kortet)');
  await foto(side, n + '-trinkort');
  // Tab går rundt i kortet
  const set = new Set();
  for (let i = 0; i < 4; i++) { await side.keyboard.press('Tab'); set.add(await fokusPaa(side)); }
  tjek([...set].sort().join() === 'Luk,Læs op', n + ': Tab forlader kortet (' + [...set].join(', ') + ')');
  await side.keyboard.press('ArrowRight');
  tjek(await kortAabent(side) === 1 && side.url().endsWith(KORT_TRIN), n + ': piletasten skiftede trin bag kortet');
  await vent(420);
  await side.keyboard.press('Escape');
  tjek(await kortAabent(side) === 0, n + ': Escape lukker ikke kortet');
  tjek(await fokusPaa(side) === '1 knivspids peber', n + ': fokus går ikke tilbage til symbolet («' + await fokusPaa(side) + '»)');
  tjek(await side.evaluate(() => scrollY) === rullet, n + ': siden rullede, da kortet åbnede og lukkede');
  // Et tryk dér, hvor «Næste» ligger bag sløret, lukker kun kortet
  const naeste = await side.locator('.handlinger .naeste').boundingBox();
  await tryk(side, '.symbol >> nth=0');
  await side.waitForSelector('.ting-kort');
  await vent(420);
  await side.mouse.click(naeste.x + naeste.width - 20, naeste.y + naeste.height - 12);
  tjek(await kortAabent(side) === 0 && side.url().endsWith(KORT_TRIN), n + ': et tryk ved siden af kortet lukker det ikke, eller det ramte «Næste»');
  // Browserens tilbage-knap (eller et swipe) med kortet åbent: trinnet skifter, og kortet er væk
  await tryk(side, '.handlinger .naeste');
  await side.waitForFunction(() => location.hash.endsWith('/trin/7'));
  await tryk(side, '.symbol >> nth=0');
  await side.waitForSelector('.ting-kort');
  await side.evaluate(() => { location.hash = '#/ret/boller-i-karry/trin/6'; });
  await side.waitForFunction(() => document.querySelector('.trin h1')?.textContent.startsWith('Hæld mel'));
  tjek(await kortAabent(side) === 0, n + ': kortet står stadig fremme efter et trinskift');
  tjek(!await side.evaluate(() => [...document.querySelectorAll('#app > .trin > *')].some((e) => e.inert)), n + ': det nye trin er låst (inert)');
  tjek(side.fejl.length === 0, n + ' (kortet): ' + side.fejl.join(' | '));
  await ctx.close();
}

// Med «mindre bevægelse» falder og vokser intet, og uden kører de to animationer
async function mindreBevaegelse(browser, H) {
  const { SKAERME, nySide, tjek, tryk } = H;
  for (const [reducedMotion, forventet] of [['reduce', 'none,none,none'], ['no-preference', 'fald,tag-imod,kort-frem']]) {
    const { ctx, side } = await nySide(browser, SKAERME[0], { serviceWorkers: 'block', reducedMotion });
    await gaaTil(H, side, KORT_TRIN);
    await tryk(side, '.symbol >> nth=0');
    await side.waitForSelector('.ting-kort');
    const navne = await side.evaluate(() => ['.kar-ting img', '.verbum-billede', '.ting-kort'].map((s) => getComputedStyle(document.querySelector(s)).animationName).join());
    tjek(navne === forventet, 'bevægelse «' + reducedMotion + '»: ' + navne + ' (forventet ' + forventet + ')');
    await ctx.close();
  }
}
