// js/main.js
import { initDatabase } from "./services/database.js";
import * as homeTab from "./tabs/home.js";
import * as freelancersTab from "./tabs/freelancers.js";
import * as mapsTab from "./tabs/maps.js";
import * as playersTab from "./tabs/players.js";
import * as historyTab from "./tabs/games-history.js";
import { initDropdown } from "./ui/dropdown.js";

const MODE_LABELS = {
  PvP: "Normal",
  FourLancer: "4 Lancers",
};

const TAB_CONFIG = {
  home: {
    module: homeTab,
    panelId: "panel-home",
    title: "Overview",
    subtitle: (mode) => `General snapshot and highlights across ${MODE_LABELS[mode]} matches.`,
    totalLabel: "MATCHES",
  },
  freelancers: {
    module: freelancersTab,
    panelId: "panel-freelancers",
    title: "Freelancers",
    subtitle: (mode) => `Performance in ${MODE_LABELS[mode]} games across the freelancer roster.`,
    totalLabel: "FREELANCERS",
  },
  maps: {
    module: mapsTab,
    panelId: "panel-maps",
    title: "Maps & Tactics",
    subtitle: (mode) => `Arena layouts, positioning, and top compositions in ${MODE_LABELS[mode]} games.`,
    totalLabel: "ARENAS",
  },
  players: {
    module: playersTab,
    panelId: "panel-players",
    title: "Players",
    subtitle: (mode) => `Player rankings and win rates across ${MODE_LABELS[mode]} matches.`,
    totalLabel: "PLAYERS",
  },
  history: {
    module: historyTab,
    panelId: "panel-history",
    title: "Game History",
    subtitle: (mode) => `Recent ${MODE_LABELS[mode]} match logs, scores, and player breakdowns.`,
    totalLabel: "MATCHES",
  },
};

const state = {
  db: null,
  mode: "PvP",
  activeTab: "home",
  initializedTabs: new Set(),
};

const navButtons = [...document.querySelectorAll(".nav-item[data-tab]")];
const tabPanels = [...document.querySelectorAll("[data-tab-panel]")];
const modeButtons = [...document.querySelectorAll(".game-mode-button[data-mode]")];
const timeRangeSelect = document.querySelector("#time-range-select");

const modeEyebrow = document.querySelector("#mode-eyebrow");
const heroTitle = document.querySelector("#hero-title");
const modeSubtitle = document.querySelector("#mode-subtitle");
const rosterTotal = document.querySelector("#roster-total");
const heroTotalLabel = document.querySelector("#hero-total-label");
const footerModeLabel = document.querySelector("#footer-mode-label");
const loadStatus = document.querySelector("#load-status");

function updateHeroAndChrome() {
  const modeLabel = MODE_LABELS[state.mode] || state.mode;
  const tabMeta = TAB_CONFIG[state.activeTab];

  modeEyebrow.innerHTML = `<span class="eyebrow-line" aria-hidden="true"></span> ATLAS REACTOR / ${modeLabel.toUpperCase()} MATCH STATS`;
  heroTitle.textContent = tabMeta.title;
  modeSubtitle.textContent = tabMeta.subtitle(state.mode);
  heroTotalLabel.textContent = tabMeta.totalLabel;
  footerModeLabel.innerHTML = `${modeLabel.toUpperCase()} GAME STATS <span class="footer-divider">/</span> V1`;

  modeButtons.forEach((btn) => {
    const selected = btn.dataset.mode === state.mode;
    btn.classList.toggle("is-selected", selected);
    btn.setAttribute("aria-pressed", String(selected));
  });
}

function renderActiveTab() {
  if (!state.db) return;

  const tabMeta = TAB_CONFIG[state.activeTab];
  const panel = document.getElementById(tabMeta.panelId);
  if (!panel) return;

  if (!state.initializedTabs.has(state.activeTab)) {
    tabMeta.module.init?.(panel, state);
    state.initializedTabs.add(state.activeTab);
  }

  const count = tabMeta.module.render?.(panel, state.db, state.mode);
  rosterTotal.textContent = count != null ? String(count) : "—";
}

function setActiveTab(tabKey, { updateHash = true } = {}) {
  if (!TAB_CONFIG[tabKey]) tabKey = "home";
  state.activeTab = tabKey;

  navButtons.forEach((btn) => {
    const active = btn.dataset.tab === tabKey;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-selected", String(active));
  });

  tabPanels.forEach((panel) => {
    panel.hidden = panel.dataset.tabPanel !== tabKey;
  });

  if (updateHash) {
    history.replaceState(null, "", `#${tabKey}`);
  }

  updateHeroAndChrome();
  renderActiveTab();
}

function setGameMode(newMode) {
  if (!MODE_LABELS[newMode] || newMode === state.mode) return;
  state.mode = newMode;
  updateHeroAndChrome();
  renderActiveTab();
}

navButtons.forEach((btn) => {
  btn.addEventListener("click", () => setActiveTab(btn.dataset.tab));
});

modeButtons.forEach((btn) => {
  btn.addEventListener("click", () => setGameMode(btn.dataset.mode));
});

timeRangeSelect.addEventListener("change", () => {
  state.range = timeRangeSelect.value;
  updateHeroAndChrome();
  renderActiveTab();
});

window.addEventListener("hashchange", () => {
  const hashTab = location.hash.replace("#", "");
  if (TAB_CONFIG[hashTab] && hashTab !== state.activeTab) {
    setActiveTab(hashTab, { updateHash: false });
  }
});

async function boot() {
  const initialHash = location.hash.replace("#", "");
  if (TAB_CONFIG[initialHash]) {
    state.activeTab = initialHash;
  }

  setActiveTab(state.activeTab, { updateHash: false });

  try {
    state.db = await initDatabase({
      onProgress: (loaded, total) => {
        loadStatus.textContent = `Loading match data: page ${loaded} of ${total}`;
      },
  });
    loadStatus.hidden = true;
    renderActiveTab();
  } catch (error) {
    console.error("Failed to initialize database:", error);
    loadStatus.classList.add("is-error");
    loadStatus.textContent = `Unable to load match data: ${error.message}`;
  }

  initDropdown("time-range-dropdown", (selectedRange) => {
    console.log("New time range selected:", selectedRange);
    // Call your data refresh / filter function here, e.g.:
    // state.timeRange = selectedRange;
    // render();
  });
}

boot();
