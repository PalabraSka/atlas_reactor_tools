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

function renderMedals(player) {
  const medals = [
    ["deadliest", "Deadliest", "DL"],
    ["supportiest", "Supportiest", "SP"],
    ["tankiest", "Tankiest", "TK"],
    ["mostDecorated", "Most Decorated", "MD"],
  ];

  return medals.map(([key, label, shortName]) => {
    const earned = Boolean(player.awards?.[key]);
    return `
      <span
        class="match-medal ${earned ? "is-earned" : "is-empty"}"
        title="${label}${earned ? " medal" : " - not awarded"}"
        aria-label="${label}${earned ? " medal" : " - not awarded"}"
      >${earned ? shortName : ""}</span>
    `;
  }).join("");
}

function renderCatalysts(player, db) {
  const categories = [
    [player.catalysts?.prep, "prep"],
    [player.catalysts?.dash, "dash"],
    [player.catalysts?.combat, "blast"],
  ];

  const catalysts = categories
    .filter(([catalystId]) => catalystId)
    .map(([catalystId, color]) => {
      const catalyst = db.getCatalyst(catalystId);
      if (!catalyst) {
        return `<span class="match-catalyst is-unknown" title="Unknown catalyst: ${escapeHtml(catalystId)}">${escapeHtml(catalystId)}</span>`;
      }

      const title = `${catalyst.category}: ${catalyst.name}`;
      return `
        <span class="match-catalyst match-catalyst--${color}" title="${escapeHtml(title)}">
          <img src="${escapeHtml(catalyst.image)}" alt="${escapeHtml(catalyst.name)}" />
        </span>
      `;
    })
    .join("");

  return catalysts || `<span class="match-catalyst is-empty">-</span>`;
}

function renderTeamTable(team, db) {
  const players = team.players;
  const teamId = team.id;
  const isWinner = team.won;
  const teamName = isWinner ? "Victory" : "Defeat";

  const rows = players.map((player) => {
    const freelancer = db.getFreelancerMeta(player.freelancer);
    const name = freelancer?.name || player.freelancer || "Unknown";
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

    return `
      <tr>
        <td class="match-player-cell">
          ${avatar}
          <span class="match-detail-player">
            <strong>${escapeHtml(player.user || "Unknown")}</strong>
            <small>${escapeHtml(name)}</small>
          </span>
        </td>
        <td class="match-medals-cell">${renderMedals(player)}</td>
        <td class="match-kdt-cell">
          <strong>${killingBlows} / ${deaths} / ${takedowns}</strong>
        </td>
        <td class="match-number-cell">
          <strong>${formatInt(Number(player.damage) || 0)}</strong>
          <small>damage</small>
        </td>
        <td class="match-number-cell">
          <strong>${formatInt(Number(player.healing) || 0)}</strong>
          <small>healing</small>
        </td>
        <td class="match-number-cell">
          <strong>${formatInt(Number(player.damageReceived) || 0)}</strong>
          <small>received</small>
        </td>
        <td class="match-catalysts-cell">${renderCatalysts(player, db)}</td>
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
          <thead>
            <tr>
              <th>Player</th>
              <th>Medals</th>
              <th>Kill / Death / Takedown</th>
              <th>Damage</th>
              <th>Healing</th>
              <th>Received</th>
              <th>Catalysts</th>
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
      <span class="match-detail-turns">${formatInt(match.turns || 0)} turns</span>
    </header>
    ${teams.map((team) => renderTeamTable(team, db)).join("")}
  `;
}

