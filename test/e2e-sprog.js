// e2e-sprog.js — sprogskiftet (v20, docs/engelsk-plan-08-12-2026.md) i en rigtig browser på iPad (1180×820) og iPhone
// (390×844): dansk → engelsk → dansk på forsiden, i en ret og i voksendelens «Mere». Tjekker <html lang>, knappernes
// aria-pressed, at sproget huskes efter en genindlæsning, og at en ret uden oversættelse ikke vises halvt dansk på engelsk.
// Køres af test/test-e2e.js (E2E_DELE=sprog) med hjælperne derfra.
import { readFileSync } from 'node:fs';

const RET = 'havregrynskugler'; // oversat (opskrifter/en)
const IKKE_OVERSAT = 'koedsovs';
// Navnet uden bløde bindestreger og med almindelige mellemrum, som i h1'ens .sr-kun (retNavn i js/dom.js)
const navn = (sti) => JSON.parse(readFileSync(new URL('../opskrifter/' + sti, import.meta.url), 'utf8')).name.replace(/\u00ad/g, '').replace(/\u00a0/g, ' ');

export async function sprog(browser, H) {
  for (const skaerm of [H.SKAERME[0], H.SKAERME[1]]) await skift(browser, H, skaerm);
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
  // En ret uden oversættelse vises ikke halvt dansk: den findes ikke på engelsk (valget i planen)
  await gaaTil(side, '#/ret/' + IKKE_OVERSAT);
  await venterPaa(side, () => document.body.innerText.includes('That recipe does not exist'), null, n + ': en ret uden oversættelse');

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
