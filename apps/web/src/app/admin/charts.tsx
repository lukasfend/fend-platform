"use client";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ReferenceLine, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";

/** Charts for the admin cockpit (recharts via shadcn `chart`, bundled locally — no CDN). */

function shortDay(day: string): string {
  return `${day.slice(8, 10)}.${day.slice(5, 7)}.`;
}

export function DailyBarChart({
  data,
  dataKey,
  label,
  color = "var(--chart-1)",
}: {
  data: Record<string, string | number>[];
  dataKey: string;
  label: string;
  color?: string;
}) {
  const config = { [dataKey]: { label, color } } satisfies ChartConfig;
  return (
    <ChartContainer config={config} className="aspect-auto h-56 w-full">
      <BarChart data={data} margin={{ left: 0, right: 8 }}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="day" tickLine={false} axisLine={false} tickFormatter={shortDay} minTickGap={16} />
        <YAxis tickLine={false} axisLine={false} allowDecimals={false} width={32} />
        <ChartTooltip content={<ChartTooltipContent labelFormatter={(v) => shortDay(String(v))} />} />
        <Bar dataKey={dataKey} fill={`var(--color-${dataKey})`} radius={3} />
      </BarChart>
    </ChartContainer>
  );
}

/** p75 per day for one Web Vital, with the "good" threshold as a dashed line. */
export function VitalChart({
  data,
  metric,
  threshold,
  unit,
}: {
  data: { day: string; value: number | null }[];
  metric: string;
  threshold: number;
  unit: string;
}) {
  const config = { value: { label: `${metric} p75 (${unit})`, color: "var(--chart-1)" } } satisfies ChartConfig;
  return (
    <ChartContainer config={config} className="aspect-auto h-40 w-full">
      <LineChart data={data} margin={{ left: 0, right: 8, top: 8 }}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="day" tickLine={false} axisLine={false} tickFormatter={shortDay} minTickGap={16} />
        <YAxis tickLine={false} axisLine={false} width={40} />
        <ChartTooltip content={<ChartTooltipContent labelFormatter={(v) => shortDay(String(v))} />} />
        <ReferenceLine y={threshold} stroke="var(--destructive)" strokeDasharray="4 4" />
        <Line dataKey="value" stroke="var(--color-value)" strokeWidth={2} dot={false} connectNulls />
      </LineChart>
    </ChartContainer>
  );
}
