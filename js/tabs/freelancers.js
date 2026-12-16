// js/tabs/freelancers.js
import { computeFreelancerStats } from "../utils/statistics.js";

const ROLE_ICONS = {
  Firepower: "assets/Role-Firepower.webp",
  Frontline: "assets/Role-Frontline.webp",
  Support: "assets/Role-Support.webp",
};

const MODE_NAMES = {
  PvP: "Normal",
  FourLancer: "4 Lancers",
};

const intFmt = new Intl.NumberFormat("en-US");
const formatInt = (n) => intFmt.format(n).replace(/,/g, "'");
const formatPct = (v) => (v == null ? "—" : `${(v * 100).toFixed(2)}%`);
const formatDelta = (v) => {
  if (v == null) return "—";
  const pct = (v * 100).toFixed(2);
  return v >= 0 ? `+${pct}%` : `${pct}%`;
};

const tableState = {
  search: "",
  role: "all",
  sortKey: "winRate",
  sortDir: "desc",
};

let allRows = [];

export function init(panel) {
  panel.innerHTML = `
    <div class="panel-toolbar">
      <div class="toolbar-filters">
        <label class="search-box">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <circle cx="11" cy="11" r="7"></circle>
            <path d="m20 20-3.5-3.5"></path>
          </svg>
          <input type="search" id="freelancer-search" placeholder="Search freelancer or best player..." autocomplete="off" />
          <kbd>/</kbd>
        </label>

        <div class="role-filter-group" role="group" aria-label="Filter by role">
          <button type="button" class="role-filter-btn is-active" data-role-filter="all">ALL</button>
          <button type="button" class="role-filter-btn" data-role-filter="Firepower">
            <img src="${ROLE_ICONS.Firepower}" alt="" /> FIREPOWER
          </button>
          <button type="button" class="role-filter-btn" data-role-filter="Frontline">
            <img src="${ROLE_ICONS.Frontline}" alt="" /> FRONTLINE
          </button>
          <button type="button" class="role-filter-btn" data-role-filter="Support">
            <img src="${ROLE_ICONS.Support}" alt="" /> SUPPORT
          </button>
        </div>
      </div>

      <p class="results-count" id="freelancer-results-count"></p>
    </div>

    <div class="table-wrap">
      <table class="data-table freelancers-table">
        <thead>
          <tr class="group-header-row">
            <th colspan="7" class="group-header" id="fl-group-general">General Performance</th>
            <th colspan="4" class="group-header group-divider" id="fl-group-best">Best on Freelancer</th>
          </tr>
          <tr class="col-header-row">
            <th class="col-center">Rank</th>
            <th class="col-icon">Icon</th>
            <th class="sortable" data-sort="name">Name</th>
            <th class="sortable col-center" data-sort="role">Role</th>
            <th class="sortable col-num" data-sort="winRate" title="Win rate excluding mirror matches">Win</th>
            <th class="sortable col-num" data-sort="pickRate" title="Percentage of matches containing this freelancer">Pick</th>
            <th class="sortable col-num" data-sort="games">Games</th>
            <th class="sortable group-divider" data-sort="bestPlayerName">Best Player</th>
            <th class="sortable col-num" data-sort="bestPlayerWinRate" title="Best player's win rate (including mirror matches)">Win</th>
            <th class="sortable col-num" data-sort="bestPlayerGames">Games</th>
            <th class="sortable col-num" data-sort="bestPlayerDelta" title="Difference vs freelancer's expected win rate">Delta</th>
          </tr>
        </thead>
        <tbody id="freelancers-tbody"></tbody>
      </table>
    </div>
  `;

  const searchInput = panel.querySelector("#freelancer-search");
  searchInput.addEventListener("input", () => {
    tableState.search = searchInput.value.trim().toLowerCase();
    renderRows(panel);
  });

  // Focus search on "/" key when Freelancers tab is visible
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

  // Role filter buttons
  panel.querySelectorAll("[data-role-filter]").forEach((btn) => {
    btn.addEventListener("click", () => {
      tableState.role = btn.dataset.roleFilter;
      panel.querySelectorAll("[data-role-filter]").forEach((b) => {
        b.classList.toggle("is-active", b === btn);
      });
      renderRows(panel);
    });
  });

  // Column sorting
  panel.querySelectorAll("th.sortable").forEach((th) => {
    th.addEventListener("click", () => {
      const key = th.dataset.sort;
      if (tableState.sortKey === key) {
        tableState.sortDir = tableState.sortDir === "desc" ? "asc" : "desc";
      } else {
        tableState.sortKey = key;
        tableState.sortDir = key === "name" || key === "role" || key === "bestPlayerName" ? "asc" : "desc";
      }
      renderRows(panel);
    });
  });
}

function getSortValue(row, key) {
  switch (key) {
    case "name":
      return row.freelancer.name;
    case "role":
      return row.freelancer.role;
    case "winRate":
      return row.winRate;
    case "pickRate":
      return row.pickRate;
    case "games":
      return row.games;
    case "bestPlayerName":
      return row.bestPlayer?.name ?? null;
    case "bestPlayerWinRate":
      return row.bestPlayer?.winRate ?? null;
    case "bestPlayerGames":
      return row.bestPlayer?.games ?? null;
    case "bestPlayerDelta":
      return row.bestPlayer?.delta ?? null;
    default:
      return row.winRate;
  }
}

function renderRows(panel) {
  const tbody = panel.querySelector("#freelancers-tbody");
  const countEl = panel.querySelector("#freelancer-results-count");

  // Update sort header indicators
  panel.querySelectorAll("th.sortable").forEach((th) => {
    const active = th.dataset.sort === tableState.sortKey;
    th.classList.toggle("is-sorted", active);
    th.dataset.dir = active ? tableState.sortDir : "";
  });

  const filtered = allRows
    .filter((row) => {
      if (tableState.role !== "all" && row.freelancer.role !== tableState.role) return false;
      if (tableState.search) {
        const nameMatch = row.freelancer.name.toLowerCase().includes(tableState.search);
        const playerMatch = row.bestPlayer?.name.toLowerCase().includes(tableState.search);
        if (!nameMatch && !playerMatch) return false;
      }
      return true;
    })
    .sort((a, b) => {
      const valA = getSortValue(a, tableState.sortKey);
      const valB = getSortValue(b, tableState.sortKey);

      if (valA == null && valB == null) return a.freelancer.name.localeCompare(b.freelancer.name);
      if (valA == null) return 1;
      if (valB == null) return -1;

      let cmp = 0;
      if (typeof valA === "string") {
        cmp = valA.localeCompare(valB);
      } else {
        cmp = valA - valB;
      }

      if (cmp === 0) cmp = b.games - a.games;
      return tableState.sortDir === "asc" ? cmp : -cmp;
    });

  countEl.textContent = `SHOWING ${filtered.length} OF ${allRows.length} FREELANCERS`;

  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="11" class="empty-state">No freelancers match your current filters.</td></tr>`;
    return;
  }

  tbody.innerHTML = filtered
    .map((row, idx) => {
      const fl = row.freelancer;
      const bp = row.bestPlayer;
      const wrClass = row.winRate == null ? "" : row.winRate >= 0.5 ? "stat-pos" : "stat-neg";
      const bpWrClass = !bp ? "" : bp.winRate >= 0.5 ? "stat-pos" : "stat-neg";
      const deltaClass = !bp ? "" : bp.delta >= 0 ? "stat-pos" : "stat-neg";

      return `
        <tr class="clickable-row">
          <td class="col-center rank-cell">${idx + 1}</td>
          <td class="col-icon">
            <img class="fl-avatar" src="${fl.image}" alt="" loading="lazy" />
          </td>
          <td class="name-cell">
            <a href="#freelancer/${fl.id}" class="fl-link">
                ${fl.name}
            </a>
          </td>
          <td class="col-center">
            <span class="table-role-badge role-${fl.role.toLowerCase()}" title="${fl.role}">
              <img src="${ROLE_ICONS[fl.role]}" alt="${fl.role}" />
            </span>
          </td>
          <td class="col-num mono-val ${wrClass}" title="${row.nonMirrorGames} non-mirror games">
            ${formatPct(row.winRate)}
          </td>
          <td class="col-num mono-val" title="Present in ${formatInt(row.matchesPresent)} matches">
            ${formatPct(row.pickRate)}
          </td>
          <td class="col-num mono-val">${formatInt(row.games)}</td>

          <td class="group-divider name-cell">
            ${
              bp
                ? `${bp.name}</a>`
                : `<span class="muted-dash">—</span>`
            }
          </td>
          <td class="col-num mono-val ${bpWrClass}">${bp ? formatPct(bp.winRate) : "—"}</td>
          <td class="col-num mono-val">${bp ? formatInt(bp.games) : "—"}</td>
          <td class="col-num mono-val ${deltaClass}">${bp ? formatDelta(bp.delta) : "—"}</td>
        </tr>
      `;
    })
    .join("");
}

export function render(panel, db, mode, range) {
  const modeTitle = MODE_NAMES[mode] || mode;
  panel.querySelector("#fl-group-general").textContent = `${modeTitle} Performance`;

  allRows = computeFreelancerStats(db, mode, range);
  renderRows(panel);

  return allRows.length;
}
