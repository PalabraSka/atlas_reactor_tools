"use strict";

(() => {
  const MAX_DIMENSION = 40;
  const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
  const IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]);
  const POWER_TYPES = new Set(["might", "heal", "energy", "haste", "xRay", "carousel"]);
  const TILE_TYPES = new Set(["normal", "wall", "semiWall", "bush", "powerup"]);
  const POWER_LABELS = {
    might: "Might",
    heal: "Heal",
    energy: "Energy",
    haste: "Haste",
    xRay: "X-Ray vision",
    carousel: "Carousel"
  };

  const elements = {
    mapView: document.querySelector("#map-editor-view"),
    mapName: document.querySelector("#map-name"),
    width: document.querySelector("#map-width"),
    height: document.querySelector("#map-height"),
    resize: document.querySelector("#resize-button"),
    grid: document.querySelector("#map-grid"),
    canvasName: document.querySelector("#canvas-map-name"),
    dimensions: document.querySelector("#canvas-dimensions"),
    tileCount: document.querySelector("#tile-count"),
    help: document.querySelector("#canvas-help"),
    powerType: document.querySelector("#power-type"),
    coverToggle: document.querySelector("#cover-toggle"),
    importButton: document.querySelector("#import-button"),
    importFile: document.querySelector("#import-file"),
    backgroundPreview: document.querySelector("#background-preview"),
    backgroundUploadButton: document.querySelector("#background-upload-button"),
    backgroundImageFile: document.querySelector("#background-image-file"),
    backgroundClearButton: document.querySelector("#background-clear-button"),
    backgroundOpacity: document.querySelector("#background-opacity"),
    backgroundOpacityValue: document.querySelector("#background-opacity-value"),
    thumbnailPreview: document.querySelector("#thumbnail-preview"),
    thumbnailUploadButton: document.querySelector("#thumbnail-upload-button"),
    thumbnailImageFile: document.querySelector("#thumbnail-image-file"),
    thumbnailClearButton: document.querySelector("#thumbnail-clear-button"),
    exportButton: document.querySelector("#export-button"),
    status: document.querySelector("#status-message")
  };

  let map = createMap("Untitled map", 12, 10);
  let selectedTool = "normal";
  let selectedPower = "might";
  let coverMode = false;
  let isPainting = false;
  let lastPaintedCell = "";
  const imagePreviews = {
    background: null,
    thumbnail: null
  };

  function createMap(name, width, height) {
    return {
      formatVersion: 1,
      name,
      width,
      height,
      tiles: Array.from({ length: height }, () =>
        Array.from({ length: width }, () => ({ type: "normal" }))
      ),
      covers: [],
      images: {
        background: null,
        thumbnail: null
      }
    };
  }

  function announce(message, isError) {
    elements.status.textContent = message;
    elements.status.classList.toggle("is-error", Boolean(isError));
  }

  function render() {
    elements.grid.replaceChildren();
    elements.grid.style.setProperty("--columns", map.width);
    elements.grid.setAttribute("aria-rowcount", String(map.height));
    elements.grid.setAttribute("aria-colcount", String(map.width));
    const backgroundSource = imageSource("background");
    elements.grid.classList.toggle("has-background", Boolean(backgroundSource));
    elements.grid.style.setProperty("--background-opacity", `${Number(elements.backgroundOpacity.value) / 100}`);
    const coverKeys = new Set(map.covers.map((cover) => `${cover.x},${cover.y},${cover.edge}`));
    const fragment = document.createDocumentFragment();

    if (backgroundSource) {
      const background = document.createElement("img");
      background.className = "map-background-image";
      background.src = backgroundSource;
      background.alt = "";
      background.draggable = false;
      background.setAttribute("aria-hidden", "true");
      background.addEventListener("error", () => {
        background.remove();
        elements.grid.classList.remove("has-background");
        announce(`Background image "${map.images.background}" could not be found in data/images/.`, true);
      }, { once: true });
      fragment.append(background);
    }

    for (let y = 0; y < map.height; y += 1) {
      for (let x = 0; x < map.width; x += 1) {
        const tile = map.tiles[y][x];
        const cell = document.createElement("div");
        cell.className = `map-cell tile-${tile.type}`;
        cell.setAttribute("role", "gridcell");
        cell.setAttribute("aria-rowindex", String(y + 1));
        cell.setAttribute("aria-colindex", String(x + 1));
        cell.setAttribute("aria-label", tileDescription(tile, x, y));
        cell.dataset.x = String(x);
        cell.dataset.y = String(y);

        if (tile.type === "powerup") {
          const icon = document.createElement("span");
          icon.className = `powerup-marker power-${tile.power}`;
          icon.setAttribute("aria-hidden", "true");
          icon.textContent = tile.power === "carousel" ? "⟳" : "✦";
          cell.append(icon);
          const label = document.createElement("span");
          label.className = "powerup-label";
          label.textContent = POWER_LABELS[tile.power];
          cell.append(label);
        } else if (tile.type === "wall") {
          const mark = document.createElement("span");
          mark.className = "wall-mark";
          mark.setAttribute("aria-hidden", "true");
          cell.append(mark);
        } else if (tile.type === "semiWall") {
          const mark = document.createElement("span");
          mark.className = "semi-wall-mark";
          mark.setAttribute("aria-hidden", "true");
          cell.append(mark);
        } else if (tile.type === "bush") {
          const mark = document.createElement("span");
          mark.className = "bush-mark";
          mark.setAttribute("aria-hidden", "true");
          mark.textContent = "✳";
          cell.append(mark);
        }

        if (x < map.width - 1) {
          addCoverEdge(cell, x, y, "east", coverKeys.has(`${x},${y},east`));
        }
        if (y < map.height - 1) {
          addCoverEdge(cell, x, y, "south", coverKeys.has(`${x},${y},south`));
        }
        fragment.append(cell);
      }
    }

    elements.grid.append(fragment);
    elements.canvasName.textContent = map.name || "Untitled map";
    elements.dimensions.textContent = `${map.width} × ${map.height}`;
    elements.tileCount.textContent = `${map.width * map.height} tiles`;
    elements.mapName.value = map.name;
    elements.width.value = String(map.width);
    elements.height.value = String(map.height);
    elements.coverToggle.setAttribute("aria-pressed", String(coverMode));
    elements.coverToggle.classList.toggle("is-active", coverMode);
    elements.help.textContent = coverMode ? "Click an inner edge to toggle half cover" : "Click or drag to paint tiles";
    renderImagePreviews();
  }

  function renderImagePreviews() {
    renderImagePreview(elements.backgroundPreview, "background", "No background image", "Editor background preview");
    renderImagePreview(elements.thumbnailPreview, "thumbnail", "No map-list image", "Map-list image preview");
    elements.backgroundClearButton.disabled = !map.images.background;
    elements.thumbnailClearButton.disabled = !map.images.thumbnail;
  }

  function imageSource(imageType) {
    const name = map.images[imageType];
    if (!name) return null;
    const preview = imagePreviews[imageType];
    return preview && preview.name === name ? preview.url : `../data/images/${encodeURIComponent(name)}`;
  }

  function renderImagePreview(container, imageType, emptyLabel, altText) {
    container.replaceChildren();
    const source = imageSource(imageType);
    if (!source) {
      const placeholder = document.createElement("span");
      placeholder.textContent = emptyLabel;
      container.append(placeholder);
      return;
    }
    const image = document.createElement("img");
    image.src = source;
    image.alt = altText;
    image.addEventListener("error", () => {
      const missing = document.createElement("span");
      missing.textContent = `Not found in data/images: ${map.images[imageType]}`;
      container.replaceChildren(missing);
    }, { once: true });
    container.append(image);
  }

  function revokeImagePreview(imageType) {
    const preview = imagePreviews[imageType];
    if (preview) URL.revokeObjectURL(preview.url);
    imagePreviews[imageType] = null;
  }

  function tileDescription(tile, x, y) {
    const typeName = tile.type === "semiWall" ? "Semi-wall" : tile.type === "powerup" ? `${POWER_LABELS[tile.power]} power-up pad` : tile.type;
    return `${typeName}, column ${x + 1}, row ${y + 1}`;
  }

  function addCoverEdge(cell, x, y, edge, hasCover) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `cover-edge cover-edge-${edge}${hasCover ? " has-cover" : ""}`;
    button.dataset.x = String(x);
    button.dataset.y = String(y);
    button.dataset.edge = edge;
    button.setAttribute("aria-label", `${hasCover ? "Remove" : "Add"} half cover ${edge === "east" ? "between columns" : "between rows"}, at column ${x + 1}, row ${y + 1}`);
    button.setAttribute("aria-pressed", String(hasCover));
    cell.append(button);
  }

  function paintCell(cell) {
    if (coverMode || !cell) return;
    const x = Number(cell.dataset.x);
    const y = Number(cell.dataset.y);
    const key = `${x},${y}`;
    if (lastPaintedCell === key) return;
    lastPaintedCell = key;
    map.tiles[y][x] = selectedTool === "powerup"
      ? { type: "powerup", power: selectedPower }
      : { type: selectedTool };
    render();
  }

  function toggleCover(button) {
    const x = Number(button.dataset.x);
    const y = Number(button.dataset.y);
    const edge = button.dataset.edge;
    const index = map.covers.findIndex((cover) => cover.x === x && cover.y === y && cover.edge === edge);
    if (index >= 0) {
      map.covers.splice(index, 1);
    } else {
      map.covers.push({ x, y, edge });
    }
    render();
  }

  function setTool(tool) {
    selectedTool = tool;
    document.querySelectorAll(".tile-tool").forEach((button) => {
      const selected = button.dataset.tile === tool;
      button.classList.toggle("is-selected", selected);
      button.setAttribute("aria-checked", String(selected));
    });
    coverMode = false;
    render();
  }

  function resizeMap() {
    const width = Number(elements.width.value);
    const height = Number(elements.height.value);
    if (!Number.isInteger(width) || !Number.isInteger(height) ||
        width < 1 || height < 1 || width > MAX_DIMENSION || height > MAX_DIMENSION) {
      announce(`Map dimensions must be whole numbers from 1 to ${MAX_DIMENSION}.`, true);
      return;
    }
    const tiles = Array.from({ length: height }, (_, y) =>
      Array.from({ length: width }, (_, x) => map.tiles[y]?.[x] || { type: "normal" })
    );
    map.width = width;
    map.height = height;
    map.tiles = tiles;
    map.covers = map.covers.filter((cover) =>
      cover.x >= 0 && cover.y >= 0 &&
      (cover.edge === "east" ? cover.x < width - 1 && cover.y < height : cover.x < width && cover.y < height - 1)
    );
    render();
    announce(`Map resized to ${width} × ${height}.`);
  }

  function exportMap() {
    const json = JSON.stringify(map, null, 2);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const safeName = (map.name || "untitled-map").trim().replace(/[<>:"/\\|?*\x00-\x1f]/g, "-").replace(/\s+/g, "-");
    link.href = url;
    link.download = `${safeName || "untitled-map"}.json`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    announce(`Exported ${link.download}.`);
  }

  function validateImportedMap(data) {
    if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("The JSON must contain a map object.");
    if (!Number.isInteger(data.width) || !Number.isInteger(data.height) ||
        data.width < 1 || data.height < 1 || data.width > MAX_DIMENSION || data.height > MAX_DIMENSION) {
      throw new Error(`Map width and height must be whole numbers from 1 to ${MAX_DIMENSION}.`);
    }
    if (!Array.isArray(data.tiles) || data.tiles.length !== data.height ||
        data.tiles.some((row) => !Array.isArray(row) || row.length !== data.width)) {
      throw new Error("The tiles array must match the map width and height.");
    }

    const tiles = data.tiles.map((row) => row.map((tile) => {
      if (!tile || !TILE_TYPES.has(tile.type)) throw new Error("The map contains an unsupported tile type.");
      if (tile.type === "powerup") {
        if (!POWER_TYPES.has(tile.power)) throw new Error("The map contains an unsupported power-up type.");
        return { type: "powerup", power: tile.power };
      }
      return { type: tile.type };
    }));

    if (!Array.isArray(data.covers)) throw new Error("The covers value must be an array.");
    const covers = [];
    const seen = new Set();
    for (const cover of data.covers) {
      if (!cover || !Number.isInteger(cover.x) || !Number.isInteger(cover.y) ||
          !["east", "south"].includes(cover.edge) ||
          (cover.edge === "east" && (cover.x < 0 || cover.x >= data.width - 1 || cover.y < 0 || cover.y >= data.height)) ||
          (cover.edge === "south" && (cover.x < 0 || cover.x >= data.width || cover.y < 0 || cover.y >= data.height - 1))) {
        throw new Error("The map contains an invalid cover edge.");
      }
      const key = `${cover.x},${cover.y},${cover.edge}`;
      if (!seen.has(key)) {
        covers.push({ x: cover.x, y: cover.y, edge: cover.edge });
        seen.add(key);
      }
    }

    const imageData = data.images === undefined ? {} : data.images;
    if (!imageData || typeof imageData !== "object" || Array.isArray(imageData)) {
      throw new Error("The images value must be an object.");
    }

    return {
      formatVersion: 1,
      name: typeof data.name === "string" ? data.name.slice(0, 80) : "Imported map",
      width: data.width,
      height: data.height,
      tiles,
      covers,
      images: {
        background: validateImageName(imageData.background, "background"),
        thumbnail: validateImageName(imageData.thumbnail, "map-list")
      }
    };
  }

  function validateImageName(value, label) {
    if (value === undefined || value === null) return null;
    if (typeof value !== "string" || value.length === 0 || value.length > 255 ||
        value === "." || value === ".." || /[<>:"/\\|?*\x00-\x1f]/.test(value) ||
        !/\.(?:png|jpe?g|webp|gif)$/i.test(value)) {
      throw new Error(`The ${label} image must be a PNG, JPG, WebP, or GIF filename, not a path.`);
    }
    return value;
  }

  function validateImageFile(file) {
    if (!IMAGE_TYPES.has(file.type)) {
      throw new Error("Choose a PNG, JPG, WebP, or GIF image.");
    }
    if (file.size > MAX_IMAGE_BYTES) {
      throw new Error("Images must be 5 MB or smaller.");
    }
  }

  function importImage(input, imageType) {
    const file = input.files[0];
    if (!file) return;
    const label = imageType === "background" ? "Background" : "Map-list";
    try {
      validateImageFile(file);
      revokeImagePreview(imageType);
      map.images[imageType] = file.name;
      imagePreviews[imageType] = { name: file.name, url: URL.createObjectURL(file) };
      render();
      announce(`${label} image selected: ${file.name}. Keep it in data/images/ to load it again later.`);
    } catch (error) {
      announce(`${label} image import failed: ${error.message}`, true);
    } finally {
      input.value = "";
    }
  }

  async function importMap(file) {
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      const importedMap = validateImportedMap(data);
      revokeImagePreview("background");
      revokeImagePreview("thumbnail");
      map = importedMap;
      elements.mapName.value = map.name;
      render();
      announce(`Imported ${map.name || "map"}.`);
    } catch (error) {
      announce(`Import failed: ${error.message}`, true);
    } finally {
      elements.importFile.value = "";
    }
  }

  document.querySelectorAll(".tile-tool").forEach((button) => {
    button.addEventListener("click", () => setTool(button.dataset.tile));
  });

  elements.grid.addEventListener("click", (event) => {
    const edge = event.target.closest(".cover-edge");
    if (edge) {
      toggleCover(edge);
    } else if (coverMode) {
      announce("Click an edge between tiles to place or remove cover.");
    } else {
      paintCell(event.target.closest(".map-cell"));
    }
  });

  elements.grid.addEventListener("pointerover", (event) => {
    if (isPainting && event.buttons === 1) paintCell(event.target.closest(".map-cell"));
  });
  document.addEventListener("pointerdown", (event) => {
    if (event.target.closest(".map-cell") && !event.target.closest(".cover-edge") && !coverMode) {
      isPainting = true;
      lastPaintedCell = "";
      paintCell(event.target.closest(".map-cell"));
    }
  });
  document.addEventListener("pointerup", () => {
    isPainting = false;
    lastPaintedCell = "";
  });
  elements.grid.addEventListener("contextmenu", (event) => event.preventDefault());

  elements.resize.addEventListener("click", resizeMap);
  elements.mapName.addEventListener("input", () => {
    map.name = elements.mapName.value.slice(0, 80);
    elements.canvasName.textContent = map.name || "Untitled map";
  });
  elements.powerType.addEventListener("change", () => {
    selectedPower = elements.powerType.value;
    if (selectedTool === "powerup") announce(`${POWER_LABELS[selectedPower]} pad selected.`);
  });
  elements.coverToggle.addEventListener("click", () => {
    coverMode = !coverMode;
    if (coverMode) {
      selectedTool = "";
      document.querySelectorAll(".tile-tool").forEach((button) => {
        button.classList.remove("is-selected");
        button.setAttribute("aria-checked", "false");
      });
    } else {
      setTool("normal");
    }
    render();
  });
  elements.exportButton.addEventListener("click", exportMap);
  elements.importButton.addEventListener("click", () => elements.importFile.click());
  elements.importFile.addEventListener("change", () => importMap(elements.importFile.files[0]));
  elements.backgroundUploadButton.addEventListener("click", () => elements.backgroundImageFile.click());
  elements.backgroundImageFile.addEventListener("change", () => importImage(elements.backgroundImageFile, "background"));
  elements.backgroundClearButton.addEventListener("click", () => {
    revokeImagePreview("background");
    map.images.background = null;
    render();
    announce("Background image removed.");
  });
  elements.backgroundOpacity.addEventListener("input", () => {
    const opacity = Number(elements.backgroundOpacity.value);
    elements.backgroundOpacityValue.value = `${opacity}%`;
    elements.grid.style.setProperty("--background-opacity", String(opacity / 100));
  });
  elements.thumbnailUploadButton.addEventListener("click", () => elements.thumbnailImageFile.click());
  elements.thumbnailImageFile.addEventListener("change", () => importImage(elements.thumbnailImageFile, "thumbnail"));
  elements.thumbnailClearButton.addEventListener("click", () => {
    revokeImagePreview("thumbnail");
    map.images.thumbnail = null;
    render();
    announce("Map-list image removed.");
  });

  document.addEventListener("keydown", (event) => {
    if (elements.mapView.hidden || event.altKey || event.ctrlKey || event.metaKey ||
        ["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement.tagName)) return;
    const tools = { "1": "normal", "2": "wall", "3": "semiWall", "4": "bush", "5": "powerup" };
    if (tools[event.key]) setTool(tools[event.key]);
    if (event.key.toLowerCase() === "c") {
      elements.coverToggle.click();
    }
  });

  render();
})();
