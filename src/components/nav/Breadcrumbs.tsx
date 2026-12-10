import Link from "next/link";

export interface Crumb {
  label: string;
  href?: string;
}

/** "Home › Geopolitics › Middle East › Iran". The last crumb is the current page. */
export default function Breadcrumbs({ items, className = "" }: { items: Crumb[]; className?: string }) {
  const all = [{ label: "Home", href: "/" }, ...items];
  return (
    <nav aria-label="Breadcrumb" className={`text-[13px] text-muted ${className}`}>
      <ol className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
        {all.map((c, i) => {
          const last = i === all.length - 1;
          return (
            <li key={`${c.label}-${i}`} className="inline-flex items-center gap-1.5 min-w-0">
              {i > 0 && <span aria-hidden className="opacity-50">›</span>}
              {last || !c.href ? (
                <span aria-current={last ? "page" : undefined} className={`truncate max-w-[60vw] sm:max-w-none ${last ? "text-ink font-medium" : ""}`}>
                  {c.label}
                </span>
              ) : (
                <Link href={c.href} className="hover:text-ink hover:underline underline-offset-2">
                  {c.label}
                </Link>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
