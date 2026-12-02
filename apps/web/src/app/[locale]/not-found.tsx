import { getTranslations } from "next-intl/server";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/routing";

export default async function NotFound() {
  const t = await getTranslations("notFound");
  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-20">
      <p className="text-muted-foreground mb-2 text-sm font-medium">404</p>
      <h1 className="mb-4 text-3xl font-semibold tracking-tight">{t("title")}</h1>
      <p className="text-muted-foreground mb-8">{t("text")}</p>
      <Button asChild>
        <Link href="/">{t("home")}</Link>
      </Button>
    </main>
  );
}
