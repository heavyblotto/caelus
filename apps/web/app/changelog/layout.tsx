"use client";

import { useSelectedLayoutSegment } from "next/navigation";
import type { ReactNode } from "react";
import DocsLayout from "../docs/layout";

/** The Lab index and its experiments use the docs shell. The Guest Stars demo needs the full width. */
export default function LabLayout({ children }: { children: ReactNode }) {
  return useSelectedLayoutSegment() === "guest-stars" ? children : <DocsLayout>{children}</DocsLayout>;
}
