import { getAnalytics, getOverview, getPerformance } from "@fend/db";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getDb } from "@/lib/db";
import { requireAdmin } from "@/lib/session";
import { getSystemStats, usedShare, WARN_SHARE } from "@/lib/system-stats";
import { AdminInvite } from "./admin-invite";
import { DailyBarChart } from "./charts";
import { fmtNumber, fmtPercent } from "./format";

export const dynamic = "force-dynamic";

function Kpi({ label, value, hint }: { label: string; value: number; hint?: string }) {
  return (
    <Card size="sm">
      <CardHeader>
        <CardDescription>{label}</CardDescription>
        <CardTitle className="text-2xl tabular-nums">{fmtNumber(value)}</CardTitle>
        {hint && <p className="text-muted-foreground text-xs">{hint}</p>}
      </CardHeader>
    </Card>
  );
}

export default async function AdminHome() {
  await requireAdmin();
  const db = getDb();
  const [o, analytics, perf, sys] = await Promise.all([getOverview(db), getAnalytics(db, 30), getPerformance(db, 7), getSystemStats()]);
  const ram = usedShare(sys.memory);
  const disk = usedShare(sys.disk);
  const warn = ram > WARN_SHARE || disk > WARN_SHARE;
  const errors7d = perf.errorsPerDay.reduce((s, d) => s + d.errors, 0);

  return (
    <div className="flex max-w-6xl flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">Übersicht</h1>
        <Link href="/admin/system" className="flex items-center gap-2 text-sm">
          System:
          <Badge data-testid="system-status" variant={warn ? "destructive" : "secondary"}>
            {warn ? "Warnung" : "OK"}
          </Badge>
          <span className="text-muted-foreground">
            RAM {fmtPercent(ram)} · Disk {fmtPercent(disk)}
          </span>
        </Link>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
        <Kpi label="Nutzer gesamt" value={o.users.total} />
        <Kpi label="Neu (7 Tage)" value={o.users.new7d} />
        <Kpi label="Neu (30 Tage)" value={o.users.new30d} />
        <Kpi label="Aktive Sessions" value={o.activeSessions} />
        <Kpi
          label="Einladungen (30 Tage)"
          value={o.invites.created30d}
          hint={`${o.invites.redeemed30d} eingelöst · ${o.invites.expiredUnused30d} verfallen`}
        />
        <Kpi label="Gruppen" value={o.workspaces.groups} hint={`${o.workspaces.personal} persönliche Bereiche`} />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Seitenaufrufe (30 Tage)</CardTitle>
            <CardDescription>
              {fmtNumber(analytics.viewsPerDay.reduce((s, d) => s + d.views, 0))} Aufrufe ·{" "}
              <Link className="underline" href="/admin/analytics">
                Details
              </Link>
            </CardDescription>
          </CardHeader>
          <CardContent>
            <DailyBarChart data={analytics.viewsPerDay} dataKey="views" label="Aufrufe" />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Fehler (7 Tage)</CardTitle>
            <CardDescription>
              {fmtNumber(errors7d)} Serverfehler ·{" "}
              <Link className="underline" href="/admin/performance">
                Details
              </Link>
            </CardDescription>
          </CardHeader>
          <CardContent>
            <DailyBarChart data={perf.errorsPerDay} dataKey="errors" label="Fehler" color="var(--destructive)" />
          </CardContent>
        </Card>
      </div>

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
