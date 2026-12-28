import Link from "next/link";
import type { ReactNode } from "react";

type OpenerProps = {
  /** "split": words in 5 columns, figure in 7. "wide": title left, lead right, figure full width below. */
  layout: "split" | "wide";
  title: ReactNode;
  /** One paragraph, 30 words at most. */
  lead: ReactNode;
  /** The first picture, finished in the server's HTML. Put its controls under it, in the same slot. */
  figure: ReactNode;
  /** One written sentence under the figure (see Caption). */
  caption?: ReactNode;
  /** Buttons and links. They follow the figure on a tablet and a phone. */
  actions?: ReactNode;
  /** Small link above the title, such as Instruments on an instrument page. */
  back?: { href: string; label: string };
  /** "landing" is 56/60, "page" 44/48 (DESIGN.md, Type). */
  size?: "landing" | "page";
  className?: string;
};

/**
 * The first screen of a page (apps/web/DESIGN.md): title, lead, figure, actions.
 * The figure slot carries data-figure, which scripts/check-fold.mjs measures. A
 * server component, so it can hold server-drawn figures and client islands.
 */
export default function Opener({
  layout,
  title,
  lead,
  figure,
  caption,
  actions,
  back,
  size = "landing",
  className,
}: OpenerProps) {
  const classes = ["page-opener", `page-opener--${layout}`, size === "page" && "page-opener--page", className];
  return (
    <header className={classes.filter(Boolean).join(" ")}>
      {back ? (
        <Link href={back.href} className="back-link page-opener__back">
          <span aria-hidden="true">←</span> {back.label}
        </Link>
      ) : null}
      <h1>{title}</h1>
      <div className="page-opener__lead">{typeof lead === "string" ? <p>{lead}</p> : lead}</div>
      {actions ? <div className="page-opener__actions btn-row">{actions}</div> : null}
      <figure className="page-opener__figure figure" data-figure="">
        {figure}
        {caption ? <figcaption className="caption">{caption}</figcaption> : null}
      </figure>
    </header>
  );
}
