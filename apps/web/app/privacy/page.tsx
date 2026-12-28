import { A, Code, H2, Lead, P } from "../../components/Prose";
import { SITE } from "../../lib/site";
import { pageMetadata } from "../../lib/seo";

export const metadata = pageMetadata({
  title: "Privacy",
  description:
    "Caelus collects no personal data. The Ephemeris Engine calculates charts locally in your browser, so birth data never leaves your device.",
  path: "/privacy",
});

export default function Privacy() {
  return (
    <main className="container page">
      <h1>Privacy</h1>
      <Lead>
        Caelus is an open-source library with a static documentation site. We don&rsquo;t collect
        personal data, run analytics, or set advertising or tracking cookies.
      </Lead>

      <H2 id="on-your-device">What stays on your device</H2>
      <P>
        The <A href="/ephemeris-engine#playground">Ephemeris Engine</A> page calculates charts
        directly in your browser, so birth dates, times, and coordinates never leave your device.
        When you create a share link, the inputs live in the URL fragment after <Code>#</Code>,
        which browsers never send to a server. Only the people you share that link with can see
        those inputs. This site also doesn&rsquo;t save settings or preferences in browser storage.
      </P>

      <H2 id="hosted-api">The hosted API</H2>
      <P>
        The optional REST and <A href="/docs/mcp">MCP</A> endpoints are completely stateless. They
        read the request parameters (date, latitude, and longitude), return the calculated JSON, and
        never log or store birth data between requests.
      </P>

      <H2 id="questions">Questions</H2>
      <P>
        All of the code is MIT-licensed and open to inspect on <A href={SITE.repo}>GitHub</A>. If
        you have questions or spot anything unclear, feel free to open an issue.
      </P>
    </main>
  );
}
