"use strict";

(() => {
  const TERRAIN_TYPES = new Set(["normal", "wall", "semiWall", "bush"]);
  const POWER_TYPES = new Set(["might", "heal", "energy", "haste", "xRay", "carousel"]);
  const TEAMS = ["A", "B"];
  const PLAYERS = [1, 2, 3, 4];
  const DEFAULT_POWERUP_RULES = {
    might: { firstSpawnTurn: 1, respawnTurns: 6 },
    heal: { firstSpawnTurn: 1, respawnTurns: 4 },
    energy: { firstSpawnTurn: 1, respawnTurns: 4 },
    haste: { firstSpawnTurn: 1, respawnTurns: 4 },
    xRay: { firstSpawnTurn: 15, respawnTurns: 0 },
    carousel: { firstSpawnTurn: 1, respawnTurns: 3, startsWith: "might" }
  };
  const POWER_LABELS = {
    might: "Might",
    heal: "Heal",
    energy: "Energy",
    haste: "Haste",
    xRay: "X-Ray vision",
    carousel: "Carousel"
  };
  const TEAM_LABELS = { A: "Blue Team", B: "Red Team" };

  function createDefaultPowerupRules() {
    return Object.fromEntries(Object.entries(DEFAULT_POWERUP_RULES).map(([power, rule]) =>
      [power, { ...rule }]
    ));
  }

  const elements = {
    view: document.querySelector("#map-editor-view"),
    mapSelect: document.querySelector("#map-name"),
    width: document.querySelector("#map-width"),
    height: document.querySelector("#map-height"),
    resizeButton: document.querySelector("#resize-button"),
    importButton: document.querySelector("#import-button"),
    importFile: document.querySelector("#import-file"),
    exportButton: document.querySelector("#export-button"),
    backgroundPreview: document.querySelector("#background-preview"),
    thumbnailPreview: document.querySelector("#thumbnail-preview"),
    backgroundLabel: document.querySelector("#background-image-label"),
    thumbnailLabel: document.querySelector("#thumbnail-image-label"),
    backgroundOpacity: document.querySelector("#background-opacity"),
    backgroundOpacityValue: document.querySelector("#background-opacity-value"),
    grid: document.querySelector("#map-grid"),
    canvasMapName: document.querySelector("#canvas-map-name"),
    canvasDimensions: document.querySelector("#canvas-dimensions"),
    canvasHelp: document.querySelector("#canvas-help"),
    tileCount: document.querySelector("#tile-count"),
    tileTools: document.querySelector("#tile-tools"),
    edgeTools: document.querySelector("#edge-tools"),
    powerupTools: document.querySelector("#powerup-tools"),
    powerupRemoveToggle: document.querySelector("#powerup-remove-toggle"),
    powerupSelectedLabel: document.querySelector("#powerup-selected-label"),
    spawnSlots: document.querySelector("#spawn-slots"),
    spawnSelectedLabel: document.querySelector("#spawn-selected-label"),
    firstTurnTools: document.querySelector("#first-turn-tools"),
    status: document.querySelector("#status-message")
  };

  if (!elements.view) return;

  const state = {
    maps: [],
    selectedMap: null,
    tiles: [],
    powerups: [],
    powerupRules: createDefaultPowerupRules(),
    spawns: [],
    firstTurnMoves: { A: [], B: [] },
    edges: [],
    mapLoadRequest: 0,
    brush: "normal",
    mode: "terrain",
    edgeType: "halfCover",
    firstTurnTeam: "A",
    selectedSpawn: { team: "A", player: 1 },
    painting: false,
    paintMoveTarget: false,
    selectedPowerupPosition: null,
    selectedPowerup: "might",
    backgroundOpacity: Number(elements.backgroundOpacity.value) / 100
  };

  function announce(message, isError = false) {
    elements.status.textContent = message;
    elements.status.classList.toggle("is-error", Boolean(isError));
  }

  function createBlankTiles(width, height) {
    return Array.from({ length: height }, () =>
      Array.from({ length: width }, () => ({ type: "normal" }))
    );
  }

  function validDimension(value) {
    return Number.isInteger(value) && value >= 1 && value <= 40;
  }

  function isInsideMap(x, y, width, height) {
    return Number.isInteger(x) && Number.isInteger(y) &&
      x >= 0 && y >= 0 && x < width && y < height;
  }

  function validateMapData(data) {
    if (!data || typeof data !== "object" || Array.isArray(data) ||
        ![1, 2, 3].includes(data.formatVersion)) {
      throw new Error("Map JSON must have formatVersion 1, 2, or 3.");
    }
    if (!validDimension(data.width) || !validDimension(data.height)) {
      throw new Error("Map width and height must be whole numbers from 1 to 40.");
    }
    if (!Array.isArray(data.tiles) || data.tiles.length !== data.height) {
      throw new Error("Map tile rows do not match its height.");
    }

    const legacyPowerups = [];
    const tiles = data.tiles.map((row, y) => {
      if (!Array.isArray(row) || row.length !== data.width) {
        throw new Error(`Map tile row ${y + 1} does not match its width.`);
      }
      return row.map((tile, x) => {
        if (!tile || typeof tile !== "object" || Array.isArray(tile)) {
          throw new Error(`Invalid tile at column ${x + 1}, row ${y + 1}.`);
        }
        if (tile.type === "powerup") {
          if (!POWER_TYPES.has(tile.power)) {
            throw new Error(`Invalid power-up at column ${x + 1}, row ${y + 1}.`);
          }
          legacyPowerups.push({ x, y, power: tile.power });
          return { type: "normal" };
        }
        if (!TERRAIN_TYPES.has(tile.type)) {
          throw new Error(`Invalid tile at column ${x + 1}, row ${y + 1}.`);
        }
        return { type: tile.type };
      });
    });

    if (data.powerups !== undefined && !Array.isArray(data.powerups)) {
      throw new Error("Map power-ups must be an array.");
    }
    const migratedPowerupRules = {};
    const powerups = [...legacyPowerups, ...(data.powerups || [])].map((powerup, index) => {
      if (!powerup || !isInsideMap(powerup.x, powerup.y, data.width, data.height) ||
          !POWER_TYPES.has(powerup.power)) {
        throw new Error(`Invalid power-up at entry ${index + 1}.`);
      }
      if (data.formatVersion === 2) {
        const firstSpawnTurn = powerup.spawnTurn === undefined ? 1 : powerup.spawnTurn;
        const respawnTurns = powerup.respawnTime === undefined ? 0 : powerup.respawnTime;
        if (!Number.isSafeInteger(firstSpawnTurn) || firstSpawnTurn < 1 ||
            !Number.isSafeInteger(respawnTurns) || respawnTurns < 0) {
          throw new Error(`Power-up timing at entry ${index + 1} must use whole turns (first spawn ≥ 1, respawn ≥ 0).`);
        }
        if (powerup.power !== "carousel" && (firstSpawnTurn !== 1 || respawnTurns !== 0) &&
            !migratedPowerupRules[powerup.power]) {
          migratedPowerupRules[powerup.power] = { firstSpawnTurn, respawnTurns };
        }
      }
      return { x: powerup.x, y: powerup.y, power: powerup.power };
    });
    const powerupPositions = new Set();
    powerups.forEach((powerup) => {
      const key = `${powerup.x}:${powerup.y}`;
      if (powerupPositions.has(key)) throw new Error("Only one power-up can be placed on a tile.");
      powerupPositions.add(key);
    });

    const powerupRules = createDefaultPowerupRules();
    if (data.formatVersion === 3 && data.powerupRules !== undefined) {
      if (!data.powerupRules || typeof data.powerupRules !== "object" ||
          Array.isArray(data.powerupRules)) {
        throw new Error("Map power-up rules must be an object keyed by power-up type.");
      }
      Object.keys(data.powerupRules).forEach((power) => {
        if (!POWER_TYPES.has(power)) throw new Error(`Unknown power-up rule: ${power}.`);
      });
      POWER_TYPES.forEach((power) => {
        const rule = data.powerupRules[power];
        if (rule === undefined) return;
        if (!rule || typeof rule !== "object" || Array.isArray(rule) ||
            !Number.isSafeInteger(rule.firstSpawnTurn) || rule.firstSpawnTurn < 1 ||
            !Number.isSafeInteger(rule.respawnTurns) || rule.respawnTurns < 0) {
          throw new Error(`Power-up rule for ${power} must use whole turns (first spawn ≥ 1, respawn ≥ 0).`);
        }
        if (power === "carousel" && rule.startsWith !== undefined && rule.startsWith !== "might") {
          throw new Error("The power-up carousel must start with Might.");
        }
        powerupRules[power] = {
          firstSpawnTurn: rule.firstSpawnTurn,
          respawnTurns: rule.respawnTurns,
          ...(power === "carousel" ? { startsWith: "might" } : {})
        };
      });
    } else {
      Object.assign(powerupRules, migratedPowerupRules);
    }

    if (data.spawns !== undefined && !Array.isArray(data.spawns)) {
      throw new Error("Map spawns must be an array.");
    }
    const spawns = (data.spawns || []).map((spawn, index) => {
      if (!spawn || !TEAMS.includes(spawn.team) || !PLAYERS.includes(spawn.player) ||
          !isInsideMap(spawn.x, spawn.y, data.width, data.height)) {
        throw new Error(`Invalid spawn at entry ${index + 1}.`);
      }
      return { team: spawn.team, player: spawn.player, x: spawn.x, y: spawn.y };
    });
    const spawnSlots = new Set();
    spawns.forEach((spawn) => {
      const key = `${spawn.team}:${spawn.player}`;
      if (spawnSlots.has(key)) throw new Error(`Duplicate spawn for ${TEAM_LABELS[spawn.team]}, Player ${spawn.player}.`);
      spawnSlots.add(key);
    });

    const firstTurnMoves = { A: [], B: [] };
    if (data.firstTurnMoves !== undefined) {
      if (!data.firstTurnMoves || typeof data.firstTurnMoves !== "object" ||
          Array.isArray(data.firstTurnMoves)) {
        throw new Error("First-turn move tiles must be grouped by team.");
      }
      TEAMS.forEach((team) => {
        const positions = data.firstTurnMoves[team] || [];
        if (!Array.isArray(positions)) throw new Error(`${TEAM_LABELS[team]} move tiles must be an array.`);
        const keys = new Set();
        firstTurnMoves[team] = positions.map((position, index) => {
          if (!position || !isInsideMap(position.x, position.y, data.width, data.height)) {
            throw new Error(`Invalid ${TEAM_LABELS[team]} first-turn tile at entry ${index + 1}.`);
          }
          const key = `${position.x}:${position.y}`;
          if (keys.has(key)) throw new Error(`Duplicate ${TEAM_LABELS[team]} first-turn tile.`);
          keys.add(key);
          return { x: position.x, y: position.y };
        });
      });
    }

    if (data.covers !== undefined && !Array.isArray(data.covers)) {
      throw new Error("Map covers must be an array.");
    }
    const rawEdges = data.edges === undefined
      ? (data.covers || []).map((edge) => ({ ...edge, type: "halfCover" }))
      : data.edges;
    if (!Array.isArray(rawEdges)) {
      throw new Error("Map edges must be an array.");
    }
    const edges = rawEdges.map((edge, index) => {
      if (!edge || !isInsideMap(edge.x, edge.y, data.width, data.height) ||
          !["east", "south"].includes(edge.edge) ||
          !["halfCover", "wall"].includes(edge.type)) {
        throw new Error(`Invalid edge at entry ${index + 1}.`);
      }
      const hasNeighbor = edge.edge === "east"
        ? edge.x < data.width - 1
        : edge.y < data.height - 1;
      if (!hasNeighbor) throw new Error(`Edge ${index + 1} is outside the map.`);
      return { x: edge.x, y: edge.y, edge: edge.edge, type: edge.type };
    });
    const edgePositions = new Set();
    edges.forEach((edge) => {
      const key = `${edge.x}:${edge.y}:${edge.edge}`;
      if (edgePositions.has(key)) throw new Error("Only one edge detail can be placed on a shared edge.");
      edgePositions.add(key);
    });

    return { width: data.width, height: data.height, tiles, powerups, powerupRules, spawns, firstTurnMoves, edges };
  }

  function powerupAt(x, y) {
    return state.powerups.find((powerup) => powerup.x === x && powerup.y === y);
  }

  function edgeAt(x, y, edge) {
    return state.edges.find((item) => item.x === x && item.y === y && item.edge === edge);
  }

  function hasFirstTurnMove(team, x, y) {
    return state.firstTurnMoves[team].some((position) => position.x === x && position.y === y);
  }

  function spawnAt(x, y) {
    return state.spawns.filter((spawn) => spawn.x === x && spawn.y === y);
  }

  function updateTileCount() {
    elements.tileCount.textContent = `${state.tiles.length * (state.tiles[0] || []).length} tiles`;
  }

  function updateCanvasSummary() {
    if (!state.selectedMap) return;
    const width = state.tiles[0].length;
    const height = state.tiles.length;
    elements.canvasMapName.textContent = state.selectedMap.name;
    elements.canvasDimensions.textContent = `${width} × ${height}`;
    elements.width.value = String(width);
    elements.height.value = String(height);
    elements.grid.style.setProperty("--columns", String(width));
    elements.grid.style.setProperty("--background-opacity", String(state.backgroundOpacity));
    updateTileCount();
  }

  function createPowerupMarker(powerup) {
    const marker = document.createElement("button");
    const rule = state.powerupRules[powerup.power];
    const respawnLabel = rule.respawnTurns === 0
      ? "never"
      : `after ${rule.respawnTurns} absent ${rule.respawnTurns === 1 ? "turn" : "turns"}`;
    marker.type = "button";
    marker.className = `powerup-marker power-${powerup.power}`;
    if (state.selectedPowerupPosition &&
        state.selectedPowerupPosition.x === powerup.x &&
        state.selectedPowerupPosition.y === powerup.y) {
      marker.classList.add("is-selected");
    }
    marker.dataset.x = String(powerup.x);
    marker.dataset.y = String(powerup.y);
    marker.setAttribute("aria-label", `${POWER_LABELS[powerup.power]} power-up, first spawn turn ${rule.firstSpawnTurn}, respawn ${respawnLabel}`);
    marker.title = `${POWER_LABELS[powerup.power]} · first appears turn ${rule.firstSpawnTurn} · respawns ${respawnLabel}`;
    marker.textContent = "✦";

    const label = document.createElement("span");
    label.className = "powerup-label";
    label.textContent = powerup.power;
    return [marker, label];
  }

  function createSpawnMarker(spawn) {
    const marker = document.createElement("button");
    marker.type = "button";
    marker.className = `spawn-marker team-${spawn.team.toLowerCase()}`;
    marker.dataset.team = spawn.team;
    marker.dataset.player = String(spawn.player);
    marker.textContent = String(spawn.player);
    marker.title = `${TEAM_LABELS[spawn.team]}, Player ${spawn.player} spawn`;
    marker.setAttribute("aria-label", marker.title);
    return marker;
  }

  function createCoverEdge(x, y, edge) {
    const button = document.createElement("button");
    const detail = edgeAt(x, y, edge);
    button.type = "button";
    button.className = `cover-edge cover-edge-${edge}`;
    button.dataset.x = String(x);
    button.dataset.y = String(y);
    button.dataset.edge = edge;
    button.setAttribute("aria-label", `Toggle ${edge} ${detail ? detail.type : state.edgeType} at column ${x + 1}, row ${y + 1}`);
    button.classList.toggle("has-cover", Boolean(detail && detail.type === "halfCover"));
    button.classList.toggle("has-wall", Boolean(detail && detail.type === "wall"));
    return button;
  }

  function updateCell(cell, x, y) {
    const tile = state.tiles[y][x];
    const spawns = spawnAt(x, y);
    const powerup = powerupAt(x, y);
    const firstTurnTeams = TEAMS.filter((team) => hasFirstTurnMove(team, x, y));
    cell.className = `map-cell tile-${tile.type}`;
    cell.classList.toggle("has-spawn", spawns.length > 0);
    cell.classList.toggle("has-powerup", Boolean(powerup));
    cell.classList.toggle("has-move-team-a", firstTurnTeams.includes("A"));
    cell.classList.toggle("has-move-team-b", firstTurnTeams.includes("B"));
    cell.replaceChildren();
    if (firstTurnTeams.length > 0) {
      const teams = firstTurnTeams.map((team) => TEAM_LABELS[team]);
      cell.setAttribute("aria-label", `First-turn move tile for ${teams.join(" and ")}`);
    } else {
      cell.removeAttribute("aria-label");
    }

    if (tile.type === "wall") {
      const mark = document.createElement("span");
      mark.className = "wall-mark";
      cell.append(mark);
    } else if (tile.type === "semiWall") {
      const mark = document.createElement("span");
      mark.className = "semi-wall-mark";
      cell.append(mark);
    } else if (tile.type === "bush") {
      const mark = document.createElement("span");
      mark.className = "bush-mark";
      mark.setAttribute("aria-hidden", "true");
      mark.textContent = "✹";
      cell.append(mark);
    }

    if (firstTurnTeams.length > 0) {
      const borders = document.createElement("span");
      borders.className = "move-borders";
      firstTurnTeams.forEach((team) => {
        const border = document.createElement("span");
        border.className = `move-border team-${team.toLowerCase()}`;
        border.setAttribute("aria-hidden", "true");
        borders.append(border);
      });
      cell.append(borders);
    }

    if (spawns.length > 0) {
      const markers = document.createElement("span");
      markers.className = "spawn-markers";
      spawns.forEach((spawn) => markers.append(createSpawnMarker(spawn)));
      cell.append(markers);
    }

    if (powerup) cell.append(...createPowerupMarker(powerup));

    if (x < state.tiles[y].length - 1) cell.append(createCoverEdge(x, y, "east"));
    if (y < state.tiles.length - 1) cell.append(createCoverEdge(x, y, "south"));
  }

  function renderGrid() {
    elements.grid.replaceChildren();
    elements.grid.classList.toggle("has-background", Boolean(state.selectedMap && state.selectedMap.background));
    if (state.selectedMap && state.selectedMap.background) {
      const background = document.createElement("img");
      background.className = "map-background-image";
      background.src = `../${state.selectedMap.background}`;
      background.alt = "";
      background.draggable = false;
      elements.grid.append(background);
    }

    state.tiles.forEach((row, y) => {
      row.forEach((tile, x) => {
        const cell = document.createElement("div");
        cell.dataset.x = String(x);
        cell.dataset.y = String(y);
        cell.setAttribute("role", "gridcell");
        updateCell(cell, x, y);
        elements.grid.append(cell);
      });
    });
    updateCanvasSummary();
    updateCanvasHelp();
  }

  function setPreview(preview, path, emptyMessage) {
    preview.replaceChildren();
    if (!path) {
      const empty = document.createElement("span");
      empty.textContent = emptyMessage;
      preview.append(empty);
      return;
    }

    const image = document.createElement("img");
    image.src = `../${path}`;
    image.alt = "";
    image.addEventListener("error", () => {
      const empty = document.createElement("span");
      empty.textContent = `Image not found: ${path}`;
      preview.replaceChildren(empty);
    }, { once: true });
    preview.append(image);
  }

  function updateMapImages() {
    const map = state.selectedMap;
    if (!map) return;
    setPreview(elements.backgroundPreview, map.background, "No background image in data/static/maps.json");
    setPreview(elements.thumbnailPreview, map.thumbnail, "No map-list image in data/static/maps.json");
    elements.backgroundLabel.textContent = map.background || "No background image configured";
    elements.thumbnailLabel.textContent = map.thumbnail || "No map-list image configured";
    renderGrid();
  }

  function updatePowerupSelectedLabel() {
    const position = state.selectedPowerupPosition;
    const power = state.selectedPowerup;
    const rule = state.powerupRules[power];
    const respawnMessage = rule.respawnTurns > 0
      ? `respawns after ${rule.respawnTurns} ${rule.respawnTurns === 1 ? "turn" : "turns"} absent`
      : "never respawns";
    const powerLabel = POWER_LABELS[power];
    const carouselNote = power === "carousel" ? " It starts with Might." : "";
    const pad = position && powerupAt(position.x, position.y);
    const padLabel = pad
      ? `Selected ${powerLabel} pad at column ${position.x + 1}, row ${position.y + 1}.`
      : `${powerLabel} rule for this map.`;
    elements.powerupSelectedLabel.textContent =
      `${padLabel} First spawn turn ${rule.firstSpawnTurn}; ${respawnMessage}.${carouselNote}`;
  }

  function syncPowerupRuleInputs() {
    elements.powerupTools.querySelectorAll(".powerup-rule-input").forEach((input) => {
      input.value = String(state.powerupRules[input.dataset.power][input.dataset.rule]);
    });
    updatePowerupSelectedLabel();
  }

  function updateSpawnSelectedLabel() {
    const { team, player } = state.selectedSpawn;
    const spawn = state.spawns.find((item) => item.team === team && item.player === player);
    elements.spawnSelectedLabel.textContent = spawn
      ? `${TEAM_LABELS[team]}, Player ${player}: column ${spawn.x + 1}, row ${spawn.y + 1}.`
      : `${TEAM_LABELS[team]}, Player ${player}: not placed.`;
  }

  function selectSpawnSlot(team, player) {
    state.selectedSpawn = { team, player };
    setMode("spawn");
    updateSpawnSelectedLabel();
  }

  function selectPowerupTool(button) {
    state.selectedPowerup = button.dataset.power;
    state.selectedPowerupPosition = null;
    setMode("powerup");
    updatePowerupSelectedLabel();
    renderGrid();
  }

  function updateCanvasHelp() {
    const help = {
      terrain: "Click or drag to paint terrain",
      powerup: "Click or drag tiles to place or update power-ups",
      removePowerup: "Click or drag power-up pads to remove them",
      spawn: "Click a tile to place the selected player spawn",
      firstTurn: `Click or drag to mark ${TEAM_LABELS[state.firstTurnTeam]} first-turn move tiles`,
      edge: "Click an inner tile edge to place or remove the selected edge detail"
    };
    elements.canvasHelp.textContent = help[state.mode];
  }

  function installMapData(data) {
    const validated = validateMapData(data);
    state.tiles = validated.tiles;
    state.powerups = validated.powerups;
    state.powerupRules = validated.powerupRules;
    state.spawns = validated.spawns;
    state.firstTurnMoves = validated.firstTurnMoves;
    state.edges = validated.edges;
    state.selectedPowerupPosition = null;
    syncPowerupRuleInputs();
    updatePowerupSelectedLabel();
    updateSpawnSelectedLabel();
    renderGrid();
  }

  async function loadSelectedMap() {
    const map = state.maps.find((entry) => entry.id === elements.mapSelect.value);
    if (!map) return;
    const topologyFile = map.topologyFile || `data/maps/${map.name}.json`;
    const requestId = ++state.mapLoadRequest;
    state.selectedMap = map;
    state.tiles = createBlankTiles(12, 10);
    state.powerups = [];
    state.spawns = [];
    state.firstTurnMoves = { A: [], B: [] };
    state.edges = [];
    state.powerupRules = createDefaultPowerupRules();
    state.selectedPowerupPosition = null;
    syncPowerupRuleInputs();
    updatePowerupSelectedLabel();
    updateSpawnSelectedLabel();
    updateMapImages();
    announce(`Loading ${map.name}...`);

    try {
      const response = await fetch(`../${topologyFile}`, { cache: "no-store" });
      if (requestId !== state.mapLoadRequest) return;
      if (response.status === 404) {
        announce(`No saved layout at ${topologyFile}; started a blank map.`);
        return;
      }
      if (!response.ok) throw new Error(`Map data request failed (HTTP ${response.status}).`);
      const data = await response.json();
      if (requestId !== state.mapLoadRequest) return;
      installMapData(data);
      announce(`Loaded ${map.name} from ${topologyFile}.`);
    } catch (error) {
      if (requestId !== state.mapLoadRequest) return;
      announce(`Could not load ${map.name}: ${error.message}`, true);
    }
  }

  async function loadMapCatalog() {
    try {
      const response = await fetch("../data/static/maps.json", { cache: "no-store" });
      if (!response.ok) throw new Error(`Map catalog request failed (HTTP ${response.status}).`);
      const catalog = await response.json();
      if (!catalog || catalog.schemaVersion !== 1 || !Array.isArray(catalog.maps)) {
        throw new Error("data/static/maps.json must contain a maps array with schemaVersion 1.");
      }
      state.maps = catalog.maps.map((map, index) => {
        if (!map || typeof map.id !== "string" || !map.id ||
            typeof map.name !== "string" || !map.name) {
          throw new Error(`Invalid map entry at position ${index + 1}.`);
        }
        return {
          id: map.id,
          name: map.name,
          background: typeof map.background === "string" ? map.background : "",
          thumbnail: typeof map.thumbnail === "string" ? map.thumbnail : "",
          topologyFile: typeof map.topologyFile === "string" ? map.topologyFile : ""
        };
      }).sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
      if (state.maps.length === 0) throw new Error("The map catalog is empty.");

      elements.mapSelect.replaceChildren(...state.maps.map((map) => {
        const option = document.createElement("option");
        option.value = map.id;
        option.textContent = map.name;
        return option;
      }));
      elements.mapSelect.disabled = false;
      await loadSelectedMap();
    } catch (error) {
      announce(`Could not load the map catalog: ${error.message}`, true);
      elements.mapSelect.replaceChildren(new Option("Map catalog unavailable", ""));
    }
  }

  function setMode(mode) {
    let clearSelectedPad = false;
    if (mode !== state.mode && mode !== "powerup") {
      clearSelectedPad = Boolean(state.selectedPowerupPosition);
      state.selectedPowerupPosition = null;
      updatePowerupSelectedLabel();
    }
    state.mode = mode;
    elements.powerupRemoveToggle.classList.toggle("is-active", mode === "removePowerup");
    elements.powerupRemoveToggle.setAttribute("aria-pressed", String(mode === "removePowerup"));
    elements.tileTools.querySelectorAll(".tile-tool").forEach((button) => {
      const selected = mode === "terrain" && button.dataset.tile === state.brush;
      button.classList.toggle("is-selected", selected);
      button.setAttribute("aria-checked", String(selected));
    });
    elements.powerupTools.querySelectorAll(".powerup-tool").forEach((button) => {
      const selected = mode === "powerup" && button.dataset.power === state.selectedPowerup;
      button.classList.toggle("is-selected", selected);
      button.setAttribute("aria-pressed", String(selected));
    });
    elements.spawnSlots.querySelectorAll(".spawn-slot").forEach((button) => {
      const selected = mode === "spawn" &&
        button.dataset.team === state.selectedSpawn.team &&
        Number(button.dataset.player) === state.selectedSpawn.player;
      button.classList.toggle("is-selected", selected);
      button.setAttribute("aria-pressed", String(selected));
    });
    elements.firstTurnTools.querySelectorAll(".first-turn-tool").forEach((button) => {
      const selected = mode === "firstTurn" && button.dataset.team === state.firstTurnTeam;
      button.classList.toggle("is-selected", selected);
      button.setAttribute("aria-checked", String(selected));
    });
    elements.edgeTools.querySelectorAll(".edge-tool").forEach((button) => {
      const selected = mode === "edge" && button.dataset.edgeType === state.edgeType;
      button.classList.toggle("is-selected", selected);
      button.setAttribute("aria-checked", String(selected));
    });
    elements.grid.className = elements.grid.className.replace(/\bmode-[\w]+\b/g, "").trim();
    elements.grid.classList.add(`mode-${mode}`);
    updateCanvasHelp();
    if (clearSelectedPad) renderGrid();
  }

  function selectBrush(button) {
    state.brush = button.dataset.tile;
    setMode("terrain");
  }

  function selectPowerupAt(x, y) {
    const powerup = powerupAt(x, y);
    if (!powerup) return;
    state.selectedPowerup = powerup.power;
    state.selectedPowerupPosition = { x, y };
    setMode("powerup");
    syncPowerupRuleInputs();
    renderGrid();
  }

  function updatePowerupRule(power) {
    const inputs = elements.powerupTools.querySelectorAll(`.powerup-rule-input[data-power="${power}"]`);
    const firstSpawnTurn = inputs[0].valueAsNumber;
    const respawnTurns = inputs[1].valueAsNumber;
    if (!Number.isSafeInteger(firstSpawnTurn) || firstSpawnTurn < 1 ||
        !Number.isSafeInteger(respawnTurns) || respawnTurns < 0) {
      announce("First spawn turn must be 1 or higher; absent turns before respawn must be 0 or higher.", true);
      return null;
    }
    state.powerupRules[power].firstSpawnTurn = firstSpawnTurn;
    state.powerupRules[power].respawnTurns = respawnTurns;
    renderGrid();
    updatePowerupSelectedLabel();
    announce(`Updated the ${POWER_LABELS[power]} rule for this map.`);
  }

  function placePowerup(x, y) {
    const feature = {
      x,
      y,
      power: state.selectedPowerup
    };
    const existing = powerupAt(x, y);
    if (existing) Object.assign(existing, feature);
    else state.powerups.push(feature);
    state.selectedPowerupPosition = { x, y };
    updatePowerupSelectedLabel();
    renderGrid();
    announce(`Placed ${POWER_LABELS[feature.power]} power-up at column ${x + 1}, row ${y + 1}.`);
  }

  function removePowerup(x, y) {
    const index = state.powerups.findIndex((powerup) => powerup.x === x && powerup.y === y);
    if (index < 0) return;
    state.powerups.splice(index, 1);
    if (state.selectedPowerupPosition &&
        state.selectedPowerupPosition.x === x && state.selectedPowerupPosition.y === y) {
      state.selectedPowerupPosition = null;
    }
    updatePowerupSelectedLabel();
    const cell = elements.grid.querySelector(`.map-cell[data-x="${x}"][data-y="${y}"]`);
    if (cell) updateCell(cell, x, y);
  }

  function placeSpawn(x, y) {
    const { team, player } = state.selectedSpawn;
    const occupant = state.spawns.find((spawn) =>
      spawn.x === x && spawn.y === y && (spawn.team !== team || spawn.player !== player)
    );
    if (occupant) {
      announce(`That tile is already assigned to ${TEAM_LABELS[occupant.team]}, Player ${occupant.player}.`, true);
      return;
    }
    const existing = state.spawns.find((spawn) => spawn.team === team && spawn.player === player);
    if (existing) Object.assign(existing, { x, y });
    else state.spawns.push({ team, player, x, y });
    updateSpawnSelectedLabel();
    renderGrid();
    announce(`Placed ${TEAM_LABELS[team]}, Player ${player} spawn at column ${x + 1}, row ${y + 1}.`);
  }

  function clearSpawn() {
    const { team, player } = state.selectedSpawn;
    const index = state.spawns.findIndex((spawn) => spawn.team === team && spawn.player === player);
    if (index >= 0) {
      state.spawns.splice(index, 1);
      renderGrid();
      announce(`Cleared ${TEAM_LABELS[team]}, Player ${player} spawn.`);
    }
    updateSpawnSelectedLabel();
  }

  function setFirstTurnMove(team, x, y, enabled) {
    const positions = state.firstTurnMoves[team];
    const index = positions.findIndex((position) => position.x === x && position.y === y);
    if (enabled && index < 0) positions.push({ x, y });
    else if (!enabled && index >= 0) positions.splice(index, 1);
    const cell = elements.grid.querySelector(`.map-cell[data-x="${x}"][data-y="${y}"]`);
    if (cell) updateCell(cell, x, y);
  }

  function toggleEdge(button) {
    const x = Number(button.dataset.x);
    const y = Number(button.dataset.y);
    const edge = button.dataset.edge;
    const existing = edgeAt(x, y, edge);
    if (existing && existing.type === state.edgeType) {
      state.edges.splice(state.edges.indexOf(existing), 1);
    } else if (existing) {
      existing.type = state.edgeType;
    } else {
      state.edges.push({ x, y, edge, type: state.edgeType });
    }
    const cell = elements.grid.querySelector(`.map-cell[data-x="${x}"][data-y="${y}"]`);
    if (cell) updateCell(cell, x, y);
  }

  function applyModeToCell(cell) {
    const x = Number(cell.dataset.x);
    const y = Number(cell.dataset.y);
    if (state.mode === "terrain") {
      state.tiles[y][x] = { type: state.brush };
      updateCell(cell, x, y);
    } else if (state.mode === "powerup") {
      placePowerup(x, y);
    } else if (state.mode === "removePowerup") {
      removePowerup(x, y);
    } else if (state.mode === "spawn") {
      placeSpawn(x, y);
      state.painting = false;
    } else if (state.mode === "firstTurn") {
      setFirstTurnMove(state.firstTurnTeam, x, y, state.paintMoveTarget);
    }
  }

  function resizeMap() {
    const width = Number(elements.width.value);
    const height = Number(elements.height.value);
    if (!validDimension(width) || !validDimension(height)) {
      announce("Map width and height must be whole numbers from 1 to 40.", true);
      return;
    }

    const oldTiles = state.tiles;
    state.tiles = Array.from({ length: height }, (_, y) =>
      Array.from({ length: width }, (_, x) => oldTiles[y] && oldTiles[y][x]
        ? oldTiles[y][x]
        : { type: "normal" })
    );
    state.powerups = state.powerups.filter((item) => isInsideMap(item.x, item.y, width, height));
    state.spawns = state.spawns.filter((item) => isInsideMap(item.x, item.y, width, height));
    TEAMS.forEach((team) => {
      state.firstTurnMoves[team] = state.firstTurnMoves[team]
        .filter((position) => isInsideMap(position.x, position.y, width, height));
    });
    state.edges = state.edges.filter((edge) => isInsideMap(edge.x, edge.y, width, height) &&
      (edge.edge === "east" ? edge.x < width - 1 : edge.y < height - 1));
    renderGrid();
    updatePowerupSelectedLabel();
    updateSpawnSelectedLabel();
    announce(`Resized ${state.selectedMap.name} to ${width} × ${height}.`);
  }

  function mapFilename(name) {
    return `${name.replace(/[<>:"/\\|?*\x00-\x1f]/g, "-").trim() || "map"}.json`;
  }

  function exportMap() {
    if (!state.selectedMap) return;
    const data = {
      formatVersion: 3,
      name: state.selectedMap.name,
      width: state.tiles[0].length,
      height: state.tiles.length,
      tiles: state.tiles,
      powerups: state.powerups,
      powerupRules: state.powerupRules,
      spawns: state.spawns.slice().sort((a, b) => a.team.localeCompare(b.team) || a.player - b.player),
      firstTurnMoves: state.firstTurnMoves,
      edges: state.edges
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    const topologyFile = state.selectedMap.topologyFile;
    link.download = topologyFile
      ? topologyFile.split(/[\\/]/).pop()
      : mapFilename(state.selectedMap.name);
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    announce(`Exported ${link.download}. Save it to ${topologyFile || `data/maps/${link.download}`}. Image paths remain in data/static/maps.json.`);
  }

  async function importMap(file) {
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      const importedMap = state.maps.find((map) =>
        map.name.toLocaleLowerCase() === String(data.name || "").toLocaleLowerCase() ||
        map.id.toLocaleLowerCase() === String(data.name || "").toLocaleLowerCase()
      );
      if (!importedMap) throw new Error("The map name must match an entry in data/static/maps.json.");
      const validated = validateMapData(data);
      state.mapLoadRequest++;
      elements.mapSelect.value = importedMap.id;
      state.selectedMap = importedMap;
      state.tiles = validated.tiles;
      state.powerups = validated.powerups;
      state.powerupRules = validated.powerupRules;
      state.spawns = validated.spawns;
      state.firstTurnMoves = validated.firstTurnMoves;
      state.edges = validated.edges;
      state.selectedPowerupPosition = null;
      syncPowerupRuleInputs();
      updateMapImages();
      updatePowerupSelectedLabel();
      updateSpawnSelectedLabel();
      renderGrid();
      announce(`Imported layout for ${importedMap.name}. Export it to save to ${importedMap.topologyFile || `data/maps/${mapFilename(importedMap.name)}`}.`);
    } catch (error) {
      announce(`Import failed: ${error.message}`, true);
    } finally {
      elements.importFile.value = "";
    }
  }

  elements.mapSelect.addEventListener("change", loadSelectedMap);
  elements.resizeButton.addEventListener("click", resizeMap);
  elements.exportButton.addEventListener("click", exportMap);
  elements.importButton.addEventListener("click", () => elements.importFile.click());
  elements.importFile.addEventListener("change", () => importMap(elements.importFile.files[0]));
  elements.backgroundOpacity.addEventListener("input", () => {
    state.backgroundOpacity = Number(elements.backgroundOpacity.value) / 100;
    elements.backgroundOpacityValue.textContent = `${elements.backgroundOpacity.value}%`;
    elements.grid.style.setProperty("--background-opacity", String(state.backgroundOpacity));
  });
  elements.tileTools.addEventListener("click", (event) => {
    const button = event.target.closest(".tile-tool");
    if (button) selectBrush(button);
  });
  elements.powerupTools.addEventListener("click", (event) => {
    const button = event.target.closest(".powerup-tool");
    if (button) selectPowerupTool(button);
  });
  elements.powerupTools.addEventListener("change", (event) => {
    const input = event.target.closest(".powerup-rule-input");
    if (input) updatePowerupRule(input.dataset.power);
  });
  elements.powerupRemoveToggle.addEventListener("click", () => {
    setMode(state.mode === "removePowerup" ? "terrain" : "removePowerup");
  });
  elements.spawnSlots.addEventListener("click", (event) => {
    const button = event.target.closest(".spawn-slot");
    if (button) selectSpawnSlot(button.dataset.team, Number(button.dataset.player));
  });
  elements.firstTurnTools.addEventListener("click", (event) => {
    const button = event.target.closest(".first-turn-tool");
    if (!button) return;
    state.firstTurnTeam = button.dataset.team;
    setMode("firstTurn");
  });
  elements.edgeTools.addEventListener("click", (event) => {
    const button = event.target.closest(".edge-tool");
    if (!button) return;
    state.edgeType = button.dataset.edgeType;
    setMode("edge");
  });
  elements.grid.addEventListener("click", (event) => {
    const edge = event.target.closest(".cover-edge");
    if (edge && state.mode === "edge") toggleEdge(edge);
  });
  elements.grid.addEventListener("pointerdown", (event) => {
    if (event.target.closest(".cover-edge")) return;
    const powerupMarker = event.target.closest(".powerup-marker");
    if (powerupMarker && state.mode !== "spawn") {
      const x = Number(powerupMarker.dataset.x);
      const y = Number(powerupMarker.dataset.y);
      if (state.mode === "removePowerup") removePowerup(x, y);
      else selectPowerupAt(x, y);
      return;
    }
    const spawnMarker = event.target.closest(".spawn-marker");
    if (spawnMarker) {
      selectSpawnSlot(spawnMarker.dataset.team, Number(spawnMarker.dataset.player));
      return;
    }
    const cell = event.target.closest(".map-cell");
    if (!cell) return;
    event.preventDefault();
    if (state.mode === "firstTurn") {
      const team = state.firstTurnTeam;
      state.paintMoveTarget = !hasFirstTurnMove(team, Number(cell.dataset.x), Number(cell.dataset.y));
    }
    state.painting = state.mode !== "spawn" && state.mode !== "edge";
    applyModeToCell(cell);
  });
  elements.grid.addEventListener("pointerover", (event) => {
    if (!state.painting || event.buttons !== 1) return;
    const cell = event.target.closest(".map-cell");
    if (cell) applyModeToCell(cell);
  });
  document.addEventListener("pointerup", () => {
    state.painting = false;
  });
  document.addEventListener("pointercancel", () => {
    state.painting = false;
  });
  document.addEventListener("keydown", (event) => {
    if (event.target.matches("input, select, textarea")) return;
    if (event.key === "Delete" && state.mode === "spawn") {
      clearSpawn();
      event.preventDefault();
    } else if (/^[1-4]$/.test(event.key)) {
      const button = elements.tileTools.querySelector(`[data-tile="${["normal", "wall", "semiWall", "bush"][Number(event.key) - 1]}"]`);
      if (button) selectBrush(button);
    } else if (event.key === "5") {
      setMode(state.mode === "powerup" ? "terrain" : "powerup");
    } else if (event.key.toLocaleLowerCase() === "c") {
      setMode(state.mode === "edge" ? "terrain" : "edge");
    }
  });

  setMode("terrain");
  loadMapCatalog();
})();
