// falsk-app.js — den rigtige app.js i et lille falsk DOM med de rigtige opskrifter fra disken (også opskrifter/en), til
// test/test-sprog.js: skift til engelsk, tryk på en knap, og se, hvad der står i lageret. Ingen test her.
// Elementerne husker børn, attributter og lyttere. querySelector kender tag, .klasse, [attr], [attr="v"] og mellemrum,
// som i test/test-forside.js
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const ROD = new URL('../', import.meta.url);
export const laesJson = (sti) => JSON.parse(readFileSync(new URL(sti, ROD), 'utf8'));

let rod;
let meddelelse;
let fokus = null;
let vinduesLyttere = {};
let ur = 10000;
let hentninger = 0;
let hentFra = null;
export const sagt = [];   // det, stemmen sagde: { tekst, lang } fra speechSynthesis eller { fil } fra lydelementet
export const lageret = new Map();

const lille = (s) => s.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
export function lavEl(tag) {
  return {
    tag: String(tag).toLowerCase(), born: [], attr: {}, dataset: {}, lyt: {}, hidden: false, value: '', className: '', mor: null, _tekst: '',
    style: { setProperty() {}, removeProperty() {} },
    get tagName() { return this.tag.toUpperCase(); },
    get classList() {
      const self = this;
      const liste = () => self.className.split(/\s+/).filter(Boolean);
      return {
        add: (...k) => { self.className = [...new Set([...liste(), ...k])].join(' '); },
        remove: (...k) => { self.className = liste().filter((x) => !k.includes(x)).join(' '); },
        toggle: (k, til) => { const med = til ?? !liste().includes(k); self.classList[med ? 'add' : 'remove'](k); return med; },
        contains: (k) => liste().includes(k),
      };
    },
    get textContent() { return this._tekst + this.born.map((b) => b.textContent ?? '').join(''); },
    set textContent(v) { this._tekst = String(v ?? ''); this.born = []; },
    setAttribute(k, v) {
      if (k === 'class') this.className = String(v);
      else if (k.startsWith('data-')) this.dataset[lille(k.slice(5))] = String(v);
      else { this.attr[k] = String(v); if (k === 'hidden') this.hidden = true; }
    },
    getAttribute(k) {
      if (k === 'class') return this.className;
      if (k.startsWith('data-')) return this.dataset[lille(k.slice(5))] ?? null;
      return Object.hasOwn(this.attr, k) ? this.attr[k] : null;
    },
    removeAttribute(k) { delete this.attr[k]; },
    append(...b) { for (const x of b) { if (typeof x === 'object') x.mor = this; this.born.push(typeof x === 'string' ? { textContent: x } : x); } },
    prepend(...b) { for (const x of b) x.mor = this; this.born.unshift(...b); },
    replaceChildren(...b) { this.born = []; this.append(...b); },
    addEventListener(type, fn) { (this.lyt[type] ??= []).push(fn); },
    removeEventListener(type, fn) { this.lyt[type] = (this.lyt[type] || []).filter((x) => x !== fn); },
    focus() { fokus = this; },
    blur() { if (fokus === this) fokus = null; },
    scrollIntoView() {},
    select() {},
    getBoundingClientRect: () => ({ top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 }),
    querySelectorAll(sel) { return alleUnder(this).filter((x) => passer(x, sel, this)); },
    querySelector(sel) { return this.querySelectorAll(sel)[0] ?? null; },
    contains(x) { for (; x; x = x.mor) if (x === this) return true; return false; },
    get isConnected() { return rod.contains(this); },
  };
}
const alleUnder = (e) => (e.born || []).flatMap((b) => (b.tag ? [b, ...alleUnder(b)] : []));
function delPasser(e, del) {
  const dele = del.match(/^[a-z0-9]+|\.[\w-]+|\[[^\]]+\]/gi);
  if (!dele || dele.join('') !== del) throw new Error('testens querySelector kender ikke «' + del + '»');
  return dele.every((d) => {
    if (d[0] === '.') return e.classList.contains(d.slice(1));
    if (d[0] === '[') {
      const [, k, , v] = /^\[([\w-]+)(="([^"]*)")?\]$/.exec(d);
      const vaerdi = e.getAttribute(k);
      return v === undefined ? vaerdi !== null : vaerdi === v;
    }
    return e.tag === d.toLowerCase();
  });
}
function passer(e, sel, inden) {
  return sel.split(',').some((alt) => {
    const led = alt.trim().split(/\s+/);
    if (!delPasser(e, led.at(-1))) return false;
    let x = e.mor;
    for (let i = led.length - 2; i >= 0; i--) {
      while (x && x !== inden && !delPasser(x, led[i])) x = x.mor;
      if (!x || x === inden) return false;
      x = x.mor;
    }
    return true;
  });
}

globalThis.document = {
  title: '',
  visibilityState: 'visible',
  documentElement: { lang: 'da' },
  addEventListener() {},
  removeEventListener() {},
  createElement: lavEl,
  createElementNS: (ns, tag) => lavEl(tag),
  createTextNode: (tekst) => ({ textContent: String(tekst) }),
  getElementById: (id) => (id === 'app' ? rod : id === 'meddelelse' ? meddelelse : rod.querySelector('[id="' + id + '"]')),
  querySelector: (sel) => rod.querySelector(sel.replace(/^main /, '')),
  querySelectorAll: (sel) => rod.querySelectorAll(sel),
  get activeElement() { return fokus; },
};
globalThis.location = { hash: '#/', search: '', protocol: 'http:', href: 'http://127.0.0.1/index.html' };
globalThis.history = { replaceState: (s, t, url) => { location.hash = url; } };
globalThis.window = {
  scrollY: 0,
  addEventListener: (type, fn) => { (vinduesLyttere[type] ??= []).push(fn); },
  removeEventListener() {},
  scrollTo() {},
  speechSynthesis: { speak: (u) => { sagt.push({ tekst: u.text, lang: u.lang }); }, cancel() {}, getVoices: () => [] },
  SpeechSynthesisUtterance: class { constructor(text) { this.text = text; } },
};
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true });
Object.defineProperty(globalThis, 'performance', { value: { now: () => ur }, configurable: true });
globalThis.Audio = class {
  addEventListener() {}
  load() {}
  pause() {}
  play() { sagt.push({ fil: String(this.src).replace(/^lyd\//, '') }); return Promise.resolve(); }
};
globalThis.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
globalThis.requestAnimationFrame = () => 0;
globalThis.cancelAnimationFrame = () => {};
// En timer i appen (låsen, forsidens midnat, lydens grænse) må ikke holde testen i gang, til den løber ud
for (const navn of ['setTimeout', 'setInterval']) {
  const aegte = globalThis[navn];
  globalThis[navn] = (...a) => { const t = aegte(...a); t.unref?.(); return t; };
}
globalThis.localStorage = {
  getItem: (k) => (lageret.has(k) ? lageret.get(k) : null),
  setItem: (k, v) => { lageret.set(k, String(v)); },
  removeItem: (k) => { lageret.delete(k); },
};
// Filerne fra disken. hent(sti) i start() kan svare for en fil: et objekt (indholdet), en Error (ingen forbindelse) eller
// undefined (filen fra disken)
export const hentet = [];
globalThis.fetch = async (sti) => {
  hentninger++;
  hentet.push(sti);
  try {
    const svar = hentFra ? hentFra(sti) : undefined;
    if (svar instanceof Error) throw svar;
    if (svar !== undefined) return { ok: true, status: 200, json: async () => svar };
    if (!existsSync(new URL(sti, ROD))) return { ok: false, status: 404, json: async () => null };
    return { ok: true, status: 200, json: async () => laesJson(sti) };
  } finally {
    hentninger--;
  }
};

// Venter, til alt er hentet (også det, appen henter af sig selv, når en ret åbnes)
export const ventPaaHentning = async () => {
  for (let i = 0; i < 3; i++) {
    do { await new Promise(setImmediate); } while (hentninger > 0);
  }
};

// Starter en ny app.js med lageret (nøgle → data) på adressen hash og venter, til alt er hentet
let startNr = 0;
export async function start(hash, gemt = {}, { hent = null } = {}) {
  rod = lavEl('div');
  meddelelse = lavEl('div');
  fokus = null;
  vinduesLyttere = {};
  sagt.length = 0;
  hentet.length = 0;
  hentFra = hent;
  lageret.clear();
  for (const [k, v] of Object.entries(gemt)) lageret.set(k, JSON.stringify(v));
  location.hash = hash;
  await import('../app.js?sprog=' + ++startNr);
  await ventPaaHentning();
  ur += 1000;
}

export const gemt = (noegle) => JSON.parse(lageret.get(noegle) ?? 'null');
export const skaerm = () => rod;
export const find = (sel) => rod.querySelector(sel);
export const alle = (sel) => rod.querySelectorAll(sel);

// Et tryk, efter spærren mod dobbelttryk er løbet ud. hvad: en selector eller et element
export function tryk(hvad) {
  const e = typeof hvad === 'string' ? find(hvad) : hvad;
  assert.ok(e, 'knappen findes ikke: ' + (typeof hvad === 'string' ? hvad : '(element)'));
  assert.notEqual(e.disabled, true, 'knappen er slået fra: ' + (typeof hvad === 'string' ? hvad : '(element)'));
  ur += 1000;
  for (const fn of e.lyt.click || []) fn({ type: 'click', target: e, currentTarget: e, preventDefault() {}, stopPropagation() {} });
  ur += 1000;
}
export const fokusKnap = (navn) => '[data-fokus="' + navn + '"]';

export function gaaTil(hash) {
  location.hash = hash;
  for (const fn of vinduesLyttere.hashchange || []) fn();
  ur += 1000;
}

// Skift sproget med den rigtige knap under «Mere» (skærmen skal være de voksnes: ingen lås)
export async function skiftSprog(s) {
  gaaTil('#/voksen/mere');
  tryk(fokusKnap('sprog-' + s));
  await ventPaaHentning();
  ur += 1000;
}

// Al synlig tekst og alle navne til skærmlæseren på skærmen, ét element pr. tekst
export const tekster = (e = rod) => alleUnder(e).flatMap((x) => [x._tekst, ...x.born.filter((b) => !b.tag).map((b) => b.textContent), x.getAttribute('aria-label'), x.getAttribute('alt')])
  .filter((t) => typeof t === 'string' && t.trim() !== '');
