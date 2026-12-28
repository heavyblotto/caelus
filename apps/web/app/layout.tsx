import type { Metadata, Viewport } from "next";
import { JetBrains_Mono, Newsreader, Source_Sans_3 } from "next/font/google";
import SiteHeader from "../components/SiteHeader";
import SiteFooter from "../components/SiteFooter";
import { SITE } from "../lib/site";
import "./globals.css";
// Later files win: see the layer note at the top of globals.css.
import "./styles/base.css";
import "./styles/components.css";
import "./styles/home.css";
import "./styles/games.css";
import "./styles/engine.css";
import "./styles/instruments.css";
import "./styles/reference.css";
import "./styles/evidence.css";

// Tables and curves type (apps/web/DESIGN.md): Newsreader for titles, long
// prose, and captions; Source Sans 3 for the interface and every number;
// JetBrains Mono for code only.
const serif = Newsreader({
  subsets: ["latin"],
  style: ["normal", "italic"],
  variable: "--font-serif",
  display: "swap",
});
const sans = Source_Sans_3({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-sans",
  display: "swap",
});
const mono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-mono",
  display: "swap",
});

export const viewport: Viewport = {
  colorScheme: "light",
};

export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  title: {
    default: SITE.title,
    template: "%s · Caelus",
  },
  description: SITE.description,
  applicationName: SITE.name,
  authors: [{ name: "Caelus" }],
  creator: "Caelus",
  publisher: "Caelus",
  openGraph: {
    type: "website",
    siteName: SITE.name,
  },
  twitter: {
    card: "summary_large_image",
    creator: SITE.xHandle,
  },
};

const siteJsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": `${SITE.url}/#organization`,
      name: SITE.name,
      url: SITE.url,
      logo: `${SITE.url}/icon.svg`,
      sameAs: [SITE.repo, SITE.x],
    },
    {
      "@type": "WebSite",
      "@id": `${SITE.url}/#website`,
      name: SITE.name,
      url: SITE.url,
      description: SITE.description,
      publisher: { "@id": `${SITE.url}/#organization` },
    },
  ],
};

// Apply stored theme override or OS preference before first paint so neither
// custom properties nor native color-scheme surfaces flash on load.
// One theme: no dark theme has been designed (apps/web/DESIGN.md).
const NO_FLASH = `document.documentElement.dataset.theme='light';`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${serif.variable} ${sans.variable} ${mono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <link
          rel="alternate"
          type="application/rss+xml"
          href="/blog/rss.xml"
          title="Caelus Blog"
        />
      </head>
      <body>
        <script dangerouslySetInnerHTML={{ __html: NO_FLASH }} />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(siteJsonLd) }}
        />
        <a href="#content" className="skip-link">
          Skip to content
        </a>
        <SiteHeader />
        <div id="content" tabIndex={-1}>
          {children}
        </div>
        <SiteFooter />
      </body>
    </html>
  );
}
