import { A, Lead } from "../components/Prose";
import CaelusMark from "../components/CaelusMark";

export const metadata = {
  title: "Page not found",
  description: "The requested page could not be found.",
  robots: {
    index: false,
    follow: false,
    googleBot: { index: false, follow: false },
  },
};

export default function NotFound() {
  return (
    <main className="container page page--center">
      <div style={{ color: "var(--accent)", display: "flex", justifyContent: "center", marginBottom: "1.25rem" }}>
        <CaelusMark size={148} title="Caelus emblem" />
      </div>
      <h1>Page not found</h1>
      <Lead>
        We couldn&rsquo;t find a page at this address. It may have moved, or the link
        might be out of date.
      </Lead>
      <ul className="link-row">
        <li><A href="/">Home</A></li>
        <li><A href="/ephemeris-engine">Ephemeris Engine</A></li>
        <li><A href="/docs">Docs</A></li>
        <li><A href="/validation">Accuracy</A></li>
      </ul>
    </main>
  );
}
