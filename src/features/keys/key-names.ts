// T62: the SSH key file name rule, mirrored from the Rust backend, and the first free default name.

/**
 * Mirror of the Rust rule: 1 to 64 of `A-Z a-z 0-9 . _ -`, not starting with `.`, not ending with `.pub`.
 * The dialog refuses a name before any call, so the backend refuses it the same way.
 */
export function isValidKeyName(name: string): boolean {
  if (name.length < 1 || name.length > 64) return false;
  if (name.startsWith(".")) return false;
  if (name.endsWith(".pub")) return false;
  return /^[A-Za-z0-9._-]+$/.test(name);
}

/** `id_ed25519` if free, else `id_ed25519_2`, `id_ed25519_3`… — the first one not in `taken`. */
export function freeKeyName(taken: readonly string[]): string {
  const base = "id_ed25519";
  if (!taken.includes(base)) return base;
  for (let i = 2; i < 1000; i += 1) {
    const candidate = `${base}_${i}`;
    if (!taken.includes(candidate)) return candidate;
  }
  return `${base}_1000`;
}
