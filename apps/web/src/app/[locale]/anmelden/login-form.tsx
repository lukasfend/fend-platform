"use client";
import { normaliseEmail } from "@fend/db/email";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";

export function LoginForm({ locale, initialError }: { locale: string; initialError?: string }) {
  const t = useTranslations("login");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const email = normaliseEmail(String(new FormData(e.currentTarget).get("email") ?? ""));
    setState("sending");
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
          {initialError === "SIGNUP_NOT_ALLOWED" ? t("errorNoAccount") : t("errorInvalidLink")}
        </p>
      )}
      {state === "error" && (
        <p role="alert" className="text-destructive text-sm">
          {t("error")}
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
