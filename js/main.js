// js/main.js
import { initDatabase } from "./services/database.js";
import * as homeTab from "./tabs/home.js";
import * as freelancersTab from "./tabs/freelancers.js";
import * as tacticalToolTab from "./tabs/tactical-tool.js";
import * as playersTab from "./tabs/players.js";
import * as historyTab from "./tabs/games-history.js";
import { initDropdown } from "./ui/dropdown.js";
import { renderFreelancerDetail } from "./views/freelancer-detail.js";
import { renderGameDetail } from "./views/game-detail.js";

const mainWorkspace = document.querySelector("#main-workspace");
const detailView = document.querySelector("#detail-view");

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
    module: tacticalToolTab,
    panelId: "panel-maps",
    title: "Tactical Tool",
    subtitle: () => "Inspect arena layouts and plan positioning tile by tile.",
    totalLabel: "MAPS",
    showTotal: false,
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
  range: "all",
  activeTab: "home",
  detailRoute: null, // e.g. { type: "freelancer", id: "asana" }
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
  rosterTotal.parentElement.hidden = tabMeta.showTotal === false;
  footerModeLabel.innerHTML = `${modeLabel.toUpperCase()} GAME STATS <span class="footer-divider">/</span> V1`;

  modeButtons.forEach((btn) => {
    const selected = btn.dataset.mode === state.mode;
    btn.classList.toggle("is-selected", selected);
    btn.setAttribute("aria-pressed", String(selected));
  });
}

function renderCurrentView() {
  if (!state.db) return;

  if (state.detailRoute?.type === "freelancer") {
    mainWorkspace.hidden = true;
    detailView.hidden = false;
    renderFreelancerDetail(detailView, state.db, state.detailRoute.id, state.mode, state.range);
    return;
  }
  if (state.detailRoute?.type === "match") {
    mainWorkspace.hidden = true;
    detailView.hidden = false;
    renderGameDetail(detailView, state.db, state.detailRoute.id);
    return;
  }

  detailView.hidden = true;
  mainWorkspace.hidden = false;
  renderActiveTab();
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

  const count = tabMeta.module.render?.(panel, state.db, state.mode, state.range);
  if (tabMeta.showTotal !== false) {
    rosterTotal.textContent = count != null ? String(count) : "—";
  }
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
  renderCurrentView();
}

navButtons.forEach((btn) => {
  btn.addEventListener("click", () => setActiveTab(btn.dataset.tab));
});

modeButtons.forEach((btn) => {
  btn.addEventListener("click", () => setGameMode(btn.dataset.mode));
});

window.addEventListener("hashchange", () => {
  const hashTab = location.hash.replace("#", "");
  if (TAB_CONFIG[hashTab] && hashTab !== state.activeTab) {
    setActiveTab(hashTab, { updateHash: false });
  }
});

initDropdown("time-range-dropdown", (selectedRange) => {
  console.log("New time range selected:", selectedRange);
  state.range = selectedRange;
  updateHeroAndChrome();
  renderCurrentView();
});

async function boot() {
  const initialHash = location.hash.replace(/^#/, "");

  // Highlight the background tab (defaulting to "freelancers" if landing directly on a freelancer profile)
  const bgTab = initialHash.startsWith("freelancer/")
    ? "freelancers"
    : TAB_CONFIG[initialHash]
      ? initialHash
      : "home";

  setActiveTab(bgTab, { updateHash: false });

  // Restore detailRoute if the URL hash is a detail route
  if (initialHash.startsWith("freelancer/")) {
    const id = decodeURIComponent(initialHash.slice("freelancer/".length));
    state.detailRoute = { type: "freelancer", id };
  }
  if (initialHash.startsWith("match/")) {
    const id = decodeURIComponent(initialHash.slice("match/".length));
    state.detailRoute = { type: "match", id };
  }

  try {
    state.db = await initDatabase({
      onProgress: (loaded, total) => {
        loadStatus.textContent = `Loading match data: page ${loaded} of ${total}`;
      },
    });
    loadStatus.hidden = true;
    renderCurrentView();
  } catch (error) {
    console.error("Failed to initialize database:", error);
    loadStatus.classList.add("is-error");
    loadStatus.textContent = `Unable to load match data: ${error.message}`;
  }
}


function handleHashChange() {
  const hash = location.hash.replace(/^#/, "");

  if (hash.startsWith("freelancer/")) {
    const id = decodeURIComponent(hash.slice("freelancer/".length));
    state.detailRoute = { type: "freelancer", id };
    window.scrollTo({ top: 0 });
    renderCurrentView();
    return;
  }
  if (hash.startsWith("match/")) {
    const id = decodeURIComponent(hash.slice("match/".length));
    state.detailRoute = { type: "match", id };
    window.scrollTo({ top: 0 });
    renderCurrentView();
    return;
  }

  state.detailRoute = null;
  const tabKey = TAB_CONFIG[hash] ? hash : state.activeTab;
  setActiveTab(tabKey, { updateHash: false });
  renderCurrentView();
}

window.addEventListener("hashchange", handleHashChange);

boot();
