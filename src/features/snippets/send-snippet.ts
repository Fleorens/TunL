// T61b: send a snippet to a connected SSH tab. The text goes through `snippetPayload` with the tab's
// bracketed-paste mode: a multi-line snippet sent without a bracketed paste would run line by line, so it is
// refused instead.
import { toast } from "sonner";
import type { Snippet } from "@/bindings/Snippet";
import { findRun } from "@/features/sessions/runs";
import { getSessionPort } from "@/features/sessions/session-ports";
import { useSessions } from "@/features/sessions/store";
import { isBracketedPaste } from "@/features/terminal/paste-mode";
import { i18n } from "@/i18n";
import { notifyError } from "@/lib/errors";
import { snippetPayload } from "./snippet-model";

/**
 * Send a snippet to a connected SSH tab or pane: `snippetPayload(text, isBracketedPaste(port))` written to its
 * port. `id` is a tab id or a pane id, found with `findRun`. A `null` payload (several lines, but the shell does
 * not take a bracketed paste) sends nothing and shows `toast.warning(i18n.t("snippets.multilineRefused"))`. A tab
 * or pane that is not a connected SSH tab: nothing.
 */
export function sendSnippet(sessionId: string, snippet: Snippet): void {
  try {
    const session = findRun(
      useSessions.getState().sessions,
      useSessions.getState().layouts,
      sessionId,
    );
    if (session?.kind !== "ssh" || session.status !== "connected") return;
    const sessionPort = getSessionPort(sessionId);
    if (!sessionPort) return;
    const payload = snippetPayload(snippet.text, isBracketedPaste(sessionPort.port));
    if (!payload) {
      toast.warning(i18n.t("snippets.multilineRefused"));
      return;
    }
    sessionPort.port.write(payload);
  } catch (error) {
    notifyError(error);
  }
}
