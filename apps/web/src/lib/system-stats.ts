import "server-only";
import { statfs } from "node:fs/promises";
import os from "node:os";

export type SystemStats = {
  loadAvg: [number, number, number];
  cpuCount: number;
  /** bytes */
  memory: { total: number; free: number };
  /** bytes, of the filesystem holding "/" */
  disk: { total: number; free: number };
  uptimeSec: number;
  nodeVersion: string;
  appVersion: string;
};

/** Host figures for the admin system page. In a container these are the container's view of the host. */
export async function getSystemStats(): Promise<SystemStats> {
  const fs = await statfs("/");
  const [l1 = 0, l5 = 0, l15 = 0] = os.loadavg();
  return {
    loadAvg: [l1, l5, l15],
    cpuCount: os.availableParallelism(),
    // On Linux freemem() is MemAvailable (includes reclaimable page cache), so "used" is real pressure.
    memory: { total: os.totalmem(), free: os.freemem() },
    disk: { total: fs.blocks * fs.bsize, free: fs.bavail * fs.bsize },
    uptimeSec: Math.round(os.uptime()),
    nodeVersion: process.version,
    appVersion: process.env.APP_VERSION || "dev",
  };
}

/** Share of `total` that is used, 0–1. */
export function usedShare({ total, free }: { total: number; free: number }): number {
  return total > 0 ? (total - free) / total : 0;
}

/** RAM or disk above this share used → "Warnung" on the admin overview. */
export const WARN_SHARE = 0.85;
