import { remainingInvites } from "@fend/db";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { SignOutButton } from "@/components/sign-out-button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Link } from "@/i18n/routing";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { InvitePanel } from "./invite-panel";

export default async function AccountPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { user } = await requireUser(locale);
  const t = await getTranslations({ locale, namespace: "account" });
  const remaining = await remainingInvites(getDb(), user.id);
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 p-8">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">{t("title")}</h1>
          <p className="text-muted-foreground text-sm">{t("signedInAs")}</p>
          <p className="font-medium">{user.email}</p>
        </div>
        <SignOutButton />
      </div>
      <Card>
        <CardHeader>
          <CardTitle>{t("invitesTitle")}</CardTitle>
        </CardHeader>
        <CardContent>
          <InvitePanel remaining={remaining} />
        </CardContent>
      </Card>
      <Link href="/konto/gruppen" className="text-primary text-sm underline-offset-4 hover:underline">
        {t("groupsLink")}
      </Link>
    </main>
  );
}
