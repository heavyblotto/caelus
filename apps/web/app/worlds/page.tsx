import WorldsDemoIsland from "./WorldsDemoIsland";
import PageClose from "../../components/PageClose";
import { pageMetadata } from "../../lib/seo";

export const metadata = pageMetadata({
  title: "Alien Worlds · Caelus × AstrobotanyJS",
  description:
    "Live Three.js WebGPU integration driving Adam Sturrock's MIT AstrobotanyJS alien flora with Caelus v0.27 multi-sun skies, fast-moon eclipses, orbital seasons, and tidally locked terminators, with the species at each site selected to fit its sky climate.",
  path: "/worlds",
});

export default function WorldsPage() {
  return (
    <main>
      <WorldsDemoIsland />
      <div className="bench">
        <PageClose
          title="Build with Caelus WorldFrame and SyntheticSystem"
          secondaryHref="/docs/synthetic"
          secondaryLabel="Synthetic ephemeris guide"
        />
      </div>
    </main>
  );
}
