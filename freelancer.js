"use strict";

(() => {
  const MIN_PLAYER_GAMES = 20;
  const DELTA_PRIOR_GAMES = 20;
  const integerFormatter = new Intl.NumberFormat("en-US");
  const percentFormatter = new Intl.NumberFormat("en-US", {
    style: "percent",
    maximumFractionDigits: 1
  });
  const status = document.querySelector("#profile-status");
  const content = document.querySelector("#profile-content");
  const playerRows = document.querySelector("#player-rows");
  const playerCount = document.querySelector("#qualified-player-count");
  const mapSectionNote = document.querySelector("#map-section-note");
  const playerSectionNote = document.querySelector("#player-section-note");
  const profileModeLabel = document.querySelector("#profile-mode-label");
  const footerModeLabel = document.querySelector("#footer-mode-label");
  const profileImage = document.querySelector("#profile-image");
  const profileImageFallback = document.querySelector("#profile-image-fallback");
  const filteredPlayerCount = document.querySelector("#filtered-player-count");
  const playerSearch = document.querySelector("#player-search");
  const playerEmptyState = document.querySelector("#player-empty-state");
  const mapRows = document.querySelector("#map-rows");
  const mapCount = document.querySelector("#map-count");
  const playerSortButtons = [...document.querySelectorAll(".player-sort-button")];
  const tabs = [...document.querySelectorAll('[role="tab"]')];
  const freelancerId = new URLSearchParams(window.location.search).get("id");
  let selectedGameMode = window.atlasGameMode.current();
  let loadedProfileData = null;
  const averageFormatter = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1
  });
  let qualifiedPlayers = [];
  let playerSortState = { key: "delta", direction: "descending" };

  function formatInteger(value) {
    return integerFormatter.format(value).replace(/,/g, "'");
  }

  function formatRate(rate) {
    return rate === null ? "—" : percentFormatter.format(rate);
  }

  function formatDelta(delta) {
    if (delta === null) return "—";
    const sign = delta > 0 ? "+" : delta < 0 ? "-" : "";
    return `${sign}${percentFormatter.format(Math.abs(delta))}`;
  }

  function formatAverage(value) {
    return value === null ? "—" : averageFormatter.format(value);
  }

  function formatLabel(value) {
    return value.replace(/-/g, " ").replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
  }

  function setText(selector, value) {
    document.querySelector(selector).textContent = value;
  }

  function showError(message) {
    status.classList.add("is-error");
    status.textContent = message;
  }

  function normalizeSearchValue(value) {
    return value.toLocaleLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  }

  function getAverageMetrics(record) {
    if (record.games === 0) return null;
    return {
      takedowns: record.combat.takedowns / record.games,
      deaths: record.combat.deaths / record.games,
      deathblows: record.combat.deathblows / record.games,
      damage: record.turns > 0 ? record.combat.damage / record.turns : null,
      healing: record.turns > 0 ? record.combat.healing / record.turns : null,
      received: record.turns > 0 ? record.combat.received / record.turns : null
    };
  }

  function getPeerAverageMetrics(freelancers, freelancerStats, selectedFreelancer) {
    const totals = { takedowns: 0, deaths: 0, deathblows: 0, damage: 0, healing: 0, received: 0 };
    const counts = { takedowns: 0, deaths: 0, deathblows: 0, damage: 0, healing: 0, received: 0 };

    freelancers.forEach((freelancer) => {
      if (freelancer.id === selectedFreelancer.id || freelancer.role !== selectedFreelancer.role) return;
      const averages = getAverageMetrics(freelancerStats.get(freelancer.id));
      if (!averages) return;
      Object.keys(totals).forEach((metric) => {
        if (averages[metric] === null) return;
        totals[metric] += averages[metric];
        counts[metric]++;
      });
    });

    return Object.fromEntries(Object.keys(totals).map((metric) => [
      metric,
      counts[metric] > 0 ? totals[metric] / counts[metric] : null
    ]));
  }

  function renderMetricDelta(selector, value, average, higherIsBetter, role) {
    const element = document.querySelector(selector);
    element.classList.remove("is-positive", "is-negative", "is-neutral");
    if (value === null || average === null) {
      element.textContent = "—";
      element.classList.add("is-neutral");
      element.title = `No comparison available for other ${role} freelancers`;
      return;
    }

    const delta = Math.round((value - average) * 10) / 10;
    const normalizedDelta = Object.is(delta, -0) ? 0 : delta;
    element.textContent = `${normalizedDelta > 0 ? "+" : ""}${formatAverage(normalizedDelta)}`;
    const favorable = normalizedDelta === 0 ? null : (higherIsBetter ? normalizedDelta > 0 : normalizedDelta < 0);
    element.classList.add(favorable === null ? "is-neutral" : favorable ? "is-positive" : "is-negative");
    element.title = `Average for other ${role} freelancers: ${formatAverage(average)}`;
  }

  function summarizeGames(games, freelancers, maps, selectedFreelancerId, gameMode) {
    const freelancerStats = new Map(freelancers.map((freelancer) => [
      freelancer.id,
      {
        games: 0,
        wins: 0,
        turns: 0,
        combat: { takedowns: 0, deaths: 0, deathblows: 0, damage: 0, healing: 0, received: 0 }
      }
    ]));
    const mapStats = new Map(maps.map((map) => [
      map.id,
      { map, games: 0, freelancerGames: 0, freelancerWins: 0 }
    ]));
    const playerStats = new Map();
    const playerFreelancerStats = new Map();
    const combatFields = ["takedowns", "deaths", "deathblows", "damage", "healing", "received"];
    let gameCount = 0;

    Object.values(games).forEach((game) => {
      if (game.gameMode !== gameMode) return;
      if (!Array.isArray(game.participants)) {
        throw new Error(`${window.atlasGameMode.label(gameMode)} game ${game.id || "(unknown)"} has no participant list.`);
      }
      const mapRecord = mapStats.get(game.mapId);
      if (!mapRecord) {
        throw new Error(`${window.atlasGameMode.label(gameMode)} game ${game.id || "(unknown)"} references unknown map "${game.mapId}".`);
      }
      if (!Number.isFinite(game.turns) || game.turns <= 0) {
        throw new Error(`${window.atlasGameMode.label(gameMode)} game ${game.id || "(unknown)"} has invalid turn data.`);
      }

      gameCount++;
      mapRecord.games++;
      game.participants.forEach((participant) => {
        const freelancerRecord = freelancerStats.get(participant.characterId);
        if (!freelancerRecord || !participant.playerId || typeof participant.won !== "boolean") {
          throw new Error(`${window.atlasGameMode.label(gameMode)} game ${game.id || "(unknown)"} contains invalid participant data.`);
        }
        if (!participant.stats || combatFields.some((field) => !Number.isFinite(participant.stats[field]))) {
          throw new Error(`${window.atlasGameMode.label(gameMode)} game ${game.id || "(unknown)"} contains invalid combat statistics.`);
        }

        freelancerRecord.games++;
        if (participant.won) freelancerRecord.wins++;
        freelancerRecord.turns += game.turns;
        combatFields.forEach((field) => {
          freelancerRecord.combat[field] += participant.stats[field];
        });

        const overallPlayer = playerStats.get(participant.playerId) || { games: 0, wins: 0 };
        overallPlayer.games++;
        if (participant.won) overallPlayer.wins++;
        playerStats.set(participant.playerId, overallPlayer);

        let playerFreelancers = playerFreelancerStats.get(participant.characterId);
        if (!playerFreelancers) {
          playerFreelancers = new Map();
          playerFreelancerStats.set(participant.characterId, playerFreelancers);
        }
        const freelancerPlayer = playerFreelancers.get(participant.playerId) || { games: 0, wins: 0 };
        freelancerPlayer.games++;
        if (participant.won) freelancerPlayer.wins++;
        playerFreelancers.set(participant.playerId, freelancerPlayer);
      });

      const selectedParticipant = game.participants.find((participant) => participant.characterId === selectedFreelancerId);
      if (!selectedParticipant) return;
      mapRecord.freelancerGames++;
      if (selectedParticipant.won) mapRecord.freelancerWins++;
    });

    return { freelancerStats, mapStats, playerStats, playerFreelancerStats, gameCount };
  }

  function createQualifiedPlayers(freelancer, summary, players) {
    const freelancerStats = summary.freelancerStats.get(freelancer.id);
    const freelancerWinRate = freelancerStats.games > 0
      ? freelancerStats.wins / freelancerStats.games
      : null;
    return [...(summary.playerFreelancerStats.get(freelancer.id) || new Map()).entries()]
      .filter(([, stats]) => stats.games >= MIN_PLAYER_GAMES)
      .map(([playerId, stats]) => {
        const overall = summary.playerStats.get(playerId);
        const otherGames = overall.games - stats.games;
        const otherWins = overall.wins - stats.wins;
        const otherWinRate = otherGames > 0 ? otherWins / otherGames : null;
        return {
          playerId,
          name: players[playerId]?.name || playerId,
          games: stats.games,
          winRate: stats.wins / stats.games,
          overallWinRate: overall.wins / overall.games,
          delta: otherWinRate === null || freelancerWinRate === null
            ? null
            : (stats.wins - stats.games * (otherWinRate + freelancerWinRate - 0.5))
              / (stats.games + DELTA_PRIOR_GAMES)
        };
      })
      .sort((a, b) => {
        if (a.delta === null && b.delta !== null) return 1;
        if (b.delta === null && a.delta !== null) return -1;
        if (a.delta !== b.delta) return (b.delta ?? 0) - (a.delta ?? 0);
        if (a.games !== b.games) return b.games - a.games;
        return a.playerId.localeCompare(b.playerId);
      });
  }

  function comparePlayers(a, b) {
    if (playerSortState.key === "rank") {
      const comparison = a.rank - b.rank;
      return playerSortState.direction === "ascending" ? comparison : -comparison;
    }
    const valueA = a[playerSortState.key];
    const valueB = b[playerSortState.key];
    let comparison = typeof valueA === "string"
      ? valueA.localeCompare(valueB, undefined, { sensitivity: "base" })
      : valueA - valueB;
    if (comparison === 0) comparison = a.rank - b.rank;
    return playerSortState.direction === "ascending" ? comparison : -comparison;
  }

  function updatePlayerSortIndicators() {
    playerSortButtons.forEach((button) => {
      const header = button.closest("th");
      const active = button.dataset.sortKey === playerSortState.key;
      header.setAttribute("aria-sort", active ? playerSortState.direction : "none");
      button.setAttribute("aria-label", active
        ? `${button.textContent.trim()}, sorted ${playerSortState.direction}. Activate to reverse.`
        : `Sort by ${button.textContent.trim()}`);
    });
  }

  function renderPlayerTable() {
    const query = normalizeSearchValue(playerSearch.value);
    const visiblePlayers = qualifiedPlayers
      .filter((player) => normalizeSearchValue(player.name).includes(query))
      .sort(comparePlayers);
    const fragment = document.createDocumentFragment();
    visiblePlayers.forEach((player) => {
      const row = document.createElement("tr");
      [
        formatInteger(player.rank),
        player.name,
        formatRate(player.winRate),
        formatInteger(player.games),
        formatRate(player.overallWinRate),
        formatDelta(player.delta)
      ].forEach((value, cellIndex) => {
        const cell = document.createElement("td");
        cell.textContent = value;
        if (cellIndex === 0 || cellIndex >= 2) cell.className = "number-cell";
        row.append(cell);
      });
      fragment.append(row);
    });

    playerRows.replaceChildren(fragment);
    playerCount.textContent = `${formatInteger(qualifiedPlayers.length)} qualified players`;
    filteredPlayerCount.textContent = `Showing ${formatInteger(visiblePlayers.length)} of ${formatInteger(qualifiedPlayers.length)}`;
    playerEmptyState.hidden = visiblePlayers.length > 0;
  }

  function renderMapTable(summary) {
    const maps = [...summary.mapStats.values()]
      .map((record) => ({
        name: record.map.name,
        games: record.freelancerGames,
        winRate: record.freelancerGames > 0 ? record.freelancerWins / record.freelancerGames : null,
        pickRate: record.games > 0 ? record.freelancerGames / record.games : null
      }))
      .sort((a, b) => {
        if (a.winRate === null && b.winRate !== null) return 1;
        if (b.winRate === null && a.winRate !== null) return -1;
        if (a.winRate !== b.winRate) return (b.winRate ?? 0) - (a.winRate ?? 0);
        if (a.games !== b.games) return b.games - a.games;
        return a.name.localeCompare(b.name);
      });

    const fragment = document.createDocumentFragment();
    maps.forEach((map, index) => {
      const row = document.createElement("tr");
      [
        formatInteger(index + 1),
        map.name,
        formatRate(map.winRate),
        formatInteger(map.games),
        formatRate(map.pickRate)
      ].forEach((value, cellIndex) => {
        const cell = document.createElement("td");
        cell.textContent = value;
        if (cellIndex === 0 || cellIndex >= 2) cell.className = "number-cell";
        row.append(cell);
      });
      fragment.append(row);
    });
    mapRows.replaceChildren(fragment);
    mapCount.textContent = `${formatInteger(maps.length)} maps`;
  }

  function renderProfile(freelancer, freelancers, summary, players) {
    const stats = summary.freelancerStats.get(freelancer.id);
    const rankedFreelancers = freelancers
      .map((entry) => {
        const record = summary.freelancerStats.get(entry.id);
        return {
          freelancer: entry,
          games: record.games,
          winRate: record.games > 0 ? record.wins / record.games : null
        };
      })
      .sort((a, b) => {
        if (a.winRate === null && b.winRate !== null) return 1;
        if (b.winRate === null && a.winRate !== null) return -1;
        if (a.winRate !== b.winRate) return (b.winRate ?? 0) - (a.winRate ?? 0);
        if (a.games !== b.games) return b.games - a.games;
        return a.freelancer.name.localeCompare(b.freelancer.name);
      });
    const rank = rankedFreelancers.findIndex((entry) => entry.freelancer.id === freelancer.id) + 1;
    const winRate = stats.games > 0 ? stats.wins / stats.games : null;

    document.title = `${freelancer.name} Stats | Atlas Reactor Tools`;
    setText("#profile-name", freelancer.name);
    setText("#profile-details", [
      freelancer.role,
      formatLabel(freelancer.affiliation),
      `${formatInteger(freelancer.hitPoints)} HP`
    ].join(" · "));
    setText("#profile-rank", formatInteger(rank));
    setText("#profile-win-rate", formatRate(winRate));
    setText("#profile-pick-rate", formatRate(summary.gameCount > 0 ? stats.games / summary.gameCount : null));
    setText("#profile-games", formatInteger(stats.games));
    setText("#profile-corrected-win-rate", "—");

    const averageMetrics = getAverageMetrics(stats);
    const peerAverages = getPeerAverageMetrics(freelancers, summary.freelancerStats, freelancer);
    setText("#profile-average-takedowns", formatAverage(averageMetrics?.takedowns ?? null));
    setText("#profile-average-deaths", formatAverage(averageMetrics?.deaths ?? null));
    setText("#profile-average-deathblows", formatAverage(averageMetrics?.deathblows ?? null));
    setText("#profile-average-damage", formatAverage(averageMetrics?.damage ?? null));
    setText("#profile-average-healing", formatAverage(averageMetrics?.healing ?? null));
    setText("#profile-average-received", formatAverage(averageMetrics?.received ?? null));
    renderMetricDelta("#profile-delta-takedowns", averageMetrics?.takedowns ?? null, peerAverages.takedowns, true, freelancer.role);
    renderMetricDelta("#profile-delta-deaths", averageMetrics?.deaths ?? null, peerAverages.deaths, false, freelancer.role);
    renderMetricDelta("#profile-delta-deathblows", averageMetrics?.deathblows ?? null, peerAverages.deathblows, true, freelancer.role);
    renderMetricDelta("#profile-delta-damage", averageMetrics?.damage ?? null, peerAverages.damage, true, freelancer.role);
    renderMetricDelta("#profile-delta-healing", averageMetrics?.healing ?? null, peerAverages.healing, true, freelancer.role);
    renderMetricDelta("#profile-delta-received", averageMetrics?.received ?? null, peerAverages.received, false, freelancer.role);

    profileImage.src = freelancer.image;
    profileImage.alt = `${freelancer.name} portrait`;

    qualifiedPlayers = createQualifiedPlayers(freelancer, summary, players)
      .map((player, index) => ({ ...player, rank: index + 1 }));
    updatePlayerSortIndicators();
    renderPlayerTable();
    renderMapTable(summary);
    status.hidden = true;
    content.hidden = false;
  }

  function updateModeText() {
    const modeLabel = window.atlasGameMode.label(selectedGameMode);
    profileModeLabel.textContent = `${modeLabel.toUpperCase()} MATCH PROFILE`;
    mapSectionNote.textContent = `Win rate and pick rate for this freelancer on each map. Pick rate is based on all ${modeLabel} games played on that map.`;
    playerSectionNote.textContent = `Players with at least ${MIN_PLAYER_GAMES} ${modeLabel} games on this freelancer. Select a column heading to sort.`;
    footerModeLabel.firstChild.textContent = `${modeLabel.toUpperCase()} GAME STATS `;
  }

  function renderSelectedMode() {
    const summary = summarizeGames(
      loadedProfileData.games,
      loadedProfileData.freelancers,
      loadedProfileData.maps,
      loadedProfileData.freelancer.id,
      selectedGameMode
    );
    renderProfile(
      loadedProfileData.freelancer,
      loadedProfileData.freelancers,
      summary,
      loadedProfileData.players
    );
  }

  async function loadProfile() {
    if (!freelancerId) {
      showError("No freelancer was selected. Return to the roster and choose one.");
      return;
    }

    try {
      const [freelancerResponse, games, playerResponse, mapResponse] = await Promise.all([
        fetch("data/freelancers.json"),
        window.loadGameDataShards("data/games/"),
        fetch("data/players.json"),
        fetch("data/maps.json")
      ]);
      const failedResponse = [freelancerResponse, playerResponse, mapResponse].find((response) => !response.ok);
      if (failedResponse) {
        throw new Error(`Could not load ${failedResponse.url} (${failedResponse.status}).`);
      }

      const [freelancerData, players, mapData] = await Promise.all([
        freelancerResponse.json(),
        playerResponse.json(),
        mapResponse.json()
      ]);
      if (!freelancerData || !Array.isArray(freelancerData.freelancers)) {
        throw new Error("Freelancer data has an invalid format.");
      }
      if (!games || typeof games !== "object" || Array.isArray(games)) {
        throw new Error("Game data has an invalid format.");
      }
      if (!players || typeof players !== "object" || Array.isArray(players)) {
        throw new Error("Player data has an invalid format.");
      }
      if (!mapData || !Array.isArray(mapData.maps) || mapData.maps.some((map) => !map.id || !map.name)) {
        throw new Error("Map data has an invalid format.");
      }
      const freelancer = freelancerData.freelancers.find((entry) => entry.id === freelancerId);
      if (!freelancer) {
        showError("That freelancer could not be found. Return to the roster and choose another.");
        return;
      }
      if (freelancerData.freelancers.some((entry) => !entry.id || !entry.name || !entry.image)) {
        throw new Error("Freelancer data is missing an id, name, or portrait path.");
      }

      loadedProfileData = {
        freelancer,
        freelancers: freelancerData.freelancers,
        games,
        maps: mapData.maps,
        players
      };
      renderSelectedMode();
    } catch (error) {
      console.error("Failed to load freelancer profile.", error);
      showError(`Unable to load freelancer statistics: ${error.message}`);
    }
  }

  profileImage.addEventListener("error", () => {
    profileImage.hidden = true;
    profileImageFallback.textContent = profileImage.alt.charAt(0);
    profileImageFallback.hidden = false;
  }, { once: true });

  document.addEventListener("atlas:game-mode-change", (event) => {
    selectedGameMode = event.detail.mode;
    updateModeText();
    if (loadedProfileData) renderSelectedMode();
  });

  function activateTab(tab, focus = false) {
    tabs.forEach((currentTab) => {
      const selected = currentTab === tab;
      currentTab.setAttribute("aria-selected", String(selected));
      currentTab.tabIndex = selected ? 0 : -1;
      document.getElementById(currentTab.getAttribute("aria-controls")).hidden = !selected;
    });
    if (focus) tab.focus();
  }

  tabs.forEach((tab, index) => {
    tab.addEventListener("click", () => activateTab(tab));
    tab.addEventListener("keydown", (event) => {
      let nextIndex;
      if (event.key === "ArrowRight") nextIndex = (index + 1) % tabs.length;
      else if (event.key === "ArrowLeft") nextIndex = (index - 1 + tabs.length) % tabs.length;
      else if (event.key === "Home") nextIndex = 0;
      else if (event.key === "End") nextIndex = tabs.length - 1;
      else return;
      event.preventDefault();
      activateTab(tabs[nextIndex], true);
    });
  });

  playerSearch.addEventListener("input", renderPlayerTable);
  playerSortButtons.forEach((button) => {
    button.addEventListener("click", () => {
      const key = button.dataset.sortKey;
      if (playerSortState.key === key) {
        playerSortState.direction = playerSortState.direction === "ascending" ? "descending" : "ascending";
      } else {
        playerSortState = {
          key,
          direction: key === "rank" || key === "name" ? "ascending" : "descending"
        };
      }
      updatePlayerSortIndicators();
      renderPlayerTable();
    });
  });

  updateModeText();
  loadProfile();
})();
