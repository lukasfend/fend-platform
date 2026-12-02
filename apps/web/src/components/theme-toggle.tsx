"use client";
import { Monitor, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";

const order = ["light", "dark", "system"] as const;
const labels = { light: "Hell", dark: "Dunkel", system: "System" } as const;

const subscribeNothing = () => () => {};

export function ThemeToggle() {
  const { theme: storedTheme = "system", setTheme } = useTheme();
  // The stored theme lives in localStorage, unknown on the server: render "system" until hydrated.
  const hydrated = useSyncExternalStore(subscribeNothing, () => true, () => false);
  const theme = hydrated ? storedTheme : "system";
  const current = (order as readonly string[]).includes(theme) ? (theme as (typeof order)[number]) : "system";
  const next = order[(order.indexOf(current) + 1) % order.length]!;
  const Icon = current === "light" ? Sun : current === "dark" ? Moon : Monitor;
  return (
    <Button variant="ghost" size="icon" aria-label={`Farbmodus: ${labels[current]}`} onClick={() => setTheme(next)}>
      <Icon className="size-4" />
    </Button>
  );
}
