import { useTranslations } from "next-intl";
import { Logo } from "@/components/logo";

// Placeholder start page; Task 7 builds the real one.
export default function HomePage() {
  const t = useTranslations("home");
  return (
    <main className="mx-auto flex max-w-3xl flex-1 flex-col gap-4 p-8">
      <Logo size={40} />
      <p className="text-muted-foreground">{t("badge")}</p>
    </main>
  );
}
