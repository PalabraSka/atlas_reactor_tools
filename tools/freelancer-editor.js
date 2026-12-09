"use strict";

(() => {
  const HINTS = ["health", "damage", "survival", "difficulty"];
  const ROLES = ["Firepower", "Frontline", "Support"];
  const elements = {
    tabs: document.querySelector(".editor-tabs"),
    mapTab: document.querySelector("#map-editor-tab"),
    freelancerTab: document.querySelector("#freelancer-editor-tab"),
    mapView: document.querySelector("#map-editor-view"),
    freelancerView: document.querySelector("#freelancer-editor-view"),
    context: document.querySelector("#editor-context"),
    importButton: document.querySelector("#freelancer-import-button"),
    importFile: document.querySelector("#freelancer-import-file"),
    exportButton: document.querySelector("#freelancer-export-button"),
    search: document.querySelector("#freelancer-editor-search"),
    count: document.querySelector("#freelancer-record-count"),
    results: document.querySelector("#freelancer-editor-results"),
    empty: document.querySelector("#freelancer-editor-empty"),
    list: document.querySelector("#freelancer-editor-list"),
    status: document.querySelector("#freelancer-editor-status")
  };

  let freelancers = [];
  let trusts = [];

  function announce(message, isError) {
    elements.status.textContent = message;
    elements.status.classList.toggle("is-error", Boolean(isError));
  }

  function activateTab(tab, moveFocus) {
    const showMap = tab === elements.mapTab;
    elements.mapTab.setAttribute("aria-selected", String(showMap));
    elements.mapTab.tabIndex = showMap ? 0 : -1;
    elements.mapTab.classList.toggle("is-active", showMap);
    elements.freelancerTab.setAttribute("aria-selected", String(!showMap));
    elements.freelancerTab.tabIndex = showMap ? -1 : 0;
    elements.freelancerTab.classList.toggle("is-active", !showMap);
    elements.mapView.hidden = !showMap;
    elements.freelancerView.hidden = showMap;
    elements.context.firstChild.textContent = showMap ? "MAP EDITOR " : "FREELANCER EDITOR ";
    if (moveFocus) tab.focus();
  }

  function nullableString(value, label) {
    if (value === null || value === "") return null;
    if (typeof value !== "string") throw new Error(`${label} must be text or null.`);
    return value;
  }

  function nullableNumber(value, label) {
    if (value === null || value === "") return null;
    if (typeof value !== "number" || !Number.isFinite(value)) {
      throw new Error(`${label} must be a number or null.`);
    }
    return value;
  }

  function nullableHint(value, label) {
    if (value === null || value === "") return null;
    if (!Number.isInteger(value) || value < 1 || value > 10) {
      throw new Error(`${label} must be a whole number from 1 to 10 or null.`);
    }
    return value;
  }

  function validateTrustData(data) {
    if (!data || typeof data !== "object" || Array.isArray(data) || data.schemaVersion !== 1) {
      throw new Error("The file must be a trust JSON file with schemaVersion 1.");
    }
    if (!Array.isArray(data.trusts) || data.trusts.length === 0) {
      throw new Error("The trust list must contain at least one entry.");
    }

    const ids = new Set();
    return data.trusts.map((trust, index) => {
      const label = `Trust ${index + 1}`;
      if (!trust || typeof trust !== "object" || Array.isArray(trust) ||
          typeof trust.id !== "string" || !trust.id.trim() ||
          typeof trust.name !== "string" || !trust.name.trim() ||
          typeof trust.image !== "string" || !trust.image.trim()) {
        throw new Error(`${label} needs an ID, name, and image path.`);
      }
      const id = trust.id.trim();
      const normalizedId = id.toLocaleLowerCase();
      if (ids.has(normalizedId)) throw new Error(`Duplicate trust ID: ${id}.`);
      ids.add(normalizedId);
      return { id, name: trust.name.trim(), image: trust.image.trim() };
    });
  }

  function normalizeAffiliation(value, label) {
    if (value === null || value === "") return null;
    if (typeof value !== "string") throw new Error(`${label} must be an affiliation ID or null.`);
    const trust = trusts.find((entry) =>
      entry.id.toLocaleLowerCase() === value.trim().toLocaleLowerCase() ||
      entry.name.toLocaleLowerCase() === value.trim().toLocaleLowerCase()
    );
    if (!trust) throw new Error(`${label} must match an entry in data/trusts.json.`);
    return trust.id;
  }

  function validateFreelancerData(data) {
    if (!data || typeof data !== "object" || Array.isArray(data) || data.schemaVersion !== 1) {
      throw new Error("The file must be a freelancer JSON file with schemaVersion 1.");
    }
    if (!Array.isArray(data.freelancers) || data.freelancers.length === 0) {
      throw new Error("The freelancer list must contain at least one record.");
    }

    const ids = new Set();
    return data.freelancers.map((record, index) => {
      const label = `Freelancer ${index + 1}`;
      if (!record || typeof record !== "object" || Array.isArray(record)) {
        throw new Error(`${label} must be an object.`);
      }
      if (typeof record.id !== "string" || !record.id.trim()) {
        throw new Error(`${label} needs a non-empty ID.`);
      }
      const id = record.id.trim();
      const normalizedId = id.toLocaleLowerCase();
      if (ids.has(normalizedId)) throw new Error(`Duplicate freelancer ID: ${id}.`);
      ids.add(normalizedId);
      if (typeof record.name !== "string" || !record.name.trim()) {
        throw new Error(`${label} needs a non-empty name.`);
      }
      if (typeof record.image !== "string" || !record.image.trim()) {
        throw new Error(`${label} needs an image path.`);
      }
      if (!record.hints || typeof record.hints !== "object" || Array.isArray(record.hints)) {
        throw new Error(`${label} needs a hints object.`);
      }
      HINTS.forEach((hint) => {
        if (!Object.prototype.hasOwnProperty.call(record.hints, hint)) {
          throw new Error(`${label} is missing the "${hint}" hint.`);
        }
      });

      return {
        id,
        name: record.name.trim(),
        image: record.image.trim(),
        role: normalizeRole(nullableString(record.role, `${label} role`), label),
        affiliation: normalizeAffiliation(record.affiliation, `${label} affiliation`),
        hitPoints: nullableNumber(record.hitPoints, `${label} hit points`),
        hints: Object.fromEntries(HINTS.map((hint) => [
          hint,
          nullableHint(record.hints[hint], `${label} ${hint} hint`)
        ]))
      };
    });
  }

  function normalizeRole(value, label) {
    if (value === null) return null;
    const role = ROLES.find((option) => option.toLocaleLowerCase() === value.trim().toLocaleLowerCase());
    if (!role) throw new Error(`${label} role must be Firepower, Frontline, Support, or null.`);
    return role;
  }

  function createTextField(record, property, labelText, onChange) {
    const label = document.createElement("label");
    label.className = "field";
    const caption = document.createElement("span");
    caption.className = "field-label";
    caption.textContent = labelText;
    const input = document.createElement("input");
    input.type = "text";
    input.autocomplete = "off";
    input.value = record[property] || "";
    if (property === "name") input.required = true;
    input.addEventListener("input", () => {
      record[property] = property === "name" ? input.value : input.value.trim() || null;
      onChange();
    });
    label.append(caption, input);
    return label;
  }

  function createChoiceField(record, property, labelText, choices, onChange) {
    const label = document.createElement("label");
    label.className = "field";
    const caption = document.createElement("span");
    caption.className = "field-label";
    caption.textContent = labelText;
    const select = document.createElement("select");
    const emptyOption = document.createElement("option");
    emptyOption.value = "";
    emptyOption.textContent = `Select ${labelText.toLocaleLowerCase()}`;
    select.append(emptyOption);
    choices.forEach((choice) => {
      const option = document.createElement("option");
      option.value = choice.value;
      option.textContent = choice.label;
      select.append(option);
    });
    select.value = record[property] || "";
    select.addEventListener("change", () => {
      record[property] = select.value || null;
      onChange();
    });
    label.append(caption, select);
    return label;
  }

  function createNumberField(record, property, labelText) {
    const label = document.createElement("label");
    label.className = "field";
    const caption = document.createElement("span");
    caption.className = "field-label";
    caption.textContent = labelText;
    const input = document.createElement("input");
    input.type = "number";
    input.step = "any";
    const currentValue = record[property];
    input.value = currentValue === null ? "" : String(currentValue);
    input.addEventListener("input", () => {
      if (input.value === "") return;
      const value = input.valueAsNumber;
      if (!Number.isFinite(value)) return;
      record[property] = value;
    });
    label.append(caption, input);
    return label;
  }

  function createHintSlider(record, hint) {
    const field = document.createElement("div");
    field.className = "field hint-slider-field";
    const header = document.createElement("div");
    header.className = "hint-slider-header";
    const caption = document.createElement("label");
    caption.className = "field-label";
    const slider = document.createElement("input");
    const sliderId = `hint-${record.id}-${hint}`;
    caption.htmlFor = sliderId;
    caption.textContent = hint.toUpperCase();
    slider.id = sliderId;
    slider.type = "range";
    slider.min = "1";
    slider.max = "10";
    slider.step = "1";
    slider.value = String(record.hints[hint] === null ? 1 : record.hints[hint]);
    slider.disabled = record.hints[hint] === null;
    slider.setAttribute("aria-label", `${record.name} ${hint} hint`);

    const controls = document.createElement("span");
    controls.className = "hint-slider-controls";
    const value = document.createElement("output");
    value.htmlFor = sliderId;
    value.textContent = record.hints[hint] === null ? "Not set" : String(record.hints[hint]);
    const toggle = document.createElement("button");
    toggle.className = "hint-toggle-button";
    toggle.type = "button";
    controls.append(value, toggle);

    function updateToggle() {
      const isSet = record.hints[hint] !== null;
      toggle.textContent = isSet ? "Clear" : "Set";
      toggle.setAttribute("aria-label", `${isSet ? "Clear" : "Set"} ${hint} hint for ${record.name}`);
    }

    slider.addEventListener("input", () => {
      const rating = Number(slider.value);
      record.hints[hint] = rating;
      value.textContent = String(rating);
      updateToggle();
    });
    toggle.addEventListener("click", () => {
      if (record.hints[hint] === null) {
        record.hints[hint] = Number(slider.value);
        slider.disabled = false;
        value.textContent = String(record.hints[hint]);
      } else {
        record.hints[hint] = null;
        slider.disabled = true;
        value.textContent = "Not set";
      }
      updateToggle();
    });
    updateToggle();

    header.append(caption, controls);
    field.append(header, slider);
    return field;
  }

  function updateSummary(summaryName, summaryMeta, affiliationIcon, record) {
    summaryName.textContent = record.name.trim() || "Unnamed freelancer";
    const trust = trusts.find((entry) => entry.id === record.affiliation);
    const details = [record.role, trust && trust.name].filter(Boolean);
    summaryMeta.textContent = details.length ? details.join(" / ") : "No role or affiliation set";
    affiliationIcon.hidden = !trust;
    if (trust) {
      affiliationIcon.src = `../${trust.image}`;
      affiliationIcon.alt = "";
      affiliationIcon.title = trust.name;
    }
  }

  function createFreelancerCard(record) {
    const card = document.createElement("details");
    card.className = "freelancer-edit-card";
    card.name = "freelancer-record";

    const summary = document.createElement("summary");
    const portrait = document.createElement("img");
    portrait.className = "freelancer-edit-portrait";
    portrait.src = `../${record.image}`;
    portrait.alt = "";
    portrait.loading = "lazy";
    const affiliationIcon = document.createElement("img");
    affiliationIcon.className = "freelancer-affiliation-icon";
    affiliationIcon.hidden = true;
    const summaryInfo = document.createElement("span");
    summaryInfo.className = "freelancer-summary-info";
    const summaryName = document.createElement("strong");
    const summaryMeta = document.createElement("small");
    summaryInfo.append(summaryName, summaryMeta);
    updateSummary(summaryName, summaryMeta, affiliationIcon, record);
    summary.append(portrait, summaryInfo, affiliationIcon);

    const editor = document.createElement("div");
    editor.className = "freelancer-edit-fields";
    const mainFields = document.createElement("div");
    mainFields.className = "freelancer-main-fields";
    mainFields.append(
      createTextField(record, "name", "NAME",
        () => updateSummary(summaryName, summaryMeta, affiliationIcon, record)),
      createChoiceField(record, "role", "ROLE", ROLES.map((role) => ({ value: role, label: role })),
        () => updateSummary(summaryName, summaryMeta, affiliationIcon, record)),
      createChoiceField(record, "affiliation", "AFFILIATION", trusts.map((trust) => ({
        value: trust.id,
        label: trust.name
      })), () => updateSummary(summaryName, summaryMeta, affiliationIcon, record)),
      createNumberField(record, "hitPoints", "HIT POINTS")
    );

    const hintsHeading = document.createElement("h3");
    hintsHeading.className = "freelancer-hints-heading";
    hintsHeading.textContent = "Hints";
    const hintFields = document.createElement("div");
    hintFields.className = "freelancer-hint-fields";
    HINTS.forEach((hint) => hintFields.append(createHintSlider(record, hint)));

    editor.append(mainFields, hintsHeading, hintFields);
    card.append(summary, editor);
    return card;
  }

  function renderFreelancers() {
    const query = elements.search.value.trim().toLocaleLowerCase();
    const visibleFreelancers = freelancers.filter((freelancer) =>
      freelancer.name.toLocaleLowerCase().includes(query)
    );
    const fragment = document.createDocumentFragment();
    visibleFreelancers.forEach((freelancer) => fragment.append(createFreelancerCard(freelancer)));
    if (visibleFreelancers.length === 0) {
      const noResults = document.createElement("p");
      noResults.className = "freelancer-editor-empty";
      noResults.textContent = "No freelancers match that search.";
      fragment.append(noResults);
    }
    elements.list.replaceChildren(fragment);
    elements.count.textContent = String(freelancers.length);
    elements.results.textContent = `Showing ${visibleFreelancers.length} of ${freelancers.length} freelancers`;
  }

  function installFreelancers(data) {
    freelancers = validateFreelancerData(data);
    elements.search.disabled = false;
    elements.exportButton.disabled = false;
    elements.empty.hidden = true;
    renderFreelancers();
    return freelancers.length;
  }

  async function importFreelancers(files) {
    if (!files || files.length === 0) return;
    try {
      const documents = await Promise.all(Array.from(files, async (file) => ({
        data: JSON.parse(await file.text())
      })));
      const freelancerDocument = documents.find(({ data }) => Array.isArray(data.freelancers));
      const trustDocument = documents.find(({ data }) => Array.isArray(data.trusts));
      if (!freelancerDocument || !trustDocument) {
        throw new Error("Select both freelancers.json and trusts.json.");
      }
      trusts = validateTrustData(trustDocument.data);
      const count = installFreelancers(freelancerDocument.data);
      announce(`Loaded ${count} freelancer records. Export when your edits are ready.`);
    } catch (error) {
      announce(`Import failed: ${error.message}`, true);
    } finally {
      elements.importFile.value = "";
    }
  }

  async function loadDefaultFreelancers() {
    if (location.protocol === "file:") {
      elements.results.textContent = "Open through a local server or load the JSON file manually.";
      announce("Automatic loading is blocked for local files by the browser. Use Load JSON to select both data JSON files.", false);
      return;
    }

    try {
      const [freelancerResponse, trustResponse] = await Promise.all([
        fetch("../data/freelancers.json", { cache: "no-store" }),
        fetch("../data/trusts.json", { cache: "no-store" })
      ]);
      if (!freelancerResponse.ok) throw new Error(`Freelancer data request failed (HTTP ${freelancerResponse.status})`);
      if (!trustResponse.ok) throw new Error(`Trust data request failed (HTTP ${trustResponse.status})`);
      const [freelancerData, trustData] = await Promise.all([
        freelancerResponse.json(),
        trustResponse.json()
      ]);
      trusts = validateTrustData(trustData);
      const count = installFreelancers(freelancerData);
      announce(`Loaded ${count} freelancer records and ${trusts.length} trusts.`);
    } catch (error) {
      elements.results.textContent = "Default data unavailable; load both JSON files manually.";
      announce(`Could not load the default freelancer data: ${error.message}. Use Load JSON to select both files manually.`, true);
    }
  }

  function exportFreelancers() {
    try {
      const data = {
        schemaVersion: 1,
        freelancers: validateFreelancerData({ schemaVersion: 1, freelancers })
      };
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "freelancers.json";
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      announce(`Exported ${data.freelancers.length} freelancer records to freelancers.json.`);
    } catch (error) {
      announce(`Export failed: ${error.message}`, true);
    }
  }

  elements.tabs.addEventListener("click", (event) => {
    const tab = event.target.closest('[role="tab"]');
    if (tab) activateTab(tab, false);
  });
  elements.tabs.addEventListener("keydown", (event) => {
    const tabs = [elements.mapTab, elements.freelancerTab];
    const currentIndex = tabs.indexOf(document.activeElement);
    if (currentIndex < 0) return;
    let nextIndex = currentIndex;
    if (event.key === "ArrowRight") nextIndex = (currentIndex + 1) % tabs.length;
    else if (event.key === "ArrowLeft") nextIndex = (currentIndex - 1 + tabs.length) % tabs.length;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = tabs.length - 1;
    else return;
    event.preventDefault();
    activateTab(tabs[nextIndex], true);
  });
  elements.importButton.addEventListener("click", () => elements.importFile.click());
  elements.importFile.addEventListener("change", () => importFreelancers(elements.importFile.files));
  elements.exportButton.addEventListener("click", exportFreelancers);
  elements.search.addEventListener("input", renderFreelancers);
  loadDefaultFreelancers();
})();
