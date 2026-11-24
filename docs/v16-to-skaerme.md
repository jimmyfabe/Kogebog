# v16: Tumbi på to skærme (bud 2 og 3)

## Ændringer efter review (24-11-2026)

- **Holdet gør ikke længere skærmen til de voksnes (review S-L3, dommerens valg, afviger fra planen nedenfor).** På en
  enhed med `voksen && hosBoern` giver et vellykket hold (forsidens «Voksne», børnenes «Ugeplan» og vagten) kun de normale
  10 minutter, som på enhver anden enhed, og `hosBoern` bliver stående. Voksendelens forside viser så knappen «Gør skærmen
  til de voksnes igen» (mindst 48 px) ved «Luk»; den gemmer `hosBoern: false`, og kan det ikke gemmes, siger forsiden det.
  **Årsag:** børnene holder selv «Ugeplan» for at komme til deres valg, og med planens regel ville det hold gøre telefonen
  til de voksnes for altid (låsen åben, start på voksendelen). Valget er let at fortryde: holdet skal bare gemme
  `hosBoern: false` igen (`aabn` og vagten i `js/voksen-del.js`).
- **«Brug som ugeplan?» (review U-M1, U-M2):** knapperne står lige under overskriften, noterne og Safari-boksen, og ugen
  under dem. I en Safari-fane er «Kopiér linket» den primære knap, og «Brug ugeplanen» hedder «Brug her i Safari» (lille).
  Er familien gemt med en nyere udgave, siger skærmen, at «Mere grønt i maden» ikke kan slås til her (review CR-L3).
- **Tekster (review U-M3, U-L5, U-L6, U-L8):** kontakten: «Kun på en voksens egen telefon. Åbner direkte på ugeplanen uden
  at holde «Voksne». Giv den til børnene med «Børnenes køkken».» Under «Børnenes køkken»: «Hold «Voksne» i 2 sekunder for
  at komme tilbage hertil.» Feltet under «Mere»: «Sæt linket ind, som du kopierede i Safari eller fra en besked.» og en
  almindelig «Hent»-knap. Kortet over listen: «Linket har en anden ugeplan end ugeplanen på denne skærm.»
- **Feltet** læser også `#/voksen/brug/<kode>`, og teksten skæres til 4000 tegn først (review CR-L4, S-L4).

> Plan skrevet 24-11-2026 kl. 19:25 på grenen `v16-voksen-og-uge` (fra 785e74b = v15 + STATUS).
> Jimmys svar (siden https://claude.ai/artifact/3oLtXXBzhsEgngY8S81mD2, samlingen `svar`, 24-11 kl. 18:14 UTC):
> bud 2 «Ja», bud 3 «Ja», iPad'erne åbner Tumbi «Fra hjemmeskærmen», AirDrop «Ja». Baggrund: `vend-forsiden-plan-21-11-2026.md`.
> Fase 2 (`kog-familie` v2) er **ikke** med.

## Hvorfor det er svært på iPad'en

En app på hjemmeskærmen har sin egen `localStorage`, adskilt fra Safari (WebKit-fejl 181849). Et link fra AirDrop eller
Beskeder åbner i Safari, ikke i hjemmeskærm-appen. Derfor skal iPad'ens app kunne få en uge **sat ind** (et felt i «Mere»),
og Safari skal sige det, når linket åbnes dér. `navigator.standalone === false` = en Safari-fane på iOS (true i
hjemmeskærm-appen, undefined andre steder).

## Bud 2: telefonen åbner hos de voksne

- **Ny nøgle** `kog-enhed-v1 = { v: 1, voksen: boolean, hosBoern: boolean }` i `js/lager.js` (`hentEnhed`, `gemEnhed`,
  `tomEnhed`) med `laesMedVagt` og en tom `MIGRER_ENHED`. Højere `v` læses som tom og `laast` (gem skriver da intet).
  Ukendte felter og ikke-booleans falder fra. En manglende nøgle = `{ voksen: false, hosBoern: false }` = som i dag.
  Nøglen følger aldrig med et link.
- **Kontakten** «De voksnes skærm» i «Mere» (bag låsen), ny sektion «Denne skærm», samme mønster som `groentKontakt`
  (role=switch, aria-checked). Forklaring: «Åbner på ugeplanen uden hold. Giv den til børnene med «Børnenes køkken».»
  Tænd: `voksen: true, hosBoern: false`. Sluk: `voksen: false, hosBoern: false`, og låsen får 10 minutter fra nu.
- **Når `voksen && !hosBoern`:**
  - låsen står altid åben (`erLaastOp` = true, ingen 10-minutters lukning, børnenes adresser lukker den ikke);
  - start uden dybt link (`''`, `'#'`, `'#/'`) går til voksendelens forside (`history.replaceState`, før første `vis()`);
  - knappen «Luk voksendelen» på voksenforsiden hedder «Børnenes køkken» og sætter `hosBoern: true`, lukker låsen og går
    til `#/`. Teksten under: «En voksen holder «Voksne» for at komme tilbage.»
- **Holdet** (`aabn`/`vagtSkaerm` gennemført) sætter `hosBoern: false`. Så er telefonen de voksnes igen.
- Med `hosBoern: true` opfører appen sig præcis som i dag (start på børnenes forside, hold, 10 minutter).

## Bud 3: hele ugen begge veje

Linkets format er uændret (`#/hent/<kode>`, plankode v1/v2). Nyt er, at koden også kan **blive ugeplanen**.

- **Ny voksenadresse** `#/voksen/brug/<kode>` (bag låsen, fordi den skriver `kog-uge-v1`). Skærmen:
  - afkoder med `afkod(kode, { retter, idag })`; fejl viser `BESKED_*`-teksten og «Tilbage»;
  - viser ugen (mandag d. …) og dagenes retter (navne), ukendte retter med `ukendtTekst`;
  - har enheden en **anden, ikke-tom** plan: «Det erstatter ugeplanen, der er her nu.»;
  - er planen allerede den samme (samme uge, samme ret og `n` hver dag, samme grønt-flag): «Ugeplanen er allerede den samme»
    og kun «Tilbage»;
  - i en Safari-fane på iOS (`navigator.standalone === false`): «Bruger I Tumbi fra hjemmeskærmen? Så gemmes ugeplanen kun her
    i Safari. Kopiér linket, åbn Tumbi, og sæt det ind under Mere.» + knappen «Kopiér linket» (samme `del`/udklipsholder-vej
    som i dag, feltet som reserve);
  - knapperne «Brug ugeplanen» (primær) og «Tilbage».
- **Import** (`gemPlan`/`Lager.gemUge`): `uge` fra linket; hver dag `{ ret, n, af }`, hvor `af` beholdes, når samme ret står
  på samme dag i samme uge, ellers `af: 'bo'` (et `af` uden for `DYR` får `rensUge` til at smide dagen væk). Ukendte retter
  → `null`. Planens `n` og `prBarn` bliver; `rettet = Date.now()`. Linkets grønt-flag sættes i familien (`gemFamilie`), og
  skærmen siger det, når det skifter. Bagefter: voksenforsiden med beskeden «Ugeplanen er hentet».
- **Efter `#/hent`** gemmes indkøbslisten som i dag. Skærmen `#/indkoeb` viser et kort øverst, når listens `kode` er en
  anden plan end enhedens: «Linket har en anden ugeplan end den her.» + «Brug som ugeplan» → `#/voksen/brug/<kode>`
  (holdet kommer selv, hvis låsen er lukket).
- **«Mere» → «Hent en ugeplan fra et link»:** et felt + «Hent» → `kodeFraTekst` → `#/voksen/brug/<kode>`; fejl vises i feltet.
  Det er iPad'ens vej, når Tumbi ligger på hjemmeskærmen.
- **Tekster:** «Send til telefon» hedder «Send til iPad'en» på en voksenenhed (ellers som i dag). Afsenderen nævnes neutralt
  («Vælg retter i ugeplanen, og send linket igen» i stedet for «… på iPad'en …»).
- **Ingen nye talte replikker** (de kræver Røst-lyd; `test-lyd` fanger dem).

## Regler, der gælder (fra `CLAUDE.md`)

`lager.js` er eneste fil med `localStorage` (regel 5); kun `textContent`; CSP `default-src 'self'`; ingen afhængigheder;
børneknapper ≥ 64 px, voksenknapper ≥ 48 px; appen sluger tryk 350 ms efter skærmskift (`SPAERRE_MS`); udgivelse efter
regel 3 (`UDGAVE` v16 → `UDGAVE_INDHOLD` → `INDHOLD` i `sw.js` → `node vaerktoej/sw-indhold.js`). Review-workflowet
(code-reviewer + security-auditor + ui-reviewer i WebKit + dommer), fordi gemte data ændres.

## Ikke afprøvet (kræver rigtige enheder)

AirDrop fra Jimmys telefon til pigernes iPads; at linket åbner i Safari og ikke i hjemmeskærm-appen; at «Kopiér linket» og
indsætning i appen virker på iPad.
