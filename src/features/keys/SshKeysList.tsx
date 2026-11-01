// The Settings tab — SSH: the key pairs TunL found in ~/.ssh (T62). Each key shows its name, its comment
// (or « public key only » when the private file is missing), and a copy of its public key; the « Generate
// a key… » opens the generator dialogue.
import { Copy } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { IconButton } from "@/components/IconButton";
import { Button } from "@/components/ui/button";
import { GenerateKeyDialog } from "@/features/keys/GenerateKeyDialog";
import { useSshKeys } from "@/features/keys/store";
import { SettingGroup } from "@/features/settings/SettingRow";
import { copyText } from "@/lib/clipboard";

/** One key row: its name on the first line, its algorithm, fingerprint and comment on a monospace second line. */
function KeyRow({
  name,
  algorithm,
  fingerprint,
  comment,
  hasPrivate,
  publicKey,
}: {
  name: string;
  algorithm: string;
  fingerprint: string;
  comment: string;
  hasPrivate: boolean;
  publicKey: string;
}) {
  const { t } = useTranslation();
  return (
    <li className="flex items-center gap-3 py-2">
      <div className="grid min-w-0 flex-1 gap-0.5">
        <span className="truncate font-mono text-sm">{name}</span>
        <span className="truncate font-mono text-xs text-muted-foreground">
          {algorithm} · {fingerprint}
          {hasPrivate ? (comment ? ` · ${comment}` : null) : ` · ${t("settings.ssh.publicOnly")}`}
        </span>
      </div>
      {/* copyText shows the `clipboard.copied` toast. */}
      <IconButton
        label={t("settings.ssh.copyPublic", { name })}
        onClick={() => void copyText(publicKey)}
      >
        <Copy className="size-4" />
      </IconButton>
    </li>
  );
}

/** The SSH keys card of the section: the title, the help, the list, and the generator. */
export function SshKeysList() {
  const { t } = useTranslation();
  const keys = useSshKeys((s) => s.keys);
  const [open, setOpen] = useState(false);

  // Load the keys once, like the known hosts list.
  const reload = useCallback(() => void useSshKeys.getState().load(), []);
  useEffect(() => {
    reload();
  }, [reload]);

  return (
    <SettingGroup title={t("settings.ssh.keys")} description={t("settings.ssh.keysHelp")}>
      {keys.length === 0 ? (
        <p className="py-3 text-xs text-muted-foreground">{t("settings.ssh.noKeys")}</p>
      ) : (
        <ul aria-label={t("settings.ssh.keys")}>
          {keys.map((key) => (
            <KeyRow
              key={key.name}
              name={key.name}
              algorithm={key.algorithm}
              fingerprint={key.fingerprint}
              comment={key.comment}
              hasPrivate={key.hasPrivate}
              publicKey={key.publicKey}
            />
          ))}
        </ul>
      )}
      <Button variant="outline" onClick={() => setOpen(true)}>
        {t("settings.ssh.generate")}
      </Button>
      <GenerateKeyDialog open={open} onOpenChange={setOpen} />
    </SettingGroup>
  );
}
