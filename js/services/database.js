// js/services/database.js
// Build the database from the raw rows returned by the API.

export function buildDatabase(rawRows) {

    // Parameters for filtering the data.
    const gametypes = ['PvP', 'FourLancer']
    
	const matches = new Map();		// gameDbId -> Match Object
	const playersRows = [];         // Every individual player performance row
	const rowsByPlayer = new Map();	// "cybx#675" -> [Row, Row...]
	const rowsByLancer = new Map();	// "Zuki" -> [Row, Row...]

	for (const item of rawRows) {
		const attr = item.attributes;
		const gameRel = attr.game?.data;
		if (!gameRel) continue;

		const gameDbId = gameRel.id;
		const gAttr = gameRel.attributes;
		const isBot = !attr.user.includes('#');

		// 1. Create or retrieve the parent Match record. This avoid to have twice the same match since its referenced 1
		// time per player inside the match.
		let match = matches.get(gameDbId);
		if (!match && gametypes.includes(gAttr.gametype)) {
			match = {
				id: gameDbId,
				gameId: gAttr.gameid,
				date: new Date(gAttr.date),
				map: gAttr.map,
				gametype: gAttr.gametype, // 'PvP', 'Coop', 'FourLancer', 'Custom'
				turns: gAttr.turns,
				score: gAttr.score,
				teamWin: gAttr.teamwin,	 // 'TeamA' or 'TeamB'
				version: gAttr.version,
				participants: [],
			};
			matches.set(gameDbId, match);
		}
        
        // check out we found a matching PVP or FourLancer match for the current row.
        if (match) {

            // 2. Flatten the player performance row (and its 5 abilities)
            const row = {
                rowId: item.id,
                gameDbId,
                date: match.date,
                map: match.map,
                gametype: match.gametype,
                user: attr.user,
                freelancer: attr.character,
                team: attr.team,
                won: attr.team === match.teamWin,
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
                abilities: (attr.advancedstats?.data ?? []).map(ab => ({
                    name: ab.attributes.AbilityName,
                    slot: ab.attributes.ActionType, // 0=M1, 1=M2, 2=Space, 3=Q, 4=E
                    casts: ab.attributes.CastCount,
                    damage: ab.attributes.TotalDamage,
                    healing: ab.attributes.TotalHealing,
                    absorb: ab.attributes.TotalAbsorb,
                    targetsHit: ab.attributes.TotalTargetsHit,
                })),
            };

            match.participants.push(row);

            // 3. Index player rows for fast querying
            playersRows.push(row);

            if (!rowsByPlayer.has(row.user)) rowsByPlayer.set(row.user, []);
            rowsByPlayer.get(row.user).push(row);

            if (!rowsByLancer.has(row.freelancer)) rowsByLancer.set(row.freelancer, []);
            rowsByLancer.get(row.freelancer).push(row);
        }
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
