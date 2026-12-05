import { expect, it } from "vitest";
import { toJsonSafe } from "./json";

it("stores bigints as decimal strings, including nested and in arrays", () => {
  expect(toJsonSafe({ a: 1n, b: [2n, { c: 3n }], d: "x", e: null })).toEqual({ a: "1", b: ["2", { c: "3" }], d: "x", e: null });
  expect(() => JSON.stringify({ a: 1n })).toThrow();
});
