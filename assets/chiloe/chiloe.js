/* Draft of the five panels, drawn from window.DATA (scripts/04_sketch_data.py).
   No number is typed in this file: every value comes from the bundle, which in
   turn comes from data/source/ or data/derived/tables/. */

const D = window.DATA;

// Colours come from the CSS tokens (style.css), so the palette lives in one
// place. The stylesheet is in <head> and this script at the end of <body>,
// so the values are there when it runs.
const token = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const C = {
  s1: token("--series-1"), s2: token("--series-2"), s3: token("--series-3"), s4: token("--series-4"),
  other: token("--other"), muted: token("--text-muted"), grid: token("--grid"), band: token("--band"),
  ink: token("--text-primary"), ink2: token("--text-secondary"), surface: token("--surface-1"),
  padronH: token("--padron-hombre"), padronM: token("--padron-mujer"),
};

const es = d3.formatLocale({ decimal: ",", thousands: ".", grouping: [3], currency: ["$", ""] });
const fmt = es.format(",d");
const fmt1 = es.format(",.1f");
const pct = es.format(".0%");
const yearFmt = d3.format("d");

const STYLE = {
  fontFamily: 'system-ui, -apple-system, "Segoe UI", sans-serif',
  fontSize: "12px",
  color: C.ink2,
  background: "transparent",
  overflow: "visible",
};

const $ = (id) => document.getElementById(id);
const widthOf = (id) => Math.max(260, Math.floor($(id).clientWidth));

function put(id, title, node, legendNode) {
  const f = $(id);
  f.replaceChildren();
  if (title) {
    const h = document.createElement("h3");
    h.textContent = title;
    f.append(h);
  }
  if (legendNode) f.append(legendNode);
  f.append(node);
}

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
      for (const redraw of UNIT_VIEWS) redraw();
      if (home) document.querySelector(`#${home} .units button[aria-pressed="true"]`)?.focus();
    });
    group.append(b);
  }
  return group;
}

/* ---------------------------------------------------------------- coverage */

function drawCoverage() {
  const lanes = [
    ["1 · Alerce", D.alerce.map((d) => d.year)],
    ["2 · Cajas y tesorería", [...D.caja.map((d) => d.year), ...D.treasury_republic.map((d) => d.year)]],
    ["3 · Inventario", D.exports_1828.length ? [1828, 1829] : []],
    ["4 · Población", D.population.map((d) => d.year)],
    ["5 · Concesiones", D.concessions.map((d) => d.year_granted)],
  ];
  const pts = lanes.flatMap(([lane, ys]) => [...new Set(ys)].map((year) => ({ lane, year })));
  const node = Plot.plot({
    width: widthOf("coverage"), height: 170, marginLeft: 140, style: STYLE,
    x: { domain: [1550, 2030], tickFormat: yearFmt, label: null, grid: true },
    y: { domain: lanes.map((l) => l[0]), label: null },
    marks: [
      Plot.tickX(pts, { x: "year", y: "lane", stroke: C.s1, strokeWidth: 2,
        title: (d) => `${d.lane}: ${d.year}`, tip: true }),
    ],
  });
  put("coverage", "Años con cifras, por panel", node);
}

/* ---------------------------------------------------------------- panel 1 */

const KIND = { reported: "Lo que informaban gobernadores y viajeros", recorded: "Registro contable o estadístico" };

function drawP1() {
  const rows = D.alerce;
  const reported = rows.filter((d) => d.kind === "reported");
  const recorded = rows.filter((d) => d.kind === "recorded");
  const y1789 = rows.filter((d) => d.year === 1789).map((d) => d.boards);
  const lastYear = d3.max(rows, (d) => d.year);
  const labelText = (d) => d.year === 1789
    ? (d.kind === "reported" ? `${fmt(d.boards)} según Moraleda` : `${fmt(d.boards)} en los libros de la Caja`)
    : `${fmt(d.boards)} (${d.year})`;
  // Plot takes dx and textAnchor as constants, so right- and left-hand labels
  // are two marks.
  const labelRight = rows.filter((d) => [1641, 1828].includes(d.year) || d.year === 1789);
  const labelLeft = rows.filter((d) => d.year === lastYear);
  const tip = (d) => `${d.year}: ${fmt(d.boards)} tablas\n${KIND[d.kind]}\n${d.measure}\nFuente: ${d.cited_source}`;

  const node = Plot.plot({
    width: widthOf("p1-alerce"), height: 360, marginLeft: 70, marginRight: 30, style: STYLE,
    x: { domain: [1625, 1885], tickFormat: yearFmt, label: null },
    y: { type: "log", domain: [4000, 1.6e6], ticks: [1e4, 1e5, 1e6],
      tickFormat: fmt, grid: true, label: "Tablas de alerce exportadas en el año (escala log.)" },
    marks: [
      Plot.ruleX([{ x: 1789, y1: d3.min(y1789), y2: d3.max(y1789) }],
        { x: "x", y1: "y1", y2: "y2", stroke: C.muted, strokeWidth: 1.5 }),
      Plot.dot(reported, { x: "year", y: "boards", r: 5, stroke: C.s1, strokeWidth: 2,
        fill: C.surface, title: tip, tip: true }),
      Plot.dot(recorded, { x: "year", y: "boards", r: 5, fill: C.s2, stroke: C.surface,
        strokeWidth: 2, title: tip, tip: true }),
      Plot.text(labelRight, { x: "year", y: "boards", fill: C.ink, fontSize: 11.5, text: labelText,
        dx: 10, textAnchor: "start" }),
      Plot.text(labelLeft, { x: "year", y: "boards", fill: C.ink, fontSize: 11.5, text: labelText,
        dx: -10, textAnchor: "end" }),
    ],
  });
  put("p1-alerce", "Tablas de alerce que salían de Chiloé", node, legend([
    { label: KIND.reported, color: C.s1, cls: "hollow" },
    { label: KIND.recorded, color: C.s2, cls: "round" },
  ]));

  // Hams: a full year's trade where the source gives one, and the partial
  // counts (one ship, only the coastal trade) hollow.
  const FULL = new Set(["annual exports (1780s)", "exported through San Carlos", "sold", "exported"]);
  const hamRows = D.hams.map((d) => ({ ...d, full: FULL.has(d.measure) }));
  const hamTip = (d) => `${d.year}: ${fmt(d.hams)} jamones\n${d.measure}` + (d.note ? `\n${d.note}` : "");
  const nodeH = Plot.plot({
    width: widthOf("p1-hams"), height: 210, marginLeft: 70, marginRight: 30, style: STYLE,
    x: { domain: [1625, 1885], tickFormat: yearFmt, label: null },
    y: { grid: true, tickFormat: fmt, label: "Jamones en el año",
      domain: [0, d3.max(hamRows, (d) => d.hams) * 1.2] },
    marks: [
      Plot.ruleY([0], { stroke: C.other }),
      Plot.dot(hamRows.filter((d) => !d.full), { x: "year", y: "hams", r: 4, stroke: C.s3, strokeWidth: 2,
        fill: C.surface, title: hamTip, tip: true }),
      Plot.dot(hamRows.filter((d) => d.full), { x: "year", y: "hams", r: 5, fill: C.s3, stroke: C.surface,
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
  put("p1-hams", "Jamones que salían de Chiloé", nodeH, legend([
    { label: "Comercio de todo el año", color: C.s3, cls: "round" },
    { label: "Conteo parcial (un barco, solo cabotaje)", color: C.s3, cls: "hollow" }]));

  // The tribute, drawn as what it was paid in.
  const boards = exchange("tributo anual por indígena", "tablas de alerce").value;
  const hams = exchange("tributo anual por indígena", "jamones").value;
  const pesos = exchange("tributo anual por indígena", "pesos").value;
  const jamonReales = exchange("jamón").value;
  const w = widthOf("p1-tribute");
  const cols = 10, bw = Math.min(14, (w - 20) / cols - 6), bh = bw * 2.6;
  const svg = d3.create("svg").attr("width", w).attr("height", 4 * (bh + 6) + 92);
  svg.append("text").attr("x", 0).attr("y", 14).attr("fill", C.ink).attr("font-size", 13)
    .text(`${boards} tablas de alerce`);
  d3.range(boards).forEach((i) => svg.append("rect")
    .attr("x", (i % cols) * (bw + 6)).attr("y", 24 + Math.floor(i / cols) * (bh + 6))
    .attr("width", bw).attr("height", bh).attr("rx", 2).attr("fill", C.s2));
  const y2 = 24 + 4 * (bh + 6) + 22;
  svg.append("text").attr("x", 0).attr("y", y2).attr("fill", C.ink).attr("font-size", 13)
    .text(`o ${hams} jamones`);
  d3.range(hams).forEach((i) => svg.append("ellipse")
    .attr("cx", 9 + i * (bw + 6) * 1.0).attr("cy", y2 + 22).attr("rx", bw * 0.55).attr("ry", bw * 0.9)
    .attr("fill", C.s3));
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

const CAJA_GROUPS = [
  ["Transferencias (situado y otras cajas)", C.s1],
  ["Comercio (almojarifazgo y alcabalas)", C.s2],
  ["Tributo indígena", C.s3],
  ["Otros ingresos", C.other],
];

function drawP2() {
  const node = Plot.plot({
    width: widthOf("p2-caja"), height: 280, marginLeft: 70, style: STYLE,
    x: { domain: [1781.5, 1818.5], tickFormat: yearFmt, label: null },
    y: { grid: true, tickFormat: fmt, label: "Ingresos del año (pesos de a ocho)" },
    color: { domain: CAJA_GROUPS.map((g) => g[0]), range: CAJA_GROUPS.map((g) => g[1]) },
    marks: [
      Plot.rectY(D.caja, { x: "year", interval: 1, y: "pesos", fill: "group",
        order: CAJA_GROUPS.map((g) => g[0]), insetLeft: 1, insetRight: 1,
        title: (d) => `${d.year} · ${d.group}\n${fmt(d.pesos)} pesos`, tip: true }),
      Plot.ruleY([0], { stroke: C.other }),
    ],
  });
  put("p2-caja", "Ingresos de la Caja Real de San Carlos de Chiloé, 1782–1817", node,
    legend(CAJA_GROUPS.map(([label, color]) => ({ label, color }))));

  // Where the colonial money went: one highlighted bar, the rest grey.
  const out = d3.sort(D.caja_out, (d) => -d.pesos);
  const outTotal = d3.sum(out, (d) => d.pesos);
  const node2 = Plot.plot({
    width: widthOf("p2-out"), height: 34 * out.length + 30, marginLeft: 170, marginRight: 50, style: STYLE,
    x: { axis: null }, y: { label: null, domain: out.map((d) => d.group) },
    marks: [
      Plot.barX(out, { y: "group", x: "pesos", insetTop: 6, insetBottom: 6, rx: 4,
        fill: (d) => (d.group === "Tropa y defensa" ? C.s1 : C.other),
        title: (d) => `${d.group}: ${fmt(d.pesos)} pesos, 1782–1817`, tip: true }),
      Plot.text(out, { y: "group", x: "pesos", dx: 6, textAnchor: "start", fill: C.ink,
        text: (d) => pct(d.pesos / outTotal) }),
    ],
  });
  put("p2-out", "En qué se gastaba, 1782–1817 (sin depósitos)", node2);

  // The Republic's budget for the province, four groups of ministries.
  const BUDGET = [
    ["Guerra y Marina", C.s1],
    ["Culto", C.s2],
    ["Instrucción Pública", C.s3],
    ["Interior, Hacienda y Justicia", C.other],
  ];
  const bud = D.budget_republic.map((d) => ({ ...d,
    group: ["Guerra y Marina", "Culto", "Instrucción Pública"].includes(d.section) ? d.section
      : "Interior, Hacienda y Justicia" }));
  const node3 = Plot.plot({
    width: widthOf("p2-budget"), height: 240, marginLeft: 50, style: STYLE,
    x: { type: "band", tickFormat: yearFmt, label: null, padding: 0.15 },
    y: { tickFormat: pct, grid: true, label: "Parte del presupuesto para Chiloé" },
    color: { domain: BUDGET.map((b) => b[0]), range: BUDGET.map((b) => b[1]) },
    marks: [
      Plot.barY(bud, { x: "year", y: "pesos", fill: "group", offset: "normalize",
        order: BUDGET.map((b) => b[0]),
        title: (d) => `${d.year} · ${d.section}: ${fmt(d.pesos)} pesos`, tip: true }),
    ],
  });
  put("p2-budget", "Presupuesto de la República para la provincia, 1845–1885", node3,
    legend(BUDGET.map(([label, color]) => ({ label, color }))));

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

// Isotype rows: one icon per `per` units, rounded. Emoji for the draft; the
// poster will want drawn icons that print the same everywhere.
const CROPS = [
  { item: "papas", label: "Papas", icon: "🥔" },
  { item: "trigo", label: "Trigo", icon: "🌾" },
  { item: "cebada", label: "Cebada", icon: "🌾" },
];
const HERDS = [
  { item: "ganado lanar", label: "Ovejas", icon: "🐑" },
  { item: "ganado de cerdo", label: "Cerdos", icon: "🐖" },
  { item: "ganado vacuno", label: "Vacunos", icon: "🐄" },
];
const TREES = [{ item: "manzanos", label: "Manzanos", icon: "🍎" }];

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
    row.title = `${s.label}: ${q} ${d.unit}` + (d.note ? `\n${d.note}` : "");
    // The asterisk is the footnote under panel 3: barley and pigs share a figure.
    const star = /same figure/.test(d.note ?? "") ? " *" : "";
    row.innerHTML = `<div class="row-head"><b>${s.label}${star}</b> · ${q}</div>` +
      `<div class="icons" aria-hidden="true">${s.icon.repeat(Math.max(1, Math.round(d.quantity / per)))}</div>`;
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

function drawP3() {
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
    width: widthOf("p3-ages"), height: 320, marginLeft: 40, marginTop: 26, style: STYLE,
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
  put("p3-ages", "Población por edad (años) y sexo, febrero de 1829", node);

  // The register had two boxes per age band and nothing else. What its
  // imbalance between 15 and 50 says is who was away, not who people were.
  const working = D.ages_1829.filter((d) => d.age_from >= 15 && d.age_to != null && d.age_to <= 50);
  const ratio = d3.sum(working, (d) => d.women) / d3.sum(working, (d) => d.men) * 100;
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
  // The main line keeps one scope at a time: the province as counted in each
  // period. The island-only 1829 figure, the stray 1859 one and the wider 1952
  // count are shown apart, in grey.
  const aside = (d) => d.scope.startsWith("island") || d.kind === "other" || d.year === 1952;
  const main = P.filter((d) => !aside(d));
  const early = main.filter((d) => d.year <= 1920);
  const late = main.filter((d) => d.year >= 2017);
  const tip = (d) => `${d.year}: ${fmt(d.population)}\n${d.kind === "census" ? "Censo" : "Estimación"} · ${d.scope}` +
    (d.note ? `\n${d.note}` : "");
  const gapFrom = d3.max(early, (d) => d.year), gapTo = d3.min(late, (d) => d.year);

  const node = Plot.plot({
    width: widthOf("p4-pop"), height: 380, marginLeft: 70, marginRight: 20, style: STYLE,
    x: { domain: [1550, 2035], tickFormat: yearFmt, label: null },
    y: { domain: [0, 200000], grid: true, tickFormat: fmt, label: "Habitantes" },
    marks: [
      Plot.rect([{ x1: gapFrom, x2: gapTo }], { x1: "x1", x2: "x2", y1: 0, y2: 200000, fill: C.band,
        insetLeft: 6, insetRight: 6 }),
      Plot.text([{ x: (gapFrom + gapTo) / 2 }], { x: "x", y: 100000, fill: C.ink2, rotate: -90,
        text: () => `Censos ${gapFrom}–${gapTo}: por transcribir` }),
      Plot.line(early, { x: "year", y: "population", stroke: C.s1, strokeWidth: 2 }),
      Plot.line(late, { x: "year", y: "population", stroke: C.s1, strokeWidth: 2 }),
      Plot.dot(P.filter(aside), { x: "year", y: "population", r: 4, fill: C.other, stroke: C.surface,
        strokeWidth: 2, title: tip, tip: true }),
      Plot.dot(main, { x: "year", y: "population", r: 5, strokeWidth: 2,
        fill: (d) => (d.kind === "census" ? C.s1 : C.surface), stroke: C.s1, title: tip, tip: true }),
      Plot.text(main.filter((d) => d.year === d3.min(main, (e) => e.year)), {
        x: "year", y: "population", dy: -14, dx: -4, textAnchor: "start", fill: C.ink,
        text: (d) => `${fmt(d.population)} (${d.year})` }),
      Plot.text(main.filter((d) => [1684, 1784, 1920].includes(d.year)), {
        x: "year", y: "population", dy: -14, fill: C.ink, text: (d) => `${fmt(d.population)} (${d.year})` }),
      Plot.text(main.filter((d) => d.year === d3.max(main, (e) => e.year)), {
        x: "year", y: "population", dx: -10, textAnchor: "end", fill: C.ink,
        text: (d) => `${fmt(d.population)} (${d.year})` }),
    ],
  });
  put("p4-pop", "Habitantes de Chiloé", node, legend([
    { label: "Censo", color: C.s1, cls: "round" },
    { label: "Estimación de historiadores", color: C.s1, cls: "hollow" },
    { label: "Otro territorio o dudoso", color: C.other, cls: "round" }]));

  const E = D.emigration.filter((d) => d.chilotes != null).map((d) => ({
    ...d, label: `${d.year} · ${d.place}` }));
  const node2 = Plot.plot({
    width: widthOf("p4-emig"), height: 40 * E.length + 40, marginLeft: 10, marginRight: 60, style: STYLE,
    x: { axis: null }, y: { axis: null, domain: E.map((d) => d.label) },
    marks: [
      Plot.barX(E, { y: "label", x: "chilotes", fill: C.s1, insetTop: 18, insetBottom: 4, rx: 4,
        title: (d) => `${d.label}: ${fmt(d.chilotes)} chilotes` + (d.place_total ? ` de ${fmt(d.place_total)} habitantes` : ""),
        tip: true }),
      Plot.text(E, { y: "label", x: 0, text: "label", dy: -10, textAnchor: "start", fill: C.ink2 }),
      Plot.text(E, { y: "label", x: "chilotes", text: (d) => fmt(d.chilotes), dx: 6, dy: 7,
        textAnchor: "start", fill: C.ink }),
    ],
  });
  put("p4-emig", "Chilotes viviendo en la Patagonia chilena", node2);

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
  // Stack order = slot order, the one the validator passes for neighbours.
  ["MOLUSCOS", "Moluscos (choritos y otros)", C.s1],
  ["ABALONES o EQUINODERMOS", "Abalones y equinodermos", C.s2],
  ["SALMONES", "Salmones", C.s3],
  ["ALGAS", "Algas", C.s4],
];
const GROUP_NAME = Object.fromEntries(GROUPS.map(([k, v]) => [k, v]));
const COMUNA_NAME = {
  ANCUD: "Ancud", QUEMCHI: "Quemchi", DALCAHUE: "Dalcahue", CASTRO: "Castro",
  "CURACO DE VELEZ": "Curaco de Vélez", QUINCHAO: "Quinchao", PUQUELDON: "Puqueldón",
  CHONCHI: "Chonchi", QUEILEN: "Queilén", QUELLON: "Quellón",
};
const NORTH_TO_SOUTH = Object.values(COMUNA_NAME);

function drawP5() {
  const rows = D.concessions.map((d) => ({ ...d, group: GROUP_NAME[d.T_GRUPOESPECIE] ?? d.T_GRUPOESPECIE,
    comuna: COMUNA_NAME[d.COMUNA] ?? d.COMUNA }));
  // One segment per year and group: stacking the comuna rows separately
  // splits each segment into slivers.
  const perYear = d3.flatRollup(rows, (v) => ({ n: d3.sum(v, (d) => d.n), ha: d3.sum(v, (d) => d.ha) }),
    (d) => d.year_granted, (d) => d.group).map(([year, group, v]) => ({ year, group, ...v }));
  const color = { domain: GROUPS.map((g) => g[1]), range: GROUPS.map((g) => g[2]) };
  const groupLegend = legend(GROUPS.map(([, label, c]) => ({ label, color: c })));
  // ISA was first found in 2007 (Román et al. 2015); the open crisis came at
  // the end of 2008 (Polis 2012). Grants fell in 2007 for mussels too, which
  // ISA does not infect, so the drop is not the virus alone.
  const events = [{ year: 2007, text: "aparece el virus ISA" }, { year: 2016, text: "bloom de algas" }];

  const node = Plot.plot({
    width: widthOf("p5-years"), height: 280, marginLeft: 60, style: STYLE,
    x: { domain: [1979.5, 2026.5], tickFormat: yearFmt, label: null },
    y: { grid: true, label: "Concesiones otorgadas en el año (vigentes hoy)" },
    color,
    marks: [
      Plot.rectY(perYear, { x: "year", interval: 1, y: "n", fill: "group",
        order: GROUPS.map((g) => g[1]), insetLeft: 1, insetRight: 1,
        title: (d) => `${d.year} · ${d.group}: ${d.n} concesiones, ${fmt(d.ha)} ha`, tip: true }),
      Plot.ruleX(events, { x: "year", stroke: C.muted }),
      Plot.text(events, { x: "year", text: "text", frameAnchor: "top", dx: 6, textAnchor: "start", fill: C.ink2 }),
      Plot.ruleY([0], { stroke: C.other }),
    ],
  });
  put("p5-years", "Concesiones de acuicultura otorgadas por año, diez comunas de Chiloé", node, groupLegend);

  const byComuna = d3.flatRollup(rows, (v) => d3.sum(v, (d) => d.n), (d) => d.comuna, (d) => d.group)
    .map(([comuna, group, n]) => ({ comuna, group, n }));
  const node2 = Plot.plot({
    width: widthOf("p5-comunas"), height: 320, marginLeft: 110, style: STYLE,
    y: { domain: NORTH_TO_SOUTH, label: null }, x: { grid: true, label: "Concesiones vigentes" },
    color,
    marks: [
      Plot.barX(byComuna, { y: "comuna", x: "n", fill: "group", order: GROUPS.map((g) => g[1]),
        insetTop: 3, insetBottom: 3, title: (d) => `${d.comuna} · ${d.group}: ${d.n}`, tip: true }),
      Plot.ruleX([0], { stroke: C.other }),
    ],
  });
  put("p5-comunas", "Por comuna, de norte a sur", node2, legend(GROUPS.map(([, label, c]) => ({ label, color: c }))));

  const pop = D.comunas.map((d) => ({ ...d, comuna: d.comuna }));
  const node3 = Plot.plot({
    width: widthOf("p5-pop"), height: 320, marginLeft: 110, marginRight: 60, style: STYLE,
    y: { domain: NORTH_TO_SOUTH, label: null },
    x: { domain: [0, d3.max(pop, (d) => d.pop_2024) * 1.05], grid: true, tickFormat: fmt, label: "Habitantes" },
    marks: [
      Plot.ruleY(pop, { y: "comuna", x1: "residentes_2017", x2: "pop_2024", stroke: C.s1, strokeWidth: 2 }),
      Plot.dot(pop, { y: "comuna", x: "residentes_2017", r: 4, stroke: C.s1, strokeWidth: 2, fill: C.surface }),
      Plot.dot(pop, { y: "comuna", x: "pop_2024", r: 5, fill: C.s1, stroke: C.surface, strokeWidth: 2,
        title: (d) => `${d.comuna}: ${fmt(d.pop_2024)} en 2024, ${fmt(d.residentes_2017)} residentes en 2017`, tip: true }),
      Plot.text(pop, { y: "comuna", x: (d) => Math.max(d.pop_2024, d.residentes_2017), dx: 10, textAnchor: "start",
        fill: C.ink, text: (d) => `${d.change_pct > 0 ? "+" : ""}${es.format(".1f")(d.change_pct)} %` }),
    ],
  });
  put("p5-pop", "Habitantes por comuna, 2017 → 2024", node3, legend([
    { label: "2017 (residentes habituales)", color: C.s1, cls: "hollow" },
    { label: "2024", color: C.s1, cls: "round" }]));

  // The same two industries measured four ways. Export value is national:
  // salmon is farmed from Los Lagos to Magallanes, mussels almost only here.
  const sc = Object.fromEntries(D.concession_scale.map((d) => [d.T_GRUPOESPECIE, d]));
  const ex = Object.fromEntries(D.exports_2024.map((d) => [d.group, d]));
  const PAIR = [["Salmones", C.s3, sc.SALMONES, ex["salmónidos"]], ["Moluscos", C.s1, sc.MOLUSCOS, ex["mitílidos"]]];
  const measures = [
    { title: "Concesiones vigentes", v: (s) => s.concessions, f: fmt },
    { title: "Hectáreas concesionadas", v: (s) => s.hectares, f: fmt },
    { title: "Dueños distintos", v: (s) => s.holders, f: fmt },
    { title: "Exportaciones 2024, millones de US$ (todo Chile)", v: (s, e) => e.value_kusd_2024 / 1000, f: fmt },
  ];
  const scaleBox = $("p5-scale");
  scaleBox.replaceChildren();
  for (const [i, m] of measures.entries()) {
    const fig = document.createElement("figure");
    fig.className = "chart";
    fig.id = `p5-scale-${i}`;
    scaleBox.append(fig);
    const rows = PAIR.map(([label, color, s, e]) => ({ label, color, value: m.v(s, e) }));
    const node = Plot.plot({
      width: widthOf(fig.id), height: 90, marginLeft: 70, marginRight: 50, style: STYLE,
      x: { axis: null, domain: [0, d3.max(rows, (d) => d.value)] }, y: { label: null, domain: rows.map((d) => d.label) },
      marks: [
        Plot.barX(rows, { y: "label", x: "value", fill: (d) => d.color, insetTop: 5, insetBottom: 5, rx: 4 }),
        Plot.text(rows, { y: "label", x: "value", dx: 6, textAnchor: "start", fill: C.ink, text: (d) => m.f(d.value) }),
      ],
    });
    put(fig.id, m.title, node);
  }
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
    color: { domain: ["Cosechado", SHIPPED], range: [C.s1, C.s3] },
    marks: [
      Plot.barX(kept, { y: keptLabel, x: "v", fill: "what", insetTop: 6, insetBottom: 6, rx: 4,
        title: (d) => `${d.crop}, ${d.what.toLowerCase()} en 1828: ${show(d)} ${unit}`, tip: true }),
      Plot.text(kept, { y: keptLabel, x: "v", dx: 6, textAnchor: "start", fill: C.ink, text: show }),
    ],
  });
  const head = document.createElement("div");
  head.append(unitSwitch(), legend([{ label: "Cosechado", color: C.s1 }, { label: SHIPPED, color: C.s3 }]));
  put("p6-kept", `1828: lo que se cosechó y lo que salió por el puerto (${unit})`, node, head);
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
  const tip = (d) => `${d.year}: ${fmt(d.pigs)} cerdos\n${d.kind}` + (d.note ? `\n${d.note}` : "");
  const node2 = Plot.plot({
    width: widthOf("p6-pigs"), height: 200, marginLeft: 50, marginRight: 30, style: STYLE,
    x: { grid: true, tickFormat: fmt, label: "Cerdos", domain: [0, d3.max(P, (d) => d.pigs) * 1.1] },
    y: { domain: years, label: null },
    marks: [
      Plot.ruleY(links, { y: "year", x1: "x1", x2: "x2", stroke: C.s1, strokeWidth: 2 }),
      Plot.dot(other.map((d) => ({ ...d, year: String(d.year) })), { y: "year", x: "pigs", r: 5, fill: C.other,
        stroke: C.surface, strokeWidth: 2, title: tip, tip: true }),
      Plot.dot(declared.map((d) => ({ ...d, year: String(d.year) })), { y: "year", x: "pigs", r: 6, fill: C.s1,
        stroke: C.surface, strokeWidth: 2, title: tip, tip: true }),
      Plot.dot(real.map((d) => ({ ...d, year: String(d.year) })), { y: "year", x: "pigs", r: 6, fill: C.surface,
        stroke: C.s1, strokeWidth: 2, title: tip, tip: true }),
    ],
  });
  put("p6-pigs", "Cerdos: los que se declaraban y los que había", node2, legend([
    { label: "Declarados al Estado", color: C.s1, cls: "round" },
    { label: "Los que había, según quien contaba", color: C.s1, cls: "hollow" },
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
      `«para evitar cargas impositivas», y sumó un 30 % (${fmt(pigs1854.pigs)}).`,
    `<b>Telares fuera de la cuenta.</b> Ponchos, carro, frazadas y bordillos los tejían las mujeres, a ` +
      `${perWoman} ponchos al año cada una. El informe de 1828 que copió Parker King dice que «ninguno se exporta, ` +
      `se hacen solo para su propio uso»: la industria de la provincia no aparece en ninguna serie.`,
    `<b>Papas sin registro.</b> El mismo informe no menciona papas exportadas. King anota que «deben haberse ` +
      `exportado en cantidades considerables»: salían, pero nadie las contaba.`,
    `<b>Un jamonero ganaba un tercio.</b> Cien jamones al año daban ${income} pesos; un jornalero ganaba ${wage}. ` +
      `La diferencia se cubría con la carne, la manteca y el trueque, que nadie anotaba.`,
    `<b>Nombres a medias.</b> El padrón de ${padron.year} (${fmt(padron.population)} personas) lista a cada jefe de hogar ` +
      `con nombre y apellido y a su esposa solo con el nombre de pila.`,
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
