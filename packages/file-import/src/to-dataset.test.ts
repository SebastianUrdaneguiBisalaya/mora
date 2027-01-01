import { describe, expect, test } from "bun:test";

import { datasetSchema } from "@mora/core";

import { isPlace } from "./places";
import { sharedColumns, sourceStatus } from "./source-status";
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

test("a source is compared with the file as it is now", () => {
  const modifiedAt = Date.UTC(2026, 0, 2);
  const dataset = {
    id: crypto.randomUUID(),
    ...toDataset(
      { rowsId: crypto.randomUUID(), name: "a.csv", path: "/a.csv" },
      {
        columns: [{ name: "A", type: "text", samples: [] }],
        rowCount: 1,
        file: {
          format: "csv",
          sizeInBytes: 10,
          modifiedAt,
          sheet: null,
          sheets: [],
        },
      },
    ),
  };
  const same = { sizeInBytes: 10, modifiedAt };
  expect(sourceStatus(dataset, same)).toBe("current");
  expect(sourceStatus(dataset, { ...same, sizeInBytes: 11 })).toBe("changed");
  expect(sourceStatus(dataset, { ...same, modifiedAt: 1 })).toBe("changed");
  expect(sourceStatus(dataset, null)).toBe("missing");
  expect(sourceStatus({ ...dataset, source: { kind: "pasted" } }, null)).toBe(
    "current",
  );
});

const table = (...names: string[]) => ({
  columns: names.map((name) => ({ name, type: "text" as const })),
});

test("two imports share the columns with the same name", () => {
  expect(sharedColumns(table("A", "B", "C"), table("C", "D", "A"))).toEqual([
    [0, 2],
    [2, 0],
  ]);
});
