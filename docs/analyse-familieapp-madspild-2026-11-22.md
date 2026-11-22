# Analyse: hvem styrer Tumbi, madspild, flere måltider, filtre og markedet (22-11-2026)

Uafhængig analyse til ejeren. Kun research. Der er ingen kode ændret, og intet er committet.
Mærker: **[kilde: …]** = officiel kilde eller forskning · **«firmaets egen påstand»** · **[kode: fil:linje]** · **[måling]** = mit script, ureviewet · **[vurdering]** = mit skøn.
Kilderne står i bilaget sidst. Børn omtales kun som «børn ca. 5-9 år».

## Konklusionen

1. **Hypotesen er delvis rigtig.** De voksne vælger, betaler og sætter rammen. Men glæden og effekten (mere mod på at smage, mere selvtillid) kommer, når barnet selv laver maden. Voksen-først passer til *planen*, ikke til *køkkenet*.
2. **Startskærm:** enheden husker sin rolle (`kog-enhed-v1`). Uden nøglen åbner appen som i dag på børnenes forside. Rollen vælges bag låsen. Det virker, uanset om børnene selv åbner appen på egne iPads eller ej.
3. **Madspild:** de største rester er mælk, revet ost, æg, yoghurt og passata. Reglen «brug resten» sænker den fordærvelige rest fra 2,59 til 0,99 pakke pr. uge med 5 retter [måling, ureviewet; ca. 59 % af linjerne kan måles].
4. **Flere måltider og filtre** er gode idéer. Flere måltider kræver `kog-uge` v2, link v3 og vare-data på madpakke- og bageretter, så det er den dyreste del. Filtre og «Fyld ugen» kan bygges uden at ændre gemte data.
5. **Markedet:** jeg fandt ingen app, der samler børnenes trin for trin, forældrenes madplan med indkøbsliste og forslag mod madspild. Det nærmeste er My Little Chef (USA, kun iPhone, 8 bedømmelser) og Mambeno (DK, ingen børnedel). Penge: lave. Tumbi er et godt læringsprojekt i en tom niche, ikke en forretning.

---

## 1. Hypotesen: «størst glæde, når forældrene styrer og giver videre»

| Spørgsmål | Hvad kilderne siger | Mærke |
|---|---|---|
| Hjælper madlavning? | Review af 21 studier med børn på 4-12 år: lille effekt på grønt (0,25) og på selvtillid i køkkenet (0,39). Mere end 6 timers madlavning gav mest | [kilde: Vaughan m.fl. 2024] |
| Smager de mere? | 137 børn på 7-11 år: de, der lavede maden, var mere villige til at smage nyt og valgte flere ukendte retter. De spiste ikke mere i alt | [kilde: Allirot m.fl. 2016] |
| Spiser de mere? | 47 børn på 6-10 år: 76 % mere salat, men også 25 % flere kalorier. Studiet er lavet af Nestlés forskere | [kilde: van der Horst 2014] |
| Er valg nok? | Valg alene gav ingen effekt; madlavningen var det, der virkede | [kilde: Zeinstra 2010, i rapporten 10-11] |
| Pres? | Pres og kontrol virker mod hensigten. Fri adgang til grønt og madlavning hjælper | [kilde: DeCosta m.fl. 2017; Galloway m.fl. 2006] |
| Ansvarsdeling (Satter) | Den voksne bestemmer hvad, hvornår og hvor; barnet bestemmer, om og hvor meget. Brugt i klinikken, men svag evidens for børnenes udfald. Satter har en interessekonflikt | [kilde: PMC6062462; PMC4135507] |
| Hvem betaler? | Apple: «Bed om lov til at købe» er slået til som standard for børn under 13 (afhænger af landet). Børneapps skal have en forældrelås foran køb og links | [kilde: Apple support 105055; App Review 1.3] |
| Har børn egne iPads? | USA: 58 % af 4-årige har egen tablet; 51 % af børn til og med 8 år har egen mobil eller tablet. Danske tal fandt jeg ikke | [kilde: Common Sense 2025] |
| Hvordan deler familieapps? | Profiler eller børnetilstand bag en voksenlås. Guided Access låser iPad'en til én app (tre klik på knappen) | [kilde: Apple support 111795] |
| Skærm for små børn | Lægernes råd i USA: voksne ser med (co-use) | [kilde: AAP 2016, sekundær] |

**Dom: delvis rigtig.** Forældrene vælger appen, betaler og lægger planen. Det er rigtigt. Men forskningen peger på, at effekten kommer af, at barnet *laver* maden og vælger *inden for* rammen [vurdering]. Det er netop Tumbis model: de voksne laver `udvalg`, børnene vælger med dyrene [kode: js/ugeplan.js:842]. Hypotesen bør derfor lyde: «størst glæde, når forældrene styrer planen, og børnene styrer køkkenet».

**Startskærmen. Anbefaling, der virker for begge svar på det åbne spørgsmål:**

| Situation | Hvad appen gør | Hvorfor |
|---|---|---|
| Ingen `kog-enhed-v1` (alle i dag) | Åbner som nu på børnenes forside [kode: app.js:116] | Det sikre valg. Et barn kan ikke ramme voksendelen ved et uheld |
| Enheden står som «Voksen» (din telefon) | Åbner på ugeplanen uden hold. «Vis børnene» på en dag åbner retten trin for trin og skifter til børnetilstand | Du slipper for 2 s hold hver gang |
| Enheden står som «Børn» (deres iPads) | Åbner på børnenes forside. Låsen som nu | Virker, hvis de selv åbner appen |
| Børnene bruger kun din enhed | «Vis børnene» og «Børnenes køkken» giver dem den | Virker, hvis de ikke selv åbner appen |

**Én ændring i planen fra 21-11** [vurdering]: planen spørger «Voksen eller Børn?» med to store billeder ved første start. Et barn på 6 år trykker på det billede, det kan lide, og så er det inde i voksendelen uden lås. Læg derfor valget bag låsen: under «Mere» i voksendelen («Denne enhed er til: Voksen · Børn»), eller kræv 2 s hold på «Voksen».

---

## 2. Madspild og grøn profil

**Fakta:**

| Hvad | Tal | Mærke |
|---|---|---|
| Spiselig mad smidt ud af danske husholdninger | 246.977 tons i 2017, ca. 43,7 kg pr. person pr. år; 8 % mindre pr. person end i 2011 | [kilde: Miljøstyrelsen 2018; kun resumé, PDF ikke læst] |
| EU-metoden | 87 kg pr. person (EU: 69 kg). Anden metode, året er uklart | [kilde: Ritzau om Eurostat] |
| Hvem spilder mest | Singler og børnefamilier | [kilde: Miljøstyrelsen 2016, kun indholdsfortegnelsen set] |
| Børnefamilier | Mest fra tallerkener og madpakker | Landbrug & Fødevarer 2024, «brancheorganisationens egen undersøgelse» |
| Hvad driver spild | Følelsen af kontrol og faste vaner for indkøb og rester. Planlægning hjælper indirekte | [kilde: Stancu m.fl. 2016, Aarhus Universitet, 1.062 danskere; abstract] |
| Årsager (England) | 40 % er «ikke brugt i tide»; ca. 80 % er «ikke brugt i tide» eller «lavet for meget». Familier spilder mere, mest fordi de er flere | [kilde: WRAP 2021/22] |
| Frugt og grønt | 600 g om dagen for voksne | [kilde: Fødevarestyrelsen] |
| Fisk | 350 g om ugen, heraf 200 g fed fisk | [kilde: pjece efter de officielle kostråd, kun søgeresumé] |
| Kød | «Spis mindre kød – vælg bælgfrugter og fisk». Mængden er **ikke bekræftet** | [kilde: Fødevarestyrelsen, kun overskriften] |

**Hvad virker** [vurdering ud fra kilderne]: en plan og én samlet liste (Tumbi har begge), at bruge resterne (det mangler), og rigtige portioner (Tumbi har `barnAndel` 0,7 [kode: js/lager.js:215]).

**Måling på Tumbis egne data** [måling, ureviewet]. Scriptet: `C:\Users\Jimmy\AppData\Local\Temp\claude\b70d0e96dfc39538\62cb7cc6-9f53-435e-ba4d-4485b188603e\scratchpad\analyse-familieapp\rest-analyse.mjs`. Det bruger appens egen `saml` og `VARER` og runder op til hele pakker som indkøbslisten.

**Dækning:** 92 af 255 retter er i ugeplanen og har vare-data (alle til 4 portioner). 163 har ingen vare-data: drikke 50, jul 45, søde sager 31, madpakke 16, brød og pizza 10, andre 11. Af 577 linjer ud over basisvarer kan 340 måles (ca. 59 %). 237 linjer er i gram eller ml uden pakkestørrelse, heraf 92 fordærvelige: kyllingebryst 14, revet gulerod 11, små kartofler 10, kartofler 7, hakket svinekød 5, creme fraiche 5, rugbrød 5 m.fl. De kan ikke måles, før pakkestørrelserne er slået op i butikken. De må ikke gættes.

**(i) Fordærvelige varer med rest, når én ret laves alene (4 portioner):**

| Vare | Pakke | Rest i | Gns. rest |
|---|---|---|---|
| Revet ost | pose 175 g | 19 af 22 retter | 91 g (½ pose) |
| Æg | bakke 10 | 20 af 20 | 5,8 stk |
| Mælk | 1 l | 10 af 10 | 680 ml |
| Yoghurt naturel | 1 kg | 10 af 10 | 830 g |
| Smør | 250 g | 6 af 6 | 230 g |
| Hakket oksekød | 500 g | 8 af 9 | 148 g (op til 250 g) |
| Passata | flaske 500 g | 5 af 8 | 292 g |
| Flødeost | 200 g | 2 af 2 | 180 g |

Forbehold [vurdering]: æg, smør og hård ost holder i uger. Mælk og yoghurt bruges ofte til morgenmad. De reelle risici er åbnet passata, flødeost, fløde og hakket kød.

**(ii) De bedste par** (ret B bruger det meste af ret A's rest, forskellige grupper; alle sparer 2 hele pakker):

| Ret A → ret B | B bruger af A's rest | Det, der deles |
|---|---|---|
| Flødekartofler med skinke og broccoli → fiskelasagne | 78 % | mælk 500 af 800 ml, revet ost 100 af 100 g |
| Fiskelasagne → kikærteboller i karry | 74 % | mælk, revet ost |
| Flødekartofler → kikærteboller i karry | 50 % | mælk, revet ost |
| Boller i karry → ovnpandekage | 44 % | mælk 500 af 700 ml, æg 6 af 9 |
| Laks med sprød rasp → fiskelasagne | 41 % | mælk, revet ost |
| Boller i karry → ovnæggekage | 40 % | mælk, æg |
| Boller i karry → kikærteboller i karry | 28 % | mælk, æg |
| Laks med sprød rasp → cremet ostris med ærter | 26 % | revet ost, smør |
| Laks med sprød rasp → kikærteboller i karry | 26 % | mælk, revet ost |
| Laks med sprød rasp → flødekartofler | 24 % | mælk, revet ost |

Bedste par i samme gruppe: bolognese one-pot → cremet kødsovs (100 %; passata og flødeost; men der opstår en ny rest af hakket kød). Af 1092 par sparer 650 én pakke, 32 sparer to, og 410 sparer ingen.

**(iii) Simulering:** 200 uger med 5 retter, højst én pr. gruppe.

| Måde | Fordærvelig rest pr. uge (pakker) | Varer med mærkbar rest |
|---|---|---|
| Hver ret købt for sig | 3,35 | – |
| Tilfældig uge, én liste (Tumbi i dag) | 2,59 | 3,8 |
| Regel «brug resten» (2 retter tilfældige, 3 foreslået) | **0,99** | 1,5 |
| Regel «mindst rest» | 0,76 | 1,2 |

«Mindst rest» ser bedre ud, men den snyder: den vælger retter med flere linjer, der ikke kan måles (6,6 mod 5,2). Derfor anbefaler jeg «brug resten».

**Forslagsregel «brug resten»** (idéniveau, ingen ny gemt data):
1. Regn resten pr. vare ud fra ugeplanen med samme oprunding som indkøbslisten [kode: js/indkoeb.js:16-22].
2. Er der mindst ¼ pakke tilbage af en fordærvelig vare, vises «Rest: ca. ½ l mælk» på den voksnes ugeplan og indkøbsliste.
3. På en tom dag foreslås op til 3 ugeplan-retter, der sparer mindst én hel pakke og er fra en anden gruppe end ugens andre retter. Sortér efter sparede pakker, derefter hvor meget af resten der bruges.
4. Børnene ser aldrig tal eller ordet «rest». De ser bare retterne.
5. Først: slå pakkestørrelser op for de ca. 25 fordærvelige varer uden pakke.

---

## 3. Flere måltider på en dag (aftensmad, madpakke, bagning)

**Mit forslag:** behold `dage` som aftensmad, og tilføj en liste `ekstra`. Så virker «I dag», print og link uændret for aftensmaden.

```
kog-uge v2 = { v: 2, uge, n, prBarn, rettet,
               dage:   [ { ret, af, n } | null ] × 7,                  // aftensmad, som i dag
               ekstra: [ { dag: 0-6, slags: 'madpakke' | 'bag', ret, af, n } ] }   // nyt, højst fx 14
MIGRER_UGE[1] = (j) => ({ ...j, v: 2, ekstra: [] })
```

Alternativet `dage[i] = { aften, madpakke, bag }` er mere symmetrisk, men det ændrer alle steder, der læser `p.dage[i]` [vurdering]. Det første er lettest at fortryde.

| Hvad det rører | Hvad der skal ske | Mærke |
|---|---|---|
| `js/lager.js` | `MIGRER_UGE[1]` (i dag tom), `UGE_V = 2`, `rensUge` skal kende `ekstra`. En ældre app ser v2 som «nyere» og låser, som den skal | [kode: js/lager.js:65, 115, 136] |
| Indkøbslisten | `saml` springer retter uden `ugeplan: true` over. Madpakke- og bageretter skal derfor have vare-data og `ugeplan: true` | [kode: js/indkoeb.js:27] |
| Vare-data | Madpakke 16 og søde sager 31 retter har ingen vare-data. 0 af dem er i ugeplanen | [måling] |
| `js/plankode.js` | Linket skal være **v3**, for v2 er «Mere grønt». En gammel telefon siger «Opdatér appen». `MAKS_LAENGDE` er 400, og en v1-kode er op til 324 tegn. 14 ekstra pladser kan ikke være der, så grænsen eller kodningen skal ændres | [kode: js/plankode.js:13, 25-26, 75] |
| `js/print-uge.js` | Side 1 har én række pr. dag. Den skal have en lille linje for madpakke og bagning | [kode: js/print-uge.js:49] |
| `#/uge/vaelg` | Børnene vælger i dag hvem → ret → dag. Nyt trin «Hvad skal vi lave?» med 3 billeder (tallerken, madkasse, kage) | [kode: js/ugeplan.js:844-846] |
| «I dag laver vi …» | Aftensmaden først. Et lille kort mere: «… og vi bager …» | [kode: app.js:287] |
| `kog-liste-v1` | Uændret: den gemmer kun vare-id og mængde | [kode: js/lager.js:53] |

**Spørgsmål til ejeren:** Må `kog-uge` få version 2 (aftensmad som nu plus listen `ekstra`), med migrering, så intet forsvinder? Og skal link v3 laves i samme omgang som fase 4 (telefon ↔ iPad), så linkformatet kun ændres én gang?

---

## 4. Filtre og prioritet

| Filter | Data i dag | Grænse i koden |
|---|---|---|
| Billig 💰 | `pris_kr` | højst 12 kr pr. portion [kode: js/maerker.js:11] |
| Mere grønt 🥕 | `groent_g`, «Mere grønt»-kontakten | mindst 250 g pr. portion [kode: js/maerker.js:10] |
| Hurtig ⚡ | `totalTime` | højst 20 min [kode: js/model.js:59] |
| Børnene laver selv 🔪 | `knivtrin` | 0 knivtrin [kode: js/maerker.js:45] |
| Fisk 🐟 / vegetar 🌱 | `slags` i VARER | kostråd: 350 g fisk om ugen [kilde: pjece, sekundær] |
| Mindst madspild | ingen i dag | reglen «brug resten» (afsnit 2) |
| Tema | grupper (jul, halloween …) | – |

**Sådan vises det** [vurdering]: øverst på den voksnes ugeplan står «Hvad er vigtigst denne uge?» med 5 store knapper. Man vælger én: Billigt · Mere grønt · Hurtigt · Børnene laver selv · Brug resterne. Under dem står knappen «Fyld ugen». Den fylder de tomme dage med ugeplan-retter, der passer bedst. Favoritter kommer først, og der er højst én ret pr. gruppe. Ét valg er lettere end seks filtre. Børnene vælger stadig selv inden for udvalget.

**At tale om mad med børn:** I fem forsøg med børn på 3-5 år blev mad, der blev kaldt «sund», bedømt som mindre lækker, og børnene spiste mindre af den. Rådet er at servere uden at sige noget eller at sige, at det smager godt [kilde: Maimaran & Fishbach 2014]. Det passer med «pres virker mod hensigten» (afsnit 1). Derfor:
- Børnedelen siger aldrig «sund», «usund», «forkert» eller kalorier. Den siger «knasende», «orange», «smager af sommer».
- Sundhed vises kun på voksenskærmene som en hjælp, aldrig som karakter.
- «Hvad er vigtigst» huskes ikke i første omgang. Så er der ingen ændring i `kog-familie`. Skal det huskes, er det et nyt felt, og det kræver ejerens ja.

---

## 5. Markedet

Hver app er tjekket på App Store eller firmaets egen side. Funktioner er «firmaets egen påstand», medmindre andet står.

| App | Land | Børn trin for trin | Madplan + liste | Mod madspild | Pris |
|---|---|---|---|---|---|
| Mambeno | DK | Nej. Familieopskrifter og en madpakke-bygger | Ja. Plan hver torsdag, liste, levering | «Tøm køleskabet» | 49 kr./md., 349 kr./år. Kun iPhone |
| Maddie | DK | Nej | Ja, kan deles i familien | Råvarer → opskrifter, foto af køleskabet | Gratis + 12 kr., reklamer |
| Nem Madplan | DK | Nej | Ja, enkel | QR-koder til frostvarer | – (søgeresumé) |
| Madopskrifter.nu Madplanen | DK | Nej | Ja, liste uden dubletter | – | – (søgeresumé) |
| For Resten (Tænk) | DK | – | – | Rester og opbevaring. **Lukket 30-09-2024** | Var gratis |
| Too Good To Go | DK-firma | Nej | Nej | Overskudsmad fra butikker. Ikke en madplan | Pr. pose |
| Mealime | USA | Nej | Ja, liste efter afdeling | «Mindre madspild», planer med ens råvarer | 2,99 $/md. |
| Plan to Eat | USA | Nej. Trin for den voksne | Ja | – | Gratis + køb |
| Paprika | – | Nej | Ja | Lager med datoer (anmeldelse) | 4,99 $ |
| Samsung Food (Whisk) | – | Nej | Ja | Lager og forslag i den betalte Food+ | Gratis / + |
| SuperCook | USA | Nej | Nej | Opskrifter ud fra det, du har | Gratis |
| NoWaste | – | Nej | Nej | Lagerliste | 6,99 $/år |
| Kitchen Stories | DE | Nej. Video for voksne | Liste ja, plan svag | – | Gratis + Plus |
| **My Little Chef** | USA | «Kid Coaching Mode»: små opgaver og klistermærker | Ja | Kun gennem listen | 12,99 $/md. Kun iPhone, 8 bedømmelser |
| Feeding Littles | USA | Nej. Børnemad til forældre | Ja | – | Gratis + betalt (søgeresumé) |
| Kidstir | USA | Ja, AR-video, kræver fysisk kasse | Kun liste | – | Kasse. 11 bedømmelser (2,1), sidst opdateret 2022 |
| Raddish | USA | Ja. 3 tegnede opskrifter om måneden, 4-14 år, uden råvarer | Indkøbskort | – | ca. 24-28 $/md. (kilderne er uenige) |
| Madplan.ai | – | Ikke fundet | | | Nævnes ikke |
| Måltidskasser til familier | DK | Ikke bekræftet. «6 % køber måltidskasser» står i en pressemeddelelse uden kilde | | | – |

**Fund i én linje:** ingen app samler børn ca. 5-9 år trin for trin med oplæsning, forældrenes madplan med liste og forslag mod rester, og ingen er på dansk. Nichen er tom, men den er lille [vurdering].

---

## 6. Anbefaling: tre faser efter glæde pr. arbejdstime

| Fase | Hvad | Størrelse | Kobling | Kræver ejerens ja |
|---|---|---|---|---|
| **A** | «Vend forsiden»: `kog-enhed-v1`, rollevalg bag låsen, «Vis børnene», «Børnenes køkken» | S-M | Planen 21-11. Kan bygges før fase 2 eller sammen med den (v15) | Ja: ny nøgle = brugerdata → review-workflowet |
| **B** | «Hvad er vigtigst denne uge?» + «Fyld ugen» + «brug resten» på den voksnes ugeplan og liste. Først: pakkestørrelser for ca. 25 varer | M | Passer ind i fase 2 (faner) og fase 3 (indkøb som fane). Ingen ændring i gemte data, hvis valget ikke huskes | Nej til koden. Ja, hvis valget skal huskes |
| **C** | Flere måltider: `kog-uge` v2 (`ekstra`), vare-data på madpakke- og bageretter, link v3 | L | Tag den med fase 4 (telefon ↔ iPad), så linket kun ændres én gang | Ja: ændring i gemte data og linkformat |

Fase 5 (mørkt tema, lydløs, «Lav igen») er lille og kan tages når som helst. Den er ikke med blandt de tre.

**Hvorfor den rækkefølge** [vurdering]: A fjerner den største daglige irritation (holdet på din telefon) for lidt arbejde. B giver synlig nytte uden at røre gemte data. C kræver mest indhold (47 retter skal have vare-data) og to formatskift.

---

## 7. Kan det tjene penge?

| Model | Marked | Pris | Indsats | Risiko | Server? |
|---|---|---|---|---|---|
| Gratis PWA som i dag (portefølje) | Egen familie, LinkedIn | 0 kr. | Lav | Ingen | Nej |
| Betalt app i App Store, børnekategori | Danske familier. Gratis konkurrenter | ca. 29-49 kr. én gang [vurdering] | 99 $/år, en app-skal, børneregler: ingen sporing, forældrelås | Lav omsætning. Tidligere skøn: 0-500 kr./md. | Nej |
| Abonnement som Mambeno | Konkurrerer med Mambeno og Maddie | 49 kr./md. | Stor: nye retter og priser hver uge, support | Høj | Sandsynligvis (konto, deling) |
| Printbog eller PDF (fx KDP) | Gavekøb | ca. 25 kr. pr. salg | Lav-middel | Lav | Nej |
| Licens til skoler eller SFO | Madkundskab | Ukendt | Stort salgsarbejde | Høj | Måske |

**Ærlig dom:** lav. Værdien er læring, udstilling og glæde i familien. Det stemmer med Fables vurdering 10-11 [kilde: Info/fable-bijob-2026-11-10.md].
**Server:** konto, deling mellem familier, synkronisering eller AI-forslag kræver en server. Så bliver ejeren dataansvarlig for børns data (GDPR), og App Store kræver en privatlivspolitik og ingen sporing fra tredjeparter [kilde: App Review 5.1.4]. Alt, der kun ligger i `localStorage`, undgår det.

---

## Spørgsmål til ejeren

1. Åbner børnene selv Tumbi på deres egne iPads? (Anbefalingen virker for begge svar, men svaret afgør, hvor meget «Vis børnene» bliver brugt.)
2. Ja til den nye nøgle `kog-enhed-v1` med rollevalget bag låsen?
3. Ja til `kog-uge` v2 med listen `ekstra` og link v3, og i så fald sammen med fase 4?
4. Skal «Hvad er vigtigst denne uge?» huskes (et nyt felt i `kog-familie`) eller vælges hver gang?
5. Må pakkestørrelserne for ca. 25 varer slås op i en discount-butik (Rema, Netto, Lidl) før fase B?

## Det, jeg er usikker på

- Miljøstyrelsens og L&F's rapporter er PDF'er, som ikke kunne læses på pc'en. Tallene er fra resuméer.
- Kostrådets mængde for kød er ikke bekræftet. Fisketallet kommer fra en sekundær pjece.
- Restmålingen dækker ca. 59 % af linjerne. Den ved ikke, hvad familien har i forvejen, antager 4 portioner og hele pakker, og «fordærvelig» er mit skøn (afdeling grønt, køl, brød + åbnede dåser og flasker).
- Markedet er søgt på App Store (DK og USA) og nettet. Små apps kan være overset. Madplan.ai blev ikke fundet.

---

## Bilag: kilder

**Madlavning med børn og samtale om mad**
- Vaughan m.fl. 2024, Appetite 195 (review, 21 studier): https://eprints.whiterose.ac.uk/id/eprint/226694
- Allirot m.fl. 2016, Appetite 103:275-285: https://agris.fao.org (record 65df76024c5aef494fe2c571)
- van der Horst, Ferrage & Rytz 2014, Appetite (Nestlé Research), via https://pmc.ncbi.nlm.nih.gov/articles/PMC6768385/
- DeCosta, Møller, Frøst & Olsen 2017, Appetite 113: https://pubmed.ncbi.nlm.nih.gov/28286164/
- Wardle m.fl. 2003, Appetite 40(2): https://pubmed.ncbi.nlm.nih.gov/12781165/
- Galloway m.fl. 2006, Appetite 46(3): https://pmc.ncbi.nlm.nih.gov/articles/PMC2604806/
- Ansvarsdeling (sDOR.2-6y, review): https://pmc.ncbi.nlm.nih.gov/articles/PMC6062462/ · Satters læserbrev: https://pmc.ncbi.nlm.nih.gov/articles/PMC4135507/
- Maimaran & Fishbach 2014, J Consumer Research 41(3): https://www.kellogg.northwestern.edu (artikel om studiet)
- Zeinstra 2010 og Fødevarestyrelsen 2022 «Madaktiviteter med børn»: se docs/fable-foraeldrekogebog-2026-11-10.md

**Familieapps og skærm**
- Apple App Review Guidelines 1.3 og 5.1.4: https://developer.apple.com/app-store/review/guidelines/
- Bed om lov til at købe (Ask to Buy): https://support.apple.com/105055
- Guided Access: https://support.apple.com/en-us/111795
- Common Sense Census 2025: https://www.commonsensemedia.org
- AAP 2016 «Media and Young Minds», via https://www.healthychildren.org

**Madspild og kostråd**
- Miljøstyrelsen 2018 (måling 2017), ISBN 978-87-93614-78-9, via Folketingets bilag (kun resumé)
- Stancu, Haugaard & Lähteenmäki 2016, Appetite 96:7-17 (abstract)
- WRAP, Household food waste 2021/22: https://wrap.ngo
- Landbrug & Fødevarer dec. 2024 (søgeresumé, brancheorganisationens egen undersøgelse)
- Fødevarestyrelsen, kostrådene: https://www.foedevarestyrelsen.dk/kost-og-foedevarer/alt-om-mad/de-officielle-kostraad/kostraad-til-dig
- Pjece efter de officielle kostråd (fisk 350/200 g), Aalborg Universitetshospital (siden svarer nu 404; kun søgeresumé)
- Forbrugerrådet Tænk, For Resten lukket: https://taenk.dk/om-os/apps-fra-forbrugerraadet-taenk/app-undgaa-madspild-med-resten-appen

**Markedet**
- Mambeno: https://apps.apple.com/dk/app/mambeno-madplan-og-opskrifter/id1292612085
- Maddie: https://apps.apple.com/dk/app/maddie-din-opskriftssamling/id6444921176
- Nem Madplan / Easy Meal Plan: https://apps.apple.com/dk/app/nem-madplan/id1549204670
- Madopskrifter.nu Madplanen: https://mwm.ai/apps/madopskrifter-nu-madplanen/767644564
- Too Good To Go: https://toogoodtogo.com/how-does-the-app-work
- Mealime: https://apps.apple.com/us/app/id1079999103
- Plan to Eat: https://apps.apple.com/dk/app/plan-to-eat/id1215348056
- Paprika: https://apps.apple.com/app/id1303222868
- Samsung Food: https://apps.apple.com/us/app/id1133637674
- SuperCook: https://apps.apple.com/us/app/id1477747816
- NoWaste: https://apps.apple.com/us/app/id926211004
- Kitchen Stories: https://apps.apple.com/app/id771068291
- My Little Chef: https://apps.apple.com/us/app/-/id6760998942
- Feeding Littles: https://apps.apple.com/us/app/feeding-littles-meal-planner/id6746174019
- Kidstir: https://apps.apple.com/us/app/kidstir/id1611120571
- Raddish: https://www.raddishkids.com/products/monthly-kids-cooking-subscription-box (pris fra anmeldelser; siden svarede 429)
- Måltidskasser: https://via.ritzau.dk/pressemeddelelse/14589059/flere-bornefamilier-skifter-take-away-ud-med-maltidskasser

**Kode og data i repoet:** js/lager.js, js/plankode.js, js/indkoeb.js, js/maerker.js, js/model.js, js/print-uge.js, js/ugeplan.js, app.js, js/katalog.js. Målingen: `resultat.txt` og `resultat.json` i scriptets mappe (kørt 22-11-2026 kl. 12:02, `node rest-analyse.mjs D:/Claude/Kogebog`).
