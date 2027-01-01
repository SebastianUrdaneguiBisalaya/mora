import { describe, expect, test } from "bun:test";

import { datasetSchema } from "@mora/core";

import { isPlace } from "./places";
import { toDataset } from "./to-dataset";

const column = (name: string, samples: string[]) =>
  isPlace({ name, type: "text", samples });

describe("isPlace", () => {
  test("recognizes countries in both languages, and their codes", () => {
    expect(column("destino", ["Perú", "BRASIL", "Estados Unidos"])).toBe(true);
    expect(
      column("market", ["Peru", "Brazil", "Germany", "Chile", "Other"]),
    ).toBe(true);
    expect(column("mercado", ["PE", "CL", "BR"])).toBe(true);
  });

  test("recognizes places by the header", () => {
    expect(column("Región", ["Lima", "Junín"])).toBe(true);
  });

  test("does not take other texts for places", () => {
    expect(column("activo", ["SI", "NO"])).toBe(false);
    expect(column("canal", ["En línea", "Tienda", "Chile"])).toBe(false);
    expect(column("Departamento", ["Ventas", "Finanzas"])).toBe(false);
  });
});

test("toDataset keeps what is needed to import the file again", () => {
  const dataset = toDataset(
    {
      rowsId: crypto.randomUUID(),
      name: "ventas.xlsx",
      path: "/datos/ventas.xlsx",
    },
    {
      columns: [
        { name: "País", type: "text", samples: ["Perú"] },
        { name: "Ventas", type: "number", samples: [] },
      ],
      rowCount: 3,
      file: {
        format: "excel",
        sizeInBytes: 10,
        modifiedAt: Date.UTC(2026, 0, 2),
        sheet: "Hoja1",
        sheets: ["Hoja1"],
      },
    },
  );
  expect(
    datasetSchema.parse({ ...dataset, id: crypto.randomUUID() }),
  ).toMatchObject({
    columns: [
      { name: "País", type: "place" },
      { name: "Ventas", type: "number" },
    ],
    source: {
      kind: "file",
      path: "/datos/ventas.xlsx",
      sheet: "Hoja1",
      modifiedAt: "2026-01-02T00:00:00.000Z",
    },
  });
});
