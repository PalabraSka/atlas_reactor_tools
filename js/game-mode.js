"use strict";

(() => {
  const STORAGE_KEY = "atlas-reactor-game-mode";
  const MODES = ["Normal", "4L"];
  const buttons = [...document.querySelectorAll("[data-game-mode]")];
  let selectedMode = localStorage.getItem(STORAGE_KEY);
  if (!MODES.includes(selectedMode)) selectedMode = "Normal";

  function updateButtons() {
    buttons.forEach((button) => {
      const selected = button.dataset.gameMode === selectedMode;
      button.setAttribute("aria-pressed", String(selected));
      button.classList.toggle("is-selected", selected);
    });
  }

  buttons.forEach((button) => {
    button.addEventListener("click", () => {
      const nextMode = button.dataset.gameMode;
      if (!MODES.includes(nextMode) || nextMode === selectedMode) return;
      selectedMode = nextMode;
      localStorage.setItem(STORAGE_KEY, selectedMode);
      updateButtons();
      document.dispatchEvent(new CustomEvent("atlas:game-mode-change", {
        detail: { mode: selectedMode }
      }));
    });
  });

  window.atlasGameMode = Object.freeze({
    current: () => selectedMode,
    label: (mode = selectedMode) => mode === "4L" ? "4 Lancers" : "Normal"
  });

  updateButtons();
})();
