import { expect, test } from "bun:test";

import { arePositions, rank } from "./ranking";

test("values become positions inside each period", () => {
  expect(
    rank([50, 80, 80, null, 10, 20], ["a", "a", "a", "a", "b", "b"]),
  ).toEqual([3, 1, 1, null, 2, 1]);
});

test("only a column that says it has positions keeps them", () => {
  expect(arePositions("Posición final", [3, 5, 8])).toBe(true);
  expect(arePositions("Unidades", [1, 2, 3])).toBe(false);
  expect(arePositions("Ranking", [1.5, 2])).toBe(false);
});
