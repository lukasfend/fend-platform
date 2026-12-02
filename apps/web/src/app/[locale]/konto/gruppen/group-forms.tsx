"use client";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { addMemberAction, createGroupAction, removeMemberAction } from "./actions";

type Result = { ok: true } | { ok: false; error: string };

function useAction() {
  const t = useTranslations("errors");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<Result>, onOk?: () => void) =>
    start(async () => {
      const r = await fn();
      if (r.ok) {
        setError(null);
        onOk?.();
      } else setError(t(r.error));
    });
  return { error, pending, run };
}

export function CreateGroupForm() {
  const t = useTranslations("groups");
  const { error, pending, run } = useAction();
  const [name, setName] = useState("");
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => createGroupAction(name), () => setName(""));
      }}
    >
      <div className="flex min-w-60 flex-1 flex-col gap-1.5">
        <Label htmlFor="group-name">{t("nameLabel")}</Label>
        <Input id="group-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
      </div>
      <Button type="submit" disabled={pending}>
        {t("create")}
      </Button>
      {error && <p className="text-destructive w-full text-sm">{error}</p>}
    </form>
  );
}

export function AddMemberForm({ workspaceId }: { workspaceId: string }) {
  const t = useTranslations("groups");
  const { error, pending, run } = useAction();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("editor");
  const id = `add-${workspaceId}`;
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => addMemberAction(workspaceId, email, role), () => setEmail(""));
      }}
    >
      <div className="flex min-w-56 flex-1 flex-col gap-1.5">
        <Label htmlFor={`${id}-email`}>{t("emailLabel")}</Label>
        <Input id={`${id}-email`} type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-role`}>{t("roleLabel")}</Label>
        <select
          id={`${id}-role`}
          value={role}
          onChange={(e) => setRole(e.target.value)}
          className="border-input bg-background h-9 rounded-md border px-2 text-sm"
        >
          {(["owner", "editor", "viewer"] as const).map((r) => (
            <option key={r} value={r}>
              {t(`roles.${r}`)}
            </option>
          ))}
        </select>
      </div>
      <Button type="submit" variant="outline" disabled={pending}>
        {t("add")}
      </Button>
      {error && <p className="text-destructive w-full text-sm">{error}</p>}
    </form>
  );
}

export function RemoveMemberButton({ workspaceId, userId }: { workspaceId: string; userId: string }) {
  const t = useTranslations("groups");
  const { error, pending, run } = useAction();
  return (
    <span className="inline-flex flex-col items-end gap-1">
      <Button variant="ghost" size="sm" disabled={pending} onClick={() => run(() => removeMemberAction(workspaceId, userId))}>
        {t("remove")}
      </Button>
      {error && <span className="text-destructive text-xs">{error}</span>}
    </span>
  );
}
