// scripts/sync-db.js for workflow of github action "sync-data.yml"
import fs from 'node:fs/promises';
import path from 'node:path';

const API_BASE = 'https://evos.live';
const SNAPSHOT_PATH = path.resolve('data/snapshot.json');
const PAGE_SIZE = 1000;

async function main() {
  // 1. Load existing snapshot if present so we only fetch NEW rows
  let snapshot = { lastRowId: 0, updatedAt: null, games: {}, rows: [] };
  try {
    const existing = await fs.readFile(SNAPSHOT_PATH, 'utf8');
    snapshot = JSON.parse(existing);
    console.log(`Loaded existing snapshot up to row ID ${snapshot.lastRowId}`);
  } catch {
    console.log('No existing snapshot found. Doing full initial sync...');
  }

  let page = 1;
  let totalPages = 1;
  let newCount = 0;

  while (page <= totalPages) {
    const params = new URLSearchParams({
      'filters[id][$gt]': snapshot.lastRowId,
      'sort': 'id:asc',
      'populate[game]': '*',
      'pagination[page]': page,
      'pagination[pageSize]': PAGE_SIZE,
    });

    const res = await fetch(`${API_BASE}?${params}`);
    if (!res.ok) throw new Error(`API failed on page ${page}: ${res.status}`);

    const json = await res.json();
    totalPages = json.meta?.pagination?.pageCount ?? 1;

    for (const item of json.data) {
      const a = item.attributes;
      const g = a.game?.data;
      if (!g) continue;

      // Store parent game metadata once
      if (!snapshot.games[g.id]) {
        const ga = g.attributes;
        snapshot.games[g.id] = {
          d: ga.date,
          m: ga.map,
          t: ga.gametype,
          w: ga.teamwin,
          tn: ga.turns,
          s: ga.score,
        };
      }

      // Store slim participant row: [rowId, gameDbId, user, character, team, takedowns, deaths, damage, healing]
      snapshot.rows.push([
        item.id,
        g.id,
        a.user,
        a.character,
        a.team,
        a.takedowns,
        a.deaths,
        a.damage,
        a.healing,
      ]);

      if (item.id > snapshot.lastRowId) {
        snapshot.lastRowId = item.id;
      }
      newCount++;
    }

    console.log(`Fetched page ${page}/${totalPages} (+${json.data.length} rows)`);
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
