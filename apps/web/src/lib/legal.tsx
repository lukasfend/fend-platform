import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Metadata } from "next";
import { alternatesFor } from "@/i18n/alternates";
import { LegalMarkdown } from "@/components/legal-markdown";

export const LEGAL_PAGES = {
  impressum: "Impressum",
  datenschutz: "Datenschutz",
  nutzungsbedingungen: "Nutzungsbedingungen",
} as const;
export type LegalPageName = keyof typeof LEGAL_PAGES;

/** content/legal/<name>.md; the operator edits these files (traced into the standalone build, next.config.ts). */
function readLegal(name: LegalPageName): Promise<string> {
  return readFile(join(process.cwd(), "content", "legal", `${name}.md`), "utf8");
}

export function legalMetadata(name: LegalPageName, locale: string): Metadata {
  return { title: `${LEGAL_PAGES[name]} – Fend`, alternates: alternatesFor(`/${name}`, locale) };
}

export async function LegalPage({ name }: { name: LegalPageName }) {
  const source = await readLegal(name);
  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-12">
      <LegalMarkdown source={source} />
    </main>
  );
}
