"use client";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { adminSetQuota } from "../actions";

export function QuotaForm({ userId, quota }: { userId: string; quota: number }) {
  const [value, setValue] = useState(String(quota));
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      className="flex items-center justify-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await adminSetQuota(userId, Number(value));
          setMsg(r.ok ? { ok: true, text: "Gespeichert" } : { ok: false, text: "Erlaubt sind 0 bis 100." });
        });
      }}
    >
      <Input
        aria-label="Kontingent"
        type="number"
        inputMode="numeric"
        className="h-8 w-20"
        value={value}
        onChange={(e) => setValue(e.target.value)}
      />
      <Button type="submit" size="sm" variant="outline" disabled={pending}>
        Speichern
      </Button>
      {msg && <span className={msg.ok ? "text-muted-foreground text-xs" : "text-destructive text-xs"}>{msg.text}</span>}
    </form>
  );
}
