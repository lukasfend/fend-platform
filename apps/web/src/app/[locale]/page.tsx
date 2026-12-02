import { Calendar, Scan, Workflow } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Link } from "@/i18n/routing";

const TOOLS = [
  { key: "flow", icon: Workflow, href: "/flow", highlight: true },
  { key: "shot", icon: Scan, href: null, highlight: false },
  { key: "plan", icon: Calendar, href: null, highlight: false },
] as const;

export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("home");
  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-4">
      <section className="max-w-3xl py-16">
        <span className="text-muted-foreground mb-5 inline-flex items-center gap-2 rounded-full border px-3 py-1 text-sm">
          <span className="bg-primary size-2 rounded-full" />
          {t("badge")}
        </span>
        <h1 className="mb-4 text-4xl font-semibold tracking-tight sm:text-5xl">
          {t("title")} <span className="text-muted-foreground">{t("titleMuted")}</span>
        </h1>
        <p className="text-muted-foreground mb-6 max-w-xl text-lg">{t("lead")}</p>
        <div className="flex flex-wrap gap-3">
          <Button asChild>
            <Link href="/flow">{t("cta")}</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/anmelden">{t("ctaSecondary")}</Link>
          </Button>
        </div>
      </section>
      <section id="tools" className="grid gap-4 pb-16 sm:grid-cols-3">
        {TOOLS.map(({ key, icon: Icon, href, highlight }) => {
          const card = (
            <Card className={highlight ? "border-primary ring-primary h-full ring-1" : "h-full"}>
              <CardHeader>
                <div className="bg-muted mb-2 grid size-9 place-items-center rounded-md border">
                  <Icon className="size-5" />
                </div>
                <CardTitle className="flex items-center gap-2">
                  <h2>{t(`tools.${key}.name`)}</h2>
                  <Badge variant={highlight ? "default" : "outline"}>{t(`tools.${key}.tag`)}</Badge>
                </CardTitle>
                <CardDescription>{t(`tools.${key}.text`)}</CardDescription>
              </CardHeader>
            </Card>
          );
          return href ? (
            <Link key={key} href={href}>
              {card}
            </Link>
          ) : (
            <div key={key}>{card}</div>
          );
        })}
      </section>
    </main>
  );
}
