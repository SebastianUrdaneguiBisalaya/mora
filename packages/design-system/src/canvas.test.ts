import { expect, test } from "bun:test";

import type { Piece } from "@mora/core";

import { createHistory } from "./history";
import { insertElement, pieceBounds, reformat, resized } from "./pieces";

test("formats preserve placement and scale composition coordinates", () => {
  const frame = { x: -10, y: 10, width: 800, height: 450 };
  const piece: Piece = {
    id: "id",
    projectId: "project",
    name: null,
    createdAt: "",
    updatedAt: "",
    frame,
    format: { kind: "x" },
    content: {
      kind: "composition",
      elements: [
        { kind: "text", role: "body", text: "hello", id: "text", frame },
      ],
    },
  };
  const square = reformat(piece, {
    kind: "custom",
    size: { width: 1600, height: 1600 },
  });
  expect(square).toMatchObject({
    frame: { ...frame, height: 800 },
    content: { elements: [{ frame: { width: 800, height: 800 } }] },
  });
  expect(resized(square, frame).frame).toEqual(frame);
  expect(resized(piece, { ...frame, height: 900 }).frame).toEqual(frame);
});

test("failed undo remains available and a new edit drops redo", async () => {
  const history = createHistory();
  let fail = true;
  const command = {
    undo: async () => {
      if (fail) throw new Error("busy");
      return null;
    },
    redo: async () => "piece",
  };
  history.record(command);
  await expect(history.undo()).rejects.toThrow("busy");
  fail = false;
  expect(await history.undo()).toBeNull();
  expect(await history.redo()).toBe("piece");
  await history.undo();
  history.record(command);
  expect(history.canRedo).toBe(false);
});

test("adding elements keeps the previous sheet reversible and makes room for the new one", () => {
  const item = { kind: "text", role: "title", text: "Sales" } as const;
  const content = insertElement(undefined, item);
  const sheet: Piece = {
    id: "first",
    projectId: "p",
    name: null,
    createdAt: "",
    updatedAt: "",
    frame: { x: -8, y: 6, width: 800, height: 450 },
    format: { kind: "x" },
    content,
  };
  const next = insertElement(sheet, item);
  if (next.kind !== "composition" || content.kind !== "composition")
    throw new Error("Expected a composition");
  expect(content.elements).toHaveLength(1);
  expect(next.elements).toHaveLength(2);
  expect(next.elements[0]?.frame.width).toBeLessThan(
    content.elements[0]?.frame.width ?? 0,
  );
  expect(
    pieceBounds([sheet, { ...sheet, frame: { ...sheet.frame, x: 888 } }]),
  ).toEqual({ ...sheet.frame, width: 1696 });
});

test("quick edits of the same field are undone together", async () => {
  const history = createHistory();
  const log: string[] = [];
  const edit = (from: string, to: string) => ({
    undo: async () => {
      log.push(from);
      return null;
    },
    redo: async () => {
      log.push(to);
      return null;
    },
  });
  history.record(edit("", "S"), "title");
  history.record(edit("S", "Sales"), "title");
  history.record(edit("a", "b"), "source");
  await history.undo();
  await history.undo();
  expect(history.canUndo).toBe(false);
  await history.redo();
  expect(log).toEqual(["a", "", "Sales"]);
  // After an undo, a new edit starts again.
  history.record(edit("Sales", "Sales!"), "title");
  await history.undo();
  expect(log.at(-1)).toBe("Sales");
  expect(history.canUndo).toBe(true);
});
