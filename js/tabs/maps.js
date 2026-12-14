// js/tabs/maps.js (and same pattern for players.js)
export function init(panel) {
  panel.innerHTML = `<p class="empty-state">Coming soon.</p>`;
}

export function render(panel, db, mode) {
  // Filter db.getAllMatches() by match.gametype === mode, render UI,
  // and return the number to display in the top-right hero counter:
  return 0;
}
