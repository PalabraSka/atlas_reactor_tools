// js/services/formatter.js
// Pure ES module shared by scripts/sync-db.js (Node) and js/services/api.js (browser).
// Formats raw Strapi /stats rows into JSON-safe { monthKey, match, row } objects for database building.

export const ALLOWED_GAMETYPES = new Set(['PvP', 'FourLancer']);

/**
 * Formats one raw Strapi `/stats` item into JSON-safe match and participant objects.
 * Returns `null` when game metadata is missing or when `gametype` is not `PvP` or `FourLancer`.
 * @param {Object} item - Raw Strapi record containing `id` and `attributes` (with populated `game` and optional `advancedstats`)
 * @returns {{ monthKey: string, match: Object, row: Object } | null} Formatted payload grouped by `YYYY-MM`, or `null` if skipped
 */
export function formatStatItem(item){
	const attr = item?.attributes;
	const gameRel = attr?.game?.data;
	if (!attr || !gameRel) return null;

	const gAttr = gameRel.attributes;
	if (!gAttr || !ALLOWED_GAMETYPES.has(gAttr.gametype)) return null;

	const gameDbId = gameRel.id;
	const dateIso = new Date(gAttr.date).toISOString();
	const monthKey = dateIso.slice(0, 7); // "YYYY-MM" from match date
	const user = attr.user ?? '';

	const match = {
		id: gameDbId,
		gameId: gAttr.gameid,
		date: dateIso,
		map: gAttr.map,
		gametype: gAttr.gametype,
		turns: gAttr.turns,
		score: gAttr.score,
		teamWin: gAttr.teamwin,
		version: gAttr.version,
	};

	const row = {
		rowId: item.id,
		gameDbId,
		date: dateIso,
		map: gAttr.map,
		gametype: gAttr.gametype,
		user,
		isBot: !user.includes('#'),
		freelancer: attr.character,
		team: attr.team,
		won: attr.team === gAttr.teamwin,
		takedowns: attr.takedowns,
		deaths: attr.deaths,
		deathblows: attr.deathblows,
		damage: attr.damage,
		healing: attr.healing,
		damageReceived: attr.damage_received,
		absorb: attr.TotalPlayerAbsorb,
		powerups: attr.PowerupsCollected,
		catalysts: {
			dash: attr.DashCatalystName,
			combat: attr.CombatCatalystName,
			prep: attr.PrepCatalystName,
		},
		awards: {
			deadliest: attr.Deadliest,
			supportiest: attr.Supportiest,
			tankiest: attr.Tankiest,
			mostDecorated: attr.MostDecorated,
		},
		abilities: (attr.advancedstats?.data ?? []).map((ab) => ({
			name: ab.attributes.AbilityName,
			slot: ab.attributes.ActionType, // 0=M1, 1=M2, 2=Space, 3=Q, 4=E
			casts: ab.attributes.CastCount,
			damage: ab.attributes.TotalDamage,
			healing: ab.attributes.TotalHealing,
			absorb: ab.attributes.TotalAbsorb,
			targetsHit: ab.attributes.TotalTargetsHit,
		})),
	};

	return { monthKey, match, row };
}
