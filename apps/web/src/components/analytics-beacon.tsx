"use client";
import { usePathname } from "next/navigation";
import { useReportWebVitals } from "next/web-vitals";
import { useEffect, useRef } from "react";

/**
 * Cookie-less, first-party page-view and Web-Vitals beacon (POST /api/v). Sends nothing when the browser
 * signals Do Not Track or Global Privacy Control. No ids, no cookies, no storage: the server keeps daily
 * counts per path only.
 */
const ENDPOINT = "/api/v";
const VITALS = new Set(["LCP", "INP", "CLS", "TTFB"]);

type Payload = { t: "pv"; p: string; r?: string } | { t: "wv"; p: string; m: string; v: number };

function trackingAllowed(): boolean {
  const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
  const win = window as Window & { doNotTrack?: string };
  if (nav.doNotTrack === "1" || win.doNotTrack === "1") return false;
  if (nav.globalPrivacyControl === true) return false;
  return true;
}

function send(payload: Payload): void {
  if (!trackingAllowed()) return;
  const body = JSON.stringify(payload);
  try {
    if (typeof navigator.sendBeacon === "function" && navigator.sendBeacon(ENDPOINT, body)) return;
    void fetch(ENDPOINT, { method: "POST", body, keepalive: true, credentials: "omit" }).catch(() => {});
  } catch {
    // analytics must never break the page
  }
}

/** Origin of a cross-site referrer (never its path), or undefined. */
function externalReferrerOrigin(): string | undefined {
  try {
    if (!document.referrer) return undefined;
    const origin = new URL(document.referrer).origin;
    return origin === location.origin ? undefined : origin;
  } catch {
    return undefined;
  }
}

/**
 * One sample per metric per navigation. StrictMode (dev) registers the observers twice, and each instance
 * reports the same measurement under its own metric id, so dedupe on the navigation instead.
 */
const sentVitals = new Set<string>();

// Module-level so the reference never changes (useReportWebVitals would otherwise report duplicates).
const reportVital: Parameters<typeof useReportWebVitals>[0] = (metric) => {
  if (!VITALS.has(metric.name)) return;
  const navigationId = (metric as { navigationId?: string }).navigationId;
  const key = `${metric.name}|${navigationId ?? metric.id}`;
  if (sentVitals.has(key)) return;
  sentVitals.add(key);
  let path = location.pathname;
  const navUrl = (metric as { navigationURL?: string }).navigationURL;
  if (navUrl) {
    try {
      path = new URL(navUrl, location.href).pathname;
    } catch {
      // keep current path
    }
  }
  send({ t: "wv", p: path, m: metric.name, v: metric.value });
};

export function AnalyticsBeacon() {
  const pathname = usePathname();
  const lastSent = useRef<string | null>(null);
  const isFirst = useRef(true);
  useReportWebVitals(reportVital);

  useEffect(() => {
    // Guards against StrictMode's double effect in development: one route = one page view.
    if (lastSent.current === pathname) return;
    lastSent.current = pathname;
    const r = isFirst.current ? externalReferrerOrigin() : undefined;
    isFirst.current = false;
    send(r ? { t: "pv", p: pathname, r } : { t: "pv", p: pathname });
  }, [pathname]);

  return null;
}
