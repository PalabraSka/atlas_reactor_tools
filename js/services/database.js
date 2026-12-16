// js/services/database.js
import { fetchAllData } from "./api.js";

/**
 * Builds in-memory `Map` indexes and read-only query helpers from formatted `{ games, rows }` data,
 * deduplicating participant entries by `rowId`.
 * @param {Object} [dataset] - Formatted dataset returned by `fetchAllData()`
 * @param {Object<string, Object>} [dataset.games={}] - Map of `gameDbId` to formatted match metadata
 * @param {Object[]} [dataset.rows=[]] - Formatted players row objects
 * @param {Object[]} [dataset.freelancers=[]] - Formatted freelancer metadata
 * @returns {{
 *   getAllMatches: () => Object[],
 *   getMatch: (gameDbId: number) => Object | undefined,
 *   getAllPlayerRows: () => Object[],
 *   getPlayerRows: (userTag: string) => Object[],
 *   getAllPlayers: () => string[],
 *   getFreelancerRows: (freelancerName: string) => Object[],
 *   getAllFreelancers: () => string[]
 * }} Query interface over indexed matches, players, and freelancers
 */
export function buildDatabase({ games = {}, rows = [], freelancers = [] } = {}) {
	const matches = new Map();
	const playersRows = [];
	const rowsByPlayer = new Map();
	const rowsByLancer = new Map();
	const freelancerMeta = new Map();
  const seenRowIds = new Set();

  for (const lancer of freelancers) {
    freelancerMeta.set(lancer.name, lancer);
  }

  for (const g of Object.values(games)) {
    matches.set(g.id, {
      ...g,
      date: new Date(g.date),
      players: [],
    });
  }

  for (const rawRow of rows) {
    if (seenRowIds.has(rawRow.rowId)) continue;
    seenRowIds.add(rawRow.rowId);

    const match = matches.get(rawRow.gameDbId);
    if (!match) continue;

    const row = { ...rawRow, date: match.date };
    match.players.push(row);
    playersRows.push(row);

    if (!rowsByPlayer.has(row.user)) rowsByPlayer.set(row.user, []);
    rowsByPlayer.get(row.user).push(row);

    if (!rowsByLancer.has(row.freelancer)) rowsByLancer.set(row.freelancer, []);
    rowsByLancer.get(row.freelancer).push(row);
  }

  const allMatches = Array.from(matches.values());
  const humanMatches = allMatches.filter(
    (match) => !match.players.some((p) => Boolean(p.isBot))
  );

  return {
    getAllMatches: ({ botGames = false } = {}) => (botGames ? allMatches : humanMatches),
    getMatch: (gameDbId) => matches.get(gameDbId),
    getAllPlayerRows: () => playersRows,
    getPlayerRows: (userTag) => rowsByPlayer.get(userTag) ?? [],
    getAllPlayers: () => Array.from(rowsByPlayer.keys()),
    getFreelancerRows: (freelancerName) => rowsByLancer.get(freelancerName) ?? [],
    getAllFreelancers: () => Array.from(freelancerMeta.values()),
    getFreelancerMeta: (freelancerName) => freelancerMeta.get(freelancerName) ?? null,
  };
}

export async function initDatabase({ onProgress, forceRefresh = false } = {}) {
  const [{ games, rows }, freelancersRes] = await Promise.all([
	fetchAllData({ onProgress, forceRefresh }),
    fetch("./data/static/freelancers.json"),
  ]);

  if (!freelancersRes.ok) {
    throw new Error(`Failed to load freelancers.json (${freelancersRes.status})`);
  }

  const freelancerData = await freelancersRes.json();
  return buildDatabase({
    games,
    rows,
    freelancers: freelancerData.freelancers ?? [],
  });
}