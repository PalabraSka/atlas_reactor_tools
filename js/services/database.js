// js/services/database.js
import { fetchAllData } from "./api.js";

const CATALYSTS = new Map([
  ["SecondWind_Prep", { name: "Second Wind", category: "PrepPhase", image: "assets/catalysts/Catalyst-Second_Wind.webp" }],
  ["ReduceCooldown_Prep", { name: "Brain Juice", category: "PrepPhase", image: "assets/catalysts/Catalyst-Brain_Juice.webp" }],
  ["StarterCritShot", { name: "Critical Shot", category: "PrepPhase", image: "assets/catalysts/Catalyst-Critical_Shot.webp" }],
  ["StarterEnergyRegen", { name: "Regenergy", category: "PrepPhase", image: "assets/catalysts/Catalyst-Regenergy.webp" }],
  ["Flash", { name: "Shift", category: "DashPhase", image: "assets/catalysts/Catalyst-Shift.webp" }],
  ["FlashAndStealth", { name: "Fade", category: "DashPhase", image: "assets/catalysts/Catalyst-Fade.webp" }],
  ["FlashToAlly", { name: "Regroup", category: "DashPhase", image: "assets/catalysts/Catalyst-Regroup.webp" }],
  ["FlashAndRoot", { name: "Fetter", category: "DashPhase", image: "assets/catalysts/Catalyst-Fetter.webp" }],
  ["Cleanse", { name: "Adrenaline", category: "BlastPhase", image: "assets/catalysts/Catalyst-Adrenaline.webp" }],
  ["BuffEnhancer", { name: "Echo Boost", category: "BlastPhase", image: "assets/catalysts/Catalyst-Echo_Boost.webp" }],
  ["RevealArea", { name: "Probe", category: "BlastPhase", image: "assets/catalysts/Catalyst-Probe.webp" }],
  ["DebuffSingleSquareScramble", { name: "Chronosurge", category: "BlastPhase", image: "assets/catalysts/Catalyst-Chronosurge.webp" }],
]);

const ACHIEVEMENTS = new Map([
  ["mostDecorated", { name: "Exemplar", color: "gold", image: "assets/medals/exemplaer.webp" }],
  ["deadliest", { name: "Devastator", color: "red", image: "assets/medals/devastator.webp" }],
  ["supportiest", { name: "Cornerstone", color: "green", image: "assets/medals/cornerstone.webp" }],
  ["tankiest", { name: "Vanguard", color: "blue", image: "assets/medals/vanguard.webp" }],
]);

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
 *   getAllFreelancers: () => Object[],
 *   getAllMaps: () => Object[],
 *   getCatalyst: (catalystId: string) => Object | null,
 *   getAchievement: (achievementId: string) => Object | null,
 *   getMapMeta: (mapName: string) => Object | null
 * }} Query interface over indexed matches, players, and freelancers
 */
export function buildDatabase({ games = {}, rows = [], freelancers = [], maps = [] } = {}) {
	const matches = new Map();
	const playersRows = [];
	const rowsByPlayer = new Map();
	const rowsByLancer = new Map();
	const freelancerMeta = new Map();
  const mapMeta = new Map(
    maps
      .filter((map) => map?.name)
      .map((map) => [String(map.name).trim().toLowerCase(), map])
  );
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
    getAllMaps: () => Array.from(mapMeta.values()),
    getFreelancerMeta: (freelancerName) => freelancerMeta.get(freelancerName) ?? null,
    getCatalyst: (catalystId) => CATALYSTS.get(String(catalystId)) ?? null,
    getAchievement: (achievementId) => ACHIEVEMENTS.get(String(achievementId)) ?? null,
    getMapMeta: (mapName) => mapMeta.get(String(mapName || "").trim().toLowerCase()) ?? null,
  };
}

export async function initDatabase({ onProgress, forceRefresh = false } = {}) {
  const [{ games, rows }, freelancersRes, mapsRes] = await Promise.all([
    fetchAllData({ onProgress, forceRefresh }),
    fetch("./data/static/freelancers.json"),
    fetch("./data/static/maps.json"),
  ]);

  if (!freelancersRes.ok) {
    throw new Error(`Failed to load freelancers.json (${freelancersRes.status})`);
  }
  if (!mapsRes.ok) {
    throw new Error(`Failed to load maps.json (${mapsRes.status})`);
  }

  const freelancerData = await freelancersRes.json();
  const mapData = await mapsRes.json();
  return buildDatabase({
    games,
    rows,
    freelancers: freelancerData.freelancers ?? [],
    maps: mapData.maps ?? [],
  });
}