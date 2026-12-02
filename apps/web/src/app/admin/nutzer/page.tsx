import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { adminListUsers } from "../actions";
import { QuotaForm } from "./quota-form";

const fmt = new Intl.DateTimeFormat("de-AT", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Vienna" });

export default async function AdminUsers() {
  const users = await adminListUsers();
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">Nutzer ({users.length})</h1>
      <div className="overflow-x-auto rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>E-Mail</TableHead>
              <TableHead>Registriert</TableHead>
              <TableHead>Letzter Login</TableHead>
              <TableHead className="text-right">Bereiche</TableHead>
              <TableHead className="text-right">Einladungen</TableHead>
              <TableHead className="text-right">Kontingent</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {users.map((u) => (
              <TableRow key={u.id}>
                <TableCell className="font-medium">
                  {u.email} {u.role === "admin" && <Badge variant="secondary">Admin</Badge>}
                </TableCell>
                <TableCell className="whitespace-nowrap">{fmt.format(u.createdAt)}</TableCell>
                <TableCell className="whitespace-nowrap">{u.lastLoginAt ? fmt.format(u.lastLoginAt) : "–"}</TableCell>
                <TableCell className="text-right tabular-nums">{u.workspaces}</TableCell>
                <TableCell className="text-right tabular-nums">
                  {u.invitesUsed} / {u.role === "admin" ? "∞" : u.inviteQuota}
                </TableCell>
                <TableCell>{u.role === "admin" ? null : <QuotaForm userId={u.id} quota={u.inviteQuota} />}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
