// js/ui/charts.js

/**
 * Renders a responsive vertical bar chart inside `container`.
 * Expects `items` as an array of `{ label: string, count: number }`.
 */
export function renderBarChart(
  container,
  items,
  { valueLabel = "games", formatX = (v) => v } = {}
) {
  if (!container) return;

  if (!items || items.length === 0) {
    container.innerHTML = `<div class="chart-empty">No match data in selected range</div>`;
    return;
  }

  const width = 420;
  const height = 190;
  const pad = { top: 14, right: 10, bottom: 26, left: 36 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const maxVal = Math.max(...items.map((d) => d.count), 1);
  const step = plotW / items.length;
  const barW = Math.max(2, Math.min(22, step * 0.72));

  const bars = items
    .map((d, i) => {
      const barH = (d.count / maxVal) * plotH;
      const x = pad.left + i * step + (step - barW) / 2;
      const y = pad.top + plotH - barH;
      const titleText = `${formatX(d.label)}: ${d.count} ${valueLabel}`;

      return `
        <g class="chart-bar-group">
          <rect
            class="chart-bar"
            x="${x.toFixed(1)}"
            y="${y.toFixed(1)}"
            width="${barW.toFixed(1)}"
            height="${barH.toFixed(1)}"
            rx="1.5"
          >
            <title>${titleText}</title>
          </rect>
        </g>
      `;
    })
    .join("");

  const firstLabel = formatX(items[0].label);
  const lastLabel = formatX(items[items.length - 1].label);

  container.innerHTML = `
    <svg class="tactical-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="Bar chart">
      <line x1="${pad.left}" y1="${pad.top}" x2="${width - pad.right}" y2="${pad.top}" class="chart-grid-line" />
      <line x1="${pad.left}" y1="${pad.top + plotH / 2}" x2="${width - pad.right}" y2="${pad.top + plotH / 2}" class="chart-grid-line" />
      <line x1="${pad.left}" y1="${pad.top + plotH}" x2="${width - pad.right}" y2="${pad.top + plotH}" class="chart-axis-line" />

      <text x="${pad.left - 6}" y="${pad.top + 4}" class="chart-y-label">${maxVal}</text>
      <text x="${pad.left - 6}" y="${pad.top + plotH / 2 + 3}" class="chart-y-label">${Math.round(maxVal / 2)}</text>
      <text x="${pad.left - 6}" y="${pad.top + plotH}" class="chart-y-label">0</text>

      ${bars}

      <text x="${pad.left}" y="${height - 6}" class="chart-x-label">${firstLabel}</text>
      ${
        items.length > 1
          ? `<text x="${width - pad.right}" y="${height - 6}" text-anchor="end" class="chart-x-label">${lastLabel}</text>`
          : ""
      }
    </svg>
  `;
}

/**
 * Renders horizontal progress bars inside `container`.
 * Expects `items` as an array of `{ name: string, count: number, share: number }`.
 */
export function renderHorizontalBars(container, items) {
  if (!container) return;

  if (!items || items.length === 0) {
    container.innerHTML = `<div class="chart-empty">No data in selected range</div>`;
    return;
  }

  const maxShare = Math.max(...items.map((d) => d.share), 0.01);

  container.innerHTML = `
    <div class="hbar-list">
      ${items
        .map((item) => {
          const pct = (item.share * 100).toFixed(1);
          const fillPct = ((item.share / maxShare) * 100).toFixed(1);
          return `
            <div class="hbar-row" title="${item.name}: ${item.count} games (${pct}%)">
              <div class="hbar-meta">
                <span class="hbar-name">${item.name}</span>
                <span class="hbar-stat">${pct}% <small>(${item.count})</small></span>
              </div>
              <div class="hbar-track">
                <div class="hbar-fill" style="width: ${fillPct}%"></div>
              </div>
            </div>
          `;
        })
        .join("")}
    </div>
  `;
}
