/**
 * The blog MDX essays, read in place from apps/web/app/blog/<slug>/page.mdx and
 * keyed by slug. Each module exposes `Content` plus the file's own `metadata`
 * export (built with pageMetadata).
 */
import type { MDXInstance } from "astro";

export type BlogMdx = MDXInstance<Record<string, unknown>> & { metadata?: object };

const files = import.meta.glob<BlogMdx>("../../../web/app/blog/*/page.mdx", { eager: true });

export const blogPosts = new Map(
  Object.entries(files).map(([file, post]) => [file.split("/").at(-2) as string, post]),
);
