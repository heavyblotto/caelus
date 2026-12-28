import FieldVerifierIsland from "./FieldVerifierIsland";
import { pageMetadata } from "../../../lib/seo";

export const metadata = pageMetadata({
  title: "Field Verifier",
  description:
    "Check a photo or an observation of a shadow, the light, or the Moon against a claimed time and place, or find the times and places that fit it. Runs in your browser.",
  path: "/instruments/field-verifier",
});

export default function FieldVerifierPage() {
  return (
    <main>
      <FieldVerifierIsland />
    </main>
  );
}
