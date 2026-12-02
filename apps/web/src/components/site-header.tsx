import { getTranslations } from "next-intl/server";
import { Logo } from "@/components/logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/routing";
import { getSession } from "@/lib/session";

export async function SiteHeader() {
  const t = await getTranslations("nav");
  const session = await getSession();
  return (
    <header className="border-b">
      <div className="mx-auto flex h-14 w-full max-w-5xl items-center gap-6 px-4">
        <Link href="/" className="flex items-center gap-2 font-semibold">
          <Logo size={24} />
          Fend
        </Link>
        <nav className="text-muted-foreground hidden gap-5 text-sm sm:flex">
          <Link href="/#tools">{t("tools")}</Link>
          {session && <Link href="/konto/gruppen">{t("groups")}</Link>}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <ThemeToggle />
          {session ? (
            <Button asChild variant="outline" size="sm">
              <Link href="/konto">{t("account")}</Link>
            </Button>
          ) : (
            <Button asChild variant="outline" size="sm">
              <Link href="/anmelden">{t("login")}</Link>
            </Button>
          )}
        </div>
      </div>
    </header>
  );
}
