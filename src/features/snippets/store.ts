import { create } from "zustand";
import type { Snippet } from "@/bindings/Snippet";
import type { SnippetInput } from "@/bindings/SnippetInput";
import { notifyError } from "@/lib/errors";
import { ipc } from "@/lib/ipc";

interface SnippetsState {
  /** The saved commands, in order. */
  snippets: readonly Snippet[];

  /** Load the saved commands, replacing the list. */
  load: () => Promise<void>;

  /** Create a snippet. `true` on success, `false` so the dialogue stays open (T61b). */
  create: (input: SnippetInput) => Promise<boolean>;

  /** Update a snippet. `true` on success, `false` so the dialogue stays open (T61b). */
  update: (id: string, input: SnippetInput) => Promise<boolean>;

  /** Remove a snippet, replacing the list. */
  remove: (id: string) => Promise<void>;
}

export const useSnippets = create<SnippetsState>()((set) => ({
  snippets: [],

  async load() {
    try {
      set({ snippets: await ipc.snippetsList() });
    } catch (error) {
      notifyError(error);
    }
  },

  async create(input) {
    try {
      const snippet = await ipc.snippetCreate(input);
      set((state) => ({ snippets: [...state.snippets, snippet] }));
      return true;
    } catch (error) {
      notifyError(error);
      return false;
    }
  },

  async update(id, input) {
    try {
      const snippet = await ipc.snippetUpdate(id, input);
      set((state) => ({
        snippets: state.snippets.map((s) => (s.id === id ? snippet : s)),
      }));
      return true;
    } catch (error) {
      notifyError(error);
      return false;
    }
  },

  async remove(id) {
    try {
      await ipc.snippetDelete(id);
      set((state) => ({ snippets: state.snippets.filter((s) => s.id !== id) }));
    } catch (error) {
      notifyError(error);
    }
  },
}));
