"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

export const ADMIN_NAV = [
  { href: "/admin", label: "Übersicht" },
  { href: "/admin/nutzer", label: "Nutzer" },
  { href: "/admin/analytics", label: "Analytics" },
  { href: "/admin/performance", label: "Performance" },
  { href: "/admin/system", label: "System" },
] as const;

export function AdminNav() {
  const path = usePathname();
  return (
    <nav className="flex flex-wrap gap-1 md:flex-col">
      {ADMIN_NAV.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          className={cn(
            "rounded-md px-3 py-1.5 text-sm",
            path === item.href ? "bg-background font-medium shadow-sm" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}
