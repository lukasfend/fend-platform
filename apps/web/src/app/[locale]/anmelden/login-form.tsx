"use client";
import { normaliseEmail } from "@fend/db/email";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";

type InviteReason = "NOT_FOUND" | "EXPIRED" | "USED" | "EMAIL_MISMATCH";
const INVITE_REASONS: readonly string[] = ["NOT_FOUND", "EXPIRED", "USED", "EMAIL_MISMATCH"];
/** Error codes from the sign-up gate (auth.ts) arrive as `INVITE_<reason>`. */
const inviteReasonOf = (code: string | undefined): InviteReason | undefined => {
  const reason = code?.replace(/^INVITE_/, "");
  return code?.startsWith("INVITE_") && reason && INVITE_REASONS.includes(reason) ? (reason as InviteReason) : undefined;
};

export function LoginForm({
  locale,
  initialError,
  beforeSend,
}: {
  locale: string;
  initialError?: string;
  /** Runs before the link is requested (invite page: validates the invite and sets the invite cookie). */
  beforeSend?: (email: string) => Promise<{ ok: true } | { ok: false; reason: string }>;
}) {
  const t = useTranslations("login");
  const tInvite = useTranslations("invite");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [inviteError, setInviteError] = useState<InviteReason>();
  const initialInvite = inviteReasonOf(initialError);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const email = normaliseEmail(String(new FormData(e.currentTarget).get("email") ?? ""));
    setState("sending");
    setInviteError(undefined);
    if (beforeSend) {
      const res = await beforeSend(email).catch(() => ({ ok: false as const, reason: "" }));
      if (!res.ok) {
        const reason = INVITE_REASONS.includes(res.reason) ? (res.reason as InviteReason) : undefined;
        setInviteError(reason);
        setState("error");
        return;
      }
    }
    const { error } = await authClient.signIn.magicLink({
      email,
      callbackURL: `/${locale}/konto`,
      errorCallbackURL: `/${locale}/anmelden`,
    });
    setState(error ? "error" : "sent");
  }

  if (state === "sent") {
    return (
      <div role="status" className="flex flex-col gap-2">
        <p className="font-medium">{t("sent")}</p>
        <p className="text-muted-foreground text-sm">{t("sentHint")}</p>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3">
      {initialError && state === "idle" && (
        <p role="alert" className="text-destructive text-sm">
          {initialInvite
            ? tInvite(initialInvite)
            : initialError === "SIGNUP_NOT_ALLOWED"
              ? t("errorNoAccount")
              : t("errorInvalidLink")}
        </p>
      )}
      {state === "error" && (
        <p role="alert" className="text-destructive text-sm">
          {inviteError ? tInvite(inviteError) : t("error")}
        </p>
      )}
      <label htmlFor="email" className="text-sm font-medium">
        {t("email")}
      </label>
      <input
        id="email"
        name="email"
        type="text"
        inputMode="email"
        autoComplete="email"
        required
        className="border-input bg-background h-10 rounded-md border px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />
      <Button type="submit" disabled={state === "sending"}>
        {state === "sending" ? t("sending") : t("submit")}
      </Button>
    </form>
  );
}
