// sprog-noegler.js — alle danske tekster, der går gennem tx() i js/sprog.js og derfor skal have en linje i js/en.js.
// Bruges af test/test-sprog.js. Tre slags nøgler:
//   1. Bogstavelige: tx('…') og dansk('…') i app.js og js/*.js (dansk('…') er en tekst i en konstant, der vises med tx)
//   2. Ordenes ental og flertal: flertal(n, 'ret', 'retter') i js/voksen-del.js, som selv sender ordet gennem tx()
//   3. Ordbøgerne, hvis værdier vises med tx(ORDBOG[nøgle]): grupper, dyr, dage, verber, ingredienser, afdelinger,
//      varer (navn og pakke), mærker, trinnenes billeder (alt) og de faste sætninger til barnet, «Aftensmad» og plankodens tekst om gamle links (regnet ud af en konstant)
import { readFileSync, readdirSync } from 'node:fs';
import { GRUPPER, DYR, VERBER, INGREDIENSER, KOED_BILLEDER, VARE_BILLEDER, AFDELINGER, VARER, AFTENSMAD_NAVN, TRINBILLEDER, SKER_STANDARD } from '../js/katalog.js';
import { DAGE } from '../js/tid.js';
import { MAERKER } from '../js/maerker.js';
import { GAMMEL_TEKST } from '../js/plankode.js';

const ROD = new URL('../', import.meta.url);
export const FILER = ['app.js', ...readdirSync(new URL('js/', ROD)).filter((f) => f.endsWith('.js') && f !== 'en.js').map((f) => 'js/' + f)];

// En JS-streng i enkelte anførselstegn, som kilden skriver den ( , \' og \n), læst som den streng, koden får
const LIT = String.raw`'((?:[^'\\\n]|\\.)*)'`;
const BOGSTAVELIG = new RegExp(String.raw`(?<![\w$.])(?:tx|dansk)\(\s*` + LIT, 'g');
const FLERTAL = new RegExp(String.raw`(?<![\w$.])flertal\([^,()]+(?:\([^()]*\))?[^,()]*,\s*` + LIT + String.raw`,\s*` + LIT + String.raw`\)`, 'g');
export const fraKilde = (raa) => Function('"use strict"; return \'' + raa + '\';')();

// Kommentarlinjer springes over, så et eksempel i en kommentar ikke bliver en nøgle
const kode = (tekst) => tekst.split(/\r?\n/).filter((l) => !/^\s*(\/\/|\*)/.test(l)).join('\n');

// Svar: Map fra dansk tekst til de steder, den kommer fra («app.js», «js/ugeplan.js», «GRUPPER» …)
export function noegler() {
  const ud = new Map();
  const tilfoej = (tekst, hvor) => {
    if (typeof tekst !== 'string' || !tekst) throw new Error('Tom eller ugyldig nøgle fra ' + hvor);
    if (!ud.has(tekst)) ud.set(tekst, new Set());
    ud.get(tekst).add(hvor);
  };
  for (const fil of FILER) {
    const tekst = kode(readFileSync(new URL(fil, ROD), 'utf8'));
    for (const m of tekst.matchAll(BOGSTAVELIG)) tilfoej(fraKilde(m[1]), fil);
    for (const m of tekst.matchAll(FLERTAL)) { tilfoej(fraKilde(m[1]), fil); tilfoej(fraKilde(m[2]), fil); }
  }
  for (const [navn, ordbog] of Object.entries({ GRUPPER, DYR, VERBER, INGREDIENSER, AFDELINGER, SKER_STANDARD })) {
    for (const v of Object.values(ordbog)) tilfoej(v, navn);
  }
  for (const b of Object.values(TRINBILLEDER)) tilfoej(b.alt, 'TRINBILLEDER');
  for (const b of Object.values(KOED_BILLEDER)) tilfoej(b.navn, 'KOED_BILLEDER');
  for (const b of Object.values(VARE_BILLEDER)) tilfoej(b.navn, 'VARE_BILLEDER');
  for (const d of DAGE) tilfoej(d, 'DAGE');
  for (const v of Object.values(VARER)) {
    tilfoej(v.navn, 'VARER');
    if (v.pakke) { tilfoej(v.pakke[1], 'VARER.pakke'); tilfoej(v.pakke[2], 'VARER.pakke'); }
  }
  for (const v of Object.values(MAERKER)) tilfoej(v.navn, 'MAERKER');
  tilfoej(AFTENSMAD_NAVN, 'AFTENSMAD_NAVN');
  tilfoej(GAMMEL_TEKST, 'GAMMEL_TEKST');
  return ud;
}
