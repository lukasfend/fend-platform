import "./globals.css";

// <html>/<body> live in app/[locale]/layout.tsx and app/admin/layout.tsx.
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return children;
}
