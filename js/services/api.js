// js/services/api.js
import { formatStatItem } from './formatter.js';

const API_BASE_URL = 'https://stats-production.evos.live/api';
const ENDPOINT = '/stats';
const DATA_DIR = './data';
const PAGE_SIZE = 100;
const BATCH_SIZE = 5;
const CACHE_KEY = 'evos_atlas_reactor_formatted_v2';

/**
 * Loads monthly snapshots and any cached IndexedDB state, fetches only live Strapi rows
 * with `id > lastRowId` (excluding `Coop` and `Custom`), deduplicates by `rowId`, and caches the merged state.
 * @param {Object} [options] - Loader configuration
 * @param {(loadedPages: number, totalPages: number) => void} [options.onProgress] - Optional callback invoked after each fetched delta batch
 * @param {boolean} [options.forceRefresh=false] - When `true`, ignores the local IndexedDB cache and rebuilds from snapshots plus live API delta
 * @returns {Promise<{ lastRowId: number, games: Object<string, Object>, rows: Object[] }>} Merged dataset ready for `buildDatabase()`
 */
export async function fetchAllData({ onProgress, forceRefresh = false } = {}) {
	const manifest = await fetchJson(`${DATA_DIR}/manifest.json`);
	const cached = forceRefresh ? null : await getFromIndexedDB(CACHE_KEY);

	const games = {};
	const rows = [];
	const seenRowIds = new Set();
	let lastRowId = manifest?.lastRowId ?? 0;


	/**
 	* Merges a source map of games and list of formatted participant rows into the active state,
 	* skipping any `rowId` already recorded in `seenRowIds`. Declared inside `fetchAllData()`.
 	* @param {Object<string, Object>} [sourceGames={}] - Map of `gameDbId` to formatted match metadata
 	* @param {Object[]} [sourceRows=[]] - Formatted participant row objects
 	* @returns {void}
 	*/
	function absorb(sourceGames = {}, sourceRows = []) {
		for (const [id, match] of Object.entries(sourceGames)) {
			if (!games[id]) games[id] = match;
		}
		for (const row of sourceRows) {
			if (seenRowIds.has(row.rowId)) continue;
			seenRowIds.add(row.rowId);
			rows.push(row);
			if (row.rowId > lastRowId) lastRowId = row.rowId;
		}
	}

	if (manifest?.months?.length) {
		const monthFiles = await Promise.all(
			manifest.months.map((m) => fetchJson(`${DATA_DIR}/snapshot_${m}.json`))
		);
		for (const mf of monthFiles) {
			if (mf) absorb(mf.games, mf.rows);
		}
	}

	if (cached) {
		if (cached.lastRowId > lastRowId) lastRowId = cached.lastRowId;
		absorb(cached.games, cached.rows);
	}

	const rawDelta = await fetchRowsAfter(lastRowId, onProgress);
	for (const item of rawDelta) {
		if (item.id > lastRowId) lastRowId = item.id;
		const formatted = formatStatItem(item);
		if (!formatted) continue;
		if (seenRowIds.has(formatted.row.rowId)) continue;

		seenRowIds.add(formatted.row.rowId);
		if (!games[formatted.match.id]) {
			games[formatted.match.id] = formatted.match;
		}
		rows.push(formatted.row);
	}

	const state = { lastRowId, games, rows };
	await saveToIndexedDB(CACHE_KEY, state);
	return state;
}

/**
 * Fetches a JSON URL with `cache: 'no-cache'` revalidation and returns `null` on HTTP or network errors.
 * no-cache to ensure we always get the latest manifest or snapshot files from the server.
 * @param {string} url - Relative or absolute URL to request
 * @returns {Promise<any | null>} Parsed JSON body, or `null` if unavailable
 */
async function fetchJson(url) {
	try {
		const res = await fetch(url, { cache: 'no-cache' });
		return res.ok ? await res.json() : null;
	} catch {
		return null;
	}
}

/**
 * Downloads all paginated Strapi `/stats` records strictly newer than `lastRowId` in parallel batches.
 * @param {number} lastRowId - Highest participant row ID already stored locally
 * @param {(loadedPages: number, totalPages: number) => void} [onProgress] - Optional progress callback
 * @returns {Promise<Object[]>} Raw Strapi item objects returned across all delta pages
 */
async function fetchRowsAfter(lastRowId, onProgress) {
	const firstPage = await fetchPage(1, lastRowId);
	const firstBatch = firstPage.data ?? [];
	const totalPages = firstPage.meta?.pagination?.pageCount ?? 1;

	if (onProgress) onProgress(1, totalPages);
	if (firstBatch.length === 0 || totalPages <= 1) return firstBatch;

	const collected = [...firstBatch];
	for (let page = 2; page <= totalPages; page += BATCH_SIZE) {
		const promises = [];
		for (let p = page; p < page + BATCH_SIZE && p <= totalPages; p++) {
			promises.push(fetchPage(p, lastRowId));
		}
		const results = await Promise.all(promises);
		for (const res of results) {
			collected.push(...(res.data ?? []));
		}
		if (onProgress) {
			onProgress(Math.min(page + BATCH_SIZE - 1, totalPages), totalPages);
		}
	}
	return collected;
}

/**
 * Requests a single incremental page of `PvP` and `FourLancer` records from Strapi with relations populated.
 * @param {number} pageNumber - 1-based Strapi pagination page index
 * @param {number} lastRowId - Lower-bound row ID passed to `filters[id][$gt]`
 * @returns {Promise<{ data?: Object[], meta?: { pagination?: { pageCount?: number } } }>} Raw Strapi JSON response
 * @throws {Error} When the HTTP response status is not OK
 */
async function fetchPage(pageNumber, lastRowId) {
	const params = new URLSearchParams({
		'filters[id][$gt]': String(lastRowId),
		'filters[game][gametype][$in][0]': 'PvP',
		'filters[game][gametype][$in][1]': 'FourLancer',
		'sort': 'id:asc',
		'populate': '*',
		'pagination[page]': String(pageNumber),
		'pagination[pageSize]': String(PAGE_SIZE),
	});

	const response = await fetch(`${API_BASE_URL}${ENDPOINT}?${params.toString()}`, {
		headers: { 'Content-Type': 'application/json' },
	});
	if (!response.ok) {
		throw new Error(`API request failed (Status ${response.status})`);
	}
	return response.json();
}

/**
 * Opens (and initializes on first run) the `AtlasStatsCache` IndexedDB database.
 * @returns {Promise<IDBDatabase>} Open IndexedDB connection
 */
function openCacheDB() {
	return new Promise((resolve, reject) => {
		const req = indexedDB.open('AtlasStatsCache', 1);
		req.onupgradeneeded = () => req.result.createObjectStore('store');
		req.onsuccess = () => resolve(req.result);
		req.onerror = () => reject(req.error);
	});
}

/**
 * Reads a cached entry by key from the `store` object store in IndexedDB.
 * @param {string} key - Cache key name
 * @returns {Promise<any | null>} Stored value, or `null` if missing or unavailable
 */
async function getFromIndexedDB(key) {
	try {
		const db = await openCacheDB();
		return new Promise((resolve) => {
			const tx = db.transaction('store', 'readonly');
			const req = tx.objectStore('store').get(key);
			req.onsuccess = () => resolve(req.result ?? null);
			req.onerror = () => resolve(null);
		});
	} catch {
		return null;
	}
}

/**
 * Writes a value by key into the `store` object store in IndexedDB.
 * @param {string} key - Cache key name
 * @param {any} data - Serializable value to store
 * @returns {Promise<void>}
 */
async function saveToIndexedDB(key, data) {
	try {
		const db = await openCacheDB();
		const tx = db.transaction('store', 'readwrite');
		tx.objectStore('store').put(data, key);
	} catch (err) {
		console.warn('Could not cache data in IndexedDB:', err);
	}
}
