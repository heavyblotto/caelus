import { useId, type ReactNode } from "react";

type SectionProps = {
  title: ReactNode;
  /** One paragraph under the heading. */
  lead?: ReactNode;
  /** A link or small control at the right of the heading. */
  aside?: ReactNode;
  /** Anchor for the section. */
  id?: string;
  /** 2 for a section of the page, 3 for one inside another section. */
  level?: 2 | 3;
  className?: string;
  children?: ReactNode;
};

/** A heading, a lead, and content on the green ground, with no box (apps/web/DESIGN.md). */
export default function Section({ title, lead, aside, id, level = 2, className, children }: SectionProps) {
  const headingId = useId();
  const Heading = level === 2 ? "h2" : "h3";
  return (
    <section id={id} className={className ? `page-section ${className}` : "page-section"} aria-labelledby={headingId}>
      <div className="page-section__head">
        <Heading id={headingId}>{title}</Heading>
        {aside ? <div className="page-section__aside">{aside}</div> : null}
        {lead ? <p className="page-section__lead">{lead}</p> : null}
      </div>
      {children}
    </section>
  );
}
