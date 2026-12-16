// js/tabs/games-history.js
import { getRangeCutoffMs, normalizeMapName } from "../utils/statistics.js";

const PAGE_SIZE = 10;

const dateFmt = new Intl.DateTimeFormat(undefined, {
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

const historyState = {
  search: "",
  visibleLimit: PAGE_SIZE,
};

let filteredMatches = [];
let freelancerLookup = new Map();

function buildFreelancerLookup(db) {
  const map = new Map();
  for (const fl of db.getAllFreelancers()) {
    map.set(fl.name.toLowerCase(), fl);
    map.set(fl.id.toLowerCase(), fl);
  }
  return map;
}

function getTeamScore(teamPlayers, allPlayers) {
  // Prefer explicit match score if present on player/match, otherwise sum enemy deaths (takedown/kill score)
  if (typeof teamPlayers[0]?.teamScore === "number") {
    return teamPlayers[0].teamScore;
  }
  const teamId = teamPlayers[0]?.team;
  const enemyDeaths = allPlayers
    .filter((p) => p.team !== teamId)
    .reduce((sum, p) => sum + (p.deaths || 0), 0);
  return enemyDeaths;
}

function renderTeamSlots(players) {
  return players
    .map((p) => {
      const fl = freelancerLookup.get(String(p.freelancer || "").toLowerCase());
      const imgSrc = fl?.image || "";
      const flName = fl?.name || p.freelancer || "Unknown";
      const userName = p.user.slice(0, -4) || "Unknown";

      return `
        <div class="match-player-slot">
          <div class="match-fl-thumb" title="${flName}">
            ${imgSrc ? `<img src="${imgSrc}" alt="${flName}" loading="lazy" />` : `<span>?</span>`}
          </div>
          
            ${userName}
          </a>
        </div>
      `;
    })
    .join("");
}

function renderMatchCard(match, index) {
  const mapName = normalizeMapName(match.map);
  const dateStr = match.date instanceof Date && !Number.isNaN(match.date.getTime())
    ? dateFmt.format(match.date)
    : "Unknown date";
  const turnsStr = match.turns ? `${match.turns} TURNS` : "— TURNS";

  // Split players into Team A (left) and Team B (right)
  const teamIds = [...new Set(match.players.map((p) => p.team))];
  const leftTeamId = teamIds[0];
  const rightTeamId = teamIds[1];

  const leftPlayers = match.players.filter((p) => p.team === leftTeamId);
  const rightPlayers = match.players.filter((p) => p.team === rightTeamId);

  const leftWon = leftPlayers.some((p) => p.won);
  const rightWon = rightPlayers.some((p) => p.won);

  const leftScore =
    typeof match.scoreA === "number" ? match.scoreA : getTeamScore(leftPlayers, match.players);
  const rightScore =
    typeof match.scoreB === "number" ? match.scoreB : getTeamScore(rightPlayers, match.players);

  const matchId = match.id ?? match.matchId ?? index;

  return `
    <article
      class="match-card clickable-row"
      data-match-id="${encodeURIComponent(String(matchId))}"
      tabindex="0"
      role="button"
      aria-label="View match details on ${mapName}"
    >
      <header class="match-card-meta">
        <span class="match-meta-date">${dateStr}</span>
        <span class="match-meta-map">${mapName.toUpperCase()}</span>
        <span class="match-meta-turns">${turnsStr}</span>
      </header>

      <div class="match-card-body">
        <div class="match-team match-team--left ${leftWon ? "is-winner" : "is-loser"}">
          ${renderTeamSlots(leftPlayers)}
        </div>

        <div class="match-score-box">
          <span class="match-score ${leftWon ? "stat-pos" : "stat-neg"}">${leftScore}</span>
          <span class="match-score-sep">-</span>
          <span class="match-score ${rightWon ? "stat-pos" : "stat-neg"}">${rightScore}</span>
        </div>

        <div class="match-team match-team--right ${rightWon ? "is-winner" : "is-loser"}">
          ${renderTeamSlots(rightPlayers)}
        </div>
      </div>
    </article>
  `;
}

function renderList(panel) {
  const listEl = panel.querySelector("#history-list");
  const countEl = panel.querySelector("#history-results-count");
  const loadMoreWrap = panel.querySelector("#history-load-more-wrap");
  const loadMoreBtn = panel.querySelector("#history-load-more");

  const visible = filteredMatches.slice(0, historyState.visibleLimit);
  countEl.textContent = `SHOWING ${visible.length} OF ${filteredMatches.length} MATCHES`;

  if (visible.length === 0) {
    listEl.innerHTML = `<p class="empty-state">No matches found for your current search or filter.</p>`;
    loadMoreWrap.hidden = true;
    return;
  }

  listEl.innerHTML = visible.map((m, idx) => renderMatchCard(m, idx)).join("");

  const remaining = filteredMatches.length - visible.length;
  if (remaining > 0) {
    loadMoreWrap.hidden = false;
    loadMoreBtn.textContent = `LOAD ${Math.min(PAGE_SIZE, remaining)} MORE MATCHES (${remaining} REMAINING)`;
  } else {
    loadMoreWrap.hidden = true;
  }
}

export function init(panel) {
  panel.innerHTML = `
    <div class="panel-toolbar">
      <label class="search-box">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <circle cx="11" cy="11" r="7"></circle>
          <path d="m20 20-3.5-3.5"></path>
        </svg>
        <input
          type="search"
          id="history-search"
          placeholder="Search player, freelancer, or map..."
          autocomplete="off"
        />
        <kbd>/</kbd>
      </label>

      <p class="results-count" id="history-results-count"></p>
    </div>

    <div class="history-list" id="history-list"></div>

    <div class="history-load-more-wrap" id="history-load-more-wrap" hidden>
      <button type="button" class="load-more-btn" id="history-load-more">LOAD MORE</button>
    </div>
  `;

  const searchInput = panel.querySelector("#history-search");
  searchInput.addEventListener("input", () => {
    historyState.search = searchInput.value.trim().toLowerCase();
    historyState.visibleLimit = PAGE_SIZE;
    applyFilterAndRender(panel);
  });

  // Focus search on "/" key when Game History tab is active
  document.addEventListener("keydown", (e) => {
    if (
      e.key === "/" &&
      !panel.hidden &&
      document.activeElement !== searchInput &&
      !["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName)
    ) {
      e.preventDefault();
      searchInput.focus();
    }
  });

  panel.querySelector("#history-load-more").addEventListener("click", () => {
    historyState.visibleLimit += PAGE_SIZE;
    renderList(panel);
  });

  // Event delegation for clicking a match card (.clickable-row)
  panel.querySelector("#history-list").addEventListener("click", (e) => {
    // Allow direct clicks on player links without hijacking navigation
    if (e.target.closest("a")) return;

    const card = e.target.closest(".clickable-row");
    if (!card) return;
    location.hash = `#match/${card.dataset.matchId}`;
  });

  panel.querySelector("#history-list").addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    if (e.target.closest("a")) return;
    const card = e.target.closest(".clickable-row");
    if (!card) return;
    e.preventDefault();
    location.hash = `#match/${card.dataset.matchId}`;
  });
}

let cachedDb = null;
let cachedMode = "PvP";
let cachedRange = "all";

function applyFilterAndRender(panel) {
  if (!cachedDb) return;

  const cutoffMs = getRangeCutoffMs(cachedRange);
  const query = historyState.search;

  const matches = cachedDb.getAllMatches();
  const results = [];

  // Iterate newest-first
  for (let i = matches.length - 1; i >= 0; i--) {
    const m = matches[i];
    if (cachedMode && m.gametype !== cachedMode) continue;
    if (m.date.getTime() < cutoffMs) continue;

    if (query) {
      const mapMatch = normalizeMapName(m.map).toLowerCase().includes(query);
      const playerOrFlMatch = m.players.some((p) => {
        const userStr = String(p.user || "").toLowerCase();
        const rawFl = String(p.freelancer || "").toLowerCase();
        const resolvedFl = freelancerLookup.get(rawFl)?.name.toLowerCase() || rawFl;
        return userStr.includes(query) || resolvedFl.includes(query);
      });

      if (!mapMatch && !playerOrFlMatch) continue;
    }

    results.push(m);
  }

  filteredMatches = results;
  renderList(panel);
}

export function render(panel, db, mode, range) {
  cachedDb = db;
  cachedMode = mode;
  cachedRange = range;
  freelancerLookup = buildFreelancerLookup(db);
  historyState.visibleLimit = PAGE_SIZE;

  applyFilterAndRender(panel);
  return filteredMatches.length;
}
