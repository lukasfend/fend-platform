import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { AdminInvite } from "./admin-invite";

// Task 8b turns this into the cockpit overview.
export default function AdminHome() {
  return (
    <div className="flex max-w-5xl flex-col gap-6">
      <h1 className="text-2xl font-semibold">Übersicht</h1>
      <Card>
        <CardHeader>
          <CardTitle>Einladung erstellen</CardTitle>
        </CardHeader>
        <CardContent>
          <AdminInvite />
        </CardContent>
      </Card>
    </div>
  );
}
