/** A value as it reads back after `toJsonSafe`: bigints are decimal strings, everything else unchanged. */
export type JsonSafe<T> = T extends bigint
  ? string
  : T extends readonly (infer U)[]
    ? JsonSafe<U>[]
    : T extends object
      ? { [K in keyof T]: JsonSafe<T[K]> }
      : T;

/** Makes a value JSON-safe for storage: bigints become decimal strings (JSON has no bigint). */
export function toJsonSafe<T>(value: T): JsonSafe<T> {
  return JSON.parse(JSON.stringify(value, (_k, v: unknown) => (typeof v === "bigint" ? v.toString() : v))) as JsonSafe<T>;
}
