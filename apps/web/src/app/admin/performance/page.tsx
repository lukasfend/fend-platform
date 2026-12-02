import { getPerformance, METRICS, THRESHOLDS, type Metric } from "@fend/db";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getDb } from "@/lib/db";
import { requireAdmin } from "@/lib/session";
import { DailyBarChart, VitalChart } from "../charts";
import { dateTime, fmtNumber, fmtVital, parseRange } from "../format";
import { RangeSwitch } from "../range-switch";

export const dynamic = "force-dynamic";

const VITAL_INFO: Record<Metric, { name: string; unit: string; scale: number }> = {
  LCP: { name: "Largest Contentful Paint", unit: "s", scale: 1000 },
  INP: { name: "Interaction to Next Paint", unit: "ms", scale: 1 },
  CLS: { name: "Cumulative Layout Shift", unit: "Score", scale: 1 },
  TTFB: { name: "Time to First Byte", unit: "s", scale: 1000 },
};

export default async function AdminPerformance({ searchParams }: { searchParams: Promise<{ tage?: string | string[] }> }) {
  await requireAdmin();
  const days = parseRange((await searchParams).tage);
  const perf = await getPerformance(getDb(), days);

  return (
    <div className="flex max-w-6xl flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">Performance</h1>
        <RangeSwitch base="/admin/performance" current={days} />
      </div>
      <p className="text-muted-foreground text-sm">
        Web Vitals echter Besuche, 75. Perzentil (p75). Gut ist: LCP ≤ 2,5 s, INP ≤ 200 ms, CLS ≤ 0,1, TTFB ≤ 0,8 s.
      </p>

      <div className="grid gap-4 md:grid-cols-2">
        {METRICS.map((m) => {
          const o = perf.overall[m];
          const good = o.p75 !== null && o.p75 <= THRESHOLDS[m];
          const info = VITAL_INFO[m];
          return (
            <Card key={m}>
              <CardHeader>
                <CardDescription>
                  {m} · {info.name}
                </CardDescription>
                <CardTitle className="flex items-center gap-2 text-2xl tabular-nums">
                  {fmtVital(m, o.p75)}
                  {o.p75 !== null && (
                    <Badge variant={good ? "secondary" : "destructive"}>{good ? "gut" : "über Grenzwert"}</Badge>
                  )}
                </CardTitle>
                <p className="text-muted-foreground text-xs">
                  Grenzwert {fmtVital(m, THRESHOLDS[m])} · {fmtNumber(o.samples)} Messungen
                </p>
              </CardHeader>
              <CardContent>
                <VitalChart
                  metric={m}
                  unit={info.unit}
                  threshold={THRESHOLDS[m] / info.scale}
                  data={perf.p75.map((d) => ({ day: d.day, value: d[m] === null ? null : d[m]! / info.scale }))}
                />
              </CardContent>
            </Card>
          );
        })}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Langsamste Seiten</CardTitle>
          <CardDescription>Nach LCP (p75), höchstens 10</CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Seite</TableHead>
                <TableHead className="text-right">LCP p75</TableHead>
                <TableHead className="text-right">Messungen</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {perf.slowestPaths.length === 0 && (
                <TableRow>
                  <TableCell colSpan={3} className="text-muted-foreground">
                    Noch keine Messungen.
                  </TableCell>
                </TableRow>
              )}
              {perf.slowestPaths.map((p) => (
                <TableRow key={p.path}>
                  <TableCell className="font-mono text-xs">{p.path}</TableCell>
                  <TableCell className="text-right tabular-nums">{fmtVital("LCP", p.p75)}</TableCell>
                  <TableCell className="text-right tabular-nums">{fmtNumber(p.samples)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Serverfehler pro Tag</CardTitle>
          <CardDescription>Fehler werden 30 Tage aufbewahrt.</CardDescription>
        </CardHeader>
        <CardContent>
          <DailyBarChart data={perf.errorsPerDay} dataKey="errors" label="Fehler" color="var(--destructive)" />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Letzte Fehler</CardTitle>
          <CardDescription>Die 50 neuesten</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Zeit</TableHead>
                  <TableHead>Seite</TableHead>
                  <TableHead>Art</TableHead>
                  <TableHead>Meldung</TableHead>
                  <TableHead>Digest</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {perf.recentErrors.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={5} className="text-muted-foreground">
                      Keine Fehler.
                    </TableCell>
                  </TableRow>
                )}
                {perf.recentErrors.map((e) => (
                  <TableRow key={e.id}>
                    <TableCell className="whitespace-nowrap">{dateTime.format(e.at)}</TableCell>
                    <TableCell className="font-mono text-xs">{e.path}</TableCell>
                    <TableCell>{e.kind}</TableCell>
                    <TableCell className="max-w-md text-xs break-words whitespace-normal">{e.message}</TableCell>
                    <TableCell className="font-mono text-xs">{e.digest ?? "–"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
