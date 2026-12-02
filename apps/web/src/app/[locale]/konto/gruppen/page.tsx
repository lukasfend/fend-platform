import { listMembers, listWorkspaces } from "@fend/db";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableRow } from "@/components/ui/table";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { AddMemberForm, CreateGroupForm, RemoveMemberButton } from "./group-forms";

export default async function GroupsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { user } = await requireUser(locale);
  const t = await getTranslations({ locale, namespace: "groups" });
  const db = getDb();
  const groups = (await listWorkspaces(db, user.id)).filter((w) => w.kind === "group");
  const members = await Promise.all(groups.map((g) => listMembers(db, g.id)));
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 p-8">
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      <CreateGroupForm />
      {groups.length === 0 && <p className="text-muted-foreground text-sm">{t("empty")}</p>}
      {groups.map((g, i) => (
        <Card key={g.id} data-testid="group">
          <CardHeader>
            <CardTitle>{g.name}</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <Table>
              <TableBody>
                {members[i]!.map((m) => (
                  <TableRow key={m.userId}>
                    <TableCell>{m.email}</TableCell>
                    <TableCell>{t(`roles.${m.role}`)}</TableCell>
                    <TableCell className="text-right">
                      {g.role === "owner" && <RemoveMemberButton workspaceId={g.id} userId={m.userId} />}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {g.role === "owner" && <AddMemberForm workspaceId={g.id} />}
          </CardContent>
        </Card>
      ))}
    </main>
  );
}
