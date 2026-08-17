# Volksspelen Scorebord

Een eenvoudige browserapplicatie voor het beheren van teams, volksspelen en scores. De app is bedoeld voor een evenement waarbij meerdere teams verschillende spellen uitvoeren. Scores kunnen tijdens het evenement worden ingevoerd, waarna automatisch een totaalklassement wordt berekend en afgedrukt.

De applicatie werkt volledig in de browser. Er is geen server, database of installatieproces nodig.

## Inhoudsopgave

1. [Mogelijkheden](#mogelijkheden)
2. [Starten](#starten)
3. [Aanbevolen werkwijze](#aanbevolen-werkwijze)
4. [Teams beheren](#teams-beheren)
5. [Spellen beheren](#spellen-beheren)
6. [Scores invoeren](#scores-invoeren)
7. [Resultaten en rangschikking](#resultaten-en-rangschikking)
8. [Backups maken en importeren](#backups-maken-en-importeren)
9. [CSV-formaten](#csv-formaten)
10. [Printen en PDF](#printen-en-pdf)
11. [Lokale opslag en gegevensverlies](#lokale-opslag-en-gegevensverlies)
12. [Bestandsstructuur](#bestandsstructuur)
13. [Technische werking](#technische-werking)
14. [Onderhoud en uitbreiden](#onderhoud-en-uitbreiden)
15. [Problemen oplossen](#problemen-oplossen)

## Mogelijkheden

- Teams toevoegen met teamnummer, naam en categorie.
- Spellen toevoegen als punten- of tijdspel.
- Scores per team en per spel invoeren.
- Een bestaande score bewust overschrijven.
- Scores invoeren met toetsenbordbediening.
- Automatische scorepunten per spel en totaalpunten berekenen.
- Resultaten sorteren op:
  - totaalpunten;
  - teamnummer;
  - categorie.
- Alle teams of alle spellen verwijderen.
- Alle scores resetten met een lokale backup van de vorige scores.
- Een volledige JSON-backup maken.
- Teams of spellen uit een UTF-8 CSV-bestand importeren.
- Een JSON-backup terugzetten.
- Resultaten afdrukken of opslaan als PDF.
- Willekeurige testresultaten genereren.

## Starten

### Snel starten

Open [index.html](index.html) in Microsoft Edge of Google Chrome.

De app kan rechtstreeks als lokaal HTML-bestand worden geopend. Een lokale webserver is niet nodig.

### Eerste keer gebruiken

1. Open de app.
2. Voeg de spellen toe op het tabblad **Spellen**, of importeer `Spelen.csv`.
3. Voeg de teams toe op het tabblad **Teams**, of importeer een teams-CSV.
4. Controleer de volgorde en namen van de spellen en teams.
5. Maak een backup voordat de scores worden ingevoerd.
6. Voer de scores in op het tabblad **Scores**.
7. Bekijk of print het klassement op het tabblad **Resultaten**.

De app onthoudt de gegevens automatisch in de lokale opslag van de browser. Bij een volgende opening op dezelfde computer en in dezelfde browser worden de gegevens opnieuw geladen.

## Aanbevolen werkwijze

Voor een evenement is deze werkwijze het meest betrouwbaar:

1. Maak vooraf een lijst met spellen en teams.
2. Importeer of voeg deze gegevens toe.
3. Maak een eerste backup met **Maak backup**.
4. Controleer of alle teamnummers uniek zijn.
5. Controleer of elk spel het juiste type heeft.
6. Maak tijdens het evenement regelmatig opnieuw een backup.
7. Bewaar de backupbestanden op een tweede locatie, bijvoorbeeld een gedeelde map of USB-stick.
8. Print de resultaten pas nadat de invoer volledig is gecontroleerd.

## Teams beheren

Op het tabblad **Teams** kunnen teams handmatig worden toegevoegd.

### Team toevoegen

Vul de volgende velden in:

- **Team Naam**: de zichtbare naam van het team.
- **Categorie**: `heren`, `dames` of `gemengd`.
- **Team Nummer**: optioneel. Als dit leeg blijft, wordt automatisch het volgende vrije nummer gebruikt.

Een teamnummer moet een positief geheel getal zijn en mag niet al bestaan.

Na toevoegen wordt de lijst op teamnummer gesorteerd. Ontbrekende nummers worden onder de lijst weergegeven, bijvoorbeeld `4, 7-9`.

### Team verwijderen

Met de knop **X** kan één team worden verwijderd. De scores van dat team worden daarbij uit alle spellen verwijderd.

Met **Verwijder alle teams** worden alle teams en alle scores verwijderd. De app vraagt eerst om bevestiging.

## Spellen beheren

Op het tabblad **Spellen** kunnen spellen handmatig worden toegevoegd.

### Spel toevoegen

Vul in:

- **Spel Naam**: de naam die in de tabellen en keuzelijsten verschijnt.
- **Type**:
  - **Punten**: een hogere score is beter.
  - **Tijd**: een lagere tijd is beter.

### Spel verwijderen

Met de knop **X** kan één spel worden verwijderd. De bijbehorende scores worden ook verwijderd.

Met **Verwijder alle spellen** worden alle spellen en alle scores verwijderd. De app vraagt eerst om bevestiging.

De volgorde van de spellen is belangrijk: deze volgorde wordt in de score- en resultatentabellen gebruikt.

## Scores invoeren

Op het tabblad **Scores**:

1. Kies een spel.
2. Vul het teamnummer in.
3. De teamnaam verschijnt ter controle naast het teamnummer.
4. Vul de score in.
5. Kies **Voeg Score Toe**.

De scoretabel toont de scores voor het gekozen spel en vermeldt welke teams nog geen score hebben.

### Punten

Bij een puntenspel wordt een positief geheel getal of nul verwacht. Een hogere score geeft een betere plaats.

### Tijd

Tijden kunnen worden ingevoerd als bijvoorbeeld:

- `90` voor 90 seconden;
- `1.23` voor 1 minuut en 23 seconden;
- `1:23` voor 1 minuut en 23 seconden;
- `1,23` voor 1 minuut en 23 seconden.

De maximale tijd is 3 minuten en 59 seconden. De seconden moeten tussen 0 en 59 liggen.

Intern worden tijden als totaal aantal seconden opgeslagen. In de weergave worden ze getoond als `mm:ss`.

### Score overschrijven

Als voor hetzelfde team en spel al een score bestaat, vraagt de app om bevestiging. Typ `Y` om de bestaande score te overschrijven. Elke andere invoer annuleert de actie.

### Toetsenbordbediening

In de score-invoer kan met `Enter`, `Tab`, pijltjestoetsen of spatie naar het volgende invoerveld worden gegaan. Dit maakt snelle invoer met alleen het toetsenbord mogelijk.

### Scores resetten

Met **Reset Scores** worden alle scores verwijderd, maar blijven teams en spellen bestaan. Voor de reset wordt een backup van de scores in de browser opgeslagen. Deze backup is bedoeld als technische terugvalmogelijkheid; de normale herstelroute is een volledige JSON-backup.

## Resultaten en rangschikking

Het tabblad **Resultaten** toont per team:

- positie;
- teamnummer;
- teamnaam;
- categorie;
- de ruwe score per spel;
- de toegekende punten per spel;
- het totaal.

### Punten per spel

Per spel worden alleen teams met een score gerangschikt.

- Bij **Punten** staat de hoogste score bovenaan.
- Bij **Tijd** staat de laagste tijd bovenaan.

De eerste plaats krijgt een aantal punten gelijk aan het aantal teams. De volgende plaatsen krijgen aflopend punten. Teams zonder score krijgen voor dat spel nul punten.

Bij gelijke scores krijgen teams hetzelfde aantal punten. De daaropvolgende scoreplaats wordt bepaald op basis van de positie in de gesorteerde lijst.

### Sorteren

De resultatentabel kan worden gesorteerd op:

- **Punten (hoog naar laag)**: hoogste totaalscore eerst.
- **Teamnummer (laag naar hoog)**: oplopende teamnummers.
- **Categorie**: heren/gemengd eerst, daarna dames; binnen de groepen staan de hoogste totaalscores eerst.

De positie zelf blijft gebaseerd op het totale aantal punten, ongeacht de gekozen weergavesortering.

### Willekeurige resultaten

Met **Genereer willekeurige uitslagen** kunnen testresultaten worden gemaakt. Dit is handig om de tabel en printweergave vooraf te controleren.

Als er al scores bestaan, vraagt de app eerst om bevestiging. De gegenereerde scores overschrijven de bestaande scores.

Gebruik deze functie niet tijdens een echt evenement, tenzij de bestaande scores bewust mogen worden vervangen.

## Backups maken en importeren

### JSON-backup maken

Klik op **Maak backup**. De app downloadt een bestand met een naam zoals:

```text
VS_scores_backup_2026-08-17_22-55-59.json
```

Een JSON-backup bevat teams, spellen en scores. Het is de aanbevolen manier om de volledige toestand van de app te bewaren.

### Importwaarschuwing

Voor iedere import vraagt de app om bevestiging:

- een CSV-import vervangt de huidige gegevens en wist de huidige scores;
- een JSON-import vervangt de huidige gegevens door de gegevens uit de backup.

Bij annuleren blijft de huidige toestand ongewijzigd.

Na een geslaagde import toont de app een statusmelding, bijvoorbeeld:

- `12 spellen geimporteerd`;
- `96 teams geimporteerd`;
- `Backup van 17-08-2026 22:55:59 geimporteerd (96 teams, 12 spellen)`.

### JSON-formaat

Een volledige backup heeft deze structuur:

```json
{
  "teams": [
    {
      "name": "Team 1",
      "category": "gemengd",
      "number": 1
    }
  ],
  "games": [
    {
      "name": "Jonasspel",
      "type": "Punten"
    },
    {
      "name": "Letterspel",
      "type": "Tijd"
    }
  ],
  "scores": {
    "0": {
      "1": 85
    },
    "1": {
      "1": 83
    }
  }
}
```

Een JSON-import verwacht de velden `teams`, `games` en `scores`. Gebruik bij voorkeur een backup die door de app zelf is gemaakt.

## CSV-formaten

CSV-import gebruikt UTF-8 en accepteert komma's of puntkomma's als scheidingsteken. Lege regels worden genegeerd. Waarden mogen tussen dubbele aanhalingstekens staan.

### Spellen-CSV

De vaste spellen-CSV kan er als volgt uitzien:

```csv
Spelnummer;Spelnaam;Type
1;Jonasspel;punten
2;Survivalbaan;punten
3;Letterspel;tijd
4;Voetbalbekerspel;punten
```

Ondersteunde headers zijn onder andere:

- `Spelnaam`, `Naam` of `Name` voor de spelnaam;
- `Type` voor het speltype.

`Spelnummer` wordt geaccepteerd maar niet gebruikt voor de interne indexering. De rijvolgorde in het CSV-bestand bepaalt de volgorde van de spellen in de app.

De speltypes `punten`, `Punten`, `tijd`, `Tijd` en `time` worden herkend. Andere types worden niet geïmporteerd.

Een spellen-CSV importeert alleen spellen en wist de huidige scores.

### Teams-CSV met header

Een teams-CSV kan bijvoorbeeld zo zijn opgebouwd:

```csv
number,name,category
1,Team 1,gemengd
2,Team 2,dames
3,Team 3,heren
```

Nederlandse header-aliassen worden ook ondersteund:

```csv
nummer;naam;samenstelling
1;Team 1;gemengd
2;Team 2;dames
3;Team 3;heren
```

Voor het teamnummer worden `number` en `nummer` ondersteund. Voor de naam zijn `name` en `naam` beschikbaar. Voor de categorie zijn `category` en `samenstelling` beschikbaar.

### Teams-CSV zonder header

Een team-CSV zonder header gebruikt drie kolommen in deze volgorde:

```csv
1;Team 1;gemengd
2;Team 2;dames
3;Team 3;heren
```

Het eerste veld moet een nummer zijn. Rijen met een ongeldig teamnummer of lege naam worden overgeslagen.

Een teams-CSV importeert alleen teams en wist de huidige scores.

## Printen en PDF

Ga naar **Resultaten** en klik op **Print**.

In de printdialoog:

1. Kies de afdrukstand **Liggend**.
2. Zet **Achtergrondillustraties** aan.
3. Kies eventueel **Opslaan als PDF**.

De kleurvlakken per spel zijn onderdeel van de resultatentabel. Zonder de optie **Achtergrondillustraties** kunnen deze achtergrondkleuren in de afdruk ontbreken.

De printweergave verbergt de bedieningselementen en print alleen de resultaten. De schaal wordt door de browser en de printdialoog bepaald.

## Lokale opslag en gegevensverlies

De app gebruikt de `localStorage` van de browser voor drie onderdelen:

- `teams`;
- `games`;
- `scores`.

Dit betekent:

- gegevens zijn gekoppeld aan de gebruikte browser en computer;
- een andere browser heeft niet automatisch dezelfde gegevens;
- privé/incognito-modus kan gegevens na het sluiten verwijderen;
- het wissen van browsergegevens kan de appgegevens verwijderen;
- de app synchroniseert niet automatisch met OneDrive of een server.

Maak daarom regelmatig een JSON-backup. Een backupbestand is de belangrijkste bescherming tegen verlies van scores.

## Bestandsstructuur

| Bestand | Functie |
|---|---|
| `index.html` | De pagina-opbouw, tabbladen, formulieren, knoppen en de verwijzing naar styles en scripts. |
| `script.js` | Alle logica voor opslag, teams, spellen, scores, resultaten, import, export en printen. |
| `style.css` | De visuele opmaak van de app, tabbladen, tabellen, knoppen, statusmeldingen en printweergave. |
| `logo.png` | Logo dat in de header en bij de resultaten wordt gebruikt. |
| `logo.ico` | Favicon van de webpagina. |
| `README.md` | Deze gebruikers- en technische documentatie. |

## Technische werking

### Initialisatie

Bij het laden van `script.js` worden de gegevens uit `localStorage` geladen. Daarna worden de teams, spellen, scoretabel en resultaten opgebouwd.

De app kiest automatisch een tabblad:

- geen spellen: tabblad **Spellen**;
- wel spellen maar geen teams: tabblad **Teams**;
- teams en spellen aanwezig: tabblad **Scores**.

### Belangrijkste gegevensstructuren

```javascript
teams = [
  { name: 'Team 1', category: 'gemengd', number: 1 }
];

games = [
  { name: 'Jonasspel', type: 'Punten' }
];

scores = {
  0: {
    1: 85
  }
};
```

De sleutel `0` in `scores` verwijst naar het eerste spel in `games`. De sleutel `1` verwijst naar teamnummer 1.

### Belangrijkste functies in `script.js`

| Functie | Doel |
|---|---|
| `loadData()` | Leest teams, spellen en scores uit `localStorage`. |
| `saveData()` | Schrijft teams, spellen en scores naar `localStorage`. |
| `switchTab()` | Wisselt tussen Teams, Spellen, Scores en Resultaten. |
| `renderTeams()` | Bouwt de teamtabel opnieuw op. |
| `addTeam()` / `removeTeam()` | Voegt teams toe of verwijdert teams. |
| `renderGames()` | Bouwt de spellentabel en de spelkeuzelijst opnieuw op. |
| `addGame()` / `removeGame()` | Voegt spellen toe of verwijdert spellen. |
| `addScore()` | Controleert en verwerkt nieuwe scores. |
| `updateResults()` | Berekent en toont het klassement. |
| `downloadData()` | Maakt een JSON-backup en downloadt die. |
| `uploadData()` | Importeert een JSON- of CSV-bestand. |
| `normalizeCategory()` | Normaliseert teamcategorieën. |
| `normalizeGameType()` | Normaliseert speltypes uit CSV. |
| `formatSecondsToMinutes()` | Zet seconden om naar `mm:ss`. |

### Externe afhankelijkheid

Voor CSV-parsing gebruikt de app [PapaParse](https://www.papaparse.com/) via jsDelivr:

```html
<script src="https://cdn.jsdelivr.net/npm/papaparse@5.4.1/papaparse.min.js"></script>
```

Daarom is internettoegang nodig wanneer de app voor het eerst wordt geopend in een omgeving waar de CDN-versie nog niet beschikbaar is. JSON-functionaliteit, scoreberekening en de rest van de app gebruiken geen externe JavaScript-bibliotheken.

## Onderhoud en uitbreiden

### Nieuwe velden toevoegen

Als een nieuw team- of spelveld nodig is, moet dit doorgaans in meerdere onderdelen worden aangepast:

1. het formulier in `index.html`;
2. de gegevensstructuur in `script.js`;
3. de renderfunctie voor de tabel;
4. JSON-import en JSON-export;
5. eventueel de CSV-import;
6. `README.md`.

### Nieuwe speltypes

Bij het toevoegen van een nieuw speltype moet minimaal worden gekeken naar:

- de opties in `gameTypeSelect`;
- de validatie in `normalizeGameType()`;
- de scorevalidatie in `actuallyAddScore()`;
- de rangschikking in `updateResults()`;
- de labels in de score- en resultatentabellen;
- de CSV-documentatie.

### Wijzigingen testen

Na wijzigingen aan JavaScript kan de syntax worden gecontroleerd met:

```powershell
node --check .\script.js
```

Open daarna de app opnieuw in de browser en test minimaal:

- een team toevoegen en verwijderen;
- een spel van elk type toevoegen;
- een score invoeren en overschrijven;
- een JSON-backup maken en terugzetten;
- een teams-CSV importeren;
- een spellen-CSV importeren;
- resultaten sorteren en printen.

## Problemen oplossen

### De app toont oude gegevens

De gegevens komen uit `localStorage`. Gebruik een JSON-backup om de gewenste toestand terug te zetten. Als de browsergegevens zijn gewist, kan alleen een eerder gemaakte backup de gegevens herstellen.

### Een import lijkt niets te doen

Controleer:

- of het bestand eindigt op `.json` of `.csv`;
- of de importwaarschuwing is bevestigd;
- of het CSV-bestand UTF-8 is opgeslagen;
- of de headers overeenkomen met een ondersteund formaat;
- of de eerste kolom van een headerloze teams-CSV een nummer bevat.

### De kleuren ontbreken op papier

Zet in de printdialoog **Achtergrondillustraties** aan. Kies ook **Liggend** voor de resultatentabel.

### De CSV bevat vreemde tekens

Sla het CSV-bestand op als UTF-8. De app leest geïmporteerde bestanden expliciet als UTF-8. Controleer bij programma's zoals Excel dat niet per ongeluk een andere tekencodering wordt gebruikt.

### Een tijd wordt afgekeurd

Gebruik een formaat zoals `90`, `1.23`, `1:23` of `1,23`. De app accepteert maximaal 3 minuten en 59 seconden en maximaal twee cijfers voor de seconden.

### De browserwaarschuwing verschijnt

De app is vooral getest in Microsoft Edge en Google Chrome. In andere browsers kan de printweergave of lokale opslag anders werken.

## Licentie en projectcontext

Dit project is een lokale applicatie voor het organiseren en verwerken van scores bij volksspelen. Raadpleeg de projectmap voor eventuele aanvullende afspraken of documentatie.
