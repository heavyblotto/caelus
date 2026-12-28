import type { MDXComponents } from "mdx/types";
import Link from "next/link";
import CodeBlock from "./components/CodeBlock";
import { Note } from "./components/Prose";
import { Tabs, Tab } from "./components/Tabs";
import BlogToy from "./components/blog/BlogToy";

/**
 * Required by @next/mdx in the App Router. Most elements are styled globally
 * (globals.css); internal links route through next/link, and the rich
 * CodeBlock / Note components are exposed for use inside .mdx.
 */
export function useMDXComponents(components: MDXComponents): MDXComponents {
  return {
    a: ({ href, children, ...rest }) => {
      const url = href ?? "#";
      return url.startsWith("/") ? (
        <Link href={url}>{children}</Link>
      ) : (
        <a href={url} target={url.startsWith("http") ? "_blank" : undefined} rel="noreferrer" {...rest}>
          {children}
        </a>
      );
    },
    CodeBlock,
    Note,
    Tabs,
    Tab,
    BlogToy,
    ...components,
  };
}
