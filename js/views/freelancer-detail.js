// js/views/freelancer-detail.js
import { computeFreelancerDetailStats } from "../utils/statistics.js";

const ROLE_ICONS = {
  Firepower: "assets/Role-Firepower.webp",
  Frontline: "assets/Role-Frontline.webp",
  Support: "assets/Role-Support.webp",
};

const MODE_LABELS = {
  PvP: "Normal",
  FourLancer: "4 Lancers",
};

const intFmt = new Intl.NumberFormat("en-US");
const formatInt = (n) => intFmt.format(n).replace(/,/g, "'");
const formatPct = (v) => (v == null ? "—" : `${(v * 100).toFixed(2)}%`);
const formatNum = (v, d = 1) => (v == null ? "—" : v.toFixed(d));
const formatDelta = (v) => {
  if (v == null) return "—";
  const pct = (v * 100).toFixed(2);
  return v >= 0 ? `+${pct}%` : `${pct}%`;
};

const detailState = {
  activeSubTab: "matchups",
  minLeaderboardGames: 5,
  matchupSort: { key: "againstGames", dir: "desc" },
  mapSort: { key: "winRate", dir: "desc" },
  lbSort: { key: "score", dir: "desc" },
};

function sortList(items, getVal, dir) {
  return [...items].sort((a, b) => {
    const valA = getVal(a);
    const valB = getVal(b);
    if (valA == null && valB == null) return 0;
    if (valA == null) return 1;
    if (valB == null) return -1;
    const cmp = typeof valA === "string" ? valA.localeCompare(valB) : valA - valB;
    return dir === "asc" ? cmp : -cmp;
  });
}

export function renderFreelancerDetail(
  container,
  db,
  freelancerId,
  mode = "PvP",
  range = "all",
  returnTab = "freelancers"
) {
  const data = computeFreelancerDetailStats(db, freelancerId, mode, range);

  if (!data) {
    container.innerHTML = `
      <div class="detail-topbar">
        <a href="#${returnTab}" class="back-btn">← Back</a>
      </div>
      <p class="empty-state">Freelancer "${freelancerId}" not found.</p>
    `;
    return;
  }

  const { entry } = data;
  const fl = entry.freelancer;
  const modeLabel = MODE_LABELS[mode] || mode;

  container.innerHTML = `
    <div class="detail-topbar">
      <a href="#${returnTab}" class="back-btn">← Back</a>
      <span class="detail-mode-badge">${modeLabel.toUpperCase()} PROFILE</span>
    </div>

    <header class="fl-profile-hero">
      <img class="fl-profile-portrait" src="${fl.image}" alt="${fl.name}" />
      <div class="fl-profile-meta">
        <div class="fl-profile-eyebrow">
          <img src="${ROLE_ICONS[fl.role]}" alt="" />
          <span>${fl.role.toUpperCase()} · ${fl.affiliation.toUpperCase()} · ${fl.hitPoints} HP</span>
        </div>
        <h1 class="fl-profile-name">${fl.name}</h1>
        <div class="fl-hints-strip">
          <span>WIN RATE <strong>${formatPct(entry.winRate)}</strong></span>
          <span>PICK RATE <strong>${formatPct(entry.pickRate)}</strong></span>
          <span>GAMES <strong>${formatInt(entry.games)}</strong></span>
          <span>HEALTH <strong>${fl.hints.health}/10</strong></span>
          <span>DAMAGE <strong>${fl.hints.damage}/10</strong></span>
          <span>SURVIVAL <strong>${fl.hints.survival}/10</strong></span>
        </div>
      </div>
    </header>

    <nav class="tool-nav detail-subnav" aria-label="Freelancer sections">
      <button type="button" class="nav-item ${detailState.activeSubTab === "matchups" ? "is-active" : ""}" data-subtab="matchups">
        <span class="nav-icon">01</span> Matchups &amp; Team Comps
      </button>
      <button type="button" class="nav-item ${detailState.activeSubTab === "maps" ? "is-active" : ""}" data-subtab="maps">
        <span class="nav-icon">02</span> Maps
      </button>
      <button type="button" class="nav-item ${detailState.activeSubTab === "leaderboard" ? "is-active" : ""}" data-subtab="leaderboard">
        <span class="nav-icon">03</span> Leaderboard
      </button>
      <button type="button" class="nav-item ${detailState.activeSubTab === "stats" ? "is-active" : ""}" data-subtab="stats">
        <span class="nav-icon">04</span> Detailed Statistics
      </button>
    </nav>

    <div id="detail-subpanel" class="detail-subpanel"></div>
  `;

  container.querySelectorAll("[data-subtab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      detailState.activeSubTab = btn.dataset.subtab;
      container.querySelectorAll("[data-subtab]").forEach((b) => {
        b.classList.toggle("is-active", b === btn);
      });
      renderSubTab(container.querySelector("#detail-subpanel"), data, modeLabel);
    });
  });

  renderSubTab(container.querySelector("#detail-subpanel"), data, modeLabel);
}

function renderSubTab(panel, data, modeLabel) {
  switch (detailState.activeSubTab) {
    case "matchups":
      renderMatchupsTab(panel, data);
      break;
    case "maps":
      renderMapsTab(panel, data);
      break;
    case "leaderboard":
      renderLeaderboardTab(panel, data);
      break;
    case "stats":
      renderDetailedStatsTab(panel, data, modeLabel);
      break;
  }
}
/* --- TAB 1: MATCHUPS & TEAM COMPS --- */
function renderMatchupsTab(panel, data) {
  const { entry, relations } = data;
  const flName = entry.freelancer.name;
  const { key, dir } = detailState.matchupSort;

  const getVal = (r) => {
    switch (key) {
      case "name":
        return r.freelancer.name;
      case "againstWinRate":
        return r.againstWinRate;
      case "againstDelta":
        return r.againstDelta;
      case "againstGames":
        return r.againstGames;
      case "withWinRate":
        return r.withWinRate;
      case "withDelta":
        return r.withDelta;
      case "withGames":
        return r.withGames;
      default:
        return r.againstGames;
    }
  };

  const sorted = sortList(relations, getVal, dir);

  panel.innerHTML = `
    <div class="table-wrap">
      <table class="data-table">
        <thead>
          <tr class="group-header-row">
            <th colspan="2" class="group-header-blank"></th>
            <th colspan="3" class="group-header group-divider">Against Enemy Freelancer</th>
            <th colspan="3" class="group-header group-divider">Teamed With Freelancer</th>
          </tr>
          <tr class="col-header-row">
            <th class="col-icon">Icon</th>
            <th class="sortable" data-sort="name">Freelancer</th>

            <th class="sortable col-num group-divider" data-sort="againstWinRate">${flName} Win</th>
            <th class="sortable col-num" data-sort="againstDelta">Delta</th>
            <th class="sortable col-num" data-sort="againstGames">Games</th>

            <th class="sortable col-num group-divider" data-sort="withWinRate">${flName} Win</th>
            <th class="sortable col-num" data-sort="withDelta">Delta</th>
            <th class="sortable col-num" data-sort="withGames">Games</th>
          </tr>
        </thead>
        <tbody>
          ${sorted
            .map((r) => {
              const other = r.freelancer;
              const agWrClass = r.againstWinRate == null ? "" : r.againstWinRate >= 0.5 ? "stat-pos" : "stat-neg";
              const agDeltaClass = r.againstDelta == null ? "" : r.againstDelta >= 0 ? "stat-pos" : "stat-neg";
              const wWrClass = r.withWinRate == null ? "" : r.withWinRate >= 0.5 ? "stat-pos" : "stat-neg";
              const wDeltaClass = r.withDelta == null ? "" : r.withDelta >= 0 ? "stat-pos" : "stat-neg";

              return `
                <tr class="clickable-row">
                  <td class="col-icon">
                    <img class="fl-avatar" src="${other.image}" alt="" loading="lazy" />
                  </td>
                  <td class="name-cell">
                    <a href="#freelancer/${other.id}" class="fl-link">
                      ${other.name}
                    </a>
                  </td>

                  <td class="col-num mono-val group-divider ${agWrClass}">${formatPct(r.againstWinRate)}</td>
                  <td class="col-num mono-val ${agDeltaClass}">${formatDelta(r.againstDelta)}</td>
                  <td class="col-num mono-val">${formatInt(r.againstGames)}</td>

                  <td class="col-num mono-val group-divider ${wWrClass}">${formatPct(r.withWinRate)}</td>
                  <td class="col-num mono-val ${wDeltaClass}">${formatDelta(r.withDelta)}</td>
                  <td class="col-num mono-val">${formatInt(r.withGames)}</td>
                </tr>
              `;
            })
            .join("")}
        </tbody>
      </table>
    </div>
  `;

  bindSortHeaders(panel, detailState.matchupSort, () => renderMatchupsTab(panel, data));
}

/* --- TAB 2: MAPS --- */
function renderMapsTab(panel, data) {
  const { maps } = data;
  const { key, dir } = detailState.mapSort;

  const sorted = sortList(maps, (m) => m[key], dir);

  panel.innerHTML = `
    <div class="table-wrap">
      <table class="data-table">
        <thead>
          <tr class="col-header-row">
            <th class="sortable" data-sort="map">Map</th>
            <th class="sortable col-num" data-sort="games">Games</th>
            <th class="sortable col-num" data-sort="pickRate">Map Share</th>
            <th class="sortable col-num" data-sort="winRate">Win Rate</th>
            <th class="sortable col-num" data-sort="delta">Delta</th>
          </tr>
        </thead>
        <tbody>
          ${
            sorted.length === 0
              ? `<tr><td colspan="5" class="empty-state">No map data available in this filter.</td></tr>`
              : sorted
                  .map((m) => {
                    const wrClass = m.winRate == null ? "" : m.winRate >= 0.5 ? "stat-pos" : "stat-neg";
                    const deltaClass = m.delta == null ? "" : m.delta >= 0 ? "stat-pos" : "stat-neg";
                    return `
                      <tr>
                        <td class="name-cell">${m.map}</td>
                        <td class="col-num mono-val">${formatInt(m.games)}</td>
                        <td class="col-num mono-val">${formatPct(m.pickRate)}</td>
                        <td class="col-num mono-val ${wrClass}">${formatPct(m.winRate)}</td>
                        <td class="col-num mono-val ${deltaClass}">${formatDelta(m.delta)}</td>
                      </tr>
                    `;
                  })
                  .join("")
          }
        </tbody>
      </table>
    </div>
  `;

  bindSortHeaders(panel, detailState.mapSort, () => renderMapsTab(panel, data));
}
/* --- TAB 3: LEADERBOARD --- */
function renderLeaderboardTab(panel, data) {
  const { leaderboard } = data;
  const { key, dir } = detailState.lbSort;
  const minGames = detailState.minLeaderboardGames;

  const qualified = leaderboard.filter((pl) => pl.games >= minGames);
  const sorted = sortList(qualified, (pl) => pl[key], dir);

  panel.innerHTML = `
    <div class="panel-toolbar" style="margin-top: 0;">
      <div class="role-filter-group" role="group" aria-label="Minimum games filter">
        ${[1, 3, 5, 10, 20]
          .map(
            (n) => `
            <button type="button" class="role-filter-btn ${minGames === n ? "is-active" : ""}" data-min-games="${n}">
              ${n === 1 ? "ALL GAMES" : `${n}+ GAMES`}
            </button>
          `
          )
          .join("")}
      </div>
      <p class="results-count">${sorted.length} QUALIFIED PLAYERS</p>
    </div>

    <div class="table-wrap">
      <table class="data-table">
        <thead>
          <tr class="col-header-row">
            <th class="col-center">Rank</th>
            <th class="sortable" data-sort="name">Player</th>
            <th class="sortable col-num" data-sort="games">Games</th>
            <th class="sortable col-num" data-sort="winRate">Win Rate</th>
            <th class="sortable col-num" data-sort="delta">Delta</th>
            <th class="sortable col-num" data-sort="damagePerTurn">Dmg / Turn</th>
            <th class="sortable col-num" data-sort="healingPerTurn">Heal / Turn</th>
            <th class="sortable col-num" data-sort="damageReceivedPerLife">Dmg Received / Life</th>
          </tr>
        </thead>
        <tbody>
          ${
            sorted.length === 0
              ? `<tr><td colspan="8" class="empty-state">No players have at least ${minGames} games on this freelancer.</td></tr>`
              : sorted
                  .map((pl, idx) => {
                    const wrClass = pl.winRate >= 0.5 ? "stat-pos" : "stat-neg";
                    const deltaClass = pl.delta >= 0 ? "stat-pos" : "stat-neg";
                    return `
                      <tr>
                        <td class="col-center rank-cell">${idx + 1}</td>
                        <td class="name-cell">
                          ${pl.name}</a>
                        </td>
                        <td class="col-num mono-val">${formatInt(pl.games)}</td>
                        <td class="col-num mono-val ${wrClass}">${formatPct(pl.winRate)}</td>
                        <td class="col-num mono-val ${deltaClass}">${formatDelta(pl.delta)}</td>
                        <td class="col-num mono-val">${formatNum(pl.damagePerTurn)}</td>
                        <td class="col-num mono-val">${formatNum(pl.healingPerTurn)}</td>
                        <td class="col-num mono-val">${formatNum(pl.damageReceivedPerLife)}</td>
                      </tr>
                    `;
                  })
                  .join("")
          }
        </tbody>
      </table>
    </div>
  `;
  
  panel.querySelectorAll("[data-min-games]").forEach((btn) => {
    btn.addEventListener("click", () => {
      detailState.minLeaderboardGames = Number(btn.dataset.minGames);
      renderLeaderboardTab(panel, data);
    });
  });

  bindSortHeaders(panel, detailState.lbSort, () => renderLeaderboardTab(panel, data));
}

/* --- TAB 4: DETAILED STATISTICS --- */
function renderDetailedStatsTab(panel, data, modeLabel) {
  const { entry, recentMatches } = data;

  panel.innerHTML = `
    <div class="detail-kpi-grid">
      <div class="kpi-card">
        <span class="kpi-label">WIN RATE (NON-MIRROR)</span>
        <strong class="kpi-value ${entry.winRate >= 0.5 ? "stat-pos" : "stat-neg"}">${formatPct(entry.winRate)}</strong>
        <small>${formatInt(entry.nonMirrorGames)} non-mirror · ${formatInt(entry.mirrorGames)} mirrors</small>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">DAMAGE OUTPUT</span>
        <strong class="kpi-value">${formatNum(entry.damagePerTurn)} / turn</strong>
        <small>${formatNum(entry.damagePerGame, 0)} / game · ${formatNum(entry.damagePerLive, 0)} / life</small>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">HEALING OUTPUT</span>
        <strong class="kpi-value">${formatNum(entry.healingPerTurn)} / turn</strong>
        <small>${formatNum(entry.healingPerGame, 0)} / game</small>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">DAMAGE TAKEN</span>
        <strong class="kpi-value">${formatNum(entry.damageReceivedPerTurn)} / turn</strong>
        <small>${formatNum(entry.damageReceivedPerGame, 0)} / game · ${formatNum(entry.damageReceivedPerLife, 0)} / life</small>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">ELIMINATIONS / TURN</span>
        <strong class="kpi-value">${formatNum(entry.deathblowsPerTurn, 2)} K · ${formatNum(entry.takedownsPerTurn, 2)} A</strong>
        <small>${formatInt(entry.deathblows)} deathblows · ${formatInt(entry.takedowns)} takedowns</small>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">DEATHS / TURN</span>
        <strong class="kpi-value">${formatNum(entry.deathPerTurn, 2)}</strong>
        <small>${formatInt(entry.deaths)} total deaths across ${formatInt(entry.games)} games</small>
      </div>
    </div>

    <h2 class="detail-section-title">Recent ${modeLabel} Matches</h2>
    <div class="table-wrap">
      <table class="data-table">
        <thead>
          <tr class="col-header-row">
            <th>Result</th>
            <th>Player</th>
            <th>Map</th>
            <th class="col-num">Turns</th>
            <th class="col-num">Damage</th>
            <th class="col-num">Healing</th>
            <th class="col-num">Dmg Taken</th>
            <th class="col-num">K / D / A</th>
          </tr>
        </thead>
        <tbody>
          ${
            recentMatches.length === 0
              ? `<tr><td colspan="8" class="empty-state">No recent matches in this filter.</td></tr>`
              : recentMatches
                  .map(
                    ({ match, player }) => `
                  <tr class="clickable-row">
                    <td class="mono-val ${player.won ? "stat-pos" : "stat-neg"}">${player.won ? "WIN" : "LOSS"}</td>
                    <td class="name-cell">
                      <a href="#match/${player.gameDbId}" class="fl-link">${player.user}</a>
                    </td>
                    <td>${match.map || "—"}</td>
                    <td class="col-num mono-val">${match.turns || "—"}</td>
                    <td class="col-num mono-val">${player.damage ?? 0}</td>
                    <td class="col-num mono-val">${player.healing ?? 0}</td>
                    <td class="col-num mono-val">${player.damageReceived ?? 0}</td>
                    <td class="col-num mono-val">${player.deathblows ?? 0} / ${player.deaths ?? 0} / ${player.takedowns ?? 0}</td>
                  </tr>
                `
                  )
                  .join("")
          }
        </tbody>
      </table>
    </div>
  `;
}

function bindSortHeaders(panel, sortState, rerender) {
  panel.querySelectorAll("th.sortable").forEach((th) => {
    const active = th.dataset.sort === sortState.key;
    th.classList.toggle("is-sorted", active);
    th.dataset.dir = active ? sortState.dir : "";

    th.addEventListener("click", () => {
      const key = th.dataset.sort;
      if (sortState.key === key) {
        sortState.dir = sortState.dir === "desc" ? "asc" : "desc";
      } else {
        sortState.key = key;
        sortState.dir = key === "name" || key === "map" ? "asc" : "desc";
      }
      rerender();
    });
  });
}
