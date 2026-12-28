/**
 * Components available to every docs MDX page without an import: the Astro
 * counterpart of apps/web/mdx-components.tsx.
 */
import { Note } from "@web/components/Prose";
import CodeBlock from "../islands/web/CodeBlock";
import BlogToy from "../islands/web/BlogToy";
import MdxLink from "../components/MdxLink.astro";
import Tab from "../components/Tab.astro";
import Tabs from "../components/Tabs.astro";

export const mdxComponents = { a: MdxLink, CodeBlock, Note, Tabs, Tab, BlogToy };
