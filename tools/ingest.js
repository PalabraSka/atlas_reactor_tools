"use strict";

(() => {
  const MAP_NAME_TO_ID = new Map([
    ["oblivion", "oblivion"],
    ["flyway freighter", "flyway"],
    ["cloudspire", "cloudspire"],
    ["hyperforge", "hyperforge"],
    ["omni reactor core", "omni"],
    ["evos labs", "evos"],
    ["hexcellence", "hexcellence"]
  ]);

  const TEAM_A_INDICES =;
  const TEAM_B_INDICES =;

  const elements = {
    view: document.querySelector("#ingest-view"),
    discordFiles: document.querySelector("#discord-export-file"),
    matchesFile: document.querySelector("#existing-matches-file"),
    playersFile: document.querySelector("#existing-players-file"),
    runButton: document.querySelector("#run-ingest-button"),
    downloadMatches: document.querySelector("#download-matches-button"),
    downloadPlayers: document.querySelector("#download-players-button"),
    status: document.querySelector("#ingest-status"),
    statsList: document.querySelector("#ingest-stats-list")
  };

  if (!elements.view) return;

  let mergedMatches = {};
  let mergedPlayers = {};

  function setStatus(message, isError = false) {
    elements.status.textContent = message;
    elements.status.classList.toggle("is-error", isError);
  }

  function downloadJson(data, filename) {
    const json = JSON.stringify(data, null, 2);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function loadFreelancerMap() {
    const response = await fetch("../data/freelancers.json");
    if (!response.ok) {
      throw new Error("Could not load ../data/freelancers.json");
    }
    const data = await response.json();
    return new Map(data.freelancers.map((f) => [f.name.toLowerCase(), f.id]));
  }

  async function processIngestion() {
    const exportFileList = elements.discordFiles.files;
    if (!exportFileList || exportFileList.length === 0) {
      setStatus("Please select at least one Discord export JSON file.", true);
      return;
    }

    try {
      setStatus("Loading reference data and processing logs...");
      const freelancerByName = await loadFreelancerMap();

      // Charger les fichiers existants si fournis
      mergedMatches = elements.matchesFile.files[0]
        ? JSON.parse(await elements.matchesFile.files[0].text())
        : {};
      mergedPlayers = elements.playersFile.files[0]
        ? JSON.parse(await elements.playersFile.files[0].text())
        : {};

      let added = 0;
      let skippedDuplicate = 0;
      let skippedBotOrCoop = 0;
      let skippedMirrorOrInvalid = 0;
      let count4L = 0;
      let countNormal = 0;

      for (const file of exportFileList) {
        const exportData = JSON.parse(await file.text());
        const messages = exportData.messages || [];

        for (const msg of messages) {
          if (mergedMatches[msg.id]) {
            skippedDuplicate++;
            continue;
          }

          if (!msg.embeds || msg.embeds.length === 0) continue;
          const embed = msg.embeds[0];
          if (!embed.title || !embed.title.startsWith("Game Result for ")) continue;

          const rawMapName = embed.title.replace("Game Result for ", "").trim();
          if (rawMapName.toLowerCase().startsWith("coop")) {
            skippedBotOrCoop++;
            continue;
          }

          const mapId = MAP_NAME_TO_ID.get(rawMapName.toLowerCase());
          if (!mapId) {
            skippedMirrorOrInvalid++;
            continue;
          }

          const descMatch = (embed.description || "").match(/Team ([AB]) Won (\d+)-(\d+) \((\d+) turns\)/);
          if (!descMatch) {
            skippedMirrorOrInvalid++;
            continue;
          }
          const [, winner, scoreA, scoreB, turns] = descMatch;

          const participants = [];
          let invalidSlot = false;

          const parseSlot = (field, team) => {
            if (!field) {
              invalidSlot = true;
              return;
            }
            const nameMatch = field.name.match(/^(.+#\d+)\s+\((.+)\)$/);
            if (!nameMatch) {
              invalidSlot = true; // Bot détecté
              return;
            }
            const [, playerId, rawCharName] = nameMatch;
            const characterId = freelancerByName.get(rawCharName.toLowerCase());
            if (!characterId) {
              invalidSlot = true;
              return;
            }
            const statsMatch = field.value.match(/\[\s*(\d+)\s*:\s*(\d+)\s*:\s*(\d+)\s*\]\s*\[\s*(\d+)\s*:\s*(\d+)\s*:\s*(\d+)\s*\]/);
            if (!statsMatch) {
              invalidSlot = true;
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

          TEAM_A_INDICES.forEach((idx) => parseSlot(embed.fields[idx], "A"));
          TEAM_B_INDICES.forEach((idx) => parseSlot(embed.fields[idx], "B"));

          if (invalidSlot || participants.length !== 8) {
            skippedBotOrCoop++;
            continue;
          }

          // Rejeter les doublons de personnages dans la partie
          if (new Set(participants.map((p) => p.characterId)).size !== 8) {
            skippedMirrorOrInvalid++;
            continue;
          }

          // Détection 4L vs Normal
          const uniquePlayers = new Set(participants.map((p) => p.playerId));
          let gameMode;
          if (uniquePlayers.size === 2) {
            gameMode = "4L";
            count4L++;
          } else if (uniquePlayers.size === 8) {
            gameMode = "Normal";
            countNormal++;
          } else {
            skippedMirrorOrInvalid++;
            continue;
          }

          // Mise à jour des joueurs
          for (const pId of uniquePlayers) {
            if (!mergedPlayers[pId]) {
              const [name, tag] = pId.split("#");
              mergedPlayers[pId] = {
                id: pId,
                name,
                tag,
                firstSeen: msg.timestamp,
                lastSeen: msg.timestamp
              };
            } else {
              if (msg.timestamp < mergedPlayers[pId].firstSeen) mergedPlayers[pId].firstSeen = msg.timestamp;
              if (msg.timestamp > mergedPlayers[pId].lastSeen) mergedPlayers[pId].lastSeen = msg.timestamp;
            }
          }

          const footerParts = (embed.footer?.text || "").split(" - ");
          mergedMatches[msg.id] = {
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

          added++;
        }
      }

      const totalMatches = Object.keys(mergedMatches).length;
      const totalPlayers = Object.keys(mergedPlayers).length;

      setStatus(`Done! Added ${added} new matches (${totalMatches} total matches, ${totalPlayers} total players).`);
      elements.statsList.innerHTML = `
        <li>New Normal matches: <strong>${countNormal}</strong></li>
        <li>New 4L matches: <strong>${count4L}</strong></li>
        <li>Skipped (already in DB): <strong>${skippedDuplicate}</strong></li>
        <li>Skipped (Bots / Coop): <strong>${skippedBotOrCoop}</strong></li>
        <li>Skipped (Mirror / Custom / Invalid): <strong>${skippedMirrorOrInvalid}</strong></li>
      `;

      elements.downloadMatches.disabled = totalMatches === 0;
      elements.downloadPlayers.disabled = totalPlayers === 0;
    } catch (error) {
      setStatus(`Ingestion failed: ${error.message}`, true);
    }
  }

  elements.runButton.addEventListener("click", processIngestion);
  elements.downloadMatches.addEventListener("click", () => downloadJson(mergedMatches, "matches.json"));
  elements.downloadPlayers.addEventListener("click", () => downloadJson(mergedPlayers, "players.json"));
})();
