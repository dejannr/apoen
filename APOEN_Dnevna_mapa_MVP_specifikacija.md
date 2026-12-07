# APOEN — Dnevna mapa, džoker i misteriozna slika

**Dodatak master specifikaciji MVP-a, v1.2**
**Namena:** direktne instrukcije za Codex. Implementacija lokalno, bez deploymenta.

## 1. Prioritet i obim

Ovaj dokument dopunjuje `DO_MILION_CODEX_MVP_v1_1.md`. U slučaju konflikta, nova pravila imaju prioritet. Preimenovati korisnički brend u **APOEN**. Zadržati Next.js App Router, React, TypeScript, Tailwind, PostgreSQL, Prisma, postojeću autentifikaciju, PWA, četiri formata pitanja, mesečne nagrade, rang-listu i banku. Ne uvoditi novu aplikaciju niti prepisivati funkcionalan kod bez potrebe. Ako repozitorijum još ne postoji, implementirati zajedno sa master specifikacijom.

Cilj: mapa je dnevna igračka tabla, ne putovanje. Nema vozila, ruta, kilometara, animiranog prelaska između gradova niti pitanja koja obavezno zavise od geografije grada. Osam teritorija predstavlja osam nezavisnih izazova. Između svakog izazova, uključujući pre prvog i posle poslednjeg, prikazati mapu.

Sadržaj i balans menjaju se kroz bazu i admin panel, bez izmena koda, builda ili restarta. Nova pravila igre koja zahtevaju novi algoritam nisu deo tog obećanja.

## 2. Geografija i gradovi

Predloženi početni skup (koordinate WGS84, približni centri gradova; proveriti pre uvoza):

| Grad | Latitude | Longitude | Pokrivenost |
|---|---:|---:|---|
| Subotica | 46.100 | 19.667 | Sever |
| Novi Sad | 45.267 | 19.833 | Vojvodina |
| Beograd | 44.817 | 20.457 | Beogradska i severoistočna oblast |
| Ub | 44.456 | 20.073 | Zapadno-centralna oblast |
| Užice | 43.856 | 19.842 | Jugozapad |
| Kragujevac | 44.013 | 20.911 | Centralna oblast |
| Niš | 43.321 | 21.896 | Istok i jugoistok |
| Priština | 42.662 | 21.165 | Jug, Kosovo |

Ub je obavezan. Ostali gradovi i njihove koordinate su početni predlog, ne hardkodovana lista. Teritorije ne predstavljaju zvanične administrativne granice niti vlasništvo nad zemljištem; služe samo igri. Prikaz obuhvata Srbiju i Kosovo prema geografskom obuhvatu koji je korisnik zahtevao. Kosovo ima sporan međunarodni status; naziv i atribucije izvornog kartografskog sloja ne menjati radi prikrivanja tog statusa. U legendi kratko navesti da su granice teritorija izmišljene za igru.

## 3. Leaflet i teritorije

Koristiti stvarnu Leaflet mapu (`leaflet`, po potrebi `react-leaflet` kompatibilan sa instaliranom verzijom Reacta), ne statičnu sliku i ne ručno nacrtan SVG obrisa. Leaflet učitati client-side bez SSR; CSS uključiti jednom. Koristiti stvarni licencirani tiles provider sa vidljivom atribucijom; URL, atribuciju i dozvoljene nivoe zumiranja konfigurisati. Za lokalni MVP može OSM standardni sloj u skladu sa njegovom politikom korišćenja, bez masovnog preuzimanja ili offline cache-a tiles-a. Dark tema aplikacije ne sme nečitljivo invertovati mapu; tamni tiles sloj koristiti samo uz odgovarajuću dozvolu. U slučaju nedostupnosti tiles-a prikazati GeoJSON teritorije i pinove na neutralnoj podlozi.

### 3.1 Generisanje teritorija

- Pribaviti licenciran GeoJSON spoljnog obrisa traženog geografskog obuhvata; zabeležiti izvor, verziju, licencu i datum. Ne izmišljati granice iz koordinata gradova.
- U pripremnom alatu generisati Voronoi poligone oko osam gradova u metričkoj projekciji (npr. UTM 34N), preseći ih sa spoljnim obrisom; vratiti WGS84 GeoJSON `[longitude, latitude]`. Mogu se koristiti i ručno pripremljeni validni poligoni ako bolje odgovaraju rasporedu.
- Svaka teritorija je Polygon/MultiPolygon, validna, sa pripadajućim pinom unutar ili na granici. Osam poligona bez preklapanja unutrašnjosti; unija pokriva kompletan obris, uključujući Kosovo. Ne ostavljati rupe između ćelija. Validirati razliku unije i obrisa u metričkoj projekciji uz toleranciju numeričke greške (predlog 0,01% površine). Pojednostavljivati zajedničke granice topološki, ne svaku nezavisno.
- Geometrije čuvati u bazi kao verzionisani GeoJSON (JSONB za MVP). Generisanje/validacija pri administrativnom pripremanju, ne pri svakom učitavanju mape. Objavljeni map version je nepromenljiv.
- `fitBounds` na kompletan obris pri prvom ulasku; ograničiti pan na okolni okvir sa razumnom marginom. Zum i pan dozvoljeni. Ne prikazivati navigaciju ili putne linije. Pinovi i poligoni su interaktivni. Na mobilnom dodati pristupačnu listu gradova kao alternativu mapi.

### 3.2 Vizuelni status

Predlog: kvalitet rezultata = osnovna osvojena vrednost / maksimalna osnovna vrednost datog izazova. Džoker i bonus slike ne utiču na boju. Za MVP svi izazovi imaju maksimum 5.000 RSD; računati stvarni konfigurisani maksimum.

| Stanje | Prikaz |
|---|---|
| Neodigrano | Neutralna siva, isprekidani ili tanji obris |
| U toku | Naglašen beli obris, pin sa indikatorom |
| Završeno, 0% | Tamnocrvena / šrafura |
| >0–<40% | #AC594D |
| 40–<80% | #035072 |
| 80–100% | #522871, oznaka zvezde za 100% |

Boje su predlog iz identiteta APOEN-a. U bazi držati pragove, boje i labele po pravilima sezone/dana. Ne oslanjati se samo na boju: legenda, ikona, tekstualni iznos i procenat. Završeno sa nulom nije isto što i neodigrano. Na kraju su sve odigrane teritorije obojene, čak i kada rezultat nije dobar; to nije tvrdnja da je svaki grad uspešno osvojen. Prikazati `završeno 8/8` i odvojeno `teritorije sa nagradom X/8`.

## 4. Slobodan izbor izazova

Svaki dnevni set ima osam izazova i osam teritorija, u odnosu 1:1. Zadržati dva bloka po četiri kao indikator napretka (0–4, 4–8), ali ne zaključavati konkretne gradove po bloku. Svih osam dostupno od početka dana; igrač bira bilo koji neodigrani grad. Ovo ukida prethodni fiksni redosled i uslov otključavanja konkretne druge četvorke. Ograničenja četiri formata po polovini više nisu primenljiva na redosled igranja; autor dnevnog seta i dalje priprema po dva izazova svakog formata.

Pre klika na „Započni“ prikazati grad, oblast, format, vremensko ograničenje, maksimalnu osnovnu nagradu i dostupnost džokera. Ne slati tekst pitanja, tačne odgovore ili skrivene brojčane vrednosti pre starta. Zatvaranje ovog pregleda nema posledice. Tek potvrda starta kreira attempt i pokreće server timer. U jednom trenutku samo jedan aktivni pokušaj. U slučaju reload-a ili povratka nastaviti postojeći pokušaj; ne dozvoliti novi grad dok se postojeći ne završi ili istekne. Jedan terminalni attempt po izazovu, bez ponavljanja. Posle rezultata automatski vratiti na mapu, uz opciju da igrač prvo pogleda rezultat i sliku. Izbor sledećeg grada nije automatski.

```mermaid
flowchart TD
 A[Dnevna mapa] --> B[Izaberi slobodan grad]
 B --> C[Oblast, format, nagrada, dzoker]
 C --> D[Potvrdi start]
 D --> E[Izazov sa tajmerom]
 E --> F[Server obracunava nagradu]
 F --> G[Oboji teritoriju i otkrij delove slike]
 G --> H[Dnevna mapa i pogadjanje slike]
 H -->|Ostalo gradova| B
 H -->|Svih osam zavrseno| I[Rezime dana i pogadjanje do kraja dana]
```

## 5. Dnevni džoker ×3

Jedan džoker po igraču i lokalnom kalendarskom danu. Na pregledu bilo kog neodigranog grada može se uključiti/isključiti. Potrošnja nastaje isključivo pri uspešno potvrđenom server startu, u istoj transakciji kao kreiranje pokušaja. Nema promene nakon starta. Ako igrač osvoji 0, džoker je potrošen. Istek, odustajanje ili mrežni prekid ga ne vraćaju. Džoker množi stvarno osvojenu osnovnu nagradu, ne maksimalnu i ne samo savršen rezultat.

Primer: osnovni apoen 2.000 RSD → tri novčanice po 2.000 RSD. Osnovni 5.000 → tri po 5.000. Nema novih apoena i nema spajanja novčanica. Džoker ne povećava otkrivenost slike, procenat teritorije niti bonus slike. Podesivi `jokerLimit` (MVP 1) i `jokerMultiplier` (MVP 3) čuvaju se kao snapshot objavljenih pravila dana; validirati pozitivne cele brojeve i razumne operativne granice. Prikazati pre starta osnovni maksimum i maksimum sa džokerom.

## 6. Misteriozna slika dana

Ista slika i isti redosled otkrivanja za sve igrače istog dana. Slika je zaseban bonus izazov, nije jedna od osam teritorija. U startnom stanju potpuno skrivena. U MVP-u 80 pločica (10 kolona × 8 redova), svakih 500 RSD kumulativne **osnovne** zarade otkriva jednu pločicu. Opšta formula: `revealed = min(tileCount, floor(baseEarned * tileCount / dailyBaseMax))`. `dailyBaseMax` je zbir osnovnih maksimuma osam izazova, standardno 40.000. Nula ne otkriva ništa; džoker i bonus se ne računaju. Koristiti celobrojnu aritmetiku. Redosled pločica je unapred definisana permutacija, zajednička svim igračima, čuvana u bazi. Nakon pogotka otkriti celu sliku. Ako igrač nije pogodio, ostaje delimično otkrivena do kraja dana; po isteku dana u istoriji može videti kompletnu sliku i rešenje, bez bonusa.

### 6.1 Pogađanje

Slobodan tekst je dozvoljen samo za ovaj bonus; četiri osnovna formata ostaju bez slobodnog teksta. Pogađanje dostupno posle najmanje jednog završenog izazova, čak i ako je osvojeno 0, dok nema aktivnog izazova i dok lokalni dan traje. Neograničeno pokušaja, bez kazne i bez umanjenja zbog broja promašaja. Predlog tehničkog rate limit-a: najviše jedan zahtev svakih pet sekundi po igraču, dodatno IP zaštita od automatizacije koja ne uvodi dnevnu kvotu. Pogrešan odgovor ne otkriva rešenje niti daje dodatne tragove. Bonus samo jednom dnevno.

Normalizovati Unicode (NFKC), mala slova, trim, višestruke razmake, interpunkciju po definisanom pravilu; podržati srpsku latinicu i ćirilicu doslednom transliteracijom i eksplicitne alias-e iz baze (npr. `Ajfelov toranj`, `Ajfelova kula`). Ne koristiti nekontrolisani fuzzy matching ili AI za ocenjivanje. Maksimalna dužina unosa 160 znakova. Ne slati alias-e, naziv slike, opis, originalni fajl ni metapodatke koji odaju rešenje pre pogotka ili zatvaranja dana.

### 6.2 Bonus po broju završenih izazova

| Završeno izazova | Bonus RSD | Primer novčanica |
|---:|---:|---|
| 1 | 20.000 | 4 × 5.000 |
| 2 | 17.500 | 3 × 5.000 + 2.000 + 500 |
| 3 | 15.000 | 3 × 5.000 |
| 4 | 12.500 | 2 × 5.000 + 2.000 + 500 |
| 5 | 10.000 | 2 × 5.000 |
| 6 | 7.500 | 5.000 + 2.000 + 500 |
| 7 | 5.000 | 5.000 |
| 8 | 2.500 | 2.000 + 500 |

Ovo su predložene početne vrednosti iz prethodnog dogovora, ne hardkodovana konstanta. Bonus se određuje prema broju terminalnih izazova u trenutku server prihvatanja tačnog odgovora, ne prema rednom broju grada, procentu slike, pokušajima ili vremenu provedenom u igri. Nema umanjenja nakon promašaja. Prikazati trenutni bonus i naredni niži bonus pre starta sledećeg izazova. Iznosi moraju biti nenegativni, deljivi sa 10 i neopadajući unazad (raniji bonus ≥ kasniji). Isplata deterministički, najvećim mogućim postojećim apoenima redom. Bonus ulazi u banku, dnevnu i mesečnu zaradu i rang-listu, ali ne u otkrivanje slike i boju teritorije.

### 6.3 Zaštita slike

Ne koristiti punu sliku sa CSS maskom: original bi bio vidljiv u developer tools. Na serveru pri objavljivanju iseći sliku na pločice, ukloniti EXIF i nazive koji odaju odgovor, čuvati privatno u `media_assets` ili privatnom storage adapteru; MVP može PostgreSQL BYTEA. Endpoint autorizuje pristup svakoj pločici prema stanju igrača; neotkrivene vraćaju 403/404. Koristiti nepredvidive ID-jeve, private/no-store odgovore i izuzeti ih iz SW cache-a. Slika javna tek po isteku dana; pre toga puna verzija samo za igrača koji je pogodio. Ne može se potpuno sprečiti deljenje rešenja između igrača; ne obećavati suprotno.

## 7. UX — dnevna tabla

Desktop: mapa zauzima većinu ekrana; desno panel odabranog grada, ispod ili pored njega misteriozna slika. Mobile: mapa sa fiksiranom visinom, panel grada kao bottom sheet, slika u odvojenoj kartici odmah ispod mape; bez horizontalnog skrola. PWA radi online; bez pokušaja offline igranja.

```text
 APOEN        Danas: 3/8         12.000 RSD       Dzoker: 1
 ┌──────────────────────────────┬─────────────────────────┐
 │ Leaflet mapa                 │ UB                      │
 │   Subotica ●                 │ Oblast: Sport           │
 │   Novi Sad ●                 │ Format: Na ivici        │
 │   Beograd ●                  │ Maksimum: 5.000 RSD     │
 │   Ub ●     Kragujevac ●      │ [ ] Dzoker x3           │
 │   Uzice ●         Nis ●      │ [Zapocni izazov]        │
 │       Pristina ●             ├─────────────────────────┤
 │ Obojene teritorije + legenda │ Misteriozna slika       │
 │                              │ [otkrivene plocice]     │
 │                              │ Bonus sada: 15.000 RSD  │
 │                              │ [Unesi odgovor] [OK]    │
 └──────────────────────────────┴─────────────────────────┘
```

Animacije: rezultat se pojavi, teritorija dobije boju (300–600 ms), novčanice odlaze u indikator banke, nove pločice se otkrivaju (kratka fade animacija). Reduced motion: bez kretanja, samo promena stanja. Nema nepotrebnog čekanja; sve animacije mogu da se preskoče. Posle osmog izazova prikazati mapu, osnovnu zaradu, dodatak džokera, bonus slike, ukupno, broj teritorija sa nagradom i status slike. Ako slika nije pogođena, ostaje forma za pogađanje do ponoći.

## 8. Model baze — izmene i dodaci

Prilagoditi postojećim Prisma modelima i naming konvencijama; ovo su logički nazivi, ne zahtev za dupliranje postojećih tabela. Sve datume dana računati u Europe/Belgrade; vreme čuvati UTC. FK i jedinstvenost sprovesti u bazi, ne samo UI-u.

| Tabela | Ključna polja / ograničenja |
|---|---|
| `map_versions` | id, name, outlineGeoJson JSONB, source, license, attribution, status, createdAt |
| `map_territories` | id, mapVersionId FK, cityName, latitude, longitude, geometry JSONB, displayOrder; unique(mapVersionId, cityName) |
| `daily_sets` | postojeća + mapVersionId, rulesSnapshot JSONB, mysteryImageId; published verzija immutable |
| `daily_territory_challenges` | dailySetId, territoryId, challengeId; unique(dailySetId, territoryId), unique(dailySetId, challengeId); validator isti mapVersion i set |
| `daily_player_state` | id, userId, dailySetId, completedCount, baseEarned, jokerUsedCount, mysterySolvedAt nullable, mysteryBonus, revision; unique(userId,dailySetId) |
| `attempts` | postojeća + jokerMultiplier snapshot (default 1), baseAward, totalAward, territoryId ili FK assignment; postojeći unique(userId,challengeId) i jedan aktivan attempt |
| `mystery_images` | id, originalAssetId, answerLabel, explanation, tileRows, tileCols, revealOrder JSONB, status |
| `mystery_image_aliases` | imageId, normalizedAnswer, originalAnswer; unique(imageId,normalizedAnswer) |
| `mystery_image_tiles` | imageId, tileIndex, assetId; unique(imageId,tileIndex) |
| `mystery_guesses` | id, dailyPlayerStateId, normalizedGuess, isCorrect, completedCountSnapshot, bonusAward, requestId, createdAt; unique(stateId,requestId) |
| `award_events` | id, userId, seasonId, dailySetId, sourceType (CHALLENGE/MYSTERY), sourceId, baseAmount, totalAmount, createdAt; unique(sourceType,sourceId) |
| `banknotes` | postojeća + awardEventId FK, ordinal, denomination; unique(awardEventId,ordinal) |

Ukloniti prethodni unique banknotes.attemptId koji je ograničavao na jednu novčanicu. Ako banknotes već imaju attemptId, zadržati nullable referencu radi kompatibilnosti ili migrirati na awardEventId; bonus nema attemptId. Migrirati stare novčanice u award_events i sačuvati istoriju, bez ponovnog knjiženja. Ukupni iznos award eventa mora biti jednak zbiru njegovih novčanica; proveriti u transakciji i testovima. Dozvoljeni apoeni ostaju 10,20,50,100,200,500,1000,2000,5000. Redovi knjige novčanica append-only.

`daily_player_state` je transakcijski održavana projekcija. Iz attempt i award događaja mora biti moguće rekonstruisati iznose. Podesiva pravila: broj džokera, multiplikator, bonus ladder po completedCount, pragovi boja, konfiguracija slike. Primer snapshot-a:

```json
{
  "jokerLimit": 1,
  "jokerMultiplier": 3,
  "mysteryBonusByCompleted": [20000,17500,15000,12500,10000,7500,5000,2500],
  "guessCooldownSeconds": 5,
  "territoryBands": [
    {"minBasisPoints":0,"color":"#702F35","label":"Bez nagrade"},
    {"minBasisPoints":1,"color":"#AC594D","label":"Nizak rezultat"},
    {"minBasisPoints":4000,"color":"#035072","label":"Dobar rezultat"},
    {"minBasisPoints":8000,"color":"#522871","label":"Odlican rezultat"}
  ]
}
```

Band za pozitivne rezultate ispod 1 basis point primeniti kao pozitivnu kategoriju, odnosno računati poređenjem celih brojeva bez greške zaokruživanja. Nula ima poseban status. TileRows/Cols i redosled uz sliku; dnevni set zaključava referencu. Objavljeni rulesSnapshot ne menjati retroaktivno. Admin može pripremiti buduće dane i mape. Mesečni collectible tiers i slike nastavljaju da dolaze iz baze kao ranije.

## 9. API ugovori

Koristiti postojeći API pattern, autentifikaciju i validaciju Zod. Primeri ruta su predlog, uskladiti sa postojećim endpointima bez dupliranja. Server je jedini autoritet.

| Metod i putanja | Funkcija |
|---|---|
| GET `/api/daily/map` | Datum, map version, javni GeoJSON, teritorije sa statusom i javnim metapodacima, iznosi, džoker, mystery stanje, aktivni attempt |
| POST `/api/attempts/start` | `{challengeId,useJoker,requestId}`; validacija dostupnosti, potrošnja džokera, kreiranje attempta, vraća pitanje/deadline |
| POST `/api/attempts/:id/action` | Postojeće radnje četiri formata; terminalni rezultat uključuje baseAward, totalAward, banknotes, territory status, stateRevision |
| GET `/api/daily/mystery` | Broj pločica, ID-jevi i pozicije otkrivenih, trenutni bonus, broj završenih, solved, cooldown |
| GET `/api/daily/mystery/tiles/:id` | Autorizovan pristup pojedinačnoj otkrivenoj pločici |
| POST `/api/daily/mystery/guess` | `{answer,requestId}`; vraća correct, bonus, solved, revision, dozvoljene pločice; rešenje samo ako je pogođeno |
| GET `/api/daily/summary` | Dnevni rezime i status slike |

Javni DTO ne sme sadržati skriveni scoring config, tačne odgovore, skrivene numeričke vrednosti ili mystery alias-e. GeoJSON može biti cache-ovan po immutable mapVersion (ne sadrži stanje igrača); personalizovano stanje `private, no-store`. Predvideti error kodove DAY_CLOSED, ACTIVE_ATTEMPT, ALREADY_PLAYED, JOKER_UNAVAILABLE, GUESS_TOO_EARLY, GUESS_DURING_ATTEMPT, GUESS_COOLDOWN (429 + Retry-After), ALREADY_SOLVED, INVALID_REQUEST. Duplikat requestId vraća prethodno stanje/rezultat; isti ključ sa različitim payload-om konflikt.

## 10. Transakcije i konkurentnost

Zadržati postojeći globalni redosled zaključavanja i proširiti ga: season → user → daily_player_state → attempt → season_totals (ako se postojeći kod razlikuje, ujednačiti sve write putanje i worker). Serijalizovati start, završetak i mystery guess istog igrača. Ne oslanjati se na frontend za broj pokušaja ili iznos.

**Start:** autentifikacija, otvoren dan, zaključaj stanje, lazy resolve isteka prethodnog pokušaja (po istim pravilima kao worker), validiraj da grad pripada objavljenom setu i nije odigran, nema aktivnog pokušaja, proveri džoker, kreiraj attempt i upiši multiplier snapshot, uvećaj jokerUsedCount samo ako je start uspešan, commit. Retry sa istim ključem ne troši drugi džoker.

**Završetak:** zaključaj, validiraj action/revision/deadline, postojeći scoring algoritam izračuna osnovni apoen, multiplier primeni jednom; kreiraj unique award_event i novčanice (ako iznos > 0), ažuriraj osnovnu dnevnu zaradu, completedCount, ukupnu mesečnu zaradu i collectible projekciju, status attempta; commit. Timeout i abandon koriste isti finalizer. Ako je attempt već terminalan, vrati postojeći rezultat bez ponovnog knjiženja.

**Guess:** zaključaj, proveri dan, completedCount ≥1, nema aktivnog attempta, nije solved, rate limit (idempotentni retry pre rate limit-a). Normalizuj i uporedi sa alias-ima. Promašaj: upiši pokušaj i commit bez finansijskih promena. Pogodak: iz snapshot-a izaberi bonus po completedCount; upiši guess, unique award_event sa sourceId dailyPlayerStateId, novčanice, solvedAt, bonus, mesečne totale; commit. Konkurentni pogodak iz drugog taba ne plaća drugi put. Ako bonus 0, ipak solved. Ne dozvoliti da se guess i start sledećeg izazova utrkuju van zaključavanja; onaj koji prvi dobije transakciju određuje ishod.

Dan se zatvara u lokalnu ponoć, bez makeup-a; timer je najkasnije do kraja dana. Mesečni rollover koristi postojeće snapshot pravilo. Ne dozvoliti retroaktivni bonus. Worker i lazy expiry ne smeju duplirati isplate. Logovi ne sadrže tajne odgovore.

## 11. Admin i data-driven zahtevi

- Map editor/import: spoljni GeoJSON, osam gradova, teritorije, vizuelni preview, validacija pokrivenosti i pinova, licenca; verzionisanje. Ub obavezan za ovaj map preset. Admin može pripremiti novu map verziju bez koda.
- Daily set editor: dodela osam pitanja gradovima, prikaz kategorija/formata, tačno dva pitanja po formatu, validacija maksimalnih nagrada, zakazivanje objave.
- Mystery editor: upload slike, naziv i opis, alias-i, broj redova/kolona, permutacija otkrivanja, preview po procentima, server-side sečenje, validacija kompletnosti; privatne pločice.
- Rules editor: broj i multiplikator džokera, bonus po broju završenih, cooldown, pragovi i boje. Validirati sve pre objave. Objavljen set, geometrije, slika i pravila immutable; za buduće dane koristiti kopiju/verziju. Audit izmene.
- Ne koristiti seed kao jedini način upravljanja sadržajem. Seed je samo demonstracija. Novi dnevni set i mesečni predmeti mogu se objaviti bez promene source koda ili restarta.

## 12. Ekonomija

Standardni maksimum osnovne zarade: 8 × 5.000 = 40.000. Jedan ×3 džoker dodaje do 10.000. Bonus slike do 20.000. Teorijski maksimum 70.000 dnevno, 2.100.000 za 30 dana, 2.170.000 za 31 dan. Ovo nije garantovan rezultat. Ako je osnovna zarada mala, moguće je pogoditi sliku i dobiti bonus. Mesečni pragovi kolekcionarskih predmeta ostaju podesivi u bazi; ne menjati automatski postojeće pragove bez odluke vlasnika proizvoda. Novac je virtuelan, bez realne isplate. Stare tvrdnje o maksimalnih 40.000 dnevno i jednoj novčanici po svakom izazovu važe samo za osnovnu nagradu, ne za ukupan rezultat sa dodacima.

## 13. Testovi i kriterijumi prihvatanja

Unit: formula otkrivanja 0, 499, 500, 5.000, 40.000; monotono otkrivanje; džoker 0/200/2.000/5.000; boje na granicama; bonus za svih osam completedCount; alias transliteracija i netačni odgovori; dekompozicija bonusa u apoene. Geometrija: 8 poligona, Ub prisutan, pinovi unutra, nema preklapanja, unija pokriva obris uz toleranciju.

Integracioni: proizvoljni redosled npr. Ub→Niš→Subotica; ne može ponoviti grad; dva paralelna starta samo jedan uspeva; džoker potrošen samo jednom; rollback starta ne troši džoker; reload/timeout/abandon; retry finalizacije ne duplira note; guess pre prvog i tokom aktivnog attempta odbijen; deset pogrešnih pokušaja uz dozvoljeni interval ne menja bonus; dva paralelna tačna guess-a jedna isplata; tačan guess posle 8. izazova do ponoći; posle ponoći odbijen; privatna neotkrivena pločica nedostupna; mesečni rollover i DST; retroaktivna promena admin pravila odbijena.

E2E (Playwright): desktop i mobile 320px+; pre prvog pitanja vidljiva mapa; klik na pin i teritoriju, pregled oblasti, uključivanje džokera, završetak i povratak na mapu; boja i otkrivanje slike; nastavak bilo kog grada; finalni rezime; pogodi sliku, proveri banku i mesečni zbir; tiles provider nedostupan → GeoJSON fallback; tastatura i reduced motion. Proveriti da browser network payload ne otkriva odgovore ili punu sliku.

Data-driven test: kroz admin ili validirani DB unos pripremiti drugi datum sa drugačijim kategorijama, drugačijom slikom, bonusima, pragovima i map verzijom; objaviti i igrati bez promene koda, builda ili restarta. Proveriti da istorijski dan ostaje isti. Testirati migraciju postojeće banke bez gubitka ili dupliranja novca.

## 14. Redosled implementacije za Codex

1. Pregledaj repo, postojeću specifikaciju i šemu; evidentiraj konflikte i napravi migraciju sa očuvanjem istorije.
2. Implementiraj verzionisane map podatke, validaciju i lokalni seed (stvarni licencirani obris; ako izvor nije dostupan, prijavi blokadu, ne izmišljaj geometriju).
3. Implementiraj dnevni state, slobodan izbor gradova, server-side start i finalizaciju, novu knjigu isplata i džoker.
4. Implementiraj server-side pripremu pločica, guess, bonus i pristup slici.
5. Implementiraj Leaflet tablu, panel grada, misteriju, animacije, rezime, responsive i pristupačnost.
6. Implementiraj admin upravljanje i objavljivanje; seed najmanje dva test dana.
7. Pokreni migracije, typecheck, lint, unit/integration/E2E; ispravi greške. Dokumentuj lokalne komande, potrebne env varijable, izvore map podataka, odluke i preostale blokade. Ne tvrdi da testovi prolaze ako nisu pokrenuti.

## 15. Odluke za potvrdu vlasnika proizvoda

Korisnički potvrđeni zahtevi: APOEN, stvarna Leaflet mapa, Ub, geografski obuhvat sa Kosovom, slobodan izbor gradova, jedan džoker za pitanje, proporcionalno otkrivanje slike, neograničeno pogađanje bez umanjenja zbog promašaja, različit bonus prema broju završenih izazova. Predloženi detalji koje Codex može implementirati kao MVP default bez čekanja: ostalih sedam gradova, Voronoi teritorije, pragovi boja, 80 pločica, konkretna bonus tabela, pet sekundi tehničkog cooldown-a, osnovna zarada bez multiplikatora za otkrivanje, oba bloka dostupna odmah, mogućnost pogađanja do ponoći. Sve relevantne vrednosti konfigurabilne. Ovaj dokument je specifikacija, ne već implementirana mapa, niti uključuje gotov GeoJSON ili proverenu licencu konkretnog izvora.
