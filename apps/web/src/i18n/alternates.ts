import type { Metadata } from "next";
import { routing } from "./routing";

const siteUrl = () => process.env.BETTER_AUTH_URL ?? "https://fend.software";

/** Canonical URL plus hreflang entries for every active locale and x-default. */
export function alternatesFor(pathWithoutLocale: string, locale: string): Metadata["alternates"] {
  const path = pathWithoutLocale === "/" ? "" : pathWithoutLocale;
  const url = (l: string) => `${siteUrl()}/${l}${path}`;
  const languages: Record<string, string> = {};
  for (const l of routing.locales) languages[l] = url(l);
  languages["x-default"] = url(routing.defaultLocale);
  return { canonical: url(locale), languages };
}
