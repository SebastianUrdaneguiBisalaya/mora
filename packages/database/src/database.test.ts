import { Database as Sqlite } from "bun:sqlite";
import { beforeEach, describe, expect, test } from "bun:test";

import {
  type Dataset,
  nextOffset,
  type Piece,
  type Project,
  readAllPages,
} from "@mora/core";

import { type Database, openDatabase } from "./database";
import type { Driver, SqlRow } from "./driver";
import type { ProjectQuery } from "./projects";
import { type Draft, NotFoundError } from "./repository";

/** Same contract as the Rust crate, which has its own tests. */
const createDriver = (sqlite: Sqlite): Driver => ({
  open: async (migrations) => {
    const version = sqlite
      .query<{ user_version: number }, []>("PRAGMA user_version")
      .get();
    sqlite.transaction(() => {
      for (const sql of migrations.slice(version?.user_version))
        sqlite.run(sql);
      sqlite.run(`PRAGMA user_version = ${migrations.length}`);
    })();
    sqlite.run("PRAGMA foreign_keys = ON");
  },
  run: async (statements) =>
    sqlite.transaction(() =>
      statements.map(({ sql, params = [] }) =>
        sqlite.query<SqlRow, (string | number | null)[]>(sql).all(...params),
      ),
    )(),
});

const draftProject = (name: string): Draft<Project> => ({
  name,
  brandId: null,
  theme: { origin: "mora", key: "editorial" },
  datasetIds: [],
});

/** The listed projects, without their summary. */
const listProjects = async () =>
  (await db.projects.list()).items.map(({ project }) => project);

const draftPiece = (projectId: string): Draft<Piece> => ({
  projectId,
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
  db = await openDatabase(createDriver(sqlite));
});

const photo = (content: string) => ({
  mediaType: "image/png" as const,
  content,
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

    db = await openDatabase(createDriver(sqlite));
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

    db = await openDatabase(createDriver(sqlite));
    expect(await db.datasets.listByProject(copy.id)).toEqual([copied]);
    expect(await db.datasets.get(unused.id)).toBeNull();
    expect(
      sqlite
        .query("SELECT name FROM sqlite_schema WHERE name GLOB 'rows_*'")
        .all(),
    ).toEqual([{ name: kept }]);
  });
});
