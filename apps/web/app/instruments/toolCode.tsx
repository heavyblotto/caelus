"use client";

import type { ToolCode } from "caelus-widgets/tool";
import CodeBlock from "../../components/CodeBlock";

/** What each block is, beside the tab that names its language. */
const FILE: Record<ToolCode["id"], string> = {
  ts: "npm package caelus",
  python: "Python package astroengine",
  mcp: "Tool call to caelus-mcp",
  json: "This result",
};

/** The code panel of every instrument, in the site's own code block. */
export const renderCode = (tabs: ToolCode[]) => (
  <CodeBlock tabs={tabs.map(({ id, label, lang, code }) => ({ id, label, lang, code, fileLabel: FILE[id] }))} />
);
