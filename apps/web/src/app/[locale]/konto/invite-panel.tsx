"use client";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { createInviteAction } from "./actions";

export function InvitePanel({ remaining }: { remaining: number | "unlimited" }) {
  const t = useTranslations();
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm font-medium">
        {remaining === "unlimited" ? t("account.invitesUnlimited") : t("account.invitesLeft", { count: remaining })}
      </p>
      <div>
        <Button
          disabled={pending || remaining === 0}
          onClick={() =>
            start(async () => {
              const r = await createInviteAction();
              setCopied(false);
              if (r.ok) {
                setUrl(r.data.url);
                setError(null);
              } else setError(t(`errors.${r.error}`));
            })
          }
        >
          {t("account.createInvite")}
        </Button>
      </div>
      {error && <p className="text-destructive text-sm">{error}</p>}
      {url && (
        <div className="flex flex-wrap items-center gap-2">
          <code data-testid="invite-link" className="bg-muted rounded px-2 py-1 text-sm break-all">
            {url}
          </code>
          <Button
            variant="outline"
            size="sm"
            onClick={() => navigator.clipboard?.writeText(url).then(() => setCopied(true), () => {})}
          >
            {copied ? t("account.copied") : t("account.copyLink")}
          </Button>
          <p className="text-muted-foreground w-full text-xs">{t("account.inviteHint")}</p>
        </div>
      )}
    </div>
  );
}
