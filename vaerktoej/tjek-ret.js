// tjek-ret.js — tjekker én ret efter alle reglerne for opskrifter (test/test-opskrifter.js), også brug, goer, sker og billede
// (vaerktoej/brug-regler.js), og skriver fejlene kort. Til den, der skriver indhold til en ret.
// Kør:  node vaerktoej/tjek-ret.js <id> [<id> …]      fx: node vaerktoej/tjek-ret.js honninghjerter
// Exit 0 = i orden. Exit 1 = mindst én fejl. Exit 2 = forkert brug
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { valider } from '../test/test-opskrifter.js';
import { engelskFeltFejl, TRIN_FELTER } from './brug-regler.js';
import { grafikTrin } from '../js/katalog.js';

const ROD = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ids = process.argv.slice(2);
if (!ids.length || !ids.every((id) => ID_RE.test(id))) {
  console.error('Brug: node vaerktoej/tjek-ret.js <id> [<id> …]   (id er filnavnet i opskrifter/ uden .json)');
  process.exit(2);
}

const laes = (sti) => JSON.parse(fs.readFileSync(path.join(ROD, sti), 'utf8'));
const alle = valider(ROD).fejl;
let antalFejl = 0;
for (const id of ids) {
  const fil = 'opskrifter/' + id + '.json';
  // «opskrifter/x.json: …» og «opskrifter/x.json (mere grønt): …»
  const fejl = alle.filter((x) => x.startsWith(fil + ':') || x.startsWith(fil + ' (')).map((x) => x.slice(fil.length).replace(/^: /, '').trim());
  let ret = null;
  try { ret = laes(fil); } catch (e) { if (!fejl.length) fejl.push('filen kan ikke læses: ' + e.message); }
  const bemaerk = [];
  if (ret) {
    const en = 'opskrifter/en/' + id + '.json';
    if (fs.existsSync(path.join(ROD, en))) {
      try { fejl.push(...engelskFeltFejl(ret, laes(en))); } catch (e) { fejl.push(en + ' kan ikke læses: ' + e.message); }
    }
    const trin = Array.isArray(ret.recipeInstructions) ? ret.recipeInstructions.map((s) => (s && s.tumbi) || {}) : [];
    const billeder = [...new Set(trin.map((st) => st.billede).filter((b) => typeof b === 'string'))];
    for (const b of billeder) if (!fs.existsSync(path.join(ROD, grafikTrin(b)))) bemaerk.push(grafikTrin(b) + ' er ikke tegnet endnu');
    bemaerk.push(trin.length + ' trin: ' + TRIN_FELTER.map((f) => f + ' på ' + trin.filter((st) => f in st).length).join(', '));
  }
  antalFejl += fejl.length;
  console.log((fejl.length ? 'FEJL  ' : 'OK    ') + id + (fejl.length ? ' (' + fejl.length + ')' : ''));
  for (const x of fejl) console.log('  - ' + x);
  for (const x of bemaerk) console.log('  · ' + x);
}
process.exit(antalFejl ? 1 : 0);
