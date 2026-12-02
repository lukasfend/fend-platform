"use client";
import { useTranslations } from "next-intl";
import { useFormStatus } from "react-dom";
import { Button } from "@/components/ui/button";
import { signOutAction } from "@/lib/sign-out-action";

function Submit({ className }: { className?: string }) {
  const t = useTranslations("nav");
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant="outline" size="sm" className={className} disabled={pending}>
      {t("logout")}
    </Button>
  );
}

/** Ends the session, then opens the start page. Works without JavaScript (plain form POST). */
export function SignOutButton({ className }: { className?: string }) {
  return (
    <form action={signOutAction}>
      <Submit className={className} />
    </form>
  );
}
