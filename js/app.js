// js/app.js
import { fetchAllStats } from './services/api.js';
import { buildDatabase } from './services/database.js';

async function init() {
  try {
    const rawRows = await fetchAllStats({
      onProgress: (loaded, total) => {
        console.log(`Loading match data: page ${loaded} of ${total}`);
        // Update your UI progress bar here
      },
    });

    const db = buildDatabase(rawRows);
    console.log(`Database ready: ${db.getAllMatches().length} matches loaded.`);

    // Next step: pass `db` to your stats aggregator and render the leaderboard!
  } catch (error) {
    console.error('Failed to initialize app:', error);
  }
}

init();
