// vis.js — «Vis på iPad'en» (v15): den voksne sender en dag i ugeplanen som et link fra telefonen (AirDrop, Beskeder) til
// børnenes iPad, hvor retten åbner klar til at lave trin for trin, i dagens portioner og udgave. Intet gemmes på iPad'en.
//   #/vis/<id>/<n>         retten til n portioner
//   #/vis/<id>/groen/<n>   retten med mere grønt (js/groent.js) til n portioner
//   #/vis/<id>, #/vis/<id>/groen   uden n (fx en ret uden talportioner)
// Et gyldigt link skifter adressen til #/ret/<id>/groen/n<n> eller #/ret/<id>/grund/n<n> (#/ret/<id>/n<n> på en ret uden
// mere grønt, og uden /n<n> på en ret uden talportioner), så udgaven og portionerne står i adressen og overlever en
// genindlæsning og printets «Tilbage til opskriften» (udgaveDel, nDel og retDele herunder). Adressen er den eneste kilde:
// intet om linket ligger i hukommelsen eller i lageret
// Linket kommer udefra. laesVisLink afviser alt, der ikke passer præcis: id'et skal være et af id'erne fra index.json (et
// Set, så «constructor» og «__proto__» ikke slipper igennem), «groen» kun på en ret med mere grønt, og n kun et helt tal
// fra 1 til MAKS_PORTIONER (js/lager.js) uden fortegn og nuller foran. Adressen afkodes ikke, så «%» afvises som alt andet.
// Intet fra adressen kommer i DOM'en: app.js viser en fast tekst ved en afvisning.
// n på en ret uden talportioner (bage- og søde retter, faktorFor i js/skaler.js) ignoreres, når n ellers er gyldigt:
// retten kan alligevel ikke regnes om, og en opskrift, der har fået eller mistet sine portioner mellem telefonens og
// iPad'ens udgave, åbner stadig. Ren: ingen DOM og intet lager (test/test-vis.js).
import { MAKS_PORTIONER } from './lager.js';
import { faktorFor } from './skaler.js';
import { valgt } from './groent.js';
import { ID_RE } from './data.js';

const N_RE = /^[1-9][0-9]*$/;
const UGYLDIG = Object.freeze({ ok: false, fejl: 'ugyldig' });

const erPortioner = (n) => Number.isInteger(n) && n >= 1 && n <= MAKS_PORTIONER;

// Et antal portioner skrevet som tekst: et helt tal fra 1 til MAKS_PORTIONER uden fortegn og nuller foran, ellers null
const laesN = (tekst) => (typeof tekst === 'string' && N_RE.test(tekst) && Number(tekst) <= MAKS_PORTIONER ? Number(tekst) : null);

// Kan retten (den udgave, m er) regnes om til et antal portioner? Bage- og søde retter har et udbytte som «16 boller»
export const harTalportioner = (m) => faktorFor(m, 1) !== null;

// Adressen som rute, eller null, når den ikke er #/vis eller #/vis/…. rest er resten efter «vis/», som den står
export function visRute(hash) {
  const raa = String(hash ?? '').replace(/^#\/?/, '');
  if (raa === 'vis' || raa.startsWith('vis/')) return { side: 'vis', rest: raa.slice(4) };
  return null;
}

// Læser linket. rest: adressen efter «#/vis/»; ids: id'erne fra index.json; retter: Map id → model (js/model.js) eller
// Error (hentningen fejlede). Svar:
//   { ok: true, id, groen, n }       n er null uden n i linket eller på en ret uden talportioner
//   { ok: false, fejl: 'ugyldig' }    alt, der ikke passer præcis
//   { ok: false, fejl: 'henter' }     retten er ikke hentet endnu
//   { ok: false, fejl: 'hentning', id }   retten kunne ikke hentes (id er det kendte id fra index.json)
export function laesVisLink(rest, ids, retter) {
  if (typeof rest !== 'string' || !Array.isArray(ids) || !retter || typeof retter.get !== 'function') return UGYLDIG;
  const [id, ...efter] = rest.split('/');
  if (!new Set(ids).has(id)) return UGYLDIG;
  const groen = efter[0] === 'groen';
  if (groen) efter.shift();
  if (efter.length > 1) return UGYLDIG;
  const nTekst = efter.length ? efter[0] : null;
  if (nTekst !== null && laesN(nTekst) === null) return UGYLDIG;
  const m = retter.get(id);
  if (m === undefined) return { ok: false, fejl: 'henter' };
  if (m instanceof Error) return { ok: false, fejl: 'hentning', id };
  if (!m || typeof m !== 'object') return UGYLDIG;
  if (groen && !m.groen) return UGYLDIG;
  const n = nTekst !== null && harTalportioner(valgt(m, groen)) ? Number(nTekst) : null;
  return { ok: true, id, groen, n };
}

// Portionerne til en ret: adressens n (/n<tal>, sat af et link, når adressen er retten), så dagens n i ugeplanen, så
// husstanden. husstand() regnes kun, når der hverken er et n i adressen eller en dag (portionerFraHusstand i
// js/skaler.js; null uden husstand). n gælder begge udgaver: det er antallet, der spiser, og en timer i den anden udgave
// (som står før adressens udgave, udgave() i app.js) skal ikke skifte portionerne midt i retten
export function portionerTil({ n = null, dag = null, husstand = () => null } = {}) {
  if (erPortioner(n)) return n;
  if (dag) return dag.n;
  return husstand();
}

// Adressen til linket fra telefonen: retten m i den udgave, arket viser (m.erGroen), og dagens n, når retten har
// talportioner. laesVisLink læser den igen til samme id, groen og n
export function visAdresse(m, n) {
  const medN = harTalportioner(m) && erPortioner(n) ? '/' + n : '';
  return '#/vis/' + m.id + (m.erGroen === true ? '/groen' : '') + medN;
}

// ---------- Udgaven og portionerne i adressen: #/ret/<id>[/groen|/grund][/n<tal>][/trin/<nr>|/faerdig] ----------
// Et link låser rettens udgave og portioner i adressen, så en genindlæsning (også printets «Tilbage til opskriften», der
// er en ny indlæsning) viser samme ret: #/ret/<id>/groen er retten med mere grønt, og #/ret/<id>/grund er grundretten,
// også når «Mere grønt i maden» er slået til på iPad'en. «/grund» står kun på en ret med mere grønt (ellers er der ingen
// anden udgave at låse imod), og kun når et link har låst den. «/n6» er linkets 6 portioner (kun på en ret med
// talportioner). Uden link står der intet, og kontakten, en timer, dagen og husstanden vælger som før.
// udg er «groen», «grund» eller null

// Delen efter id'et i #/ret/<id>…
export const udgaveDel = (udg) => (udg === 'groen' ? '/groen' : udg === 'grund' ? '/grund' : '');

// Delen med portionerne efter udgaven («/n6»), som retDele læser igen. Kun et helt tal fra 1 til MAKS_PORTIONER
export const nDel = (n) => (erPortioner(n) ? '/n' + n : '');

// Delene efter id'et i #/ret/<id>/… (adressen delt ved «/», uden tomme dele): først en udgave, så portionerne, så siden.
// Svar: { udg, n, side, nr } (side og nr, som de står: «trin» og nummeret, «faerdig» eller undefined), eller null, når
// en del på portionernes plads begynder med «n» uden at være et gyldigt antal («n0», «n13», «n06», «nx», «n»). Andre
// dele læses som før v15 (en ukendt side er retten). Ren: app.js viser en fast tekst ved null
export function retDele(dele) {
  if (!Array.isArray(dele)) return null;
  const d = [...dele];
  const udg = d[0] === 'groen' || d[0] === 'grund' ? d.shift() : null;
  let n = null;
  if (typeof d[0] === 'string' && d[0].startsWith('n')) {
    n = laesN(d.shift().slice(1));
    if (n === null) return null;
    // Efter portionerne kommer kun siden: en udgave eller et antal mere («n6/groen», «n6/n6») afvises (code review runde 2, LAV)
    if (typeof d[0] === 'string' && (d[0] === 'groen' || d[0] === 'grund' || d[0].startsWith('n'))) return null;
  }
  return { udg, n, side: d[0], nr: d[1] };
}

// Den udgave, et gyldigt link låser: «groen», eller «grund» på en ret med mere grønt (m: grundrettens model), ellers null
export const linkUdgave = (groen, m) => (groen === true ? 'groen' : m && m.groen ? 'grund' : null);

// Printets adresse (print.html?ret=<id>…): præcis ét groen=1 er retten med mere grønt (som før v15); ellers låser præcis
// ét grund=1 grundretten. Alt andet («grund=true», «grund=», to gange) er null. params: URLSearchParams
export function printUdgave(params) {
  const een = (k) => {
    const v = params.getAll(k);
    return v.length === 1 && v[0] === '1';
  };
  return een('groen') ? 'groen' : een('grund') ? 'grund' : null;
}

// Delen til printets adresse, som printUdgave læser igen
export const printDel = (udg) => (udg === 'groen' ? '&groen=1' : udg === 'grund' ? '&grund=1' : '');

// Printets n: præcis ét n, et helt tal fra 1 til MAKS_PORTIONER uden fortegn og nuller foran, ellers null (opskriften, som
// den står). params: URLSearchParams
export function printN(params) {
  const alle = params.getAll('n');
  return alle.length === 1 ? laesN(alle[0]) : null;
}

// Printets «Tilbage til opskriften» (print.html?ret=<id>…): retten i samme udgave og med samme portioner som printet, så
// en ret, et link har låst, stadig er låst bagefter (printet er en ny indlæsning, og app.js husker intet). Ugyldige
// værdier ignoreres som i printet selv (printUdgave og printN). Et id, der ikke er et id, giver forsiden
export function tilbageAdresse(id, params) {
  if (typeof id !== 'string' || !ID_RE.test(id)) return 'index.html#/';
  return 'index.html#/ret/' + id + udgaveDel(printUdgave(params)) + nDel(printN(params));
}
