"use client";
import { Monitor, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { Button } from "@/components/ui/button";

const order = ["light", "dark", "system"] as const;
const labels = { light: "Hell", dark: "Dunkel", system: "System" } as const;

export function ThemeToggle() {
  const { theme = "system", setTheme } = useTheme();
  const current = (order as readonly string[]).includes(theme) ? (theme as (typeof order)[number]) : "system";
  const next = order[(order.indexOf(current) + 1) % order.length]!;
  const Icon = current === "light" ? Sun : current === "dark" ? Moon : Monitor;
  return (
    <Button variant="ghost" size="icon" aria-label={`Farbmodus: ${labels[current]}`} onClick={() => setTheme(next)}>
      <Icon className="size-4" />
    </Button>
  );
}
