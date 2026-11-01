// Mock handlers for the SSH key commands (T62): the keys of ~/.ssh kept in memory, replaced
// (never mutated) on every mutation. Only public material is stored, never the private key (S2).
import type { AppError } from "@/bindings/AppError";
import type { SshKeyFile } from "@/bindings/SshKeyFile";
import { isValidKeyName } from "../../features/keys/key-names";
import type { Handler, MockState } from "./data";
import { arg } from "./data";

function validation(message: string): AppError {
  return { kind: "validation", message, detail: null };
}

/** Sort by file name, like the backend lists keys. */
function byName(a: SshKeyFile, b: SshKeyFile): number {
  return a.name.localeCompare(b.name);
}

/** A fake but well-formed public line and fingerprint, so the list and the copy look real. */
function fakePublic(
  algorithm: string,
  name: string,
  comment: string,
): { publicKey: string; fingerprint: string } {
  const blob = `AAAAQ${name.repeat(3).slice(0, 32)}dQ==`;
  const publicKey = comment ? `${algorithm} ${blob} ${comment}` : `${algorithm} ${blob}`;
  return { publicKey, fingerprint: `SHA256:${name}:${algorithm}:mock==` };
}

/** Build one key as the list shows it: public material only, the path under ~/.ssh. */
function makeKey(
  name: string,
  {
    algorithm = "ssh-ed25519",
    comment = "",
    hasPrivate = true,
  }: { algorithm?: string; comment?: string; hasPrivate?: boolean } = {},
): SshKeyFile {
  const { publicKey, fingerprint } = fakePublic(algorithm, name, comment);
  return {
    name,
    privatePath: `~/.ssh/${name}`,
    algorithm,
    fingerprint,
    comment,
    hasPrivate,
    publicKey,
  };
}

/** The three demo keys, in the order the list shows them (T62). */
export const MOCK_KEYS: readonly SshKeyFile[] = [
  makeKey("deploy_rsa", { algorithm: "ssh-rsa", hasPrivate: true }),
  makeKey("id_ed25519", { algorithm: "ssh-ed25519", comment: "florian@devbox", hasPrivate: true }),
  makeKey("old_laptop", { algorithm: "ssh-ed25519", hasPrivate: false }),
];

export const keyHandlers: Record<string, Handler<Record<string, unknown>>> = {
  ssh_keys_list(state: MockState) {
    return { state, result: [...state.sshKeys].sort(byName) };
  },

  ssh_key_generate(_state, args) {
    // The mock refuses an invalid or taken name before writing, like the backend; the passphrase is kept only for the call.
    const {
      name,
      comment,
      passphrase: _passphrase,
    } = arg<{
      name: string;
      comment: string;
      passphrase: string | null;
    }>(args);

    if (!isValidKeyName(name)) throw validation("name: is not a valid key file name");
    if (_state.sshKeys.some((key) => key.name === name)) {
      throw validation("name: A file with this name already exists in ~/.ssh.");
    }

    const key = makeKey(name, { comment });
    return {
      state: { ..._state, sshKeys: [..._state.sshKeys, key].sort(byName) },
      result: key,
    };
  },
};
