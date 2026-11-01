// T62b: the install runs over a short SFTP session that is always closed, and the switch to the key is offered
// only when it changes something.
import { afterEach, describe, expect, test, vi } from "vitest";
import type { SessionEvent } from "@/bindings/SessionEvent";
import type { SshKeyFile } from "@/bindings/SshKeyFile";
import { ipc } from "@/lib/ipc";
import { MOCK_CONNECTIONS, MOCK_IDS } from "@/lib/mock/data";
import { canUseKey, installKey } from "./install-key";

afterEach(() => {
  vi.restoreAllMocks();
});

const PATH = "~/.ssh/id_ed25519.pub";

function backend(events: SessionEvent[]) {
  const open = vi.spyOn(ipc, "sftpOpen").mockImplementation(async (_runId, _target, onEvent) => {
    for (const event of events) onEvent(event);
  });
  const close = vi.spyOn(ipc, "sessionClose").mockResolvedValue(undefined);
  return { open, close };
}

describe("installing a key", () => {
  test("once connected, the key is installed and the session closed", async () => {
    const { open, close } = backend([{ type: "connected" }]);
    const install = vi.spyOn(ipc, "sftpInstallKey").mockResolvedValue("added");

    await expect(installKey(MOCK_IDS.nas, PATH)).resolves.toBe("added");
    const runId = open.mock.calls[0][0];
    expect(open.mock.calls[0][1]).toEqual({ type: "saved", connectionId: MOCK_IDS.nas });
    expect(install).toHaveBeenCalledWith(runId, PATH);
    expect(close).toHaveBeenCalledWith(runId);
  });

  test("a failed connection rejects with its error, and the session is still closed", async () => {
    const refused = { kind: "auth", message: "refused", detail: null } as const;
    const { open, close } = backend([{ type: "error", error: refused }]);
    const install = vi.spyOn(ipc, "sftpInstallKey");

    await expect(installKey(MOCK_IDS.nas, PATH)).rejects.toMatchObject({ kind: "auth" });
    expect(install).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalledWith(open.mock.calls[0][0]);
  });

  test("a failed install still closes the session", async () => {
    const { open, close } = backend([{ type: "connected" }]);
    vi.spyOn(ipc, "sftpInstallKey").mockRejectedValue({
      kind: "sftp",
      message: "permission denied",
      detail: null,
    });

    await expect(installKey(MOCK_IDS.nas, PATH)).rejects.toMatchObject({ kind: "sftp" });
    expect(close).toHaveBeenCalledWith(open.mock.calls[0][0]);
  });

  test("closing the dialog while connecting cancels and closes the session", async () => {
    const { open, close } = backend([]);
    const abort = new AbortController();
    const done = installKey(MOCK_IDS.nas, PATH, abort.signal);
    await vi.waitFor(() => expect(open).toHaveBeenCalled());
    abort.abort();

    await expect(done).rejects.toMatchObject({ kind: "cancelled" });
    expect(close).toHaveBeenCalledWith(open.mock.calls[0][0]);
  });
});

describe("offering to use the key", () => {
  const key: SshKeyFile = {
    name: "id_ed25519",
    privatePath: "~/.ssh/id_ed25519",
    algorithm: "ssh-ed25519",
    fingerprint: "SHA256:mock",
    comment: "",
    publicKey: "ssh-ed25519 AAAA",
    hasPrivate: true,
  };
  const named = (name: string) => {
    const found = MOCK_CONNECTIONS.find((c) => c.name === name);
    if (!found) throw new Error(name);
    return found;
  };

  test("only when it changes the connection, and only with the private part", () => {
    // nas signs in with the agent; db-prod already with ~/.ssh/id_ed25519.
    expect(canUseKey(named("nas"), key)).toBe(true);
    expect(canUseKey(named("db-prod"), key)).toBe(false);
    expect(canUseKey(named("nas"), { ...key, hasPrivate: false })).toBe(false);
    expect(canUseKey(named("ad-01"), key)).toBe(false);
  });
});
