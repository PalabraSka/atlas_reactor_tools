// js/tabs/home.js
// At the top of js/tabs/home.js:
import {
  computeGeneralSummary,
  computeFreelancerStats,
  computeHomeCharts,
  computeCompStats,
} from "../utils/statistics.js";
import { renderBarChart } from "../ui/charts.js";

const COMP_METRICS = [
  {
    key: "pickRate",
    label: "Most Popular",
    format: (v) => (v == null ? "—" : `${(v * 100).toFixed(1)}%`),
  },
  {
    key: "winRate",
    label: "Best Win Rate",
    format: (v) => (v == null ? "—" : `${(v * 100).toFixed(1)}%`),
  },
  {
    key: "teamDeathsPerGame",
    label: "Least Team Deaths / Game",
    ascending: true,
    format: (v) => (v == null ? "—" : v.toFixed(2)),
  },
  {
    key: "enemyDeathsPerGame",
    label: "Most Enemy Deaths / Game",
    format: (v) => (v == null ? "—" : v.toFixed(2)),
  },
];


let compMetricIndex = 0;
let latestCompStats = [];

const ROLES = ["Firepower", "Frontline", "Support"];

const METRICS = [
  {
    key: "pickRate",
    label: "Most Popular",
    format: (v) => (v == null ? "—" : `${(v * 100).toFixed(1)}%`),
  },
  {
    key: "winRate",
    label: "Best Win Rate",
    format: (v) => (v == null ? "—" : `${(v * 100).toFixed(1)}%`),
  },
  {
    key: "damagePerTurn",
    label: "Highest Dmg / Turn",
    format: (v) => (v == null ? "—" : v.toFixed(1)),
  },
  {
    key: "healingPerTurn",
    label: "Highest Heal / Turn",
    format: (v) => (v == null ? "—" : v.toFixed(1)),
  },
  {
    key: "damageReceivedPerLive",
    label: "Highest Dmg Taken / Live",
    format: (v) => (v == null ? "—" : v.toFixed(1)),
  },
];

const intFmt = new Intl.NumberFormat("en-US");
const formatInt = (n) => intFmt.format(n).replace(/,/g, "'");

const cardMetricIndex = {
  Firepower: 0,
  Frontline: 0,
  Support: 0,
};

let latestStats = [];

export function init(panel) {
  panel.innerHTML = `
    <div class="home-summary" id="home-summary">
      <p class="summary-line" id="home-summary-games"></p>
      <p class="summary-line" id="home-summary-players"></p>
    </div>

    <div class="home-grid">
      ${ROLES.map(
        (role, idx) => `
        <article class="home-card" id="home-card-${idx + 1}" data-role="${role}">
          <header class="home-card-header">
            <h2 class="home-card-title">${role}</h2>
            <div class="carousel-controls">
              <button type="button" class="carousel-btn" data-dir="-1" aria-label="Previous ${role} metric">‹</button>
              <span class="home-card-subtitle" data-metric-label>${METRICS[0].label}</span>
              <button type="button" class="carousel-btn" data-dir="1" aria-label="Next ${role} metric">›</button>
            </div>
          </header>
          <table class="home-mini-table">
            <tbody data-role-rows></tbody>
          </table>
        </article>
      `
      ).join("")}

        <article class="home-card" id="home-card-4">
            <header class="home-card-header">
            <h2 class="home-card-title">Match Activity</h2>
            <span class="home-card-subtitle" id="card-4-subtitle">Games Played Over Time</span>
            </header>
            <div class="home-card-body" id="card-4-chart"></div>
        </article>

        <article class="home-card" id="home-card-5">
            <header class="home-card-header">
            <h2 class="home-card-title">Match Length</h2>
            <span class="home-card-subtitle" id="card-5-subtitle">Turns Per Game</span>
            </header>
            <div class="home-card-body" id="card-5-chart"></div>
        </article>

        <article class="home-card" id="home-card-6">
            <header class="home-card-header">
            <h2 class="home-card-title">Team Compositions</h2>
            <div class="carousel-controls">
                <button type="button" class="carousel-btn" data-comp-dir="-1" aria-label="Previous composition metric">‹</button>
                <span class="home-card-subtitle" id="card-6-subtitle">${COMP_METRICS[0].label}</span>
                <button type="button" class="carousel-btn" data-comp-dir="1" aria-label="Next composition metric">›</button>
            </div>
            </header>
            <table class="home-mini-table">
            <tbody id="card-6-rows"></tbody>
            </table>
        </article>
    </div>
  `;

  panel.querySelectorAll(".home-card[data-role]").forEach((card) => {
    const role = card.dataset.role;
    card.querySelectorAll(".carousel-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const step = Number(btn.dataset.dir);
        cardMetricIndex[role] = (cardMetricIndex[role] + step + METRICS.length) % METRICS.length;
        renderRoleCard(card, role);
      });
    });
  });
  panel.querySelectorAll("[data-comp-dir]").forEach((btn) => {
    btn.addEventListener("click", () => {
    const step = Number(btn.dataset.compDir);
    compMetricIndex = (compMetricIndex + step + COMP_METRICS.length) % COMP_METRICS.length;
    renderCompCard(panel);
    });
  });
}

function renderRoleCard(card, role) {
  const metric = METRICS[cardMetricIndex[role]];
  card.querySelector("[data-metric-label]").textContent = metric.label;

  const topFive = latestStats
    .filter((item) => item.freelancer.role === role)
    .sort((a, b) => {
      const valA = a[metric.key];
      const valB = b[metric.key];
      if (valA == null && valB == null) return a.freelancer.name.localeCompare(b.freelancer.name);
      if (valA == null) return 1;
      if (valB == null) return -1;
      if (valB !== valA) return valB - valA;
      return b.games - a.games;
    })
    .slice(0, 5);

  const tbody = card.querySelector("[data-role-rows]");
  tbody.innerHTML = topFive
    .map(
      (item, index) => `
      <tr class="clickable-row">
        <td class="mini-rank">${index + 1}</td>
        <td class="mini-portrait">
          <img src="${item.freelancer.image}" alt="" loading="lazy" />
        </td>
        <td class="mini-name">
          <a href="#freelancer/${item.freelancer.id}" class="mini-link">
            ${item.freelancer.name}
          </a>
        </td>
        <td class="mini-value">${metric.format(item[metric.key])}</td>
      </tr>
    `
    )
    .join("");
}

const ROLE_ICONS = {
  Firepower: "assets/Role-Firepower.webp",
  Frontline: "assets/Role-Frontline.webp",
  Support: "assets/Role-Support.webp",
};

function renderRoleBadge(role, count) {
  const slug = role.toLowerCase();
  return `
    <span class="role-pill role-${slug}" title="${count} ${role}">
      <img src="${ROLE_ICONS[role]}" alt="${role}" class="role-icon" />
      <span>${count}</span>
    </span>
  `;
}

function renderCompCard(panel) {
  const metric = COMP_METRICS[compMetricIndex];
  panel.querySelector("#card-6-subtitle").textContent = metric.label;

  const tbody = panel.querySelector("#card-6-rows");
    const topFive = [...latestCompStats]
      .sort((a, b) => {
      const valA = a[metric.key];
      const valB = b[metric.key];
      if (valA == null && valB == null) return b.games - a.games;
      if (valA == null) return 1;
      if (valB == null) return -1;
      if (valB !== valA) {
        return metric.ascending ? valA - valB : valB - valA;
      }
        return b.games - a.games;
    })
    .slice(0, 5);


  if (topFive.length === 0) {
    tbody.innerHTML = `<tr><td class="chart-empty" style="padding: 40px 12px; text-align: center;">No 4-player comp data</td></tr>`;
    return;
  }

  tbody.innerHTML = topFive
    .map(
      (c, index) => `
      <tr title="${formatInt(c.games)} team appearances">
        <td class="mini-rank">${index + 1}</td>
        <td class="comp-badges">
          ${renderRoleBadge("Firepower", c.firepower)}
          ${renderRoleBadge("Frontline", c.frontline)}
          ${renderRoleBadge("Support", c.support)}
        </td>
        <td class="mini-value">${metric.format(c[metric.key])}</td>
      </tr>
    `
    )
    .join("");
}


export function render(panel, db, mode, range) {
  const summary = computeGeneralSummary(db, range);

  panel.querySelector("#home-summary-games").innerHTML =
    `<strong>${formatInt(summary.totalGames)}</strong> games played ` +
    `(<strong>${formatInt(summary.pvpGames)}</strong> Normal and ` +
    `<strong>${formatInt(summary.fourLancerGames)}</strong> 4 Lancers)`;

  panel.querySelector("#home-summary-players").innerHTML =
    `<strong>${formatInt(summary.activePlayers30d)}</strong> unique players in the last 30 days, ` +
    `<strong>${formatInt(summary.activePlayers7d)}</strong> in the last 7 days`;

  latestStats = computeFreelancerStats(db, mode, range);

  panel.querySelectorAll(".home-card[data-role]").forEach((card) => {
    renderRoleCard(card, card.dataset.role);
  });

    const charts = computeHomeCharts(db, mode, range);

  panel.querySelector("#card-4-subtitle").textContent =
    range === "30d" ? "Daily Matches (Last 30 Days)" : "Monthly Matches Played";
  renderBarChart(panel.querySelector("#card-4-chart"), charts.timeline, {
    valueLabel: "matches",
  });

  panel.querySelector("#card-5-subtitle").textContent =
    charts.avgTurns > 0 ? `Avg ${charts.avgTurns.toFixed(1)} Turns / Game` : "Turns Per Game";
  renderBarChart(panel.querySelector("#card-5-chart"), charts.turns, {
    valueLabel: "matches",
  });

  latestCompStats = computeCompStats(db, mode, range);
  renderCompCard(panel);

  return summary.totalGames;
}
