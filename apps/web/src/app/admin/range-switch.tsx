import Link from "next/link";
import type { AnalyticsRange } from "@fend/db";
import { cn } from "@/lib/utils";
import { RANGES } from "./format";

export function RangeSwitch({ base, current }: { base: string; current: AnalyticsRange }) {
  return (
    <nav aria-label="Zeitraum" className="bg-muted inline-flex gap-1 rounded-md p-1">
      {RANGES.map((r) => (
        <Link
          key={r}
          href={`${base}?tage=${r}`}
          aria-current={r === current ? "page" : undefined}
          className={cn(
            "rounded px-3 py-1 text-sm",
            r === current ? "bg-background font-medium shadow-sm" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {r} Tage
        </Link>
      ))}
    </nav>
  );
}
