// scripts/sync-db.js
import fs from 'node:fs/promises';
import path from 'node:path';

const API_URL = 'https://evos.live';
const SNAPSHOT_PATH = path.resolve('data/snapshot.json');
const PAGE_SIZE = 100;

async function main() {
	let snapshot = { lastRowId: 0, updatedAt: null, rows: [] };
	try {
		const existing = await fs.readFile(SNAPSHOT_PATH, 'utf8');
		snapshot = JSON.parse(existing);
		console.log(`Loaded snapshot up to row ID ${snapshot.lastRowId}`);
	} catch {
		console.log('No existing snapshot found. Doing initial sync...');
	}

	let page = 1;
	let totalPages = 1;
	let newCount = 0;

	while (page <= totalPages) {
		const params = new URLSearchParams({
			'filters[id][$gt]': String(snapshot.lastRowId),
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
			snapshot.rows.push(item);
			if (item.id > snapshot.lastRowId) {
				snapshot.lastRowId = item.id;
			}
			newCount++;
		}

		console.log(`Fetched page ${page}/${totalPages} (+${(json.data ?? []).length} rows)`);
		page++;
	}

	if (newCount > 0) {
		snapshot.updatedAt = new Date().toISOString();
		await fs.mkdir(path.dirname(SNAPSHOT_PATH), { recursive: true });
		await fs.writeFile(SNAPSHOT_PATH, JSON.stringify(snapshot));
		console.log(`Saved ${newCount} new rows. Total rows: ${snapshot.rows.length}`);
	} else {
		console.log('No new rows since last sync.');
	}
}

main();
