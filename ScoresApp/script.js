// === 1. Globale variabelen en data laden ===
let teams = [];
let games = [];
let scores = {};
let scoresBackup = {};
let disqualifications = {};
let editingTeamNumber = null;
let editingGameIndex = null;

loadData();

// === 2. Data opslag en laden ===

/**
 * Slaat teams, games en scores op in localStorage.
 */
function saveData() {
  localStorage.setItem('teams', JSON.stringify(teams));
  localStorage.setItem('games', JSON.stringify(games));
  localStorage.setItem('scores', JSON.stringify(scores));
  localStorage.setItem('disqualifications', JSON.stringify(disqualifications));
}

/**
 * Laadt teams, games en scores uit localStorage.
 */
function loadData() {
  const teamsData = localStorage.getItem('teams');
  const gamesData = localStorage.getItem('games');
  const scoresData = localStorage.getItem('scores');
  const disqualificationsData = localStorage.getItem('disqualifications');

  if (teamsData) teams = JSON.parse(teamsData);
  if (gamesData) games = JSON.parse(gamesData);
  if (scoresData) scores = JSON.parse(scoresData);
  if (disqualificationsData) disqualifications = JSON.parse(disqualificationsData);
}

// === 3. Tab functionaliteit ===

/**
 * Wisselt tussen tabbladen en markeert de actieve tab.
 * Voert extra updates uit bij bepaalde tabs.
 */
function switchTab(event, tabName) {
  document.querySelectorAll('.tabcontent').forEach(tc => tc.style.display = 'none');
  document.getElementById(tabName).style.display = 'block';
  document.querySelectorAll('.tablinks').forEach(tl => tl.classList.remove('active'));

  if (event && event.currentTarget) {
    event.currentTarget.classList.add('active');
  } else {
    const tabBtn = Array.from(document.querySelectorAll('.tablinks')).find(btn =>
      btn.getAttribute('onclick')?.includes(tabName)
    );
    if (tabBtn) tabBtn.classList.add('active');
  }

  if (tabName === 'resultsTab') updateResults();
  if (tabName === 'scoresTab') {
    updateScoreLabel();
    updateScoreTable();
    resetScoreInput();
    // Maak de teamnaam display leeg als het tabblad verandert
    document.getElementById('scoreTeamNameDisplay').textContent = '';
  }
}

// === 4. Teams toevoegen en beheren ===

const teamNameInput = document.getElementById('teamNameInput');
const teamCategorySelect = document.getElementById('teamCategorySelect');
const teamNumberInput = document.getElementById('teamNumberInput');
const addTeamBtn = document.getElementById('addTeamBtn');
const cancelEditTeamBtn = document.getElementById('cancelEditTeamBtn');

/**
 * Toont het overzicht van alle teams in een tabel.
 */
function renderTeams() {
  const container = document.getElementById('teamsList');
  if (teams.length === 0) {
    container.innerHTML = '<p>Geen teams toegevoegd.</p>';
    return;
  }

  // Zoek ontbrekende teamnummers
  const numbers = teams.map(t => t.number).sort((a, b) => a - b);
  let missing = [];
  if (numbers.length > 0) {
    for (let i = numbers[0]; i <= numbers[numbers.length - 1]; i++) {
      if (!numbers.includes(i)) missing.push(i);
    }
  }
  let summaryHtml = '';
  if (missing.length > 0) {
    const rangeString = formatNumberRanges(missing);
    summaryHtml = `<div class="score-summary">Ontbrekende teamnummers: ${rangeString}</div>`;
  }

  let tableHtml = '<table class="main-table"><thead><tr><th>Nr</th><th>Naam</th><th>Categorie</th><th>Bewerk</th><th>Verwijder</th></tr></thead><tbody>';
  teams.forEach(team => {
    tableHtml += `<tr><td>${team.number}</td><td>${team.name}</td><td>${team.category}</td><td><button onclick="editTeam(${team.number})">Bewerk</button></td><td><button onclick="removeTeam(${team.number})">X</button></td></tr>`;
  });
  tableHtml += '</tbody></table>';

  container.innerHTML = summaryHtml + tableHtml;
}

/**
 * Voegt een nieuw team toe op basis van de invoervelden.
 */
function addTeam() {
  const naam = teamNameInput.value.trim();
  const cat = teamCategorySelect.value;
  let num = teamNumberInput.value.trim();

  if (!naam) {
    alert('Vul een teamnaam in.');
    teamNameInput.focus();
    return;
  }

  // Automatisch teamnummer toewijzen als leeg (niet tijdens bewerken)
  if (num === '') {
    if (editingTeamNumber !== null) {
      num = editingTeamNumber;
    } else {
      let maxNum = teams.reduce((max, t) => t.number > max ? t.number : max, 0);
      num = maxNum + 1;
    }
  } else {
    num = Number(num);
    if (!Number.isInteger(num) || num <= 0) {
      alert('Vul een geldig positief teamnummer in.');
      teamNumberInput.focus();
      return;
    }
  }

  if (teams.some(t => t.number === num && t.number !== editingTeamNumber)) {
    alert('Teamnummer bestaat al. Kies een ander nummer.');
    teamNumberInput.focus();
    return;
  }

  if (editingTeamNumber !== null) {
    // Bestaand team bijwerken (eventueel met nieuw nummer)
    teams = teams.filter(t => t.number !== editingTeamNumber);
    if (num !== editingTeamNumber) {
      Object.keys(scores).forEach(gameIndex => {
        if (scores[gameIndex] && scores[gameIndex][editingTeamNumber] !== undefined) {
          scores[gameIndex][num] = scores[gameIndex][editingTeamNumber];
          delete scores[gameIndex][editingTeamNumber];
        }
      });
    }
    cancelEditTeam();
  }

  teams.push({ name: naam, category: cat, number: num });
  teams.sort((a, b) => a.number - b.number);
  teamNameInput.value = '';
  teamNumberInput.value = '';
  teamNameInput.focus();
  renderTeams();
  renderGames();
  updateScoreTable();
  saveData();
}

/**
 * Vult het formulier met de gegevens van een bestaand team zodat het bewerkt kan worden.
 * @param {number} number - Het teamnummer dat bewerkt moet worden.
 */
function editTeam(number) {
  const team = teams.find(t => t.number === number);
  if (!team) return;

  editingTeamNumber = number;
  teamNameInput.value = team.name;
  teamCategorySelect.value = team.category;
  teamNumberInput.value = team.number;
  addTeamBtn.textContent = 'Wijzig Team';
  cancelEditTeamBtn.style.display = '';
  teamNameInput.focus();
}

/**
 * Annuleert het bewerken van een team en herstelt het formulier.
 */
function cancelEditTeam() {
  editingTeamNumber = null;
  teamNameInput.value = '';
  teamNumberInput.value = '';
  teamCategorySelect.selectedIndex = 0;
  addTeamBtn.textContent = 'Voeg Team Toe';
  cancelEditTeamBtn.style.display = 'none';
}

/**
 * Verwijdert een team en bijbehorende scores.
 * @param {number} number - Het teamnummer dat verwijderd moet worden.
 */
function removeTeam(number) {
  teams = teams.filter(t => t.number !== number);
  Object.keys(scores).forEach(gameIndex => {
    if (scores[gameIndex]) delete scores[gameIndex][number];
  });
  Object.keys(disqualifications).forEach(gameIndex => {
    if (disqualifications[gameIndex]) delete disqualifications[gameIndex][number];
  });
  if (editingTeamNumber === number) cancelEditTeam();
  renderTeams();
  renderGames();
  updateScoreTable();
  saveData();
}

// Eventlisteners voor team toevoegen
addTeamBtn.addEventListener('click', addTeam);
cancelEditTeamBtn.addEventListener('click', cancelEditTeam);
teamNameInput.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); addTeam(); } });
teamNumberInput.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); addTeam(); } });

// === 5. Spellen toevoegen en beheren ===

const gameNameInput = document.getElementById('gameNameInput');
const gameTypeSelect = document.getElementById('gameTypeSelect');
const gameNumberInput = document.getElementById('gameNumberInput');
const addGameBtn = document.getElementById('addGameBtn');
const cancelEditGameBtn = document.getElementById('cancelEditGameBtn');

/**
 * Toont het overzicht van alle spellen en vult de dropdown voor score-invoer.
 */
function renderGames() {
  const container = document.getElementById('gameList');
  if (!container) return;

  // Bouw tabel met spellen
  let html = '<table class="main-table"><thead><tr><th>Nr</th><th>Naam</th><th>Type</th><th>Bewerk</th><th>Verwijder</th></tr></thead><tbody>';
  games.forEach((game, index) => {
    if (!game) return;
    html += `<tr>
      <td>${index + 1}</td>
      <td>${game.name}</td>
      <td>${game.type}</td>
      <td><button onclick="editGame(${index})">Bewerk</button></td>
      <td><button onclick="if(confirm('Spel &quot;${game.name}&quot; verwijderen?')) removeGame(${index})">X</button></td>
    </tr>`;
  });
  html += '</tbody></table>';
  container.innerHTML = html;

  // Vul dropdown voor score invoer
  const select = document.getElementById('selectGame');
  select.innerHTML = '';
  games.forEach((game, idx) => {
    if (!game) return;
    const opt = document.createElement('option');
    opt.value = idx;
    opt.textContent = `${idx + 1}. ${game.name} (${game.type})`;
    select.appendChild(opt);
  });

  updateScoreLabel();
}

/**
 * Voegt een nieuw spel toe op basis van de invoervelden, of werkt een bestaand spel bij.
 */
function addGame() {
  const naam = gameNameInput.value.trim();
  const type = gameTypeSelect.value;
  const rawNum = gameNumberInput.value.trim();

  if (!naam) {
    alert('Vul een spelnaam in.');
    return;
  }

  let targetIndex;
  if (rawNum === '') {
    if (editingGameIndex !== null) {
      targetIndex = editingGameIndex;
    } else {
      // Zoek eerste vrije index
      targetIndex = games.findIndex(g => g === undefined);
      if (targetIndex === -1) targetIndex = games.length;
    }
  } else {
    const num = Number(rawNum);
    if (!Number.isInteger(num) || num <= 0) {
      alert('Vul een geldig positief spelnummer in.');
      gameNumberInput.focus();
      return;
    }
    targetIndex = num - 1;
  }

  const isMove = editingGameIndex !== null && targetIndex !== editingGameIndex;
  const occupiedBySomeoneElse = games[targetIndex] !== undefined && targetIndex !== editingGameIndex;
  if (occupiedBySomeoneElse) {
    if (!confirm(`Spelnummer ${targetIndex + 1} bestaat al ("${games[targetIndex].name}"). Overschrijven?`)) {
      return;
    }
  }

  if (editingGameIndex !== null) {
    if (isMove) {
      scores[targetIndex] = scores[editingGameIndex];
      delete scores[editingGameIndex];
      delete games[editingGameIndex];
    }
    cancelEditGame();
  }

  games[targetIndex] = { name: naam, type };

  gameNameInput.value = '';
  gameNumberInput.value = '';
  gameNameInput.focus();
  renderGames();
  updateScoreTable();
  saveData?.();
}

addGameBtn.addEventListener('click', addGame);
cancelEditGameBtn.addEventListener('click', cancelEditGame);
gameNameInput.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); addGame(); } });

/**
 * Vult het formulier met de gegevens van een bestaand spel zodat het bewerkt kan worden.
 * @param {number} index - Het spelindex dat bewerkt moet worden.
 */
function editGame(index) {
  const game = games[index];
  if (!game) return;

  editingGameIndex = index;
  gameNameInput.value = game.name;
  gameTypeSelect.value = game.type;
  gameNumberInput.value = index + 1;
  addGameBtn.textContent = 'Wijzig Spel';
  cancelEditGameBtn.style.display = '';
  gameNameInput.focus();
}

/**
 * Annuleert het bewerken van een spel en herstelt het formulier.
 */
function cancelEditGame() {
  editingGameIndex = null;
  gameNameInput.value = '';
  gameNumberInput.value = '';
  gameTypeSelect.selectedIndex = 0;
  addGameBtn.textContent = 'Voeg Spel Toe';
  cancelEditGameBtn.style.display = 'none';
}

/**
 * Verwijdert een spel en bijbehorende scores.
 * @param {number} index - Het spelindex dat verwijderd moet worden.
 */
function removeGame(index) {
  if (index >= 0 && index < games.length) {
    delete games[index];
    delete scores[index];
    delete disqualifications[index];
    if (editingGameIndex === index) cancelEditGame();
    renderGames();
    updateScoreTable();
    saveData?.();
  }
}

// === 6. Score invoer en tabel ===

const selectGame = document.getElementById('selectGame');
const scoreTeamNumber = document.getElementById('scoreTeamNumber');
const scoreInput = document.getElementById('scoreInput');
const scoreAddBtn = document.getElementById('scoreAddBtn');
const disqualifyBtn = document.getElementById('disqualifyBtn');
const scoreLabelSpan = document.getElementById('scoreLabel');

selectGame.addEventListener('change', () => {
  updateScoreLabel();
  updateScoreTable();
  resetScoreInput();
  // Maak de teamnaam display leeg als het spel verandert
  document.getElementById('scoreTeamNameDisplay').textContent = '';
});

/**
 * Past het score label aan op basis van het gekozen speltype.
 */
function updateScoreLabel() {
  const gameIndex = Number(selectGame.value);
  if (isNaN(gameIndex) || !games[gameIndex]) {
    scoreInput.disabled = true;
    scoreAddBtn.disabled = true;
    disqualifyBtn.disabled = true;
    scoreLabelSpan.textContent = 'punten';
    return;
  }
  scoreInput.disabled = false;
  scoreAddBtn.disabled = false;
  disqualifyBtn.disabled = false;
  scoreLabelSpan.textContent = games[gameIndex].type === 'Tijd' ? 'tijd (bijv. 1.23)' : 'punten';
}

/**
 * Reset de invoervelden voor score invoer.
 */
function resetScoreInput() {
  scoreTeamNumber.value = '';
  scoreInput.value = '';
  scoreTeamNumber.focus();
}

/**
 * Controleert of een team gediskwalificeerd is voor een bepaald spel.
 */
function isDisqualified(gameIndex, teamNr) {
  return !!(disqualifications[gameIndex] && disqualifications[gameIndex][teamNr]);
}

/**
 * Bouwt en toont de scoretabel voor het geselecteerde spel.
 */
function updateScoreTable() {
  const gameIndex = Number(selectGame.value);
  const container = document.getElementById('scoreTableContainer');
  if (isNaN(gameIndex) || !games[gameIndex]) {
    container.innerHTML = '<p>Kies een spel om scores in te voeren.</p>';
    return;
  }
  const gscores = scores[gameIndex] || {};
  if (teams.length === 0) {
    container.innerHTML = '<p>Geen teams toegevoegd.</p>';
    return;
  }

  // Teams met en zonder score
  const teamsWithScore = teams.filter(t => gscores[t.number] !== undefined && gscores[t.number] !== null && gscores[t.number] !== '');
  const teamsWithoutScore = teams.filter(t => gscores[t.number] === undefined || gscores[t.number] === null || gscores[t.number] === '');

  if (teamsWithScore.length === 0) {
    container.innerHTML = '<p>Nog geen scores ingevoerd.</p>';
  } else {
    let html = '<table class="main-table"><thead><tr><th>Team Nr</th><th>Naam</th><th>Categorie</th><th>Score</th></tr></thead><tbody>';
    teamsWithScore.forEach(t => {
      const scoreDisplay = isDisqualified(gameIndex, t.number)
        ? 'Gediskwalificeerd'
        : (games[gameIndex].type === 'Tijd' ? formatSecondsToMinutes(gscores[t.number]) : gscores[t.number]);
      html += `<tr><td>${t.number}</td><td>${t.name}</td><td>${t.category}</td><td>${scoreDisplay}</td></tr>`;
    });
    html += '</tbody></table>';
    container.innerHTML = html;
  }

  // Samenvatting van teams zonder score
  if (teamsWithoutScore.length > 0) {
    const numbers = teamsWithoutScore.map(t => t.number);
    const rangeString = formatNumberRanges(numbers);
    const summary = `<div class="score-summary">Nog geen score voor team(s): ${rangeString}</div>`;
    container.innerHTML += summary;
  }
}

/**
 * Voegt een score toe voor het geselecteerde team en spel.
 */
function addScore() {
  const gameIndex = Number(selectGame.value);
  if (isNaN(gameIndex) || !games[gameIndex]) return;

  const teamNr = Number(scoreTeamNumber.value);
  if (!teams.some(t => t.number === teamNr)) {
    alert('Teamnummer bestaat niet.');
    scoreTeamNumber.focus();
    return;
  }

  // Check voor bestaande score
  if (
    scores[gameIndex] &&
    scores[gameIndex][teamNr] !== undefined &&
    scores[gameIndex][teamNr] !== null &&
    scores[gameIndex][teamNr] !== ''
  ) {
    const answer = prompt(
      'Voor dit team is al een score ingevoerd voor dit spel.\nTyp "Y" om te overschrijven, of iets anders om te annuleren.'
    );
    if (!answer || answer.toLowerCase() !== 'y') {
      scoreTeamNumber.focus();
      return;
    }
  }

  actuallyAddScore(gameIndex, teamNr);
}

/**
 * Voegt daadwerkelijk de score toe na validatie.
 */
function actuallyAddScore(gameIndex, teamNr) {
  const rawScore = scoreInput.value.trim();
  if (rawScore === '') {
    alert('Voer een score in.');
    scoreInput.focus();
    return;
  }

  let valScore;
  if (games[gameIndex].type === 'Tijd') {
    // Tijd omzetten naar seconden
    const tijdStr = rawScore.replace(',', '.').replace(':', '.');
    const parts = tijdStr.split('.');

    if (parts.length > 2) {
      alert('Voer een geldige tijd in (bijv. 1.23 of 90).');
      scoreInput.focus();
      return;
    }

    let minuten = 0;
    let seconden = 0;

    if (parts.length === 2) {
      // Formaat: minuten.seconden
      minuten = parseInt(parts[0], 10);
      if (parts[1].length > 2) {
        alert('Seconden mogen maximaal 2 cijfers zijn.');
        scoreInput.focus();
        return;
      }
      seconden = parseInt(parts[1], 10);
      if (isNaN(seconden) || seconden < 0 || seconden > 59) {
        alert('Seconden moeten tussen 0 en 59 liggen.');
        scoreInput.focus();
        return;
      }
    } else if (parts.length === 1) {
      // Alleen seconden opgegeven
      const totaalSeconden = parseInt(parts[0], 10);
      if (isNaN(totaalSeconden) || totaalSeconden < 0 || totaalSeconden >= 240) {
        alert('Voer een geldig aantal seconden in (maximaal 239 seconden, oftewel 3:59).');
        scoreInput.focus();
        return;
      }
      minuten = Math.floor(totaalSeconden / 60);
      seconden = totaalSeconden % 60;
    }

    // Maximaal 3 minuten
    if (isNaN(minuten) || minuten < 0 || minuten > 3) {
      alert('Minuten moeten een positief getal zijn, maar lager of gelijk aan 3.');
      scoreInput.focus();
      return;
    }

    valScore = minuten * 60 + seconden;
  } else {
    valScore = parseInt(rawScore, 10);
    if (isNaN(valScore) || valScore < 0) {
      alert('Voer een geldig positief aantal punten in.');
      scoreInput.focus();
      return;
    }
  }

  if (!scores[gameIndex]) scores[gameIndex] = {};
  scores[gameIndex][teamNr] = valScore;
  if (disqualifications[gameIndex]) delete disqualifications[gameIndex][teamNr];

  updateScoreTable();
  resetScoreInput();
  scoreTeamNumber.focus();
  saveData();
  updateResults();
}

// Eventlistener voor score toevoegen
scoreAddBtn.addEventListener('click', addScore);

/**
 * Diskwalificeert het geselecteerde team voor het gekozen spel.
 * Levert altijd 0 punten op, ongeacht de (sentinel) score die getoond wordt.
 */
function disqualifyTeam() {
  const gameIndex = Number(selectGame.value);
  if (isNaN(gameIndex) || !games[gameIndex]) return;

  const teamNr = Number(scoreTeamNumber.value);
  if (!teams.some(t => t.number === teamNr)) {
    alert('Teamnummer bestaat niet.');
    scoreTeamNumber.focus();
    return;
  }

  if (
    scores[gameIndex] &&
    scores[gameIndex][teamNr] !== undefined &&
    scores[gameIndex][teamNr] !== null &&
    scores[gameIndex][teamNr] !== '' &&
    !confirm('Voor dit team is al een score ingevoerd voor dit spel.\nWeet je zeker dat je dit team wilt diskwalificeren?')
  ) {
    scoreTeamNumber.focus();
    return;
  }

  if (!scores[gameIndex]) scores[gameIndex] = {};
  // Sentinel score: 0:00 bij Tijd, -1 bij Punten, zodat een echte 0-score altijd hoger eindigt
  scores[gameIndex][teamNr] = games[gameIndex].type === 'Tijd' ? 0 : -1;
  if (!disqualifications[gameIndex]) disqualifications[gameIndex] = {};
  disqualifications[gameIndex][teamNr] = true;

  updateScoreTable();
  resetScoreInput();
  scoreTeamNumber.focus();
  saveData();
  updateResults();
}

disqualifyBtn.addEventListener('click', disqualifyTeam);

// === 7. Score reset functionaliteit ===

const resetScoresBtn = document.getElementById('resetScoresBtn');

/**
 * Genereert een timestamp string voor backups.
 */
function getCurrentTimestamp() {
  const now = new Date();
  const pad = n => n.toString().padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(now.getHours())}-${pad(now.getMinutes())}-${pad(now.getSeconds())}`;
}

resetScoresBtn.addEventListener('click', () => {
  if (confirm('Weet je zeker dat je alle scores van alle spellen en alle teams wilt resetten? Dit kan niet ongedaan gemaakt worden.')) {
    scoresBackup = scores;
    const timestamp = getCurrentTimestamp();
    localStorage.setItem(`scoresBackup_${timestamp}`, JSON.stringify(scoresBackup));
    scores = {};
    disqualifications = {};
    updateScoreTable();
    saveData();
    alert('Alle scores zijn gereset.');
  }
});

// === 8. Enter-toets gedrag bij invoervelden ===

/**
 * Bij Enter/Tab/Arrow in teamnummer: focus naar score input en toon teamnaam.
 */
scoreTeamNumber.addEventListener('keydown', e => {
  if (e.key === 'Enter' || e.key === 'Tab' || e.key === 'ArrowDown' || e.key === 'ArrowRight' || e.key === ' ') {
    e.preventDefault();
    if (scoreTeamNumber.value.trim() === '') {
      alert('Voer een teamnummer in.');
      scoreTeamNumber.focus();
      return;
    }
    const team = teams.find(t => t.number === Number(scoreTeamNumber.value.trim()));
    document.getElementById('scoreTeamNameDisplay').textContent = team ? team.name : '';
    scoreInput.focus();
  }
});

/**
 * Bij Enter/Tab/Arrow in score input: voeg score toe.
 */
scoreInput.addEventListener('keydown', e => {
  if (e.key === 'Enter' || e.key === 'Tab' || e.key === 'ArrowDown' || e.key === 'ArrowRight' || e.key === ' ') {
    e.preventDefault();
    addScore();
  }
});

// === 9. Resultaten tonen en sorteren ===

const sortResultsSelect = document.getElementById('sortResultsSelect');

/**
 * Bouwt en toont de resultaten tabel op basis van alle scores.
 */
function updateResults() {
  const resultsDiv = document.getElementById('results');
  if (teams.length === 0) {
    resultsDiv.innerHTML = '<p>Geen teams toegevoegd.</p>';
    return;
  }
  if (games.length === 0) {
    resultsDiv.innerHTML = '<p>Geen spellen toegevoegd.</p>';
    return;
  }

  const aantalTeams = teams.length;
  let puntenTotaal = {};
  let puntenPerSpel = [];
  teams.forEach(t => puntenTotaal[t.number] = 0);

  let ruweScoresPerSpel = [];

  games.forEach((game, gIndex) => {
    if (!game || !game.type) return;

    const gscores = scores[gIndex] || {};

    let teamsScores = teams.map(t => ({
      number: t.number,
      name: t.name,
      category: t.category,
      score: gscores[t.number] !== undefined ? gscores[t.number] : null,
    })).filter(t => t.score !== null && !isDisqualified(gIndex, t.number));

    // Bewaar ruwe scores (weergave in tabel)
    ruweScoresPerSpel[gIndex] = {};
    teams.forEach(team => {
      ruweScoresPerSpel[gIndex][team.number] = isDisqualified(gIndex, team.number)
        ? 'DK'
        : (gscores[team.number] !== undefined ? gscores[team.number] : '');
    });

    // Sorteren per spel
    if (game.type === 'Tijd') {
      teamsScores.sort((a, b) => a.score - b.score);
    } else {
      teamsScores.sort((a, b) => b.score - a.score);
    }

    // Punten toekennen
    puntenPerSpel[gIndex] = {};
    let huidigePunten = aantalTeams;
    let vorigeScore = null;
    let gelijkePlaatsCount = 0;

    teamsScores.forEach((teamScore, idx) => {
      if (vorigeScore !== null && teamScore.score === vorigeScore) {
        gelijkePlaatsCount++;
      } else {
        huidigePunten = aantalTeams - idx;
        gelijkePlaatsCount = 1;
      }
      puntenPerSpel[gIndex][teamScore.number] = huidigePunten;
      puntenTotaal[teamScore.number] += huidigePunten;
      vorigeScore = teamScore.score;
    });

    // Teams zonder score krijgen 0 punten
    teams.forEach(team => {
      if (puntenPerSpel[gIndex][team.number] === undefined) {
        puntenPerSpel[gIndex][team.number] = 0;
      }
    });
  });

  // Bouw resultaten per team
  let teamResultaten = teams.map(t => ({
    number: t.number,
    name: t.name,
    category: t.category,
    totaal: puntenTotaal[t.number],
    ruweScores: ruweScoresPerSpel.map(p => p[t.number]),
    punten: puntenPerSpel.map(p => p[t.number])
  }));

  // Sorteren van de totaaltabel
  const sortOpt = sortResultsSelect.value;
  if (sortOpt === 'punten') {
    teamResultaten.sort((a, b) => b.totaal - a.totaal || a.number - b.number);
  } else if (sortOpt === 'nummer') {
    teamResultaten.sort((a, b) => a.number - b.number);
  } else if (sortOpt === 'categorie') {
    teamResultaten.sort((a, b) => {
      // Group: 0 = heren/gemengd, 1 = dames
      const groupA = a.category === 'dames' ? 1 : 0;
      const groupB = b.category === 'dames' ? 1 : 0;
      if (groupA !== groupB) return groupA - groupB;
      // Binnen de groep sorteren op punten (hoog naar laag)
      return b.totaal - a.totaal;
    });
  }

  // Bepaal posities op basis van totaalpunten
  let posities = {};
  let sortedByTotaal = [...teamResultaten].sort((a, b) => b.totaal - a.totaal || a.number - b.number);
  let lastTotaal = null;
  let lastPos = 0;
  let realPos = 1;
  sortedByTotaal.forEach((t, idx) => {
    if (t.totaal !== lastTotaal) {
      lastPos = realPos;
      lastTotaal = t.totaal;
    }
    posities[t.number] = lastPos;
    realPos++;
  });
  // Voeg positie toe aan elk teamResultaat
  teamResultaten.forEach(t => {
    t.positie = posities[t.number];
  });

  // Tabel opbouwen
  let html = '<table class="main-table"><thead><tr>';

  // Vaste headers (neutraal)
  html += `<th rowspan="2">Positie</th>`;
  const headers = ['Team Nr', 'Naam', 'Categorie'];
  headers.forEach(header => {
    html += `<th rowspan="2">${header}</th>`;
  });

  // Eerste rij: spelnaam over 2 kolommen
  games.forEach((game, i) => {
    if (!game) return;
    const grp = i % 2 === 0 ? 'gp0' : 'gp1';
    html += `<th class="${grp}" colspan="2">${game.name}</th>`;
  });

  // Totaal (neutraal)
  html += `<th rowspan="2">Totaal</th></tr><tr>`;

  // Tweede rij: per spel "Tijd"/"Punten" en "Score"
  games.forEach((game, i) => {
    if (!game) return;
    const grp = i % 2 === 0 ? 'gp0' : 'gp1';
    html += `<th class="${grp}">${game.type === 'Tijd' ? 'Tijd' : 'Punten'}</th>`;
    html += `<th class="${grp}">Score</th>`;
  });

  html += '</tr></thead><tbody>';

  // Rij-inhoud
  lastTotaal = null;
  lastPos = 0;
  realPos = 1;

  teamResultaten.forEach((t, idx) => {
    html += '<tr>';
    html += `<td>${t.positie}</td>`; // Positie op basis van totaalpunten

    // Vaste kolommen (neutraal)
    html += `<td>${t.number}</td>`;
    html += `<td>${t.name}</td>`;
    html += `<td>${t.category}</td>`;

    // Spel-kolommen met groepskleur
    for (let i = 0; i < games.length; i++) {
      const grp = i % 2 === 0 ? 'gp0' : 'gp1';
      html += `<td class="${grp}">${games[i] && games[i].type === 'Tijd' && t.ruweScores[i] !== '' && t.ruweScores[i] !== 'DK'
          ? formatSecondsToMinutes(t.ruweScores[i])
          : t.ruweScores[i] ?? ''
        }</td>`;
      html += `<td class="${grp}">${t.punten[i]}</td>`;
    }

    // Totaal (neutraal)
    html += `<td>${t.totaal}</td>`;

    html += '</tr>'; // <-- let op: sluit de rij correct af!
  });

  html += '</tbody></table>';
  resultsDiv.innerHTML = html;
}

// === 10. Download/Upload functionaliteit ===

/**
 * Download alle data als JSON-bestand.
 */
function downloadData() {
  const data = { teams, games, scores, disqualifications };
  const json = JSON.stringify(data, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);

  const a = document.createElement('a');
  a.href = url;
  const dateStr = getCurrentTimestamp();
  a.download = `VS_scores_backup_${dateStr}.json`;
  a.click();

  URL.revokeObjectURL(url);
}

/**
 * Upload data uit een JSON of CSV bestand.
 */
function uploadData(event) {
  const file = event.target.files[0];
  if (!file) return;

  const isJSON = file.name.toLowerCase().endsWith('.json');
  const isCSV = file.name.toLowerCase().endsWith('.csv');
  const importStatus = document.getElementById('importStatus');

  if (!isJSON && !isCSV) {
    importStatus.textContent = 'Import mislukt';
    importStatus.className = 'import-status import-error';
    event.target.value = '';
    alert('Ongeldig bestand: alleen .json- en .csv-bestanden kunnen worden geimporteerd.');
    return;
  }

  const warning = isCSV
    ? 'Let op: deze CSV-import vervangt de huidige gegevens en wist alle huidige scores. Doorgaan?'
    : 'Let op: deze JSON-import vervangt de huidige gegevens. De scores worden vervangen door de scores uit de backup. Doorgaan?';
  if (!confirm(warning)) {
    importStatus.textContent = 'Import geannuleerd';
    importStatus.className = 'import-status';
    event.target.value = '';
    return;
  }

  importStatus.textContent = 'Importeren...';
  importStatus.className = 'import-status';

  const reader = new FileReader();
  reader.onload = function (e) {
    let content = e.target.result;

    // BOM verwijderen indien aanwezig
    if (content && content.charCodeAt(0) === 0xFEFF) {
      content = content.slice(1);
    }

    try {
      let importMessage;

      if (isJSON) {
        // ===== JSON =====
        const data = JSON.parse(content);
        if (data.teams) teams = data.teams;
        if (data.games) games = data.games;
        if (data.scores) scores = data.scores;
        disqualifications = data.disqualifications || {};
        if (!data.teams || !data.games || !data.scores) {
          throw new Error('JSON moet de velden "teams", "games" en/of "scores" bevatten.');
        }
        importMessage = `Backup van ${getBackupDate(file.name)} geimporteerd (${teams.length} teams, ${games.length} spellen)`;
      } else {
        // ===== CSV =====
        let delimiter = ';';
        const semiCount = (content.match(/;/g) || []).length;
        const commaCount = (content.match(/,/g) || []).length;
        if (commaCount > semiCount) delimiter = ',';

        const parsed = Papa.parse(content, {
          delimiter: delimiter,
          skipEmptyLines: true,
          dynamicTyping: false
        });

        if (parsed.errors && parsed.errors.length) {
          console.error(parsed.errors);
          throw new Error('CSV kon niet worden geparsed (controleer delimiter/quotes).');
        }

        // Trim cellen en verwijder trailing lege kolommen
        let rows = parsed.data.map(r => {
          const trimmed = r.map(c => (typeof c === 'string' ? c.trim() : c));
          while (trimmed.length && (trimmed[trimmed.length - 1] === '' || trimmed[trimmed.length - 1] == null)) {
            trimmed.pop();
          }
          return trimmed;
        }).filter(r => r.length > 0);

        if (rows.length === 0) throw new Error('CSV bevat geen regels.');
        if (rows.length === 1) throw new Error('CSV bevat alleen een header of te weinig data.');

        const rawHeader = rows[0].map(h => (h ?? '').toString().trim().toLowerCase());
        const gameNameIdx = rawHeader.indexOf('name') !== -1 ? rawHeader.indexOf('name') :
          (rawHeader.indexOf('naam') !== -1 ? rawHeader.indexOf('naam') :
            (rawHeader.indexOf('spelnaam') !== -1 ? rawHeader.indexOf('spelnaam') : rawHeader.indexOf('spel')));
        const gameTypeIdx = rawHeader.indexOf('type');
        const isGameCsv = gameNameIdx !== -1 && gameTypeIdx !== -1;

        if (isGameCsv) {
          // CSV met spellen: name/type (of naam/spel/type)
          games = rows.slice(1).map(r => ({
            name: String(r[gameNameIdx] ?? '').trim(),
            type: normalizeGameType(r[gameTypeIdx])
          })).filter(game => game.name && game.type);
          if (games.length === 0) {
            throw new Error('CSV bevat geen geldige spellen. Gebruik type "Punten" of "Tijd".');
          }
          scores = {};
          disqualifications = {};
          importMessage = `${games.length} spellen geimporteerd`;
        } else if (!isNaN(Number(rows[0][0])) && rows[0].length >= 3) {
          // CSV zonder header
          teams = rows.map(r => ({
            number: Number(r[0]),
            name: r[1],
            category: normalizeCategory(r[2])
          }));
        } else {
          // CSV met header
          const numberIdx = rawHeader.indexOf('number') !== -1 ? rawHeader.indexOf('number') : rawHeader.indexOf('nummer');
          const nameIdx = rawHeader.indexOf('name') !== -1 ? rawHeader.indexOf('name') : rawHeader.indexOf('naam');
          const categoryIdx = rawHeader.indexOf('category') !== -1 ? rawHeader.indexOf('category') : rawHeader.indexOf('samenstelling');

          if (numberIdx === -1 || nameIdx === -1 || categoryIdx === -1) {
            throw new Error('CSV mist kolomnamen "number", "name", "category" in de header.');
          }

          teams = rows.slice(1).map(r => ({
            number: Number(r[numberIdx]),
            name: r[nameIdx],
            category: normalizeCategory(r[categoryIdx])
          }));
        }

        teams = teams.filter(t => Number.isFinite(t.number) && t.name);
        scores = {};
        disqualifications = {};
        if (!importMessage) importMessage = `${teams.length} teams geimporteerd`;
      }

      saveData();
      renderTeams();
      renderGames();
      updateScoreTable();
      updateResults();
      importStatus.textContent = importMessage;
      importStatus.className = 'import-status import-success';

    } catch (err) {
      console.error('Fout bij inladen bestand:', err);
      importStatus.textContent = 'Import mislukt';
      importStatus.className = 'import-status import-error';
      alert('Ongeldig bestand: ' + (err?.message || err));
    }
  };

  reader.readAsText(file, 'UTF-8');

  // Reset file input so change event fires again for same file
  event.target.value = '';
}

// === 11. Hulpfuncties ===

/**
 * Normaliseert de categorie-waarde naar 'heren', 'dames' of 'gemengd'.
 */
function normalizeCategory(val) {
  if (!val) return '';
  const v = String(val).trim().toLowerCase();
  if (v.startsWith('heren')) return 'heren';
  if (v.startsWith('dames')) return 'dames';
  if (v.startsWith('gemengd')) return 'gemengd';
  return v;
}

/**
 * Haalt de datum en tijd uit een backup-bestandsnaam.
 */
function getBackupDate(fileName) {
  const match = fileName.match(/(\d{4})-(\d{2})-(\d{2})_(\d{2})-(\d{2})-(\d{2})/);
  if (!match) return fileName;
  return `${match[3]}-${match[2]}-${match[1]} ${match[4]}:${match[5]}:${match[6]}`;
}

/**
 * Normaliseert het speltype uit een CSV naar de interne waarden.
 */
function normalizeGameType(val) {
  const v = String(val ?? '').trim().toLowerCase();
  if (v === 'punten') return 'Punten';
  if (v === 'tijd' || v === 'time') return 'Tijd';
  return '';
}

/**
 * Formatteert een lijst van nummers als bereik-string (bijv. 1-3,5,7-9).
 */
function formatNumberRanges(numbers) {
  if (!numbers.length) return '';
  numbers.sort((a, b) => a - b);
  let result = [];
  let start = numbers[0];
  let end = numbers[0];

  for (let i = 1; i <= numbers.length; i++) {
    if (numbers[i] === end + 1) {
      end = numbers[i];
    } else {
      if (start === end) {
        result.push(start);
      } else {
        result.push(`${start}-${end}`);
      }
      start = numbers[i];
      end = numbers[i];
    }
  }
  return result.join(', ');
}

/**
 * Zet seconden om naar mm:ss formaat.
 */
function formatSecondsToMinutes(seconds) {
  if (isNaN(seconds) || seconds === null) return '';
  const mins = Math.floor(seconds / 60);
  const secs = Math.abs(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

// === 12. Willekeurige resultaten genereren ===

/**
 * Genereert willekeurige scores voor alle teams en spellen.
 */
function generateRandomResults() {
  if (teams.length === 0 || games.length === 0) {
    alert('Voeg eerst teams en spellen toe.');
    return;
  }
  if (Object.keys(scores).length > 0 && !confirm('Bestaande scores worden overschreven. Weet je zeker dat je willekeurige resultaten wilt genereren?')) {
    return;
  }

  const data = { teams: teams, games: games, scores: {} };
  games.forEach((game, gIdx) => {
    data.scores[gIdx] = {};
    teams.forEach(team => {
      if (game.type === "Punten") {
        data.scores[gIdx][team.number] = Math.floor(Math.random() * 91) + 10; // 10-100
      } else {
        data.scores[gIdx][team.number] = +(Math.random() * 150 + 30).toFixed(0); // 30-180
      }
    });
  });

  scores = data.scores;
  disqualifications = {};
  saveData();
  updateScoreTable();
  updateResults();
  alert('Willekeurige uitslagen gegenereerd.');
}
document.getElementById('generateRandomResultsBtn').addEventListener('click', generateRandomResults);

// === 13. Print functionaliteit ===

/**
 * Print de resultaten tab.
 */
document.getElementById('printResultsBtn').addEventListener('click', function () {
  window.print();
});

sortResultsSelect.addEventListener('change', updateResults);

// === 14. Initialisatie bij laden pagina ===

renderTeams();
renderGames();
updateScoreTable();
updateResults();

/**
 * Zet het huidige jaar in de resultaten header.
 */
function setCurrentYear() {
  const yearSpan = document.getElementById('currentYear');
  if (yearSpan) {
    yearSpan.textContent = new Date().getFullYear();
  }
}

document.addEventListener('DOMContentLoaded', function () {
  setCurrentYear();
});

/**
 * Toont een waarschuwing bovenaan de pagina als de browser niet Edge of Chrome is.
 */
document.addEventListener('DOMContentLoaded', function () {
  const ua = navigator.userAgent;
  const isChrome = ua.includes('Chrome') && !ua.includes('Edg');
  const isEdge = ua.includes('Edg');
  const warningDiv = document.getElementById('browserWarning');
  if (warningDiv && !isChrome && !isEdge) {
    warningDiv.style.display = 'block';
  }
});

// === 15. Automatische tab selectie bij laden ===

/**
 * Selecteert automatisch de juiste tab bij laden van de pagina.
 */
document.addEventListener('DOMContentLoaded', function () {
  const games = JSON.parse(localStorage.getItem('games') || '[]');
  const teams = JSON.parse(localStorage.getItem('teams') || '[]');

  if (games.length === 0) {
    switchTab(null, 'gamesTab');
  } else if (teams.length === 0) {
    switchTab(null, 'teamsTab');
  } else {
    switchTab(null, 'scoresTab');
  }
});

// === 16. Teams verwijderen functionaliteit ===

/**
 * Verwijdert alle teams en bijbehorende scores.
 */
document.getElementById('deleteAllTeamsBtn').addEventListener('click', function () {
  if (confirm('Weet je zeker dat je alle teams wilt verwijderen? Dit zal ook alle scores verwijderen. Dit kan niet ongedaan gemaakt worden.')) {
    teams = [];
    scores = {};
    disqualifications = {};
    renderTeams();
    renderGames();
    updateScoreTable();
    updateResults();
    saveData();
    alert('Alle teams zijn verwijderd.');
  }
});

// === 17. Spellen verwijderen functionaliteit ===

/**
 * Verwijdert alle spellen en bijbehorende scores.
 */
document.getElementById('deleteAllGamesBtn').addEventListener('click', function () {
  if (confirm('Weet je zeker dat je alle spellen wilt verwijderen? Dit zal ook alle scores verwijderen. Dit kan niet ongedaan gemaakt worden.')) {
    games = [];
    scores = {};
    disqualifications = {};
    renderGames();
    updateScoreTable();
    updateResults();
    saveData();
    alert('Alle spellen zijn verwijderd.');
  }
});
