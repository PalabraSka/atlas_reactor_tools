# Atlas Reactor Tools

Tools for the game Atlas Reactor.

## Freelancer data

The freelancer roster is stored in `data/freelancers.json`. Each entry includes an ID, name, portrait path, role, affiliation ID, hit points, and health/damage/survival/difficulty hints (ratings from 1 to 10). Missing hint values default to `1`; other unfilled values are `null`. Roles are `Firepower`, `Frontline`, or `Support`; trust IDs, names, and images are listed in `data/trusts.json`. Ability data is kept separately from the freelancer records.

Open `tools/tools.html` through a local web server and choose the **Freelancer editor** tab; it loads both data files automatically. Browsers block pages opened as `file://` from reading other local files, so use **Load JSON** to select both files in that case. Export the finished freelancer JSON and replace the source file with the downloaded copy.

## Map editor

Open `tools.html` in a browser to create and edit tile-based maps. Choose a terrain tool or an editor mode, then click or drag on the grid. Resize the map while preserving content that still fits. Use **Import JSON** to continue editing a saved map, and **Export JSON** to download it.

The editor supports maps up to 40 × 40. Normal tiles are walkable; walls block movement and abilities; semi-walls block movement but allow abilities; bushes hide occupants from observers outside the bush. Spawn markers identify the starting position for each of four players on the Blue Team or Red Team. Select a player slot to place or move its spawn; press Delete while the slot is active to clear it. First-turn move tiles are a separate set shared by everyone on that team and use the Blue/Red Team buttons in the spawn section.

Power-up pads are overlays on terrain and use one of `might`, `heal`, `energy`, `haste`, `xRay`, or `carousel`. Select a power-up tool and click the grid to place it. Timing rules are stored per map and apply to every pad of the same type; each tool row contains that type's first-spawn and absent-turn settings. `firstSpawnTurn` sets the first appearance; `respawnTurns` counts full turns absent after collection, with `0` meaning no respawn. Defaults are Might: turn 1 and 6 absent turns; Heal, Energy, and Haste: turn 1 and 4 absent turns; X-Ray: turn 15 and never respawns; Carousel: turn 1, starts with Might, and returns after 3 absent turns. A Carousel cycles randomly among Might, Heal, Energy, and Haste.

Half cover and full walls are exclusive edge details stored between adjacent tiles. Select an edge tool and click a shared tile edge to place or remove it. Map metadata, image paths, and layout paths are managed by `data/static/maps.json`; each layout path is configured with `topologyFile`.

The map JSON format (version 3) is:

```json
{
  "formatVersion": 3,
  "name": "Example map",
  "width": 2,
  "height": 1,
  "tiles": [
    [
      { "type": "normal" },
      { "type": "bush" }
    ]
  ],
  "powerups": [
    { "x": 0, "y": 0, "power": "might" }
  ],
  "powerupRules": {
    "might": { "firstSpawnTurn": 1, "respawnTurns": 6 },
    "heal": { "firstSpawnTurn": 1, "respawnTurns": 4 },
    "energy": { "firstSpawnTurn": 1, "respawnTurns": 4 },
    "haste": { "firstSpawnTurn": 1, "respawnTurns": 4 },
    "xRay": { "firstSpawnTurn": 15, "respawnTurns": 0 },
    "carousel": { "firstSpawnTurn": 1, "respawnTurns": 3, "startsWith": "might" }
  },
  "spawns": [
    { "team": "A", "player": 1, "x": 0, "y": 0 }
  ],
  "firstTurnMoves": {
    "A": [{ "x": 0, "y": 0 }],
    "B": []
  },
  "edges": [
    { "x": 0, "y": 0, "edge": "east", "type": "halfCover" }
  ]
}
```

Coordinates are zero-based. Edge directions use `east` or `south` to represent each shared boundary once; edge types are `halfCover` and `wall`. Terrain types are `normal`, `wall`, `semiWall`, and `bush`. Version 1 and 2 files are accepted. Version 1 power-up tiles and covers migrate to features; version 2 per-pad timings consolidate into map-wide rules, retaining the first non-default timing for each type. Export writes version 3. Shared first-turn tiles are shown with a single team-colored glow, or split diagonally when both teams share a tile.
