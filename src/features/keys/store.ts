import { create } from "zustand";
import type { SshKeyFile } from "@/bindings/SshKeyFile";
import { notifyError } from "@/lib/errors";
import { ipc } from "@/lib/ipc";

interface SshKeysState {
  /** The SSH key pairs of `~/.ssh`, sorted by name. */
  keys: readonly SshKeyFile[];

  /** Load the keys of `~/.ssh`, replacing the list. */
  load: () => Promise<void>;

  /**
   * Create an ed25519 pair. Returns the created key, or `null` (the error is already shown) so the
   * caller can keep the dialogue open. An empty passphrase is sent as none.
   */
  generate: (name: string, comment: string, passphrase: string) => Promise<SshKeyFile | null>;
}

/** The SSH keys of `~/.ssh`: the list the Settings tab shows, and the new pair to generate. */
export const useSshKeys = create<SshKeysState>()((set) => ({
  keys: [],

  async load() {
    try {
      set({ keys: await ipc.sshKeysList() });
    } catch (error) {
      notifyError(error);
    }
  },

  async generate(name, comment, passphrase) {
    try {
      const key = await ipc.sshKeyGenerate(name, comment, passphrase === "" ? null : passphrase);
      set((state) => ({ keys: [...state.keys, key].sort((a, b) => a.name.localeCompare(b.name)) }));
      return key;
    } catch (error) {
      notifyError(error);
      return null;
    }
  },
}));
