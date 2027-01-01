import { describe, expect, test } from "bun:test";

import { z } from "zod";

import { defineStored, NewerVersionError } from "./stored";

const current = defineStored(z.object({ fullName: z.string() }), [
  (data) => ({ name: z.object({ title: z.string() }).parse(data).title }),
  (data) => ({ fullName: z.object({ name: z.string() }).parse(data).name }),
]);

describe("defineStored", () => {
  test("reads back what it writes", () => {
    expect(current.version).toBe(3);
    expect(current.parse(current.serialize({ fullName: "Ana" }))).toEqual({
      fullName: "Ana",
    });
  });

  test("runs only the migrations the data still needs", () => {
    expect(current.parse('{"version":1,"data":{"title":"Ana"}}')).toEqual({
      fullName: "Ana",
    });
    expect(current.parse('{"version":2,"data":{"name":"Ana"}}')).toEqual({
      fullName: "Ana",
    });
  });

  test("refuses data from a later release", () => {
    expect(() => current.parse('{"version":4,"data":{}}')).toThrow(
      NewerVersionError,
    );
  });

  test("refuses data without a version, damaged or invalid", () => {
    expect(() => current.parse('{"fullName":"Ana"}')).toThrow();
    expect(() => current.parse('{"version":3,')).toThrow();
    expect(() => current.parse('{"version":3,"data":{}}')).toThrow();
  });
});
