/* The six panels, drawn from window.DATA (scripts/04_sketch_data.py).
   No number is typed in this file: every value comes from the bundle, which in
   turn comes from data/source/ or data/derived/tables/. */

const D = window.DATA;
// Files that travel with the script (the 1796 chart) are found relative to
// it: sketch/ here, /assets/chiloe/ on the blog. Read while the script runs.
const SCRIPT_URL = document.currentScript?.src || location.href;

// Umami custom events. The blog loads the tracker (cookieless, aggregate
// counts only); the sketch does not, and there this is a no-op. Event data
// carries only what was picked, never anything about the reader. Links to
// other pages are tracked from the HTML instead (data-umami-event), because
// the tracker holds the navigation until the event is sent.
function track(name, data) {
  try { window.umami?.track(name, data); } catch { /* analytics never breaks the page */ }
}

// Colours come from the CSS tokens (style.css), so the palette lives in one
// place. The stylesheet is in <head> and this script after .viz-root, so the
// values are there when it runs.
const ROOT_STYLE = getComputedStyle(document.querySelector(".viz-root"));
const token = (name) => ROOT_STYLE.getPropertyValue(name).trim();
const C = {
  // One colour per thing counted, across all panels (see style.css).
  estado: token("--estado"), estadoClaro: token("--estado-claro"), madera: token("--madera"),
  jamon: token("--jamon"), salmon: token("--salmon"), vegetal: token("--vegetal"),
  vegetalClaro: token("--vegetal-claro"), gente: token("--gente"),
  greyMid: token("--grey-mid"), other: token("--other"), greyLight: token("--grey-light"), muted: token("--text-muted"), grid: token("--grid"), band: token("--band"),
  ink: token("--text-primary"), ink2: token("--text-secondary"), surface: token("--surface-1"),
  padronH: token("--padron-hombre"), padronM: token("--padron-mujer"),
};

const es = d3.formatLocale({ decimal: ",", thousands: ".", grouping: [3], currency: ["$", ""] });
const fmt = es.format(",d");
const fmt1 = es.format(",.1f");
const pct = es.format(".0%");
const yearFmt = d3.format("d");

// The typeface is the page's: the site sets it, and the charts inherit it. The
// sizes in this file are for its serif, which runs small and narrow: 14 px of
// it reads, and takes up, about what 12 px of a sans does.
const STYLE = {
  fontFamily: "inherit",
  fontSize: "14px",
  color: C.ink2,
  background: "transparent",
  overflow: "visible",
};

const $ = (id) => document.getElementById(id);
const widthOf = (id) => Math.max(260, Math.floor($(id).clientWidth));
// On a phone the charts keep the size of their type, so they carry fewer and
// shorter labels. HALO keeps a label readable where it crosses a line.
const isNarrow = (id) => widthOf(id) < 480;
const HALO = { stroke: C.surface, strokeWidth: 3 };

// A figure's title states what the chart shows (the finding, worked out from
// the data); pass [finding, description] to keep the plain description under it.
function put(id, title, node, legendNode) {
  const f = $(id);
  f.replaceChildren();
  const [main, sub] = Array.isArray(title) ? title : [title, null];
  if (main) {
    const h = document.createElement("h3");
    h.textContent = main;
    f.append(h);
  }
  if (sub) {
    const s = document.createElement("p");
    s.className = "sub";
    s.textContent = sub;
    f.append(s);
  }
  if (legendNode) f.append(legendNode);
  f.append(node);
}

// A legend whose items are buttons: picking one moves that category to the
// base of a stacked chart, where it lines up and can be compared (colour
// stays with the category). `redraw` draws the chart again with the new base.
function baseLegend(items, base, onPick) {
  const div = legend(items);
  div.classList.add("pickable");
  [...div.children].forEach((s, i) => {
    s.setAttribute("role", "button");
    s.tabIndex = 0;
    s.setAttribute("aria-pressed", String(items[i].label === base));
    const go = () => {
      // Read the chart before onPick redraws it and drops this legend.
      track("legend-base", { chart: div.closest("[id]")?.id, base: items[i].label });
      onPick(items[i].label);
    };
    s.addEventListener("click", go);
    s.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); }
    });
  });
  const hint = document.createElement("span");
  hint.className = "hint";
  hint.textContent = "clic en un color para llevarlo a la base";
  div.append(hint);
  return div;
}
// The base each pickable chart starts from (null = its default order), and
// the comuna picked in panel 5 (null = all).
const PICK = { budgetBase: null, comunaBase: null, comuna: null };
const withBase = (order, base) => (base ? [base, ...order.filter((g) => g !== base)] : order);

function legend(items) {
  const div = document.createElement("div");
  div.className = "legend-row";
  for (const it of items) {
    const s = document.createElement("span");
    s.textContent = it.label;
    s.style.setProperty("--swatch", it.color);
    if (it.cls) s.className = it.cls;
    div.append(s);
  }
  return div;
}

function table(rows, cols) {
  const t = document.createElement("table");
  t.className = "data";
  const head = t.createTHead().insertRow();
  for (const c of cols) {
    const th = document.createElement("th");
    th.textContent = c.label;
    if (c.num) th.className = "num";
    head.append(th);
  }
  const body = t.createTBody();
  for (const r of rows) {
    const tr = body.insertRow();
    for (const c of cols) {
      const td = tr.insertCell();
      const v = typeof c.key === "function" ? c.key(r) : r[c.key];
      td.textContent = v == null ? "" : c.fmt ? c.fmt(v) : v;
      if (c.num) td.className = "num";
    }
  }
  return t;
}

function tables(id, parts) {
  const box = $(id);
  box.replaceChildren();
  for (const [title, rows, cols] of parts) {
    const h = document.createElement("p");
    h.className = "block-title";
    h.textContent = title;
    box.append(h, table(rows, cols));
  }
}

const exchange = (item, unit) =>
  D.exchange.find((d) => d.item === item && (!unit || d.unit === unit));

/* ---------------------------------------------------------------- units */

// A switch like the °C / °F of a weather page, for every quantity the
// documents give in fanegas. A fanega is a volume: almudes are exact (twelve
// to the fanega); tonnes take wheat at the 175 libras the 1828 report gives,
// and potatoes and barley at a modern bulk density, which is an estimate and
// is shown with ≈. Every factor comes from exchange_equivalences.csv.
const UNITS = ["fanegas", "almudes", "toneladas"];
const UNIT_KEY = "chiloe-unidades";
let unit = (() => {
  try { return localStorage.getItem(UNIT_KEY); } catch { return null; }
})();
if (!UNITS.includes(unit)) unit = "fanegas";

const FANEGA = (() => {
  const litres = +exchange("fanega", "litros").value;
  const libraKg = +exchange("libra", "kg").value;
  return {
    almudes: +exchange("fanega", "almudes").value,
    litres,
    almudLitres: +exchange("almud", "litros").value,
    wheatLibras: +exchange("fanega de trigo").value,
    // kg in one fanega of each crop
    kg: {
      trigo: +exchange("fanega de trigo").value * libraKg,
      papas: litres / 1000 * +exchange("densidad de papa a granel").value,
      cebada: litres / 1000 * +exchange("densidad de cebada a granel").value,
    },
    estimated: new Set(["papas", "cebada"]),
  };
})();

// Icons stay about the same count whichever unit is on.
const ICON_PER = { fanegas: 5000, almudes: 60000, toneladas: 400 };

function inUnit(crop, fanegas) {
  if (unit === "almudes") return fanegas * FANEGA.almudes;
  if (unit === "toneladas") return fanegas * FANEGA.kg[crop] / 1000;
  return fanegas;
}
const approx = (crop) => unit === "toneladas" && FANEGA.estimated.has(crop);

function unitNote() {
  if (unit === "almudes") return `un almud ≈ ${fmt1(FANEGA.almudLitres)} litros (ley de 1848)`;
  if (unit === "toneladas") return `trigo a ${FANEGA.wheatLibras} libras la fanega (informe de 1828); ` +
    "papa y cebada ≈ estimadas con su densidad a granel actual";
  return `la unidad del documento · una fanega = ${FANEGA.almudes} almudes ≈ ` +
    `${fmt(Math.round(FANEGA.litres))} litros (ley de 1848)`;
}

const UNIT_VIEWS = [];  // redraw functions of every view that shows fanegas

function unitSwitch() {
  const group = document.createElement("div");
  group.className = "units";
  group.setAttribute("role", "group");
  group.setAttribute("aria-label", "Unidad de medida");
  for (const u of UNITS) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = u;
    b.setAttribute("aria-pressed", String(u === unit));
    b.addEventListener("click", () => {
      if (u === unit) return;
      unit = u;
      try { localStorage.setItem(UNIT_KEY, u); } catch { /* per-viewer nicety only */ }
      const home = group.parentElement?.closest("[id]")?.id;
      track("unit-switch", { unit: u, chart: home });
      for (const redraw of UNIT_VIEWS) redraw();
      if (home) document.querySelector(`#${home} .units button[aria-pressed="true"]`)?.focus();
    });
    group.append(b);
  }
  return group;
}

/* ---------------------------------------------------------------- coverage */

// The map of the piece: one row per panel, in the colour of what it counts,
// a band over the years it covers and a tick for every year with a figure.
// The whole row links to its panel. Overview first; the panels are the zoom.
function drawCoverage() {
  const panelTitle = (id) => document.querySelector(`#${id} h2`)?.textContent ?? id;
  const years = (...lists) => [...new Set(lists.flat().filter((y) => y != null))];
  const lanes = [
    { id: "p1", colour: C.madera, ys: years(D.alerce.map((d) => d.year), D.hams.map((d) => d.year)) },
    { id: "p2", colour: C.estado, ys: years(D.caja.map((d) => d.year), D.treasury_republic.map((d) => d.year),
      D.budget_republic.map((d) => d.year)) },
    { id: "p3", colour: C.gente, ys: years(D.ages_1829.length ? [1829] : [], D.exports_1828.length ? [1828] : []) },
    { id: "p4", colour: C.gente, ys: years(D.population_series.map((d) => d.year), D.emigration.map((d) => d.year)) },
    { id: "p5", colour: C.salmon, ys: years(D.concessions.map((d) => d.year_granted)) },
    { id: "p6", colour: C.other, ys: years(D.pigs.map((d) => d.year), D.unpaid_work.map((d) => d.reference_year),
      D.production_1828.length ? [1828] : []) },
  ].map((l, i) => ({ ...l, n: i + 1, title: panelTitle(l.id) }));
  const W = widthOf("coverage"), narrow = W < 620;
  const labelW = narrow ? 0 : Math.min(330, W * 0.34), rowH = narrow ? 44 : 30, top = 4;
  // About 6.4 px a character at this size: trim what does not fit (the full
  // title is in the row's tooltip).
  const fit = (s, px) => (s.length * 6.4 <= px ? s : s.slice(0, Math.max(8, Math.floor(px / 6.4) - 1)) + "…");
  const x = d3.scaleLinear().domain([1550, 2030]).range([labelW + 6, W - 8]);
  const H = top + rowH * lanes.length + 28;
  const svg = d3.create("svg").attr("width", W).attr("height", H).attr("role", "navigation")
    .attr("aria-label", "Línea de tiempo de los seis paneles");
  svg.append("g").attr("transform", `translate(0,${H - 26})`)
    .call(d3.axisBottom(x).ticks(narrow ? 5 : 10, "d").tickSizeOuter(0))
    .attr("font-family", null).attr("font-size", 14)  // d3 sets 10 px sans
    .call((g) => g.selectAll("text").attr("fill", C.ink2))
    .call((g) => g.selectAll("line,path").attr("stroke", C.other));
  for (const l of lanes) {
    const y = top + (l.n - 1) * rowH, mid = y + (narrow ? 28 : rowH / 2);
    const a = svg.append("a").attr("href", `#${l.id}`).attr("class", "lane")
      .on("click", () => track("timeline-jump", { panel: l.id }));
    a.append("rect").attr("x", 0).attr("y", y).attr("width", W).attr("height", rowH).attr("fill", "transparent");
    const [y0, y1] = d3.extent(l.ys);
    a.append("rect").attr("x", x(y0) - 3).attr("y", mid - 8).attr("width", Math.max(6, x(y1) - x(y0) + 6))
      .attr("height", 16).attr("rx", 4).attr("fill", l.colour).attr("fill-opacity", 0.16);
    a.append("g").selectAll("line").data(l.ys).join("line")
      .attr("x1", (v) => x(v)).attr("x2", (v) => x(v)).attr("y1", mid - 7).attr("y2", mid + 7)
      .attr("stroke", l.colour).attr("stroke-width", 2);
    a.append("text").attr("x", narrow ? 0 : labelW).attr("y", narrow ? y + 12 : mid + 4)
      .attr("text-anchor", narrow ? "start" : "end").attr("font-size", 15).attr("fill", C.ink)
      .text(fit(`${l.n} · ${l.title}`, narrow ? W : labelW - 4));
    a.append("title").text(`Ir al panel ${l.n}: ${l.title} (cifras de ${y0} a ${y1})`);
  }
  put("coverage", ["La pieza en el tiempo: dónde hay cifras de verdad",
    "Cada fila es un panel, en el color de lo que cuenta; cada marca, un año con cifras. Clic para ir al panel."],
    svg.node());
}

/* ---------------------------------------------------------------- panel 1 */

const KIND = { reported: "Lo que informaban gobernadores y viajeros", recorded: "Registro contable o estadístico" };

// Tooltips speak Spanish. The data files keep English working labels and
// notes; these turn the short labels into Spanish, and anything not listed
// (notes, which often carry figures) is left to the data tables, never shown
// in English.
const ES = {
  measure: {
    "embarked": "embarcadas", "annual estimate to Peru": "estimación anual de lo enviado al Perú",
    "annual estimate to Lima and ports": "estimación anual de lo enviado a Lima y otros puertos",
    "entered Lima": "entradas en Lima", "pieces counted": "piezas contadas",
    "annual estimate": "estimación anual", "official customs record": "registro oficial de aduana",
    "exported through San Carlos": "exportadas por San Carlos", "estimate": "estimación",
    "exported": "exportadas", "one ship's cargo": "la carga de un barco",
    "annual exports (1780s)": "exportación anual (década de 1780)", "sold": "vendidos",
    "shipped to Chilean ports": "embarcados a puertos chilenos",
  },
  hamNote: {
    "fragata Nuestra Señora de la Begoña": "fragata Nuestra Señora de la Begoña",
    "La Pantomima; on account of the Real Hacienda": "La Pantomima, por cuenta de la Real Hacienda",
    "decade figure, plotted at 1780": "cifra de la década, dibujada en 1780",
    "only the coastal trade": "solo el cabotaje",
  },
  pigKind: {
    "official count": "conteo oficial",
    "needed for the ham trade (estimate)": "los necesarios para el comercio de jamones (estimación)",
    "provincial estimate from tithes and reports": "estimación provincial a partir de diezmos e informes",
    "census (declared)": "censo (lo declarado)",
    "census enumerator's correction (+30%)": "corrección del propio censista",
  },
};
const es_ = (dict, s) => (s == null ? "" : ES[dict][s] ?? "");

function drawP1() {
  const rows = D.alerce;
  const reported = rows.filter((d) => d.kind === "reported");
  const recorded = rows.filter((d) => d.kind === "recorded");
  const y1789 = rows.filter((d) => d.year === 1789).map((d) => d.boards);
  const lastYear = d3.max(rows, (d) => d.year);
  const [saidMoraleda, inTheBooks] = isNarrow("p1-alerce") ? ["(Moraleda)", "(la Caja)"]
    : ["según Moraleda", "en los libros de la Caja"];
  const labelText = (d) => d.year === 1789
    ? `${fmt(d.boards)} ${d.kind === "reported" ? saidMoraleda : inTheBooks}`
    : `${fmt(d.boards)} (${d.year})`;
  // Plot takes dx and textAnchor as constants, so right- and left-hand labels
  // are two marks.
  const labelRight = rows.filter((d) => [1641, 1828].includes(d.year) || d.year === 1789);
  const labelLeft = rows.filter((d) => d.year === lastYear);
  const tip = (d) => [`${d.year}: ${fmt(d.boards)} tablas`, KIND[d.kind], es_("measure", d.measure),
    `Fuente: ${d.cited_source.replace("report of", "informe de")}`].filter(Boolean).join("\n");

  const node = Plot.plot({
    width: widthOf("p1-alerce"), height: 360, marginLeft: 70, marginRight: isNarrow("p1-alerce") ? 50 : 30, style: STYLE,
    x: { domain: [1625, 1885], tickFormat: yearFmt, label: null },
    y: { type: "log", domain: [4000, 1.6e6], ticks: [1e4, 1e5, 1e6],
      tickFormat: fmt, grid: true, label: "Tablas de alerce exportadas en el año (escala log.)" },
    marks: [
      Plot.ruleX([{ x: 1789, y1: d3.min(y1789), y2: d3.max(y1789) }],
        { x: "x", y1: "y1", y2: "y2", stroke: C.muted, strokeWidth: 1.5 }),
      // The gap as a ratio, which is what a log axis shows and what few
      // readers take from it unaided. Placed at the geometric mid-point.
      Plot.text([{ x: 1789, y: Math.sqrt(d3.min(y1789) * d3.max(y1789)) }], { x: "x", y: "y",
        dx: 10, textAnchor: "start", fill: C.ink2, fontSize: 13.5, fontStyle: "italic",
        text: () => `${fmt1(d3.max(y1789) / d3.min(y1789))} veces` }),
      Plot.dot(reported, { x: "year", y: "boards", r: 5, stroke: C.madera, strokeWidth: 2,
        fill: C.surface, title: tip, tip: true }),
      Plot.dot(recorded, { x: "year", y: "boards", r: 5, fill: C.madera, stroke: C.surface,
        strokeWidth: 2, title: tip, tip: true }),
      Plot.text(labelRight, { x: "year", y: "boards", fill: C.ink, fontSize: 13.5, text: labelText,
        dx: 10, textAnchor: "start" }),
      Plot.text(labelLeft, { x: "year", y: "boards", fill: C.ink, fontSize: 13.5, text: labelText,
        dx: -10, textAnchor: "end" }),
    ],
  });
  put("p1-alerce", [`En 1789 los libros de la Caja anotan el ${pct(d3.min(y1789) / d3.max(y1789))} de las tablas que contaba Moraleda`,
    "Tablas de alerce que salían de Chiloé, según quién contaba"], node, legend([
    { label: KIND.reported, color: C.madera, cls: "hollow" },
    { label: KIND.recorded, color: C.madera, cls: "round" },
  ]));

  // Hams: a full year's trade where the source gives one, and the partial
  // counts (one ship, only the coastal trade) hollow.
  const FULL = new Set(["annual exports (1780s)", "exported through San Carlos", "sold", "exported"]);
  const hamRows = D.hams.map((d) => ({ ...d, full: FULL.has(d.measure) }));
  const hamTip = (d) => [`${d.year}: ${fmt(d.hams)} jamones`, es_("measure", d.measure),
    es_("hamNote", d.note)].filter(Boolean).join("\n");
  const nodeH = Plot.plot({
    width: widthOf("p1-hams"), height: 210, marginLeft: 70, marginRight: 30, style: STYLE,
    x: { domain: [1625, 1885], tickFormat: yearFmt, label: null },
    y: { grid: true, tickFormat: fmt, label: "Jamones en el año",
      domain: [0, d3.max(hamRows, (d) => d.hams) * 1.2] },
    marks: [
      Plot.ruleY([0], { stroke: C.other }),
      Plot.dot(hamRows.filter((d) => !d.full), { x: "year", y: "hams", r: 4, stroke: C.jamon, strokeWidth: 2,
        fill: C.surface, title: hamTip, tip: true }),
      Plot.dot(hamRows.filter((d) => d.full), { x: "year", y: "hams", r: 5, fill: C.jamon, stroke: C.surface,
        strokeWidth: 2, title: hamTip, tip: true }),
      // Label the first, the largest and the last full year; the 1840s-60s
      // points sit too close to label each one.
      Plot.text(hamRows.filter((d, _, all) => {
        const full = all.filter((e) => e.full);
        return d.full && [d3.min(full, (e) => e.year), d3.max(full, (e) => e.year)].includes(d.year)
          || d.full && d.hams === d3.max(full, (e) => e.hams);
      }), { x: "year", y: "hams", dy: -12, fill: C.ink, text: (d) => fmt(d.hams) }),
    ],
  });
  put("p1-hams", [`El jamón, la otra moneda: hasta ${fmt(d3.max(hamRows.filter((d) => d.full), (d) => d.hams))} al año`,
    "Jamones que salían de Chiloé"], nodeH, legend([
    { label: "Comercio de todo el año", color: C.jamon, cls: "round" },
    { label: "Conteo parcial (un barco, solo cabotaje)", color: C.jamon, cls: "hollow" }]));

  // The tribute, drawn as what it was paid in.
  const boards = exchange("tributo anual por indígena", "tablas de alerce").value;
  const hams = exchange("tributo anual por indígena", "jamones").value;
  const pesos = exchange("tributo anual por indígena", "pesos").value;
  const jamonReales = exchange("jamón").value;
  const w = widthOf("p1-tribute");
  const cols = 10, bw = Math.min(14, (w - 20) / cols - 6), bh = bw * 2.6;
  const svg = d3.create("svg").attr("width", w).attr("height", 4 * (bh + 6) + 92);
  svg.append("text").attr("x", 0).attr("y", 14).attr("fill", C.ink).attr("font-size", 15)
    .text(`${boards} tablas de alerce`);
  d3.range(boards).forEach((i) => svg.append("rect")
    .attr("x", (i % cols) * (bw + 6)).attr("y", 24 + Math.floor(i / cols) * (bh + 6))
    .attr("width", bw).attr("height", bh).attr("rx", 2).attr("fill", C.madera));
  const y2 = 24 + 4 * (bh + 6) + 22;
  svg.append("text").attr("x", 0).attr("y", y2).attr("fill", C.ink).attr("font-size", 15)
    .text(`o ${hams} jamones`);
  d3.range(hams).forEach((i) => svg.append("ellipse")
    .attr("cx", 9 + i * (bw + 6) * 1.0).attr("cy", y2 + 22).attr("rx", bw * 0.55).attr("ry", bw * 0.9)
    .attr("fill", C.jamon));
  put("p1-tribute",
    `Tributo anual de un indígena en la década de 1780: ${pesos} pesos, pagados así (un jamón valía ${jamonReales} reales; una tabla, 1)`,
    svg.node());

  // Boards into trees, for the latest year on record.
  const last = recorded.reduce((a, b) => (b.year > a.year ? b : a));
  const perTreeHigh = +String(exchange("tablas por alerce").value).split("-").pop();
  const perTreeLow = +exchange("tablas por alerce (conservador)").value;
  $("p1-trees").innerHTML =
    `<div class="big">${fmt(Math.round(last.boards / perTreeHigh))}–${fmt(Math.round(last.boards / perTreeLow))}</div>` +
    `<p>alerces talados para las tablas de ${last.year}, a ${perTreeLow}–${perTreeHigh} tablas por árbol.</p>`;

  tables("p1-table", [["Tablas de alerce", rows, [
    { key: "year", label: "Año" },
    { key: "boards", label: "Tablas", num: true, fmt },
    { key: (d) => KIND[d.kind], label: "Tipo" },
    { key: "measure", label: "Qué mide" },
    { key: "cited_source", label: "Fuente original" },
  ]], ["Jamones", D.hams, [
    { key: "year", label: "Año" }, { key: "hams", label: "Jamones", num: true, fmt },
    { key: "measure", label: "Qué mide" }, { key: "destination", label: "Destino" }, { key: "note", label: "Nota" },
  ]]]);
}

/* ---------------------------------------------------------------- panel 2 */

// The money from outside in the colour of the State, the tribute in the ink
// of the people who paid it, the rest grey. Stack order = this order, the one
// the validator passes for neighbours.
const CAJA_GROUPS = [
  ["Transferencias (situado y otras cajas)", C.estado],
  ["Comercio (almojarifazgo y alcabalas)", C.other],
  ["Tributo indígena", C.gente],
  ["Otros ingresos", C.greyLight],
];

function drawP2() {
  // Years inside the span with no account in the series: a blank there would
  // read as no income, so they get a band of their own.
  const cajaYears = new Set(D.caja.map((d) => d.year));
  const [cajaFrom, cajaTo] = d3.extent(cajaYears);
  const noAccount = d3.range(cajaFrom, cajaTo + 1).filter((y) => !cajaYears.has(y));
  const runs = [];
  for (const y of noAccount) {
    const last = runs.at(-1);
    if (last && last.to === y - 1) last.to = y;
    else runs.push({ from: y, to: y });
  }
  // A run gets a label only where it is wide enough to hold one (about 64 px
  // at this size); on a phone the legend alone explains the bands.
  const cajaW = widthOf("p2-caja");
  const pxPerYear = (cajaW - 70 - 20) / (cajaTo - cajaFrom + 2);
  const NO_ACCOUNT = "Año sin cuenta en la serie";
  const node = Plot.plot({
    width: cajaW, height: 288, marginTop: 28, marginLeft: 70, marginRight: 20, style: STYLE,
    x: { domain: [cajaFrom - 0.5, cajaTo + 1.5], tickFormat: yearFmt, label: null },
    y: { grid: true, tickFormat: fmt, label: "Ingresos del año (pesos de a ocho)" },
    color: { domain: CAJA_GROUPS.map((g) => g[0]), range: CAJA_GROUPS.map((g) => g[1]) },
    marks: [
      Plot.rect(noAccount, { x1: (y) => y, x2: (y) => y + 1, fill: C.band, insetLeft: 1, insetRight: 1,
        title: (y) => `${y}: ${NO_ACCOUNT.toLowerCase()}`, tip: true }),
      Plot.text(runs.filter((r) => (r.to - r.from + 1) * pxPerYear >= 64), { x: (r) => (r.from + r.to + 1) / 2,
        text: () => "sin cuenta", frameAnchor: "top", dy: 6, fill: C.ink2 }),
      Plot.rectY(D.caja, { x: "year", interval: 1, y: "pesos", fill: "group",
        order: CAJA_GROUPS.map((g) => g[0]), insetLeft: 1, insetRight: 1,
        title: (d) => `${d.year} · ${d.group}\n${fmt(d.pesos)} pesos`, tip: true }),
      Plot.ruleY([0], { stroke: C.other }),
    ],
  });
  put("p2-caja", [`La plata llegaba de afuera: en la mitad de los años, más del ${pct(d3.median(D.outside_share.filter((d) => d.period === "Colonia"), (d) => d.share))} de los ingresos`,
    `Ingresos de la Caja Real de San Carlos de Chiloé, ${cajaFrom}–${cajaTo}`], node,
    legend([...CAJA_GROUPS.map(([label, color]) => ({ label, color })),
      { label: NO_ACCOUNT, color: C.band, cls: "band" }]));

  // The Caja as a flow: where the money came from, into the Caja, and what it
  // was spent on, 1782-1817 totals on one scale. Sources and uses meet only in
  // the Caja: the accounts do not pair an income with an outgoing, so no
  // ribbon goes straight from one to the other.
  const out = d3.sort(D.caja_out, (d) => -d.pesos);
  const outTotal = d3.sum(out, (d) => d.pesos);
  const ins = CAJA_GROUPS.map(([g, c]) => ({ group: g, colour: c,
    pesos: d3.sum(D.caja.filter((d) => d.group === g), (d) => d.pesos) })).filter((d) => d.pesos > 0);
  const inTotal = d3.sum(ins, (d) => d.pesos);
  const outs = out.filter((d) => d.pesos > 0).map((d) => ({ ...d,
    colour: d.group === "Tropa y defensa" ? C.estado : C.other }));
  {
    const W = widthOf("p2-out"), narrow = W < 520;
    // On a phone the labels go inside, next to their bar, with short names.
    const labelW = narrow ? 0 : 170, nodeW = 12, gap = 8, H = 300;
    const k = (H - gap * (Math.max(ins.length, outs.length) - 1)) / Math.max(inTotal, outTotal);
    const xL = labelW, xR = W - labelW - nodeW, xC = (W - nodeW) / 2;
    const stack = (rows) => { let y = 0; return rows.map((d) => { const h = d.pesos * k, r = { ...d, y0: y, y1: y + h };
      y += h + gap; return r; }); };
    const L = stack(ins), R = stack(outs);
    const cH = Math.max(inTotal, outTotal) * k, cY = (H - cH) / 2;
    const svg = d3.create("svg").attr("width", W).attr("height", H + 20).attr("role", "img")
      .attr("aria-label", "Flujo de la Caja Real: de dónde venía la plata y en qué se gastaba");
    const ribbon = (xa, ya0, ya1, xb, yb0, yb1) => {
      const m = (xa + xb) / 2;
      return `M${xa},${ya0}C${m},${ya0} ${m},${yb0} ${xb},${yb0}L${xb},${yb1}C${m},${yb1} ${m},${ya1} ${xa},${ya1}Z`;
    };
    let cin = cY, cout = cY;
    for (const d of L) {
      const h = d.y1 - d.y0;
      svg.append("path").attr("d", ribbon(xL + nodeW, d.y0, d.y1, xC, cin, cin + h))
        .attr("fill", d.colour).attr("fill-opacity", 0.35)
        .append("title").text(`${d.group}: ${fmt(d.pesos)} pesos, ${pct(d.pesos / inTotal)} de lo que entró`);
      cin += h;
    }
    for (const d of R) {
      const h = d.y1 - d.y0;
      svg.append("path").attr("d", ribbon(xC + nodeW, cout, cout + h, xR, d.y0, d.y1))
        .attr("fill", d.colour).attr("fill-opacity", 0.35)
        .append("title").text(`${d.group}: ${fmt(d.pesos)} pesos, ${pct(d.pesos / outTotal)} de lo que salió`);
      cout += h;
    }
    const nodes = [...L.map((d) => ({ ...d, x: xL })), ...R.map((d) => ({ ...d, x: xR }))];
    svg.append("g").selectAll("rect").data(nodes).join("rect")
      .attr("x", (d) => d.x).attr("y", (d) => d.y0).attr("width", nodeW)
      .attr("height", (d) => Math.max(1, d.y1 - d.y0)).attr("fill", (d) => d.colour);
    svg.append("rect").attr("x", xC).attr("y", cY).attr("width", nodeW).attr("height", cH).attr("fill", C.ink);
    const lab = svg.append("g").attr("font-size", narrow ? 12.5 : 13.5).attr("fill", C.ink)
      .attr("stroke", C.surface).attr("stroke-width", narrow ? 3 : 0).attr("paint-order", "stroke");
    const SHORT = { "Enviado a Lima o España": "A Lima o España", "Situado sin desglose": "Situado s/ desglose",
      "Tropa y defensa": "Tropa" };
    const short = (g) => (narrow ? SHORT[g] ?? g : g).replace(/ \(.*\)$/, "");
    for (const d of L) lab.append("text").attr("x", narrow ? xL + nodeW + 4 : xL - 6).attr("y", (d.y0 + d.y1) / 2 + 4)
      .attr("text-anchor", narrow ? "start" : "end").text(`${short(d.group)} ${pct(d.pesos / inTotal)}`);
    for (const d of R) lab.append("text").attr("x", narrow ? xR - 4 : xR + nodeW + 6).attr("y", (d.y0 + d.y1) / 2 + 4)
      .attr("text-anchor", narrow ? "end" : "start").text(`${short(d.group)} ${pct(d.pesos / outTotal)}`);
    lab.append("text").attr("x", xC + nodeW / 2).attr("y", H + 12).attr("text-anchor", "middle")
      .attr("font-weight", 600).text("Caja");
    const tropa = outs.find((d) => d.group === "Tropa y defensa");
    const outside = ins.find((d) => d.group.startsWith("Transferencias"));
    put("p2-out", [`${pct(outside.pesos / inTotal)} entraba desde afuera y ${pct(tropa.pesos / outTotal)} se iba en la tropa`,
      `La Caja como flujo: de dónde venía la plata y en qué se gastaba, 1782–1817 (sin depósitos)`], svg.node());
    const note = document.createElement("p");
    note.className = "note";
    note.textContent = `Entraron ${fmt(inTotal)} pesos y salieron ${fmt(outTotal)}. La cuenta no dice qué ` +
      "ingreso pagó qué gasto: la plata se juntaba en la Caja y de ahí salía.";
    $("p2-out").append(note);
  }

  // The Republic's budget for the province, four groups of ministries.
  // The two ends of the story in the State's blue, dark for the troops (the
  // thread from the situado) and light for the schools; worship and the
  // catch-all in grey.
  const BUDGET = [
    ["Guerra y Marina", C.estado],
    ["Culto", C.greyMid],
    ["Instrucción Pública", C.estadoClaro],
    ["Interior, Hacienda y Justicia", C.greyLight],
  ];
  // Stack order: a normalized stack aligns its bottom and its top edge, so the
  // two ends of the story sit there (war at the bottom, schools at the top).
  // The two greys go between, split so that no neighbours are close in tone
  // (validated in this order).
  const STACK = ["Guerra y Marina", "Interior, Hacienda y Justicia", "Culto", "Instrucción Pública"];
  const bud = D.budget_republic.map((d) => ({ ...d,
    group: ["Guerra y Marina", "Culto", "Instrucción Pública"].includes(d.section) ? d.section
      : "Interior, Hacienda y Justicia" }));
  const node3 = Plot.plot({
    width: widthOf("p2-budget"), height: 250, marginTop: 30, marginLeft: 50, style: STYLE,
    x: { type: "band", label: null, padding: 0.15,
      tickFormat: (y, i) => (isNarrow("p2-budget") && i % 2 ? "" : yearFmt(y)) },
    y: { tickFormat: pct, grid: true, label: "Parte del presupuesto para Chiloé" },
    color: { domain: BUDGET.map((b) => b[0]), range: BUDGET.map((b) => b[1]) },
    marks: [
      Plot.barY(bud, { x: "year", y: "pesos", fill: "group", offset: "normalize",
        order: withBase(STACK, PICK.budgetBase),
        title: (d) => `${d.year} · ${d.section}: ${fmt(d.pesos)} pesos`, tip: true }),
    ],
  });
  const budYears = d3.extent(bud, (d) => d.year);
  const budShare = (g, y) => d3.sum(bud.filter((d) => d.group === g && d.year === y), (d) => d.pesos) /
    d3.sum(bud.filter((d) => d.year === y), (d) => d.pesos);
  put("p2-budget", [`Del soldado a la escuela: Guerra y Marina baja de ${pct(budShare("Guerra y Marina", budYears[0]))} a ` +
    `${pct(budShare("Guerra y Marina", budYears[1]))}; Instrucción Pública sube de ${pct(budShare("Instrucción Pública", budYears[0]))} ` +
    `a ${pct(budShare("Instrucción Pública", budYears[1]))}`,
    `Presupuesto de la República para la provincia, ${budYears[0]}–${budYears[1]}`], node3,
    baseLegend(BUDGET.map(([label, color]) => ({ label, color })), withBase(STACK, PICK.budgetBase)[0],
      (g) => { PICK.budgetBase = g; drawP2(); }));

  tables("p2-table", [
    ["Caja Real, en qué se gastaba", out, [
      { key: "group", label: "Destino" }, { key: "pesos", label: "Pesos 1782–1817", num: true, fmt }]],
    ["Presupuesto de la provincia por ministerio", D.budget_republic, [
      { key: "year", label: "Año" }, { key: "section", label: "Ministerio" },
      { key: "pesos", label: "Pesos", num: true, fmt }]],
    ["Caja Real, ingresos agrupados", D.caja, [
      { key: "year", label: "Año" }, { key: "group", label: "Grupo" },
      { key: "pesos", label: "Pesos", num: true, fmt }]],
    ["Tesorería de Chiloé, 1832–1848", D.treasury_republic, [
      { key: "year", label: "Año" }, { key: "item", label: "Rubro" },
      { key: "pesos", label: "Pesos", num: true, fmt },
      { key: "share_printed", label: "% impreso", num: true }, { key: "note", label: "Nota" }]],
  ]);
}

/* ---------------------------------------------------------------- panel 3 */

// Isotype rows: one icon per `per` units, rounded. The icons are drawn here,
// not emoji, so they print the same everywhere and take the colour of what
// they count: crops and apple trees the green of crops, pigs the brown of the
// hams; sheep and cattle have no colour of their own on the sheet, so grey.
// Silhouettes on a 20 x 20 grid, filled with currentColor; holes are evenodd.
const ICON_SHAPES = {
  papa: '<path fill-rule="evenodd" d="M2.5 11.5C2.5 7 5.5 4 10 4s7.5 2.5 7.5 6.5S14.5 16 10 16 2.5 15 2.5 11.5z' +
    'M7 8.5a1 1 0 1 0 .01 0zM12.5 11a1 1 0 1 0 .01 0zM9 13a.8.8 0 1 0 .01 0z"/>',
  trigo: '<rect x="9.4" y="9" width="1.2" height="10.5" rx=".6"/>' +
    '<ellipse cx="10" cy="2.6" rx="1.4" ry="2.2"/>' +
    [4.8, 7.6, 10.4].map((y) => `<ellipse cx="8.2" cy="${y}" rx="1.5" ry="2.5" transform="rotate(-28 8.2 ${y})"/>` +
      `<ellipse cx="11.8" cy="${y}" rx="1.5" ry="2.5" transform="rotate(28 11.8 ${y})"/>`).join(""),
  cebada: '<rect x="9.4" y="9" width="1.2" height="10.5" rx=".6"/>' +
    '<g stroke="currentColor" stroke-width=".7" stroke-linecap="round" fill="none">' +
    '<path d="M10 2V.3M7.4 4.3 5.6 1M12.6 4.3 14.4 1M7.2 7.3 4.4 4.6M12.8 7.3l2.8-2.7"/></g>' +
    '<ellipse cx="10" cy="3" rx="1.4" ry="2"/>' +
    [5.2, 8.2, 11].map((y) => `<ellipse cx="8.3" cy="${y}" rx="1.4" ry="2.2" transform="rotate(-28 8.3 ${y})"/>` +
      `<ellipse cx="11.7" cy="${y}" rx="1.4" ry="2.2" transform="rotate(28 11.7 ${y})"/>`).join(""),
  manzano: '<path fill-rule="evenodd" d="M10 1.5a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13z' +
    'M7.5 6a1.1 1.1 0 1 0 .01 0zM12.5 9a1.1 1.1 0 1 0 .01 0zM8.8 11.2a1 1 0 1 0 .01 0z"/>' +
    '<rect x="9" y="13" width="2" height="6" rx=".6"/>',
  oveja: '<circle cx="8" cy="9.5" r="3.4"/><circle cx="11.5" cy="8.6" r="3.6"/><circle cx="14.6" cy="10.4" r="3"/>' +
    '<circle cx="10.6" cy="12" r="3.2"/><ellipse cx="4.2" cy="8.6" rx="2.2" ry="2.7"/>' +
    '<rect x="7.4" y="13" width="1.3" height="5.5" rx=".6"/><rect x="13.2" y="13" width="1.3" height="5.5" rx=".6"/>',
  cerdo: '<ellipse cx="11" cy="10.5" rx="7" ry="4.8"/><rect x="2" y="8.6" width="3" height="3.6" rx="1"/>' +
    '<path d="M5.4 4.6 8.6 7 5 8.2z"/>' +
    '<rect x="6.6" y="13.5" width="1.6" height="4.5" rx=".6"/><rect x="13.6" y="13.5" width="1.6" height="4.5" rx=".6"/>' +
    '<path d="M17.8 9.4c1.4-.4 1.6-2 .5-2.3" stroke="currentColor" stroke-width=".9" fill="none" stroke-linecap="round"/>',
  vacuno: '<rect x="5" y="6.8" width="12.5" height="7.2" rx="2.2"/><rect x="1.4" y="5" width="4.6" height="5.4" rx="1.6"/>' +
    '<path d="M1.6 5.4.6 3M5.6 5.4l1-2.4" stroke="currentColor" stroke-width="1" stroke-linecap="round"/>' +
    '<rect x="6" y="13" width="1.4" height="5.5" rx=".6"/><rect x="8.6" y="13" width="1.4" height="5.5" rx=".6"/>' +
    '<rect x="13.4" y="13" width="1.4" height="5.5" rx=".6"/><rect x="15.8" y="13" width="1.4" height="5.5" rx=".6"/>' +
    '<path d="M17.4 8c1.2 1 1.4 3.4 1 5.4" stroke="currentColor" stroke-width=".8" fill="none" stroke-linecap="round"/>',
};
// One hidden sprite; each icon is a <use> of its symbol.
document.body.insertAdjacentHTML("afterbegin",
  '<svg width="0" height="0" style="position:absolute" aria-hidden="true">' +
  Object.entries(ICON_SHAPES).map(([id, body]) => `<symbol id="ic-${id}" viewBox="0 0 20 20">${body}</symbol>`).join("") +
  "</svg>");
const iconSvg = (id) => `<svg class="ic" viewBox="0 0 20 20"><use href="#ic-${id}"/></svg>`;

const CROPS = [
  { item: "papas", label: "Papas", icon: "papa", color: C.vegetal },
  { item: "trigo", label: "Trigo", icon: "trigo", color: C.vegetal },
  { item: "cebada", label: "Cebada", icon: "cebada", color: C.vegetal },
];
const HERDS = [
  { item: "ganado lanar", label: "Ovejas", icon: "oveja", color: C.greyMid },
  { item: "ganado de cerdo", label: "Cerdos", icon: "cerdo", color: C.jamon },
  { item: "ganado vacuno", label: "Vacunos", icon: "vacuno", color: C.greyMid },
];
const TREES = [{ item: "manzanos", label: "Manzanos", icon: "manzano", color: C.vegetal }];

function isotype(box, title, rows, spec, per, unit, aside = "") {
  const block = document.createElement("div");
  const h = document.createElement("p");
  h.className = "block-title";
  h.textContent = title;
  const key = document.createElement("p");
  key.className = "key";
  key.textContent = `cada ícono = ${fmt(per)} ${unit}` + (aside ? ` · ${aside}` : "");
  block.append(h, key);
  for (const s of spec) {
    const d = rows.find((r) => r.item === s.item);
    if (!d) continue;
    const row = document.createElement("div");
    row.className = "row";
    const q = `${d.approx ? "≈ " : ""}${fmt(Math.round(d.quantity))}`;
    row.title = `${s.label}: ${q} ${d.unit}`;
    // The asterisk is the footnote under panel 3: barley and pigs share a figure.
    const star = /same figure/.test(d.note ?? "") ? " *" : "";
    row.innerHTML = `<div class="row-head"><b>${s.label}${star}</b> · ${q}</div>` +
      `<div class="icons" aria-hidden="true" style="color: ${s.color}">` +
      `${iconSvg(s.icon).repeat(Math.max(1, Math.round(d.quantity / per)))}</div>`;
    block.append(row);
  }
  box.append(block);
}

// The harvest in whichever unit the switch says. Redrawn alone on a switch.
function drawCrops() {
  const box = $("p3-crops");
  box.replaceChildren(unitSwitch());
  const rows = D.production_1828.filter((d) => CROPS.some((c) => c.item === d.item))
    .map((d) => ({ ...d, quantity: inUnit(d.item, d.quantity), unit, approx: approx(d.item) }));
  isotype(box, "Cosecha de 1828", rows, CROPS, ICON_PER[unit], unit, unitNote());
  isotype(box, "Árboles", D.production_1828, TREES, 1000, "árboles");
}
UNIT_VIEWS.push(drawCrops);

// Where the people of the 1829 count lived: each partido as a circle of area
// proportional to its people, on Moraleda's chart, at its head town. Panel 3
// is the province as it was counted, so the two mainland partidos (Calbuco,
// Maullín) are in, with a dashed edge: the province was wider than the
// archipelago.
function drawPartidos() {
  const box = $("p3-map");
  const P = D.partidos_map?.filter((d) => d.x != null);
  if (!D.chart_1796 || !P?.length) { box.replaceChildren(); return; }
  const { svg, W, H } = chartBase("p3-map", "Habitantes por partido en 1829 sobre la carta de Moraleda de 1796");
  const rad = d3.scaleSqrt().domain([0, d3.max(P, (d) => d.total)]).range([0, W / 15]);
  const g = svg.append("g");
  for (const d of d3.sort(P, (d) => -d.total)) {
    const cx = d.x * W, cy = d.y * H, r = rad(d.total);
    g.append("circle").attr("cx", cx).attr("cy", cy).attr("r", r)
      .attr("fill", C.gente).attr("fill-opacity", 0.32).attr("stroke", C.gente).attr("stroke-width", 1.4)
      .attr("stroke-dasharray", d.on_island ? null : "4 3")
      .append("title").text(`${d.partido.replace("Maullin", "Maullín")}: ${fmt(d.total)} habitantes` +
        (d.on_island ? "" : " (partido del continente)"));
  }
  // Labels on top of every circle, with a paper-coloured halo so they read
  // over the chart's own lettering.
  const t = svg.append("g").attr("font-size", 13.5).attr("fill", C.ink)
    .attr("stroke", C.surface).attr("stroke-width", 3).attr("paint-order", "stroke");
  // Each label tries the right of its circle, then the left, then below and
  // above, and takes the first box that touches no other circle or label.
  const circles = P.map((d) => ({ cx: d.x * W, cy: d.y * H, r: rad(d.total) }));
  const placed = [];
  const hits = (b) => placed.some((p) => b.x0 < p.x1 && b.x1 > p.x0 && b.y0 < p.y1 && b.y1 > p.y0) ||
    circles.some((c) => {
      const nx = Math.max(b.x0, Math.min(c.cx, b.x1)), ny = Math.max(b.y0, Math.min(c.cy, b.y1));
      return Math.hypot(nx - c.cx, ny - c.cy) < c.r - 1;
    });
  for (const [i, d] of P.entries()) {
    const { cx, cy, r } = circles[i];
    const name = d.partido.replace("Maullin", "Maullín"), num = fmt(d.total);
    const w = (name.length + num.length + 1) * 6.4, h = 13;
    const options = [
      { x: cx + r + 3, y: cy + 4, anchor: "start" },
      { x: cx - r - 3, y: cy + 4, anchor: "end" },
      { x: cx, y: cy + r + 13, anchor: "middle" },
      { x: cx, y: cy - r - 5, anchor: "middle" },
    ].map((o) => {
      const x0 = o.anchor === "start" ? o.x : o.anchor === "end" ? o.x - w : o.x - w / 2;
      return { ...o, box: { x0, x1: x0 + w, y0: o.y - h + 3, y1: o.y + 3 } };
    });
    // A label may cover its own circle's edge, not other circles.
    const own = circles[i];
    circles.splice(i, 1, { cx: -1e6, cy: -1e6, r: 0 });
    const best = options.find((o) => !hits(o.box) && o.box.x0 >= 0 && o.box.x1 <= W) ?? options[0];
    circles.splice(i, 1, own);
    placed.push(best.box);
    const text = t.append("text").attr("x", best.x).attr("y", best.y).attr("text-anchor", best.anchor);
    text.append("tspan").attr("font-weight", 600).text(name);
    text.append("tspan").text(` ${num}`);
  }
  const note = document.createElement("p");
  note.className = "note";
  const island = P.filter((d) => d.on_island);
  note.textContent = `${fmt(d3.sum(P, (d) => d.total))} personas en los ${P.length} partidos de la ` +
    `provincia según el padrón de 1829; ${fmt(d3.sum(island, (d) => d.total))} en los ${island.length} ` +
    "del archipiélago. Sobre la carta de Moraleda de 1796; el área de cada círculo es proporcional a la " +
    "gente. Cada círculo va en el pueblo cabecera: en Maullín y Calbuco, el fuerte que dibujó Moraleda; " +
    "en Quenao, la punta que lleva su nombre; en los demás, la posición de hoy llevada a la carta.";
  const top3 = d3.sort(P, (d) => -d.total).slice(0, 3).map((d) => d.partido.replace("Maullin", "Maullín"));
  put("p3-map", [`${top3.slice(0, -1).join(", ")} y ${top3.at(-1)}: los partidos más poblados`,
    "Dónde vivían: los partidos en 1829, sobre la carta de Moraleda"], svg.node(), legend([
    { label: "Partido del archipiélago", color: C.gente, cls: "hollow" },
    { label: "Partido del continente (Calbuco, Maullín)", color: C.gente, cls: "dashed" }]));
  box.append(note);
}

function drawP3() {
  drawPartidos();
  const ex = D.exports_1828;
  const people = d3.sum(D.partidos_1829, (d) => d.total);
  const boards = ex.find((d) => d.item === "tablas de alerce");
  const hams = ex.find((d) => d.item === "jamones");
  $("p3-hero").innerHTML =
    `<div class="big">${fmt(boards.quantity)}</div><p>tablas de alerce salieron por San Carlos en 1828: ` +
    `${fmt1(boards.quantity / people)} por habitante.</p>` +
    `<div class="big">${fmt(hams.quantity)}</div><p>jamones, el otro producto que hacía de moneda.</p>` +
    (() => {
      const k = (item) => D.king_1828.find((d) => d.item === item)?.king;
      const total = k("exportaciones 1828 (valor total)"), wood = k("exportaciones 1828 (madera)");
      return total ? `<p>Todo lo que salió ese año valía ${fmt(total)} pesos; ${pct(wood / total)} era madera ` +
        `(${fmt(k("barcos con bandera nacional") + k("barcos con bandera extranjera"))} barcos).</p>` : "";
    })();
  const rest = ex.filter((d) => d !== boards && d !== hams).sort((a, b) => d3.ascending(a.category, b.category));
  const box = $("p3-exports");
  box.replaceChildren();
  const h = document.createElement("p");
  h.className = "block-title";
  h.textContent = "Lo demás que salió por el puerto";
  // Short Spanish notes for the two items whose reading is in doubt; the
  // full reasoning is in the CSV note.
  const DOUBT = { "¿peones?": "palabra ilegible en el manuscrito", rigas: "¿vigas?" };
  box.append(h, table(rest, [
    { key: "item", label: "Producto" },
    { key: "quantity", label: "Cantidad", num: true, fmt },
    { key: "unit", label: "Unidad" },
    { key: (d) => DOUBT[d.item] ?? "", label: "" }]));

  drawCrops();
  $("p3-herds").replaceChildren();
  isotype($("p3-herds"), "Ganado en 1828", D.production_1828, HERDS, 1000, "cabezas");

  // The pyramid in the register's own two boxes, coloured the way a register
  // with two boxes would want: celeste and rosado, on purpose and outside the
  // map palette (see --padron-* in style.css). Counts per year of age, since
  // the bands are 7 to 20 years wide; the open 70+ band is drawn to 85.
  const OPEN_TO = 85;
  const ages = D.ages_1829.map((d) => {
    const to = d.age_to ?? OPEN_TO;
    const span = to - d.age_from;
    return { ...d, to, open: d.age_to == null, men_y: d.men / span, women_y: d.women / span };
  });
  const SEX = [["Hombres", C.padronH], ["Mujeres", C.padronM]];
  const bars = ages.flatMap((d) => [
    { sex: "Hombres", x1: -d.men_y, x2: 0, y1: d.age_from, y2: d.to, n: d.men, d },
    { sex: "Mujeres", x1: 0, x2: d.women_y, y1: d.age_from, y2: d.to, n: d.women, d }]);
  const reach = d3.max(ages, (d) => Math.max(d.men_y, d.women_y));
  const node = Plot.plot({
    width: widthOf("p3-ages"), height: 332, marginBottom: 42, marginLeft: 40, marginTop: 26, style: STYLE,
    x: { domain: [-reach, reach], tickFormat: (v) => fmt(Math.abs(v)), label: "personas por año de edad",
      grid: true },
    y: { domain: [0, OPEN_TO], label: null, ticks: [0, 7, 15, 25, 35, 50, 70] },
    color: { domain: SEX.map((s) => s[0]), range: SEX.map((s) => s[1]) },
    marks: [
      Plot.rect(bars, { x1: "x1", x2: "x2", y1: "y1", y2: "y2", fill: "sex", insetTop: 1, insetBottom: 1,
        title: (b) => `${b.sex}, ${b.d.age_from}${b.d.open ? " y más" : "–" + b.d.age_to} años: ${fmt(b.n)}`,
        tip: true }),
      Plot.ruleX([0], { stroke: C.surface, strokeWidth: 2 }),
      // Direct labels: the two colours are pale, so the words carry identity.
      Plot.text(["Hombres"], { x: -reach, y: OPEN_TO, text: (t) => t, dy: -14, fill: C.ink, textAnchor: "start" }),
      Plot.text(["Mujeres"], { x: reach, y: OPEN_TO, text: (t) => t, dy: -14, fill: C.ink, textAnchor: "end" }),
    ],
  });
  // The ages come only as a province total, so this one figure keeps the
  // mainland partidos; the title says so.
  // The register had two boxes per age band and nothing else. What its
  // imbalance between 15 and 50 says is who was away, not who people were.
  const working = D.ages_1829.filter((d) => d.age_from >= 15 && d.age_to != null && d.age_to <= 50);
  const ratio = d3.sum(working, (d) => d.women) / d3.sum(working, (d) => d.men) * 100;
  put("p3-ages", [`Faltaban hombres: ${Math.round(ratio)} mujeres por cada 100 entre los 15 y los 50 años`,
    "Población por edad y sexo, febrero de 1829 (toda la provincia, con Calbuco y Maullín)"], node);
  $("p3-ages-note").textContent =
    `El padrón tenía dos casillas por edad, así que va en celeste y rosado, como le habría gustado. ` +
    `Entre los 15 y los 50 años anota ${Math.round(ratio)} mujeres por cada 100 hombres: faltaban los ` +
    `que estaban en la cordillera haciendo tablas, embarcados o en la tropa. El campo lo sostenían ` +
    `quienes se quedaban.`;

  tables("p3-table", [
    ["Población por partido (totales tal como están impresos)", D.partidos_1829, [
      { key: "partido", label: "Partido" }, { key: "men", label: "Hombres", num: true, fmt },
      { key: "women", label: "Mujeres", num: true, fmt }, { key: "total", label: "Total impreso", num: true, fmt },
      { key: (d) => (d.on_island ? "isla" : "continente"), label: "Dónde" }]],
    ["Población por edad", D.ages_1829, [
      { key: (d) => `${d.age_from}${d.age_to == null ? " y más" : "–" + d.age_to}`, label: "Edad" },
      { key: "men", label: "Hombres", num: true, fmt }, { key: "women", label: "Mujeres", num: true, fmt }]],
    ["Producción 1828", D.production_1828, [
      { key: "item", label: "Producto" }, { key: "quantity", label: "Cantidad", num: true, fmt },
      { key: "unit", label: "Unidad" }, { key: "note", label: "Nota" }]],
  ]);
}

/* ---------------------------------------------------------------- panel 4 */

function drawP4() {
  const P = D.population;
  // The line is the islands alone, one figure a year, chosen in
  // scripts/04_sketch_data.py (island_series): the island-only row where there
  // is one, the province as counted where it was already the archipelago, and
  // a projection where the only census figure still held mainland ground
  // (before 1861, and 1960). Everything else is grey: the wider counts, the
  // stray 1859 figure and the other non-census counts.
  const main = D.population_series;
  const asideRows = D.population_aside;
  const projected = (d) => d.basis === "projected";
  // The scope strings of population_chiloe.csv are English working notes;
  // the tooltips say the same in Spanish. The full notes are in the table.
  const SCOPE_ES = [
    [/^indigenous population of the archipelago/, "solo población indígena del archipiélago"],
    [/^indigenous population/, "solo población indígena"],
    [/^total \(indigenous \+ mestizo\)/, "total (indígenas y mestizos)"],
    [/^archipelago$/, "archipiélago"],
    [/^province \(10 partidos, 82 capillas\)/, "provincia (10 partidos, 82 capillas)"],
    [/^total$/, "total"],
    [/^province incl\. mainland partidos/, "provincia con los partidos del continente (Calbuco y Maullín)"],
    [/^island partidos only/, "solo los partidos de las islas"],
    [/^province after the 1928 reform/, "provincia tras la reforma de 1928, con Llanquihue (Puerto Montt)"],
    [/^island departments only/, "solo los departamentos de las islas"],
    [/^island comunas only/, "solo las comunas de las islas"],
    [/incl\. mainland comuna Yelcho/, "provincia con la comuna continental de Yelcho y las Guaitecas"],
    [/probably still with the mainland/, "provincia sin detalle por comuna, probablemente aún con Yelcho y las Guaitecas"],
    [/^province \(Ancud \+ Castro \+ Quinchao departments\)$/, "provincia (departamentos de Ancud, Castro y Quinchao)"],
    [/^province \(10 comunas\)/, "provincia (las 10 comunas de hoy)"],
    [/^province$/, "provincia"],
    [/scope unclear/, "Chiloé (territorio incierto)"],
  ];
  const scopeEs = (s) => SCOPE_ES.find(([re]) => re.test(s))?.[1] ?? "";
  const KIND_ES = { census: "Censo", estimate: "Estimación de historiadores", other: "Otra cifra" };
  const tip = (d) => projected(d)
    ? `${d.year}: ${fmt(d.population)} en las islas (proyección)\nprovincia con continente ${fmt(d.province)} × ` +
      `${pct(d.share)}, la parte de las islas en ${d.share_year}`
    : `${d.year}: ${fmt(d.population)} habitantes\n${KIND_ES[d.kind] ?? ""}` +
      (scopeEs(d.scope) ? ` · ${scopeEs(d.scope)}` : "");
  // A line between two points says they are one series. It is drawn solid
  // only from census to census, dashed where either end is a historian's
  // estimate, and not at all where the count switches from the indigenous
  // population alone to everyone.
  const indigenousOnly = (d) => d.scope.startsWith("indigenous");
  const links = d3.pairs(d3.sort(main, (d) => d.year))
    .filter(([a, b]) => indigenousOnly(a) === indigenousOnly(b))
    .map(([a, b]) => ({ x1: a.year, y1: a.population, x2: b.year, y2: b.population,
      solid: a.kind === "census" && b.kind === "census" && !projected(a) && !projected(b),
      indigenous: indigenousOnly(a) }));
  const linkOpts = { x1: "x1", y1: "y1", x2: "x2", y2: "y2", stroke: C.gente, strokeWidth: 2 };

  const popLabel = (years, opts) => Plot.text(main.filter((d) => years.includes(d.year)), {
    ...HALO, x: "year", y: "population", fill: C.ink, text: (d) => `${fmt(d.population)} (${d.year})`, ...opts });
  const node = Plot.plot({
    width: widthOf("p4-pop"), height: 390, marginTop: 30, marginLeft: 70, marginRight: 20, style: STYLE,
    x: { domain: [1550, 2035], tickFormat: yearFmt, label: null },
    y: { domain: [0, 200000], grid: true, tickFormat: fmt, label: "Habitantes" },
    marks: [
      Plot.link(links.filter((l) => l.solid), linkOpts),
      Plot.link(links.filter((l) => !l.solid), { ...linkOpts, strokeDasharray: "5,4" }),
      // Over the lines and under the points, so a halo never hides a figure.
      popLabel([1684], { dy: -20 }),
      popLabel(isNarrow("p4-pop") ? [1920] : [1784, 1920], { dy: -14 }),
      popLabel(isNarrow("p4-pop") ? [] : [1970], { dx: 4, dy: 16, textAnchor: "start" }),
      Plot.dot(asideRows, { x: "year", y: "population", r: 4, fill: C.other, stroke: C.surface,
        strokeWidth: 2, title: tip, tip: true }),
      Plot.dot(main.filter((d) => !projected(d)), { x: "year", y: "population", r: 5, strokeWidth: 2,
        fill: (d) => (d.kind === "census" ? C.gente : C.surface), stroke: C.gente, title: tip, tip: true }),
      Plot.dot(main.filter(projected), { x: "year", y: "population", r: 6, symbol: "diamond",
        strokeWidth: 2, fill: C.surface, stroke: C.gente, title: tip, tip: true }),
      Plot.text(main.filter((d) => d.year === d3.min(main, (e) => e.year)), {
        x: "year", y: "population", dy: -8, dx: -4, textAnchor: "start", lineAnchor: "bottom", fill: C.ink,
        text: (d) => `${fmt(d.population)} (${d.year})` + (indigenousOnly(d) ? "\nsolo población indígena" : "") }),
      // The one grey point far off the line: say what it is.
      Plot.text(asideRows.filter((d) => d.year === 1930), {
        x: "year", y: "population", dx: -8, textAnchor: "end", fill: C.ink2,
        ...(isNarrow("p4-pop") && { lineAnchor: "bottom", dy: 2 }),
        text: (d) => `${fmt(d.population)} (${d.year}): la provincia\nincluía Puerto Montt` }),
      Plot.text(main.filter((d) => d.year === d3.max(main, (e) => e.year)), {
        x: "year", y: "population", dx: -10, textAnchor: "end", fill: C.ink,
        text: (d) => `${fmt(d.population)} (${d.year})` }),
    ],
  });
  const at = (y) => main.find((d) => d.year === y)?.population;
  put("p4-pop", [at(1930) && at(1970)
    ? `Medio siglo quieto: ${fmt(at(1930))} habitantes en las islas en 1930, ${fmt(at(1970))} en 1970`
    : "Habitantes de las islas de Chiloé", "Habitantes de las islas de Chiloé, 1567–hoy"], node, legend([
    { label: "Censo", color: C.gente, cls: "round" },
    { label: "Estimación de historiadores", color: C.gente, cls: "hollow" },
    { label: "Proyección desde la provincia", color: C.gente, cls: "diamond" },
    { label: "Con territorio continental, u otro dudoso", color: C.other, cls: "round" },
    { label: "De censo a censo", color: C.gente, cls: "line" },
    { label: "Tramo con una estimación o proyección", color: C.gente, cls: "dashed" }]));
  // Say how the projected points were made, from the data.
  const proj = main.filter(projected);
  if (proj.length) {
    const byShare = d3.groups(proj, (d) => d.share_year);
    const note = document.createElement("p");
    note.className = "note";
    note.textContent = "La línea sigue solo a las islas. Donde la única cifra es la de una provincia que " +
      "todavía tenía tierra en el continente, la parte de las islas se proyecta con la proporción del " +
      "conteo más cercano que da ambas: " + byShare.map(([y, ds]) =>
        `${ds.map((d) => d.year).join(", ")} con el ${pct(ds[0].share)} de ${y}`).join("; ") + ".";
    $("p4-pop").append(note);
  }

  // The emigration as a flow: Chiloé at the top, each destination below in its
  // north-south order, arrows as wide as the people who had gone. A sketch,
  // not a map: the order is real, the distances are not.
  const E = D.emigration.filter((d) => d.chilotes != null);
  const dests = d3.groups(E, (d) => (d.place.includes("Aysén") ? "Aysén" : "Magallanes"))
    .map(([name, rows]) => ({ name, rows, year: d3.max(rows, (d) => d.year), n: d3.sum(rows, (d) => d.chilotes) }));
  dests.sort((a, b) => (a.name === "Aysén" ? -1 : 1));
  {
    const W = widthOf("p4-emig"), H = 360, cx = Math.min(W * 0.28, 90);
    const wid = d3.scaleLinear().domain([0, d3.max(dests, (d) => d.n)]).range([0, Math.min(46, W / 7)]);
    const svg = d3.create("svg").attr("width", W).attr("height", H).attr("role", "img")
      .attr("aria-label", "Emigración de chilotes a la Patagonia, esquema");
    const top = 26, ys = dests.map((_, i) => top + 120 + i * 150);
    // The coast as a faint spine, to say "south" without drawing a map.
    svg.append("line").attr("x1", cx).attr("x2", cx).attr("y1", top).attr("y2", H - 20)
      .attr("stroke", C.grid).attr("stroke-width", 6).attr("stroke-linecap", "round");
    const t = svg.append("g").attr("font-size", 14).attr("fill", C.ink);
    svg.append("circle").attr("cx", cx).attr("cy", top).attr("r", 7).attr("fill", C.gente);
    t.append("text").attr("x", cx + 14).attr("y", top + 4).attr("font-weight", 600).text("Chiloé");
    dests.forEach((d, i) => {
      const y = ys[i], w = wid(d.n);
      svg.append("path").attr("d", `M${cx},${top + 8} C${cx + 70},${top + 40} ${cx + 70},${y - 40} ${cx},${y - 12}`)
        .attr("fill", "none").attr("stroke", C.gente).attr("stroke-opacity", 0.45).attr("stroke-width", w)
        .append("title").text(`${fmt(d.n)} chilotes en ${d.name} (${d.year})`);
      svg.append("circle").attr("cx", cx).attr("cy", y).attr("r", 6).attr("fill", C.surface)
        .attr("stroke", C.gente).attr("stroke-width", 2);
      const x = cx + 14 + Math.max(0, w / 2);
      t.append("text").attr("x", x).attr("y", y - 6).attr("font-weight", 600).text(`${d.name}, ${d.year}`);
      t.append("text").attr("x", x).attr("y", y + 10).text(`${fmt(d.n)} chilotes`);
      if (d.rows.length > 1) d.rows.forEach((r, j) => t.append("text").attr("x", x).attr("y", y + 26 + j * 14)
        .attr("fill", C.ink2).attr("font-size", 13).text(`${fmt(r.chilotes)} en ${r.place.replace(/ \(.*\)$/, "")}`)
        .append("title").text(`${fmt(r.chilotes)} en ${r.place}`));
    });
    const most = d3.greatest(dests, (d) => d.n);
    put("p4-emig", [`En ${most.year}, ${fmt(most.n)} chilotes vivían en ${most.name}`,
      "Hacia la Patagonia: esquema norte–sur, no a escala; el ancho de la flecha es la gente"], svg.node());
  }

  tables("p4-table", [["Población", P, [
    { key: "year", label: "Año" }, { key: "population", label: "Habitantes", num: true, fmt },
    { key: "scope", label: "Territorio" }, { key: "kind", label: "Tipo" }, { key: "note", label: "Nota" }]],
  ["Emigración", D.emigration, [
    { key: "year", label: "Año" }, { key: "place", label: "Lugar" },
    { key: "chilotes", label: "Chilotes", num: true, fmt },
    { key: "place_total", label: "Total del lugar", num: true, fmt }, { key: "note", label: "Nota" }]]]);
}

/* ---------------------------------------------------------------- panel 5 */

const GROUPS = [
  // Salmon is the subject of the panel and keeps the one red on the sheet;
  // algae take the green of crops; the shellfish are grey, dark and light.
  // Stack order = this order, the one the validator passes for neighbours.
  ["MOLUSCOS", "Moluscos (choritos y otros)", C.greyMid],
  ["SALMONES", "Salmones", C.salmon],
  ["ABALONES o EQUINODERMOS", "Abalones y equinodermos", C.greyLight],
  ["ALGAS", "Algas", C.vegetal],
];
const GROUP_NAME = Object.fromEntries(GROUPS.map(([k, v]) => [k, v]));
const COMUNA_NAME = {
  ANCUD: "Ancud", QUEMCHI: "Quemchi", DALCAHUE: "Dalcahue", CASTRO: "Castro",
  "CURACO DE VELEZ": "Curaco de Vélez", QUINCHAO: "Quinchao", PUQUELDON: "Puqueldón",
  CHONCHI: "Chonchi", QUEILEN: "Queilén", QUELLON: "Quellón",
};
const NORTH_TO_SOUTH = Object.values(COMUNA_NAME);

// Every granted concession on Moraleda's 1796 chart. The positions are today's,
// carried onto the chart's own drawing by scripts/lib/moraleda.py, so a dot
// sits in the channel as Moraleda drew it. Salmon is drawn last, on top.
// The 1796 chart as an SVG background, sized to the figure: full width,
// unless that makes it taller than maxH. Marks go on top in 0-1 coordinates
// of the crop (x * W, y * H).
function chartBase(id, label, maxH = 760) {
  const chart = D.chart_1796;
  let W = widthOf(id), H = W / chart.aspect;
  if (H > maxH) { H = maxH; W = H * chart.aspect; }
  const svg = d3.create("svg").attr("width", W).attr("height", H)
    .attr("viewBox", `0 0 ${W} ${H}`).attr("role", "img").attr("aria-label", label);
  svg.append("image").attr("href", new URL(chart.file, SCRIPT_URL).href)
    .attr("width", W).attr("height", H).attr("preserveAspectRatio", "none").attr("opacity", 0.85);
  return { svg, W, H };
}

function drawMap() {
  const box = $("p5-map");
  const chart = D.chart_1796;
  if (!chart || !D.concession_points) { box.replaceChildren(); return; }
  const { svg, W, H } = chartBase("p5-map", "Concesiones de acuicultura sobre la carta de Moraleda de 1796");
  const r = Math.max(1.8, W / 170);
  // Under the concessions, the people: each comuna's 2024 population as a
  // ring at its seat, area proportional to the people. Rings, not a filled
  // comuna, because it is people who are counted, not ground.
  const seats = (D.comuna_seats ?? []).map((s) => ({ ...s, ...D.comunas.find((c) => c.comuna === s.comuna) }))
    .filter((s) => s.pop_2024);
  const ring = d3.scaleSqrt().domain([0, d3.max(seats, (s) => s.pop_2024)]).range([0, W / 11]);
  const people = svg.append("g");
  for (const s of d3.sort(seats, (s) => -s.pop_2024)) {
    const on = !PICK.comuna || s.comuna === PICK.comuna;
    people.append("circle").attr("cx", s.x * W).attr("cy", s.y * H).attr("r", ring(s.pop_2024))
      .attr("fill", C.gente).attr("fill-opacity", on ? 0.1 : 0.03).attr("stroke", C.gente)
      .attr("stroke-width", 1.3).attr("stroke-opacity", on ? 0.9 : 0.25)
      .append("title").text(`${s.comuna}: ${fmt(s.pop_2024)} habitantes en 2024` +
        (s.seat !== s.comuna ? ` (cabecera en ${s.seat})` : ""));
  }
  const drawOrder = ["MOLUSCOS", "ABALONES o EQUINODERMOS", "ALGAS", "SALMONES"];
  const colour = Object.fromEntries(GROUPS.map(([k, , c]) => [k, c]));
  const pts = d3.sort(D.concession_points, (d) => drawOrder.indexOf(d.group) +
    (PICK.comuna && (COMUNA_NAME[d.comuna] ?? d.comuna) === PICK.comuna ? 10 : 0));
  svg.append("g").selectAll("circle").data(pts).join("circle")
    .attr("cx", (d) => d.x * W).attr("cy", (d) => d.y * H).attr("r", r)
    .attr("fill", (d) => colour[d.group] ?? C.other).attr("stroke", C.surface).attr("stroke-width", 0.7)
    .attr("opacity", (d) => (!PICK.comuna || (COMUNA_NAME[d.comuna] ?? d.comuna) === PICK.comuna ? 1 : 0.15))
    .append("title").text((d) => `${GROUP_NAME[d.group] ?? d.group} · ${COMUNA_NAME[d.comuna] ?? d.comuna}` +
      (d.year ? ` · otorgada en ${d.year}` : ""));
  const note = document.createElement("p");
  note.className = "note";
  note.textContent = `Cada punto es una concesión vigente, en su lugar de hoy llevado a la carta que ` +
    `José de Moraleda levantó en 1796, con ${chart.control_points} puntos de control en islas y pueblos. ` +
    `Donde la carta se aparta de la costa real, por la precisión de la época o porque el terreno cambió ` +
    `(el terremoto de 1960 hundió parte de la costa), un punto puede quedar sobre tierra.`;
  put("p5-map", ["Las concesiones llenan el mar interior; el salmón, más afuera",
    "Dónde están, sobre la carta de Moraleda (1796)"], svg.node(),
    legend([...GROUPS.map(([, label, c]) => ({ label, color: c, cls: "round" })),
      { label: "Habitantes por comuna, 2024 (área del círculo)", color: C.gente, cls: "hollow" }]));
  box.append(note);
}

// "Ver una comuna": one comuna picked in panel 5 lights up in every chart of
// the panel (map, waves, bars, population); the rest fades.
function comunaPicker() {
  const box = $("p5-pick");
  if (!box) return;
  box.replaceChildren();
  const label = document.createElement("label");
  label.textContent = "Ver una comuna: ";
  const sel = document.createElement("select");
  for (const c of ["", ...NORTH_TO_SOUTH]) {
    const o = document.createElement("option");
    o.value = c;
    o.textContent = c || "todas";
    if (c === (PICK.comuna ?? "")) o.selected = true;
    sel.append(o);
  }
  sel.addEventListener("change", () => {
    PICK.comuna = sel.value || null;
    track("comuna-pick", { comuna: sel.value || "todas" });
    drawP5();
    document.querySelector("#p5-pick select")?.focus();
  });
  label.append(sel);
  box.append(label);
}

function drawP5() {
  const rows = D.concessions.map((d) => ({ ...d, group: GROUP_NAME[d.T_GRUPOESPECIE] ?? d.T_GRUPOESPECIE,
    comuna: COMUNA_NAME[d.COMUNA] ?? d.COMUNA }));
  // One segment per year and group: stacking the comuna rows separately
  // splits each segment into slivers.
  const perYear = d3.flatRollup(rows, (v) => ({ n: d3.sum(v, (d) => d.n), ha: d3.sum(v, (d) => d.ha) }),
    (d) => d.year_granted, (d) => d.group).map(([year, group, v]) => ({ year, group, ...v }));
  const color = { domain: GROUPS.map((g) => g[1]), range: GROUPS.map((g) => g[2]) };
  // ISA was first found in 2007 (Román et al. 2015); the open crisis came at
  // the end of 2008 (Polis 2012). Grants fell in 2007 for mussels too, which
  // ISA does not infect, so the drop is not the virus alone.
  // Nine years apart: under about 740 px the full labels run into each other.
  const events = widthOf("p5-years") < 740
    ? [{ year: 2007, text: "virus ISA" }, { year: 2016, text: "\nbloom" }]  // one line each
    : [{ year: 2007, text: "aparece el virus ISA" }, { year: 2016, text: "bloom de algas" }];

  // One row per species group on a shared scale, so each wave has its own
  // baseline and its timing can be read; in a stack only the bottom layer
  // could. Rows go by the mean year of grant, oldest wave first.
  const meanYear = d3.rollup(rows, (v) => d3.sum(v, (d) => d.n * d.year_granted) / d3.sum(v, (d) => d.n),
    (d) => d.group);
  const waves = d3.sort(GROUPS.map((g) => g[1]).filter((g) => meanYear.has(g)), (g) => meanYear.get(g));
  // One comuna picked: its share of each wave is outlined over the total.
  const picked = (c) => !PICK.comuna || c === PICK.comuna;
  const perYearComuna = PICK.comuna ? d3.flatRollup(rows.filter((d) => d.comuna === PICK.comuna),
    (v) => d3.sum(v, (d) => d.n), (d) => d.year_granted, (d) => d.group)
    .map(([year, group, n]) => ({ year, group, n })) : [];
  comunaPicker();
  const node = Plot.plot({
    width: widthOf("p5-years"), height: 76 * waves.length + 40, marginLeft: 60, style: STYLE,
    x: { domain: [1979.5, 2026.5], tickFormat: yearFmt, label: null },
    y: { grid: true, ticks: 2, label: "Concesiones otorgadas en el año (vigentes hoy)" },
    fy: { domain: waves, axis: null, padding: 0.18 },
    color,
    marks: [
      Plot.ruleX(events, { x: "year", stroke: C.muted }),
      Plot.rectY(perYear, { x: "year", interval: 1, y: "n", fill: "group", fy: "group",
        insetLeft: 1, insetRight: 1, fillOpacity: PICK.comuna ? 0.35 : 1,
        title: (d) => `${d.year} · ${d.group}: ${d.n} concesiones, ${fmt(d.ha)} ha`, tip: true }),
      Plot.rectY(perYearComuna, { x: "year", interval: 1, y: "n", fill: "group", fy: "group",
        insetLeft: 1, insetRight: 1, stroke: C.ink, strokeWidth: 1,
        title: (d) => `${d.year} · ${d.group} en ${PICK.comuna}: ${d.n} concesiones`, tip: true }),
      Plot.text(events.map((e) => ({ ...e, fy: waves[0] })), { x: "year", fy: "fy", text: "text",
        ...HALO, frameAnchor: "top", dx: 6, dy: 4, textAnchor: "start", fill: C.ink2 }),
      Plot.text(waves, { ...HALO, fy: (g) => g,
        text: (g) => (isNarrow("p5-years") ? g.replace(/ \(.*\)$/, "") : g), frameAnchor: "top-left", dx: 6, dy: 4,
        fill: C.ink, fontWeight: 600 }),
      Plot.ruleY([0], { stroke: C.other }),
    ],
  });
  put("p5-years", ["Tres olas: primero el salmón, después los choritos; lo que viene son algas",
    "Concesiones de acuicultura otorgadas por año, diez comunas de Chiloé"], node);

  const byComuna = d3.flatRollup(rows, (v) => d3.sum(v, (d) => d.n), (d) => d.comuna, (d) => d.group)
    .map(([comuna, group, n]) => ({ comuna, group, n }));
  const node2 = Plot.plot({
    width: widthOf("p5-comunas"), height: 332, marginBottom: 42, marginLeft: 110, style: STYLE,
    y: { domain: NORTH_TO_SOUTH, label: null }, x: { grid: true, label: "Concesiones vigentes" },
    color,
    marks: [
      Plot.barX(byComuna, { y: "comuna", x: "n", fill: "group",
        order: withBase(GROUPS.map((g) => g[1]), PICK.comunaBase),
        fillOpacity: (d) => (picked(d.comuna) ? 1 : 0.25),
        insetTop: 3, insetBottom: 3, title: (d) => `${d.comuna} · ${d.group}: ${d.n}`, tip: true }),
      Plot.ruleX([0], { stroke: C.other }),
    ],
  });
  const perComuna = d3.rollups(byComuna, (v) => d3.sum(v, (d) => d.n), (d) => d.comuna);
  const [topComuna, topN] = d3.greatest(perComuna, (d) => d[1]);
  put("p5-comunas", [`${topComuna} tiene el ${pct(topN / d3.sum(perComuna, (d) => d[1]))} de las concesiones`,
    "Concesiones vigentes por comuna, de norte a sur"], node2,
    baseLegend(GROUPS.map(([, label, c]) => ({ label, color: c })),
      withBase(GROUPS.map((g) => g[1]), PICK.comunaBase)[0], (g) => { PICK.comunaBase = g; drawP5(); }));
  drawMap();

  const pop = D.comunas.map((d) => ({ ...d, comuna: d.comuna }));
  const node3 = Plot.plot({
    width: widthOf("p5-pop"), height: 332, marginBottom: 42, marginLeft: 110, marginRight: 60, style: STYLE,
    y: { domain: NORTH_TO_SOUTH, label: null },
    x: { domain: [0, d3.max(pop, (d) => d.pop_2024) * 1.05], grid: true, tickFormat: fmt, label: "Habitantes" },
    marks: [
      Plot.ruleY(pop, { y: "comuna", x1: "residentes_2017", x2: "pop_2024", stroke: C.gente, strokeWidth: 2,
        strokeOpacity: (d) => (picked(d.comuna) ? 1 : 0.25) }),
      Plot.dot(pop, { y: "comuna", x: "residentes_2017", r: 4, stroke: C.gente, strokeWidth: 2, fill: C.surface,
        strokeOpacity: (d) => (picked(d.comuna) ? 1 : 0.25) }),
      Plot.dot(pop, { y: "comuna", x: "pop_2024", r: 5, fill: C.gente, stroke: C.surface, strokeWidth: 2,
        fillOpacity: (d) => (picked(d.comuna) ? 1 : 0.25),
        title: (d) => `${d.comuna}: ${fmt(d.pop_2024)} en 2024, ${fmt(d.residentes_2017)} residentes en 2017`, tip: true }),
      Plot.text(pop, { y: "comuna", x: (d) => Math.max(d.pop_2024, d.residentes_2017), dx: 10, textAnchor: "start",
        fill: C.ink, text: (d) => `${d.change_pct > 0 ? "+" : ""}${es.format(".1f")(d.change_pct)} %` }),
    ],
  });
  const lost = pop.filter((d) => d.change_pct < 0).map((d) => d.comuna);
  put("p5-pop", [lost.length ? `Crecen ${pop.length - lost.length} de ${pop.length} comunas; pierden gente ${lost.join(" y ")}`
    : "Crecen todas las comunas", "Habitantes por comuna, 2017 → 2024"], node3, legend([
    { label: "2017 (residentes habituales)", color: C.gente, cls: "hollow" },
    { label: "2024", color: C.gente, cls: "round" }]));

  // The same two industries measured four ways. Export value is national:
  // salmon is farmed from Los Lagos to Magallanes, mussels almost only here.
  const sc = Object.fromEntries(D.concession_scale.map((d) => [d.T_GRUPOESPECIE, d]));
  const ex = Object.fromEntries(D.exports_2024.map((d) => [d.group, d]));
  const measures = [
    { label: "Concesiones vigentes", v: (s) => s.concessions },
    { label: "Hectáreas concesionadas", v: (s) => s.hectares },
    { label: "Dueños distintos", v: (s) => s.holders },
    { label: "Exportaciones de Chile 2024 (MUS$)", v: (s, e) => e.value_kusd_2024 / 1000 },
  ];
  // Four measures in four units, brought to one: the salmon share of salmon
  // plus molluscs. On a common 0-100 % axis with the half marked, the flip
  // is seen rather than remembered across four separate scales.
  const shares = d3.sort(measures.map((m) => {
    const salmon = m.v(sc.SALMONES, ex["salmónidos"]), other = m.v(sc.MOLUSCOS, ex["mitílidos"]);
    return { ...m, salmon, other, share: salmon / (salmon + other) };
  }), (d) => d.share);
  const shareTip = (d) => `${d.label}\nSalmones: ${fmt(d.salmon)}\nMoluscos: ${fmt(d.other)}`;
  const bandOpts = { y: "label", insetTop: 20, insetBottom: 4, title: shareTip, tip: true };
  const nodeShare = Plot.plot({
    width: widthOf("p5-scale"), height: 48 * shares.length + 40, marginLeft: 10, marginRight: 50, style: STYLE,
    x: { domain: [0, 1], ticks: [0, 0.5, 1], tickFormat: pct, label: null },
    y: { axis: null, domain: shares.map((d) => d.label) },
    marks: [
      Plot.barX(shares, { ...bandOpts, x1: 0, x2: "share", fill: C.salmon }),
      Plot.barX(shares, { ...bandOpts, x1: "share", x2: 1, fill: C.greyMid }),
      // The half, drawn across the bars only so it does not strike the labels.
      Plot.tickX(shares, { x: () => 0.5, y: "label", insetTop: 18, insetBottom: 2, stroke: C.ink, strokeWidth: 1.5,
        strokeDasharray: "3,3" }),
      Plot.text(shares, { y: "label", x: 0, dy: -11, textAnchor: "start", fill: C.ink2,
        fontSize: widthOf("p5-scale") < 420 ? 13 : 14,
        text: (d) => `${d.label}: ${fmt(d.salmon)} de ${fmt(d.salmon + d.other)}` }),
      Plot.text(shares, { y: "label", x: 1, dx: 8, dy: 8, textAnchor: "start", fill: C.ink, fontWeight: 600,
        text: (d) => pct(d.share) }),
    ],
  });
  const shareOf = (label) => shares.find((d) => d.label.startsWith(label))?.share;
  put("p5-scale", [`El salmón tiene el ${pct(shareOf("Dueños"))} de los dueños y el ${pct(shareOf("Exportaciones"))} de la plata`,
    "Salmones frente a moluscos, medidos de cuatro maneras"], nodeShare, legend([
    { label: "Parte de los salmones", color: C.salmon },
    { label: "Parte de los moluscos (choritos y otros)", color: C.greyMid },
    { label: "La mitad", color: C.ink, cls: "dashed" }]));
  const scaleBox = $("p5-scale");
  const pend = d3.sort(D.concession_scale, (d) => -d.pending);
  let note = $("p5-pending");
  if (!note) {
    note = document.createElement("p");
    note.className = "note";
    note.id = "p5-pending";
    scaleBox.after(note);
  }
  note.textContent = "Solicitudes en trámite hoy: " +
    pend.map((d) => `${fmt(d.pending)} de ${(GROUP_NAME[d.T_GRUPOESPECIE] ?? d.T_GRUPOESPECIE).toLowerCase()}`).join(", ") +
    `. Lo que viene son ${(GROUP_NAME[pend[0].T_GRUPOESPECIE] ?? "").toLowerCase()}.`;

  tables("p5-table", [
    ["Concesiones por comuna y grupo", d3.sort(byComuna, (d) => NORTH_TO_SOUTH.indexOf(d.comuna)), [
      { key: "comuna", label: "Comuna" }, { key: "group", label: "Grupo" }, { key: "n", label: "Concesiones", num: true }]],
    ["Población por comuna", D.comunas, [
      { key: "comuna", label: "Comuna" }, { key: "residentes_2017", label: "2017 residentes", num: true, fmt },
      { key: "pop_2024", label: "2024", num: true, fmt }, { key: "change_pct", label: "Cambio %", num: true }]],
  ]);
}

/* ---------------------------------------------------------------- panel 6 */

// 1828: harvested against shipped, for the two crops with both numbers, in
// the unit the switch says. Redrawn alone on a switch.
function drawKept() {
  const prod = (item) => D.production_1828.find((d) => d.item === item)?.quantity ?? 0;
  const shipped = (item) => D.exports_1828.find((d) => d.item === item)?.quantity ?? 0;
  const SHIPPED = "Salió por el puerto (según el registro)";
  const kept = [
    { crop: "Papas", item: "papas", what: "Cosechado", v: prod("papas") },
    { crop: "Papas", item: "papas", what: SHIPPED, v: shipped("papas") },
    { crop: "Trigo", item: "trigo", what: "Cosechado", v: prod("trigo") },
    { crop: "Trigo", item: "trigo", what: SHIPPED, v: shipped("trigo") },
  ].map((d) => ({ ...d, v: inUnit(d.item, d.v), approx: approx(d.item) }));
  const keptLabel = (d) => `${d.crop}, ${d.what === "Cosechado" ? "cosechadas" : "embarcadas"}`;
  const show = (d) => `${d.approx && d.v ? "≈ " : ""}${fmt(Math.round(d.v))}`;
  const node = Plot.plot({
    width: widthOf("p6-kept"), height: 34 * kept.length + 20, marginLeft: 130, marginRight: 80, style: STYLE,
    x: { axis: null }, y: { label: null, domain: kept.map(keptLabel) },
    color: { domain: ["Cosechado", SHIPPED], range: [C.vegetalClaro, C.vegetal] },
    marks: [
      Plot.barX(kept, { y: keptLabel, x: "v", fill: "what", insetTop: 6, insetBottom: 6, rx: 4,
        title: (d) => `${d.crop}, ${d.what.toLowerCase()} en 1828: ${show(d)} ${unit}`, tip: true }),
      Plot.text(kept, { y: keptLabel, x: "v", dx: 6, textAnchor: "start", fill: C.ink, text: show }),
    ],
  });
  const head = document.createElement("div");
  head.append(unitSwitch(), legend([{ label: "Cosechado", color: C.vegetalClaro }, { label: SHIPPED, color: C.vegetal }]));
  const papas = kept.filter((d) => d.item === "papas");
  put("p6-kept", [papas[1].v === 0
    ? `De ${show(papas[0])} ${unit} de papas cosechadas, ninguna salió registrada por el puerto`
    : `De ${show(papas[0])} ${unit} de papas, salieron ${show(papas[1])}`,
    `1828: lo que se cosechó y lo que salió por el puerto (${unit})`], node, head);
}
UNIT_VIEWS.push(drawKept);

function drawP6() {
  drawKept();

  // Pigs: what was declared to the state and what the people counting thought there was.
  const P = D.pigs;
  const declared = P.filter((d) => d.kind.startsWith("official") || d.kind.startsWith("census (declared"));
  const real = P.filter((d) => d.kind.startsWith("needed") || d.kind.startsWith("census enumerator"));
  const other = P.filter((d) => !declared.includes(d) && !real.includes(d));
  const years = [...new Set(P.map((d) => String(d.year)))];
  const links = declared.map((d) => ({ year: String(d.year), x1: d.pigs,
    x2: real.find((r) => r.year === d.year)?.pigs })).filter((d) => d.x2);
  const tip = (d) => [`${d.year}: ${fmt(d.pigs)} cerdos`, es_("pigKind", d.kind)].filter(Boolean).join("\n");
  const node2 = Plot.plot({
    width: widthOf("p6-pigs"), height: 212, marginBottom: 42, marginLeft: 50, marginRight: 30, style: STYLE,
    x: { grid: true, tickFormat: fmt, label: "Cerdos", domain: [0, d3.max(P, (d) => d.pigs) * 1.1] },
    y: { domain: years, label: null },
    marks: [
      Plot.ruleY(links, { y: "year", x1: "x1", x2: "x2", stroke: C.jamon, strokeWidth: 2 }),
      Plot.dot(other.map((d) => ({ ...d, year: String(d.year) })), { y: "year", x: "pigs", r: 5, fill: C.other,
        stroke: C.surface, strokeWidth: 2, title: tip, tip: true }),
      Plot.dot(declared.map((d) => ({ ...d, year: String(d.year) })), { y: "year", x: "pigs", r: 6, fill: C.jamon,
        stroke: C.surface, strokeWidth: 2, title: tip, tip: true }),
      Plot.dot(real.map((d) => ({ ...d, year: String(d.year) })), { y: "year", x: "pigs", r: 6, fill: C.surface,
        stroke: C.jamon, strokeWidth: 2, title: tip, tip: true }),
    ],
  });
  const d1854 = declared.find((d) => d.year === 1854), r1854 = real.find((d) => d.year === 1854);
  put("p6-pigs", [d1854 && r1854
    ? `En ${d1854.year} se declararon ${pct(1 - d1854.pigs / r1854.pigs)} menos cerdos de los que había`
    : "Cerdos: los que se declaraban y los que había",
    "Cerdos: los que se declaraban y los que había"], node2, legend([
    { label: "Declarados al Estado", color: C.jamon, cls: "round" },
    { label: "Los que había, según quien contaba", color: C.jamon, cls: "hollow" },
    { label: "Estimación provincial de 1828", color: C.other, cls: "round" }]));

  // Facts that are single numbers, each computed from the bundle.
  const perWoman = +exchange("ponchos por mujer al año").value;
  const income = +exchange("ingreso anual de un jamonero (5 cerdas)").value;
  const wage = +exchange("jornal anual de un trabajador").value;
  const padron = D.population.find((d) => d.year === 1789);
  const [u2015, u2023] = d3.sort(D.unpaid_work, (d) => d.reference_year);
  const pigs1854 = P.find((d) => d.kind.startsWith("census enumerator"));
  const facts = [
    `<b>Cerdos escondidos.</b> El censista de 1854 anotó que la gente declaraba menos chanchos de los que tenía ` +
      `«para evitar cargas impositivas», y sumó un 30 % (${fmt(pigs1854.pigs)}). Es la evasión de la que ` +
      `habla James C. Scott: lo que se declara de menos no existe para el fisco.`,
    `<b>Telares fuera de la cuenta.</b> Ponchos, carro, frazadas y bordillos los tejían las mujeres, a ` +
      `${perWoman} ponchos al año cada una. El informe de 1828 que copió Parker King dice que «ninguno se exporta, ` +
      `se hacen solo para su propio uso»: la industria de la provincia no aparece en ninguna serie.`,
    `<b>Papas sin registro.</b> El mismo informe no menciona papas exportadas. King anota que «deben haberse ` +
      `exportado en cantidades considerables»: salían, pero nadie las contaba. Para Scott, los tubérculos ` +
      `son «cultivos de escape»: quedan bajo tierra y se sacan de a poco, así que cuesta requisarlos o tasarlos.`,
    `<b>Un jamonero ganaba un tercio.</b> Cien jamones al año daban ${income} pesos; un jornalero ganaba ${wage}. ` +
      `La diferencia se cubría con la carne, la manteca y el trueque, que nadie anotaba.`,
    `<b>Nombres a medias.</b> El padrón de ${padron.year} (${fmt(padron.population)} personas) lista a cada jefe de hogar ` +
      `con nombre y apellido y a su esposa solo con el nombre de pila. Scott cuenta el apellido fijo entre ` +
      `los inventos del Estado para encontrar, cobrar y reclutar a cada persona; la mujer apenas entra en la lista.`,
    `<b>Hoy.</b> El trabajo doméstico y de cuidados no remunerado vale ${es.format(".1f")(u2023.share_expanded_gdp)} % ` +
      `del PIB ampliado de Chile (${u2023.reference_year}), el sector más grande. En ${u2015.reference_year} era ` +
      `${es.format(".1f")(u2015.share_expanded_gdp)} %, contra ` +
      `${u2015.comparison.split(",")[0].replace("mining", "minería").replace(/(\d)\.(\d)%/, "$1,$2 %")}.`,
  ];
  $("p6-facts").innerHTML = facts.map((f) => `<li>${f}</li>`).join("");

  tables("p6-table", [
    ["Cerdos", P, [{ key: "year", label: "Año" }, { key: "pigs", label: "Cerdos", num: true, fmt },
      { key: "kind", label: "Qué es" }, { key: "note", label: "Nota" }]],
    ["Trabajo no remunerado", D.unpaid_work, [{ key: "study", label: "Estudio" },
      { key: "reference_year", label: "Año" }, { key: "share_expanded_gdp", label: "% PIB ampliado", num: true },
      { key: "comparison", label: "Comparación" }]],
  ]);
}

/* ---------------------------------------------------------------- render */

function render() {
  for (const f of [drawCoverage, drawP1, drawP2, drawP3, drawP4, drawP5, drawP6]) {
    try { f(); } catch (e) { console.error(f.name, e); }
  }
}
render();
let pending;
window.addEventListener("resize", () => { clearTimeout(pending); pending = setTimeout(render, 150); });

/* ---------------------------------------------------------------- analytics */

// Set up once, not in render(): the <details> and the panel headings are in
// the HTML and survive every redraw.

// "Ver datos" opened, per panel.
for (const d of document.querySelectorAll(".panel details")) {
  d.addEventListener("toggle", () => {
    if (d.open) track("data-table-open", { panel: d.closest(".panel")?.id });
  });
}

// How far readers get: each panel once per visit, when its heading stays on
// screen for a moment. The heading, not the panel: a panel taller than the
// screen never shows a large fraction of itself. The wait keeps out the
// headings a timeline click scrolls past on its way to a later panel.
const DWELL_MS = 1500;
if ("IntersectionObserver" in window) {
  const timers = new Map();
  const seen = new IntersectionObserver((entries) => {
    for (const e of entries) {
      clearTimeout(timers.get(e.target));
      if (e.intersectionRatio < 0.9) continue;
      timers.set(e.target, setTimeout(() => {
        seen.unobserve(e.target);
        track("panel-reached", { panel: e.target.closest(".panel")?.id });
      }, DWELL_MS));
    }
  }, { threshold: 0.9 });
  for (const h of document.querySelectorAll(".panel h2")) seen.observe(h);
}
