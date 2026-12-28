import { SITE } from "./site";

export const BLOG_TRACKS = [
  "Under the hood",
  "Workshop",
  "Field guide",
  "Strange skies",
] as const;

export type BlogTrack = (typeof BLOG_TRACKS)[number];

export type BlogToyId =
  | "harmonic-drawer"
  | "kill-bench"
  | "nyquist-trap"
  | "daylight-venus"
  | "floating-point-hairline"
  | "horizon-dial"
  | "sky-limb-lab"
  | "shadow-compass";

export type BlogRelatedLink = {
  href: string;
  label: string;
};

export type BlogPost = {
  slug: string;
  title: string;
  description: string;
  track: BlogTrack;
  publishedAt: string;
  updatedAt?: string;
  author: string;
  readingMinutes: number;
  toy: BlogToyId;
  featured?: boolean;
  related: BlogRelatedLink[];
};

export const BLOG_POSTS: readonly BlogPost[] = [
  {
    slug: "the-remainder-set-trick",
    title: "The remainder-set trick: float-free proofs without hiding drift",
    description:
      "How Caelus keeps chart digests stable across runtimes and platforms using integer quantization, IEEE-754 bit inspection, and explicit boundary flags instead of masking floating-point drift.",
    track: "Under the hood",
    publishedAt: "2026-12-22",
    author: "Caelus",
    readingMinutes: 8,
    toy: "floating-point-hairline",
    related: [
      { href: "/docs/canonical", label: "Canonical mode" },
      { href: "/docs/edge-cases", label: "Edge cases and stability" },
      { href: "/validation", label: "Accuracy" },
    ],
  },
  {
    slug: "plain-text-beat-our-neural-clock-adapter",
    title: "Plain text beat our custom neural clock adapter",
    description:
      "Why a continuous Geo-RoPE soft-token adapter cut 95% of clock tokens on a frozen Qwen2.5-0.5B model yet still lost to a plain-text physical-horizon header, earning KILL-007.",
    track: "Workshop",
    publishedAt: "2026-12-22",
    author: "Caelus",
    readingMinutes: 8,
    toy: "horizon-dial",
    related: [
      { href: "/lab", label: "Lab notes" },
      { href: "/docs/chronosense", label: "Chronosense middleware" },
      { href: `${SITE.repo}/blob/main/lab/graveyard/KILL-007-pretrained-georope-adapter.md`, label: "KILL-007 postmortem" },
      { href: "/blog/seven-ideas-we-killed", label: "Seven ideas we killed" },
    ],
  },
  {
    slug: "full-moon-next-to-the-setting-sun",
    title: "The prompt layer that keeps full moons off the setting sun",
    description:
      "How skyView() computes lunar bright-limb angles, elongation, and twilight surface brightness so image prompts and 3D renderers stop placing impossible moons beside a setting Sun.",
    track: "Field guide",
    publishedAt: "2026-12-22",
    author: "Caelus",
    readingMinutes: 7,
    toy: "sky-limb-lab",
    related: [
      { href: "/docs/observation", label: "Physical observation" },
      { href: "/docs/visualizations", label: "Visualizations" },
      { href: "/docs/mcp", label: "MCP setup" },
      { href: "/docs/heliacal", label: "First and last visibility" },
    ],
  },
  {
    slug: "catching-a-faked-photo-with-a-stick-shadow",
    title: "Catching a faked photo with a stick shadow and a crescent moon",
    description:
      "How sloped-ground shadow geometry, refraction, and lunar zenith angles turn a photograph into a falsifiable spherical-astronomy check that runs offline in milliseconds.",
    track: "Strange skies",
    publishedAt: "2026-12-22",
    author: "Caelus",
    readingMinutes: 8,
    toy: "shadow-compass",
    featured: true,
    related: [
      { href: "/instruments/field-verifier", label: "Field Verifier" },
      { href: "/docs/observation", label: "Physical observation" },
      { href: "/lab", label: "Lab notes" },
      { href: "/docs/mcp", label: "MCP setup" },
    ],
  },
  {
    slug: "when-the-sky-passes-every-spot-check",
    title: "When the sky passes every spot check",
    description:
      "How multi-decade sweeps against Swiss Ephemeris and JPL Horizons exposed a 500-arcsecond lunar node frame bug, a double-counted Chiron light-time offset, and post-2016 ΔT drift.",
    track: "Under the hood",
    publishedAt: "2026-12-21",
    author: "Caelus",
    readingMinutes: 8,
    toy: "harmonic-drawer",
    related: [
      { href: "/how-it-was-built", label: "How it was built" },
      { href: "/validation", label: "Accuracy" },
      { href: "/provenance", label: "Provenance" },
    ],
  },
  {
    slug: "seven-ideas-we-killed",
    title: "Seven ideas we killed before writing a line of product code",
    description:
      "How pre-registered kill criteria in Caelus's R&D sandbox stopped weak ideas early, including a frozen-LLM slow-clock adapter that lost to a plain-text header.",
    track: "Workshop",
    publishedAt: "2026-12-21",
    author: "Caelus",
    readingMinutes: 9,
    toy: "kill-bench",
    related: [
      { href: "/lab", label: "Lab notes" },
      { href: "/how-it-was-built", label: "How it was built" },
      { href: `${SITE.repo}/blob/main/lab/CHARTER.md`, label: "lab/CHARTER.md" },
      { href: `${SITE.repo}/tree/main/lab/graveyard`, label: "lab/graveyard/" },
    ],
  },
  {
    slug: "two-sun-seasons-and-eclipse-timers",
    title: "Two-sun seasons and eclipse timers",
    description:
      "How to drive circumbinary seasons, equilibrium tides, and eclipse windows without fragile polling loops using world frames and event-bracketed queries.",
    track: "Field guide",
    publishedAt: "2026-12-21",
    author: "Caelus",
    readingMinutes: 7,
    toy: "nyquist-trap",
    related: [
      { href: "/games", label: "Games" },
      { href: "/instruments/world-almanac", label: "World Almanac" },
      { href: "/docs/synthetic", label: "Custom worlds" },
      { href: "/docs/time-queries", label: "Time queries" },
    ],
  },
  {
    slug: "checking-ancient-annals-against-the-sky",
    title: "Checking 2,500 years of court records against the sky",
    description:
      "Testing historical records of daylight Venus, meteor storms, and comets from 687 BCE to 1900 against computed sky geometry, including the tests that tied their null.",
    track: "Strange skies",
    publishedAt: "2026-12-21",
    author: "Caelus",
    readingMinutes: 8,
    toy: "daylight-venus",
    related: [
      { href: "/lab/guest-stars", label: "Guest Stars report" },
      { href: "/lab", label: "Lab notes" },
      { href: "/docs/heliacal", label: "First and last visibility" },
      { href: "/docs/sky-dating", label: "Sky dating" },
    ],
  },
];

export function getBlogPost(slug: string): BlogPost | undefined {
  return BLOG_POSTS.find((post) => post.slug === slug);
}

export function getAdjacentPosts(slug: string): {
  previous: BlogPost | undefined;
  next: BlogPost | undefined;
} {
  const index = BLOG_POSTS.findIndex((post) => post.slug === slug);
  if (index === -1) return { previous: undefined, next: undefined };
  return {
    previous: index > 0 ? BLOG_POSTS[index - 1] : undefined,
    next: index < BLOG_POSTS.length - 1 ? BLOG_POSTS[index + 1] : undefined,
  };
}

export function trackSlug(track: BlogTrack): string {
  return track.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

/** 22 December 2026, the form dates take on the site. */
export function formatPostDate(iso: string): string {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric", month: "long", year: "numeric", timeZone: "UTC",
  });
}

function escapeXml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function toRfc822(isoDate: string): string {
  return new Date(`${isoDate}T12:00:00Z`).toUTCString();
}

export function buildRssXml(): string {
  const items = BLOG_POSTS.map((post) => {
    const url = `${SITE.url}/blog/${post.slug}`;
    return [
      "    <item>",
      `      <title>${escapeXml(post.title)}</title>`,
      `      <link>${url}</link>`,
      `      <guid isPermaLink="true">${url}</guid>`,
      `      <description>${escapeXml(post.description)}</description>`,
      `      <category>${escapeXml(post.track)}</category>`,
      `      <pubDate>${toRfc822(post.publishedAt)}</pubDate>`,
      "    </item>",
    ].join("\n");
  }).join("\n");

  const latest = BLOG_POSTS.reduce(
    (max, post) => (post.publishedAt > max ? post.publishedAt : max),
    BLOG_POSTS[0]?.publishedAt ?? "2026-12-21",
  );

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    "  <channel>",
    `    <title>${escapeXml(`${SITE.name} Blog`)}</title>`,
    `    <link>${SITE.url}/blog</link>`,
    `    <description>${escapeXml("Essays on deterministic astronomy, world simulation, and building software with AI agents under strict numerical verification.")}</description>`,
    "    <language>en</language>",
    `    <lastBuildDate>${toRfc822(latest)}</lastBuildDate>`,
    `    <atom:link href="${SITE.url}/blog/rss.xml" rel="self" type="application/rss+xml" />`,
    items,
    "  </channel>",
    "</rss>",
    "",
  ].join("\n");
}
