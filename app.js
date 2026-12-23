const $ = (id) => document.getElementById(id);
const svgNS = "http://www.w3.org/2000/svg";
const palette = ["#2f65dc", "#079b89", "#d18a22", "#8856c7", "#d35b7a", "#3b879d"];
const number = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2, minimumFractionDigits: 2 });
const clock = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const day = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" });
const state = { snapshots: [], symbols: [], visible: new Set(), times: [], mode: "price", selected: -1, request: null, geometry: null };

function element(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}
function svg(tag, attrs = {}, text) {
  const el = document.createElementNS(svgNS, tag);
  Object.entries(attrs).forEach(([key, value]) => el.setAttribute(key, value));
  if (text !== undefined) el.textContent = text;
  return el;
}
function color(symbol) { return palette[state.symbols.indexOf(symbol) % palette.length]; }
function swatch(symbol) {
  const el = element("span", "swatch");
  el.style.background = color(symbol);
  return el;
}
function connection(kind, text) {
  $("connection").className = "connection " + kind;
  $("connection-text").textContent = text;
}
function timeLabel(value) { return clock.format(new Date(value)); }
function dateLabel(value) { return day.format(new Date(value)); }
function displayValue(value) { return state.mode === "price" ? number.format(value) : (value >= 0 ? "+" : "") + value.toFixed(2) + "%"; }

async function loadData(event) {
  if (event) event.preventDefault();
  const index = $("index").value.trim().toUpperCase();
  if (!index) return;
  $("index").value = index;
  if (state.request) state.request.abort();
  const controller = new AbortController();
  state.request = controller;
  connection("", "Loading");
  const query = new URLSearchParams();
  if ($("date").value) query.set("date", $("date").value);
  try {
    const response = await fetch("/indices/" + encodeURIComponent(index) + "/ema-snapshots?" + query, { signal: controller.signal });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Could not load EMA data.");
    state.snapshots = (data.snapshots || []).filter(s => Number.isFinite(s.ema10) && !Number.isNaN(Date.parse(s.timestamp)));
    state.symbols = [...new Set(state.snapshots.map(s => s.symbol))].sort();
    state.visible = new Set(state.symbols);
    state.times = [...new Set(state.snapshots.map(s => Date.parse(s.timestamp)))].sort((a, b) => a - b);
    state.selected = -1;
    if (data.date) $("date").value = data.date;
    $("metric-index").textContent = data.index_code;
    $("metric-stocks").textContent = state.symbols.length;
    const latest = state.times.at(-1);
    $("metric-time").textContent = latest === undefined ? "—" : timeLabel(latest);
    $("metric-date").textContent = latest === undefined ? (data.date || "No saved session") : dateLabel(latest) + " · IST";
    connection("ok", "Data connected");
    renderLegend();
    renderReadings();
    drawChart();
  } catch (error) {
    if (error.name === "AbortError") return;
    state.snapshots = []; state.symbols = []; state.times = []; state.visible.clear(); state.selected = -1;
    $("metric-index").textContent = index;
    $("metric-stocks").textContent = "—"; $("metric-time").textContent = "—"; $("metric-date").textContent = "India time (IST)";
    connection("error", "Load failed");
    renderLegend(); renderReadings(); drawChart();
    showMessage(error.message || "Unable to reach the backend.");
  }
}
function renderLegend() {
  const legend = $("legend");
  legend.replaceChildren();
  state.symbols.forEach(symbol => {
    const button = element("button");
    button.type = "button";
    button.setAttribute("aria-pressed", String(state.visible.has(symbol)));
    button.append(swatch(symbol), document.createTextNode(symbol));
    button.addEventListener("click", () => {
      if (state.visible.has(symbol)) state.visible.delete(symbol); else state.visible.add(symbol);
      button.setAttribute("aria-pressed", String(state.visible.has(symbol)));
      state.selected = -1;
      drawChart();
    });
    legend.append(button);
  });
}
function renderReadings() {
  const body = $("readings-body");
  body.replaceChildren();
  const latest = state.times.at(-1);
  $("reading-time").textContent = latest === undefined ? "—" : timeLabel(latest) + " IST";
  if (latest === undefined) {
    const row = element("tr");
    const cell = element("td", "empty-row", "No saved readings for this session.");
    cell.colSpan = 4; row.append(cell); body.append(row); return;
  }
  state.snapshots.filter(s => Date.parse(s.timestamp) === latest).sort((a, b) => a.symbol.localeCompare(b.symbol)).forEach(s => {
    const row = element("tr");
    const name = element("td");
    const label = element("span", "stock-name");
    label.append(swatch(s.symbol), document.createTextNode(s.symbol)); name.append(label);
    const close = element("td", "", "₹" + number.format(s.close));
    const ema = element("td", "", "₹" + number.format(s.ema10));
    const status = element("td");
    const position = s.close === s.ema10 ? "Equal" : s.above_ema10 ? "Above EMA" : "Below EMA";
    status.append(element("span", "badge " + (s.above_ema10 ? "above" : "below"), position));
    row.append(name, close, ema, status); body.append(row);
  });
}
function showMessage(message) {
  $("plot-message").textContent = message;
  $("plot-message").hidden = false;
}
function niceStep(range) {
  const rough = range / 5;
  const power = Math.pow(10, Math.floor(Math.log10(rough || 1)));
  const unit = rough / power;
  return (unit <= 1 ? 1 : unit <= 2 ? 2 : unit <= 5 ? 5 : 10) * power;
}
function drawChart() {
  const plot = $("plot");
  plot.replaceChildren();
  $("tooltip").hidden = true; $("plot-message").hidden = true; state.geometry = null;
  $("chart-note").textContent = state.mode === "price"
    ? "EMA values are shown in Indian rupees. Select a stock to toggle its line."
    : "Change is measured from each stock’s first EMA of the session. Select a stock to toggle its line.";
  if (!state.times.length) { showMessage("No EMA snapshots for this session. Choose another date or submit prices to the backend."); return; }
  if (!state.visible.size) { showMessage("Select a stock above to display its EMA."); return; }
  const w = Math.max(300, plot.clientWidth), h = Math.max(250, plot.clientHeight);
  plot.setAttribute("viewBox", "0 0 " + w + " " + h);
  const margin = { left: w < 550 ? 55 : 72, right: 19, top: 17, bottom: 38 };
  const pw = w - margin.left - margin.right, ph = h - margin.top - margin.bottom;
  const bySymbol = new Map();
  state.symbols.forEach(symbol => {
    const points = state.snapshots.filter(s => s.symbol === symbol).sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));
    const base = points[0]?.ema10;
    bySymbol.set(symbol, new Map(points.map(s => [Date.parse(s.timestamp), state.mode === "price" ? s.ema10 : (s.ema10 / base - 1) * 100])));
  });
  const values = [];
  state.visible.forEach(symbol => bySymbol.get(symbol).forEach(value => values.push(value)));
  let low = Math.min(...values), high = Math.max(...values);
  if (low === high) { const pad = Math.max(Math.abs(low) * .01, .1); low -= pad; high += pad; }
  const step = niceStep(high - low);
  low = Math.floor(low / step) * step; high = Math.ceil(high / step) * step;
  const x = i => margin.left + (state.times.length === 1 ? pw / 2 : i * pw / (state.times.length - 1));
  const y = value => margin.top + (high - value) * ph / (high - low);
  for (let v = low, n = 0; v <= high + step / 100 && n < 12; v += step, n++) {
    const yy = y(v);
    plot.append(svg("line", { x1: margin.left, x2: w - margin.right, y1: yy, y2: yy, class: "grid-line" }));
    plot.append(svg("text", { x: margin.left - 9, y: yy + 4, "text-anchor": "end", class: "axis-label" },
      state.mode === "price" ? new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(v) : v.toFixed(1) + "%"));
  }
  const maxLabels = w < 550 ? 4 : 8;
  const stride = Math.max(1, Math.ceil((state.times.length - 1) / (maxLabels - 1)));
  const labelIndices = [];
  for (let i = 0; i < state.times.length; i += stride) labelIndices.push(i);
  if (labelIndices.at(-1) !== state.times.length - 1 && state.times.length - 1 - labelIndices.at(-1) >= stride / 2) labelIndices.push(state.times.length - 1);
  labelIndices.forEach(i => {
    plot.append(svg("text", { x: x(i), y: h - 10, "text-anchor": i === 0 ? "start" : i === state.times.length - 1 ? "end" : "middle", class: "axis-label" }, timeLabel(state.times[i])));
  });
  state.visible.forEach(symbol => {
    const points = bySymbol.get(symbol);
    let path = "", drawing = false;
    state.times.forEach((t, i) => {
      if (!points.has(t)) { drawing = false; return; }
      const value = points.get(t);
      path += (drawing ? " L " : " M ") + x(i) + " " + y(value); drawing = true;
      plot.append(svg("circle", { cx: x(i), cy: y(value), r: 2.5, fill: color(symbol) }));
    });
    plot.append(svg("path", { d: path, class: "series-line", stroke: color(symbol) }));
  });
  const overlay = svg("g", { "aria-hidden": "true" });
  plot.append(overlay);
  state.geometry = { x, y, margin, pw, w, h, bySymbol, overlay };
  if (state.selected >= 0) showSelection(state.selected);
}
function showSelection(i) {
  const g = state.geometry;
  if (!g || i < 0 || i >= state.times.length) return;
  state.selected = i;
  const xx = g.x(i), t = state.times[i];
  g.overlay.replaceChildren(svg("line", { x1: xx, x2: xx, y1: 17, y2: g.h - 38, stroke: "#8b9bb0", "stroke-dasharray": "4 4" }));
  const tip = $("tooltip");
  tip.replaceChildren(element("strong", "", timeLabel(t) + " IST"));
  state.visible.forEach(symbol => {
    const value = g.bySymbol.get(symbol).get(t);
    if (value === undefined) return;
    g.overlay.append(svg("circle", { cx: xx, cy: g.y(value), r: 4.5, fill: color(symbol), stroke: "white", "stroke-width": 2 }));
    const row = element("div", "tooltip-row");
    row.append(swatch(symbol), document.createTextNode(symbol), element("b", "", displayValue(value)));
    tip.append(row);
  });
  tip.hidden = false;
  tip.style.left = Math.max(0, Math.min(xx + 12, g.w - tip.offsetWidth)) + "px";
  tip.style.top = "12px";
}
function clearSelection() {
  state.selected = -1;
  if (state.geometry) state.geometry.overlay.replaceChildren();
  $("tooltip").hidden = true;
}
$("plot").addEventListener("pointermove", event => {
  const g = state.geometry;
  if (!g) return;
  const rect = $("plot").getBoundingClientRect();
  const ratio = (event.clientX - rect.left - g.margin.left) / g.pw;
  showSelection(Math.max(0, Math.min(state.times.length - 1, Math.round(ratio * (state.times.length - 1)))));
});
$("plot").addEventListener("pointerleave", clearSelection);
$("plot").addEventListener("blur", clearSelection);
$("plot").addEventListener("keydown", event => {
  if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
  event.preventDefault();
  const next = state.selected < 0 ? 0 : state.selected + (event.key === "ArrowRight" ? 1 : -1);
  showSelection(Math.max(0, Math.min(state.times.length - 1, next)));
});
function setMode(mode) {
  state.mode = mode; state.selected = -1;
  ["price", "change"].forEach(m => {
    $("mode-" + m).classList.toggle("selected", m === mode);
    $("mode-" + m).setAttribute("aria-pressed", String(m === mode));
  });
  drawChart();
}
$("mode-price").addEventListener("click", () => setMode("price"));
$("mode-change").addEventListener("click", () => setMode("change"));
$("filters").addEventListener("submit", loadData);
new ResizeObserver(drawChart).observe($("plot-wrap"));
loadData();
