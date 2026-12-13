// js/services/api.js
// Fetches all paginated records from Strapi, using IndexedDB to cache results locally.

const API_BASE_URL = 'https://stats-production.evos.live/api';
const ENDPOINT = '/stats';
const PAGE_SIZE = 100; // Strapi v4 default max is usually 100 (ask dev if higher is allowed)
const BATCH_SIZE = 5;	// Fetch 5 pages at a time so we don't overwhelm the server

/**
 * Fetches all paginated records from Strapi, using IndexedDB to cache results locally.
 * @param {Object} options
 * @param {Function} options.onProgress - Optional callback (loadedPages, totalPages) for a loading bar
 * @param {boolean} options.forceRefresh - Bypass cache and re-fetch from API
 */
export async function fetchAllData({ onProgress, forceRefresh = false } = {}) {
	const cacheKey = 'evos_atlas_reactor_raw_stats_v1';

	// 1. Check IndexedDB cache first and returns the cache if it exists and forceRefresh is false.
	if (!forceRefresh) {
		const cached = await getFromIndexedDB(cacheKey);
		if (cached) return cached;
	}

	// 2. Fetch Page 1 to get total pageCount from Strapi's meta object
	const firstPage = await fetchPage(1);
	const allRows = [...firstPage.data];
	const totalPages = firstPage.meta?.pagination?.pageCount ?? 1;

    // Set the initial progress to 1/totalPages since we already fetched the first page
	if (onProgress) onProgress(1, totalPages);

	// 3. Fetch remaining pages in controlled parallel batches
	for (let page = 2; page <= totalPages; page += BATCH_SIZE) {
		const batchPromises = [];
		for (let p = page; p < page + BATCH_SIZE && p <= totalPages; p++) {
			batchPromises.push(fetchPage(p));
		}

		const batchResults = await Promise.all(batchPromises);
		for (const res of batchResults) {
			allRows.push(...res.data);
		}

        // Update progress after each batch
		if (onProgress) {
			onProgress(Math.min(page + BATCH_SIZE - 1, totalPages), totalPages);
		}
	}

	// 4. Save to IndexedDB so next visit is instant
	await saveToIndexedDB(cacheKey, allRows);
	return allRows;
}

/**
 * Fetches a single page from Strapi with nested relations populated.
 */
async function fetchPage(pageNumber) {
	const params = new URLSearchParams({
		'populate': '*', // Includes 'game' and 'advancedstats'
		'pagination[page]': pageNumber,
		'pagination[pageSize]': PAGE_SIZE,
		// Optional: Uncomment the next line if you ONLY want PvP games from the server
		// 'filters[gametype][$eq]': 'PvP',
	});

	const response = await fetch(`${API_BASE_URL}${ENDPOINT}?${params.toString()}`, {
		headers: {
			'Content-Type': 'application/json',
			// Uncomment if the dev gave you a read-only API token:
			// 'Authorization': 'Bearer YOUR_PUBLIC_READ_TOKEN',
		},
	});

	if (!response.ok) {
		throw new Error(`API request failed (Status ${response.status})`);
	}

	return response.json();
}

// --- Lightweight IndexedDB Cache Helpers (No external libraries needed) ---

function openCacheDB() {
	return new Promise((resolve, reject) => {
		const req = indexedDB.open('AtlasStatsCache', 1);
		req.onupgradeneeded = () => req.result.createObjectStore('store');
		req.onsuccess = () => resolve(req.result);
		req.onerror = () => reject(req.error);
	});
}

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

async function saveToIndexedDB(key, data) {
	try {
		const db = await openCacheDB();
		const tx = db.transaction('store', 'readwrite');
		tx.objectStore('store').put(data, key);
	} catch (err) {
		console.warn('Could not cache data in IndexedDB:', err);
	}
}
