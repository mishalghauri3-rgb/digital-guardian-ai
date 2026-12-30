/* ============================================================
   DIGITAL GUARDIAN AI — Interactive Self-Contained SVG Chart Engine
   Supports: Donut, Pie, Vertical Bar, Horizontal Bar, Line/Area
   Crisp Retina rendering, hover tooltips, dynamic legends, zero CDN dependency.
   ============================================================ */

const CHART_PALETTE = [
  '#29B6D1', // Cyan
  '#56c7dd', // Light Cyan
  '#6ea8fe', // Soft Blue
  '#38B88A', // Safe Green
  '#F3B84B', // Warning Amber
  '#E56B72', // High Risk Red
  '#93c5fd', // Ice Blue
  '#8b9cf6'  // Muted Indigo
];

function showChartTooltip(e, title, body) {
  const tt = document.getElementById('chart-tooltip');
  if (!tt) return;
  tt.innerHTML = `<strong>${escapeHtml(title)}</strong><div>${body}</div>`;
  tt.classList.add('visible');
  positionChartTooltip(e);
}

function positionChartTooltip(e) {
  const tt = document.getElementById('chart-tooltip');
  if (!tt) return;
  const pad = 14;
  let x = e.clientX + pad;
  let y = e.clientY + pad;
  const rect = tt.getBoundingClientRect();
  if (x + rect.width > window.innerWidth - 10) x = e.clientX - rect.width - pad;
  if (y + rect.height > window.innerHeight - 10) y = e.clientY - rect.height - pad;
  tt.style.left = `${x}px`;
  tt.style.top = `${y}px`;
}

function hideChartTooltip() {
  const tt = document.getElementById('chart-tooltip');
  if (tt) tt.classList.remove('visible');
}

function attachTooltipEvents(el, title, body) {
  el.addEventListener('mouseenter', e => showChartTooltip(e, title, body));
  el.addEventListener('mousemove', positionChartTooltip);
  el.addEventListener('mouseleave', hideChartTooltip);
}

function polarToCartesian(cx, cy, r, angleDeg) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function describeArcSlice(cx, cy, rOuter, rInner, startAngle, endAngle) {
  // Handle full circle case
  if (endAngle - startAngle >= 359.99) {
    if (rInner <= 0) {
      return `M ${cx} ${cy - rOuter} A ${rOuter} ${rOuter} 0 1 0 ${cx} ${cy + rOuter} A ${rOuter} ${rOuter} 0 1 0 ${cx} ${cy - rOuter} Z`;
    }
    return [
      `M ${cx} ${cy - rOuter}`,
      `A ${rOuter} ${rOuter} 0 1 0 ${cx} ${cy + rOuter}`,
      `A ${rOuter} ${rOuter} 0 1 0 ${cx} ${cy - rOuter}`,
      `M ${cx} ${cy - rInner}`,
      `A ${rInner} ${rInner} 0 1 1 ${cx} ${cy + rInner}`,
      `A ${rInner} ${rInner} 0 1 1 ${cx} ${cy - rInner}`,
      'Z'
    ].join(' ');
  }

  const startO = polarToCartesian(cx, cy, rOuter, endAngle);
  const endO = polarToCartesian(cx, cy, rOuter, startAngle);
  const largeArc = endAngle - startAngle > 180 ? 1 : 0;

  if (rInner <= 0) {
    return `M ${cx} ${cy} L ${startO.x} ${startO.y} A ${rOuter} ${rOuter} 0 ${largeArc} 0 ${endO.x} ${endO.y} Z`;
  }

  const startI = polarToCartesian(cx, cy, rInner, endAngle);
  const endI = polarToCartesian(cx, cy, rInner, startAngle);
  return [
    `M ${startO.x} ${startO.y}`,
    `A ${rOuter} ${rOuter} 0 ${largeArc} 0 ${endO.x} ${endO.y}`,
    `L ${endI.x} ${endI.y}`,
    `A ${rInner} ${rInner} 0 ${largeArc} 1 ${startI.x} ${startI.y}`,
    'Z'
  ].join(' ');
}

/* Donut or Pie Chart */
function renderRadialChart(containerId, items, options = {}) {
  const container = document.getElementById(containerId);
  if (!container) return;

  const isDonut = options.donut !== false;
  const vertical = !!options.vertical;
  const total = items.reduce((s, x) => s + x.value, 0);
  if (total === 0) {
    container.innerHTML = `<div class="empty-state"><p>${escapeHtml(options.emptyText || 'No data available.')}</p></div>`;
    return;
  }

  const size = options.size || 200;
  const cx = size / 2;
  const cy = size / 2;
  const rOuter = size * 0.43;
  const rInner = isDonut ? size * 0.27 : 0;

  let currentAngle = 0;
  let pathsHtml = '';
  let labelsHtml = '';

  items.forEach((item, i) => {
    if (item.value <= 0) return;
    const sweep = (item.value / total) * 360;
    const color = item.color || CHART_PALETTE[i % CHART_PALETTE.length];
    const d = describeArcSlice(cx, cy, rOuter, rInner, currentAngle, currentAngle + sweep);
    const pct = ((item.value / total) * 100).toFixed(1);
    pathsHtml += `<path class="chart-slice" data-idx="${i}" d="${d}" fill="${color}" stroke="#0a1628" stroke-width="2"></path>`;

    // Slice percentage label for pie charts when slice >= 9%
    if (!isDonut && sweep >= 32) {
      const mid = currentAngle + sweep / 2;
      const pt = polarToCartesian(cx, cy, rOuter * 0.62, mid);
      labelsHtml += `<text x="${pt.x}" y="${pt.y}" text-anchor="middle" dominant-baseline="middle" fill="#061224" font-size="11" font-weight="800" pointer-events="none">${Math.round((item.value / total) * 100)}%</text>`;
    }

    currentAngle += sweep;
  });

  const centerHtml = isDonut
    ? `<text x="${cx}" y="${cy - 4}" text-anchor="middle" fill="#f8fafc" font-size="22" font-weight="800">${escapeHtml(options.centerValue != null ? options.centerValue : total)}</text>
       <text x="${cx}" y="${cy + 14}" text-anchor="middle" fill="#9ab3cf" font-size="11" font-weight="600">${escapeHtml(options.centerLabel || 'Total')}</text>`
    : '';

  const legendHtml = items.map((item, i) => {
    const color = item.color || CHART_PALETTE[i % CHART_PALETTE.length];
    const pct = ((item.value / total) * 100).toFixed(1);
    return `
      <div class="legend-item" data-idx="${i}">
        <div class="legend-left">
          <span class="legend-swatch" style="background:${color}"></span>
          <span class="legend-label" title="${escapeHtml(item.label)}">${escapeHtml(item.label)}</span>
        </div>
        <div class="legend-values">
          <strong>${item.value}</strong>
          <span class="legend-pct">(${pct}%)</span>
        </div>
      </div>`;
  }).join('');

  container.innerHTML = `
    <div class="donut-layout ${vertical ? 'vertical' : ''}">
      <div class="svg-chart-wrap">
        <svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" style="max-width:100%;height:auto;overflow:visible;">
          ${pathsHtml}
          ${labelsHtml}
          ${centerHtml}
        </svg>
      </div>
      <div class="chart-legend">${legendHtml}</div>
    </div>
  `;

  container.querySelectorAll('.chart-slice').forEach(el => {
    const item = items[Number(el.getAttribute('data-idx'))];
    const pct = ((item.value / total) * 100).toFixed(1);
    attachTooltipEvents(el, item.label, `Count: <strong>${item.value}</strong> of ${total} (${pct}%)<br/>Ratio: ${item.value}:${total}`);
  });
  container.querySelectorAll('.legend-item').forEach(el => {
    const item = items[Number(el.getAttribute('data-idx'))];
    const pct = ((item.value / total) * 100).toFixed(1);
    attachTooltipEvents(el, item.label, `Count: <strong>${item.value}</strong> of ${total} (${pct}%)`);
  });
}

/* Vertical Bar Chart */
function renderVerticalBarChart(containerId, items, options = {}) {
  const container = document.getElementById(containerId);
  if (!container) return;

  const total = items.reduce((s, x) => s + x.value, 0);
  const maxVal = Math.max(...items.map(x => x.value), 1);
  const niceMax = Math.ceil(maxVal / 2) * 2 || 2;

  const width = 460;
  const height = 240;
  const pad = { top: 24, right: 18, bottom: 58, left: 36 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  // Gridlines
  let gridHtml = '';
  const ticks = 4;
  for (let t = 0; t <= ticks; t++) {
    const val = Math.round((niceMax / ticks) * t);
    const y = pad.top + plotH - (val / niceMax) * plotH;
    gridHtml += `
      <line x1="${pad.left}" y1="${y}" x2="${width - pad.right}" y2="${y}" stroke="rgba(148,203,255,0.14)" stroke-dasharray="${t === 0 ? '' : '3,3'}"/>
      <text x="${pad.left - 8}" y="${y + 4}" text-anchor="end" fill="#9ab3cf" font-size="11">${val}</text>`;
  }

  const slotW = plotW / Math.max(items.length, 1);
  const barW = Math.min(44, slotW * 0.58);

  let barsHtml = '';
  items.forEach((item, i) => {
    const x = pad.left + slotW * i + (slotW - barW) / 2;
    const h = (item.value / niceMax) * plotH;
    const y = pad.top + plotH - h;
    const color = item.color || CHART_PALETTE[i % CHART_PALETTE.length];
    const shortLabel = item.shortLabel || (item.label.length > 13 ? item.label.slice(0, 12) + '…' : item.label);
    const pct = total ? ((item.value / total) * 100).toFixed(1) : '0.0';

    barsHtml += `
      <g>
        <rect class="chart-bar" data-idx="${i}" x="${x}" y="${y}" width="${barW}" height="${Math.max(h, 2)}" rx="6" fill="${color}"></rect>
        <text x="${x + barW / 2}" y="${y - 6}" text-anchor="middle" fill="#f8fafc" font-size="11.5" font-weight="700">${item.value}</text>
        <text x="${x + barW / 2}" y="${pad.top + plotH + 17}" text-anchor="middle" fill="#c6d9ee" font-size="10.5">${escapeHtml(shortLabel)}</text>
        <text x="${x + barW / 2}" y="${pad.top + plotH + 32}" text-anchor="middle" fill="#9ab3cf" font-size="10">${pct}%</text>
      </g>`;
  });

  container.innerHTML = `
    <svg viewBox="0 0 ${width} ${height}" width="100%" style="max-height:260px;overflow:visible;">
      ${gridHtml}
      ${barsHtml}
    </svg>
  `;

  container.querySelectorAll('.chart-bar').forEach(el => {
    const item = items[Number(el.getAttribute('data-idx'))];
    const pct = total ? ((item.value / total) * 100).toFixed(1) : '0.0';
    attachTooltipEvents(el, item.label, `Count: <strong>${item.value}</strong> (${pct}% of ${total})`);
  });
}

/* Horizontal Bar List */
function renderHorizontalBars(containerId, items, options = {}) {
  const container = document.getElementById(containerId);
  if (!container) return;

  const total = options.denominator || items.reduce((s, x) => s + x.value, 0) || 1;
  const maxVal = Math.max(...items.map(x => x.value), 1);

  const html = items.map((item, i) => {
    const color = item.color || CHART_PALETTE[i % CHART_PALETTE.length];
    const pct = ((item.value / total) * 100).toFixed(1);
    const barPct = item.value > 0 ? Math.max(4, (item.value / maxVal) * 100) : 0;
    return `
      <div class="hbar-item" data-idx="${i}">
        <div class="hbar-top">
          <span class="hbar-name">${escapeHtml(item.label)}</span>
          <span class="hbar-stat">${item.value}<span>(${pct}%)</span></span>
        </div>
        <div class="hbar-track">
          <div class="hbar-fill" data-target="${barPct}%" style="background:${color}"></div>
        </div>
      </div>`;
  }).join('');

  container.innerHTML = `<div class="hbar-list">${html}</div>${options.extraHtml || ''}`;

  // Trigger smooth width animation
  requestAnimationFrame(() => {
    container.querySelectorAll('.hbar-fill').forEach(fill => {
      fill.style.width = fill.getAttribute('data-target');
    });
  });

  container.querySelectorAll('.hbar-item').forEach(el => {
    const item = items[Number(el.getAttribute('data-idx'))];
    const pct = ((item.value / total) * 100).toFixed(1);
    attachTooltipEvents(el, item.label, `Count: <strong>${item.value}</strong> of ${total} (${pct}%)<br/>Ratio: ${item.value}:${total}`);
  });
}

/* Smooth Line / Area Chart */
function renderLineChart(containerId, points) {
  const container = document.getElementById(containerId);
  if (!container) return;

  if (!points || points.length === 0) {
    container.innerHTML = '<div class="empty-state"><p>No timestamped records available.</p></div>';
    return;
  }

  const width = 440;
  const height = 225;
  const pad = { top: 22, right: 20, bottom: 48, left: 32 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const maxVal = Math.max(...points.map(p => p.value), 2);
  const niceMax = Math.ceil(maxVal / 2) * 2;

  let gridHtml = '';
  for (let t = 0; t <= 4; t++) {
    const val = Math.round((niceMax / 4) * t);
    const y = pad.top + plotH - (val / niceMax) * plotH;
    gridHtml += `
      <line x1="${pad.left}" y1="${y}" x2="${width - pad.right}" y2="${y}" stroke="rgba(148,203,255,0.14)" stroke-dasharray="${t === 0 ? '' : '3,3'}"/>
      <text x="${pad.left - 7}" y="${y + 4}" text-anchor="end" fill="#9ab3cf" font-size="10.5">${val}</text>`;
  }

  const coords = points.map((p, i) => {
    const x = points.length === 1
      ? pad.left + plotW / 2
      : pad.left + (i / (points.length - 1)) * plotW;
    const y = pad.top + plotH - (p.value / niceMax) * plotH;
    return { x, y, ...p };
  });

  const linePath = coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x} ${c.y}`).join(' ');
  const areaPath = coords.length > 1
    ? `${linePath} L ${coords[coords.length - 1].x} ${pad.top + plotH} L ${coords[0].x} ${pad.top + plotH} Z`
    : '';

  const gradId = `areaGrad-${containerId}`;
  const xLabelStep = coords.length > 8 ? 2 : 1;

  const dotsHtml = coords.map((c, i) => `
    <g>
      <circle class="chart-bar" data-idx="${i}" cx="${c.x}" cy="${c.y}" r="5" fill="#29B6D1" stroke="#10243B" stroke-width="2"></circle>
      <text x="${c.x}" y="${c.y - 10}" text-anchor="middle" fill="#f8fafc" font-size="11" font-weight="700">${c.value}</text>
      ${i % xLabelStep === 0 ? `<text x="${c.x}" y="${pad.top + plotH + 17}" text-anchor="middle" fill="#b4cce6" font-size="10">${escapeHtml(c.shortLabel || c.label)}</text>` : ''}
    </g>
  `).join('');

  container.innerHTML = `
    <svg viewBox="0 0 ${width} ${height}" width="100%" style="max-height:245px;overflow:visible;">
      <defs>
        <linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#29B6D1" stop-opacity="0.35"/>
          <stop offset="100%" stop-color="#29B6D1" stop-opacity="0.02"/>
        </linearGradient>
      </defs>
      ${gridHtml}
      ${areaPath ? `<path d="${areaPath}" fill="url(#${gradId})"></path>` : ''}
      ${coords.length > 1 ? `<path d="${linePath}" fill="none" stroke="#29B6D1" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"></path>` : ''}
      ${dotsHtml}
    </svg>
  `;

  container.querySelectorAll('circle[data-idx]').forEach(el => {
    const p = coords[Number(el.getAttribute('data-idx'))];
    attachTooltipEvents(el, p.label, `Submissions: <strong>${p.value}</strong>`);
  });
}
