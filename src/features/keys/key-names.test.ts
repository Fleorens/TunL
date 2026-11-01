// T62: the key file name rule, mirrored from Rust, and the first free default name.
import { describe, expect, test } from "vitest";
import { freeKeyName, isValidKeyName } from "./key-names";

describe("key file names", () => {
  test("the same rule as the backend", () => {
    for (const name of ["", ".hidden", "../evil", "a/b", "key.pub", "with space", "k".repeat(65)]) {
      expect(isValidKeyName(name), name).toBe(false);
    }
    for (const name of ["id_ed25519", "work-2026.key", "a"]) {
      expect(isValidKeyName(name), name).toBe(true);
    }
  });

  test("the default name is the first one free", () => {
    expect(freeKeyName([])).toBe("id_ed25519");
    expect(freeKeyName(["deploy_rsa", "id_ed25519"])).toBe("id_ed25519_2");
    expect(freeKeyName(["id_ed25519", "id_ed25519_2", "id_ed25519_4"])).toBe("id_ed25519_3");
  });
});
