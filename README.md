# Atlas Reactor Tools

Tools for the game Atlas Reactor.

## Freelancer data

The freelancer roster is stored in `data/freelancers.json`. Each entry includes an ID, name, portrait path, role, affiliation ID, hit points, and health/damage/survival/difficulty hints (ratings from 1 to 10). Missing hint values default to `1`; other unfilled values are `null`. Roles are `Firepower`, `Frontline`, or `Support`; trust IDs, names, and images are listed in `data/trusts.json`. Ability data is kept separately from the freelancer records.

Open `tools/tools.html` through a local web server and choose the **Freelancer editor** tab; it loads both data files automatically. Browsers block pages opened as `file://` from reading other local files, so use **Load JSON** to select both files in that case. Export the finished freelancer JSON and replace the source file with the downloaded copy.

## Map editor

Open `tools.html` in a browser to create and edit tile-based maps. Choose a terrain or power-up tool and click or drag on the grid to paint. Resize the map while preserving tiles that still fit. Use **Import JSON** to continue editing a saved map, and **Export JSON** to download it.

The editor supports maps up to 40 × 40. Normal tiles are walkable; walls block movement and abilities; semi-walls block movement but allow abilities; bushes hide occupants from observers outside the bush. Half cover is stored on the shared edge between two adjacent tiles, separately from the terrain.

Power-up pads use one of `might`, `heal`, `energy`, `haste`, `xRay`, or `carousel`. A Carousel cycles randomly among Might, Heal, Energy, and Haste, starting with Might.

The map JSON format is:

```json
{
  "formatVersion": 1,
  "name": "Example map",
  "width": 2,
  "height": 1,
  "tiles": [
    [
      { "type": "normal" },
      { "type": "powerup", "power": "might" }
    ]
  ],
  "covers": [
    { "x": 0, "y": 0, "edge": "east" }
  ],
  "images": {
    "background": "arena-background.png",
    "thumbnail": "arena-card.png"
  }
}
```

Coordinates are zero-based. Cover edges use `east` or `south` to represent each shared boundary once. Tile types are `normal`, `wall`, `semiWall`, `bush`, and `powerup`. The optional `images` object stores only the `background` and `thumbnail` filenames, never image contents. Keep those PNG, JPG, WebP, or GIF files (up to 5 MB each) under `data/images/`; the editor previews chosen files for the current session and resolves saved filenames from that folder when reopening a map. The browser editor cannot copy files into that folder, so add the selected image files there separately.
