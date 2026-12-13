"use strict";

(() => {
  const MAP_NAME_TO_ID = new Map([
    ["oblivion", "oblivion"],
    ["flyway freighter", "flyway"],
    ["cloudspire", "cloudspire"],
    ["hyperforge", "hyperforge"],
    ["omni reactor core", "omni"],
    ["evos labs", "evos"],
    ["hexcelence", "hexcelence"]
  ]);

  const TEAM_A_INDICES = new Array(4, 7, 10, 13);
  const TEAM_B_INDICES = new Array(6, 9, 12, 15);
  const FREELANCER_NAME_ALIASES = new Map([
    ["nev:3", "nev"]
  ]);
  const MAX_GAME_SHARD_BYTES = 50 * 1000 * 1000;

  const elements = {
    view: document.querySelector("#ingest-editor-view"),
    discordButton: document.querySelector("#ingest-discord-button"),
    discordFile: document.querySelector("#ingest-discord-file"),
    discordLabel: document.querySelector("#ingest-discord-label"),
    existingButton: document.querySelector("#ingest-existing-button"),
    existingFile: document.querySelector("#ingest-existing-file"),
    existingLabel: document.querySelector("#ingest-existing-label"),
    runButton: document.querySelector("#ingest-run-button"),
    downloadMatches: document.querySelector("#ingest-download-matches"),
    downloadPlayers: document.querySelector("#ingest-download-players"),
    matchCount: document.querySelector("#ingest-match-count"),
    playerCount: document.querySelector("#ingest-player-count"),
    summaryPanel: document.querySelector("#ingest-summary-panel"),
    statsList: document.querySelector("#ingest-stats-list"),
    status: document.querySelector("#ingest-editor-status")
  };

  if (!elements.view) return;

  let freelancerByName = new Map();
  let mergedMatches = {};
  let mergedPlayers = {};

  function announce(message, isError = false) {
    elements.status.textContent = message;
    elements.status.classList.toggle("is-error", Boolean(isError));
  }

  function updateCounters() {
    const mCount = Object.keys(mergedMatches).length;
    const pCount = Object.keys(mergedPlayers).length;
    elements.matchCount.textContent = String(mCount);
    elements.playerCount.textContent = String(pCount);
    elements.downloadMatches.disabled = mCount === 0;
    elements.downloadPlayers.disabled = pCount === 0;
  }

  function triggerDownload(content, filename) {
    const blob = new Blob([content], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function downloadJson(data, filename) {
    triggerDownload(JSON.stringify(data, null, 2), filename);
    announce(`Exported ${filename}. Replace data/${filename} with the download.`);
  }

  function createGameShardTexts(games) {
    const shards = [];
    let entries = [];
    let shardBytes = 2;

    Object.entries(games).forEach(([gameId, game]) => {
      const serializedEntry = `${JSON.stringify(gameId)}:${JSON.stringify(game)}`;
      const entryBytes = new Blob([serializedEntry]).size;
      const commaBytes = entries.length > 0 ? 1 : 0;
      if (entries.length > 0 && shardBytes + commaBytes + entryBytes > MAX_GAME_SHARD_BYTES) {
        shards.push(`{${entries.join(",")}}`);
        entries = [];
        shardBytes = 2;
      }

      const nextCommaBytes = entries.length > 0 ? 1 : 0;
      if (shardBytes + nextCommaBytes + entryBytes > MAX_GAME_SHARD_BYTES) {
        throw new Error(`Game ${gameId} exceeds the maximum shard size.`);
      }
      entries.push(serializedEntry);
      shardBytes += nextCommaBytes + entryBytes;
    });

    if (entries.length > 0) shards.push(`{${entries.join(",")}}`);
    return shards;
  }

  function downloadGameShards(games) {
    const shards = createGameShardTexts(games);
    const filenames = shards.map((_, index) => `games-${String(index + 1).padStart(3, "0")}.json`);
    shards.forEach((content, index) => triggerDownload(content, filenames[index]));
    triggerDownload(JSON.stringify({ schemaVersion: 1, files: filenames }, null, 2), "index.json");
    announce(`Exported ${shards.length} game shards (maximum 50 MB each) and index.json. Place all downloads in data/games/. Allow multiple downloads if prompted.`);
  }

  async function initAutoLoad() {
    try {
      const fRes = await fetch("../data/freelancers.json");
      if (!fRes.ok) {
        throw new Error(`Could not load ${fRes.url} (${fRes.status}).`);
      }
      const fData = await fRes.json();
      if (!fData || !Array.isArray(fData.freelancers)) {
        throw new Error("Freelancer data has an invalid format.");
      }
      freelancerByName = new Map(
        fData.freelancers.map((freelancer) => [freelancer.name.toLowerCase(), freelancer.id])
      );
      FREELANCER_NAME_ALIASES.forEach((freelancerId, alias) => {
        freelancerByName.set(alias, freelancerId);
      });

      const [gamesResult, playersResult] = await Promise.allSettled([
        window.loadGameDataShards("../data/games/"),
        fetch("../data/players.json").then(async (response) => {
          if (!response.ok) throw new Error(`Could not load ${response.url} (${response.status}).`);
          return response.json();
        })
      ]);

      if (gamesResult.status === "fulfilled") {
        mergedMatches = gamesResult.value;
      } else {
        console.error("Could not auto-load game shards.", gamesResult.reason);
      }
      if (playersResult.status === "fulfilled") {
        mergedPlayers = playersResult.value;
      } else {
        console.error("Could not auto-load player data.", playersResult.reason);
      }

      if (gamesResult.status === "rejected" || playersResult.status === "rejected") {
        elements.existingLabel.textContent = "Auto-load incomplete; select all game shards and players.json manually.";
      }
      updateCounters();
    } catch (error) {
      console.error("Could not auto-load ingestion data.", error);
      elements.existingLabel.textContent = "Auto-load unavailable; select all game shards and players.json manually.";
      updateCounters();
    }
  }

  async function loadExistingFiles(fileList) {
    if (!fileList || fileList.length === 0) return;
    const loadedNames = [];

    try {
      const loadedMatches = {};
      let hasGameFiles = false;
      let loadedPlayers = null;
      for (const file of fileList) {
        const parsed = JSON.parse(await file.text());
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          throw new Error(`${file.name} does not contain a JSON object.`);
        }
        if (file.name.toLowerCase().includes("player")) {
          loadedPlayers = parsed;
          loadedNames.push(file.name);
        } else if (file.name.toLowerCase().includes("match") || file.name.toLowerCase().includes("game")) {
          Object.entries(parsed).forEach(([gameId, game]) => {
            if (Object.prototype.hasOwnProperty.call(loadedMatches, gameId)) {
              throw new Error(`Game ${gameId} occurs in more than one selected file.`);
            }
            loadedMatches[gameId] = game;
          });
          hasGameFiles = true;
          loadedNames.push(file.name);
        }
      }
      if (hasGameFiles) {
        mergedMatches = loadedMatches;
      }
      if (loadedPlayers) {
        mergedPlayers = loadedPlayers;
      }
      elements.existingLabel.textContent = loadedNames.length
        ? `Loaded: ${loadedNames.join(", ")}`
        : "No valid games/players JSON detected";
      updateCounters();
      announce("Existing database files loaded.");
    } catch (error) {
      announce(`Failed to load existing files: ${error.message}`, true);
    }
  }
  async function processIngestion() {
    const files = elements.discordFile.files;
    if (!files || files.length === 0) {
      announce("Please select at least one Discord export JSON file.", true);
      return;
    }

    if (freelancerByName.size === 0) {
      announce("Roster data not loaded. Serve locally so data/freelancers.json can be read.", true);
      return;
    }

    let added = 0;
    let skippedDuplicate = 0;
    let skippedBotOrCoop = 0;
    let count4L = 0;
    let countNormal = 0;

    const rejectionReasons = new Map();
    const recordRejection = (reason, sample = "") => {
      const entry = rejectionReasons.get(reason) || { count: 0, sample };
      entry.count++;
      if (!entry.sample && sample) entry.sample = sample;
      rejectionReasons.set(reason, entry);
    };

    try {
      for (const file of files) {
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

          const lowerTitle = rawMapName.toLowerCase();
          let mapId = null;
          for (const [mapName, id] of MAP_NAME_TO_ID.entries()) {
            if (lowerTitle.endsWith(mapName) || lowerTitle.includes(mapName)) {
              mapId = id;
              break;
            }
          }

          if (!mapId) {
            recordRejection("Unknown map name", embed.title);
            continue;
          }

          const descMatch = (embed.description || "").match(
            /Team ([AB]) Won (\d+)-(\d+) \((\d+) turns\)/
          );
          if (!descMatch) {
            recordRejection("Unrecognized result description (e.g. Draw / Tie)", embed.description || "(empty)");
            continue;
          }
          const [, winner, scoreA, scoreB, turns] = descMatch;

          const participants = [];
          let invalidReason = null;
          let invalidSample = "";

          const parseSlot = (field, team) => {
            if (!field) {
              invalidReason = "Missing embed field";
              return;
            }
            const nameMatch = field.name.match(/^(.+?)\s+\(([^()]+)\)$/);
            if (!nameMatch) {
              invalidReason = "Unrecognized slot name format";
              invalidSample = field.name;
              return;
            }
            const [, playerId, rawCharName] = nameMatch;

            if (!playerId.includes("#")) {
              invalidReason = "Bot detected";
              return;
            }

            const characterId = freelancerByName.get(rawCharName.trim().toLowerCase());
            if (!characterId) {
              invalidReason = "Unknown freelancer name";
              invalidSample = rawCharName;
              return;
            }

            const statsMatch = field.value.match(
              /\[\s*(\d+)\s*:\s*(\d+)\s*:\s*(\d+)\s*\]\s*\[\s*(\d+)\s*:\s*(\d+)\s*:\s*(\d+)\s*\]/
            );
            if (!statsMatch) {
              invalidReason = "Unrecognized stats format";
              invalidSample = field.value;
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

          if (invalidReason || participants.length !== 8) {
            if (invalidReason === "Bot detected") {
              skippedBotOrCoop++;
            } else {
              recordRejection(invalidReason || "Incomplete roster (< 8 slots)", invalidSample);
            }
            continue;
          }

          if (new Set(participants.map((p) => p.characterId)).size !== 8) {
            recordRejection(
              "Duplicate character in match",
              participants.map((p) => p.characterId).join(", ")
            );
            continue;
          }

          const uniquePlayers = new Set(participants.map((p) => p.playerId));
          let gameMode;
          if (uniquePlayers.size === 2) {
            gameMode = "4L";
            count4L++;
          } else if (uniquePlayers.size === 8) {
            gameMode = "Normal";
            countNormal++;
          } else {
            recordRejection(
              `Hybrid player count (${uniquePlayers.size} unique players)`,
              [...uniquePlayers].join(", ")
            );
            continue;
          }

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
              if (msg.timestamp < mergedPlayers[pId].firstSeen) {
                mergedPlayers[pId].firstSeen = msg.timestamp;
              }
              if (msg.timestamp > mergedPlayers[pId].lastSeen) {
                mergedPlayers[pId].lastSeen = msg.timestamp;
              }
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

      updateCounters();
      elements.summaryPanel.hidden = false;

      let totalInvalid = 0;
      let breakdownHtml = "";
      for (const [reason, info] of [...rejectionReasons.entries()].sort((a, b) => b[1].count - a[1].count)) {
        totalInvalid += info.count;
        const sampleText = info.sample ? ` — <code>${info.sample.slice(0, 65)}</code>` : "";
        breakdownHtml += `<li style="margin-left: 1.2rem;">↳ ${reason}: <strong>${info.count}</strong>${sampleText}</li>`;
      }

      elements.statsList.innerHTML = `
        <li>New <strong>Normal</strong> matches added: <strong>${countNormal}</strong></li>
        <li>New <strong>4L</strong> matches added: <strong>${count4L}</strong></li>
        <li>Skipped (already in database): <strong>${skippedDuplicate}</strong></li>
        <li>Skipped (Bots / Coop): <strong>${skippedBotOrCoop}</strong></li>
        <li>Skipped (Invalid / Filtered): <strong>${totalInvalid}</strong></li>
        ${breakdownHtml}
      `;
      announce(`Ingestion complete: ${added} new matches merged.`);
    } catch (error) {
      announce(`Ingestion failed: ${error.message}`, true);
    }
  }

  elements.discordButton.addEventListener("click", () => elements.discordFile.click());
  elements.discordFile.addEventListener("change", () => {
    const count = elements.discordFile.files.length;
    elements.discordLabel.textContent = count > 0
      ? `${count} export file(s) ready`
      : "No export file selected";
    elements.runButton.disabled = count === 0;
  });

  elements.existingButton.addEventListener("click", () => elements.existingFile.click());
  elements.existingFile.addEventListener("change", () => loadExistingFiles(elements.existingFile.files));

  elements.runButton.addEventListener("click", processIngestion);
  elements.downloadMatches.addEventListener("click", () => {
    try {
      downloadGameShards(mergedMatches);
    } catch (error) {
      announce(`Failed to export game shards: ${error.message}`, true);
    }

    async function getUsers() {
  const params = new URLSearchParams({
    role: 'admin',
    limit: '10'
  });
}

getUsers();


  });
  elements.downloadPlayers.addEventListener("click", () => downloadJson(mergedPlayers, "players.json"));

  initAutoLoad();
})();
