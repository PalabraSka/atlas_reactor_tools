// js/views/freelancer-detail.js
import { computeFreelancerStats, getRangeCutoffMs } from "../utils/statistics.js";

const ROLE_ICONS = {
  Firepower: "assets/Role-Firepower.webp",
  Frontline: "assets/Role-Frontline.webp",
  Support: "assets/Role-Support.webp",
};

const MODE_LABELS = {
  PvP: "Normal",
  FourLancer: "4 Lancers",
};

const formatPct = (v) => (v == null ? "—" : `${(v * 100).toFixed(1)}%`);
const formatNum = (v, d = 1) => (v == null ? "—" : v.toFixed(d));

export function renderFreelancerDetail(container, db, freelancerId, mode = "PvP", range = "all") {
  const allStats = computeFreelancerStats(db, mode, range);
  const entry = allStats.find(
    (item) => item.freelancer.id.toLowerCase() === String(freelancerId).toLowerCase()
  );

  if (!entry) {
    container.innerHTML = `
      <div class="detail-topbar">
        <button type="button" class="back-btn" id="detail-back-btn">← Back</button>
      </div>
      <p class="empty-state">Freelancer "${freelancerId}" not found.</p>
    `;
    container.querySelector("#detail-back-btn").addEventListener("click", () => history.back());
    return;
  }

  const fl = entry.freelancer;
  const modeLabel = MODE_LABELS[mode] || mode;

  // Gather recent matches featuring this freelancer
  const cutoffMs = getRangeCutoffMs(range);
  const recentMatches = [];
  const matches = db.getAllMatches();

  for (let i = matches.length - 1; i >= 0 && recentMatches.length < 15; i--) {
    const m = matches[i];
    if (mode && m.gametype !== mode) continue;
    if (m.date.getTime() < cutoffMs) continue;

    const pRow = m.players.find(
      (p) =>
        String(p.freelancer || "").toLowerCase() === fl.name.toLowerCase() ||
        String(p.freelancer || "").toLowerCase() === fl.id.toLowerCase()
    );
    if (pRow) {
      recentMatches.push({ match: m, player: pRow });
    }
  }

  container.innerHTML = `
    <div class="detail-topbar">
      <a href="#freelancers" class="back-btn" id="detail-back-btn">← Back to Roster</a>
      <span class="detail-mode-badge">${modeLabel.toUpperCase()} STATS</span>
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
          <span>HEALTH <strong>${fl.hints.health}/10</strong></span>
          <span>DAMAGE <strong>${fl.hints.damage}/10</strong></span>
          <span>SURVIVAL <strong>${fl.hints.survival}/10</strong></span>
          <span>DIFFICULTY <strong>${fl.hints.difficulty}/10</strong></span>
        </div>
      </div>
    </header>

    <div class="detail-kpi-grid">
      <div class="kpi-card">
        <span class="kpi-label">WIN RATE (NO MIRROR)</span>
        <strong class="kpi-value ${entry.winRate >= 0.5 ? "stat-pos" : "stat-neg"}">${formatPct(entry.winRate)}</strong>
        <small>${entry.nonMirrorGames} non-mirror games</small>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">PICK RATE</span>
        <strong class="kpi-value">${formatPct(entry.pickRate)}</strong>
        <small>${entry.games} total picks</small>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">AVG DAMAGE / TURN</span>
        <strong class="kpi-value">${formatNum(entry.damagePerTurn)}</strong>
        <small>${formatNum(entry.damagePerGame, 0)} / game</small>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">AVG HEALING / TURN</span>
        <strong class="kpi-value">${formatNum(entry.healingPerTurn)}</strong>
        <small>${formatNum(entry.healingPerGame, 0)} / game</small>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">DMG TAKEN / TURN</span>
        <strong class="kpi-value">${formatNum(entry.damageReceivedPerTurn)}</strong>
        <small>${formatNum(entry.damageReceivedPerLife, 0)} / life</small>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">K / D / A PER TURN</span>
        <strong class="kpi-value">${formatNum(entry.deathblowsPerTurn, 2)} / ${formatNum(entry.deathPerTurn, 2)} / ${formatNum(entry.takedownsPerTurn, 2)}</strong>
        <small>Deathblows / Deaths / Takedowns</small>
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
                  <tr>
                    <td class="mono-val ${player.won ? "stat-pos" : "stat-neg"}">${player.won ? "WIN" : "LOSS"}</td>
                    <td class="name-cell">${player.user}</td>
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
