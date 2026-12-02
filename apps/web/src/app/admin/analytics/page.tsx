import { getAnalytics, type Device } from "@fend/db";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getDb } from "@/lib/db";
import { requireAdmin } from "@/lib/session";
import { DailyBarChart } from "../charts";
import { fmtNumber, fmtPercent, parseRange } from "../format";
import { RangeSwitch } from "../range-switch";

export const dynamic = "force-dynamic";

const DEVICE_LABEL: Record<Device, string> = { desktop: "Desktop", mobile: "Smartphone", tablet: "Tablet" };

export default async function AdminAnalytics({ searchParams }: { searchParams: Promise<{ tage?: string | string[] }> }) {
  await requireAdmin();
  const days = parseRange((await searchParams).tage);
  const a = await getAnalytics(getDb(), days);
  const total = a.viewsPerDay.reduce((s, d) => s + d.views, 0);
  const deviceTotal = Object.values(a.devices).reduce((s, n) => s + n, 0);

  return (
    <div className="flex max-w-6xl flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">Analytics</h1>
        <RangeSwitch base="/admin/analytics" current={days} />
      </div>
      <p className="text-muted-foreground text-sm">
        Eigene Zählung ohne Cookies, ohne IP-Adressen und ohne Drittanbieter. Gespeichert werden nur Tagessummen je Seite;
        Bots sowie Browser mit „Do Not Track“ oder „Global Privacy Control“ werden nicht gezählt.
      </p>

      <Card>
        <CardHeader>
          <CardTitle>Seitenaufrufe pro Tag</CardTitle>
          <CardDescription>{fmtNumber(total)} Aufrufe in {days} Tagen</CardDescription>
        </CardHeader>
        <CardContent>
          <DailyBarChart data={a.viewsPerDay} dataKey="views" label="Aufrufe" />
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Top-Seiten</CardTitle>
          </CardHeader>
          <CardContent>
            <Table data-testid="top-paths">
              <TableHeader>
                <TableRow>
                  <TableHead>Seite</TableHead>
                  <TableHead className="text-right">Aufrufe</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {a.topPaths.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={2} className="text-muted-foreground">
                      Noch keine Daten.
                    </TableCell>
                  </TableRow>
                )}
                {a.topPaths.map((p) => (
                  <TableRow key={p.path}>
                    <TableCell className="font-mono text-xs">{p.path}</TableCell>
                    <TableCell className="text-right tabular-nums">{p.views}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <div className="flex flex-col gap-6">
          <Card>
            <CardHeader>
              <CardTitle>Geräte</CardTitle>
            </CardHeader>
            <CardContent>
              <Table>
                <TableBody>
                  {(Object.keys(DEVICE_LABEL) as Device[]).map((d) => (
                    <TableRow key={d}>
                      <TableCell>{DEVICE_LABEL[d]}</TableCell>
                      <TableCell className="text-right tabular-nums">{fmtNumber(a.devices[d])}</TableCell>
                      <TableCell className="text-muted-foreground w-16 text-right tabular-nums">
                        {deviceTotal ? fmtPercent(a.devices[d] / deviceTotal) : "–"}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Herkunft</CardTitle>
              <CardDescription>Verweisende Websites (nur Hostname)</CardDescription>
            </CardHeader>
            <CardContent>
              <Table>
                <TableBody>
                  {a.topReferrers.length === 0 && (
                    <TableRow>
                      <TableCell className="text-muted-foreground">Keine externen Verweise.</TableCell>
                    </TableRow>
                  )}
                  {a.topReferrers.map((r) => (
                    <TableRow key={r.host}>
                      <TableCell className="truncate">{r.host}</TableCell>
                      <TableCell className="text-right tabular-nums">{fmtNumber(r.views)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
