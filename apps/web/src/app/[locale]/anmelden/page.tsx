import { getTranslations, setRequestLocale } from "next-intl/server";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { LoginForm } from "./login-form";

export default async function LoginPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  if (await getSession()) redirect(`/${locale}/konto`);
  const { error } = await searchParams;
  const t = await getTranslations({ locale, namespace: "login" });
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col gap-4 p-8">
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      <p className="text-muted-foreground text-sm">{t("intro")}</p>
      <LoginForm locale={locale} initialError={error} />
    </main>
  );
}
