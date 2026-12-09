const fs = require('fs');

// Chemins des fichiers
const EXPORT_FILE = './discord_export.json';
const FREELANCERS_FILE = './freelancers.json';
const MAPS_FILE = './maps.json';
const MATCHES_FILE = './matches.json';
const PLAYERS_FILE = './players.json';

// 1. Chargement des référentiels
const freelancersData = JSON.parse(fs.readFileSync(FREELANCERS_FILE, 'utf8'));
const freelancerByName = new Map(
  freelancersData.freelancers.map(f => [f.name.toLowerCase(), f.id])
);

const mapsData = JSON.parse(fs.readFileSync(MAPS_FILE, 'utf8'));
const mapByName = new Map(
  mapsData.maps.map(m => [m.name.toLowerCase(), m.id])
);

// Chargement de la base existante (ou initialisation)
const matches = fs.existsSync(MATCHES_FILE)
  ? JSON.parse(fs.readFileSync(MATCHES_FILE, 'utf8'))
  : {};

const players = fs.existsSync(PLAYERS_FILE)
  ? JSON.parse(fs.readFileSync(PLAYERS_FILE, 'utf8'))
  : {};

// 2. Lecture du nouvel export Discord
const discordExport = JSON.parse(fs.readFileSync(EXPORT_FILE, 'utf8'));

let addedCount = 0;
let skippedCount = 0;

// Index des champs dans l'embed Discord : Team A (4, 7, 10, 13) | Team B (6, 9, 12, 15)
const TEAM_A_INDICES =;
const TEAM_B_INDICES =;

for (const msg of discordExport.messages) {
  // Ignorer si déjà importé ou si pas d'embed
  if (matches[msg.id] || !msg.embeds || msg.embeds.length === 0) {
    skippedCount++;
    continue;
  }

  const embed = msg.embeds[0];
  if (!embed.title || !embed.title.startsWith('Game Result for ')) {
    skippedCount++;
    continue;
  }

  // Exclure les parties Coop
  const rawMapName = embed.title.replace('Game Result for ', '').trim();
  if (rawMapName.toLowerCase().startsWith('coop')) {
    skippedCount++;
    continue;
  }

  const mapId = mapByName.get(rawMapName.toLowerCase());
  if (!mapId) {
    console.warn(`[Map inconnue] "${rawMapName}" (Message ${msg.id}) -> ignoré`);
    skippedCount++;
    continue;
  }

  // Parsing du résultat : "Team B Won 3-4 (20 turns)"
  const descMatch = embed.description.match(/Team ([AB]) Won (\d+)-(\d+) \((\d+) turns\)/);
  if (!descMatch) {
    skippedCount++;
    continue;
  }
  const [, winner, scoreA, scoreB, turns] = descMatch;

  // Parsing des 8 participants
  const participants = [];
  let isInvalidMatch = false;

  const parseSlot = (field, team) => {
    if (!field) {
      isInvalidMatch = true;
      return;
    }

    // Format attendu : "zheneq#412 (Celeste)"
    const nameMatch = field.name.match(/^(.+#\d+)\s+\((.+)\)$/);
    if (!nameMatch) {
      isInvalidMatch = true; // Pas de #tag = Bot
      return;
    }

    const [, playerId, rawCharName] = nameMatch;
    const characterId = freelancerByName.get(rawCharName.toLowerCase());
    if (!characterId) {
      console.warn(`[Personnage inconnu] "${rawCharName}" (Message ${msg.id}) -> ignoré`);
      isInvalidMatch = true;
      return;
    }

    // Format stats : "**[ 3 : 0 : 3 ] [ 485 : 0 : 194 ]**"
    const statsMatch = field.value.match(/\[\s*(\d+)\s*:\s*(\d+)\s*:\s*(\d+)\s*\]\s*\[\s*(\d+)\s*:\s*(\d+)\s*:\s*(\d+)\s*\]/);
    if (!statsMatch) {
      isInvalidMatch = true;
      return;
    }

    const [, td, deaths, db, dmg, heal, recv] = statsMatch.map(Number);

    participants.push({
      playerId,
      team,
      characterId,
      won: team === winner,
      stats: {
        takedowns: td,
        deaths,
        deathblows: db,
        damage: dmg,
        healing: heal,
        received: recv
      }
    });
  };

  TEAM_A_INDICES.forEach(idx => parseSlot(embed.fields[idx], 'A'));
  TEAM_B_INDICES.forEach(idx => parseSlot(embed.fields[idx], 'B'));

  if (isInvalidMatch || participants.length !== 8) {
    skippedCount++;
    continue;
  }

  // RÈGLE : Rejeter si un personnage apparaît plus d'une fois dans la partie
  const uniqueCharacters = new Set(participants.map(p => p.characterId));
  if (uniqueCharacters.size !== 8) {
    skippedCount++;
    continue;
  }

  // Détection du mode de jeu : 4L (2 joueurs uniques) vs Normal (8 joueurs uniques)
  const uniquePlayers = new Set(participants.map(p => p.playerId));
  let gameMode;
  if (uniquePlayers.size === 2) {
    gameMode = '4L';
  } else if (uniquePlayers.size === 8) {
    gameMode = 'Normal';
  } else {
    // Rejeter les parties asymétriques ou hybrides (ex: 3v3 ou mélange)
    skippedCount++;
    continue;
  }

  // Enregistrement / mise à jour des joueurs dans players.json
  for (const pId of uniquePlayers) {
    if (!players[pId]) {
      const [name, tag] = pId.split('#');
      players[pId] = {
        id: pId,
        name,
        tag,
        firstSeen: msg.timestamp
      };
    }
    players[pId].lastSeen = msg.timestamp;
  }

  // Enregistrement du match
  const footerParts = (embed.footer?.text || '').split(' - ');
  matches[msg.id] = {
    id: msg.id,
    timestamp: msg.timestamp,
    mapId,
    gameMode,
    server: footerParts[0] || null,
    version: footerParts[1] || null,
    winner,
    scoreA: Number(scoreA),
    scoreB: Number(scoreB),
    turns: Number(turns),
    participants
  };

  addedCount++;
}

// 3. Sauvegarde
fs.writeFileSync(MATCHES_FILE, JSON.stringify(matches, null, 2));
fs.writeFileSync(PLAYERS_FILE, JSON.stringify(players, null, 2));

console.log(`Terminé ! ${addedCount} matchs valides ajoutés, ${skippedCount} ignorés.`);
