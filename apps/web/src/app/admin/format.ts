import type { AnalyticsRange, Metric } from "@fend/db";

const num = new Intl.NumberFormat("de-AT");
const dec1 = new Intl.NumberFormat("de-AT", { maximumFractionDigits: 1 });
const dec2 = new Intl.NumberFormat("de-AT", { maximumFractionDigits: 2 });
const pct = new Intl.NumberFormat("de-AT", { style: "percent", maximumFractionDigits: 0 });

export const fmtNumber = (n: number) => num.format(n);
export const fmtPercent = (share: number) => pct.format(share);
export const dateTime = new Intl.DateTimeFormat("de-AT", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Vienna" });

export function fmtBytes(bytes: number): string {
  const units = ["B", "KB", "MB", "GB", "TB"];
  let v = bytes;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${dec1.format(v)} ${units[i]}`;
}

export function fmtDuration(sec: number): string {
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return d > 0 ? `${d} T ${h} Std` : h > 0 ? `${h} Std ${m} Min` : `${m} Min`;
}

/** Web-Vital value in its natural unit: seconds for LCP/TTFB, ms for INP, score for CLS. */
export function fmtVital(metric: Metric, value: number | null): string {
  if (value === null) return "–";
  if (metric === "CLS") return dec2.format(value);
  if (metric === "INP") return `${num.format(Math.round(value))} ms`;
  return `${dec2.format(value / 1000)} s`;
}

export const RANGES: readonly AnalyticsRange[] = [7, 30, 90];

/** `?tage=` → 7 | 30 | 90 (default 30). */
export function parseRange(raw: string | string[] | undefined): AnalyticsRange {
  const n = Number(Array.isArray(raw) ? raw[0] : raw);
  return (RANGES as readonly number[]).includes(n) ? (n as AnalyticsRange) : 30;
}
