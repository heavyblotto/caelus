import type { ReactNode } from "react";

type Kind = "Fig." | "Table" | "Listing";

type CaptionProps = {
  /** One sentence: what is shown, for what moment and place, and which call computed it. */
  children: ReactNode;
  /** Number it only on docs, essays, and evidence pages, where the text refers to it. */
  number?: number;
  kind?: Kind;
  /** "figcaption" (default) inside a <figure>; "p" anywhere else. */
  as?: "figcaption" | "p";
};

export default function Caption({ children, number, kind = "Fig.", as: Tag = "figcaption" }: CaptionProps) {
  return (
    <Tag className="caption">
      {number === undefined ? null : `${kind} ${number}. `}
      {children}
    </Tag>
  );
}

type FigureProps = {
  children: ReactNode;
  caption: ReactNode;
  number?: number;
  kind?: Kind;
  id?: string;
  /** Set the drawing on a well. A listing already has one. */
  stage?: boolean;
  /** Marks the page's first figure for scripts/check-fold.mjs. Opener does this itself. */
  first?: boolean;
  className?: string;
};

/** A drawing, table, or listing with its caption, on the ground. */
export function Figure({ children, caption, number, kind, id, stage, first, className }: FigureProps) {
  return (
    <figure
      id={id}
      className={className ? `figure ${className}` : "figure"}
      data-figure={first ? "" : undefined}
    >
      {stage ? <div className="figure__stage">{children}</div> : children}
      <Caption number={number} kind={kind}>
        {caption}
      </Caption>
    </figure>
  );
}
