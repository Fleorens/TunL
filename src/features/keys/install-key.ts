// Install a public key on a saved SSH connection (T62b): a short SFTP session with no tab opens, waits for
// `connected`, installs the key, and closes. The switch to the key is offered only when it changes something.
import type { Connection } from "@/bindings/Connection";
import type { KeyInstall } from "@/bindings/KeyInstall";
import type { SessionEvent } from "@/bindings/SessionEvent";
import type { SshKeyFile } from "@/bindings/SshKeyFile";
import { ipc } from "@/lib/ipc";

/**
 * Install a public key on a saved SSH connection through a short SFTP session with no tab: open it, wait for
 * `connected`, call `sftpInstallKey`, and **always** close it (`sessionClose`), whatever happens. An `error` event
 * rejects with its `AppError`. An abort (the dialog closed) closes the session and rejects with a `cancelled`
 * `AppError`.
 */
export function installKey(
  connectionId: string,
  publicKeyPath: string,
  signal?: AbortSignal,
): Promise<KeyInstall> {
  const sessionId = crypto.randomUUID();

  return new Promise<KeyInstall>((resolve, reject) => {
    let settled = false;
    const onAbort = (): void =>
      fail({ kind: "cancelled", message: "install cancelled", detail: null });

    // Close the session exactly once, whatever the outcome, so one is never left open on the backend.
    const close = (): void => {
      if (settled) return;
      settled = true;
      signal?.removeEventListener("abort", onAbort);
      // A failed close has no recovery here; swallow it rather than leave an unhandled rejection.
      ipc.sessionClose(sessionId).catch(() => {});
    };

    const settle = (result: KeyInstall): void => {
      close();
      resolve(result);
    };
    const fail = (error: unknown): void => {
      close();
      reject(error);
    };

    const onEvent = (event: SessionEvent): void => {
      // Cancelled (or already over): a late `connected` must not install the key anyway.
      if (settled) return;
      if (event.type === "connected") {
        void ipc.sftpInstallKey(sessionId, publicKeyPath).then(settle).catch(fail);
      } else if (event.type === "error") {
        fail(event.error);
      }
    };

    if (signal?.aborted) {
      // Cancelled before it started: no session to open (closing an unknown id is harmless).
      onAbort();
      return;
    }
    signal?.addEventListener("abort", onAbort, { once: true });

    void ipc.sftpOpen(sessionId, { type: "saved", connectionId }, onEvent).catch(fail);
  });
}

/** Whether the dialog offers "Use this key for …": an SSH connection whose authentication is not already this key
 *  (`method: "key"` with `path === key.privatePath`), and a key whose private part exists. */
export function canUseKey(connection: Connection, key: SshKeyFile): boolean {
  if (connection.settings.protocol !== "ssh") return false;
  const auth = connection.settings.auth;
  if (auth.method === "key" && auth.path === key.privatePath) return false;
  return key.hasPrivate;
}
