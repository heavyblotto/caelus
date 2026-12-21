import { A, Eyebrow, Lead, P } from "../components/Prose";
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
      <Eyebrow>404</Eyebrow>
      <h1>Page not found</h1>
      <Lead>
        We could not find a page at this address. It may have moved, or the link
        might be outdated.
      </Lead>
      <P dim>
        <A href="/">Home</A> · <A href="/docs">Docs</A> ·{" "}
        <A href="/ephemeris-engine">Ephemeris Engine</A> · <A href="/validation">Validation</A>
      </P>
    </main>
  );
}
