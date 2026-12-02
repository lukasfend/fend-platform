import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { ThemeProvider } from "next-themes";
import { headers } from "next/headers";
import { AdminNav } from "./admin-nav";
import { Logo } from "@/components/logo";
import { SignOutButton } from "@/components/sign-out-button";
import { ThemeToggle } from "@/components/theme-toggle";
import { fontClassName } from "@/lib/fonts";
import { getSession, requireAdmin } from "@/lib/session";
import messages from "../../../messages/de.json";

// Only admins may see the admin title; everyone else gets the plain 404 title so the area stays hidden.
export async function generateMetadata(): Promise<Metadata> {
  const session = await getSession();
  return {
    title: session?.user.role === "admin" ? "Fend Admin" : "Seite nicht gefunden – Fend",
    robots: { index: false, follow: false },
  };
}

// The admin area is operator-only and German-only, so it lives outside [locale].
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { user } = await requireAdmin();
  const nonce = (await headers()).get("x-nonce") ?? undefined; // CSP nonce for next-themes' inline script
  return (
    <html lang="de" className={`${fontClassName} h-full antialiased`} suppressHydrationWarning>
      <body className="min-h-full">
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem nonce={nonce}>
          <NextIntlClientProvider locale="de" messages={messages}>
            <div className="flex min-h-screen flex-col md:flex-row">
              <aside className="bg-muted/40 flex flex-col gap-4 border-b p-4 md:w-56 md:border-r md:border-b-0">
                <div className="flex items-center gap-2 font-semibold">
                  <Logo size={22} /> Fend Admin
                </div>
                <AdminNav />
                <div className="text-muted-foreground mt-auto flex items-center justify-between text-xs">
                  <span className="truncate">{user.email}</span>
                  <ThemeToggle />
                </div>
                <SignOutButton className="w-full" />
              </aside>
              <main className="min-w-0 flex-1 p-6">{children}</main>
            </div>
          </NextIntlClientProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
