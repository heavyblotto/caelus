/** The home page's longitude scale, redrawn for the reader's clock (see HomeNowClient). */
import HomeLongitudes from "@web/components/home/HomeLongitudes";
import { useNow } from "./HomeNowClient";

export default function HomeLongitudesClient({ at, label }: { at: number; label: string }) {
  return <HomeLongitudes at={useNow(at)} label={label} />;
}
