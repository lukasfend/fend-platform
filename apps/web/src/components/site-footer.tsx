import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/routing";

export async function SiteFooter() {
  const t = await getTranslations("footer");
  return (
    <footer className="text-muted-foreground mt-auto border-t">
      <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-6 text-sm">
        <span>© Fend</span>
        <nav aria-label={t("nav")} className="flex flex-wrap gap-x-5 gap-y-2 sm:ml-auto">
          <Link href="/impressum" className="hover:text-foreground">
            {t("imprint")}
          </Link>
          <Link href="/datenschutz" className="hover:text-foreground">
            {t("privacy")}
          </Link>
          <Link href="/nutzungsbedingungen" className="hover:text-foreground">
            {t("terms")}
          </Link>
        </nav>
      </div>
    </footer>
  );
}
