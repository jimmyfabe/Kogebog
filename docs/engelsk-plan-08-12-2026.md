# Engelsk udgave (v20) — plan 08-12-2026

Jimmy sagde ja 08-12, også til migreringen. Dansk er standard: en enhed, der aldrig har valgt sprog, mærker intet.

## Hvor sproget gemmes
- `kog-enhed-v1` (denne skærm, som «De voksnes skærm»): `{ v: 2, voksen, hosBoern, sprog }`, `sprog` er `'da'` eller `'en'`.
  Sproget hører til enheden (pigernes iPad kan være dansk, en gæst-iPad engelsk) og følger aldrig et link.
- **Migrering:** `ENHED_V` 1 → 2 og `MIGRER_ENHED[1] = (j) => ({ ...j, v: 2, sprog: 'da' })`. v18-data læses som dansk og
  skrives først som v2, når noget gemmes. Et højere `v` (3+) læses som tomt (dansk) og skrives aldrig over (`laast`).
  Bivirkning: en gammel v18 fra cachen læser et v2 som «låst» og glemmer «De voksnes skærm», til den nye udgave kører.

## Sådan virker det
- `js/sprog.js` (ren, intet lager): sproget i hukommelsen (`sprog()`, `saetSprog()`), `t(dansk, { navn })` slår den danske
  tekst op i `js/en.js` og sætter `{navn}` ind. Dansk er nøglen, så dansk tekst er byte for byte som før (Røst-lyden passer).
  En tekst uden oversættelse vises på dansk; `test/test-sprog.js` fejler på hver `t('…')` uden engelsk.
- Skiftet sker på stedet (ingen genindlæsning, så voksendelens lås bliver åben): gem, `saetSprog`, `lang` på `<html>`,
  tøm retterne og hent dem igen. Tekster oversættes, når skærmen tegnes, aldrig når et modul indlæses.
- **Retterne:** `opskrifter/en/<id>.json` har kun tekstfelterne (navn, beskrivelse, udbytte, redskaber, ingredienser med
  mængde, trin og noter, kilde) på samme pladser som den danske ret; tal, verber, ikoner og timere kommer fra den danske.
  `opskrifter/en/index.json` lister de oversatte. Skalering på engelsk: `g`, `ml`, `tsp`, `tbsp` og stk. (decimalpunktum).
- **De ca. 245 andre retter:** i engelsk tilstand vises kun de oversatte (`hentIndex` filtrerer). Ugeplan, favoritter og
  udvalg mister intet: lagerets lister filtrerer kun det, der vises, og gemte id'er bevares. Alternativet (dansk som
  reserve) er én linje i `hentIndex` (fjern filteret); en ret uden oversættelse har så `sprog: 'da'` og læses med dansk stemme.
- **Stemmen:** en engelsk replik er `{ tekst, fil: null, sprog: 'en' }`. `tale.js` spiller aldrig en fil til en replik med
  `sprog` ≠ `'da'` og bruger `speechSynthesis` med `en-GB` (en engelsk stemme, hvis der er en). Danske replikker er uændrede.
- **Knappen:** under «Mere» → «Denne skærm»: «Sprog · Language» med to voksenknapper (48 px) «Dansk» og «English». Ikke på
  forsiden, så børn ikke skifter ved et uheld.
- `lang` på `<html>` er `da` eller `en-GB` (app og print), så VoiceOver og stavning passer.

## Filer
Nye: `js/sprog.js`, `js/en.js`, `opskrifter/en/index.json` og 10 `opskrifter/en/<id>.json`, `test/test-sprog.js`,
`test/e2e-sprog.js`. Ændret: `js/lager.js`, `js/tale.js`, `js/replikker.js`, `js/model.js`, `js/data.js`, `js/skaler.js`,
`js/tekst.js`, `app.js`, `js/voksen-del.js`, `js/ugeplan.js`, `js/print*.js`, `js/groent.js`, `js/maerker.js`, `js/tid.js`,
`test/test-lyd.js`, `test/test-e2e.js`, `sw.js` (FILER samlet i én blok), `js/version.js` (v20), `sw-indhold.json`, `CLAUDE.md`.

## Testplan
- `test/test-sprog.js`: hver `t()`-nøgle har engelsk; v18-data (v1) → dansk; v3 læses som tomt og skrives ikke over;
  alle replikker på engelsk har `fil: null`; de 10 oversættelser passer til den danske ret (antal og felter); engelsk skalering.
- `test/test-lyd.js`: kun danske replikker kræver mp3; ingen engelsk replik peger på en fil.
- E2E `sprog` (WebKit, 1180×820 og 390×844): dansk → engelsk → dansk på forsiden, i en ret og i voksendelen, `lang` følger med.
- Fuld node-pakke gennem låsen.
