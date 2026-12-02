import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Button } from "@/components/ui/button";
import { MAGIC_LINK_VERIFY_PATH, verifyParams } from "@/lib/magic-link-url";

export const metadata: Metadata = { robots: { index: false, follow: false } };

/**
 * Target of the mailed login link. Rendering it changes nothing, so link scanners that prefetch the mail's
 * links cannot use up the token. Only the button (a plain GET form, which crawlers do not submit) sends
 * the browser to Better Auth's verify endpoint.
 */
export default async function ConfirmLoginPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "login" });
  const fields = verifyParams(await searchParams);

  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col gap-4 p-8">
      <h1 className="text-2xl font-semibold">{t("confirmTitle")}</h1>
      {fields.token ? (
        <form method="get" action={MAGIC_LINK_VERIFY_PATH} className="flex flex-col gap-3">
          <p className="text-muted-foreground text-sm">{t("confirmIntro")}</p>
          {Object.entries(fields).map(([name, value]) => (
            <input key={name} type="hidden" name={name} value={value} />
          ))}
          <Button type="submit">{t("confirmButton")}</Button>
        </form>
      ) : (
        <p role="alert" className="text-destructive text-sm">
          {t("errorInvalidLink")}
        </p>
      )}
    </main>
  );
}
