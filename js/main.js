"use strict";

(() => {
  const search = document.querySelector("#freelancer-search");
  const total = document.querySelector("#roster-total");
  const resultCount = document.querySelector("#results-count");
  const emptyState = document.querySelector("#empty-state");
  const loadStatus = document.querySelector("#load-status");
  const statsScroll = document.querySelector("#stats-scroll");
  const rows = document.querySelector("#freelancer-rows");
  const modeEyebrow = document.querySelector("#mode-eyebrow");
  const modeSubtitle = document.querySelector("#mode-subtitle");
  const footerModeLabel = document.querySelector("#footer-mode-label");
  const DELTA_PRIOR_GAMES = 20;
  const integerFormatter = new Intl.NumberFormat("en-US");
  const sortButtons = [...document.querySelectorAll(".sort-button")];
  const percentFormatter = new Intl.NumberFormat("en-US", {
    style: "percent",
    maximumFractionDigits: 1
  });
  let rosterRows = [];
  let sortState = { key: "rank", direction: "ascending" };
  let selectedGameMode = window.atlasGameMode.current();
  let loadedRosterData = null;


  document.getElementById('query-test').addEventListener('click', async () => {
    const button = document.getElementById('query-test');
    button.disabled = true; // Prevent double-clicks while loading

    try {
      // 1. Fetch data from the REST API
      const response = await fetch('https://stats-production.evos.live/api/advancedstats?populate=*', {
        method: 'GET',
        headers: {
          'Accept': 'application/json'
        }
      });

      if (!response.ok) {
        throw new Error(`HTTP Error: ${response.status}`);
      }

      // 2. Parse JSON and format it nicely (2-space indentation)
      const data = await response.json();
      const jsonString = JSON.stringify(data, null, 2);

      // 3. Create a Blob and trigger the file download
      const blob = new Blob([jsonString], { type: 'application/json' });
      const downloadUrl = URL.createObjectURL(blob);

      const link = document.createElement('a');
      link.href = downloadUrl;
      link.download = 'api-result.json'; // Name of the downloaded file
      document.body.appendChild(link);
      link.click();

      // 4. Clean up the temporary link and URL
      document.body.removeChild(link);
      URL.revokeObjectURL(downloadUrl);

    } catch (error) {
      console.error('Download failed:', error);
      alert('Failed to fetch or download the data.');
    } finally {
      button.disabled = false;
    }
  });

  function createPortrait(freelancer) {
    const image = document.createElement("img");
    image.className = "freelancer-portrait";
    image.src = freelancer.image;
    image.alt = `${freelancer.name} portrait`;
    image.loading = "lazy";
    image.decoding = "async";
    image.addEventListener("error", () => {
      const placeholder = document.createElement("span");
      placeholder.className = "portrait-placeholder";
      placeholder.textContent = freelancer.name.charAt(0);
      placeholder.setAttribute("role", "img");
      placeholder.setAttribute("aria-label", `${freelancer.name} portrait unavailable`);
      image.replaceWith(placeholder);
    }, { once: true });
    return image;
  }

  function createCell(value, className = "") {
    const cell = document.createElement("td");
    if (className) cell.className = className;
    cell.textContent = value;
    return cell;
  }

  function createPortraitCell(freelancer) {
    const cell = document.createElement("td");
    cell.className = "portrait-cell";
    cell.append(createPortrait(freelancer));
    return cell;
  }

  function createFreelancerCell(freelancer) {
    const cell = document.createElement("td");
    cell.className = "freelancer-name";
    cell.append(createFreelancerLink(freelancer));
    return cell;
  }

  function createFreelancerLink(freelancer) {
    const link = document.createElement("a");
    link.className = "freelancer-link";
    link.href = `html/freelancer.html?id=${encodeURIComponent(freelancer.id)}`;
    link.textContent = freelancer.name;
    return link;
  }

  function normalizeSearchValue(value) {
    return value.toLocaleLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  }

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

  function summarizeGames(games, freelancers, players, gameMode) {
    const freelancerStats = new Map(freelancers.map((freelancer) => [
      freelancer.id,
      { games: 0, wins: 0, players: new Map() }
    ]));
    const playerStats = new Map();
    let gameCount = 0;

    Object.values(games).forEach((game) => {
      if (game.gameMode !== gameMode) return;
      if (!Array.isArray(game.participants)) {
        throw new Error(`${window.atlasGameMode.label(gameMode)} game ${game.id || "(unknown)"} has no participant list.`);
      }

      gameCount++;
      game.participants.forEach((participant) => {
        const freelancer = freelancerStats.get(participant.characterId);
        if (!freelancer || !participant.playerId || typeof participant.won !== "boolean") {
          throw new Error(`${window.atlasGameMode.label(gameMode)} game ${game.id || "(unknown)"} contains invalid participant data.`);
        }

        freelancer.games++;
        if (participant.won) freelancer.wins++;

        const freelancerPlayer = freelancer.players.get(participant.playerId) || { games: 0, wins: 0 };
        freelancerPlayer.games++;
        if (participant.won) freelancerPlayer.wins++;
        freelancer.players.set(participant.playerId, freelancerPlayer);

        const player = playerStats.get(participant.playerId) || { games: 0, wins: 0 };
        player.games++;
        if (participant.won) player.wins++;
        playerStats.set(participant.playerId, player);
      });
    });

    return { freelancerStats, playerStats, gameCount, players };
  }

  function getBestPlayer(freelancerStats, playerStats, players) {
    const qualifiedPlayers = [...freelancerStats.players.entries()]
      .map(([playerId, freelancerRecord]) => {
        const overall = playerStats.get(playerId);
        const otherGames = overall.games - freelancerRecord.games;
        const otherWins = overall.wins - freelancerRecord.wins;
        const otherWinRate = otherGames > 0 ? otherWins / otherGames : null;
        const freelancerWinRate = freelancerStats.games > 0
          ? freelancerStats.wins / freelancerStats.games
          : null;
        const delta = otherWinRate === null || freelancerWinRate === null
          ? null
          : (freelancerRecord.wins - freelancerRecord.games * (otherWinRate + freelancerWinRate - 0.5))
            / (freelancerRecord.games + DELTA_PRIOR_GAMES);
        return { playerId, freelancer: freelancerRecord, overall, delta };
      })
      .filter((player) => player.delta !== null)
      .sort((a, b) => {
        if (a.delta !== b.delta) return b.delta - a.delta;
        if (a.freelancer.games !== b.freelancer.games) return b.freelancer.games - a.freelancer.games;
        return a.playerId.localeCompare(b.playerId);
      });

    if (qualifiedPlayers.length === 0) return null;

    const bestPlayer = qualifiedPlayers[0];
    return {
      name: players[bestPlayer.playerId]?.name || bestPlayer.playerId,
      overall: bestPlayer.overall,
      freelancer: bestPlayer.freelancer,
      delta: bestPlayer.delta
    };
  }

  function createRankedRoster(summary, freelancers) {
    const rankedRoster = freelancers.map((freelancer) => {
      const stats = summary.freelancerStats.get(freelancer.id);
      const bestPlayer = getBestPlayer(stats, summary.playerStats, summary.players);
      return {
        freelancer,
        rank: 0,
        games: stats.games,
        winRate: stats.games > 0 ? stats.wins / stats.games : null,
        pickRate: summary.gameCount > 0 ? stats.games / summary.gameCount : null,
        bestPlayerName: bestPlayer?.name || null,
        playerWinRate: bestPlayer ? bestPlayer.overall.wins / bestPlayer.overall.games : null,
        bestWinRate: bestPlayer ? bestPlayer.freelancer.wins / bestPlayer.freelancer.games : null,
        bestGames: bestPlayer?.freelancer.games ?? null,
        bestDelta: bestPlayer?.delta ?? null
      };
    });

    rankedRoster.sort((a, b) => {
      if (a.winRate === null && b.winRate !== null) return 1;
      if (b.winRate === null && a.winRate !== null) return -1;
      if (a.winRate !== b.winRate) return (b.winRate ?? 0) - (a.winRate ?? 0);
      if (a.games !== b.games) return b.games - a.games;
      return a.freelancer.name.localeCompare(b.freelancer.name);
    });
    rankedRoster.forEach((entry, index) => {
      entry.rank = index + 1;
    });
    return rankedRoster;
  }

  function createRow(data) {
    const row = document.createElement("tr");

    row.append(
      createCell(formatInteger(data.rank), "rank-cell"),
      createPortraitCell(data.freelancer),
      createFreelancerCell(data.freelancer),
      createCell(formatRate(data.winRate), "number-cell"),
      createCell(formatRate(data.pickRate), "number-cell"),
      createCell(formatInteger(data.games), "number-cell"),
      createCell("—", "number-cell placeholder-cell"),
      createCell(data.bestPlayerName || "—", "best-player-name group-start-cell"),
      createCell(formatRate(data.playerWinRate), "number-cell"),
      createCell(formatRate(data.bestWinRate), "number-cell"),
      createCell(data.bestGames === null ? "—" : formatInteger(data.bestGames), "number-cell"),
      createCell(formatDelta(data.bestDelta), "number-cell")
    );
    return row;
  }

  function compareRows(a, b) {
    const valueA = sortState.key === "name" ? a.freelancer.name : a[sortState.key];
    const valueB = sortState.key === "name" ? b.freelancer.name : b[sortState.key];
    if (valueA === null && valueB !== null) return 1;
    if (valueB === null && valueA !== null) return -1;

    let comparison = typeof valueA === "string"
      ? valueA.localeCompare(valueB, undefined, { sensitivity: "base" })
      : (valueA ?? 0) - (valueB ?? 0);
    if (comparison === 0) comparison = a.rank - b.rank;
    return sortState.direction === "ascending" ? comparison : -comparison;
  }

  function updateSortIndicators() {
    sortButtons.forEach((button) => {
      const header = button.closest("th");
      const active = button.dataset.sortKey === sortState.key;
      header.setAttribute("aria-sort", active ? sortState.direction : "none");
      button.setAttribute("aria-label", active
        ? `${button.textContent.trim()}, sorted ${sortState.direction}. Activate to reverse.`
        : `Sort by ${button.textContent.trim()}`);
    });
  }

  function renderRoster(query) {
    const normalizedQuery = normalizeSearchValue(query);
    const visibleFreelancers = rosterRows
      .filter((entry) => normalizeSearchValue(entry.freelancer.name).includes(normalizedQuery))
      .sort(compareRows);
    const fragment = document.createDocumentFragment();

    visibleFreelancers.forEach((freelancer) => {
      fragment.append(createRow(freelancer));
    });

    rows.replaceChildren(fragment);
    resultCount.textContent = `Showing ${visibleFreelancers.length} of ${rosterRows.length} freelancers · ${formatInteger(gameCount)} ${window.atlasGameMode.label(selectedGameMode)} games`;
    emptyState.hidden = visibleFreelancers.length > 0;
  }

  let gameCount = 0;

  function updateModeText() {
    const modeLabel = window.atlasGameMode.label(selectedGameMode);
    modeEyebrow.textContent = `ATLAS REACTOR / ${modeLabel.toUpperCase()} MATCH STATS`;
    modeSubtitle.textContent = `Performance in ${modeLabel} games across the freelancer roster.`;
    loadStatus.textContent = `Loading freelancer and ${modeLabel} game data...`;
    footerModeLabel.firstChild.textContent = `${modeLabel.toUpperCase()} GAME STATS `;
  }

  function renderSelectedMode() {
    const summary = summarizeGames(
      loadedRosterData.games,
      loadedRosterData.freelancers,
      loadedRosterData.players,
      selectedGameMode
    );
    gameCount = summary.gameCount;
    rosterRows = createRankedRoster(summary, loadedRosterData.freelancers);
    total.textContent = String(rosterRows.length);
    loadStatus.hidden = true;
    statsScroll.hidden = false;
    updateSortIndicators();
    renderRoster(search.value);
  }

  async function loadRoster() {
    try {
      const [freelancerResponse, games, playerResponse] = await Promise.all([
        fetch("data/freelancers.json"),
        window.loadGameDataShards("data/games/"),
        fetch("data/players.json")
      ]);
      const failedResponse = [freelancerResponse, playerResponse].find((response) => !response.ok);
      if (failedResponse) {
        throw new Error(`Could not load ${failedResponse.url} (${failedResponse.status}).`);
      }

      const [freelancerData, players] = await Promise.all([
        freelancerResponse.json(),
        playerResponse.json()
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
      if (freelancerData.freelancers.some((freelancer) => !freelancer.id || !freelancer.name || !freelancer.image)) {
        throw new Error("Freelancer data is missing an id, name, or portrait path.");
      }

      loadedRosterData = { games, freelancers: freelancerData.freelancers, players };
      renderSelectedMode();
    } catch (error) {
      console.error("Failed to load freelancer statistics.", error);
      loadStatus.classList.add("is-error");
      loadStatus.textContent = `Unable to load freelancer statistics: ${error.message}`;
      resultCount.textContent = "Statistics unavailable";
    }
  }

  search.addEventListener("input", () => renderRoster(search.value));
  document.addEventListener("atlas:game-mode-change", (event) => {
    selectedGameMode = event.detail.mode;
    updateModeText();
    if (loadedRosterData) renderSelectedMode();
  });
  sortButtons.forEach((button) => {
    button.addEventListener("click", () => {
      const key = button.dataset.sortKey;
      if (sortState.key === key) {
        sortState.direction = sortState.direction === "ascending" ? "descending" : "ascending";
      } else {
        sortState = {
          key,
          direction: key === "rank" || key === "name" ? "ascending" : "descending"
        };
      }
      updateSortIndicators();
      renderRoster(search.value);
    });
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "/" && document.activeElement !== search && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      search.focus();
    }
  });

  updateModeText();
  loadRoster();
})();
