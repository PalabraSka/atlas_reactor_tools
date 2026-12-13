// scripts/sync-db.js
import fs from 'node:fs/promises';
import path from 'node:path';
import { formatStatItem } from '../js/services/formatter.js';

const API_URL = 'https://stats-production.evos.live/api/stats';
const DATA_DIR = path.resolve('data');
const MANIFEST_PATH = path.join(DATA_DIR, 'manifest.json');
const PAGE_SIZE = 100;

/**
 * Reads and parses a JSON file from server, returning `fallback` if missing or unreadable.
 * @template T
 * @param {string} filePath - Path to the target JSON file
 * @param {T} fallback - Default value returned when the file does not exist or fails to parse
 * @returns {Promise<T>} Parsed JSON content or `fallback`
 */
async function readJson(filePath, fallback) {
	try {
		return JSON.parse(await fs.readFile(filePath, 'utf8'));
	} catch {
		return fallback;
	}
}

/**
 * Fetches incremental `PvP` and `FourLancer` rows newer than `manifest.lastRowId`,
 * appends unseen `rowId` records into `data/snapshot_YYYY-MM.json`, and updates `data/manifest.json`.
 * @returns {Promise<void>}
 */
async function main() {
	const manifest = await readJson(MANIFEST_PATH, {
		lastRowId: 0,
		updatedAt: null,
		months: [],
	});

	const loadedMonths = new Map();
	const dirtyMonths = new Set();

  /**
  * Loads (or initializes) a monthly snapshot bucket in memory along with its deduplication `Set`.
  * Declared inside `main()`.
  * @param {string} monthKey - Month identifier formatted as `YYYY-MM`
  * @returns {Promise<{ filePath: string, data: { month: string, games: Object<string, Object>, rows: Object[] }, seenRowIds: Set<number> }>} Cached bucket entry
  */
	async function getMonthBucket(monthKey) {
		if (!loadedMonths.has(monthKey)) {
			const filePath = path.join(DATA_DIR, `snapshot_${monthKey}.json`);
			const data = await readJson(filePath, {
				month: monthKey,
				games: {},
				rows: [],
			});
			const seenRowIds = new Set(data.rows.map((r) => r.rowId));
			loadedMonths.set(monthKey, { filePath, data, seenRowIds });
		}
		return loadedMonths.get(monthKey);
	}

	let page = 1;
	let totalPages = 1;
	let addedCount = 0;
	let nextLastRowId = manifest.lastRowId;

	while (page <= totalPages) {
		const params = new URLSearchParams({
			'filters[id][$gt]': String(manifest.lastRowId),
			'filters[game][gametype][$in][0]': 'PvP',
			'filters[game][gametype][$in][1]': 'FourLancer',
			'sort': 'id:asc',
			'populate': '*',
			'pagination[page]': String(page),
			'pagination[pageSize]': String(PAGE_SIZE),
		});

		const res = await fetch(`${API_URL}?${params}`);
		if (!res.ok) throw new Error(`API failed on page ${page}: ${res.status}`);

		const json = await res.json();
		totalPages = json.meta?.pagination?.pageCount ?? 1;

		for (const item of json.data ?? []) {
			if (item.id > nextLastRowId) nextLastRowId = item.id;

			const formatted = formatStatItem(item);
			if (!formatted) continue;

			const bucket = await getMonthBucket(formatted.monthKey);
			if (bucket.seenRowIds.has(formatted.row.rowId)) continue;

			bucket.seenRowIds.add(formatted.row.rowId);
			if (!bucket.data.games[formatted.match.id]) {
				bucket.data.games[formatted.match.id] = formatted.match;
			}
			bucket.data.rows.push(formatted.row);
			dirtyMonths.add(formatted.monthKey);
			addedCount++;
		}

		console.log(`Fetched page ${page}/${totalPages}`);
		page++;
	}

	if (addedCount === 0 && nextLastRowId === manifest.lastRowId) {
		console.log('No new rows since last sync.');
		return;
	}

	await fs.mkdir(DATA_DIR, { recursive: true });
	const monthSet = new Set(manifest.months);

	for (const monthKey of dirtyMonths) {
		const { filePath, data } = loadedMonths.get(monthKey);
		await fs.writeFile(filePath, JSON.stringify(data));
		monthSet.add(monthKey);
	}

	manifest.lastRowId = nextLastRowId;
	manifest.updatedAt = new Date().toISOString();
	manifest.months = Array.from(monthSet).sort();
	await fs.writeFile(MANIFEST_PATH, JSON.stringify(manifest, null, 2));

	console.log(`Added ${addedCount} new rows. lastRowId=${manifest.lastRowId}`);
}

main();
