// SignalDesk identity. The mark: a compass bezel with a north pointer (orientation), a globe
// meridian (global coverage) and a signal pulse crossing it (information cutting through noise;
// the same shape reads as a price tick). Ring and meridian use currentColor so the mark follows
// the surrounding text colour; the pulse uses the accent token, which is retuned for dark mode.

export const MARK_PATHS = {
  ring: "M23.24 3.31A17 17 0 1 1 16.76 3.31",
  pointer: "M20 0.6 22.9 6.4H17.1Z",
  pulse: "M5.6 22H13L16.6 12.4 21.6 28.4 25.2 18 27.2 22H34.4",
};

export function LogoMark({
  className = "",
  title,
  pulse = "var(--accent)",
}: {
  className?: string;
  title?: string;
  /** Pulse colour; defaults to the theme accent. */
  pulse?: string;
}) {
  return (
    <svg viewBox="0 0 40 40" className={className} role={title ? "img" : undefined} aria-hidden={title ? undefined : true} aria-label={title}>
      <path d={MARK_PATHS.ring} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
      <path d={MARK_PATHS.pointer} fill="currentColor" />
      <ellipse cx="20" cy="20" rx="7" ry="15.6" fill="none" stroke="currentColor" strokeWidth="1.5" opacity="0.45" />
      <path className="logo-pulse" d={MARK_PATHS.pulse} fill="none" stroke={pulse} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Primary logo: mark + wordmark. Inherits text colour; "Desk" takes the accent. */
export function Logo({
  className = "",
  size = "md",
  tagline = false,
}: {
  className?: string;
  size?: "sm" | "md" | "lg";
  tagline?: boolean;
}) {
  const mark = size === "sm" ? "h-6 w-6" : size === "lg" ? "h-11 w-11 md:h-14 md:w-14" : "h-8 w-8 md:h-10 md:w-10";
  const word = size === "sm" ? "text-[20px]" : size === "lg" ? "text-[34px] md:text-[46px]" : "text-[24px] md:text-[32px]";
  return (
    <span className={`inline-flex items-center gap-2.5 md:gap-3 ${className}`}>
      <LogoMark className={`${mark} shrink-0`} />
      <span className="flex flex-col">
        <span className={`font-serif ${word} font-bold tracking-[-0.02em] leading-none`}>
          Signal<span className="text-accent-ink">Desk</span>
        </span>
        {tagline && <span className="mt-1 text-[12px] md:text-[13px] italic font-serif text-muted leading-none">The world, in context.</span>}
      </span>
    </span>
  );
}
