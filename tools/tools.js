"use strict";

(() => {
  const tabs = Array.from(document.querySelectorAll(".editor-tab"));
  const views = Array.from(document.querySelectorAll(".editor-view"));
  const contextLabel = document.querySelector("#editor-context");
  const contextTitles = {
    "map-editor-view": 'MAP EDITOR <span class="version">V1</span>',
    "freelancer-editor-view": 'FREELANCER EDITOR <span class="version">V1</span>',
    "ingest-editor-view": 'MATCH INGESTION <span class="version">V1</span>'
  };

  if (tabs.length === 0 || views.length === 0) return;

  function activateTab(tab, moveFocus = false) {
    const targetId = tab.getAttribute("aria-controls");
    if (!views.some((view) => view.id === targetId)) return;

    tabs.forEach((candidate) => {
      const selected = candidate === tab;
      candidate.classList.toggle("is-active", selected);
      candidate.setAttribute("aria-selected", String(selected));
      candidate.tabIndex = selected ? 0 : -1;
    });
    views.forEach((view) => {
      view.hidden = view.id !== targetId;
    });

    if (contextLabel && contextTitles[targetId]) {
      contextLabel.innerHTML = contextTitles[targetId];
    }
    if (moveFocus) tab.focus();
  }

  tabs.forEach((tab) => {
    tab.addEventListener("click", () => activateTab(tab));
  });

  const tabList = document.querySelector('[role="tablist"]');
  if (!tabList) return;

  tabList.addEventListener("keydown", (event) => {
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
})();
