// e2e-sprog.js — sprogskiftet (v20, docs/engelsk-plan-08-12-2026.md) i en rigtig browser på iPad (1180×820) og iPhone
// (390×844): dansk → engelsk → dansk på forsiden, i en ret og i voksendelens «Mere». Tjekker <html lang>, knappernes
// aria-pressed, at sproget huskes efter en genindlæsning, og at en ret uden oversættelse vises på dansk med «Only in Danish».
// Og at en uge, der er planlagt på dansk, er hel, når én dag er ændret på engelsk (review H1, 26-12-2026).
// Køres af test/test-e2e.js (E2E_DELE=sprog) med hjælperne derfra.
import { readFileSync } from 'node:fs';

const RET = 'havregrynskugler'; // oversat (opskrifter/en)
const IKKE_OVERSAT = 'koedsovs';
// Ugen på dansk: 7 retter til ugeplanen uden en oversættelse, og den oversatte ret, onsdag skifter til på engelsk
const UGE = ['koedsovs', 'chorizo-pasta', 'bolognese-one-pot', 'cremet-koedsovs', 'one-pot-tomatpasta', 'linsebolognese', 'halv-halv-koedsovs'];
const NY_RET = 'ovnpandekage';
// Navnet uden bløde bindestreger og med almindelige mellemrum, som i h1'ens .sr-kun (retNavn i js/dom.js)
const navn = (sti) => JSON.parse(readFileSync(new URL('../opskrifter/' + sti, import.meta.url), 'utf8')).name.replace(/\u00ad/g, '').replace(/\u00a0/g, ' ');

export async function sprog(browser, H) {
  for (const skaerm of [H.SKAERME[0], H.SKAERME[1]]) {
    await skift(browser, H, skaerm);
    await ugenErHel(browser, H, skaerm);
  }
}

async function gaaTil(side, h) {
  const skiftet = await side.evaluate((x) => {
    if (location.hash === x) return false;
    document.querySelector('main')?.setAttribute('data-gammel', '');
    location.hash = x;
    return true;
  }, h);
  if (skiftet) await side.waitForFunction(() => !document.querySelector('main[data-gammel]'), null, { timeout: 6000 });
}

async function mere(H, side, hvor) {
  await gaaTil(side, '#/voksen/mere');
  await side.waitForSelector('.voksen-vagt, main.voksen-mere-side');
  if (await side.locator('.voksen-vagt').count()) await H.hold(side, '.voksen-vagt');
  await H.venterPaa(side, () => document.querySelector('main.voksen-mere-side [data-fokus="sprog-en"]'), null, hvor + ': «Mere» med sprogknapperne');
}

const tekst = (side) => side.evaluate(() => document.body.innerText);
const lang = (side) => side.evaluate(() => document.documentElement.lang);

async function vaelg(H, side, s, hvor) {
  await H.tryk(side, '[data-fokus="sprog-' + s + '"]');
  const forventet = s === 'en' ? 'en-GB' : 'da';
  await H.venterPaa(side, (l) => document.documentElement.lang === l, forventet, hvor + ': <html lang> bliver ' + forventet);
  await H.venterPaa(side, (x) => document.querySelector('[data-fokus="sprog-' + x + '"]')?.getAttribute('aria-pressed') === 'true', s, hvor + ': knappen er trykket ned');
}

async function skift(browser, H, skaerm) {
  const { BASE, nySide, tjek, foto, venterPaa } = H;
  const n = skaerm.navn;
  console.log('[' + n + '] sprog: dansk → engelsk → dansk');
  const { ctx, side } = await nySide(browser, skaerm, { serviceWorkers: 'block' });
  const daNavn = navn(RET + '.json');
  const enNavn = navn('en/' + RET + '.json');

  await side.goto(BASE + '/index.html');
  await venterPaa(side, () => document.querySelector('.forside h1, main h1'), null, n + ': forsiden');
  tjek(await lang(side) === 'da', n + ': dansk er standard (lang=' + await lang(side) + ')');
  tjek((await tekst(side)).includes('Tumbi Køkken'), n + ': forsiden på dansk');

  // Dansk → engelsk i «Mere»
  await mere(H, side, n + ' (da)');
  tjek((await tekst(side)).includes('Denne skærm'), n + ': «Mere» på dansk');
  await vaelg(H, side, 'en', n);
  await venterPaa(side, () => document.body.innerText.includes('This screen'), null, n + ': «Mere» på engelsk');
  const mereEn = await tekst(side);
  tjek(!mereEn.includes('Denne skærm') && !mereEn.includes('Mere grønt i maden'), n + ': ingen dansk overskrift tilbage i «Mere»');
  await foto(side, 'sprog-mere-en-' + n);

  // Forsiden og retten på engelsk, også efter en genindlæsning
  await side.reload();
  await gaaTil(side, '#/');
  await venterPaa(side, () => document.documentElement.lang === 'en-GB' && document.body.innerText.includes('Tumbi Kitchen'), null, n + ': forsiden på engelsk efter genindlæsning');
  tjek(!(await tekst(side)).includes('Hvad skal vi lave'), n + ': forsidens undertekst er ikke dansk');
  await foto(side, 'sprog-forside-en-' + n);
  await gaaTil(side, '#/ret/' + RET);
  await venterPaa(side, (x) => document.querySelector('.ret h1 .sr-kun')?.textContent === x, enNavn, n + ': retten hedder «' + enNavn + '»');
  tjek((await tekst(side)).includes('You will need'), n + ': rettens skærm på engelsk');
  await foto(side, 'sprog-ret-en-' + n);
  // En ret uden oversættelse vises på dansk, og det står der
  await gaaTil(side, '#/ret/' + IKKE_OVERSAT);
  await venterPaa(side, (x) => document.querySelector('.ret h1 .sr-kun')?.textContent === x, navn(IKKE_OVERSAT + '.json'), n + ': en ret uden oversættelse har sit danske navn');
  tjek((await tekst(side)).includes('Only in Danish'), n + ': «Only in Danish» ved en ret uden oversættelse');
  await foto(side, 'sprog-kun-dansk-' + n);

  // Engelsk → dansk
  await mere(H, side, n + ' (en)');
  await vaelg(H, side, 'da', n);
  await venterPaa(side, () => document.body.innerText.includes('Denne skærm'), null, n + ': «Mere» på dansk igen');
  await gaaTil(side, '#/ret/' + RET);
  await venterPaa(side, (x) => document.querySelector('.ret h1 .sr-kun')?.textContent === x, daNavn, n + ': retten hedder «' + daNavn + '» igen');
  await gaaTil(side, '#/');
  await venterPaa(side, () => document.body.innerText.includes('Tumbi Køkken'), null, n + ': forsiden på dansk igen');
  tjek(await lang(side) === 'da', n + ': lang=da igen');
  await foto(side, 'sprog-forside-da-' + n);
  await ctx.close();
}

const gemt = (side, noegle) => side.evaluate((k) => JSON.parse(localStorage.getItem(k)), noegle);

// Plan og udvalg på dansk → engelsk: onsdag skifter ret, og én ret lægges i udvalget → dansk: resten er, som det var
async function ugenErHel(browser, H, skaerm) {
  const { BASE, nySide, tjek, foto, venterPaa, tryk } = H;
  const n = skaerm.navn;
  console.log('[' + n + '] sprog: ugen er hel efter en ændring på engelsk');
  const { ctx, side } = await nySide(browser, skaerm, { serviceWorkers: 'block' });
  await side.goto(BASE + '/index.html');
  await venterPaa(side, () => document.querySelector('.forside h1, main h1'), null, n + ': forsiden');
  await mere(H, side, n + ' (da)');
  for (const [i, id] of UGE.entries()) {
    await gaaTil(side, '#/voksen/dag/' + (i + 1));
    await tryk(side, '[data-fokus="vaelg-' + id + '"]');
    await venterPaa(side, ([nr, ret]) => JSON.parse(localStorage.getItem('kog-uge-v1'))?.dage[nr]?.ret === ret, [i, id], n + ': ' + id + ' på dag ' + (i + 1));
  }
  await gaaTil(side, '#/voksen/udvalg');
  for (const [i, id] of UGE.slice(0, 3).entries()) {
    await tryk(side, '[data-fokus="ret-' + id + '"]');
    await venterPaa(side, (antal) => JSON.parse(localStorage.getItem('kog-familie-v1'))?.udvalg?.ids.length === antal, i + 1, n + ': ' + id + ' i udvalget');
  }
  const foer = await gemt(side, 'kog-uge-v1');

  await mere(H, side, n + ' (da)');
  await vaelg(H, side, 'en', n);
  await gaaTil(side, '#/voksen');
  await venterPaa(side, () => document.querySelectorAll('.voksen-dag').length === 7, null, n + ': 7 dage på engelsk');
  tjek(await side.locator('.voksen-dag-tom').count() === 0, n + ': ingen dag er tom på engelsk');
  tjek(((await tekst(side)).match(/Only in Danish/g) || []).length === 7, n + ': «Only in Danish» på alle 7 dage');
  await foto(side, 'sprog-uge-en-' + n);
  await gaaTil(side, '#/voksen/dag/3');
  await tryk(side, '[data-fokus="vaelg-' + NY_RET + '"]');
  await venterPaa(side, (ret) => JSON.parse(localStorage.getItem('kog-uge-v1')).dage[2]?.ret === ret, NY_RET, n + ': onsdag skifter ret på engelsk');
  await gaaTil(side, '#/voksen/udvalg');
  await tryk(side, '[data-fokus="ret-' + NY_RET + '"]');
  await venterPaa(side, (ret) => JSON.parse(localStorage.getItem('kog-familie-v1')).udvalg.ids.includes(ret), NY_RET, n + ': én ret mere i udvalget');
  await foto(side, 'sprog-udvalg-en-' + n);
  await gaaTil(side, '#/');
  await venterPaa(side, () => document.querySelector('.forside h1'), null, n + ': børnenes forside på engelsk');
  await foto(side, 'sprog-forside-uge-en-' + n);

  await mere(H, side, n + ' (en)');
  await vaelg(H, side, 'da', n);
  await side.reload();
  await gaaTil(side, '#/voksen');
  const efter = await gemt(side, 'kog-uge-v1');
  const ventet = foer.dage.map((d, i) => (i === 2 ? { ...d, ret: NY_RET } : d));
  tjek(JSON.stringify(efter.dage) === JSON.stringify(ventet), n + ': de andre 6 dage er uændrede (' + efter.dage.map((d) => d && d.ret).join(', ') + ')');
  const ids = (await gemt(side, 'kog-familie-v1')).udvalg.ids;
  tjek(JSON.stringify(ids) === JSON.stringify([...UGE.slice(0, 3), NY_RET]), n + ': udvalget har de 3 fra dansk og den ene fra engelsk (' + ids.join(', ') + ')');
  await ctx.close();
}
