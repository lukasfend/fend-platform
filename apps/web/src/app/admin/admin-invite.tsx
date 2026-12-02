"use client";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { adminCreateInvite } from "./actions";

export function AdminInvite() {
  const [email, setEmail] = useState("");
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await adminCreateInvite(email.trim() || undefined);
          if (r.ok) {
            setUrl(r.data.url);
            setError(null);
          } else {
            setUrl(null);
            setError(
              r.error === "INVALID_EMAIL"
                ? "Bitte gib eine gültige E-Mail-Adresse ein."
                : "Etwas ist schiefgegangen. Versuch es noch einmal.",
            );
          }
        });
      }}
    >
      <div className="flex min-w-60 flex-1 flex-col gap-1.5">
        <Label htmlFor="invite-email">E-Mail (optional, bindet die Einladung)</Label>
        <Input id="invite-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
      </div>
      <Button type="submit" disabled={pending}>
        Einladung erstellen
      </Button>
      {error && (
        <p role="alert" className="text-destructive w-full text-sm">
          {error}
        </p>
      )}
      {url && (
        <code data-testid="invite-link" className="bg-muted w-full rounded px-2 py-1 text-sm break-all">
          {url}
        </code>
      )}
    </form>
  );
}
