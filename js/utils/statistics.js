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

export function computeFreelancerStats(db, mode = "PvP", range = "all") {
  const cutoffMs = getRangeCutoffMs(range);
  const roster = db.getAllFreelancers();

  const statsMap = new Map(
    roster.map((freelancer) => [
      freelancer.name,
      {
        freelancer,
        games: 0,
        matchesPresent: 0,
        wins: 0,
        mirrorGames: 0,
        mirrorWins: 0,
        turns: 0,
        damage: 0,
        healing: 0,
        damageReceived: 0,
        deathblows: 0,
        takedowns: 0,
        deaths: 0,
        playerMap: new Map(),
      },
    ])
  );

  let gameCount = 0;

  for (const match of db.getAllMatches()) {
    if (!isValidMatch(match, mode)) continue;
    if (match.date.getTime() < cutoffMs) continue;

    gameCount++;
    const turns = Math.max(0, (match.turns || 0) - 1);

    const teamsByFreelancer = new Map();
    for (const p of match.players) {
      if (!teamsByFreelancer.has(p.freelancer)) {
        teamsByFreelancer.set(p.freelancer, new Set());
      }
      teamsByFreelancer.get(p.freelancer).add(p.team);
    }

    for (const freelancerName of teamsByFreelancer.keys()) {
      const entry = statsMap.get(freelancerName);
      if (entry) entry.matchesPresent++;
    }

    for (const p of match.players) {
      const entry = statsMap.get(p.freelancer);
      if (!entry) continue;

      const isMirror = (teamsByFreelancer.get(p.freelancer)?.size ?? 0) > 1;

      entry.games++;
      if (p.won) entry.wins++;

      if (isMirror) {
        entry.mirrorGames++;
        if (p.won) entry.mirrorWins++;
      }

      entry.turns += turns;
      entry.damage += p.damage || 0;
      entry.healing += p.healing || 0;
      entry.damageReceived += p.damageReceived || 0;
      entry.deathblows += p.deathblows || 0;
      entry.takedowns += p.takedowns || 0;
      entry.deaths += p.deaths || 0;

      if (p.user) {
        if (!entry.playerMap.has(p.user)) {
          entry.playerMap.set(p.user, { name: p.user, games: 0, wins: 0 });
        }
        const pRec = entry.playerMap.get(p.user);
        pRec.games++;
        if (p.won) pRec.wins++;
      }
    }
  }

  return Array.from(statsMap.values()).map((entry) => {
    const nonMirrorGames = entry.games - entry.mirrorGames;
    const nonMirrorWins = entry.wins - entry.mirrorWins;

    const winRate = nonMirrorGames > 0 ? nonMirrorWins / nonMirrorGames : null;
    const rawWinRate = entry.games > 0 ? entry.wins / entry.games : null;
    const baseline = rawWinRate ?? winRate ?? 0.5;

    const PRIOR_WEIGHT = 100;
    const players = Array.from(entry.playerMap.values());
    const eligiblePlayers = players.some((pl) => pl.games >= 3)
      ? players.filter((pl) => pl.games >= 3)
      : players;

    let bestPlayer = null;
    let bestScore = -Infinity;

    for (const pl of eligiblePlayers) {
      const plWinRate = pl.wins / pl.games;
      const score = (pl.wins + PRIOR_WEIGHT * baseline) / (pl.games + PRIOR_WEIGHT);
      if (score > bestScore || (score === bestScore && pl.games > (bestPlayer?.games ?? 0))) {
        bestScore = score;
        bestPlayer = {
          name: pl.name,
          games: pl.games,
          wins: pl.wins,
          winRate: plWinRate,
          delta: plWinRate - baseline,
          score,
        };
      }
    }

    const { playerMap, ...cleanEntry } = entry;

    return {
      ...cleanEntry,
      nonMirrorGames,
      winRate,
      rawWinRate,
      pickRate: gameCount > 0 ? entry.matchesPresent / gameCount : null,
      damagePerTurn: entry.turns > 0 ? entry.damage / (entry.turns - entry.games) : null,
      damagePerGame: entry.games > 0 ? entry.damage / entry.games : null,
      damagePerLive: entry.games > 0 ? entry.damage / (entry.deaths + entry.games) : null,
      healingPerTurn: entry.turns > 0 ? entry.healing / (entry.turns - entry.games) : null,
      healingPerGame: entry.games > 0 ? entry.healing / entry.games : null,
      damageReceivedPerTurn: entry.turns > 0 ? entry.damageReceived / (entry.turns - entry.games) : null,
      damageReceivedPerGame: entry.games > 0 ? entry.damageReceived / entry.games : null,
      damageReceivedPerLive: entry.games > 0 ? entry.damageReceived / (entry.deaths + entry.games) : null,
      deathblowsPerTurn: entry.turns > 0 ? entry.deathblows / (entry.turns - entry.games) : null,
      deathPerTurn: entry.turns > 0 ? entry.deaths / (entry.turns - entry.games) : null,
      takedownsPerTurn: entry.turns > 0 ? entry.takedowns / (entry.turns - entry.games) : null,
      bestPlayer,
    };
  });
}

export function computeCompStats(db, mode = "PvP", range = "all") {
  const cutoffMs = getRangeCutoffMs(range);
  const compMap = new Map();
  let totalTeamEntries = 0;

  for (const match of db.getAllMatches()) {
    if (!isValidMatch(match, mode)) continue;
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

/**
 * Returns true only for true human-vs-human matches in the requested mode.
 * Excludes Co-op vs. AI games (fewer than 8 human players or bot entries).
 */
function isValidMatch(match, mode) {
  if (mode && match.gametype !== mode) return false;

  const players = match.players || [];
  if (players.length < 8) return false;

  const teams = new Set();
  for (const p of players) {
    if (!p.user || p.isBot || /^bot\b/i.test(p.user)) return false;
    teams.add(p.team);
  }

  return teams.size === 2;
}
