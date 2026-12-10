"use strict";

(() => {
  async function loadGameDataShards(directory) {
    const basePath = directory.endsWith("/") ? directory : `${directory}/`;
    const manifestResponse = await fetch(`${basePath}index.json`);
    if (!manifestResponse.ok) {
      throw new Error(`Could not load ${manifestResponse.url} (${manifestResponse.status}).`);
    }

    const manifest = await manifestResponse.json();
    if (!manifest || manifest.schemaVersion !== 1 || !Array.isArray(manifest.files) || manifest.files.length === 0) {
      throw new Error("The game shard manifest has an invalid format.");
    }

    const filenames = new Set();
    const games = {};
    for (const filename of manifest.files) {
      if (!/^games-\d{3}\.json$/.test(filename) || filenames.has(filename)) {
        throw new Error(`The game shard manifest contains an invalid filename: ${filename}.`);
      }
      filenames.add(filename);

      const response = await fetch(`${basePath}${filename}`);
      if (!response.ok) {
        throw new Error(`Could not load ${response.url} (${response.status}).`);
      }
      const shard = await response.json();
      if (!shard || typeof shard !== "object" || Array.isArray(shard)) {
        throw new Error(`Game shard ${filename} has an invalid format.`);
      }

      Object.entries(shard).forEach(([gameId, game]) => {
        if (Object.prototype.hasOwnProperty.call(games, gameId)) {
          throw new Error(`Game ${gameId} occurs in more than one shard.`);
        }
        games[gameId] = game;
      });
    }

    return games;
  }

  window.loadGameDataShards = loadGameDataShards;
})();
