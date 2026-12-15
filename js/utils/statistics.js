// js/utils/statistics.js
const MS_PER_DAY = 86_400_000;

const RANGE_DAYS = {
  "30d": 30,
  "6m": 183,
  "1y": 365,
  all: null,
};

export function getRangeCutoffMs(range = "all") {
  const days = RANGE_DAYS[range] ?? null;
  return days !== null ? Date.now() - days * MS_PER_DAY : -Infinity;
}

/**
 * Computes top-level match & player summary metrics for the Home tab.
 * Respects `range` for match totals (ignoring `mode` so Normal vs 4 Lancers can be compared),
 * and computes rolling 30d / 7d unique active players across all modes.
 */
export function computeGeneralSummary(db, range = "all") {
  const now = Date.now();
  const cutoffRange = getRangeCutoffMs(range);
  const cutoff30d = now - 30 * MS_PER_DAY;
  const cutoff7d = now - 7 * MS_PER_DAY;

  let totalGames = 0;
  let pvpGames = 0;
  let fourLancerGames = 0;

  const activePlayers30d = new Set();
  const activePlayers7d = new Set();

  for (const match of db.getAllMatches()) {
    const t = match.date.getTime();

    if (t >= cutoff30d) {
      for (const p of match.players) {
        activePlayers30d.add(p.user);
        if (t >= cutoff7d) activePlayers7d.add(p.user);
      }
    }

    if (t >= cutoffRange) {
      totalGames++;
      if (match.gametype === "PvP") pvpGames++;
      else if (match.gametype === "FourLancer") fourLancerGames++;
    }
  }

  return {
    totalGames,
    pvpGames,
    fourLancerGames,
    activePlayers30d: activePlayers30d.size,
    activePlayers7d: activePlayers7d.size,
  };
}

/**
 * Aggregates per-freelancer stats for a given `mode` ("PvP" | "FourLancer") and `range` ("30d" | "6m" | "1y" | "all").
 */
export function computeFreelancerStats(db, mode = "PvP", range = "all") {
  const cutoffMs = getRangeCutoffMs(range);
  const roster = db.getAllFreelancers();

  const statsMap = new Map(
    roster.map((freelancer) => [
      freelancer.name,
      {
        freelancer,
        games: 0,
        mirrorGames: 0,
        wins: 0,
        turns: 0,
        damage: 0,
        healing: 0,
        damageReceived: 0,
        deathblows: 0,
        takedowns: 0,
        deaths: 0,
      },
    ])
  );

  let gameCount = 0;

  for (const match of db.getAllMatches()) {
    if (mode && match.gametype !== mode) continue;
    if (match.date.getTime() < cutoffMs) continue;

    gameCount++;
    const turns = match.turns || 0;

    // Detect freelancers picked on more than one team in this match
    const teamsByFreelancer = new Map();
    for (const p of match.players) {
      if (!teamsByFreelancer.has(p.freelancer)) {
        teamsByFreelancer.set(p.freelancer, new Set());
      }
      teamsByFreelancer.get(p.freelancer).add(p.team);
    }

    for (const p of match.players) {
      const entry = statsMap.get(p.freelancer);
      if (!entry) continue;
      
      const isMirror = (teamsByFreelancer.get(p.freelancer)?.size ?? 0) > 1;

      entry.games++;
      if (p.won) entry.wins++;
      entry.mirrorGames += isMirror ? 1 : 0;
      entry.turns += turns-1;
      entry.damage += p.damage || 0;
      entry.healing += p.healing || 0;
      entry.damageReceived += p.damageReceived || 0;
      entry.deathblows += p.deathblows || 0;
      entry.takedowns += p.takedowns || 0;
      entry.deaths += p.deaths || 0;
    }
  }
 
  return Array.from(statsMap.values()).map((entry) => ({
    ...entry,
    winRate: entry.games > 0 ? entry.wins / (entry.games - entry.mirrorGames) : null,
    pickRate: gameCount > 0 ? entry.games / gameCount : null,
    damagePerTurn: entry.turns > 0 ? entry.damage / entry.turns : null,
    damagePerGame: entry.games > 0 ? entry.damage / entry.games : null,
    damagePerLive: entry.deaths > 0 ? entry.damage / (entry.deaths + entry.games) : null,
    healingPerTurn: entry.turns > 0 ? entry.healing / entry.turns : null,
    healingPerGame: entry.games > 0 ? entry.healing / entry.games : null,
    damageReceivedPerTurn: entry.turns > 0 ? entry.damageReceived / entry.turns : null,
    damageReceivedPerGame: entry.games > 0 ? entry.damageReceived / entry.games : null,
    damageReceivedPerLive: entry.deaths > 0 ? entry.damageReceived / (entry.deaths + entry.games) : null,
    deathblowsPerTurn: entry.turns > 0 ? entry.deathblows / entry.turns : null,
    deathPerTurn: entry.turns > 0 ? entry.deaths / entry.turns : null,
    takedownsPerTurn: entry.turns > 0 ? entry.takedowns / entry.turns : null,
  }));
}

export function computeCompStats(db, mode = "PvP", range = "all") {
  const cutoffMs = getRangeCutoffMs(range);
  const compMap = new Map();
  let totalTeamEntries = 0;

  for (const match of db.getAllMatches()) {
    if (mode && match.gametype !== mode) continue;
    if (match.date.getTime() < cutoffMs) continue;

    const teams = new Map();
    for (const p of match.players) {
      const meta = db.getFreelancerMeta(p.freelancer);
      if (!meta?.role) continue;

      if (!teams.has(p.team)) {
        teams.set(p.team, {
          team: p.team,
          Firepower: 0,
          Frontline: 0,
          Support: 0,
          won: Boolean(p.won),
          deaths: 0,
          playerCount: 0,
        });
      }

      const tm = teams.get(p.team);
      tm[meta.role] = (tm[meta.role] || 0) + 1;
      tm.deaths += p.deaths || 0;
      tm.playerCount++;
    }

    const teamList = Array.from(teams.values()).filter((tm) => tm.playerCount === 4);
    if (teamList.length === 0) continue;

    for (const tm of teamList) {
      const enemyTeam = teamList.find((other) => other.team !== tm.team);
      const enemyDeaths = enemyTeam ? enemyTeam.deaths : null;

      totalTeamEntries++;
      const key = `${tm.Firepower}-${tm.Frontline}-${tm.Support}`;

      if (!compMap.has(key)) {
        compMap.set(key, {
          key,
          firepower: tm.Firepower,
          frontline: tm.Frontline,
          support: tm.Support,
          games: 0,
          wins: 0,
          teamDeaths: 0,
          enemyDeaths: 0,
          gamesWithEnemyData: 0,
        });
      }

      const comp = compMap.get(key);
      comp.games++;
      if (tm.won) comp.wins++;
      comp.teamDeaths += tm.deaths;
      if (enemyDeaths !== null) {
        comp.enemyDeaths += enemyDeaths;
        comp.gamesWithEnemyData++;
      }
    }
  }

  return Array.from(compMap.values()).map((c) => ({
    ...c,
    pickRate: totalTeamEntries > 0 ? c.games / totalTeamEntries : null,
    winRate: c.games > 0 ? c.wins / c.games : null,
    teamDeathsPerGame: c.games > 0 ? c.teamDeaths / c.games : null,
    enemyDeathsPerGame: c.gamesWithEnemyData > 0 ? c.enemyDeaths / c.gamesWithEnemyData : null,
  }));
}

export function computeHomeCharts(db, mode = "PvP", range = "all") {
  const cutoffMs = getRangeCutoffMs(range);
  const groupByDay = range === "30d";

  const timelineMap = new Map();
  const turnCounts = new Map();
  for (let t = 10; t <= 25; t++) turnCounts.set(t, 0);

  let totalMatches = 0;
  let totalTurns = 0;

  for (const match of db.getAllMatches()) {
    if (mode && match.gametype !== mode) continue;
    const t = match.date.getTime();
    if (t < cutoffMs) continue;

    totalMatches++;

    const iso = match.date.toISOString();
    const bucketKey = groupByDay ? iso.slice(0, 10) : iso.slice(0, 7);
    timelineMap.set(bucketKey, (timelineMap.get(bucketKey) || 0) + 1);

    const rawTurns = match.turns || 0;
    if (rawTurns > 0) {
      totalTurns += rawTurns;
      const clamped = Math.min(25, Math.max(10, rawTurns));
      turnCounts.set(clamped, turnCounts.get(clamped) + 1);
    }
  }

  const timeline = Array.from(timelineMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([label, count]) => ({ label, count }));

  const turns = Array.from(turnCounts.entries()).map(([turn, count]) => ({
    label: turn === 10 ? "10-" : turn === 25 ? "25+" : String(turn),
    count,
  }));

  return {
    totalMatches,
    avgTurns: totalMatches > 0 ? totalTurns / totalMatches : 0,
    timeline,
    turns,
  };
}