import { notFound } from "next/navigation";

// Any unknown /de/... path renders [locale]/not-found.tsx inside the locale layout (with <html>).
export default function CatchAll(): never {
  notFound();
}
