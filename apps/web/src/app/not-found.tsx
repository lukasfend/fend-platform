import type { Metadata } from "next";
import Link from "next/link";
import { fontClassName } from "@/lib/fonts";
import messages from "../../messages/de.json";

const t = messages.notFound;

export const metadata: Metadata = {
  title: "Seite nicht gefunden – Fend",
  robots: { index: false, follow: false },
};

/**
 * Root 404 for URLs outside [locale] and admin (e.g. /admin/unknown, /api/unknown, unknown dotted paths).
 * The root layout only returns children, so this page supplies <html>/<body> itself. It is a server
 * component with no client-only pieces so it renders fully without JavaScript.
 */
export default function NotFound() {
  return (
    <html lang="de" className={`${fontClassName} h-full antialiased`}>
      <body className="bg-background text-foreground min-h-full">
        <main className="mx-auto w-full max-w-3xl px-4 py-20">
          <p className="text-muted-foreground mb-2 text-sm font-medium">404</p>
          <h1 className="mb-4 text-3xl font-semibold tracking-tight">{t.title}</h1>
          <p className="text-muted-foreground mb-8">{t.text}</p>
          <Link className="font-medium underline underline-offset-4" href="/de">
            {t.home}
          </Link>
        </main>
      </body>
    </html>
  );
}
