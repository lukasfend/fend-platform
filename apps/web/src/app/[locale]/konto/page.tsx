import { getTranslations, setRequestLocale } from "next-intl/server";
import { requireUser } from "@/lib/session";

// Minimal account page; Task 8 adds invites and groups.
export default async function AccountPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { user } = await requireUser(locale);
  const t = await getTranslations({ locale, namespace: "account" });
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-2 p-8">
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      <p className="text-muted-foreground text-sm">{t("signedInAs")}</p>
      <p className="font-medium">{user.email}</p>
    </main>
  );
}
