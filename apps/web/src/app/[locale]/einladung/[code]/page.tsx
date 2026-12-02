import { checkInvite } from "@fend/db";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { getDb } from "@/lib/db";
import { LoginForm } from "../../anmelden/login-form";
import { acceptInvite } from "./actions";

export default async function InvitePage({ params }: { params: Promise<{ locale: string; code: string }> }) {
  const { locale, code } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "invite" });
  const result = await checkInvite(getDb(), code);

  if (!result.ok) {
    return (
      <main className="mx-auto flex w-full max-w-sm flex-1 flex-col gap-4 p-8">
        <h1 className="text-2xl font-semibold">{t("invalidTitle")}</h1>
        <p role="alert" className="text-destructive text-sm">
          {t(result.reason)}
        </p>
      </main>
    );
  }

  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col gap-4 p-8">
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      <p className="text-muted-foreground text-sm">{t("intro")}</p>
      {result.email && <p className="text-sm">{t("forEmail", { email: result.email })}</p>}
      <LoginForm locale={locale} beforeSend={acceptInvite.bind(null, code)} />
    </main>
  );
}
