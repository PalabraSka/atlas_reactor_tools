import { computeGameDetailStats, normalizeMapName } from "../utils/statistics.js";

const MODE_LABELS = {
  PvP: "Normal",
  FourLancer: "4 Lancers",
};

const intFmt = new Intl.NumberFormat("en-US");
const formatInt = (value) => intFmt.format(Number.isFinite(value) ? value : 0);
const escapeHtml = (value) => String(value ?? "")
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;");

function renderMedals(player, db) {
  const earnedMedals = ["mostDecorated", "deadliest", "supportiest", "tankiest"]
    .filter((key) => player.awards?.[key])
    .map((key) => db.getAchievement(key))
    .filter(Boolean);

  if (earnedMedals.length === 0) return "";

  return `
    <span class="match-player-medals">
      ${earnedMedals.map((medal) => `
        <img
          class="match-medal match-medal--${medal.color}"
          src="${escapeHtml(medal.image)}"
          alt="${escapeHtml(medal.name)}"
          title="${escapeHtml(medal.name)}"
        />
      `).join("")}
    </span>
  `;
}

function splitPlayerTag(user) {
  const value = String(user || "Unknown");
  const tagStart = value.lastIndexOf("#");
  return tagStart > 0
    ? { name: value.slice(0, tagStart), tag: value.slice(tagStart) }
    : { name: value, tag: "" };
}

function renderCatalyst(catalystId, db) {
  if (!catalystId) return `<span class="match-catalyst-empty">-</span>`;

  const catalyst = db.getCatalyst(catalystId);
  if (!catalyst) {
    return `<span class="match-catalyst is-unknown" title="Unknown catalyst: ${escapeHtml(catalystId)}">${escapeHtml(catalystId)}</span>`;
  }

  const color = catalyst.category.toLowerCase().replace(/phase$/, "");
  const title = `${catalyst.category}: ${catalyst.name}`;
  return `
    <span class="match-catalyst match-catalyst--${color}" title="${escapeHtml(title)}">
      <img src="${escapeHtml(catalyst.image)}" alt="${escapeHtml(catalyst.name)}" />
    </span>
  `;
}

function renderCatalysts(player, db) {
  const catalystIds = [
    player.catalysts?.prep,
    player.catalysts?.dash,
    player.catalysts?.combat,
  ].filter(Boolean);
  const catalysts = catalystIds.map((catalystId) => renderCatalyst(catalystId, db)).join("");

  return catalysts || `<span class="match-catalyst-empty">-</span>`;
}

function renderTeamTable(team, db) {
  const players = team.players;
  const teamId = team.id;
  const isWinner = team.won;
  const teamName = isWinner ? "Victory" : "Defeat";

  const rows = players.map((player) => {
    const freelancer = db.getFreelancerMeta(player.freelancer);
    const name = freelancer?.name || player.freelancer || "Unknown";
    const playerTag = splitPlayerTag(player.user);
    const image = freelancer?.image || "";
    const takedowns = Number(player.takedowns) || 0;
    const deaths = Number(player.deaths) || 0;
    const killingBlows = Number(player.deathblows) || 0;
    const portrait = image
      ? `<img src="${escapeHtml(image)}" alt="" />`
      : "?";
    const avatar = freelancer?.id
      ? `<a class="match-detail-avatar match-detail-avatar-link" href="#freelancer/${encodeURIComponent(freelancer.id)}" aria-label="View ${escapeHtml(name)} freelancer details">${portrait}</a>`
      : `<span class="match-detail-avatar">${portrait}</span>`;
    const medals = renderMedals(player, db);

    return `
      <tr>
        <td class="match-freelancer-icon-cell">${avatar}</td>
        <td class="match-detail-player-cell">
          <span class="match-detail-player">
            <strong>
              ${escapeHtml(playerTag.name)}
              ${playerTag.tag ? `<span class="match-player-tag">${escapeHtml(playerTag.tag)}</span>` : ""}
            </strong>
            <span class="match-detail-freelancer-line">
              <small>${escapeHtml(name)}</small>
            </span>
          </span>
        </td>
        <td class="match-medals-cell">${medals}</td>
        <td class="match-stat-cell match-kdt-cell">${killingBlows} / ${deaths} / ${takedowns}</td>
        <td class="match-number-cell">
          <strong>${formatInt(Number(player.damage) || 0)}</strong>
        </td>
        <td class="match-number-cell">
          <strong>${formatInt(Number(player.healing) || 0)}</strong>
        </td>
        <td class="match-number-cell">
          <strong>${formatInt(Number(player.damageReceived) || 0)}</strong>
        </td>
        <td class="match-catalysts-cell">${renderCatalysts(player, db)}</td>
        <td class="match-tool-score-cell">-</td>
      </tr>
    `;
  }).join("");

  return `
    <section class="match-team-panel ${isWinner ? "is-victory" : "is-defeat"}">
      <header class="match-team-header">
        <div>
          <span class="match-team-status">${teamName}</span>
          <span class="match-team-side">${team.side} team</span>
        </div>
      </header>
      <div class="match-table-wrap">
        <table class="match-detail-table">
          <colgroup>
            <col class="match-col-freelancer-icon" />
            <col class="match-col-player" />
            <col class="match-col-medals" />
            <col class="match-col-kdt" />
            <col class="match-col-damage" />
            <col class="match-col-healing" />
            <col class="match-col-received" />
            <col class="match-col-catalysts" />
            <col class="match-col-tool-score" />
          </colgroup>
          <thead>
            <tr>
              <th aria-label="Freelancer"></th>
              <th class="match-player-heading">Player</th>
              <th aria-label="Medals"></th>
              <th class="match-kdt-heading">Kill / Death / Takedown</th>
              <th>Damage</th>
              <th>Healing</th>
              <th>Received</th>
              <th class="match-catalysts-heading">Catalysts</th>
              <th>Tool Score</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    </section>
  `;
}

export function renderGameDetail(container, db, matchId) {
  const detail = computeGameDetailStats(db, matchId);
  if (!detail) {
    container.innerHTML = `
      <div class="detail-topbar">
        <a href="#history" class="back-btn">← Back</a>
      </div>
      <p class="empty-state">Match "${escapeHtml(matchId)}" not found.</p>
    `;
    return;
  }

  const { match, teams } = detail;
  const blueTeam = teams.find((team) => team.side === "Blue");
  const redTeam = teams.find((team) => team.side === "Red");
  const blueScore = formatInt(blueTeam?.score ?? 0);
  const redScore = formatInt(redTeam?.score ?? 0);
  const mapName = normalizeMapName(match.map);
  const map = db.getMapMeta(mapName);
  const date = match.date instanceof Date && !Number.isNaN(match.date.getTime())
    ? new Intl.DateTimeFormat(undefined, {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }).format(match.date)
    : "Unknown date";

  container.innerHTML = `
    <div class="detail-topbar">
      <a href="#history" class="back-btn">← Back to game history</a>
    </div>
    <header class="match-detail-hero">
      ${map?.thumbnail ? `<img class="match-detail-background" src="${escapeHtml(map.thumbnail)}" alt="" aria-hidden="true" />` : ""}
      <h1 class="match-detail-heading">Match Details</h1>
      <span class="match-detail-id">Match #${formatInt(match.id)}</span>
      <div class="match-detail-title">
        <span class="match-detail-type-date">${escapeHtml(MODE_LABELS[match.gametype] || match.gametype)} · ${escapeHtml(date)}</span>
        <span class="match-detail-map">${escapeHtml(mapName)}</span>
      </div>
      <div class="match-detail-score" aria-label="Score: Blue ${blueScore}, Red ${redScore}">
        <span class="match-score-blue">Blue <strong>${blueScore}</strong></span>
        <span class="match-score-divider">-</span>
        <span class="match-score-red"><strong>${redScore}</strong> Red</span>
      </div>
      <span class="match-detail-turns">${formatInt(match.turns || 0)} turns</span>
    </header>
    ${teams.map((team) => renderTeamTable(team, db)).join("")}
  `;
}

