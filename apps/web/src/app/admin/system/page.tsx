import { getDbStats } from "@fend/db";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getDb } from "@/lib/db";
import { requireAdmin } from "@/lib/session";
import { getSystemStats, usedShare, WARN_SHARE } from "@/lib/system-stats";
import { fmtBytes, fmtDuration, fmtNumber, fmtPercent } from "../format";

export const dynamic = "force-dynamic";

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <TableRow>
      <TableCell className="text-muted-foreground">{label}</TableCell>
      <TableCell className="text-right tabular-nums">{children}</TableCell>
    </TableRow>
  );
}

function Usage({ total, free }: { total: number; free: number }) {
  const share = usedShare({ total, free });
  return (
    <span className="inline-flex items-center gap-2">
      {fmtBytes(total - free)} von {fmtBytes(total)} ({fmtPercent(share)})
      {share > WARN_SHARE && <Badge variant="destructive">Warnung</Badge>}
    </span>
  );
}

export default async function AdminSystem() {
  await requireAdmin();
  const [sys, db] = await Promise.all([getSystemStats(), getDbStats(getDb())]);
  // Optional, operator-set; only an https URL is rendered as a link.
  const coolifyUrl = process.env.COOLIFY_URL?.startsWith("https://") ? process.env.COOLIFY_URL : undefined;
  const load = new Intl.NumberFormat("de-AT", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  return (
    <div className="flex max-w-6xl flex-col gap-6">
      <h1 className="text-2xl font-semibold">System</h1>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Server</CardTitle>
            <CardDescription>Sicht des App-Containers</CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableBody>
                <Row label="Arbeitsspeicher">
                  <Usage {...sys.memory} />
                </Row>
                <Row label="Festplatte (/)">
                  <Usage {...sys.disk} />
                </Row>
                <Row label="CPU-Kerne">{sys.cpuCount}</Row>
                <Row label="Last (1 / 5 / 15 Min)">{sys.loadAvg.map((l) => load.format(l)).join(" / ")}</Row>
                <Row label="Laufzeit">{fmtDuration(sys.uptimeSec)}</Row>
                <Row label="Node.js">{sys.nodeVersion}</Row>
                <Row label="App-Version">
                  <span className="font-mono text-xs">{sys.appVersion}</span>
                </Row>
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Datenbank</CardTitle>
            <CardDescription>PostgreSQL {db.version}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <Table>
              <TableBody>
                <Row label="Größe">{fmtBytes(db.sizeBytes)}</Row>
                <Row label="Offene Verbindungen">{db.connections}</Row>
              </TableBody>
            </Table>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Tabelle</TableHead>
                  <TableHead className="text-right">Zeilen</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {db.tables.map((t) => (
                  <TableRow key={t.name}>
                    <TableCell className="font-mono text-xs">{t.name}</TableCell>
                    <TableCell className="text-right tabular-nums">{fmtNumber(t.rows)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Betrieb</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-2 text-sm">
          <p>Backups: Coolify, täglich 03:00</p>
          <p>
            Deployments, Logs und Backups verwaltet Coolify:{" "}
            {coolifyUrl ? (
              <a className="underline" href={coolifyUrl} target="_blank" rel="noopener noreferrer">
                Coolify öffnen
              </a>
            ) : (
              <span className="text-muted-foreground">Link nicht konfiguriert (Umgebungsvariable COOLIFY_URL mit https://).</span>
            )}
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
