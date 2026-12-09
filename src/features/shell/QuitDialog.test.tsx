// T69b: the window-close confirmation reports what quitting would end *now* (not the snapshot taken when the
// window asked to close), and closes itself when nothing is live any more.
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import "@/i18n";
import { newSession, type Session } from "@/features/sessions/session-model";
import { useSessions } from "@/features/sessions/store";
import { useSettings } from "@/features/settings/store";
import { useTransfers } from "@/features/sftp/transfers-store";
import { ipc } from "@/lib/ipc";
import { MOCK_SETTINGS } from "@/lib/mock/data";
import { QuitDialog } from "./QuitDialog";
import { useQuit } from "./quit-store";

function session(id: string, status: Session["status"]): Session {
  return { ...newSession(id, "nas", { type: "saved", connectionId: "c-1" }), status };
}

describe("QuitDialog", () => {
  beforeEach(() => {
    useSettings.setState({
      settings: { ...MOCK_SETTINGS, ui: { ...MOCK_SETTINGS.ui, confirmCloseActiveSession: true } },
    });
    useSessions.setState({ sessions: [], activeId: null, layouts: {} });
    useTransfers.setState({ transfers: {} });
    useQuit.setState({ pending: null });
    vi.spyOn(ipc, "windowDestroy").mockResolvedValue(undefined);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    useSessions.setState({ sessions: [], activeId: null, layouts: {} });
    useTransfers.setState({ transfers: {} });
    useQuit.setState({ pending: null });
  });

  test("nothing pending: the dialog is not shown", () => {
    render(<QuitDialog />);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  test("the counts follow the live stores, not the snapshot taken at request", () => {
    useSessions.setState({ sessions: [session("tab-1", "connected")] });
    useQuit.getState().request();
    render(<QuitDialog />);
    expect(screen.getByText("1 session is open and will be closed.")).toBeInTheDocument();

    // A second tab connects while the dialog is shown: the dialog must say 2, not keep saying 1.
    act(() => {
      useSessions.setState({
        sessions: [session("tab-1", "connected"), session("tab-2", "connected")],
      });
    });
    expect(screen.getByText("2 sessions are open and will be closed.")).toBeInTheDocument();
  });

  test("when everything ends while the dialog is shown, it closes itself", () => {
    useSessions.setState({ sessions: [session("tab-1", "connected")] });
    useQuit.getState().request();
    render(<QuitDialog />);
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();

    // The session ends on its own: nothing is live left, there is nothing to confirm.
    act(() => {
      useSessions.setState({ sessions: [session("tab-1", "closed")] });
    });
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(useQuit.getState().pending).toBeNull();
  });
});
