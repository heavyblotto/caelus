import FieldVerifierIsland from "./FieldVerifierIsland";
import { pageMetadata } from "../../../lib/seo";

export const metadata = pageMetadata({
  title: "Field Verifier",
  description:
    "Verify a shadow angle, sky brightness, or Moon observation from a photo against a claimed date and location, or search for matching times and coordinates directly in your browser.",
  path: "/instruments/field-verifier",
});

export default function FieldVerifierPage() {
  return (
    <main>
      <FieldVerifierIsland />
    </main>
  );
}
