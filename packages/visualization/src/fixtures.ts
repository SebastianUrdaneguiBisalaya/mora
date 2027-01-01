import type { Cell, Chart, ChartType, Column, ColumnType } from "@mora/core";

/** A chart of a type, with data that fills its channels. */
export interface Fixture {
  chart: Chart;
  columns: Column[];
  rows: Cell[][];
}

const MONTHS = Array.from(
  { length: 12 },
  (_, month) => `2025-${String(month + 1).padStart(2, "0")}-01`,
);
const CHANNELS = ["Tienda propia", "Mayoristas", "En línea"];
const REGIONS = ["Lima", "Arequipa", "Cusco", "La Libertad", "Piura"];

/** Always the same numbers, without a visible pattern. */
const value = (index: number) =>
  Math.round(1000 + 900 * Math.sin(index * 12.9898) + index * 20);

const table = (
  type: ChartType,
  header: Record<string, ColumnType>,
  rows: Cell[][],
  encodings: Chart["encodings"],
): Fixture => ({
  chart: {
    type,
    datasetId: "00000000-0000-4000-8000-000000000000",
    encodings,
    options: {},
  },
  columns: Object.entries(header).map(([name, columnType]) => ({
    name,
    type: columnType,
  })),
  rows,
});
const use = (column: string) => ({ column, aggregation: null });

const monthly = MONTHS.flatMap((month, m) =>
  CHANNELS.map((channel, c): Cell[] => [month, channel, value(m * 3 + c)]),
);
const monthlyHeader = {
  Mes: "date",
  Canal: "text",
  "Ventas (S/.)": "number",
} as const;
const byMonth = {
  x: use("Mes"),
  y: use("Ventas (S/.)"),
  color: use("Canal"),
};
const regional = REGIONS.flatMap((region, r) =>
  CHANNELS.map((channel, c): Cell[] => [region, channel, value(r * 3 + c)]),
);
const regionalHeader = {
  Región: "text",
  Canal: "text",
  Ventas: "number",
} as const;
const totals = REGIONS.map((region, r): Cell[] => [
  region,
  value(r),
  value(r) + 150,
]);
const totalsHeader = {
  Región: "text",
  Ventas: "number",
  Meta: "number",
} as const;
const sample = Array.from({ length: 90 }, (_, index): Cell[] => [
  CHANNELS[index % 3] ?? null,
  value(index),
  value(index + 7) * 2.5,
  (index % 10) / 20 + 0.1,
  index,
]);
const sampleHeader = {
  Canal: "text",
  Precio: "number",
  Costo: "number",
  Margen: "percentage",
  Orden: "number",
} as const;
const twoYears = ["2024-01-01", "2025-01-01"].flatMap((year, y) =>
  REGIONS.map((region, r): Cell[] => [year, region, value(y * 5 + r)]),
);
const ranking = MONTHS.slice(0, 6).flatMap((month, m) =>
  REGIONS.map((region, r): Cell[] => [month, region, ((r + m * 2) % 5) + 1]),
);
const days = Array.from({ length: 120 }, (_, day): Cell[] => [
  new Date(Date.UTC(2025, 0, 1 + day)).toISOString().slice(0, 10),
  value(day),
  value(day) + 300,
  value(day) - 200,
  value(day) + 90,
]);

/** One fixture for each chart type of this package. */
export const fixtures: Fixture[] = [
  ...(["line", "area", "stream", "sparkline"] as const).map((type) =>
    table(type, monthlyHeader, monthly, byMonth),
  ),
  table(
    "range-area",
    { Fecha: "date", Mínimo: "number", Máximo: "number" },
    days.map((row) => [row[0] ?? null, row[3] ?? null, row[2] ?? null]),
    { x: use("Fecha"), y: use("Mínimo"), y2: use("Máximo") },
  ),
  table("bump", { Mes: "date", Región: "text", Puesto: "number" }, ranking, {
    x: use("Mes"),
    y: use("Puesto"),
    color: use("Región"),
  }),
  table("slope", { Año: "date", Región: "text", Ventas: "number" }, twoYears, {
    x: use("Año"),
    y: use("Ventas"),
    color: use("Región"),
  }),
  table(
    "candlestick",
    {
      Fecha: "date",
      Apertura: "number",
      Máximo: "number",
      Mínimo: "number",
      Cierre: "number",
    },
    days.slice(0, 30),
    {
      x: use("Fecha"),
      open: use("Apertura"),
      high: use("Máximo"),
      low: use("Mínimo"),
      close: use("Cierre"),
    },
  ),
  table(
    "calendar",
    { Fecha: "date", Ventas: "number" },
    days.map((row) => row.slice(0, 2)),
    { x: use("Fecha"), color: use("Ventas") },
  ),
  table(
    "gantt",
    { Tarea: "text", Inicio: "date", Fin: "date" },
    [
      ["Diseño", "2025-01-06", "2025-02-14"],
      ["Desarrollo", "2025-02-03", "2025-05-30"],
      ["Pruebas", "2025-05-05", "2025-06-27"],
    ],
    { y: use("Tarea"), x: use("Inicio"), x2: use("Fin") },
  ),
  table("bar", totalsHeader, totals, { y: use("Región"), x: use("Ventas") }),
  table("grouped-bar", regionalHeader, regional, {
    x: use("Región"),
    y: use("Ventas"),
    group: use("Canal"),
  }),
  table("lollipop", totalsHeader, totals, {
    x: use("Región"),
    y: use("Ventas"),
  }),
  table("ranged-dot", regionalHeader, regional, {
    y: use("Región"),
    x: use("Ventas"),
    color: use("Canal"),
  }),
  table("bullet", totalsHeader, totals, {
    y: use("Región"),
    x: use("Ventas"),
    goal: use("Meta"),
  }),
  table("radar", regionalHeader, regional, {
    x: use("Región"),
    y: use("Ventas"),
    color: use("Canal"),
  }),
  table("stacked-bar", regionalHeader, regional, {
    x: use("Región"),
    y: use("Ventas"),
    color: use("Canal"),
  }),
  ...(["pie", "donut"] as const).map((type) =>
    table(type, totalsHeader, totals, {
      color: use("Región"),
      size: use("Ventas"),
    }),
  ),
  table("rose", totalsHeader, totals, { x: use("Región"), y: use("Ventas") }),
  table(
    "waterfall",
    { Concepto: "text", Monto: "number" },
    [
      ["Ingresos", 12500],
      ["Costos", -4200],
      ["Impuestos", -1800],
      ["Otros", 950],
    ],
    { x: use("Concepto"), y: use("Monto") },
  ),
  table(
    "pyramid",
    { Edad: "text", Sexo: "text", Personas: "number" },
    ["0-14", "15-29", "30-44", "45-59", "60+"].flatMap((age, a) =>
      ["Mujeres", "Hombres"].map((sex, s): Cell[] => [
        age,
        sex,
        value(a * 2 + s),
      ]),
    ),
    { y: use("Edad"), x: use("Personas"), color: use("Sexo") },
  ),
  table("histogram", sampleHeader, sample, { x: use("Precio") }),
  table("density", sampleHeader, sample, {
    x: use("Precio"),
    color: use("Canal"),
  }),
  table("ridgeline", sampleHeader, sample, {
    x: use("Precio"),
    y: use("Canal"),
  }),
  ...(["violin", "box", "strip"] as const).map((type) =>
    table(type, sampleHeader, sample, { x: use("Canal"), y: use("Precio") }),
  ),
  table("cumulative", sampleHeader, sample, { x: use("Precio") }),
  table("scatter", sampleHeader, sample, {
    x: use("Precio"),
    y: use("Margen"),
    color: use("Canal"),
    size: use("Costo"),
  }),
  table("regression", sampleHeader, sample, {
    x: use("Precio"),
    y: use("Costo"),
  }),
  table("connected-scatter", sampleHeader, sample.slice(0, 12), {
    x: use("Precio"),
    y: use("Costo"),
    order: use("Orden"),
  }),
  table("marginal", sampleHeader, sample, {
    x: use("Precio"),
    y: use("Costo"),
  }),
  table("heatmap", regionalHeader, regional, {
    x: use("Canal"),
    y: use("Región"),
    color: use("Ventas"),
  }),
  table(
    "choropleth",
    { País: "place", Ventas: "number" },
    ["Perú", "Chile", "Brasil", "España", "EE. UU."].map((country, c) => [
      country,
      value(c),
    ]),
    { place: use("País"), color: use("Ventas") },
  ),
  table(
    "point-map",
    { Ciudad: "text", Lat: "number", Lon: "number", Ventas: "number" },
    [
      ["Lima", -12.05, -77.04, 5120],
      ["Bogotá", 4.71, -74.07, 2510],
      ["Santiago", -33.45, -70.67, 3240],
    ],
    { latitude: use("Lat"), longitude: use("Lon"), size: use("Ventas") },
  ),
  table(
    "table",
    { ...regionalHeader, Margen: "percentage" },
    regional.map((row, index) => row.concat(index / 20)),
    {},
  ),
  table("bar-table", totalsHeader, totals, {
    y: use("Región"),
    x: use("Ventas"),
  }),
  table("indicator", totalsHeader, totals.slice(0, 2), {
    metric: use("Región"),
    value: use("Ventas"),
    goal: use("Meta"),
  }),
  table(
    "combined",
    { Mes: "date", Ventas: "number", Margen: "percentage" },
    MONTHS.map((month, m) => [month, value(m), 0.1 + m / 50]),
    { x: use("Mes"), y: use("Ventas"), y2: use("Margen") },
  ),
  table("funnel", totalsHeader, totals, {
    y: use("Región"),
    size: use("Ventas"),
  }),
  ...(["treemap", "sunburst", "tree"] as const).map((type) =>
    table(type, regionalHeader, regional, {
      color: use("Región"),
      detail: use("Canal"),
      size: use("Ventas"),
    }),
  ),
  table("parallel-coordinates", sampleHeader, sample, { color: use("Canal") }),
  table("gauge", totalsHeader, totals.slice(0, 2), {
    metric: use("Región"),
    value: use("Ventas"),
  }),
  ...(["sankey", "network"] as const).map((type) =>
    table(type, regionalHeader, regional, {
      x: use("Canal"),
      y: use("Región"),
      size: use("Ventas"),
    }),
  ),
];
