import { Database as Sqlite } from "bun:sqlite";
import { beforeEach, describe, expect, test } from "bun:test";

import {
  type Brand,
  type ChartContent,
  type Dataset,
  type MapShapes,
  nextOffset,
  type Piece,
  type Project,
  readAllPages,
  type Step,
} from "@mora/core";

import { type Database, openDatabase } from "./database";
import type { SqlRow } from "./driver";
import type { ProjectQuery } from "./projects";
import { type Draft, NotFoundError } from "./repository";
import { createTestDriver } from "./testing";

const draftProject = (name: string): Draft<Project> => ({
  name,
  brandId: null,
  theme: { origin: "mora", key: "editorial" },
  themeDraft: null,
  datasetIds: [],
  steps: {},
});

/** The listed projects, without their summary. */
const listProjects = async () =>
  (await db.projects.list()).items.map(({ project }) => project);

const draftPiece = (projectId: string): Draft<Piece> => ({
  projectId,
  name: "Report 1",
  format: { kind: "a4" },
  frame: { x: 0, y: 0, width: 794, height: 1123 },
  content: { kind: "composition", elements: [] },
});

const draftDataset = (name: string): Draft<Dataset> => ({
  name,
  source: { kind: "pasted" },
  columns: [{ name: "Month", type: "date" }],
  rowsId: crypto.randomUUID(),
  rowCount: 1,
  importedAt: "2026-01-02T00:00:00.000Z",
});

/** What the Rust crate does when it imports a table. */
const createRows = ({ rowsId }: Dataset) => {
  const name = `rows_${rowsId.replaceAll("-", "")}`;
  sqlite.run(`CREATE TABLE ${name} (c0)`);
  return name;
};

let sqlite: Sqlite;
let db: Database;

/** Dates have milliseconds; without this two writes could share one. */
const tick = () => Bun.sleep(2);

beforeEach(async () => {
  sqlite = new Sqlite(":memory:", { strict: true });
  db = await openDatabase(createTestDriver(sqlite));
});

const photo = (content: string) => ({
  mediaType: "image/png" as const,
  content,
});

const file = (path: string, name: string): Draft<Dataset> => ({
  ...draftDataset(name),
  source: {
    kind: "file",
    path,
    format: "csv",
    sheet: null,
    sheets: [],
    sizeInBytes: 1,
    modifiedAt: "2026-01-02T00:00:00.000Z",
  },
});

describe("repositories", () => {
  test("create, read, update and delete", async () => {
    const project = await db.projects.create(draftProject("Sales"));
    expect(await db.projects.get(project.id)).toEqual(project);
    await tick();

    const renamed = await db.projects.update(project.id, { name: "Exports" });
    expect(renamed).toEqual({
      ...project,
      name: "Exports",
      updatedAt: renamed.updatedAt,
    });
    expect(renamed.updatedAt > project.updatedAt).toBe(true);
    expect(await listProjects()).toEqual([renamed]);

    await db.projects.delete(project.id);
    expect(await db.projects.get(project.id)).toBeNull();
    expect(await listProjects()).toEqual([]);
    await expect(db.projects.update(project.id, { name: "x" })).rejects.toThrow(
      NotFoundError,
    );
    await expect(db.projects.delete(project.id)).rejects.toThrow(NotFoundError);
  });

  test("invalid changes are not stored", async () => {
    const project = await db.projects.create(draftProject("Sales"));
    await expect(
      db.projects.update(project.id, { name: "" }),
    ).rejects.toThrow();
    await expect(db.projects.create(draftProject(""))).rejects.toThrow();
    expect(await listProjects()).toEqual([project]);
  });

  test("simultaneous updates are all kept", async () => {
    const { id } = await db.projects.create(draftProject("Sales"));
    const datasetId = crypto.randomUUID();
    await Promise.all([
      db.projects.update(id, { name: "Exports" }),
      db.projects.update(id, { datasetIds: [datasetId] }),
    ]);
    expect(await db.projects.get(id)).toMatchObject({
      name: "Exports",
      datasetIds: [datasetId],
    });
  });

  test("editing a piece moves its project to the top", async () => {
    const first = await db.projects.create(draftProject("First"));
    await tick();
    const second = await db.projects.create(draftProject("Second"));
    await tick();
    const piece = await db.pieces.create(draftPiece(first.id));
    const [top, bottom] = await listProjects();
    expect(top).toEqual({ ...first, updatedAt: piece.updatedAt });
    expect(bottom).toEqual(second);
    expect(await db.pieces.listByProject(first.id)).toEqual([piece]);
    expect(await db.pieces.listByProject(second.id)).toEqual([]);
  });

  test("projects are searched, filtered and read in pages", async () => {
    const brandId = crypto.randomUUID();
    for (const name of ["Ventas en Perú", "Ventas 100%", "Costos"]) {
      // One after the other, so their order is known.
      // oxlint-disable-next-line no-await-in-loop
      await db.projects.create({
        ...draftProject(name),
        brandId: name === "Costos" ? null : brandId,
      });
      // oxlint-disable-next-line no-await-in-loop
      await tick();
    }
    const names = async (query: ProjectQuery) =>
      (await db.projects.list(query)).items.map(({ project }) => project.name);
    expect(await names({ search: "PERU" })).toEqual(["Ventas en Perú"]);
    expect(await names({ search: "%" })).toEqual(["Ventas 100%"]);
    expect(await names({ search: "cos", brandId })).toEqual([]);

    const first = await db.projects.list({ brandId, limit: 1 });
    expect(first).toMatchObject({ offset: 0, total: 2 });
    expect(nextOffset(first)).toBe(1);
    const second = await db.projects.list({ brandId, limit: 1, offset: 1 });
    expect(second.items[0]?.project.name).toBe("Ventas en Perú");
    expect(nextOffset(second)).toBeNull();
    expect(
      await readAllPages((request) =>
        db.projects.list({ ...request, limit: 1 }),
      ),
    ).toHaveLength(3);
  });

  test("clearing the last preview does not edit the project", async () => {
    const project = await db.projects.create(draftProject("Preview"));
    await db.projects.saveThumbnail(project.id, "<svg/>");
    await tick();
    await db.projects.saveThumbnail(project.id, null);
    expect((await db.projects.list()).items[0]).toMatchObject({
      thumbnail: null,
      project,
    });
  });

  test("duplicating copies the pieces and the thumbnail", async () => {
    const original = await db.projects.create(draftProject("Sales"));
    await db.pieces.create(draftPiece(original.id));
    await db.projects.saveThumbnail(original.id, "<svg/>");
    await tick();

    const copy = await db.projects.duplicate(original.id, "Sales (copy)");
    const [listed] = (await db.projects.list()).items;
    expect(listed).toEqual({
      project: copy,
      pieceCount: 1,
      isSingleChart: false,
      thumbnail: "<svg/>",
    });
    const [piece] = await db.pieces.listByProject(copy.id);
    await db.pieces.delete(piece?.id ?? "");
    expect(await db.pieces.listByProject(original.id)).toHaveLength(1);
  });

  test("a piece needs an existing project", async () => {
    await expect(
      db.pieces.create(draftPiece(crypto.randomUUID())),
    ).rejects.toThrow();
  });

  test("images keep their content", async () => {
    const image = await db.images.create({
      mediaType: "image/png",
      content: "iVBORw0KGgo=",
    });
    expect(await db.images.get(image.id)).toEqual({
      ...image,
      content: "iVBORw0KGgo=",
    });
  });

  test("the profile is a single record", async () => {
    expect(await db.profile.get()).toBeNull();
    const draft = {
      firstName: "Ana",
      lastName: "Quispe",
      photoId: null,
      language: "es",
      appearance: "system",
      numberFormat: "comma-dot",
      timeZone: "America/Lima",
      timeFormat: "24h",
    } as const;
    const first = await db.profile.save(draft);
    await tick();
    const second = await db.profile.save({ ...draft, language: "en" });
    expect(second.createdAt).toBe(first.createdAt);
    expect(await db.profile.get()).toEqual(second);

    const withPhoto = await db.profile.save(draft, photo("Zmlyc3Q="));
    const firstPhoto = withPhoto.photoId ?? "";
    expect(await db.images.get(firstPhoto)).toMatchObject(photo("Zmlyc3Q="));
    const changed = await db.profile.save(draft, photo("c2Vjb25k"));
    expect(await db.images.get(firstPhoto)).toBeNull();
    expect(await db.images.get(changed.photoId ?? "")).toMatchObject(
      photo("c2Vjb25k"),
    );

    const renamed = await db.profile.update({ firstName: "Grace" });
    expect(renamed).toEqual({
      ...changed,
      firstName: "Grace",
      updatedAt: renamed.updatedAt,
    });

    await db.profile.delete();
    expect(await db.profile.get()).toBeNull();
  });
});

describe("deleted records", () => {
  test("a deleted project can be restored with its pieces", async () => {
    const project = await db.projects.create(draftProject("Sales"));
    const piece = await db.pieces.create(draftPiece(project.id));
    await db.projects.delete(project.id);
    expect(await db.projects.restore(project.id)).toMatchObject({
      id: project.id,
      name: "Sales",
    });
    expect(await db.pieces.listByProject(project.id)).toEqual([piece]);
  });

  test("reopening erases their content and keeps the mark", async () => {
    const kept = await db.projects.create(draftProject("Kept"));
    const project = await db.projects.create(draftProject("Secret"));
    const piece = await db.pieces.create(draftPiece(project.id));
    const image = await db.images.create({
      mediaType: "image/png",
      content: "iVBORw0KGgo=",
    });
    await db.projects.saveThumbnail(project.id, "<svg/>");
    await db.projects.delete(project.id);
    await db.images.delete(image.id);

    db = await openDatabase(createTestDriver(sqlite));
    for (const [table, id] of [
      ["projects", project.id],
      ["pieces", piece.id],
      ["images", image.id],
    ] as const) {
      const row = sqlite
        .query<SqlRow, [string]>(`SELECT * FROM ${table} WHERE id = ?`)
        .get(id);
      expect(row?.data).toBeNull();
      expect(row?.content ?? null).toBeNull();
      expect(row?.thumbnail ?? null).toBeNull();
      expect(row?.search_name ?? null).toBeNull();
      expect(row?.deleted_at).toBeString();
    }
    await expect(db.projects.restore(project.id)).rejects.toThrow(
      NotFoundError,
    );
    expect(await listProjects()).toEqual([kept]);
  });
});

describe("datasets", () => {
  test("simultaneous imports are all added to the project", async () => {
    const { id } = await db.projects.create(draftProject("Sales"));
    const added = await Promise.all(
      ["a.csv", "b.csv"].map((name) =>
        db.datasets.createInProject(id, draftDataset(name)),
      ),
    );
    expect(await db.datasets.listByProject(id)).toEqual(added);
    expect((await db.projects.get(id))?.datasetIds).toEqual(
      added.map((dataset) => dataset.id),
    );
    await expect(
      db.datasets.createInProject(crypto.randomUUID(), draftDataset("c.csv")),
    ).rejects.toThrow(NotFoundError);
  });

  test("can leave a project and come back", async () => {
    const { id } = await db.projects.create(draftProject("Sales"));
    const first = await db.datasets.createInProject(id, draftDataset("a.csv"));
    const second = await db.datasets.createInProject(id, draftDataset("b.csv"));
    await db.datasets.removeFromProject(id, first.id);
    expect(await db.datasets.listByProject(id)).toEqual([second]);
    await db.datasets.addToProject(id, first.id);
    expect((await db.projects.get(id))?.datasetIds).toEqual([
      second.id,
      first.id,
    ]);
  });

  test("steps are stored for each dataset", async () => {
    const { id } = await db.projects.create(draftProject("Sales"));
    const [first, second] = [crypto.randomUUID(), crypto.randomUUID()];
    const step: Step = {
      kind: "filter",
      column: 'The "best"',
      operator: "is-empty",
    };
    await Promise.all([
      db.projects.setSteps(id, first, [step]),
      db.projects.setSteps(id, second, [step, step]),
    ]);
    await db.projects.setSteps(id, first, []);
    expect((await db.projects.get(id))?.steps).toEqual({
      [first]: [],
      [second]: [step, step],
    });
  });

  test("steps can be stored in a project from an older version", async () => {
    const { id } = await db.projects.create(draftProject("Sales"));
    sqlite.run(
      `UPDATE projects SET data = json_remove(json_set(data, '$.version', 1), '$.data.steps')`,
    );
    const datasetId = crypto.randomUUID();
    const step: Step = { kind: "filter", column: "A", operator: "is-empty" };
    await db.projects.setSteps(id, datasetId, [step]);
    expect((await db.projects.get(id))?.steps).toEqual({ [datasetId]: [step] });
  });

  test("recent files appear once, the latest first", async () => {
    const { id } = await db.projects.create(draftProject("Sales"));
    for (const draft of [
      file("/a.csv", "old"),
      file("/b.csv", "b"),
      draftDataset("pasted"),
      file("/a.csv", "new"),
    ]) {
      // oxlint-disable-next-line no-await-in-loop
      await db.datasets.createInProject(id, draft);
      // oxlint-disable-next-line no-await-in-loop
      await tick();
    }
    const names = async (limit: number) =>
      (await db.datasets.listRecentFiles(limit)).map(({ name }) => name);
    expect(await names(5)).toEqual(["new", "b"]);
    expect(await names(1)).toEqual(["new"]);
  });

  test("recent files leave out those that no project uses", async () => {
    const { id } = await db.projects.create(draftProject("Sales"));
    const dataset = await db.datasets.createInProject(id, file("/a.csv", "a"));
    const names = async () =>
      (await db.datasets.listRecentFiles(5)).map(({ name }) => name);

    await db.datasets.removeFromProject(id, dataset.id);
    expect(await names()).toEqual([]);
    await db.datasets.addToProject(id, dataset.id);
    expect(await names()).toEqual(["a"]);
    await db.projects.delete(id);
    expect(await names()).toEqual([]);
  });

  test("counts the pieces that draw a dataset", async () => {
    const { id } = await db.projects.create(draftProject("Sales"));
    const datasetId = crypto.randomUUID();
    const chart: ChartContent = {
      kind: "chart",
      title: "",
      subtitle: "",
      source: "",
      showLogo: false,
      chart: { type: "bar", datasetId, encodings: {}, options: {} },
      notes: [],
      style: {},
    };
    const frame = { x: 0, y: 0, width: 10, height: 10 };
    const element = { ...chart, id: crypto.randomUUID(), frame };
    await db.pieces.create({ ...draftPiece(id), content: chart });
    await db.pieces.create({
      ...draftPiece(id),
      content: { kind: "composition", elements: [element, element] },
    });
    await db.pieces.create(draftPiece(id));
    expect(await db.pieces.countByDataset(id, datasetId)).toBe(2);
    expect(await db.pieces.countByDataset(id, crypto.randomUUID())).toBe(0);
  });

  test("reopening erases the rows no project uses", async () => {
    const project = await db.projects.create(draftProject("Sales"));
    const copied = await db.datasets.createInProject(
      project.id,
      draftDataset("copied.csv"),
    );
    const copy = await db.projects.duplicate(project.id, "Copy");
    const unused = await db.datasets.createInProject(
      project.id,
      draftDataset("unused.csv"),
    );
    const kept = createRows(copied);
    createRows(unused);
    sqlite.run("CREATE TABLE rows_0123456789abcdef0123456789abcdef (c0)");
    await db.projects.delete(project.id);

    db = await openDatabase(createTestDriver(sqlite));
    expect(await db.datasets.listByProject(copy.id)).toEqual([copied]);
    expect(await db.datasets.get(unused.id)).toBeNull();
    expect(
      sqlite
        .query("SELECT name FROM sqlite_schema WHERE name GLOB 'rows_*'")
        .all(),
    ).toEqual([{ name: kept }]);
  });
});

const draftBrand = (
  name: string,
  overrides: Partial<Draft<Brand>> = {},
): Draft<Brand> => ({
  name,
  logoId: null,
  colors: [{ name: "Primary", value: "#5b2fb8" }],
  titleFont: "DM Sans",
  textFont: "Manrope",
  sourceText: "",
  showLogoOnExport: true,
  useInNewProjects: false,
  ...overrides,
});

test("counts the projects that use each theme of the user", async () => {
  const { id } = await db.themes.create({
    name: "Mine",
    library: null,
    tokens: {
      seriesColors: ["#b3261e"],
      background: "#ffffff",
      textColor: "#171717",
      gridColor: "#e5e5e5",
      titleFont: "DM Sans",
      textFont: "Manrope",
      grid: "horizontal",
      lineWidth: 3,
      directLabels: true,
    },
  });
  const theme = { origin: "custom" as const, id };
  await db.projects.create({ ...draftProject("One"), theme });
  const deleted = await db.projects.create({ ...draftProject("Two"), theme });
  await db.projects.create(draftProject("Three"));
  await db.projects.delete(deleted.id);

  expect(await db.themes.countProjects()).toEqual({ [id]: 1 });
});

test("remembers how pieces were exported without editing them", async () => {
  await db.profile.save({
    firstName: "Ana",
    lastName: "Paz",
    photoId: null,
    language: "es",
    appearance: "system",
    numberFormat: "comma-dot",
    timeZone: "America/Lima",
    timeFormat: "24h",
  });
  const project = await db.projects.create(draftProject("Sales"));
  const piece = await db.pieces.create(draftPiece(project.id));
  const other = await db.pieces.create(draftPiece(project.id));
  const edited = await db.projects.get(project.id);
  expect(await db.exports.get(project.id)).toEqual({
    folder: null,
    formats: {},
  });

  const choices = {
    folder: "/exports",
    formats: { [piece.id]: "pdf" as const },
  };
  await db.exports.save(choices);
  await db.profile.update({ firstName: "Eva" });
  await db.pieces.update(piece.id, { format: { kind: "x" } });
  expect(await db.exports.get(project.id)).toEqual(choices);
  expect(await db.pieces.get(other.id)).toEqual(other);
  expect((await db.projects.get(project.id))?.name).toBe(edited?.name ?? "");

  sqlite.run("UPDATE pieces SET export_format = 'gif'");
  expect((await db.exports.get(project.id)).formats).toEqual({});
});

describe("brands and image validation", () => {
  test("images validate media type and non-empty content", async () => {
    const svg = await db.images.create({
      mediaType: "image/svg+xml",
      content: btoa("<svg xmlns='http://www.w3.org/2000/svg'/>"),
    });
    expect(await db.images.get(svg.id)).toMatchObject({
      mediaType: "image/svg+xml",
    });
    await expect(
      db.images.create(
        JSON.parse('{"mediaType":"image/gif","content":"R0lGODlh"}'),
      ),
    ).rejects.toThrow();
    await expect(
      db.images.create({ mediaType: "image/png", content: "" }),
    ).rejects.toThrow();
  });

  test("only one brand can be used in new projects", async () => {
    const first = await db.brands.create(
      draftBrand("Alpha", { useInNewProjects: true }),
    );
    const second = await db.brands.create(
      draftBrand("Beta", { useInNewProjects: true }),
    );
    expect((await db.brands.get(first.id))?.useInNewProjects).toBe(false);
    expect((await db.brands.get(second.id))?.useInNewProjects).toBe(true);

    await db.brands.update(first.id, { useInNewProjects: true });
    expect((await db.brands.get(first.id))?.useInNewProjects).toBe(true);
    expect((await db.brands.get(second.id))?.useInNewProjects).toBe(false);
  });

  test("swaps, removes and restores logos atomically", async () => {
    const brand = await db.brands.create(draftBrand("Alpha"));
    const first = await db.brands.setLogo(brand.id, photo("Zmlyc3Q="));
    expect(first.previousLogoId).toBeNull();
    const firstLogoId = first.brand.logoId ?? "";
    expect(await db.images.get(firstLogoId)).toMatchObject(photo("Zmlyc3Q="));

    const second = await db.brands.setLogo(brand.id, photo("c2Vjb25k"));
    expect(second.previousLogoId).toBe(firstLogoId);
    const secondLogoId = second.brand.logoId ?? "";
    expect(await db.images.get(firstLogoId)).toBeNull();
    expect(await db.images.get(secondLogoId)).toMatchObject(photo("c2Vjb25k"));

    await db.brands.restoreLogo(brand.id, firstLogoId, secondLogoId);
    expect((await db.brands.get(brand.id))?.logoId).toBe(firstLogoId);
    expect(await db.images.get(firstLogoId)).toMatchObject(photo("Zmlyc3Q="));
    expect(await db.images.get(secondLogoId)).toBeNull();

    const removed = await db.brands.removeLogo(brand.id);
    expect(removed.brand.logoId).toBeNull();
    expect(removed.previousLogoId).toBe(firstLogoId);
    expect(await db.images.get(firstLogoId)).toBeNull();
  });

  test("counts projects, unlinks on delete and re-attaches on restore", async () => {
    const alpha = await db.brands.create(
      draftBrand("Alpha", { useInNewProjects: true }),
    );
    const beta = await db.brands.create(draftBrand("Beta"));
    const p1 = await db.projects.create({
      ...draftProject("One"),
      brandId: alpha.id,
    });
    const p2 = await db.projects.create({
      ...draftProject("Two"),
      brandId: alpha.id,
    });
    const p3 = await db.projects.create({
      ...draftProject("Three"),
      brandId: beta.id,
    });
    await db.projects.delete(p3.id);

    expect(await db.brands.countProjects()).toEqual({ [alpha.id]: 2 });

    const affected = await db.brands.deleteWithProjects(alpha.id);
    expect(affected.toSorted()).toEqual([p1.id, p2.id].toSorted());
    expect(await db.brands.get(alpha.id)).toBeNull();
    expect((await db.projects.get(p1.id))?.brandId).toBeNull();
    expect((await db.projects.get(p2.id))?.brandId).toBeNull();
    expect(await db.brands.countProjects()).toEqual({});

    await db.brands.update(beta.id, { useInNewProjects: true });
    await db.brands.restoreWithProjects(alpha.id, affected);
    expect((await db.brands.get(alpha.id))?.useInNewProjects).toBe(true);
    expect((await db.brands.get(beta.id))?.useInNewProjects).toBe(false);
    expect((await db.projects.get(p1.id))?.brandId).toBe(alpha.id);
    expect((await db.projects.get(p2.id))?.brandId).toBe(alpha.id);
    expect(await db.brands.countProjects()).toEqual({ [alpha.id]: 2 });
  });
});

const ago = (hours: number) =>
  new Date(Date.now() - hours * 3_600_000).toISOString();

test("new versions are looked for until the user says no", async () => {
  expect(await db.updates.getSettings()).toEqual({
    checkOnOpen: true,
    lastCheckedAt: null,
  });
  const lastCheckedAt = new Date().toISOString();
  await db.updates.updateSettings({ lastCheckedAt });
  await db.updates.updateSettings({ checkOnOpen: false });
  expect(await db.updates.getSettings()).toEqual({
    checkOnOpen: false,
    lastCheckedAt,
  });
});

test("maps keep their shapes until they are deleted for good", async () => {
  const shapes: MapShapes = {
    type: "FeatureCollection",
    center: null,
    features: [
      {
        type: "Feature",
        id: "1",
        properties: { name: "Lima", code: "PE-LMA", parent: null },
        geometry: {
          type: "MultiPolygon",
          coordinates: [
            [
              [
                [0, 0],
                [0, 1],
                [1, 1],
                [0, 0],
              ],
            ],
          ],
        },
      },
    ],
  };
  const map = await db.maps.create(
    {
      name: "Regions",
      source: { kind: "import", fileName: "regions.geojson" },
      credit: "",
      placeCount: 1,
    },
    shapes,
  );
  expect(await db.maps.getShapes(map.id)).toEqual(shapes);

  const { id } = await db.projects.create(draftProject("Sales"));
  const chart: ChartContent = {
    kind: "chart",
    title: "",
    subtitle: "",
    source: "",
    showLogo: false,
    chart: {
      type: "choropleth",
      datasetId: crypto.randomUUID(),
      encodings: {},
      options: { region: map.id },
    },
    notes: [],
    style: {},
  };
  const element = {
    ...chart,
    id: crypto.randomUUID(),
    frame: { x: 0, y: 0, width: 10, height: 10 },
  };
  await db.pieces.create({ ...draftPiece(id), content: chart });
  await db.pieces.create({
    ...draftPiece(id),
    content: { kind: "composition", elements: [element, element] },
  });
  await db.pieces.create(draftPiece(id));
  expect(await db.maps.countPieces(map.id)).toBe(2);

  await db.maps.delete(map.id);
  expect(await db.maps.getShapes(map.id)).toBeNull();
  await db.maps.restore(map.id);
  expect(await db.maps.getShapes(map.id)).toEqual(shapes);
  await db.maps.delete(map.id);
  db = await openDatabase(createTestDriver(sqlite));
  expect(
    sqlite.query<SqlRow, []>("SELECT data, shapes FROM maps").get(),
  ).toEqual({ data: null, shapes: null });
});

const font = (family: string, weight: number, content: string) => ({
  family,
  weight,
  italic: false,
  content,
});

test("typefaces are stored by family, and what uses them is counted", async () => {
  await db.typefaces.add([
    font("Mine", 400, "AAAA"),
    font("Mine", 700, "BBBB"),
    font("Other", 400, "CCCC"),
  ]);
  // The same weight again replaces the one before.
  await db.typefaces.add([font("Mine", 400, "DDDD")]);
  const contents = async () =>
    (await db.typefaces.readFamily("Mine")).map(({ content }) => content);
  expect(await contents()).toEqual(["BBBB", "DDDD"]);
  await expect(
    db.typefaces.add([font("Mi'; }", 400, "AAAA")]),
  ).rejects.toThrow();

  const project = await db.projects.create(draftProject("Sales"));
  const chart: ChartContent = {
    kind: "chart",
    title: "",
    subtitle: "",
    source: "",
    showLogo: false,
    chart: {
      type: "bar",
      datasetId: crypto.randomUUID(),
      encodings: {},
      options: {},
    },
    notes: [],
    style: { titleFont: "Mine" },
  };
  const element = {
    ...chart,
    id: crypto.randomUUID(),
    frame: { x: 0, y: 0, width: 10, height: 10 },
  };
  expect(await db.typefaces.countUses("Mine")).toBe(0);
  await db.pieces.create({ ...draftPiece(project.id), content: chart });
  await db.pieces.create({
    ...draftPiece(project.id),
    content: { kind: "composition", elements: [element] },
  });
  await db.brands.create({
    name: "Brand",
    logoId: null,
    colors: [{ name: "Blue", value: "#0000ff" }],
    titleFont: "Manrope",
    textFont: "Mine",
    sourceText: "",
    showLogoOnExport: false,
    useInNewProjects: false,
  });
  // The project once, although two of its pieces use it.
  expect(await db.typefaces.countUses("Mine")).toBe(2);
  expect(await db.typefaces.countUses("Other")).toBe(0);

  const ids = await db.typefaces.deleteFamily("Mine");
  expect(await contents()).toEqual([]);
  await db.typefaces.restore(ids);
  expect(await contents()).toEqual(["BBBB", "DDDD"]);
  await db.typefaces.deleteFamily("Mine");
  db = await openDatabase(createTestDriver(sqlite));
  expect(
    sqlite
      .query<SqlRow, []>(
        "SELECT data, content FROM typefaces WHERE deleted_at IS NOT NULL",
      )
      .all(),
  ).toEqual(Array.from({ length: 3 }, () => ({ data: null, content: null })));
});

describe("agents", () => {
  test("starts closed, and without letting them delete", async () => {
    expect(await db.agents.getSettings()).toEqual({
      connect: false,
      port: 4317,
      readFiles: true,
      edit: true,
      export: true,
      delete: false,
    });
    await db.agents.updateSettings({ delete: true });
    await db.agents.updateSettings({ export: false, port: 5000 });
    expect(await db.agents.getSettings()).toMatchObject({
      port: 5000,
      export: false,
      delete: true,
    });
  });

  test("activity lists only today, the last first, and forgets the rest", async () => {
    const old = sqlite.prepare(
      "INSERT INTO agent_activity (kind, name, created_at) VALUES ('file-read', ?, ?)",
    );
    old.run("Yesterday", ago(24));
    old.run("Long ago", ago(72));
    await db.agents.record({ kind: "file-read", name: "a.csv", project: "P" });
    await db.agents.record({
      kind: "project-created",
      name: "New",
      project: null,
    });

    const today = await db.agents.listToday("America/Lima", { limit: 1 });
    expect(today.total).toBe(2);
    expect(today.items).toMatchObject([
      { kind: "project-created", name: "New", project: null },
    ]);
    const left = sqlite.query("SELECT name FROM agent_activity ORDER BY id");
    expect(left.values().flat()).toEqual(["Yesterday", "a.csv", "New"]);
  });
});
