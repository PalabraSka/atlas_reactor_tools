const TERRAIN_TYPES = new Set(["normal", "wall", "semiWall", "bush"]);
const OUTER_WALL_TYPES = new Set(["wall", "semiWall"]);
const VISION_RANGE = 6;
const VISION_DIRECTIONS = [
  { name: "north", x: 0, y: -1 },
  { name: "east", x: 1, y: 0 },
  { name: "south", x: 0, y: 1 },
  { name: "west", x: -1, y: 0 },
];
const POWERUP_SYMBOLS = {
  might: "M",
  heal: "+",
  energy: "E",
  haste: "H",
  xRay: "X",
  carousel: "C",
};
const POWERUP_LABELS = {
  might: "Might",
  heal: "Heal",
  energy: "Energy",
  haste: "Haste",
  xRay: "X-Ray vision",
  carousel: "Carousel",
};
const ROTATED_EDGE_DIRECTIONS = {
  north: "east",
  east: "south",
  south: "west",
  west: "north",
};

const state = {
  panel: null,
  maps: [],
  selectedMap: null,
  mapData: null,
  rotation: 0,
  freelancers: [],
  team: "blue",
  units: [],
  draggedItem: null,
  nextUnitId: 1,
  resizeObserver: null,
  contextMenuAnchor: null,
  requestedMapId: null,
  requestId: 0,
};

function setStatus(message, isError = false) {
  const status = state.panel.querySelector("#tactical-map-status");
  status.textContent = message;
  status.classList.toggle("is-error", isError);
}

function validateMap(data) {
  if (!data || typeof data !== "object" || Array.isArray(data) ||
      !Number.isInteger(data.width) || data.width < 1 || data.width > 40 ||
      !Number.isInteger(data.height) || data.height < 1 || data.height > 40 ||
      !Array.isArray(data.tiles) || data.tiles.length !== data.height) {
    throw new Error("Map layout has invalid dimensions or tile data.");
  }

  data.tiles.forEach((row, y) => {
    if (!Array.isArray(row) || row.length !== data.width) {
      throw new Error(`Map tile row ${y + 1} does not match its width.`);
    }
    row.forEach((tile, x) => {
      if (!tile || !TERRAIN_TYPES.has(tile.type)) {
        throw new Error(`Invalid tile at column ${x + 1}, row ${y + 1}.`);
      }
    });
  });

  return data;
}

function trimOuterWallLayers(data) {
  const powerups = data.powerups || [];
  const edges = data.edges || [];
  const hasFeatureOnLine = (axis, index) =>
    powerups.some((feature) => feature[axis] === index) ||
    edges.some((feature) => feature[axis] === index);

  function countOuterLayers(tiles, axis, fromEnd) {
    const lineCount = axis === "y" ? tiles.length : tiles[0].length;
    let wallLayers = 0;
    while (wallLayers < lineCount) {
      const index = fromEnd ? lineCount - 1 - wallLayers : wallLayers;
      const isWallLayer = axis === "y"
        ? tiles[index].every((tile) => OUTER_WALL_TYPES.has(tile.type))
        : tiles.every((row) => OUTER_WALL_TYPES.has(row[index].type));
      if (!isWallLayer) break;
      wallLayers++;
    }

    const removableLayers = Math.max(0, wallLayers - 1);
    let trimLayers = 0;
    while (trimLayers < removableLayers) {
      const index = fromEnd ? lineCount - 1 - trimLayers : trimLayers;
      if (hasFeatureOnLine(axis, index)) break;
      trimLayers++;
    }

    return trimLayers;
  }

  const trimTop = countOuterLayers(data.tiles, "y", false);
  const trimBottom = Math.min(
    countOuterLayers(data.tiles, "y", true),
    data.height - trimTop - 1
  );
  const firstRow = trimTop;
  const lastRow = data.height - trimBottom;
  const tiles = data.tiles.slice(firstRow, lastRow);
  const trimLeft = countOuterLayers(tiles, "x", false);
  const trimRight = Math.min(
    countOuterLayers(tiles, "x", true),
    data.width - trimLeft - 1
  );
  const lastColumn = data.width - trimRight;

  function rebaseFeatures(features) {
    return (features || [])
      .filter((feature) =>
        feature.x >= trimLeft && feature.x < lastColumn &&
        feature.y >= firstRow && feature.y < lastRow
      )
      .map((feature) => ({
        ...feature,
        x: feature.x - trimLeft,
        y: feature.y - firstRow,
      }));
  }

  return {
    ...data,
    width: lastColumn - trimLeft,
    height: lastRow - firstRow,
    tiles: tiles.map((row) => row.slice(trimLeft, lastColumn)),
    powerups: rebaseFeatures(powerups),
    edges: rebaseFeatures(edges),
  };
}

function indexFeatures(features = []) {
  const indexed = new Map();
  features.forEach((feature) => {
    if (!Number.isInteger(feature.x) || !Number.isInteger(feature.y)) return;
    const key = `${feature.x}:${feature.y}`;
    if (!indexed.has(key)) indexed.set(key, []);
    indexed.get(key).push(feature);
  });
  return indexed;
}

function indexUnits(units) {
  const indexed = new Map();
  units.forEach((unit) => indexed.set(`${unit.x}:${unit.y}`, unit));
  return indexed;
}

function addMarker(cell, className, label, title) {
  const marker = document.createElement("span");
  marker.className = className;
  marker.textContent = label;
  marker.title = title;
  marker.setAttribute("aria-hidden", "true");
  cell.append(marker);
}

function rotatePosition({ x, y }, height) {
  return { x: height - 1 - y, y: x };
}

function rotateMapData(data, quarterTurns) {
  let width = data.width;
  let height = data.height;
  let tiles = data.tiles;
  let powerups = data.powerups || [];
  let edges = data.edges || [];

  for (let turn = 0; turn < quarterTurns; turn++) {
    const rotatedTiles = Array.from({ length: width }, () => Array(height));
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        rotatedTiles[x][height - 1 - y] = tiles[y][x];
      }
    }

    powerups = powerups.map((powerup) => ({ ...powerup, ...rotatePosition(powerup, height) }));
    edges = edges.map((edge) => ({
      ...edge,
      ...rotatePosition(edge, height),
      edge: ROTATED_EDGE_DIRECTIONS[edge.edge] || edge.edge,
    }));

    tiles = rotatedTiles;
    [width, height] = [height, width];
  }

  return { ...data, width, height, tiles, powerups, edges };
}

function rotateUnits(quarterTurns) {
  let width = state.mapData.width;
  let height = state.mapData.height;

  for (let turn = 0; turn < quarterTurns; turn++) {
    state.units = state.units.map((unit) => ({
      ...unit,
      ...rotatePosition(unit, height),
    }));
    [width, height] = [height, width];
  }
}

function fitMapToViewport() {
  const viewport = state.panel?.querySelector("#tactical-map-viewport");
  const grid = viewport?.querySelector(".tactical-map-grid");
  if (!viewport || !grid) return;

  const styles = getComputedStyle(viewport);
  const availableWidth = viewport.clientWidth -
    parseFloat(styles.paddingLeft) - parseFloat(styles.paddingRight);
  const availableHeight = viewport.clientHeight -
    parseFloat(styles.paddingTop) - parseFloat(styles.paddingBottom);
  const columns = Number(grid.getAttribute("aria-colcount"));
  const rows = Number(grid.getAttribute("aria-rowcount"));
  if (availableWidth <= 0 || availableHeight <= 0 || columns <= 0 || rows <= 0) return;

  const tileSize = Math.min(availableWidth / columns, availableHeight / rows);
  grid.style.setProperty("--tile-size", `${tileSize}px`);
}

function isWallTile(map, x, y) {
  const type = map.tiles[y][x].type;
  return type === "wall" ||
    (type === "semiWall" &&
      (x === 0 || y === 0 || x === map.width - 1 || y === map.height - 1));
}

function hasWallEdgeBetween(map, x, y, nextX, nextY) {
  const edgeX = Math.min(x, nextX);
  const edgeY = Math.min(y, nextY);
  const edge = x !== nextX ? "east" : "south";
  return (map.edges || []).some((candidate) =>
    candidate.type === "wall" &&
    candidate.x === edgeX &&
    candidate.y === edgeY &&
    candidate.edge === edge
  );
}

function hasClearLineOfSight(map, origin, target) {
  if (isWallTile(map, target.x, target.y)) return false;

  let x = origin.x;
  let y = origin.y;
  const deltaX = Math.abs(target.x - x);
  const deltaY = Math.abs(target.y - y);
  const stepX = Math.sign(target.x - x);
  const stepY = Math.sign(target.y - y);
  let crossedX = 0;
  let crossedY = 0;

  while (x !== target.x || y !== target.y) {
    if (deltaX === 0) {
      if (hasWallEdgeBetween(map, x, y, x, y + stepY)) return false;
      y += stepY;
      crossedY++;
    } else if (deltaY === 0) {
      if (hasWallEdgeBetween(map, x, y, x + stepX, y)) return false;
      x += stepX;
      crossedX++;
    } else {
      const verticalCrossing = (2 * crossedX + 1) * deltaY;
      const horizontalCrossing = (2 * crossedY + 1) * deltaX;

      if (verticalCrossing === horizontalCrossing) {
        const sideX = x + stepX;
        const sideY = y + stepY;
        if (isWallTile(map, sideX, y) && isWallTile(map, x, sideY)) return false;
        x += stepX;
        y += stepY;
        crossedX++;
        crossedY++;
      } else if (verticalCrossing < horizontalCrossing) {
        if (hasWallEdgeBetween(map, x, y, x + stepX, y)) return false;
        x += stepX;
        crossedX++;
      } else {
        if (hasWallEdgeBetween(map, x, y, x, y + stepY)) return false;
        y += stepY;
        crossedY++;
      }
    }

    if ((x !== target.x || y !== target.y) && isWallTile(map, x, y)) return false;
  }

  return true;
}

function calculateVision(map, origin) {
  const visibleTiles = new Set();
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      const deltaX = Math.abs(x - origin.x);
      const deltaY = Math.abs(y - origin.y);
      const majorAxis = Math.max(deltaX, deltaY);
      const minorAxis = Math.min(deltaX, deltaY);
      if (majorAxis + minorAxis * 0.5 > VISION_RANGE) continue;
      if (hasClearLineOfSight(map, origin, { x, y })) {
        visibleTiles.add(`${x}:${y}`);
      }
    }
  }
  return visibleTiles;
}

function getVisionBoundaryEdges(visibleTiles, width, height) {
  const boundaryEdges = new Map();
  visibleTiles.forEach((key) => {
    const [x, y] = key.split(":").map(Number);
    VISION_DIRECTIONS.forEach((direction) => {
      const neighborX = x + direction.x;
      const neighborY = y + direction.y;
      if (neighborX < 0 || neighborX >= width || neighborY < 0 || neighborY >= height) return;
      if (visibleTiles.has(`${neighborX}:${neighborY}`)) return;
      if (!boundaryEdges.has(key)) boundaryEdges.set(key, new Set());
      boundaryEdges.get(key).add(direction.name);
    });
  });
  return boundaryEdges;
}

function closeUnitContextMenu(restoreFocus = false) {
  document.querySelector(".tactical-unit-context-menu")?.remove();
  const anchor = state.contextMenuAnchor;
  state.contextMenuAnchor = null;
  if (restoreFocus) anchor?.focus();
}

function openUnitContextMenu(unit, portrait) {
  closeUnitContextMenu();
  const menu = document.createElement("div");
  menu.className = "tactical-unit-context-menu";
  menu.setAttribute("role", "group");
  menu.setAttribute("aria-label", `${unit.freelancer.name} options`);

  const toggleButton = document.createElement("button");
  toggleButton.className = "tactical-unit-vision-toggle";
  toggleButton.type = "button";
  toggleButton.setAttribute("aria-pressed", String(Boolean(unit.visionEnabled)));
  const visionIcon = document.createElement("img");
  visionIcon.src = "assets/icons/vision.webp";
  visionIcon.alt = "";
  visionIcon.setAttribute("aria-hidden", "true");
  const toggleLabel = document.createElement("span");
  toggleLabel.textContent = unit.visionEnabled ? "Hide vision lines" : "Show vision lines";
  toggleButton.append(visionIcon, toggleLabel);
  toggleButton.addEventListener("click", () => {
    unit.visionEnabled = !unit.visionEnabled;
    closeUnitContextMenu();
    renderMap(state.selectedMap, rotateMapData(state.mapData, state.rotation));
    state.panel.querySelector(`[data-unit-id="${unit.id}"]`)?.focus();
  });
  menu.append(toggleButton);
  document.body.append(menu);

  const anchorRect = portrait.getBoundingClientRect();
  const menuRect = menu.getBoundingClientRect();
  const gap = 6;
  const padding = 8;
  const left = Math.max(padding, Math.min(
    anchorRect.left,
    window.innerWidth - menuRect.width - padding
  ));
  let top = anchorRect.bottom + gap;
  if (top + menuRect.height > window.innerHeight - padding) {
    top = anchorRect.top - menuRect.height - gap;
  }
  top = Math.max(padding, Math.min(top, window.innerHeight - menuRect.height - padding));
  menu.style.left = `${left}px`;
  menu.style.top = `${top}px`;
  state.contextMenuAnchor = portrait;
  toggleButton.focus();
}

function renderMap(map, data) {
  const viewport = state.panel.querySelector("#tactical-map-viewport");
  const grid = document.createElement("div");
  grid.className = "tactical-map-grid";
  grid.setAttribute("role", "grid");
  grid.setAttribute("aria-label", `${map.name} map grid`);
  grid.setAttribute("aria-rowcount", String(data.height));
  grid.setAttribute("aria-colcount", String(data.width));
  grid.style.setProperty("--map-columns", String(data.width));
  grid.style.setProperty("--map-rows", String(data.height));

  const powerups = indexFeatures(data.powerups);
  const edges = indexFeatures(data.edges);
  const units = indexUnits(state.units);
  const visionEdges = new Map();
  state.units.filter((unit) => unit.visionEnabled).forEach((unit) => {
    getVisionBoundaryEdges(calculateVision(data, unit), data.width, data.height)
      .forEach((directions, key) => {
        if (!visionEdges.has(key)) visionEdges.set(key, new Set());
        directions.forEach((direction) => visionEdges.get(key).add(direction));
      });
  });

  data.tiles.forEach((row, y) => {
    const mapRow = document.createElement("div");
    mapRow.className = "tactical-map-row";
    mapRow.setAttribute("role", "row");
    mapRow.setAttribute("aria-rowindex", String(y + 1));

    row.forEach((tile, x) => {
      const key = `${x}:${y}`;
      const cell = document.createElement("div");
      cell.className = `tactical-tile tile-${tile.type}`;
      cell.dataset.x = String(x);
      cell.dataset.y = String(y);
      cell.dataset.terrain = tile.type;
      cell.setAttribute("role", "gridcell");
      cell.setAttribute("aria-colindex", String(x + 1));
      const details = [`Column ${x + 1}, row ${y + 1}`, tile.type];

      (powerups.get(key) || []).forEach((powerup) => {
        const label = POWERUP_LABELS[powerup.power] || powerup.power;
        addMarker(cell, `tactical-powerup-marker power-${powerup.power}`, POWERUP_SYMBOLS[powerup.power] || "?", label);
        details.push(`${label} power-up`);
      });

      (edges.get(key) || []).forEach((edge) => {
        if (!["north", "east", "south", "west"].includes(edge.edge)) return;
        if (edge.type !== "halfCover" && edge.type !== "wall") return;
        const edgeMarker = document.createElement("span");
        edgeMarker.className = `tactical-edge edge-${edge.edge} edge-${edge.type}`;
        edgeMarker.setAttribute("aria-hidden", "true");
        cell.append(edgeMarker);
        details.push(`${edge.type === "wall" ? "Wall" : "Half cover"} on ${edge.edge} edge`);
      });

      const unit = units.get(key);
      if (unit) {
        const portrait = document.createElement("img");
        portrait.className = `tactical-unit-portrait team-${unit.team}`;
        portrait.src = unit.freelancer.image;
        portrait.alt = "";
        portrait.title = `${unit.freelancer.name} · ${unit.team === "blue" ? "Blue" : "Red"} Team`;
        portrait.tabIndex = 0;
        portrait.setAttribute("role", "button");
        portrait.setAttribute("aria-label", `${unit.freelancer.name}, ${unit.team} team options`);
        portrait.draggable = true;
        portrait.dataset.unitId = String(unit.id);
        cell.append(portrait);
        details.push(`${unit.freelancer.name}, ${unit.team === "blue" ? "Blue" : "Red"} Team`);
      }

      (visionEdges.get(key) || []).forEach((direction) => {
        const boundary = document.createElement("span");
        boundary.className = `tactical-vision-edge edge-${direction}`;
        boundary.setAttribute("aria-hidden", "true");
        cell.append(boundary);
      });

      cell.setAttribute("aria-label", details.join(", "));
      mapRow.append(cell);
    });
    grid.append(mapRow);
  });

  viewport.replaceChildren(grid);
  fitMapToViewport();
  state.panel.querySelector("#tactical-map-name").textContent = map.name;
  state.panel.querySelector("#tactical-map-dimensions").textContent =
    `${data.width} × ${data.height}`;
  state.panel.querySelector("#tactical-map-rotation").textContent =
    `${state.rotation * 90}°`;
  state.panel.querySelector("#tactical-map-hover").textContent =
    "Hover over a tile to inspect it.";
}

function rotateMap(direction) {
  if (!state.mapData || !state.selectedMap) return;
  closeUnitContextMenu();
  rotateUnits(direction === 3 ? 3 : 1);
  state.rotation = (state.rotation + direction + 4) % 4;
  renderMap(state.selectedMap, rotateMapData(state.mapData, state.rotation));
}

function renderFreelancers() {
  const list = state.panel.querySelector("#tactical-freelancer-list");
  const teamSwitch = state.panel.querySelector(".tactical-team-switch");
  const query = state.panel.querySelector("#tactical-freelancer-search").value
    .trim()
    .toLocaleLowerCase();
  const matches = state.freelancers.filter((freelancer) =>
    freelancer.name.toLocaleLowerCase().includes(query)
  );
  const content = document.createDocumentFragment();

  teamSwitch.querySelectorAll(".tactical-team-button").forEach((button) => {
    const isSelected = button.dataset.team === state.team;
    button.classList.toggle("is-selected", isSelected);
    button.setAttribute("aria-pressed", String(isSelected));
  });

  if (matches.length === 0) {
    const emptyState = document.createElement("p");
    emptyState.className = "tactical-freelancer-empty";
    emptyState.textContent = "No freelancers found.";
    content.append(emptyState);
  } else {
    matches.forEach((freelancer) => {
      const item = document.createElement("button");
      item.className = "tactical-freelancer";
      item.type = "button";
      item.draggable = true;
      item.dataset.freelancerId = freelancer.id;
      item.title = `Drag ${freelancer.name} to the map for the ${state.team === "blue" ? "Blue" : "Red"} Team`;

      const portrait = document.createElement("img");
      portrait.className = `team-${state.team}`;
      portrait.src = freelancer.image;
      portrait.alt = "";
      portrait.loading = "lazy";
      const name = document.createElement("span");
      name.textContent = freelancer.name;
      item.append(portrait, name);
      content.append(item);
    });
  }

  list.replaceChildren(content);
  state.panel.querySelector("#tactical-freelancer-count").textContent =
    `${matches.length} freelancer${matches.length === 1 ? "" : "s"}`;
}

function findTile(event) {
  if (!(event.target instanceof Element)) return null;
  return event.target.closest(".tactical-tile");
}

function canPlaceUnitOnTile(tile) {
  return tile.dataset.terrain === "normal" || tile.dataset.terrain === "bush";
}

function clearDropTargets() {
  state.panel.querySelectorAll(".tactical-tile.is-drop-target")
    .forEach((tile) => tile.classList.remove("is-drop-target"));
}

function handleDrop(event) {
  const tile = findTile(event);
  if (!tile || !state.draggedItem) return;

  event.preventDefault();
  if (!canPlaceUnitOnTile(tile)) {
    clearDropTargets();
    setStatus("Freelancers can only be placed on normal or bush tiles.", true);
    state.draggedItem = null;
    return;
  }

  const x = Number(tile.dataset.x);
  const y = Number(tile.dataset.y);
  const occupiedByOtherUnit = state.units.some((unit) =>
    unit.x === x && unit.y === y &&
    (state.draggedItem.type !== "unit" || unit.id !== state.draggedItem.unitId)
  );

  clearDropTargets();
  if (occupiedByOtherUnit) {
    setStatus("That tile is already occupied.", true);
    state.draggedItem = null;
    return;
  }

  if (state.draggedItem.type === "freelancer") {
    const freelancer = state.freelancers.find(
      (entry) => entry.id === state.draggedItem.freelancerId
    );
    if (!freelancer) {
      state.draggedItem = null;
      return;
    }
    const teamName = state.draggedItem.team === "blue" ? "Blue" : "Red";
    state.units.push({
      id: state.nextUnitId++,
      freelancer,
      team: state.draggedItem.team,
      x,
      y,
      visionEnabled: false,
    });
    setStatus(`Placed ${freelancer.name} for ${teamName} Team.`);
  } else {
    const unit = state.units.find((entry) => entry.id === state.draggedItem.unitId);
    if (!unit) {
      state.draggedItem = null;
      return;
    }
    unit.x = x;
    unit.y = y;
    setStatus(`Moved ${unit.freelancer.name}.`);
  }

  state.draggedItem = null;
  renderMap(state.selectedMap, rotateMapData(state.mapData, state.rotation));
}

async function loadMap(map) {
  if (!map) return;
  closeUnitContextMenu();
  const requestId = ++state.requestId;
  state.requestedMapId = map.id;
  state.selectedMap = map;
  state.mapData = null;
  state.rotation = 0;
  state.units = [];
  const path = map.topologyFile || `data/maps/${encodeURIComponent(map.name)}.json`;
  state.panel.querySelector("#tactical-map-viewport").replaceChildren();
  state.panel.querySelector("#tactical-map-name").textContent = map.name;
  state.panel.querySelector("#tactical-map-dimensions").textContent = "Loading…";
  state.panel.querySelector("#tactical-map-rotation").textContent = "0°";
  state.panel.querySelector("#rotate-map-left").disabled = true;
  state.panel.querySelector("#rotate-map-right").disabled = true;
  setStatus(`Loading ${map.name}…`);

  try {
    const response = await fetch(`./${path}`, { cache: "no-store" });
    if (!response.ok) {
      throw new Error(`Map layout request failed (HTTP ${response.status}).`);
    }
    const data = trimOuterWallLayers(validateMap(await response.json()));
    if (requestId !== state.requestId) return;
    state.mapData = data;
    state.panel.querySelector("#rotate-map-left").disabled = false;
    state.panel.querySelector("#rotate-map-right").disabled = false;
    renderMap(map, rotateMapData(data, state.rotation));
    setStatus(`Loaded ${map.name}.`);
  } catch (error) {
    if (requestId !== state.requestId) return;
    state.panel.querySelector("#tactical-map-dimensions").textContent = "Unavailable";
    setStatus(`Could not load ${map.name}: ${error.message}`, true);
  }
}

export function init(panel) {
  closeUnitContextMenu();
  state.panel = panel;
  state.maps = [];
  state.team = "blue";
  state.units = [];
  state.draggedItem = null;
  state.nextUnitId = 1;
  state.requestedMapId = null;
  state.requestId = 0;

  panel.innerHTML = `
    <section class="tactical-tool">
      <div class="tactical-toolbar">
        <div class="tactical-toolbar-controls">
          <label class="tactical-map-picker">
            <span class="field-label">MAP</span>
            <select id="tactical-map-select" aria-label="Select map"></select>
          </label>
          <div class="tactical-toolbar-actions" role="group" aria-label="Rotate map">
            <button class="tactical-rotate-button" id="rotate-map-left" type="button" aria-label="Rotate map 90 degrees left" disabled>
              Rotate left 90°
            </button>
            <button class="tactical-rotate-button" id="rotate-map-right" type="button" aria-label="Rotate map 90 degrees right" disabled>
              Rotate right 90°
            </button>
          </div>
        </div>
        <div class="tactical-map-meta">
          <strong id="tactical-map-name">Select a map</strong>
          <span id="tactical-map-dimensions">—</span>
          <span id="tactical-map-rotation">0°</span>
        </div>
      </div>
      <div class="tactical-map-workspace">
        <div class="tactical-map-viewport" id="tactical-map-viewport"></div>
        <aside class="tactical-freelancer-toolbox" aria-label="Freelancer placement tools">
          <div class="tactical-freelancer-controls">
            <label class="tactical-freelancer-search">
              <span class="field-label">FREELANCERS</span>
              <input id="tactical-freelancer-search" type="search" placeholder="Search..." autocomplete="off" />
            </label>
            <div class="tactical-team-switch" role="group" aria-label="Team">
              <button class="tactical-team-button is-selected" type="button" data-team="blue" aria-pressed="true">BLUE</button>
              <button class="tactical-team-button" type="button" data-team="red" aria-pressed="false">RED</button>
            </div>
          </div>
          <p class="tactical-freelancer-count" id="tactical-freelancer-count"></p>
          <div class="tactical-freelancer-list" id="tactical-freelancer-list"></div>
        </aside>
      </div>
      <div class="tactical-map-footer">
        <p id="tactical-map-hover" class="tactical-map-hover">Hover over a tile to inspect it.</p>
        <p id="tactical-map-status" class="tactical-map-status" role="status">Loading map catalog…</p>
      </div>
    </section>
  `;

  panel.querySelector("#tactical-map-select").addEventListener("change", (event) => {
    const map = state.maps.find((entry) => entry.id === event.target.value);
    if (map) loadMap(map);
  });
  panel.querySelector("#rotate-map-left").addEventListener("click", () => rotateMap(3));
  panel.querySelector("#rotate-map-right").addEventListener("click", () => rotateMap(1));
  panel.querySelector(".tactical-team-switch").addEventListener("click", (event) => {
    const button = event.target.closest(".tactical-team-button");
    if (!button || button.dataset.team === state.team) return;
    state.team = button.dataset.team;
    renderFreelancers();
  });
  panel.querySelector("#tactical-freelancer-search").addEventListener("input", renderFreelancers);
  panel.querySelector("#tactical-freelancer-list").addEventListener("dragstart", (event) => {
    const item = event.target.closest(".tactical-freelancer");
    if (!item) return;
    state.draggedItem = {
      type: "freelancer",
      freelancerId: item.dataset.freelancerId,
      team: state.team,
    };
    event.dataTransfer.effectAllowed = "copy";
    event.dataTransfer.setData("text/plain", item.dataset.freelancerId);
  });

  const viewport = panel.querySelector("#tactical-map-viewport");
  state.resizeObserver?.disconnect();
  state.resizeObserver = new ResizeObserver(fitMapToViewport);
  state.resizeObserver.observe(viewport);

  viewport.addEventListener("pointerover", (event) => {
    const tile = event.target.closest(".tactical-tile");
    if (!tile) return;
    const terrain = tile.dataset.terrain;
    panel.querySelector("#tactical-map-hover").textContent =
      `Column ${Number(tile.dataset.x) + 1}, row ${Number(tile.dataset.y) + 1} · ${terrain}`;
  });
  viewport.addEventListener("pointerleave", () => {
    panel.querySelector("#tactical-map-hover").textContent =
      "Hover over a tile to inspect it.";
  });
  viewport.addEventListener("click", (event) => {
    const portrait = event.target.closest(".tactical-unit-portrait");
    if (!portrait) return;
    const unit = state.units.find((entry) => entry.id === Number(portrait.dataset.unitId));
    if (unit) openUnitContextMenu(unit, portrait);
  });
  viewport.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    const portrait = event.target.closest(".tactical-unit-portrait");
    if (!portrait) return;
    event.preventDefault();
    const unit = state.units.find((entry) => entry.id === Number(portrait.dataset.unitId));
    if (unit) openUnitContextMenu(unit, portrait);
  });
  viewport.addEventListener("dragstart", (event) => {
    const portrait = event.target.closest(".tactical-unit-portrait");
    if (!portrait) return;
    state.draggedItem = { type: "unit", unitId: Number(portrait.dataset.unitId) };
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", portrait.dataset.unitId);
  });
  viewport.addEventListener("dragover", (event) => {
    const tile = findTile(event);
    if (!tile || !state.draggedItem) return;
    const x = Number(tile.dataset.x);
    const y = Number(tile.dataset.y);
    const occupiedByOtherUnit = state.units.some((unit) =>
      unit.x === x && unit.y === y &&
      (state.draggedItem.type !== "unit" || unit.id !== state.draggedItem.unitId)
    );
    clearDropTargets();
    if (!canPlaceUnitOnTile(tile) || occupiedByOtherUnit) {
      event.dataTransfer.dropEffect = "none";
      return;
    }
    event.preventDefault();
    event.dataTransfer.dropEffect = state.draggedItem.type === "freelancer" ? "copy" : "move";
    tile.classList.add("is-drop-target");
  });
  viewport.addEventListener("drop", handleDrop);
  panel.addEventListener("dragend", () => {
    state.draggedItem = null;
    clearDropTargets();
  });
  document.addEventListener("click", (event) => {
    if (event.target.closest(".tactical-unit-context-menu, .tactical-unit-portrait")) return;
    closeUnitContextMenu();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && state.contextMenuAnchor) {
      closeUnitContextMenu(true);
    }
  });
  document.addEventListener("scroll", () => closeUnitContextMenu(), true);
  window.addEventListener("resize", () => closeUnitContextMenu());
}

export function render(panel, db) {
  state.freelancers = db.getAllFreelancers()
    .filter((freelancer) => freelancer?.id && freelancer?.name && freelancer?.image)
    .slice()
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
  renderFreelancers();

  const maps = db.getAllMaps()
    .filter((map) => map?.id && map?.name)
    .slice()
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
  const select = panel.querySelector("#tactical-map-select");
  const previousId = select.value;
  state.maps = maps;

  select.replaceChildren(...maps.map((map) => {
    const option = document.createElement("option");
    option.value = map.id;
    option.textContent = map.name;
    return option;
  }));

  if (maps.length === 0) {
    select.disabled = true;
    state.requestedMapId = null;
    setStatus("The map catalog is empty.", true);
    return 0;
  }

  select.disabled = false;
  select.value = maps.some((map) => map.id === previousId) ? previousId : maps[0].id;
  const selectedMap = maps.find((map) => map.id === select.value);
  if (selectedMap.id !== state.requestedMapId) loadMap(selectedMap);
  return maps.length;
}
