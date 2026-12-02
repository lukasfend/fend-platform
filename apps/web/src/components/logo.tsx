type LogoProps = { size?: number; className?: string };

/** Fend knot monogram: an "f" built from flowchart nodes. */
export function Logo({ size = 24, className }: LogoProps) {
  return (
    <svg
      viewBox="0 0 48 48"
      width={size}
      height={size}
      role="img"
      aria-label="Fend"
      className={className}
    >
      <rect x="1" y="1" width="46" height="46" rx="11" fill="var(--foreground)" />
      <g stroke="var(--background)" strokeWidth="4" strokeLinecap="round" fill="none">
        <path d="M18 36V18a6 6 0 0 1 6-6h6" />
        <path d="M18 24h10" />
      </g>
      <circle cx="33" cy="12" r="4" fill="var(--primary)" />
      <circle cx="31" cy="24" r="4" fill="var(--primary)" />
    </svg>
  );
}
