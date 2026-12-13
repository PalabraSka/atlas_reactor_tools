// js/services/database.js
export function buildDatabase({ games = {}, rows = [] } = {}) {
	const matches = new Map();
	const playersRows = [];
	const rowsByPlayer = new Map();
	const rowsByLancer = new Map();
	const seenRowIds = new Set();

	for (const g of Object.values(games)) {
		matches.set(g.id, {
			...g,
			date: new Date(g.date),
			participants: [],
		});
	}

	for (const rawRow of rows) {
		if (seenRowIds.has(rawRow.rowId)) continue;
		seenRowIds.add(rawRow.rowId);

		const match = matches.get(rawRow.gameDbId);
		if (!match) continue;

		const row = { ...rawRow, date: match.date };
		match.participants.push(row);
		playersRows.push(row);

		if (!rowsByPlayer.has(row.user)) rowsByPlayer.set(row.user, []);
		rowsByPlayer.get(row.user).push(row);

		if (!rowsByLancer.has(row.freelancer)) rowsByLancer.set(row.freelancer, []);
		rowsByLancer.get(row.freelancer).push(row);
	}

	return {
		getAllMatches: () => Array.from(matches.values()),
		getMatch: (gameDbId) => matches.get(gameDbId),
		getAllPlayerRows: () => playersRows,
		getPlayerRows: (userTag) => rowsByPlayer.get(userTag) ?? [],
		getAllPlayers: () => Array.from(rowsByPlayer.keys()),
		getFreelancerRows: (freelancerName) => rowsByLancer.get(freelancerName) ?? [],
		getAllFreelancers: () => Array.from(rowsByLancer.keys()),
	};
}
