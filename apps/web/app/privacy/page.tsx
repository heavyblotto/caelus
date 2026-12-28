import { A, Code, H2, Lead, P } from "../../components/Prose";
import { SITE } from "../../lib/site";
import { pageMetadata } from "../../lib/seo";

export const metadata = pageMetadata({
  title: "Privacy",
  description:
    "Caelus collects no personal data. The Ephemeris Engine page computes charts in your browser; birth data never leaves your device.",
  path: "/privacy",
});

export default function Privacy() {
  return (
    <main className="container page">
      <h1>Privacy</h1>
      <Lead>
        Caelus is an open-source library and its documentation site. It collects no personal data,
        runs no analytics, and sets no advertising or tracking cookies.
      </Lead>

      <H2 id="on-your-device">What stays on your device</H2>
      <P>
        The <A href="/ephemeris-engine#playground">Ephemeris Engine</A> page computes charts entirely in your
        browser. Birth dates, times, and coordinates never leave your device. A share link stores its
        inputs in the part of the address after <Code>#</Code>, which browsers do not send to
        servers, so other people see them only if you share the link.
      </P>
      <P>The site saves no settings in your browser.</P>

      <H2 id="hosted-api">The hosted API</H2>
      <P>
        The optional REST and <A href="/docs/mcp">MCP</A> endpoints are stateless: they process the
        request parameters (date, latitude, longitude), return the computed JSON, and do not log or
        persist birth data between requests.
      </P>

      <H2 id="questions">Questions</H2>
      <P>
        The code is MIT licensed and can be read in full on <A href={SITE.repo}>GitHub</A>. If
        something here is unclear, open an issue there.
      </P>
    </main>
  );
}
