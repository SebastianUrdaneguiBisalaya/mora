import { Database as Sqlite } from "bun:sqlite";
import { beforeEach, describe, expect, test } from "bun:test";

import type { Piece, Project } from "@mora/core";

import { type Database, openDatabase } from "./database";
import type { Driver, SqlRow } from "./driver";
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

const draftPiece = (projectId: string): Draft<Piece> => ({
  projectId,
  format: { kind: "a4" },
  frame: { x: 0, y: 0, width: 794, height: 1123 },
  content: { kind: "composition", elements: [] },
});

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
    expect(await db.projects.list()).toEqual([renamed]);

    await db.projects.delete(project.id);
    expect(await db.projects.get(project.id)).toBeNull();
    expect(await db.projects.list()).toEqual([]);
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
    expect(await db.projects.list()).toEqual([project]);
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
    const [top, bottom] = await db.projects.list();
    expect(top).toEqual({ ...first, updatedAt: piece.updatedAt });
    expect(bottom).toEqual(second);
    expect(await db.pieces.listByProject(first.id)).toEqual([piece]);
    expect(await db.pieces.listByProject(second.id)).toEqual([]);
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
      expect(row?.deleted_at).toBeString();
    }
    await expect(db.projects.restore(project.id)).rejects.toThrow(
      NotFoundError,
    );
    expect(await db.projects.list()).toEqual([kept]);
  });
});
